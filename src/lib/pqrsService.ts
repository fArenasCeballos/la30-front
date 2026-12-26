import { supabase } from "@/lib/supabase";
import { formatPqrsAttachmentsPreview } from "@/lib/pqrsMediaUtils";
import type {
  CapturedAudio,
  CapturedScreenshot,
  PqrsAttachment,
  PqrsContact,
  PqrsErrorContext,
  PqrsMessage,
  PqrsPriority,
  PqrsStatus,
  PqrsTicket,
  PqrsType,
} from "@/types";

const PQRS_BUCKET = "pqrs-screenshots";
const SIGNED_URL_TTL_SECONDS = 3600;
const SIGNED_URL_CACHE_MS = 45 * 60 * 1000;

interface CachedSignedUrl {
  url: string;
  expiresAt: number;
}

const signedUrlCache = new Map<string, CachedSignedUrl>();

export async function fetchPqrsContacts(): Promise<PqrsContact[]> {
  const { data, error } = await supabase.rpc("get_pqrs_contacts" as never);
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as PqrsContact[];
}

export async function fetchPqrsTickets(): Promise<PqrsTicket[]> {
  const { data, error } = await supabase
    .from("pqrs_tickets" as never)
    .select("*")
    .order("last_message_at", { ascending: false })
    .limit(200);

  if (error) throw error;
  return (Array.isArray(data) ? data : []) as unknown as PqrsTicket[];
}

export async function fetchPqrsMessages(
  ticketId: string,
): Promise<PqrsMessage[]> {
  const { data, error } = await supabase
    .from("pqrs_messages" as never)
    .select("*")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (Array.isArray(data) ? data : []) as unknown as PqrsMessage[];
}

