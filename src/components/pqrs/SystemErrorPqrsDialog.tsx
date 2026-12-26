import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import pkg from "../../../package.json";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Paperclip,
  Send,
  ShieldAlert,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  buildPqrsUrl,
  getPqrsModuleMeta,
  PQRS_MODULES,
  PQRS_PRIORITY_META,
} from "@/lib/pqrsConstants";
import { captureAppScreenshot, fileToPqrsImage } from "@/lib/screenshotCapture";
import { useAuth } from "@/context/AuthContext";
import { useStore } from "@/context/StoreContext";
import { useCompany } from "@/context/CompanyContext";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { PqrsAudioPlayer } from "./PqrsAudioPlayer";
import {
  PqrsVoiceRecordButton,
  PqrsVoiceRecordingBanner,
} from "./PqrsVoiceRecorder";
import type {
  CapturedAudio,
  CapturedScreenshot,
  PendingSystemErrorReport,
  PqrsErrorContext,
  PqrsPriority,
} from "@/types";
import type { CreatePqrsInput } from "@/context/pqrsContextDef";

interface SystemErrorPqrsDialogProps {
  report: PendingSystemErrorReport | null;
  superAdminName: string;
  onDismiss: (muteForSession?: boolean) => void;
  onSubmitReport: (input: CreatePqrsInput) => Promise<{ ticketId: string }>;
}

