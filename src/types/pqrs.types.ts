import type { Enums } from "./database.types";

export type PqrsType =
  "peticion" | "queja" | "reclamo" | "sugerencia" | "fallo_sistema";

export type PqrsStatus = "abierto" | "en_revision" | "resuelto" | "cerrado";

export type PqrsPriority = "baja" | "media" | "alta" | "critica";

export type PqrsErrorSource =
  | "react_boundary"
  | "window_error"
  | "unhandled_rejection"
  | "query_cache"
  | "mutation_cache"
  | "network_rpc"
  | "manual";

export type PqrsAttachmentKind = "image" | "audio";

export interface PqrsAttachment {
  path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at?: string;
  kind?: PqrsAttachmentKind;
  duration_seconds?: number;
  waveform?: number[];
}

export interface PqrsErrorContext {
  route: string;
  detected_module_key: string;
  detected_module_label: string;
  error_source: PqrsErrorSource;
  raw_error_message: string;
  spanish_summary: string;
  technical_details: string;
  http_status?: number | null;
  store_name?: string | null;
  company_name?: string | null;
  app_version: string;
  user_agent?: string;
  occurred_at: string;
}

export interface PqrsTicket {
  id: string;
  ticket_code: string;
  company_id: string;
  store_id: string | null;
  pqrs_type: PqrsType;
  module_key: string;
  module_label: string;
  subject: string;
  status: PqrsStatus;
  priority: PqrsPriority;
  created_by: string;
  participant_admin_id: string;
  recipient_id: string;
  is_auto_error: boolean;
  error_context: PqrsErrorContext | null;
  last_message_preview: string | null;
  last_message_at: string;
  last_message_by: string | null;
  last_message_read_at: string | null;
  unread_by_super_admin: boolean;
  unread_by_participant: boolean;
  created_at: string;
  updated_at: string;
}

export interface PqrsMessage {
  id: string;
  ticket_id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  attachments: PqrsAttachment[];
  is_system_generated: boolean;
  read_at: string | null;
  created_at: string;
}

export interface PqrsContact {
  id: string;
  name: string;
  email: string;
  role?: Enums<"user_role">;
  is_super_admin: boolean;
}

export interface CapturedScreenshot {
  id: string;
  fileName: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  blob: Blob;
  previewUrl: string;
  sizeBytes: number;
  isAutoCaptured: boolean;
}

export interface CapturedAudio {
  id: string;
  fileName: string;
  mimeType: string;
  blob: Blob;
  previewUrl: string;
  sizeBytes: number;
  durationSeconds: number;
  waveform: number[];
}

export interface PqrsModuleOption {
  key: string;
  label: string;
  description: string;
  badgeClass: string;
  dotClass: string;
}

export interface PendingSystemErrorReport {
  id: string;
  source: PqrsErrorSource;
  route: string;
  moduleKey: string;
  moduleLabel: string;
  rawMessage: string;
  spanishSummary: string;
  technicalDetails: string;
  suggestedSubject: string;
  suggestedBody: string;
  suggestedPriority: PqrsPriority;
  httpStatus: number | null;
  occurredAt: string;
  screenshot: CapturedScreenshot | null;
}
