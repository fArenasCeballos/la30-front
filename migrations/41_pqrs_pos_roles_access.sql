-- ============================================================================
-- SCRIPT 41: Extender Módulo PQRS a Usuarios POS de La 30 (Meseros, Caja, Cocina)
-- Fecha: 2026-12-26
-- Descripción:
--   1. Agrega helper `private.is_pqrs_la30_user()` para autorizar roles activos
--      del POS de La 30 (`admin`, `caja`, `mesero`, `cocina`), excluyendo cuentas
--      de clientes de la app móvil (`@la30app.local`) y cuentas de otras empresas.
--   2. Actualiza `private.can_access_pqrs_ticket(UUID)` y las políticas RLS de
--      `pqrs_tickets`, `pqrs_messages` y `storage.objects` (`pqrs-screenshots`)
--      manteniendo aislamiento estricto por hilo privado entre cada usuario y
--      el Super Administrador (Andrés Felipe Arenas).
--   3. Actualiza `get_pqrs_contacts` (incluyendo `role`), `create_pqrs_ticket` y
--      `send_pqrs_message` preservando confirmaciones de lectura.
-- ============================================================================

CREATE OR REPLACE FUNCTION private.is_pqrs_la30_user()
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
      AND p.role IN ('admin', 'caja', 'mesero', 'cocina')
      AND p.is_active = TRUE
      AND lower(trim(COALESCE(p.email, ''))) NOT LIKE '%@la30app.local'
      AND (
        p.company_ids IS NULL
        OR cardinality(p.company_ids) = 0
        OR p.company_ids @> ARRAY[v_la30_id]
      )
  );
END;
$$;

REVOKE ALL ON FUNCTION private.is_pqrs_la30_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_pqrs_la30_user() TO authenticated, service_role;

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

  IF NOT private.is_pqrs_la30_user() THEN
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

COMMENT ON TABLE public.pqrs_tickets IS
  'Hilos privados PQRS entre usuarios autorizados del POS de La 30 y el Super Admin Andrés Felipe Arenas.';

COMMENT ON TABLE public.pqrs_messages IS
  'Mensajes y adjuntos privados dentro de cada hilo PQRS; visibles únicamente para remitente, destinatario y Super Admin.';

-- Actualizar políticas RLS en tablas PQRS
DROP POLICY IF EXISTS "pqrs_tickets: leer privados" ON public.pqrs_tickets;
CREATE POLICY "pqrs_tickets: leer privados"
  ON public.pqrs_tickets
  FOR SELECT
  TO authenticated
  USING (
    private.is_pqrs_la30_user()
    AND (
      private.is_pqrs_super_admin()
      OR participant_admin_id = (SELECT auth.uid())
      OR created_by = (SELECT auth.uid())
      OR recipient_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "pqrs_messages: leer privados" ON public.pqrs_messages;
CREATE POLICY "pqrs_messages: leer privados"
  ON public.pqrs_messages
  FOR SELECT
  TO authenticated
  USING (
    private.is_pqrs_la30_user()
    AND (
      private.is_pqrs_super_admin()
      OR sender_id = (SELECT auth.uid())
      OR recipient_id = (SELECT auth.uid())
    )
    AND private.can_access_pqrs_ticket(ticket_id)
  );

-- Actualizar políticas de Storage para pantallazos PQRS
DROP POLICY IF EXISTS "pqrs_storage_select" ON storage.objects;
CREATE POLICY "pqrs_storage_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'pqrs-screenshots'
    AND private.is_pqrs_la30_user()
    AND private.can_access_pqrs_object(name)
  );

DROP POLICY IF EXISTS "pqrs_storage_insert" ON storage.objects;
CREATE POLICY "pqrs_storage_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'pqrs-screenshots'
    AND private.is_pqrs_la30_user()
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
    AND private.is_pqrs_la30_user()
    AND split_part(name, '/', 2) = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'pqrs-screenshots'
    AND private.is_pqrs_la30_user()
    AND split_part(name, '/', 2) = (SELECT auth.uid())::text
  );

