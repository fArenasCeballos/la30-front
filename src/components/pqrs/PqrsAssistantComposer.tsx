import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Bot,
  Camera,
  ImagePlus,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { usePqrs } from "@/hooks/usePqrs";
import {
  getPqrsDefaultModuleForRole,
  getPqrsModuleMeta,
  getPqrsRoleLabel,
  PQRS_MODULES,
  PQRS_PRIORITY_META,
  PQRS_TYPE_META,
} from "@/lib/pqrsConstants";
import { captureAppScreenshot, fileToPqrsImage } from "@/lib/screenshotCapture";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { PqrsAudioPlayer } from "./PqrsAudioPlayer";
import {
  PqrsVoiceRecordButton,
  PqrsVoiceRecordingBanner,
} from "./PqrsVoiceRecorder";
import type {
  CapturedAudio,
  CapturedScreenshot,
  PqrsPriority,
  PqrsTicket,
  PqrsType,
} from "@/types";

interface PqrsAssistantComposerProps {
  initialRecipientId?: string | null;
  onCancel?: () => void;
  onCreated: (ticket: PqrsTicket) => void;
}

const PQRS_TYPE_OPTIONS: PqrsType[] = [
  "peticion",
  "queja",
  "reclamo",
  "sugerencia",
  "fallo_sistema",
];

