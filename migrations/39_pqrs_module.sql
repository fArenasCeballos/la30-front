-- ============================================================================
-- SCRIPT 39: Módulo PQRS Exclusivo entre Administradores de La 30
-- Fecha: 2026-12-25
-- Descripción:
--   1. Esquema privado (`private`) con helpers seguros de identidad PQRS
--      (Super Admin Andrés Felipe Arenas y Administradores activos de La 30).
--   2. Tablas `pqrs_tickets` y `pqrs_messages` con aislamiento estricto por
--      participante/destinatario vía Row Level Security (RLS).
--   3. Triggers para generar código consecutivo `PQRS-XXXX` y sincronizar
--      estado de lectura/último mensaje automáticamente.
--   4. Bucket privado `pqrs-screenshots` con RLS de Storage para pantallazos.
--   5. RPCs transaccionales (`get_pqrs_contacts`, `create_pqrs_ticket`,
--      `send_pqrs_message`, `mark_pqrs_ticket_read`, `update_pqrs_ticket_status`)
--      y publicación en `supabase_realtime`.
-- ============================================================================

-- ── 1. Esquema privado para helpers de RLS (no expuesto vía Data API) ───────
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.pqrs_super_admin_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT p.id
      FROM public.profiles p
      WHERE lower(trim(p.email)) = 'andresfelipearenasceballos@gmail.com'
        AND p.role = 'admin'
        AND p.is_active = TRUE
      ORDER BY (p.id = '57bfa564-bb1d-4a05-849e-924fcf252d42'::uuid) DESC, p.created_at ASC
      LIMIT 1
    ),
    '57bfa564-bb1d-4a05-849e-924fcf252d42'::uuid
  );
$$;

CREATE OR REPLACE FUNCTION private.pqrs_la30_company_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT c.id FROM public.companies c WHERE c.slug = 'la30' LIMIT 1),
    'c224d3fc-4c27-499c-b288-1f25087b9776'::uuid
  );
$$;

CREATE OR REPLACE FUNCTION private.is_pqrs_super_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_jwt_email TEXT;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  v_jwt_email := lower(trim(COALESCE(auth.jwt() ->> 'email', '')));

  RETURN EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND p.role = 'admin'
      AND p.is_active = TRUE
      AND (
        v_jwt_email = 'andresfelipearenasceballos@gmail.com'
        OR p.id = '57bfa564-bb1d-4a05-849e-924fcf252d42'::uuid
      )
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.is_pqrs_la30_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_la30_id UUID;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  v_la30_id := private.pqrs_la30_company_id();

  RETURN EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND p.role = 'admin'
      AND p.is_active = TRUE
      AND (
        p.company_ids IS NULL
        OR cardinality(p.company_ids) = 0
        OR p.company_ids @> ARRAY[v_la30_id]
      )
  );
END;
$$;

REVOKE ALL ON FUNCTION private.pqrs_super_admin_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.pqrs_la30_company_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_pqrs_super_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_pqrs_la30_admin() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.pqrs_super_admin_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.pqrs_la30_company_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_pqrs_super_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_pqrs_la30_admin() TO authenticated, service_role;


-- ── 2. Secuencia para código legible PQRS-0001 ──────────────────────────────
CREATE SEQUENCE IF NOT EXISTS public.pqrs_ticket_code_seq
  START WITH 1
  INCREMENT BY 1
  NO MAXVALUE
  CACHE 1;

REVOKE ALL ON SEQUENCE public.pqrs_ticket_code_seq FROM PUBLIC, anon;
GRANT USAGE, SELECT ON SEQUENCE public.pqrs_ticket_code_seq TO authenticated, service_role;


