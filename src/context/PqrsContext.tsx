import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { useCompany } from "@/context/CompanyContext";
import { useStore } from "@/context/StoreContext";
import {
  canAccessPqrs,
  canSeePqrsPromoBanner,
  isPqrsSuperAdminUser,
  isTicketUnreadForUser,
} from "@/lib/pqrsConstants";
import {
  createPqrsTicketWithMessage,
  fetchPqrsContacts,
  fetchPqrsTickets,
  markPqrsTicketRead,
  sendPqrsMessageWithAttachments,
  updatePqrsTicketStatus,
} from "@/lib/pqrsService";
import {
  installGlobalPqrsFetchInterceptor,
  reportSystemErrorForPqrs,
  setPqrsErrorAlertsMutedForSession,
  setPqrsErrorMonitorEnabled,
  subscribePqrsSystemErrors,
} from "@/lib/pqrsErrorBus";
import { formatPqrsAttachmentsPreview } from "@/lib/pqrsMediaUtils";
import { PqrsContext, type CreatePqrsInput } from "./pqrsContextDef";
import { SystemErrorPqrsDialog } from "@/components/pqrs/SystemErrorPqrsDialog";
import type {
  CapturedAudio,
  CapturedScreenshot,
  PendingSystemErrorReport,
  PqrsMessage,
  PqrsStatus,
  PqrsTicket,
} from "@/types";

function playPqrsMailboxChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.28);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.28);
  } catch {
    // Audio bloqueado por el navegador antes de interacción
  }
}