export async function uploadPqrsAttachments(
  ticketId: string,
  userId: string,
  screenshots: CapturedScreenshot[] = [],
  audios: CapturedAudio[] = [],
): Promise<PqrsAttachment[]> {
  if (!screenshots.length && !audios.length) return [];

  const uploaded: PqrsAttachment[] = [];

  for (let i = 0; i < screenshots.length; i += 1) {
    const shot = screenshots[i];
    const safeName = shot.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const objectPath = `${ticketId}/${userId}/${Date.now()}-${i}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from(PQRS_BUCKET)
      .upload(objectPath, shot.blob, {
        contentType: shot.mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(
        `No se pudo subir el pantallazo "${shot.fileName}": ${uploadError.message}`,
      );
    }

    uploaded.push({
      path: objectPath,
      file_name: shot.fileName,
      mime_type: shot.mimeType,
      size_bytes: shot.sizeBytes,
      uploaded_at: new Date().toISOString(),
      kind: "image",
    });
  }

  for (let i = 0; i < audios.length; i += 1) {
    const audio = audios[i];
    const safeName = audio.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const objectPath = `${ticketId}/${userId}/${Date.now()}-a${i}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from(PQRS_BUCKET)
      .upload(objectPath, audio.blob, {
        contentType: audio.mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(
        `No se pudo subir la nota de voz "${audio.fileName}": ${uploadError.message}`,
      );
    }

    uploaded.push({
      path: objectPath,
      file_name: audio.fileName,
      mime_type: audio.mimeType,
      size_bytes: audio.sizeBytes,
      uploaded_at: new Date().toISOString(),
      kind: "audio",
      duration_seconds: audio.durationSeconds,
      waveform: audio.waveform,
    });
  }

  return uploaded;
}

export async function uploadPqrsScreenshots(
  ticketId: string,
  userId: string,
  screenshots: CapturedScreenshot[],
): Promise<PqrsAttachment[]> {
  return uploadPqrsAttachments(ticketId, userId, screenshots, []);
}

export async function getSignedPqrsScreenshotUrl(
  objectPath: string,
): Promise<string | null> {
  if (!objectPath) return null;

  const cached = signedUrlCache.get(objectPath);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  const { data, error } = await supabase.storage
    .from(PQRS_BUCKET)
    .createSignedUrl(objectPath, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    console.warn("No se pudo firmar URL de pantallazo PQRS:", error);
    return null;
  }

  signedUrlCache.set(objectPath, {
    url: data.signedUrl,
    expiresAt: Date.now() + SIGNED_URL_CACHE_MS,
  });

  return data.signedUrl;
}

export interface CreatePqrsTicketInput {
  userId: string;
  pqrsType: PqrsType;
  moduleKey: string;
  moduleLabel: string;
  subject: string;
  body: string;
  priority: PqrsPriority;
  storeId?: string | null;
  recipientId?: string | null;
  isAutoError?: boolean;
  errorContext?: PqrsErrorContext | null;
  screenshots?: CapturedScreenshot[];
  audios?: CapturedAudio[];
}

export async function createPqrsTicketWithMessage(
  input: CreatePqrsTicketInput,
): Promise<{ ticket: PqrsTicket; initialMessage: PqrsMessage | null }> {
  const screenshots = input.screenshots ?? [];
  const audios = input.audios ?? [];
  const hasAttachments = screenshots.length > 0 || audios.length > 0;

  // Si hay adjuntos (pantallazos o audio), primero creamos el ticket para validar RLS
  // de Storage en la carpeta {ticket_id}/{user_id}/ y luego adjuntamos el mensaje completo.
  const { data, error } = await supabase.rpc(
    "create_pqrs_ticket" as never,
    {
      p_pqrs_type: input.pqrsType,
      p_module_key: input.moduleKey,
      p_module_label: input.moduleLabel,
      p_subject: input.subject.trim(),
      p_initial_body: hasAttachments ? null : input.body.trim(),
      p_priority: input.priority,
      p_store_id: input.storeId ?? null,
      p_recipient_id: input.recipientId ?? null,
      p_is_auto_error: Boolean(input.isAutoError),
      p_error_context: input.errorContext ?? null,
      p_attachments: [],
    } as never,
  );

  if (error) throw error;

  const parsed = data as {
    ticket: PqrsTicket;
    initial_message: PqrsMessage | null;
  };
  const ticket = parsed.ticket;

  if (!hasAttachments) {
    return { ticket, initialMessage: parsed.initial_message };
  }

  const attachments = await uploadPqrsAttachments(
    ticket.id,
    input.userId,
    screenshots,
    audios,
  );

  const message = await sendPqrsMessageWithAttachments({
    ticketId: ticket.id,
    userId: input.userId,
    body: input.body,
    isSystemGenerated: Boolean(input.isAutoError),
    preUploadedAttachments: attachments,
  });

  return {
    ticket: {
      ...ticket,
      last_message_preview:
        input.body.trim().slice(0, 140) ||
        formatPqrsAttachmentsPreview(attachments),
      last_message_at: message.created_at,
      last_message_by: input.userId,
    },
    initialMessage: message,
  };
}

export interface SendPqrsMessageInput {
  ticketId: string;
  userId: string;
  body: string;
  screenshots?: CapturedScreenshot[];
  audios?: CapturedAudio[];
  preUploadedAttachments?: PqrsAttachment[];
  isSystemGenerated?: boolean;
}

export async function sendPqrsMessageWithAttachments(
  input: SendPqrsMessageInput,
): Promise<PqrsMessage> {
  const uploaded =
    input.preUploadedAttachments ??
    (await uploadPqrsAttachments(
      input.ticketId,
      input.userId,
      input.screenshots ?? [],
      input.audios ?? [],
    ));

  const { data, error } = await supabase.rpc(
    "send_pqrs_message" as never,
    {
      p_ticket_id: input.ticketId,
      p_body: input.body.trim(),
      p_attachments: uploaded,
      p_is_system_generated: Boolean(input.isSystemGenerated),
    } as never,
  );

  if (error) throw error;
  return data as unknown as PqrsMessage;
}

export async function markPqrsTicketRead(ticketId: string): Promise<void> {
  const { error } = await supabase.rpc(
    "mark_pqrs_ticket_read" as never,
    { p_ticket_id: ticketId } as never,
  );
  if (error) throw error;
}

export async function updatePqrsTicketStatus(
  ticketId: string,
  status: PqrsStatus,
): Promise<PqrsTicket> {
  const { data, error } = await supabase.rpc(
    "update_pqrs_ticket_status" as never,
    { p_ticket_id: ticketId, p_status: status } as never,
  );
  if (error) throw error;
  return data as unknown as PqrsTicket;
}
