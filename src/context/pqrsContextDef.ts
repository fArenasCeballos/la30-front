import { createContext } from "react";
import type {
  CapturedAudio,
  CapturedScreenshot,
  PendingSystemErrorReport,
  PqrsContact,
  PqrsErrorContext,
  PqrsMessage,
  PqrsPriority,
  PqrsStatus,
  PqrsTicket,
  PqrsType,
} from "@/types";

export interface CreatePqrsInput {
  pqrsType: PqrsType;
  moduleKey: string;
  moduleLabel: string;
  subject: string;
  body: string;
  priority: PqrsPriority;
  recipientId?: string | null;
  isAutoError?: boolean;
  errorContext?: PqrsErrorContext | null;
  screenshots?: CapturedScreenshot[];
  audios?: CapturedAudio[];
}

export interface PqrsContextValue {
  hasPqrsAccess: boolean;
  isSuperAdmin: boolean;
  canSeePromoBanner: boolean;
  tickets: PqrsTicket[];
  contacts: PqrsContact[];
  superAdminContact: PqrsContact | null;
  otherAdminContacts: PqrsContact[];
  unreadPqrsCount: number;
  loadingTickets: boolean;
  pendingErrorReport: PendingSystemErrorReport | null;
  dismissPendingError: (muteForSession?: boolean) => void;
  createTicket: (
    input: CreatePqrsInput,
  ) => Promise<{ ticket: PqrsTicket; initialMessage: PqrsMessage | null }>;
  sendMessage: (
    ticketId: string,
    body: string,
    screenshots?: CapturedScreenshot[],
    audios?: CapturedAudio[],
  ) => Promise<PqrsMessage>;
  markTicketRead: (ticketId: string) => Promise<void>;
  updateTicketStatus: (
    ticketId: string,
    status: PqrsStatus,
  ) => Promise<PqrsTicket>;
  refreshPqrs: () => Promise<void>;
  getContactNameById: (id?: string | null) => string;
}

export const PqrsContext = createContext<PqrsContextValue | undefined>(
  undefined,
);