export function PqrsProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { activeCompany } = useCompany();
  const { activeStore } = useStore();
  const queryClient = useQueryClient();

  const hasPqrsAccess = useMemo(
    () => !authLoading && canAccessPqrs(user, activeCompany),
    [authLoading, user, activeCompany],
  );

  const isSuperAdmin = useMemo(
    () => hasPqrsAccess && isPqrsSuperAdminUser(user),
    [hasPqrsAccess, user],
  );

  const canSeePromoBanner = useMemo(
    () => !authLoading && canSeePqrsPromoBanner(user, activeCompany),
    [authLoading, user, activeCompany],
  );

  const [pendingErrorReport, setPendingErrorReport] =
    useState<PendingSystemErrorReport | null>(null);

  const activeUserIdRef = useRef<string | null>(user?.id ?? null);
  useEffect(() => {
    activeUserIdRef.current = user?.id ?? null;
  }, [user?.id]);

  // ── Queries PQRS (usuarios autorizados del POS de La 30) ──────────────────
  const ticketsQueryKey = useMemo(
    () => ["pqrs-tickets", user?.id ?? "anon", activeCompany?.id ?? "none"],
    [user?.id, activeCompany?.id],
  );

  const contactsQueryKey = useMemo(
    () => ["pqrs-contacts", user?.id ?? "anon", activeCompany?.id ?? "none"],
    [user?.id, activeCompany?.id],
  );

  const {
    data: tickets = [],
    isLoading: loadingTickets,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ticketsQueryKey,
    queryFn: fetchPqrsTickets,
    enabled: hasPqrsAccess,
    staleTime: 30_000,
  });

  const { data: contacts = [], refetch: refetchContacts } = useQuery({
    queryKey: contactsQueryKey,
    queryFn: fetchPqrsContacts,
    enabled: hasPqrsAccess,
    staleTime: 5 * 60_000,
  });

  const superAdminContact = useMemo(
    () => contacts.find((c) => c.is_super_admin) ?? null,
    [contacts],
  );

  const otherAdminContacts = useMemo(
    () => contacts.filter((c) => !c.is_super_admin && c.id !== user?.id),
    [contacts, user?.id],
  );

  const unreadPqrsCount = useMemo(
    () =>
      tickets.filter((ticket) => isTicketUnreadForUser(ticket, user)).length,
    [tickets, user],
  );

  const getContactNameById = useCallback(
    (id?: string | null) => {
      if (!id) return "Usuario";
      const found = contacts.find((c) => c.id === id);
      if (found) return found.name;
      if (user && user.id === id) return user.name;
      return "Usuario La 30";
    },
    [contacts, user],
  );

  // ── Realtime de tickets y mensajes PQRS ───────────────────────────────────
  useEffect(() => {
    if (!hasPqrsAccess || !user?.id) return;

    let channel: ReturnType<typeof supabase.channel> | null = null;
    const timer = window.setTimeout(() => {
      channel = supabase
        .channel(`pqrs-realtime-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "pqrs_tickets",
          },
          (payload) => {
            if (
              payload.eventType === "INSERT" ||
              payload.eventType === "UPDATE"
            ) {
              const incoming = payload.new as PqrsTicket;
              if (!incoming?.id) return;
              queryClient.setQueryData(
                ticketsQueryKey,
                (old: PqrsTicket[] | undefined) => {
                  const list = old ?? [];
                  const exists = list.some((t) => t.id === incoming.id);
                  const merged = exists
                    ? list.map((t) => (t.id === incoming.id ? incoming : t))
                    : [incoming, ...list];
                  return [...merged].sort(
                    (a, b) =>
                      new Date(b.last_message_at).getTime() -
                      new Date(a.last_message_at).getTime(),
                  );
                },
              );
            }
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "pqrs_messages",
          },
          (payload) => {
            if (payload.eventType === "UPDATE") {
              const updatedMsg = payload.new as PqrsMessage;
              if (!updatedMsg?.id) return;

              queryClient.setQueryData(
                ["pqrs-messages", updatedMsg.ticket_id],
                (old: PqrsMessage[] | undefined) => {
                  if (!old) return old;
                  return old.map((m) =>
                    m.id === updatedMsg.id ? { ...m, ...updatedMsg } : m,
                  );
                },
              );
              return;
            }

            if (payload.eventType !== "INSERT") return;
            const incomingMsg = payload.new as PqrsMessage;
            if (!incomingMsg?.id) return;

            queryClient.setQueryData(
              ["pqrs-messages", incomingMsg.ticket_id],
              (old: PqrsMessage[] | undefined) => {
                if (!old) return old;
                if (old.some((m) => m.id === incomingMsg.id)) return old;
                return [...old, incomingMsg];
              },
            );

            void queryClient.invalidateQueries({ queryKey: ticketsQueryKey });

            const currentUid = activeUserIdRef.current;
            if (currentUid && incomingMsg.sender_id !== currentUid) {
              playPqrsMailboxChime();
              toast.info("Nuevo mensaje en Buzón PQRS", {
                description:
                  incomingMsg.body?.slice(0, 90) ||
                  formatPqrsAttachmentsPreview(incomingMsg.attachments) ||
                  "Se recibió un archivo adjunto.",
              });
            }
          },
        )
        .subscribe();
    }, 200);

    return () => {
      window.clearTimeout(timer);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [hasPqrsAccess, user?.id, queryClient, ticketsQueryKey]);

  // ── Monitor automático de fallos del sistema (usuarios POS La 30) ───────────
  useEffect(() => {
    setPqrsErrorMonitorEnabled(hasPqrsAccess);
    if (!hasPqrsAccess) {
      setPendingErrorReport(null);
      return;
    }

    installGlobalPqrsFetchInterceptor();

    const unsubscribe = subscribePqrsSystemErrors((report) => {
      setPendingErrorReport((current) => current ?? report);
    });

    const handleWindowError = (event: ErrorEvent) => {
      const err =
        event.error ?? event.message ?? "Error de ejecución en JavaScript";
      void reportSystemErrorForPqrs({
        error: err,
        source: "window_error",
      });
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      void reportSystemErrorForPqrs({
        error: event.reason ?? "Promesa rechazada sin capturar",
        source: "unhandled_rejection",
      });
    };

    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    return () => {
      setPqrsErrorMonitorEnabled(false);
      unsubscribe();
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener(
        "unhandledrejection",
        handleUnhandledRejection,
      );
    };
  }, [hasPqrsAccess]);

  const dismissPendingError = useCallback((muteForSession?: boolean) => {
    if (muteForSession) {
      setPqrsErrorAlertsMutedForSession(true);
    }
    setPendingErrorReport(null);
  }, []);

  // ── Operaciones PQRS ──────────────────────────────────────────────────────
  const createTicket = useCallback(
    async (input: CreatePqrsInput) => {
      if (!user?.id) {
        throw new Error("Sesión no disponible");
      }

      const result = await createPqrsTicketWithMessage({
        userId: user.id,
        pqrsType: input.pqrsType,
        moduleKey: input.moduleKey,
        moduleLabel: input.moduleLabel,
        subject: input.subject,
        body: input.body,
        priority: input.priority,
        storeId: activeStore?.id ?? null,
        recipientId: input.recipientId ?? null,
        isAutoError: input.isAutoError,
        errorContext: input.errorContext,
        screenshots: input.screenshots,
        audios: input.audios,
      });

      queryClient.setQueryData(
        ticketsQueryKey,
        (old: PqrsTicket[] | undefined) => {
          const list = old ?? [];
          const filtered = list.filter((t) => t.id !== result.ticket.id);
          return [result.ticket, ...filtered];
        },
      );

      if (result.initialMessage) {
        queryClient.setQueryData(
          ["pqrs-messages", result.ticket.id],
          [result.initialMessage],
        );
      }

      return result;
    },
    [user, activeStore, queryClient, ticketsQueryKey],
  );

  const sendMessage = useCallback(
    async (
      ticketId: string,
      body: string,
      screenshots: CapturedScreenshot[] = [],
      audios: CapturedAudio[] = [],
    ) => {
      if (!user?.id) {
        throw new Error("Sesión no disponible");
      }

      const message = await sendPqrsMessageWithAttachments({
        ticketId,
        userId: user.id,
        body,
        screenshots,
        audios,
      });

      queryClient.setQueryData(
        ["pqrs-messages", ticketId],
        (old: PqrsMessage[] | undefined) => {
          const list = old ?? [];
          if (list.some((m) => m.id === message.id)) return list;
          return [...list, message];
        },
      );

      void queryClient.invalidateQueries({ queryKey: ticketsQueryKey });
      return message;
    },
    [user, queryClient, ticketsQueryKey],
  );

  const markTicketRead = useCallback(
    async (ticketId: string) => {
      if (!user?.id) return;

      const nowIso = new Date().toISOString();

      queryClient.setQueryData(
        ticketsQueryKey,
        (old: PqrsTicket[] | undefined) => {
          if (!old) return old;
          return old.map((t) => {
            if (t.id !== ticketId) return t;
            const shouldStampReadAt =
              t.last_message_by &&
              t.last_message_by !== user.id &&
              !t.last_message_read_at;
            return {
              ...t,
              last_message_read_at: shouldStampReadAt
                ? nowIso
                : t.last_message_read_at,
              unread_by_super_admin: isSuperAdmin
                ? false
                : t.unread_by_super_admin,
              unread_by_participant: !isSuperAdmin
                ? false
                : t.unread_by_participant,
            };
          });
        },
      );

      queryClient.setQueryData(
        ["pqrs-messages", ticketId],
        (old: PqrsMessage[] | undefined) => {
          if (!old) return old;
          return old.map((m) => {
            if (
              m.recipient_id === user.id &&
              m.sender_id !== user.id &&
              !m.read_at
            ) {
              return { ...m, read_at: nowIso };
            }
            return m;
          });
        },
      );

      try {
        await markPqrsTicketRead(ticketId);
      } catch (err) {
        console.warn("No se pudo marcar lectura de ticket PQRS:", err);
      }
    },
    [user, queryClient, ticketsQueryKey, isSuperAdmin],
  );

  const updateTicketStatus = useCallback(
    async (ticketId: string, status: PqrsStatus) => {
      const updated = await updatePqrsTicketStatus(ticketId, status);
      queryClient.setQueryData(
        ticketsQueryKey,
        (old: PqrsTicket[] | undefined) => {
          if (!old) return old;
          return old.map((t) => (t.id === updated.id ? updated : t));
        },
      );
      return updated;
    },
    [queryClient, ticketsQueryKey],
  );

  const refreshPqrs = useCallback(async () => {
    await Promise.all([refetchTickets(), refetchContacts()]);
  }, [refetchTickets, refetchContacts]);

  const value = useMemo(
    () => ({
      hasPqrsAccess,
      isSuperAdmin,
      canSeePromoBanner,
      tickets,
      contacts,
      superAdminContact,
      otherAdminContacts,
      unreadPqrsCount,
      loadingTickets,
      pendingErrorReport,
      dismissPendingError,
      createTicket,
      sendMessage,
      markTicketRead,
      updateTicketStatus,
      refreshPqrs,
      getContactNameById,
    }),
    [
      hasPqrsAccess,
      isSuperAdmin,
      canSeePromoBanner,
      tickets,
      contacts,
      superAdminContact,
      otherAdminContacts,
      unreadPqrsCount,
      loadingTickets,
      pendingErrorReport,
      dismissPendingError,
      createTicket,
      sendMessage,
      markTicketRead,
      updateTicketStatus,
      refreshPqrs,
      getContactNameById,
    ],
  );

  const handleErrorReportSubmit = useCallback(
    async (input: CreatePqrsInput) => {
      const res = await createTicket(input);
      return { ticketId: res.ticket.id };
    },
    [createTicket],
  );

  return (
    <PqrsContext.Provider value={value}>
      {children}
      {hasPqrsAccess && (
        <SystemErrorPqrsDialog
          report={pendingErrorReport}
          superAdminName={superAdminContact?.name || "Andrés Felipe Arenas"}
          onDismiss={dismissPendingError}
          onSubmitReport={handleErrorReportSubmit}
        />
      )}
    </PqrsContext.Provider>
  );
}
