-- ============================================================================
-- SCRIPT 40: Confirmaciones de Lectura (Visto / No Visto) en PQRS
-- Fecha: 2026-12-25
-- Descripción:
--   1. Agrega `last_message_read_at` a `pqrs_tickets` para reflejar en lista
--      y Buzón si el último mensaje enviado ya fue abierto/leído por su
--      destinatario o si aún no lo ha visto.
--   2. Actualiza el trigger `private.trg_sync_pqrs_ticket_on_message()` para
--      reiniciar o registrar `last_message_read_at` al insertar un mensaje.
--   3. Actualiza `create_pqrs_ticket`, `send_pqrs_message` y `mark_pqrs_ticket_read`
--      para mantener sincronizado `pqrs_messages.read_at` y `last_message_read_at`
--      y emitir eventos Realtime `UPDATE` exactos al abrir cada conversación.
-- ============================================================================

ALTER TABLE public.pqrs_tickets
  ADD COLUMN IF NOT EXISTS last_message_read_at TIMESTAMPTZ;

COMMENT ON COLUMN public.pqrs_tickets.last_message_read_at IS
  'Fecha/hora en que el destinatario abrió o leyó el último mensaje del hilo (NULL si aún no lo ha visto).';

-- Backfill seguro para hilos existentes cuyo último mensaje ya fue marcado como leído
UPDATE public.pqrs_tickets t
SET last_message_read_at = COALESCE(
  (
    SELECT m.read_at
    FROM public.pqrs_messages m
    WHERE m.ticket_id = t.id
    ORDER BY m.created_at DESC
    LIMIT 1
  ),
  t.last_message_read_at
)
WHERE t.last_message_read_at IS NULL
  AND (
    (t.last_message_by = t.participant_admin_id AND t.unread_by_super_admin = FALSE)
    OR (t.last_message_by <> t.participant_admin_id AND t.unread_by_participant = FALSE)
  );

-- Actualizar trigger de sincronización de mensajes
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
    last_message_read_at  = NEW.read_at,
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

-- Actualizar create_pqrs_ticket para auto-marcar leído únicamente si remitente y destinatario coinciden (auto-nota)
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

-- Actualizar send_pqrs_message para respetar read_at automático solo cuando sender=recipient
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

-- Actualizar mark_pqrs_ticket_read para estampar read_at y last_message_read_at solo para el destinatario real
CREATE OR REPLACE FUNCTION public.mark_pqrs_ticket_read(p_ticket_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_is_super BOOLEAN;
  v_now TIMESTAMPTZ := now();
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT private.can_access_pqrs_ticket(p_ticket_id) THEN
    RETURN;
  END IF;

  v_is_super := private.is_pqrs_super_admin();

  UPDATE public.pqrs_messages
  SET read_at = v_now
  WHERE ticket_id = p_ticket_id
    AND recipient_id = v_uid
    AND sender_id <> v_uid
    AND read_at IS NULL;

  IF v_is_super THEN
    UPDATE public.pqrs_tickets
    SET
      unread_by_super_admin = FALSE,
      last_message_read_at = CASE
        WHEN last_message_by IS DISTINCT FROM v_uid AND last_message_read_at IS NULL
        THEN v_now
        ELSE last_message_read_at
      END
    WHERE id = p_ticket_id
      AND (
        unread_by_super_admin = TRUE
        OR (last_message_by IS DISTINCT FROM v_uid AND last_message_read_at IS NULL)
      );
  ELSE
    UPDATE public.pqrs_tickets
    SET
      unread_by_participant = FALSE,
      last_message_read_at = CASE
        WHEN last_message_by IS DISTINCT FROM v_uid AND last_message_read_at IS NULL
        THEN v_now
        ELSE last_message_read_at
      END
    WHERE id = p_ticket_id
      AND participant_admin_id = v_uid
      AND (
        unread_by_participant = TRUE
        OR (last_message_by IS DISTINCT FROM v_uid AND last_message_read_at IS NULL)
      );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.create_pqrs_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, BOOLEAN, JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.send_pqrs_message(UUID, TEXT, JSONB, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_pqrs_ticket_read(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_pqrs_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, BOOLEAN, JSONB, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.send_pqrs_message(UUID, TEXT, JSONB, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_pqrs_ticket_read(UUID) TO authenticated, service_role;
