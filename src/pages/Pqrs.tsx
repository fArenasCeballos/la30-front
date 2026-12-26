import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Check,
  CheckCheck,
  Inbox,
  Lock,
  MessageSquareHeart,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { usePqrs } from "@/hooks/usePqrs";
import {
  getOutgoingTicketReadState,
  getPqrsRoleLabel,
  isTicketUnreadForUser,
  PQRS_STATUS_META,
  PQRS_TYPE_META,
} from "@/lib/pqrsConstants";
import { PqrsAssistantComposer } from "@/components/pqrs/PqrsAssistantComposer";
import { PqrsThreadChat } from "@/components/pqrs/PqrsThreadChat";
import type { PqrsStatus, PqrsTicket } from "@/types";

export default function Pqrs() {
  const { user } = useAuth();
  const {
    hasPqrsAccess,
    isSuperAdmin,
    tickets,
    contacts,
    otherAdminContacts,
    unreadPqrsCount,
    loadingTickets,
    refreshPqrs,
    getContactNameById,
  } = usePqrs();

  const [searchParams, setSearchParams] = useSearchParams();
  const ticketFromUrl = searchParams.get("ticket");
  const newFromUrl = searchParams.get("new") === "1";
  const recipientFromUrl = searchParams.get("recipient");

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    ticketFromUrl,
  );
  const [composerMode, setComposerMode] = useState<boolean>(newFromUrl);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "unseen_outgoing" | PqrsStatus
  >("all");
  const [participantFilter, setParticipantFilter] = useState<string>("all");
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    if (ticketFromUrl) {
      setSelectedTicketId(ticketFromUrl);
      setComposerMode(false);
    } else if (newFromUrl) {
      setComposerMode(true);
    }
  }, [ticketFromUrl, newFromUrl]);

  const filteredTickets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter === "unseen_outgoing") {
        const outState = getOutgoingTicketReadState(t, user);
        if (!outState.isOutgoing || outState.isReadByRecipient) return false;
      } else if (statusFilter !== "all" && t.status !== statusFilter) {
        return false;
      }
      if (
        isSuperAdmin &&
        participantFilter !== "all" &&
        t.participant_admin_id !== participantFilter
      ) {
        return false;
      }
      if (!q) return true;
      const participantName = getContactNameById(
        t.participant_admin_id,
      ).toLowerCase();
      return (
        t.ticket_code.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.module_label.toLowerCase().includes(q) ||
        (t.last_message_preview ?? "").toLowerCase().includes(q) ||
        participantName.includes(q)
      );
    });
  }, [
    tickets,
    searchTerm,
    statusFilter,
    isSuperAdmin,
    participantFilter,
    getContactNameById,
    user,
  ]);

  const selectedTicket: PqrsTicket | null = useMemo(() => {
    if (!selectedTicketId) return null;
    return tickets.find((t) => t.id === selectedTicketId) ?? null;
  }, [tickets, selectedTicketId]);

  if (!hasPqrsAccess) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 shadow-xs">
        <div className="size-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
          <Lock className="size-5" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          Módulo Exclusivo para Personal de La 30
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed">
          Esta sección de Peticiones, Quejas, Reclamos y Sugerencias es privada
          para el personal autorizado del POS de La 30 Perros y Hamburguesas.
        </p>
      </div>
    );
  }

  const handleSelectTicket = (ticket: PqrsTicket) => {
    setComposerMode(false);
    setSelectedTicketId(ticket.id);
    const next = new URLSearchParams(searchParams);
    next.set("ticket", ticket.id);
    next.delete("new");
    next.delete("recipient");
    setSearchParams(next, { replace: true });
  };

  const handleStartNew = () => {
    setSelectedTicketId(null);
    setComposerMode(true);
    const next = new URLSearchParams(searchParams);
    next.set("new", "1");
    next.delete("ticket");
    setSearchParams(next, { replace: true });
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshPqrs();
    } finally {
      setIsRefreshing(false);
    }
  };

  const showRightPaneOnMobile = composerMode || Boolean(selectedTicket);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-5">
      {/* Top Banner Card suave */}
      <div className="rounded-3xl border border-slate-200/90 bg-linear-to-r from-white via-teal-50/40 to-sky-50/50 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-teal-50 text-teal-700 border border-teal-200/80 text-[10px] font-bold px-2.5 py-0.5 rounded-full gap-1">
              <ShieldCheck className="size-3" />
              <span>
                {isSuperAdmin
                  ? "Vista Super Admin · Todos los hilos"
                  : "Canal Privado · Soporte POS La 30"}
              </span>
            </Badge>
            {unreadPqrsCount > 0 && (
              <Badge className="bg-sky-600 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                {unreadPqrsCount} sin leer
              </Badge>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
            Centro de PQRS y Soporte Interno
          </h1>
          <p className="text-xs text-slate-500">
            {isSuperAdmin
              ? "Recibe, clasifica y responde en privado los reportes o pantallazos enviados por administradores, cajeros, meseros o cocina."
              : "Envía peticiones, quejas, reclamos, sugerencias o pantallazos privados directamente a Andrés Felipe Arenas."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="h-10 rounded-xl border-slate-200 bg-white text-xs font-semibold gap-1.5"
          >
            <RefreshCw
              className={cn("size-3.5", isRefreshing && "animate-spin")}
            />
            <span className="hidden sm:inline">Actualizar</span>
          </Button>
          <Button
            type="button"
            onClick={handleStartNew}
            className="h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold gap-1.5 shadow-xs px-4"
          >
            <Plus className="size-4" />
            <span>{isSuperAdmin ? "Escribir a un Usuario" : "Nuevo PQRS"}</span>
          </Button>
        </div>
      </div>

      {/* Main Two-Pane Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-160 lg:h-[calc(100vh-18rem)]">
        {/* Left Pane: Thread List */}
        <section
          className={cn(
            "lg:col-span-4 flex flex-col bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden",
            showRightPaneOnMobile && "hidden lg:flex",
          )}
        >
          <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/40">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Inbox className="size-4 text-teal-600" />
                <span>Conversaciones ({filteredTickets.length})</span>
              </h2>
            </div>

            <div className="relative">
              <Search className="size-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por código, módulo o asunto..."
                className="h-9 pl-8 rounded-xl border-slate-200 bg-white text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  "all",
                  "unseen_outgoing",
                  "abierto",
                  "en_revision",
                  "resuelto",
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer",
                    statusFilter === st
                      ? "bg-teal-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70",
                  )}
                >
                  {st === "all"
                    ? "Todos"
                    : st === "unseen_outgoing"
                      ? "Sin ver"
                      : PQRS_STATUS_META[st].label}
                </button>
              ))}
            </div>

            {isSuperAdmin && otherAdminContacts.length > 0 && (
              <Select
                value={participantFilter}
                onValueChange={setParticipantFilter}
              >
                <SelectTrigger className="h-9 rounded-xl border-slate-200 bg-white text-xs font-medium">
                  <SelectValue placeholder="Filtrar por usuario" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="all" className="text-xs font-semibold">
                    Todos los usuarios
                  </SelectItem>
                  {otherAdminContacts.map((contact) => (
                    <SelectItem
                      key={contact.id}
                      value={contact.id}
                      className="text-xs"
                    >
                      {contact.name}
                      {contact.role
                        ? ` · ${getPqrsRoleLabel(contact.role)}`
                        : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
            {loadingTickets ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Cargando conversaciones...
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="py-14 px-4 text-center space-y-2.5">
                <div className="size-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
                  <MessageSquareHeart className="size-5" />
                </div>
                <p className="text-xs font-bold text-slate-700">
                  Sin mensajes en esta vista
                </p>
                <p className="text-[11px] text-slate-400">
                  Crea un nuevo PQRS para escribir o adjuntar pantallazos.
                </p>
              </div>
            ) : (
              filteredTickets.map((ticket) => {
                const unread = isTicketUnreadForUser(ticket, user);
                const outgoingState = getOutgoingTicketReadState(ticket, user);
                const isSelected =
                  !composerMode && selectedTicket?.id === ticket.id;
                const statusMeta = PQRS_STATUS_META[ticket.status];
                const typeMeta = PQRS_TYPE_META[ticket.pqrs_type];
                const counterpart = isSuperAdmin
                  ? getContactNameById(ticket.participant_admin_id)
                  : "Andrés Felipe Arenas";
                const participantContact = isSuperAdmin
                  ? contacts.find((c) => c.id === ticket.participant_admin_id)
                  : undefined;

                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => handleSelectTicket(ticket)}
                    className={cn(
                      "w-full text-left p-3 rounded-2xl transition-all cursor-pointer space-y-1.5 border",
                      isSelected
                        ? "bg-teal-50/70 border-teal-300 shadow-2xs"
                        : unread
                          ? "bg-sky-50/50 border-sky-200/70 hover:bg-sky-50"
                          : "bg-white border-transparent hover:bg-slate-50",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {unread && (
                          <span className="size-2 rounded-full bg-teal-600 shrink-0" />
                        )}
                        <span className="text-[10px] font-mono font-bold text-slate-500">
                          {ticket.ticket_code}
                        </span>
                        <span className="text-xs font-bold text-slate-800 truncate">
                          · {counterpart}
                        </span>
                        {participantContact?.role && (
                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                            {getPqrsRoleLabel(participantContact.role)}
                          </span>
                        )}
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[9px] font-semibold px-1.5 py-0 shrink-0",
                          statusMeta.badgeClass,
                        )}
                      >
                        {statusMeta.label}
                      </Badge>
                    </div>

                    <p className="text-xs font-extrabold text-slate-900 line-clamp-1">
                      {ticket.subject}
                    </p>

                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        className={cn(
                          "text-[9px] font-semibold px-1.5 py-0.5 rounded-md border",
                          typeMeta.badgeClass,
                        )}
                      >
                        {typeMeta.shortLabel}
                      </span>
                      <span className="text-[9px] font-medium px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 truncate max-w-36">
                        {ticket.module_label}
                      </span>
                    </div>

                    {ticket.last_message_preview && (
                      <p className="text-[11px] text-slate-500 line-clamp-1">
                        {ticket.last_message_preview}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[10px] text-slate-400">
                        {formatDistanceToNow(new Date(ticket.last_message_at), {
                          addSuffix: true,
                          locale: es,
                        })}
                      </span>

                      {outgoingState.isOutgoing && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-[10px] font-semibold shrink-0",
                            outgoingState.isReadByRecipient
                              ? "text-emerald-700"
                              : "text-amber-700",
                          )}
                        >
                          {outgoingState.isReadByRecipient ? (
                            <>
                              <CheckCheck className="size-3" />
                              <span>Visto</span>
                            </>
                          ) : (
                            <>
                              <Check className="size-3" />
                              <span>Sin abrir</span>
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Pane: Chatbot Composer or Selected Chat */}
        <section
          className={cn(
            "lg:col-span-8 h-full min-h-135",
            !showRightPaneOnMobile && "hidden lg:block",
          )}
        >
          {composerMode ? (
            <PqrsAssistantComposer
              initialRecipientId={recipientFromUrl}
              onCancel={
                tickets.length > 0
                  ? () => {
                      setComposerMode(false);
                      if (!selectedTicketId && tickets[0]) {
                        handleSelectTicket(tickets[0]);
                      }
                    }
                  : undefined
              }
              onCreated={(created) => handleSelectTicket(created)}
            />
          ) : selectedTicket ? (
            <PqrsThreadChat
              ticket={selectedTicket}
              onBackMobile={() => {
                setSelectedTicketId(null);
                setComposerMode(false);
                const next = new URLSearchParams(searchParams);
                next.delete("ticket");
                setSearchParams(next, { replace: true });
              }}
            />
          ) : (
            <div className="h-full bg-white rounded-3xl border border-slate-200/90 shadow-xs flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="size-16 rounded-3xl bg-linear-to-br from-teal-50 to-sky-50 border border-teal-200/70 flex items-center justify-center text-teal-600">
                <Sparkles className="size-7" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Bienvenido al Buzón PQRS
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Selecciona una conversación a la izquierda para continuar el
                  chat en privado, o inicia una nueva solicitud señalando el
                  módulo correspondiente.
                </p>
              </div>
              <Button
                type="button"
                onClick={handleStartNew}
                className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold gap-1.5 px-5 shadow-xs"
              >
                <Plus className="size-4" />
                <span>
                  {isSuperAdmin
                    ? "Enviar mensaje a un Usuario"
                    : "Iniciar Nuevo PQRS"}
                </span>
              </Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