-- ── 3. Tabla principal de hilos/tickets PQRS ────────────────────────────────
CREATE TABLE IF NOT EXISTS public.pqrs_tickets (
  id                     UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code            TEXT        NOT NULL UNIQUE DEFAULT ('PQRS-' || lpad(nextval('public.pqrs_ticket_code_seq')::text, 4, '0')),
  company_id             UUID        NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  store_id               UUID        REFERENCES public.stores(id) ON DELETE SET NULL,
  pqrs_type              TEXT        NOT NULL CHECK (pqrs_type IN ('peticion', 'queja', 'reclamo', 'sugerencia', 'fallo_sistema')),
  module_key             TEXT        NOT NULL,
  module_label           TEXT        NOT NULL,
  subject                TEXT        NOT NULL CHECK (char_length(trim(subject)) BETWEEN 3 AND 160),
  status                 TEXT        NOT NULL DEFAULT 'abierto' CHECK (status IN ('abierto', 'en_revision', 'resuelto', 'cerrado')),
  priority               TEXT        NOT NULL DEFAULT 'media' CHECK (priority IN ('baja', 'media', 'alta', 'critica')),
  created_by             UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  participant_admin_id   UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  recipient_id           UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  is_auto_error          BOOLEAN     NOT NULL DEFAULT FALSE,
  error_context          JSONB,
  last_message_preview   TEXT,
  last_message_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_message_by        UUID        REFERENCES public.profiles(id) ON DELETE SET NULL,
  unread_by_super_admin  BOOLEAN     NOT NULL DEFAULT TRUE,
  unread_by_participant  BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.pqrs_tickets IS
  'Hilos privados PQRS entre administradores de La 30 y el Super Admin Andrés Felipe Arenas.';

CREATE INDEX IF NOT EXISTS idx_pqrs_tickets_company_id ON public.pqrs_tickets (company_id);
CREATE INDEX IF NOT EXISTS idx_pqrs_tickets_store_id ON public.pqrs_tickets (store_id);
CREATE INDEX IF NOT EXISTS idx_pqrs_tickets_created_by ON public.pqrs_tickets (created_by);
CREATE INDEX IF NOT EXISTS idx_pqrs_tickets_participant_last ON public.pqrs_tickets (participant_admin_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_pqrs_tickets_recipient_id ON public.pqrs_tickets (recipient_id);
CREATE INDEX IF NOT EXISTS idx_pqrs_tickets_last_message_by ON public.pqrs_tickets (last_message_by);
CREATE INDEX IF NOT EXISTS idx_pqrs_tickets_last_message_at ON public.pqrs_tickets (last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_pqrs_tickets_unread_super ON public.pqrs_tickets (unread_by_super_admin, last_message_at DESC) WHERE unread_by_super_admin = TRUE;
CREATE INDEX IF NOT EXISTS idx_pqrs_tickets_unread_part ON public.pqrs_tickets (participant_admin_id, last_message_at DESC) WHERE unread_by_participant = TRUE;


-- ── 4. Tabla de mensajes PQRS ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.pqrs_messages (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id           UUID        NOT NULL REFERENCES public.pqrs_tickets(id) ON DELETE CASCADE,
  sender_id           UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  recipient_id        UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  body                TEXT        NOT NULL DEFAULT '',
  attachments         JSONB       NOT NULL DEFAULT '[]'::jsonb,
  is_system_generated BOOLEAN     NOT NULL DEFAULT FALSE,
  read_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_pqrs_message_content CHECK (
    char_length(trim(COALESCE(body, ''))) > 0
    OR (jsonb_typeof(attachments) = 'array' AND jsonb_array_length(attachments) > 0)
  )
);

COMMENT ON TABLE public.pqrs_messages IS
  'Mensajes y adjuntos privados dentro de cada hilo PQRS; visibles únicamente para remitente, destinatario y Super Admin.';

CREATE INDEX IF NOT EXISTS idx_pqrs_messages_ticket_created ON public.pqrs_messages (ticket_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_pqrs_messages_sender_id ON public.pqrs_messages (sender_id);
CREATE INDEX IF NOT EXISTS idx_pqrs_messages_recipient_unread ON public.pqrs_messages (recipient_id, created_at DESC) WHERE read_at IS NULL;


-- ── 5. Helper RLS dependiente de tabla (acceso a ticket padre) ──────────────
CREATE OR REPLACE FUNCTION private.can_access_pqrs_ticket(p_ticket_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR p_ticket_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF NOT private.is_pqrs_la30_admin() THEN
    RETURN FALSE;
  END IF;

  IF private.is_pqrs_super_admin() THEN
    RETURN TRUE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.pqrs_tickets t
    WHERE t.id = p_ticket_id
      AND (
        t.participant_admin_id = v_uid
        OR t.created_by = v_uid
        OR t.recipient_id = v_uid
      )
  );
END;
$$;

REVOKE ALL ON FUNCTION private.can_access_pqrs_ticket(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_access_pqrs_ticket(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.can_access_pqrs_object(p_object_name TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_first_segment TEXT;
  v_ticket_id UUID;
BEGIN
  v_first_segment := split_part(COALESCE(p_object_name, ''), '/', 1);
  IF v_first_segment !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN FALSE;
  END IF;

  BEGIN
    v_ticket_id := v_first_segment::uuid;
  EXCEPTION WHEN OTHERS THEN
    RETURN FALSE;
  END;

  RETURN private.can_access_pqrs_ticket(v_ticket_id);
END;
$$;

REVOKE ALL ON FUNCTION private.can_access_pqrs_object(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_access_pqrs_object(TEXT) TO authenticated, service_role;


-- ── 6. Trigger para sincronizar preview y no leídos al enviar mensaje ───────
DROP TRIGGER IF EXISTS trg_pqrs_message_sync ON public.pqrs_messages;
DROP FUNCTION IF EXISTS public.trg_sync_pqrs_ticket_on_message();

CREATE OR REPLACE FUNCTION private.trg_sync_pqrs_ticket_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_super_admin_id UUID;
  v_preview TEXT;
  v_att_count INTEGER;
BEGIN
  v_super_admin_id := private.pqrs_super_admin_id();
  v_att_count := CASE
    WHEN jsonb_typeof(NEW.attachments) = 'array' THEN jsonb_array_length(NEW.attachments)
    ELSE 0
  END;

  v_preview := NULLIF(trim(regexp_replace(COALESCE(NEW.body, ''), E'[\\r\\n]+', ' ', 'g')), '');
  IF v_preview IS NULL AND v_att_count > 0 THEN
    v_preview := format('📷 %s pantallazo(s) adjunto(s)', v_att_count);
  ELSIF v_preview IS NOT NULL AND char_length(v_preview) > 140 THEN
    v_preview := left(v_preview, 137) || '...';
  END IF;

  UPDATE public.pqrs_tickets
  SET
    last_message_preview  = v_preview,
    last_message_at       = NEW.created_at,
    last_message_by       = NEW.sender_id,
    updated_at            = now(),
    unread_by_super_admin = CASE
      WHEN NEW.sender_id = v_super_admin_id THEN FALSE
      ELSE TRUE
    END,
    unread_by_participant = CASE
      WHEN NEW.recipient_id = v_super_admin_id AND NEW.sender_id <> v_super_admin_id THEN FALSE
      WHEN NEW.sender_id = v_super_admin_id AND participant_admin_id <> v_super_admin_id THEN TRUE
      ELSE unread_by_participant
    END
  WHERE id = NEW.ticket_id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.trg_sync_pqrs_ticket_on_message() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_pqrs_message_sync
  AFTER INSERT ON public.pqrs_messages
  FOR EACH ROW
  EXECUTE FUNCTION private.trg_sync_pqrs_ticket_on_message();


-- ── 7. RLS y Grants sobre tablas PQRS (escritura exclusiva vía RPCs) ────────
REVOKE ALL ON public.pqrs_tickets FROM PUBLIC, anon;
REVOKE ALL ON public.pqrs_messages FROM PUBLIC, anon;

GRANT SELECT ON public.pqrs_tickets TO authenticated;
GRANT SELECT ON public.pqrs_messages TO authenticated;
GRANT ALL ON public.pqrs_tickets TO service_role;
GRANT ALL ON public.pqrs_messages TO service_role;

ALTER TABLE public.pqrs_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pqrs_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pqrs_tickets: crear" ON public.pqrs_tickets;
DROP POLICY IF EXISTS "pqrs_tickets: actualizar" ON public.pqrs_tickets;
DROP POLICY IF EXISTS "pqrs_messages: enviar" ON public.pqrs_messages;
DROP POLICY IF EXISTS "pqrs_messages: marcar lectura" ON public.pqrs_messages;

-- pqrs_tickets policies (lectura estricta para Realtime & Data API)
DROP POLICY IF EXISTS "pqrs_tickets: leer privados" ON public.pqrs_tickets;
CREATE POLICY "pqrs_tickets: leer privados"
  ON public.pqrs_tickets
  FOR SELECT
  TO authenticated
  USING (
    private.is_pqrs_la30_admin()
    AND (
      private.is_pqrs_super_admin()
      OR participant_admin_id = (SELECT auth.uid())
      OR created_by = (SELECT auth.uid())
      OR recipient_id = (SELECT auth.uid())
    )
  );

-- pqrs_messages policies (lectura estricta para Realtime & Data API)
DROP POLICY IF EXISTS "pqrs_messages: leer privados" ON public.pqrs_messages;
CREATE POLICY "pqrs_messages: leer privados"
  ON public.pqrs_messages
  FOR SELECT
  TO authenticated
  USING (
    private.is_pqrs_la30_admin()
    AND (
      private.is_pqrs_super_admin()
      OR sender_id = (SELECT auth.uid())
      OR recipient_id = (SELECT auth.uid())
    )
    AND private.can_access_pqrs_ticket(ticket_id)
  );


-- ── 8. Bucket privado para pantallazos PQRS + Políticas de Storage ──────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'pqrs-screenshots',
  'pqrs-screenshots',
  FALSE,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "pqrs_storage_select" ON storage.objects;
CREATE POLICY "pqrs_storage_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'pqrs-screenshots'
    AND private.is_pqrs_la30_admin()
    AND private.can_access_pqrs_object(name)
  );

DROP POLICY IF EXISTS "pqrs_storage_insert" ON storage.objects;
CREATE POLICY "pqrs_storage_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'pqrs-screenshots'
    AND private.is_pqrs_la30_admin()
    AND private.can_access_pqrs_object(name)
    AND split_part(name, '/', 2) = (SELECT auth.uid())::text
  );

DROP POLICY IF EXISTS "pqrs_storage_update" ON storage.objects;
CREATE POLICY "pqrs_storage_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'pqrs-screenshots'
    AND private.is_pqrs_la30_admin()
    AND split_part(name, '/', 2) = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'pqrs-screenshots'
    AND private.is_pqrs_la30_admin()
    AND split_part(name, '/', 2) = (SELECT auth.uid())::text
  );


-- ── 9. RPCs Operativas para PQRS ────────────────────────────────────────────

-- 9.1 Listar cuentas administradoras elegibles de La 30 + indicador de Super Admin
CREATE OR REPLACE FUNCTION public.get_pqrs_contacts()
RETURNS TABLE (
  id             UUID,
  name           TEXT,
  email          TEXT,
  is_super_admin BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_la30_id UUID;
  v_super_admin_id UUID;
BEGIN
  IF NOT private.is_pqrs_la30_admin() THEN
    RAISE EXCEPTION 'Acceso restringido a administradores de La 30';
  END IF;

  v_la30_id := private.pqrs_la30_company_id();
  v_super_admin_id := private.pqrs_super_admin_id();

  RETURN QUERY
  SELECT
    p.id,
    trim(p.name) AS name,
    p.email,
    (p.id = v_super_admin_id OR lower(trim(p.email)) = 'andresfelipearenasceballos@gmail.com') AS is_super_admin
  FROM public.profiles p
  WHERE p.role = 'admin'
    AND p.is_active = TRUE
    AND (
      p.company_ids IS NULL
      OR cardinality(p.company_ids) = 0
      OR p.company_ids @> ARRAY[v_la30_id]
    )
    AND (
      private.is_pqrs_super_admin()
      OR p.id = v_super_admin_id
      OR lower(trim(p.email)) = 'andresfelipearenasceballos@gmail.com'
      OR p.id = auth.uid()
    )
  ORDER BY is_super_admin DESC, trim(p.name) ASC;
END;
$$;

-- 9.2 Crear hilo/ticket PQRS (con mensaje inicial opcional)
CREATE OR REPLACE FUNCTION public.create_pqrs_ticket(
  p_pqrs_type      TEXT,
  p_module_key     TEXT,
  p_module_label   TEXT,
  p_subject        TEXT,
  p_initial_body   TEXT DEFAULT NULL,
  p_priority       TEXT DEFAULT 'media',
  p_store_id       UUID DEFAULT NULL,
  p_recipient_id   UUID DEFAULT NULL,
  p_is_auto_error  BOOLEAN DEFAULT FALSE,
  p_error_context  JSONB DEFAULT NULL,
  p_attachments    JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_is_super BOOLEAN;
  v_super_admin_id UUID;
  v_la30_id UUID;
  v_target_recipient UUID;
  v_participant_id UUID;
  v_ticket public.pqrs_tickets;
  v_message public.pqrs_messages;
  v_clean_subject TEXT;
  v_clean_body TEXT;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT private.is_pqrs_la30_admin() THEN
    RAISE EXCEPTION 'Solo administradores activos de La 30 pueden crear PQRS';
  END IF;

  v_is_super := private.is_pqrs_super_admin();
  v_super_admin_id := private.pqrs_super_admin_id();
  v_la30_id := private.pqrs_la30_company_id();

  v_clean_subject := trim(COALESCE(p_subject, ''));
  IF char_length(v_clean_subject) < 3 OR char_length(v_clean_subject) > 160 THEN
    RAISE EXCEPTION 'El asunto debe tener entre 3 y 160 caracteres';
  END IF;

  IF p_pqrs_type NOT IN ('peticion', 'queja', 'reclamo', 'sugerencia', 'fallo_sistema') THEN
    RAISE EXCEPTION 'Tipo de PQRS inválido: %', p_pqrs_type;
  END IF;

  IF COALESCE(p_priority, 'media') NOT IN ('baja', 'media', 'alta', 'critica') THEN
    RAISE EXCEPTION 'Prioridad inválida: %', p_priority;
  END IF;

  -- Determinar destinatario y participante:
  -- Admin normal siempre envía a Andrés Felipe Arenas.
  -- Super Admin Andrés puede elegir a qué administrador de La 30 escribirle.
  IF v_is_super AND p_recipient_id IS NOT NULL AND p_recipient_id <> v_uid THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = p_recipient_id
        AND p.role = 'admin'
        AND p.is_active = TRUE
        AND (p.company_ids IS NULL OR cardinality(p.company_ids) = 0 OR p.company_ids @> ARRAY[v_la30_id])
    ) THEN
      RAISE EXCEPTION 'El administrador destinatario no es válido o está inactivo';
    END IF;
    v_target_recipient := p_recipient_id;
    v_participant_id := p_recipient_id;
  ELSE
    v_target_recipient := v_super_admin_id;
    v_participant_id := v_uid;
  END IF;

  INSERT INTO public.pqrs_tickets (
    company_id,
    store_id,
    pqrs_type,
    module_key,
    module_label,
    subject,
    status,
    priority,
    created_by,
    participant_admin_id,
    recipient_id,
    is_auto_error,
    error_context,
    unread_by_super_admin,
    unread_by_participant
  ) VALUES (
    v_la30_id,
    p_store_id,
    p_pqrs_type,
    COALESCE(NULLIF(trim(p_module_key), ''), 'sistema_general'),
    COALESCE(NULLIF(trim(p_module_label), ''), 'Sistema General'),
    v_clean_subject,
    'abierto',
    COALESCE(p_priority, 'media'),
    v_uid,
    v_participant_id,
    v_target_recipient,
    COALESCE(p_is_auto_error, FALSE),
    p_error_context,
    (v_uid <> v_super_admin_id),
    (v_uid = v_super_admin_id AND v_participant_id <> v_super_admin_id)
  )
  RETURNING * INTO v_ticket;

  v_clean_body := trim(COALESCE(p_initial_body, ''));
  IF char_length(v_clean_body) > 0 OR (jsonb_typeof(p_attachments) = 'array' AND jsonb_array_length(p_attachments) > 0) THEN
    INSERT INTO public.pqrs_messages (
      ticket_id,
      sender_id,
      recipient_id,
      body,
      attachments,
      is_system_generated
    ) VALUES (
      v_ticket.id,
      v_uid,
      v_target_recipient,
      v_clean_body,
      COALESCE(p_attachments, '[]'::jsonb),
      COALESCE(p_is_auto_error, FALSE)
    )
    RETURNING * INTO v_message;

    SELECT * INTO v_ticket FROM public.pqrs_tickets WHERE id = v_ticket.id;
  END IF;

  RETURN jsonb_build_object(
    'ticket', to_jsonb(v_ticket),
    'initial_message', CASE WHEN v_message.id IS NOT NULL THEN to_jsonb(v_message) ELSE NULL END
  );
END;
$$;

-- 9.3 Enviar mensaje dentro de un hilo PQRS existente
CREATE OR REPLACE FUNCTION public.send_pqrs_message(
  p_ticket_id           UUID,
  p_body                TEXT DEFAULT '',
  p_attachments         JSONB DEFAULT '[]'::jsonb,
  p_is_system_generated BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_is_super BOOLEAN;
  v_super_admin_id UUID;
  v_ticket public.pqrs_tickets;
  v_recipient UUID;
  v_clean_body TEXT;
  v_message public.pqrs_messages;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT private.is_pqrs_la30_admin() THEN
    RAISE EXCEPTION 'Solo administradores activos de La 30 pueden enviar mensajes PQRS';
  END IF;

  IF NOT private.can_access_pqrs_ticket(p_ticket_id) THEN
    RAISE EXCEPTION 'No tienes permisos para acceder a este hilo PQRS';
  END IF;

  SELECT * INTO v_ticket FROM public.pqrs_tickets WHERE id = p_ticket_id;
  IF v_ticket.id IS NULL THEN
    RAISE EXCEPTION 'Hilo PQRS no encontrado';
  END IF;

  v_is_super := private.is_pqrs_super_admin();
  v_super_admin_id := private.pqrs_super_admin_id();

  v_clean_body := trim(COALESCE(p_body, ''));
  IF char_length(v_clean_body) = 0 AND NOT (jsonb_typeof(p_attachments) = 'array' AND jsonb_array_length(p_attachments) > 0) THEN
    RAISE EXCEPTION 'Debes escribir un mensaje o adjuntar al menos un pantallazo';
  END IF;

  IF v_is_super THEN
    v_recipient := v_ticket.participant_admin_id;
  ELSE
    v_recipient := v_super_admin_id;
  END IF;

  INSERT INTO public.pqrs_messages (
    ticket_id,
    sender_id,
    recipient_id,
    body,
    attachments,
    is_system_generated
  ) VALUES (
    p_ticket_id,
    v_uid,
    v_recipient,
    v_clean_body,
    COALESCE(p_attachments, '[]'::jsonb),
    COALESCE(p_is_system_generated, FALSE)
  )
  RETURNING * INTO v_message;

  RETURN to_jsonb(v_message);
END;
$$;

-- 9.4 Marcar hilo y sus mensajes dirigidos al usuario actual como leídos
CREATE OR REPLACE FUNCTION public.mark_pqrs_ticket_read(p_ticket_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_is_super BOOLEAN;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT private.can_access_pqrs_ticket(p_ticket_id) THEN
    RETURN;
  END IF;

  v_is_super := private.is_pqrs_super_admin();

  UPDATE public.pqrs_messages
  SET read_at = now()
  WHERE ticket_id = p_ticket_id
    AND recipient_id = v_uid
    AND read_at IS NULL;

  IF v_is_super THEN
    UPDATE public.pqrs_tickets
    SET unread_by_super_admin = FALSE
    WHERE id = p_ticket_id
      AND unread_by_super_admin = TRUE;
  ELSE
    UPDATE public.pqrs_tickets
    SET unread_by_participant = FALSE
    WHERE id = p_ticket_id
      AND participant_admin_id = v_uid
      AND unread_by_participant = TRUE;
  END IF;
END;
$$;

-- 9.5 Actualizar estado de un ticket PQRS
CREATE OR REPLACE FUNCTION public.update_pqrs_ticket_status(
  p_ticket_id UUID,
  p_status    TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_is_super BOOLEAN;
  v_ticket public.pqrs_tickets;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT private.can_access_pqrs_ticket(p_ticket_id) THEN
    RAISE EXCEPTION 'No tienes permisos para actualizar este PQRS';
  END IF;

  IF p_status NOT IN ('abierto', 'en_revision', 'resuelto', 'cerrado') THEN
    RAISE EXCEPTION 'Estado PQRS inválido: %', p_status;
  END IF;

  v_is_super := private.is_pqrs_super_admin();
  SELECT * INTO v_ticket FROM public.pqrs_tickets WHERE id = p_ticket_id;

  IF NOT v_is_super AND p_status NOT IN ('resuelto', 'cerrado') THEN
    RAISE EXCEPTION 'Solo el Super Administrador puede cambiar el estado a %', p_status;
  END IF;

  UPDATE public.pqrs_tickets
  SET
    status = p_status,
    updated_at = now()
  WHERE id = p_ticket_id
  RETURNING * INTO v_ticket;

  RETURN to_jsonb(v_ticket);
END;
$$;

REVOKE ALL ON FUNCTION public.get_pqrs_contacts() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_pqrs_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, BOOLEAN, JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.send_pqrs_message(UUID, TEXT, JSONB, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_pqrs_ticket_read(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_pqrs_ticket_status(UUID, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_pqrs_contacts() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_pqrs_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, BOOLEAN, JSONB, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.send_pqrs_message(UUID, TEXT, JSONB, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_pqrs_ticket_read(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_pqrs_ticket_status(UUID, TEXT) TO authenticated, service_role;


-- ── 10. Habilitar Realtime en tablas PQRS ───────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.pqrs_tickets') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'pqrs_tickets'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pqrs_tickets;
  END IF;

  IF to_regclass('public.pqrs_messages') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'pqrs_messages'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pqrs_messages;
  END IF;
END $$;
