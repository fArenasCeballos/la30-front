-- ============================================================================
-- SCRIPT 42: Soporte de Notas de Voz y Adjuntos de Audio en PQRS
-- Fecha: 2026-12-26
-- Descripción:
--   1. Amplía el bucket privado `pqrs-screenshots` a 10 MB e incluye tipos MIME
--      de audio estándar (webm Opus, mp4/m4a iOS Safari, ogg, mpeg, wav, aac).
--   2. Actualiza el trigger `private.trg_sync_pqrs_ticket_on_message()` para
--      generar previsualizaciones claras cuando un mensaje contiene notas de
--      voz ("🎤 Nota de voz") o combinación con pantallazos.
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'pqrs-screenshots',
  'pqrs-screenshots',
  FALSE,
  10485760,
  ARRAY[
    'image/png',
    'image/jpeg',
    'image/webp',
    'audio/webm',
    'audio/mp4',
    'audio/m4a',
    'audio/x-m4a',
    'audio/mpeg',
    'audio/mp3',
    'audio/ogg',
    'audio/wav',
    'audio/aac'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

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
  v_audio_count INTEGER := 0;
  v_image_count INTEGER := 0;
  v_first_duration NUMERIC;
  v_dur_secs INTEGER;
BEGIN
  v_super_admin_id := private.pqrs_super_admin_id();
  v_att_count := CASE
    WHEN jsonb_typeof(NEW.attachments) = 'array' THEN jsonb_array_length(NEW.attachments)
    ELSE 0
  END;

  IF v_att_count > 0 THEN
    SELECT
      COUNT(*) FILTER (
        WHERE lower(COALESCE(elem->>'kind', '')) = 'audio'
           OR lower(COALESCE(elem->>'mime_type', '')) LIKE 'audio/%'
      ),
      COUNT(*) FILTER (
        WHERE NOT (
          lower(COALESCE(elem->>'kind', '')) = 'audio'
          OR lower(COALESCE(elem->>'mime_type', '')) LIKE 'audio/%'
        )
      )
    INTO v_audio_count, v_image_count
    FROM jsonb_array_elements(NEW.attachments) AS elem;
  END IF;

  v_preview := NULLIF(trim(regexp_replace(COALESCE(NEW.body, ''), E'[\\r\\n]+', ' ', 'g')), '');
  IF v_preview IS NULL AND v_att_count > 0 THEN
    IF v_audio_count > 0 AND v_image_count > 0 THEN
      v_preview := '🎤 Nota de voz y pantallazo(s) adjunto(s)';
    ELSIF v_audio_count = 1 THEN
      BEGIN
        v_first_duration := (NEW.attachments->0->>'duration_seconds')::numeric;
      EXCEPTION WHEN OTHERS THEN
        v_first_duration := NULL;
      END;
      IF v_first_duration IS NOT NULL AND v_first_duration >= 0 THEN
        v_dur_secs := GREATEST(0, round(v_first_duration)::integer);
        v_preview := format('🎤 Nota de voz (%s:%s)', v_dur_secs / 60, lpad((v_dur_secs % 60)::text, 2, '0'));
      ELSE
        v_preview := '🎤 Nota de voz';
      END IF;
    ELSIF v_audio_count > 1 THEN
      v_preview := format('🎤 %s notas de voz', v_audio_count);
    ELSE
      v_preview := format('📷 %s pantallazo(s) adjunto(s)', v_att_count);
    END IF;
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
