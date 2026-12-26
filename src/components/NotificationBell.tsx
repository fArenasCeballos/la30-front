import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useNotifications } from "@/context/NotificationContext";
import { usePqrs } from "@/hooks/usePqrs";
import { useAuth } from "@/context/AuthContext";
import {
  buildPqrsUrl,
  getOutgoingTicketReadState,
  getPqrsRoleLabel,
  isTicketUnreadForUser,
  PQRS_STATUS_META,
} from "@/lib/pqrsConstants";
import {
  Bell,
  Check,
  CheckCheck,
  Trash2,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  BellRing,
  Inbox,
  Send,
  ArrowRight,
  Reply,
  Loader2,
  Mail,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Notification, PqrsTicket } from "@/types";

function formatNotifTime(dateStr: string | undefined | null): string {
  if (!dateStr) return "--";
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return "--";
  const now = new Date();
  const diffMs = Math.abs(now.getTime() - date.getTime());
  const diffMinutes = Math.floor(diffMs / 60000);

  if (diffMinutes < 1) return "Justo ahora";
  if (diffMinutes < 60) return `Hace ${diffMinutes}m`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `Hace ${diffHours}h`;

  return date.toLocaleDateString("es-CO", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function extractTitleEmoji(title?: string | null): string | undefined {
  if (!title) return undefined;
  try {
    const match = title.match(/[\p{Extended_Pictographic}]/u);
    return match ? match[0] : undefined;
  } catch {
    return undefined;
  }
}

function sanitizeNotificationTitle(title?: string | null): string {
  if (!title) return "";
  try {
    return title.replace(/[\p{Extended_Pictographic}\s]+$/u, "").trim();
  } catch {
    return title.trim();
  }
}

export interface NotificationBellProps {
  ecosystem?: "restaurant" | "kiosk";
}

export function NotificationBell({
  ecosystem: _ecosystem = "restaurant",
}: NotificationBellProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    notifications,
    unreadCount,
    markAllRead,
    markAsRead,
    clearNotifications,
  } = useNotifications();

  const {
    hasPqrsAccess,
    isSuperAdmin,
    tickets,
    otherAdminContacts,
    unreadPqrsCount,
    sendMessage,
    markTicketRead,
    getContactNameById,
  } = usePqrs();

  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<"alerts" | "mailbox">("alerts");
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [replyingTicketId, setReplyingTicketId] = useState<string | null>(null);
  const [quickReplyText, setQuickReplyText] = useState("");
  const [isSendingQuickReply, setIsSendingQuickReply] = useState(false);
  const [composeTargetAdminId, setComposeTargetAdminId] = useState<string>("");

  const totalBadgeCount = unreadCount + (hasPqrsAccess ? unreadPqrsCount : 0);

  const displayedNotifications = useMemo(() => {
    if (filter === "unread") {
      return notifications.filter((n) => !n.read);
    }
    return notifications;
  }, [notifications, filter]);

  const mailboxTickets = useMemo(() => tickets.slice(0, 12), [tickets]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen && hasPqrsAccess && unreadPqrsCount > 0 && unreadCount === 0) {
      setSection("mailbox");
    }
  };

  const handleOpenTicketInModule = (ticket: PqrsTicket) => {
    void markTicketRead(ticket.id);
    setOpen(false);
    navigate(buildPqrsUrl(user?.role, { ticketId: ticket.id }));
  };

  const handleOpenNewForRecipient = (recipientId?: string) => {
    setOpen(false);
    navigate(
      buildPqrsUrl(user?.role, {
        isNew: true,
        recipientId: recipientId || undefined,
      }),
    );
  };

  const handleSendQuickReply = async (ticket: PqrsTicket) => {
    const clean = quickReplyText.trim();
    if (!clean) return;
    setIsSendingQuickReply(true);
    try {
      await sendMessage(ticket.id, clean, []);
      await markTicketRead(ticket.id);
      setQuickReplyText("");
      setReplyingTicketId(null);
      const targetName = isSuperAdmin
        ? getContactNameById(ticket.participant_admin_id)
        : "Andrés Felipe Arenas";
      toast.success(`Respuesta enviada a ${targetName}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Error al enviar respuesta",
      );
    } finally {
      setIsSendingQuickReply(false);
    }
  };

  const renderIcon = (n: Notification) => {
    const titleEmoji = extractTitleEmoji(n.title);

    if (n.type === "warning") {
      return (
        <div className="size-8 rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/70 flex items-center justify-center shrink-0 shadow-2xs">
          <AlertTriangle className="size-4 text-amber-600" />
        </div>
      );
    }

    if (n.type === "success") {
      return (
        <div className="size-8 rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70 flex items-center justify-center shrink-0 shadow-2xs">
          <CheckCircle2 className="size-4 text-emerald-600" />
        </div>
      );
    }

    if (titleEmoji) {
      return (
        <div className="size-8 rounded-xl bg-slate-100 text-slate-700 ring-1 ring-slate-200/70 flex items-center justify-center shrink-0 text-base leading-none shadow-2xs">
          {titleEmoji}
        </div>
      );
    }

    return (
      <div className="size-8 rounded-xl bg-teal-50 text-teal-600 ring-1 ring-teal-200/70 flex items-center justify-center shrink-0 shadow-2xs">
        <Sparkles className="size-4 text-teal-600" />
      </div>
    );
  };

  const getTagBadge = (n: Notification) => {
    if (n.type === "warning") {
      return (
        <span className="text-[9px] font-black uppercase tracking-wider text-amber-700 bg-amber-100/80 px-1.5 py-0.5 rounded-md leading-none">
          Stock Bajo
        </span>
      );
    }
    if (n.type === "success") {
      return (
        <span className="text-[9px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded-md leading-none">
          Éxito
        </span>
      );
    }
    return null;
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Notificaciones${totalBadgeCount > 0 ? ` (${totalBadgeCount} pendientes)` : ""}`}
          className={cn(
            "relative size-9 rounded-xl flex items-center justify-center transition-all duration-300 border active:scale-95",
            hasPqrsAccess && unreadPqrsCount > 0
              ? "bg-teal-50/90 hover:bg-teal-100/80 border-teal-200 text-teal-800 shadow-2xs"
              : unreadCount > 0
                ? "bg-amber-50/80 hover:bg-amber-100/80 border-amber-200/80 text-amber-800 shadow-2xs"
                : "bg-slate-100/60 hover:bg-slate-200/60 border-slate-200/60 text-slate-600 hover:text-slate-900",
          )}
        >
          <Bell
            className={cn(
              "size-4 transition-transform duration-300",
              hasPqrsAccess && unreadPqrsCount > 0
                ? "text-teal-700 scale-105"
                : unreadCount > 0
                  ? "text-amber-600 scale-105"
                  : "",
            )}
          />
          {totalBadgeCount > 0 && (
            <span
              className={cn(
                "absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full text-white text-[9px] font-black flex items-center justify-center shadow-xs ring-2 ring-white animate-in zoom-in",
                hasPqrsAccess && unreadPqrsCount > 0
                  ? "bg-linear-to-r from-teal-600 to-sky-500"
                  : "bg-linear-to-r from-rose-500 to-amber-500",
              )}
            >
              {totalBadgeCount > 9 ? "9+" : totalBadgeCount}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        className={cn(
          "w-[calc(100vw-2rem)] p-0 rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-2xl shadow-slate-900/10 overflow-hidden",
          hasPqrsAccess ? "sm:w-105" : "sm:w-96",
        )}
        align="end"
        sideOffset={8}
      >
        {/* Top Mode Switcher when PQRS Mailbox is enabled */}
        {hasPqrsAccess && (
          <div className="p-2.5 bg-slate-100/70 border-b border-slate-200/70">
            <div className="grid grid-cols-2 gap-1.5 bg-slate-200/60 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setSection("alerts")}
                className={cn(
                  "py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                  section === "alerts"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <Bell className="size-3.5" />
                <span>Alertas</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSection("mailbox")}
                className={cn(
                  "py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                  section === "mailbox"
                    ? "bg-white text-teal-800 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <Inbox className="size-3.5 text-teal-600" />
                <span>Buzón PQRS</span>
                {unreadPqrsCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-teal-600 text-white text-[10px] font-black">
                    {unreadPqrsCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ═══ TAB 1: SYSTEM ALERTS (Original Preserved) ═══ */}
        {section === "alerts" && (
          <>
            <div className="p-3.5 pb-2.5 border-b border-slate-100 bg-slate-50/50">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <h4 className="font-display font-black text-sm text-slate-900 tracking-tight">
                    Notificaciones
                  </h4>
                  {unreadCount > 0 ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-200/70">
                      {unreadCount} nuevas
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center gap-1">
                      <Check className="size-2.5" /> Al día
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      title="Marcar todas como leídas"
                      onClick={() => markAllRead()}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:text-teal-900 hover:bg-teal-50 px-2 py-1 rounded-lg transition-colors"
                    >
                      <CheckCheck className="size-3.5" />
                      <span className="hidden sm:inline">Leer todo</span>
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      title="Limpiar todas las notificaciones"
                      onClick={() => clearNotifications()}
                      className="inline-flex items-center justify-center size-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {notifications.length > 0 && (
                <div className="flex items-center p-0.5 bg-slate-200/60 rounded-xl text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    className={`flex-1 py-1 px-2.5 rounded-lg text-center transition-all ${
                      filter === "all"
                        ? "bg-white text-slate-900 shadow-2xs font-bold"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    Todas ({notifications.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter("unread")}
                    className={`flex-1 py-1 px-2.5 rounded-lg text-center transition-all ${
                      filter === "unread"
                        ? "bg-white text-slate-900 shadow-2xs font-bold"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    No leídas ({unreadCount})
                  </button>
                </div>
              )}
            </div>

            <div className="max-h-80 sm:max-h-96 overflow-y-auto divide-y divide-slate-100/80 p-2 space-y-1">
              {displayedNotifications.length === 0 ? (
                <div className="py-10 px-4 text-center">
                  <div className="size-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mb-3 mx-auto ring-4 ring-teal-50/50">
                    <BellRing className="size-5 text-teal-600" />
                  </div>
                  <p className="text-xs font-black text-slate-800 tracking-tight mb-1">
                    {filter === "unread"
                      ? "¡No tienes notificaciones pendientes!"
                      : "Bandeja vacía"}
                  </p>
                  <p className="text-[11px] text-slate-400 max-w-50 mx-auto leading-relaxed">
                    {filter === "unread"
                      ? "Todas las novedades han sido leídas."
                      : "Te avisaremos de inmediato cuando haya alertas de pedidos o inventario."}
                  </p>
                </div>
              ) : (
                displayedNotifications.map((n) => {
                  const isUnread = !n.read;
                  const cleanTitle = sanitizeNotificationTitle(n.title);

                  return (
                    <div
                      key={n.id}
                      onClick={() => {
                        if (isUnread) markAsRead(n.id);
                      }}
                      className={`group relative flex items-start gap-3 p-3 rounded-xl transition-all duration-200 cursor-pointer ${
                        isUnread
                          ? "bg-amber-50/30 hover:bg-amber-50/60 border border-amber-200/50 shadow-2xs"
                          : "hover:bg-slate-50 border border-transparent"
                      }`}
                    >
                      {renderIcon(n)}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5 mb-1">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            {getTagBadge(n)}
                            {cleanTitle && (
                              <p
                                className={`text-xs truncate ${
                                  isUnread
                                    ? "font-bold text-slate-900"
                                    : "font-medium text-slate-700"
                                }`}
                              >
                                {cleanTitle}
                              </p>
                            )}
                          </div>

                          {isUnread && (
                            <span className="size-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
                          )}
                        </div>

                        <p
                          className={`text-xs leading-relaxed line-clamp-2 ${
                            isUnread
                              ? "text-slate-800 font-medium"
                              : "text-slate-500"
                          }`}
                        >
                          {n.message}
                        </p>

                        <div className="flex items-center justify-between mt-1.5">
                          <span className="text-[10px] font-medium text-slate-400 flex items-center gap-1">
                            <Clock className="size-2.5 text-slate-400" />
                            {formatNotifTime(n.created_at)}
                          </span>

                          {isUnread && (
                            <span className="text-[10px] font-bold text-teal-600 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                              <Check className="size-2.5" /> Marcar leída
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* ═══ TAB 2: BUZÓN PQRS PRIVADO POS LA 30 ═══ */}
        {section === "mailbox" && hasPqrsAccess && (
          <div className="flex flex-col">
            <div className="p-3.5 border-b border-slate-100 bg-slate-50/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mail className="size-4 text-teal-600" />
                  <h4 className="font-display font-black text-sm text-slate-900">
                    Buzón Privado PQRS
                  </h4>
                </div>
                {unreadPqrsCount > 0 ? (
                  <Badge className="bg-teal-600 text-white text-[10px] font-bold">
                    {unreadPqrsCount} nuevo(s)
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="text-[10px] text-emerald-700 border-emerald-200 bg-emerald-50"
                  >
                    Al día
                  </Badge>
                )}
              </div>

              {/* Super Admin: elegir usuario del POS para escribirle */}
              {isSuperAdmin ? (
                <div className="flex items-center gap-1.5">
                  <Select
                    value={composeTargetAdminId}
                    onValueChange={setComposeTargetAdminId}
                  >
                    <SelectTrigger className="h-8 flex-1 rounded-xl border-slate-200 bg-white text-[11px] font-medium">
                      <SelectValue placeholder="Elegir usuario para escribir..." />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {otherAdminContacts.map((contact) => (
                        <SelectItem
                          key={contact.id}
                          value={contact.id}
                          className="text-xs font-medium"
                        >
                          {contact.name}
                          {contact.role
                            ? ` · ${getPqrsRoleLabel(contact.role)}`
                            : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      handleOpenNewForRecipient(
                        composeTargetAdminId || otherAdminContacts[0]?.id,
                      )
                    }
                    className="h-8 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold px-3 shrink-0"
                  >
                    Escribir
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleOpenNewForRecipient()}
                  className="w-full h-8 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold gap-1.5"
                >
                  <Send className="size-3" />
                  <span>Enviar nuevo mensaje a Andrés Felipe</span>
                </Button>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
              {mailboxTickets.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2">
                  <div className="size-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
                    <Inbox className="size-5" />
                  </div>
                  <p className="text-xs font-bold text-slate-800">
                    Tu buzón PQRS está vacío
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Los mensajes nuevos o respuestas de soporte aparecerán aquí
                    en tiempo real.
                  </p>
                </div>
              ) : (
                mailboxTickets.map((ticket) => {
                  const isUnread = isTicketUnreadForUser(ticket, user);
                  const outgoingState = getOutgoingTicketReadState(
                    ticket,
                    user,
                  );
                  const counterpart = isSuperAdmin
                    ? getContactNameById(ticket.participant_admin_id)
                    : "Andrés Felipe Arenas";
                  const statusMeta = PQRS_STATUS_META[ticket.status];
                  const isReplying = replyingTicketId === ticket.id;

                  return (
                    <div
                      key={ticket.id}
                      className={cn(
                        "p-3 rounded-xl border transition-all space-y-2",
                        isUnread
                          ? "bg-teal-50/45 border-teal-200/80"
                          : "bg-white border-transparent hover:bg-slate-50",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isUnread && (
                              <span className="size-2 rounded-full bg-teal-600 shrink-0" />
                            )}
                            <span className="text-xs font-extrabold text-slate-900 truncate">
                              {counterpart}
                            </span>
                            {isUnread && (
                              <Badge className="bg-teal-600 text-white text-[9px] px-1.5 py-0">
                                Nuevo
                              </Badge>
                            )}
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[9px] px-1.5 py-0",
                                statusMeta.badgeClass,
                              )}
                            >
                              {statusMeta.label}
                            </Badge>
                          </div>
                          <p className="text-xs font-bold text-slate-800 truncate mt-0.5">
                            {ticket.ticket_code} · {ticket.subject}
                          </p>
                        </div>

                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatNotifTime(ticket.last_message_at)}
                        </span>
                      </div>

                      {ticket.last_message_preview && (
                        <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                          {ticket.last_message_preview}
                        </p>
                      )}

                      {outgoingState.isOutgoing && (
                        <div
                          className={cn(
                            "flex items-center gap-1 text-[10px] font-semibold",
                            outgoingState.isReadByRecipient
                              ? "text-emerald-700"
                              : "text-amber-700",
                          )}
                        >
                          {outgoingState.isReadByRecipient ? (
                            <>
                              <CheckCheck className="size-3 shrink-0" />
                              <span>
                                Leído por {counterpart}
                                {outgoingState.readAt
                                  ? ` · ${formatNotifTime(outgoingState.readAt)}`
                                  : ""}
                              </span>
                            </>
                          ) : (
                            <>
                              <Check className="size-3 shrink-0" />
                              <span>{counterpart} todavía no lo ha visto</span>
                            </>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[10px] text-slate-400 truncate">
                          {ticket.module_label}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (isReplying) {
                                setReplyingTicketId(null);
                              } else {
                                setReplyingTicketId(ticket.id);
                                setQuickReplyText("");
                                if (isUnread) void markTicketRead(ticket.id);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 text-[10px] font-bold text-slate-700 hover:text-teal-800 transition-colors cursor-pointer"
                          >
                            <Reply className="size-3" />
                            <span>Responder</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenTicketInModule(ticket)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-[10px] font-bold text-teal-700 transition-colors cursor-pointer"
                          >
                            <span>Abrir</span>
                            <ArrowRight className="size-3" />
                          </button>
                        </div>
                      </div>

                      {isReplying && (
                        <div className="pt-1.5 space-y-1.5 border-t border-slate-100">
                          <Textarea
                            value={quickReplyText}
                            onChange={(e) => setQuickReplyText(e.target.value)}
                            rows={2}
                            placeholder={`Respuesta rápida para ${counterpart}...`}
                            className="text-xs rounded-xl border-slate-200 bg-white resize-none"
                          />
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setReplyingTicketId(null)}
                              className="h-7 px-2.5 text-[11px]"
                            >
                              Cancelar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={
                                isSendingQuickReply || !quickReplyText.trim()
                              }
                              onClick={() => void handleSendQuickReply(ticket)}
                              className="h-7 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold gap-1"
                            >
                              {isSendingQuickReply ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Send className="size-3" />
                              )}
                              <span>Enviar</span>
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-2.5 border-t border-slate-100 bg-slate-50/70">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setOpen(false);
                  navigate(buildPqrsUrl(user?.role));
                }}
                className="w-full h-8 rounded-xl text-xs font-bold text-teal-700 border-teal-200/80 hover:bg-teal-50 gap-1.5"
              >
                <Inbox className="size-3.5" />
                <span>Abrir Módulo Completo PQRS</span>
                <ArrowRight className="size-3.5" />
              </Button>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
