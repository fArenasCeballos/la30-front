import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  EyeOff,
  ImagePlus,
  Loader2,
  Lock,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { usePqrs } from "@/hooks/usePqrs";
import { fetchPqrsMessages } from "@/lib/pqrsService";
import {
  getOutgoingTicketReadState,
  getPqrsModuleMeta,
  isTicketUnreadForUser,
  PQRS_PRIORITY_META,
  PQRS_STATUS_META,
  PQRS_TYPE_META,
} from "@/lib/pqrsConstants";
import { captureAppScreenshot, fileToPqrsImage } from "@/lib/screenshotCapture";
import { isAudioAttachment } from "@/lib/pqrsMediaUtils";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { PqrsAttachmentImage } from "./PqrsAttachmentImage";
import { PqrsAudioPlayer } from "./PqrsAudioPlayer";
import {
  PqrsVoiceRecordButton,
  PqrsVoiceRecordingBanner,
} from "./PqrsVoiceRecorder";
import type {
  CapturedAudio,
  CapturedScreenshot,
  PqrsMessage,
  PqrsStatus,
  PqrsTicket,
} from "@/types";

interface PqrsThreadChatProps {
  ticket: PqrsTicket;
  onBackMobile?: () => void;
}

export function PqrsThreadChat({ ticket, onBackMobile }: PqrsThreadChatProps) {
  const { user } = useAuth();
  const {
    isSuperAdmin,
    markTicketRead,
    sendMessage,
    updateTicketStatus,
    getContactNameById,
  } = usePqrs();

  const [replyBody, setReplyBody] = useState("");
  const [replyScreenshots, setReplyScreenshots] = useState<
    CapturedScreenshot[]
  >([]);
  const [replyAudios, setReplyAudios] = useState<CapturedAudio[]>([]);
  const [showTechReport, setShowTechReport] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const voiceRecorder = useVoiceRecorder({
    onCaptured: (audio) => {
      setReplyAudios((prev) => [...prev, audio]);
      toast.success("Nota de voz lista para enviar");
    },
  });

  const { data: messages = [], isLoading: loadingMessages } = useQuery<
    PqrsMessage[]
  >({
    queryKey: ["pqrs-messages", ticket.id],
    queryFn: () => fetchPqrsMessages(ticket.id),
    staleTime: 15_000,
  });

  // Marcar como leído solo cuando la pestaña está visible y hay mensajes sin leer para el usuario
  useEffect(() => {
    if (!ticket.id || !user?.id) return;

    const hasUnreadIncoming =
      isTicketUnreadForUser(ticket, user) ||
      messages.some(
        (m) =>
          m.recipient_id === user.id &&
          m.sender_id !== user.id &&
          !m.read_at,
      );

    if (!hasUnreadIncoming) return;

    const markIfVisible = () => {
      if (
        typeof document === "undefined" ||
        document.visibilityState === "visible"
      ) {
        void markTicketRead(ticket.id);
      }
    };

    markIfVisible();
    document.addEventListener("visibilitychange", markIfVisible);
    return () => {
      document.removeEventListener("visibilitychange", markIfVisible);
    };
  }, [ticket, user, messages, markTicketRead]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, ticket.id]);

  const moduleMeta = getPqrsModuleMeta(ticket.module_key);
  const typeMeta = PQRS_TYPE_META[ticket.pqrs_type];
  const statusMeta = PQRS_STATUS_META[ticket.status];
  const priorityMeta = PQRS_PRIORITY_META[ticket.priority];
  const outgoingReadState = getOutgoingTicketReadState(ticket, user);

  const counterpartName = isSuperAdmin
    ? getContactNameById(ticket.participant_admin_id)
    : "Andrés Felipe Arenas";

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      try {
        const prepared = await fileToPqrsImage(file);
        setReplyScreenshots((prev) => [...prev, prepared]);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "No se pudo adjuntar la imagen",
        );
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pasted: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) pasted.push(f);
      }
    }
    if (pasted.length > 0) {
      e.preventDefault();
      pasted.forEach((f) => {
        void fileToPqrsImage(f)
          .then((shot) => {
            setReplyScreenshots((prev) => [...prev, shot]);
            toast.success("Pantallazo pegado desde portapapeles");
          })
          .catch((err) => {
            toast.error(
              err instanceof Error ? err.message : "Error pegando imagen",
            );
          });
      });
    }
  };

  const handleCaptureNow = async () => {
    setIsCapturing(true);
    try {
      const shot = await captureAppScreenshot({
        label: `Captura en hilo ${ticket.ticket_code}`,
        errorBannerText: ticket.subject,
      });
      if (shot) {
        setReplyScreenshots((prev) => [
          ...prev,
          { ...shot, isAutoCaptured: false },
        ]);
        toast.success("Pantallazo capturado");
      }
    } finally {
      setIsCapturing(false);
    }
  };

  const handleSendReply = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = replyBody.trim();
    if (!clean && replyScreenshots.length === 0 && replyAudios.length === 0) {
      return;
    }

    setIsSending(true);
    try {
      await sendMessage(ticket.id, clean, replyScreenshots, replyAudios);
      replyAudios.forEach((a) => URL.revokeObjectURL(a.previewUrl));
      setReplyBody("");
      setReplyScreenshots([]);
      setReplyAudios([]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo enviar la respuesta",
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleStatusChange = async (nextStatus: PqrsStatus) => {
    if (nextStatus === ticket.status) return;
    setIsUpdatingStatus(true);
    try {
      await updateTicketStatus(ticket.id, nextStatus);
      toast.success(
        `Estado actualizado a "${PQRS_STATUS_META[nextStatus].label}"`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo cambiar el estado",
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const allowedStatuses: PqrsStatus[] = isSuperAdmin
    ? ["abierto", "en_revision", "resuelto", "cerrado"]
    : ([ticket.status, "resuelto", "cerrado"].filter(
        (v, idx, arr) => arr.indexOf(v) === idx,
      ) as PqrsStatus[]);

  return (
    <div className="flex flex-col h-full bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
      {/* Header del hilo */}
      <div className="p-4 sm:p-5 border-b border-slate-100 bg-linear-to-r from-slate-50/90 via-white to-teal-50/40 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            {onBackMobile && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onBackMobile}
                className="lg:hidden size-9 rounded-xl shrink-0"
              >
                <ArrowLeft className="size-4" />
              </Button>
            )}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge className="bg-slate-900 text-white text-[10px] font-mono px-2 py-0.5 rounded-lg">
                  {ticket.ticket_code}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px] font-semibold",
                    typeMeta.badgeClass,
                  )}
                >
                  {typeMeta.label}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px] font-semibold",
                    moduleMeta.badgeClass,
                  )}
                >
                  {ticket.module_label || moduleMeta.label}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px] font-semibold",
                    priorityMeta.badgeClass,
                  )}
                >
                  Prioridad {priorityMeta.label}
                </Badge>
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">
                {ticket.subject}
              </h2>
              <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                <Lock className="size-3 text-teal-600 shrink-0" />
                <span>
                  Conversación privada con{" "}
                  <strong className="text-slate-700">{counterpartName}</strong>
                </span>
                {outgoingReadState.isOutgoing && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ml-1",
                      outgoingReadState.isReadByRecipient
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                        : "bg-amber-50 text-amber-700 border-amber-200/80",
                    )}
                  >
                    {outgoingReadState.isReadByRecipient ? (
                      <>
                        <CheckCheck className="size-3" />
                        <span>
                          Visto por {counterpartName}
                          {outgoingReadState.readAt
                            ? ` · ${format(new Date(outgoingReadState.readAt), "dd MMM HH:mm", { locale: es })}`
                            : ""}
                        </span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="size-3" />
                        <span>{counterpartName} todavía no ha visto el último mensaje</span>
                      </>
                    )}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            <Select
              value={ticket.status}
              disabled={isUpdatingStatus}
              onValueChange={(v) => void handleStatusChange(v as PqrsStatus)}
            >
              <SelectTrigger
                className={cn(
                  "h-8 rounded-xl text-[11px] font-bold border px-2.5 gap-1.5",
                  statusMeta.badgeClass,
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                {allowedStatuses.map((s) => (
                  <SelectItem
                    key={s}
                    value={s}
                    className="text-xs font-semibold"
                  >
                    {PQRS_STATUS_META[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Bloque técnico opcional si el ticket vino del detector automático */}
        {ticket.error_context && (
          <div className="rounded-2xl border border-indigo-200/70 bg-indigo-50/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTechReport((prev) => !prev)}
              className="w-full px-3.5 py-2 flex items-center justify-between text-[11px] font-semibold text-indigo-800 hover:bg-indigo-50/70"
            >
              <span className="flex items-center gap-1.5">
                <ShieldAlert className="size-3.5" />
                <span>
                  Informe Técnico Automático ({ticket.error_context.route})
                </span>
              </span>
              {showTechReport ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </button>
            {showTechReport && (
              <div className="px-3.5 pb-3 pt-2 border-t border-indigo-200/60 space-y-1.5 text-[11px] text-slate-700">
                <p>
                  <strong>Resumen:</strong>{" "}
                  {ticket.error_context.spanish_summary}
                </p>
                {ticket.error_context.store_name && (
                  <p>
                    <strong>Sede:</strong> {ticket.error_context.store_name} ·{" "}
                    <strong>Versión:</strong> v
                    {ticket.error_context.app_version}
                  </p>
                )}
                <pre className="p-2.5 rounded-xl bg-white border border-indigo-100 font-mono text-[10px] text-slate-600 whitespace-pre-wrap wrap-break-word max-h-40 overflow-y-auto">
                  {ticket.error_context.technical_details}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lista de mensajes en vivo */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/40">
        {loadingMessages ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="size-5 animate-spin text-teal-600" />
            <span>Cargando conversación privada...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-400">
            Aún no hay mensajes en este hilo. Escribe el primero abajo.
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.sender_id === user?.id;
            const senderLabel = isMine
              ? "Tú"
              : getContactNameById(msg.sender_id);
            const attachments = Array.isArray(msg.attachments)
              ? msg.attachments
              : [];
            const imageAttachments = attachments.filter(
              (att) => !isAudioAttachment(att),
            );
            const audioAttachments = attachments.filter((att) =>
              isAudioAttachment(att),
            );

            return (
              <div
                key={msg.id}
                className={cn(
                  "flex flex-col max-w-[88%] sm:max-w-[78%]",
                  isMine ? "ml-auto items-end" : "mr-auto items-start",
                )}
              >
                <div className="flex items-center gap-1.5 px-1 mb-1 text-[10px] text-slate-500 font-medium">
                  <span>{senderLabel}</span>
                  <span>•</span>
                  <span>
                    {format(new Date(msg.created_at), "dd MMM HH:mm", {
                      locale: es,
                    })}
                  </span>
                  {msg.is_system_generated && (
                    <Badge className="bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[9px] px-1.5 py-0">
                      Auto-Diagnóstico
                    </Badge>
                  )}
                </div>

                <div
                  className={cn(
                    "rounded-2xl px-4 py-3 border shadow-2xs space-y-2.5",
                    isMine
                      ? "bg-teal-50/85 border-teal-200/80 text-slate-900 rounded-tr-sm"
                      : "bg-white border-slate-200/90 text-slate-800 rounded-tl-sm",
                  )}
                >
                  {msg.body && (
                    <p className="text-xs sm:text-sm whitespace-pre-wrap wrap-break-word leading-relaxed">
                      {msg.body}
                    </p>
                  )}

                  {audioAttachments.length > 0 && (
                    <div className="space-y-2">
                      {audioAttachments.map((att) => (
                        <PqrsAudioPlayer
                          key={att.path}
                          attachment={att}
                          variant={isMine ? "sent" : "received"}
                        />
                      ))}
                    </div>
                  )}

                  {imageAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {imageAttachments.map((att) => (
                        <PqrsAttachmentImage key={att.path} attachment={att} />
                      ))}
                    </div>
                  )}
                </div>

                {isMine && msg.sender_id !== msg.recipient_id && (
                  <div className="flex items-center gap-1 px-1 mt-1 text-[10px] font-medium">
                    {msg.read_at ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCheck className="size-3.5" />
                        <span>
                          Leído por {counterpartName} ·{" "}
                          {format(new Date(msg.read_at), "dd MMM HH:mm", {
                            locale: es,
                          })}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-700/90">
                        <Check className="size-3.5" />
                        <span>
                          Enviado · {counterpartName} aún no lo ha visto
                        </span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Composer inferior */}
      <form
        onSubmit={handleSendReply}
        className="p-3.5 sm:p-4 border-t border-slate-100 bg-white space-y-2.5"
      >
        {voiceRecorder.isRecording && (
          <PqrsVoiceRecordingBanner
            elapsedSeconds={voiceRecorder.elapsedSeconds}
            liveLevels={voiceRecorder.liveLevels}
            onCancel={voiceRecorder.cancelRecording}
            onFinish={voiceRecorder.stopAndSave}
          />
        )}

        {replyAudios.length > 0 && (
          <div className="flex flex-wrap gap-2 pb-1">
            {replyAudios.map((audio) => (
              <PqrsAudioPlayer
                key={audio.id}
                draftAudio={audio}
                variant="draft"
                onRemoveDraft={() => {
                  URL.revokeObjectURL(audio.previewUrl);
                  setReplyAudios((prev) =>
                    prev.filter((a) => a.id !== audio.id),
                  );
                }}
              />
            ))}
          </div>
        )}

        {replyScreenshots.length > 0 && (
          <div className="flex flex-wrap gap-2 pb-1">
            {replyScreenshots.map((shot) => (
              <div
                key={shot.id}
                className="relative w-24 rounded-xl border border-slate-200 overflow-hidden bg-slate-50"
              >
                <img
                  src={shot.previewUrl}
                  alt={shot.fileName}
                  className="w-full h-14 object-cover"
                />
                <button
                  type="button"
                  onClick={() =>
                    setReplyScreenshots((prev) =>
                      prev.filter((s) => s.id !== shot.id),
                    )
                  }
                  className="absolute top-1 right-1 size-5 rounded-full bg-white/95 text-rose-600 border border-slate-200 flex items-center justify-center shadow-xs"
                >
                  <Trash2 className="size-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <Textarea
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendReply();
                }
              }}
              rows={2}
              placeholder={`Responder a ${counterpartName}... (Enter envía · Shift+Enter salto · Ctrl+V pega pantallazo)`}
              className="min-h-12 max-h-36 rounded-2xl border-slate-200 text-xs sm:text-sm bg-slate-50/50 resize-none"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0 pb-0.5">
            <PqrsVoiceRecordButton
              compact
              disabled={isSending}
              isRecording={voiceRecorder.isRecording}
              onStart={() => void voiceRecorder.startRecording()}
            />

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleCaptureNow}
              disabled={isCapturing || isSending}
              title="Capturar pantalla actual"
              className="size-10 rounded-xl border-slate-200 text-slate-600 hover:text-teal-700"
            >
              {isCapturing ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Camera className="size-4" />
              )}
            </Button>

            <label
              title="Adjuntar pantallazo"
              className="size-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-sky-700 flex items-center justify-center cursor-pointer transition-colors"
            >
              <ImagePlus className="size-4" />
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>

            <Button
              type="submit"
              disabled={
                isSending ||
                voiceRecorder.isRecording ||
                (!replyBody.trim() &&
                  replyScreenshots.length === 0 &&
                  replyAudios.length === 0)
              }
              className="h-10 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold gap-1.5 shadow-xs"
            >
              {isSending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
              <span className="hidden sm:inline">Enviar</span>
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