export function SystemErrorPqrsDialog({
  report,
  superAdminName,
  onDismiss,
  onSubmitReport,
}: SystemErrorPqrsDialogProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeStore } = useStore();
  const { activeCompany } = useCompany();

  const [step, setStep] = useState<"prompt" | "draft">("prompt");
  const [muteForSession, setMuteForSession] = useState(false);
  const [moduleKey, setModuleKey] = useState("sistema_general");
  const [priority, setPriority] = useState<PqrsPriority>("alta");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [screenshots, setScreenshots] = useState<CapturedScreenshot[]>([]);
  const [audios, setAudios] = useState<CapturedAudio[]>([]);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  const voiceRecorder = useVoiceRecorder({
    onCaptured: (audio) => {
      setAudios((prev) => [...prev, audio]);
      toast.success("Nota de voz adjuntada");
    },
  });

  useEffect(() => {
    if (!report) return;
    setStep("prompt");
    setMuteForSession(false);
    setModuleKey(report.moduleKey);
    setPriority(report.suggestedPriority);
    setSubject(report.suggestedSubject);
    setBody(report.suggestedBody);
    setScreenshots(report.screenshot ? [report.screenshot] : []);
    setAudios([]);
    setShowTechDetails(false);
    setIsSending(false);
  }, [report]);

  if (!report) return null;

  const selectedModule = getPqrsModuleMeta(moduleKey);

  const handleClose = () => {
    if (voiceRecorder.isRecording) {
      voiceRecorder.cancelRecording();
    }
    audios.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    setAudios([]);
    onDismiss(muteForSession);
  };

  const handleFileUpload = async (files: FileList | null) => {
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

  const handleRetakeScreenshot = async () => {
    setIsCapturing(true);
    try {
      const fresh = await captureAppScreenshot({
        label: `Captura manual (${selectedModule.label})`,
        errorBannerText: report.spanishSummary,
      });
      if (fresh) {
        setScreenshots((prev) => [
          fresh,
          ...prev.filter((s) => !s.isAutoCaptured),
        ]);
        toast.success("Pantallazo actualizado");
      }
    } finally {
      setIsCapturing(false);
    }
  };

  const handleRemoveScreenshot = (id: string) => {
    setScreenshots((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSend = async () => {
    const cleanSubject = subject.trim();
    const cleanBody = body.trim();
    if (cleanSubject.length < 3) {
      toast.error("Por favor ingresa un asunto de al menos 3 caracteres.");
      return;
    }
    if (!cleanBody && screenshots.length === 0 && audios.length === 0) {
      toast.error(
        "Agrega una descripción, graba un audio o adjunta al menos un pantallazo.",
      );
      return;
    }

    setIsSending(true);
    try {
      const errorContext: PqrsErrorContext = {
        route: report.route,
        detected_module_key: selectedModule.key,
        detected_module_label: selectedModule.label,
        error_source: report.source,
        raw_error_message: report.rawMessage,
        spanish_summary: report.spanishSummary,
        technical_details: report.technicalDetails,
        http_status: report.httpStatus,
        store_name: activeStore?.name ?? null,
        company_name: activeCompany?.name ?? "La 30 Perros y Hamburguesas",
        app_version: pkg.version,
        user_agent:
          typeof navigator !== "undefined" ? navigator.userAgent : undefined,
        occurred_at: report.occurredAt,
      };

      const fullMessage = [
        cleanBody,
        "",
        "── Informe Técnico Automático ──",
        `• Resumen: ${report.spanishSummary}`,
        `• Módulo: ${selectedModule.label}`,
        activeStore?.name ? `• Sede activa: ${activeStore.name}` : null,
        `• Ruta: ${report.route}`,
        `• Detalle: ${report.rawMessage}`,
      ]
        .filter((line) => line !== null)
        .join("\n");

      const { ticketId } = await onSubmitReport({
        pqrsType: "fallo_sistema",
        moduleKey: selectedModule.key,
        moduleLabel: selectedModule.label,
        subject: cleanSubject,
        body: fullMessage,
        priority,
        isAutoError: true,
        errorContext,
        screenshots,
        audios,
      });

      audios.forEach((a) => URL.revokeObjectURL(a.previewUrl));
      setAudios([]);
      toast.success(`PQRS enviado a ${superAdminName}`, {
        description: "El informe y el pantallazo se enviaron correctamente.",
        action: {
          label: "Abrir PQRS",
          onClick: () =>
            navigate(buildPqrsUrl(user?.role, { ticketId })),
        },
      });
      onDismiss(false);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "No fue posible enviar el PQRS en este momento",
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog
      open={Boolean(report)}
      onOpenChange={(open) => {
        if (!open && !isSending) handleClose();
      }}
    >
      <DialogContent
        className={
          step === "prompt"
            ? "max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
            : "max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
        }
      >
        {step === "prompt" ? (
          <>
            <DialogHeader className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="size-11 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center shrink-0">
                  <ShieldAlert className="size-5" />
                </div>
                <div>
                  <Badge className="bg-sky-50 text-sky-700 border border-sky-200/80 font-semibold text-[10px] mb-1">
                    Monitor Automático PQRS
                  </Badge>
                  <DialogTitle className="text-lg font-extrabold text-slate-900">
                    ¿Generar PQRS?
                  </DialogTitle>
                </div>
              </div>
              <DialogDescription className="text-xs text-slate-600 leading-relaxed">
                El sistema detectó una falla inesperada en{" "}
                <strong className="text-slate-900">{report.moduleLabel}</strong>
                . Si confirmas, armaremos automáticamente el informe en español
                y el pantallazo para que puedas revisarlo o enviarlo a{" "}
                <strong className="text-slate-900">{superAdminName}</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                <span>Diagnóstico preliminar</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {report.spanishSummary}
              </p>
              {report.screenshot && (
                <div className="flex items-center gap-2 pt-1 text-[11px] font-medium text-teal-700">
                  <Camera className="size-3.5" />
                  <span>
                    Pantallazo automático capturado y listo para revisar
                  </span>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-500 cursor-pointer select-none pt-1">
              <Checkbox
                checked={muteForSession}
                onCheckedChange={(checked) =>
                  setMuteForSession(Boolean(checked))
                }
              />
              <span>No volver a preguntar por fallos en esta sesión</span>
            </label>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                className="rounded-xl text-xs font-semibold border-slate-200"
              >
                Ahora no
              </Button>
              <Button
                type="button"
                onClick={() => setStep("draft")}
                className="rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white gap-1.5 shadow-sm"
              >
                <CheckCircle2 className="size-4" />
                <span>Confirmar y Revisar Mensaje</span>
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader className="space-y-2 border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                <div className="flex items-center gap-2.5">
                  <div className="size-9 rounded-xl bg-teal-50 border border-teal-200/70 text-teal-700 flex items-center justify-center">
                    <Send className="size-4" />
                  </div>
                  <div>
                    <DialogTitle className="text-base font-extrabold text-slate-900">
                      Borrador Automático de PQRS
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500">
                      Revisa, edita o envía este reporte privado directamente al
                      soporte administrativo.
                    </DialogDescription>
                  </div>
                </div>

                <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200/80 gap-1.5 text-[11px] font-semibold">
                  <UserCheck className="size-3.5" />
                  <span>Para: {superAdminName}</span>
                </Badge>
              </div>
            </DialogHeader>

            <div className="space-y-4 py-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Módulo donde ocurrió la falla
                  </Label>
                  <Select value={moduleKey} onValueChange={setModuleKey}>
                    <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs font-semibold bg-slate-50/50">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {PQRS_MODULES.map((m) => (
                        <SelectItem
                          key={m.key}
                          value={m.key}
                          className="text-xs font-medium"
                        >
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Prioridad
                  </Label>
                  <Select
                    value={priority}
                    onValueChange={(v) => setPriority(v as PqrsPriority)}
                  >
                    <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs font-semibold bg-slate-50/50">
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
                <Label className="text-xs font-semibold text-slate-700">
                  Asunto del reporte
                </Label>
                <Input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  maxLength={160}
                  className="h-10 rounded-xl border-slate-200 text-sm font-medium"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Descripción en español (editable)
                </Label>
                <Textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={5}
                  className="rounded-2xl border-slate-200 text-xs leading-relaxed bg-slate-50/40"
                />
              </div>

              {/* Pantallazos y Notas de Voz */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Paperclip className="size-3.5 text-slate-500" />
                    <span>
                      Adjuntos ({screenshots.length} imagen(es) ·{" "}
                      {audios.length} audio(s))
                    </span>
                  </Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <PqrsVoiceRecordButton
                      disabled={isSending}
                      isRecording={voiceRecorder.isRecording}
                      onStart={() => void voiceRecorder.startRecording()}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleRetakeScreenshot}
                      disabled={isCapturing || isSending}
                      className="h-8 rounded-xl text-[11px] font-semibold gap-1 border-slate-200"
                    >
                      {isCapturing ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Camera className="size-3" />
                      )}
                      <span>Recapturar</span>
                    </Button>
                    <label className="inline-flex items-center gap-1 h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <ImagePlus className="size-3" />
                      <span>Subir otro</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleFileUpload(e.target.files);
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
                  <div className="flex flex-wrap gap-2.5">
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
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {screenshots.map((shot) => (
                      <div
                        key={shot.id}
                        className="relative group rounded-2xl border border-slate-200 overflow-hidden bg-slate-50"
                      >
                        <img
                          src={shot.previewUrl}
                          alt={shot.fileName}
                          className="w-full h-24 object-cover"
                        />
                        <div className="px-2 py-1 text-[10px] font-medium text-slate-600 truncate bg-white border-t border-slate-100">
                          {shot.isAutoCaptured
                            ? "Captura automática"
                            : shot.fileName}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveScreenshot(shot.id)}
                          title="Quitar imagen"
                          className="absolute top-1.5 right-1.5 size-6 rounded-full bg-white/90 text-rose-600 border border-slate-200 flex items-center justify-center shadow-xs hover:bg-rose-50"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Detalle técnico colapsable */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowTechDetails((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-100/60"
                >
                  <span>Ver informe técnico automático que se adjuntará</span>
                  {showTechDetails ? (
                    <ChevronUp className="size-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="size-4 text-slate-400" />
                  )}
                </button>
                {showTechDetails && (
                  <pre className="px-3.5 pb-3 text-[11px] font-mono text-slate-600 whitespace-pre-wrap wrap-break-word border-t border-slate-200/60 pt-2.5 max-h-40 overflow-y-auto">
                    {report.technicalDetails}
                  </pre>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2 border-t border-slate-100 pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={isSending}
                onClick={handleClose}
                className="rounded-xl text-xs font-semibold border-slate-200"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={isSending || voiceRecorder.isRecording}
                onClick={handleSend}
                className="rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white gap-1.5 shadow-sm px-5"
              >
                {isSending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Enviando PQRS...</span>
                  </>
                ) : (
                  <>
                    <Send className="size-4" />
                    <span>Enviar a {superAdminName}</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