-- Listar contactos PQRS elegibles (roles POS activos de La 30 + su rol)
DROP FUNCTION IF EXISTS public.get_pqrs_contacts();
CREATE OR REPLACE FUNCTION public.get_pqrs_contacts()
RETURNS TABLE (
  id             UUID,
  name           TEXT,
  email          TEXT,
  role           TEXT,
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
  IF NOT private.is_pqrs_la30_user() THEN
    RAISE EXCEPTION 'Acceso restringido a usuarios autorizados del POS de La 30';
  END IF;

  v_la30_id := private.pqrs_la30_company_id();
  v_super_admin_id := private.pqrs_super_admin_id();

  RETURN QUERY
  SELECT
    p.id,
    trim(p.name) AS name,
    p.email,
    p.role::TEXT AS role,
    (p.id = v_super_admin_id OR lower(trim(p.email)) = 'andresfelipearenasceballos@gmail.com') AS is_super_admin
  FROM public.profiles p
  WHERE p.role IN ('admin', 'caja', 'mesero', 'cocina')
    AND p.is_active = TRUE
    AND lower(trim(COALESCE(p.email, ''))) NOT LIKE '%@la30app.local'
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

REVOKE ALL ON FUNCTION public.get_pqrs_contacts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pqrs_contacts() TO authenticated, service_role;

-- Actualizar create_pqrs_ticket para permitir roles POS de La 30 (conservando read_at / last_message_read_at)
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
  v_initial_read_at TIMESTAMPTZ;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT private.is_pqrs_la30_user() THEN
    RAISE EXCEPTION 'Solo usuarios activos del POS de La 30 pueden crear PQRS';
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

  IF v_is_super AND p_recipient_id IS NOT NULL AND p_recipient_id <> v_uid THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = p_recipient_id
        AND p.role IN ('admin', 'caja', 'mesero', 'cocina')
        AND p.is_active = TRUE
        AND lower(trim(COALESCE(p.email, ''))) NOT LIKE '%@la30app.local'
        AND (p.company_ids IS NULL OR cardinality(p.company_ids) = 0 OR p.company_ids @> ARRAY[v_la30_id])
    ) THEN
      RAISE EXCEPTION 'El usuario destinatario no es válido o está inactivo';
    END IF;
    v_target_recipient := p_recipient_id;
    v_participant_id := p_recipient_id;
  ELSE
    v_target_recipient := v_super_admin_id;
    v_participant_id := v_uid;
  END IF;

  v_initial_read_at := CASE WHEN v_uid = v_target_recipient THEN now() ELSE NULL END;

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
    last_message_read_at,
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
    v_initial_read_at,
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
      is_system_generated,
      read_at
    ) VALUES (
      v_ticket.id,
      v_uid,
      v_target_recipient,
      v_clean_body,
      COALESCE(p_attachments, '[]'::jsonb),
      COALESCE(p_is_auto_error, FALSE),
      v_initial_read_at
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

-- Actualizar send_pqrs_message para permitir roles POS de La 30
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
  v_read_at TIMESTAMPTZ;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT private.is_pqrs_la30_user() THEN
    RAISE EXCEPTION 'Solo usuarios activos del POS de La 30 pueden enviar mensajes PQRS';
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

  v_read_at := CASE WHEN v_uid = v_recipient THEN now() ELSE NULL END;

  INSERT INTO public.pqrs_messages (
    ticket_id,
    sender_id,
    recipient_id,
    body,
    attachments,
    is_system_generated,
    read_at
  ) VALUES (
    p_ticket_id,
    v_uid,
    v_recipient,
    v_clean_body,
    COALESCE(p_attachments, '[]'::jsonb),
    COALESCE(p_is_system_generated, FALSE),
    v_read_at
  )
  RETURNING * INTO v_message;

  RETURN to_jsonb(v_message);
END;
$$;