export function PqrsAssistantComposer({
  initialRecipientId = null,
  onCancel,
  onCreated,
}: PqrsAssistantComposerProps) {
  const { user } = useAuth();
  const { isSuperAdmin, superAdminContact, otherAdminContacts, createTicket } =
    usePqrs();

  const [pqrsType, setPqrsType] = useState<PqrsType>("peticion");
  const [moduleKey, setModuleKey] = useState<string>(() =>
    getPqrsDefaultModuleForRole(user?.role),
  );
  const [priority, setPriority] = useState<PqrsPriority>("media");
  const [recipientId, setRecipientId] = useState<string>(
    initialRecipientId || otherAdminContacts[0]?.id || "",
  );
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [screenshots, setScreenshots] = useState<CapturedScreenshot[]>([]);
  const [audios, setAudios] = useState<CapturedAudio[]>([]);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const voiceRecorder = useVoiceRecorder({
    onCaptured: (audio) => {
      setAudios((prev) => [...prev, audio]);
      toast.success("Nota de voz adjuntada");
    },
  });

  useEffect(() => {
    if (isSuperAdmin && !recipientId && otherAdminContacts.length > 0) {
      setRecipientId(otherAdminContacts[0].id);
    }
  }, [isSuperAdmin, recipientId, otherAdminContacts]);

  useEffect(() => {
    if (initialRecipientId) {
      setRecipientId(initialRecipientId);
    }
  }, [initialRecipientId]);

  const selectedModule = getPqrsModuleMeta(moduleKey);
  const firstName = user?.name?.trim().split(/\s+/)[0] || "Compañero";
  const targetRecipientLabel = isSuperAdmin
    ? otherAdminContacts.find((c) => c.id === recipientId)?.name ||
      "Selecciona un usuario"
    : superAdminContact?.name || "Andrés Felipe Arenas (Super Admin)";

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      try {
        const prepared = await fileToPqrsImage(file);
        setScreenshots((prev) => [...prev, prepared]);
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
    const pastedImages: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) pastedImages.push(f);
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      pastedImages.forEach((file) => {
        void fileToPqrsImage(file)
          .then((prepared) => {
            setScreenshots((prev) => [...prev, prepared]);
            toast.success("Pantallazo pegado desde portapapeles");
          })
          .catch((err) => {
            toast.error(
              err instanceof Error ? err.message : "No se pudo pegar la imagen",
            );
          });
      });
    }
  };

  const handleCaptureNow = async () => {
    setIsCapturing(true);
    try {
      const shot = await captureAppScreenshot({
        label: `Captura manual en ${selectedModule.label}`,
        errorBannerText:
          subject || body || "Captura adjunta desde Asistente PQRS",
      });
      if (shot) {
        setScreenshots((prev) => [...prev, { ...shot, isAutoCaptured: false }]);
        toast.success("Pantallazo capturado y adjuntado");
      }
    } finally {
      setIsCapturing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const cleanSubject = subject.trim();
    const cleanBody = body.trim();

    if (cleanSubject.length < 3) {
      toast.error("Escribe un asunto breve de al menos 3 caracteres.");
      return;
    }

    if (!cleanBody && screenshots.length === 0 && audios.length === 0) {
      toast.error(
        "Escribe tu mensaje, graba un audio o adjunta al menos un pantallazo.",
      );
      return;
    }

    if (isSuperAdmin && !recipientId) {
      toast.error("Selecciona el usuario destinatario del mensaje.");
      return;
    }

    setIsSubmitting(true);
    try {
      const { ticket } = await createTicket({
        pqrsType,
        moduleKey: selectedModule.key,
        moduleLabel: selectedModule.label,
        subject: cleanSubject,
        body: cleanBody,
        priority,
        recipientId: isSuperAdmin
          ? recipientId
          : (superAdminContact?.id ?? null),
        isAutoError: false,
        screenshots,
        audios,
      });

      audios.forEach((a) => URL.revokeObjectURL(a.previewUrl));
      toast.success("PQRS enviado correctamente", {
        description: `Código ${ticket.ticket_code} · Destinatario: ${targetRecipientLabel}`,
      });
      onCreated(ticket);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Error al enviar el PQRS",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col h-full bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden"
    >
      {/* Chatbot Header */}
      <div className="p-5 border-b border-slate-100 bg-linear-to-r from-slate-50 via-teal-50/50 to-sky-50/50 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-10 rounded-2xl bg-teal-600/10 border border-teal-200/80 text-teal-700 flex items-center justify-center shrink-0">
            <Bot className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                Asistente PQRS
              </h2>
              <Badge className="bg-teal-50 text-teal-700 border border-teal-200/70 text-[10px] font-semibold">
                <Sparkles className="size-2.5 mr-1" />
                Canal Privado
              </Badge>
            </div>
            <p className="text-xs text-slate-500 truncate">
              Hola {firstName}, señala el módulo y cuéntanos lo que necesitas.
            </p>
          </div>
        </div>

        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onCancel}
            className="rounded-xl text-slate-400 hover:text-slate-700 shrink-0"
          >
            <X className="size-4" />
          </Button>
        )}
      </div>

      {/* Form Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-50/30">
        {/* Destinatario */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <UserCheck className="size-3.5 text-teal-600" />
              <span>Destinatario del mensaje</span>
            </Label>
            {!isSuperAdmin && (
              <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-semibold">
                {targetRecipientLabel}
              </Badge>
            )}
          </div>

          {isSuperAdmin ? (
            <Select value={recipientId} onValueChange={setRecipientId}>
              <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs font-semibold bg-slate-50/60">
                <SelectValue placeholder="Elegir usuario de La 30..." />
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
                      : ""}{" "}
                    ({contact.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-[11px] text-slate-500">
              Todos tus reportes y pantallazos llegan de forma privada
              directamente a <strong>{targetRecipientLabel}</strong>.
            </p>
          )}
        </div>

        {/* Paso 1: Tipo de PQRS */}
        <div className="space-y-2">
          <Label className="text-xs font-bold text-slate-700">
            1. ¿Qué tipo de mensaje deseas enviar?
          </Label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {PQRS_TYPE_OPTIONS.map((typeKey) => {
              const meta = PQRS_TYPE_META[typeKey];
              const isSelected = pqrsType === typeKey;
              return (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setPqrsType(typeKey)}
                  className={cn(
                    "px-3 py-2.5 rounded-2xl border text-left transition-all cursor-pointer",
                    isSelected
                      ? "bg-teal-50/80 border-teal-400 text-teal-900 shadow-2xs ring-1 ring-teal-300/60"
                      : "bg-white border-slate-200/80 text-slate-600 hover:bg-slate-50",
                  )}
                >
                  <p className="text-xs font-bold">{meta.label}</p>
                  <p className="text-[10px] text-slate-500 line-clamp-2 mt-0.5 leading-tight">
                    {meta.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paso 2: Selección de módulo */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-bold text-slate-700">
              2. Señala el módulo relacionado
            </Label>
            <span className="text-[11px] font-semibold text-teal-700">
              {selectedModule.label}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {PQRS_MODULES.map((mod) => {
              const active = mod.key === moduleKey;
              return (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => setModuleKey(mod.key)}
                  className={cn(
                    "p-2.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-2",
                    active
                      ? "bg-sky-50/80 border-sky-300 text-slate-900 shadow-2xs ring-1 ring-sky-200"
                      : "bg-white border-slate-200/80 text-slate-600 hover:bg-slate-50",
                  )}
                >
                  <span
                    className={cn(
                      "size-2 rounded-full mt-1.5 shrink-0",
                      mod.dotClass,
                    )}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{mod.label}</p>
                    <p className="text-[10px] text-slate-400 line-clamp-1">
                      {mod.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paso 3: Asunto, prioridad, mensaje y pantallazos */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-4 shadow-2xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs font-bold text-slate-700">
                3. Asunto breve *
              </Label>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={160}
                placeholder={`Ej: Revisión en ${selectedModule.label}`}
                className="h-10 rounded-xl border-slate-200 text-sm bg-slate-50/40"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-700">
                Prioridad
              </Label>
              <Select
                value={priority}
                onValueChange={(v) => setPriority(v as PqrsPriority)}
              >
                <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs font-semibold bg-slate-50/40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {(Object.keys(PQRS_PRIORITY_META) as PqrsPriority[]).map(
                    (pKey) => (
                      <SelectItem
                        key={pKey}
                        value={pKey}
                        className="text-xs font-medium"
                      >
                        {PQRS_PRIORITY_META[pKey].label}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-slate-700">
              4. Expresa tu solicitud o describe la falla
            </Label>
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onPaste={handlePaste}
              rows={4}
              placeholder="Cuéntanos qué necesitas, qué sucedió o qué mejora te gustaría ver. También puedes pegar un pantallazo directamente aquí (Ctrl+V / Cmd+V)..."
              className="rounded-2xl border-slate-200 text-xs sm:text-sm leading-relaxed bg-slate-50/40"
            />
          </div>

          {/* Adjuntar / Capturar pantallazos y Notas de voz */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">
                Adjuntos: {screenshots.length} imagen(es) · {audios.length}{" "}
                nota(s) de voz
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <PqrsVoiceRecordButton
                  disabled={isSubmitting}
                  isRecording={voiceRecorder.isRecording}
                  onStart={() => void voiceRecorder.startRecording()}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCaptureNow}
                  disabled={isCapturing || isSubmitting}
                  className="h-8 rounded-xl text-[11px] font-semibold gap-1.5 border-slate-200 text-slate-700"
                >
                  {isCapturing ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Camera className="size-3.5 text-teal-600" />
                  )}
                  <span>Capturar pantalla</span>
                </Button>
                <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors">
                  <ImagePlus className="size-3.5 text-sky-600" />
                  <span>Subir pantallazo</span>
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
              </div>
            </div>

            {voiceRecorder.isRecording && (
              <PqrsVoiceRecordingBanner
                elapsedSeconds={voiceRecorder.elapsedSeconds}
                liveLevels={voiceRecorder.liveLevels}
                onCancel={voiceRecorder.cancelRecording}
                onFinish={voiceRecorder.stopAndSave}
              />
            )}

            {audios.length > 0 && (
              <div className="flex flex-wrap gap-2.5 pt-1">
                {audios.map((audio) => (
                  <PqrsAudioPlayer
                    key={audio.id}
                    draftAudio={audio}
                    variant="draft"
                    onRemoveDraft={() => {
                      URL.revokeObjectURL(audio.previewUrl);
                      setAudios((prev) =>
                        prev.filter((a) => a.id !== audio.id),
                      );
                    }}
                  />
                ))}
              </div>
            )}

            {screenshots.length > 0 && (
              <div className="flex flex-wrap gap-2.5 pt-1">
                {screenshots.map((shot) => (
                  <div
                    key={shot.id}
                    className="relative w-32 rounded-2xl border border-slate-200 overflow-hidden bg-slate-50"
                  >
                    <img
                      src={shot.previewUrl}
                      alt={shot.fileName}
                      className="w-full h-20 object-cover"
                    />
                    <div className="px-2 py-1 text-[10px] text-slate-600 truncate bg-white border-t border-slate-100">
                      {shot.fileName}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setScreenshots((prev) =>
                          prev.filter((s) => s.id !== shot.id),
                        )
                      }
                      className="absolute top-1 right-1 size-6 rounded-full bg-white/95 text-rose-600 border border-slate-200 flex items-center justify-center shadow-xs hover:bg-rose-50"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-slate-100 bg-white flex items-center justify-between gap-3">
        <span className="text-[11px] text-slate-400 hidden sm:inline">
          Módulo:{" "}
          <strong className="text-slate-600">{selectedModule.label}</strong>
        </span>
        <div className="flex items-center gap-2 ml-auto">
          {onCancel && (
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={isSubmitting}
              className="rounded-xl text-xs font-semibold border-slate-200"
            >
              Cancelar
            </Button>
          )}
          <Button
            type="submit"
            disabled={isSubmitting || voiceRecorder.isRecording}
            className="rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white gap-1.5 px-5 shadow-xs"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Enviando...</span>
              </>
            ) : (
              <>
                <Send className="size-4" />
                <span>Enviar PQRS</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}
