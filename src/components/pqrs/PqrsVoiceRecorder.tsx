import { Check, Mic, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatAudioDuration,
  MAX_PQRS_AUDIO_DURATION_SECONDS,
} from "@/lib/pqrsMediaUtils";

interface PqrsVoiceRecordingBannerProps {
  elapsedSeconds: number;
  liveLevels: number[];
  onCancel: () => void;
  onFinish: () => void;
}

export function PqrsVoiceRecordingBanner({
  elapsedSeconds,
  liveLevels,
  onCancel,
  onFinish,
}: PqrsVoiceRecordingBannerProps) {
  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-2xl border border-rose-200/90 bg-linear-to-r from-rose-50/85 via-white to-teal-50/70 px-3.5 py-2.5 shadow-xs animate-in fade-in slide-in-from-bottom-1 duration-200">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="relative flex size-2.5 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
          <span className="relative inline-flex rounded-full size-2.5 bg-rose-600" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-slate-900 leading-none">
            Grabando nota de voz
          </p>
          <p className="text-[10px] font-mono tabular-nums text-slate-500 mt-1 leading-none">
            {formatAudioDuration(elapsedSeconds)} /{" "}
            {formatAudioDuration(MAX_PQRS_AUDIO_DURATION_SECONDS)}
          </p>
        </div>
      </div>

      {/* Onda reactiva en vivo */}
      <div
        aria-hidden="true"
        className="flex-1 h-7 flex items-center justify-center gap-1 min-w-28 max-w-56 px-1"
      >
        {liveLevels.map((lvl, idx) => (
          <span
            key={idx}
            className="flex-1 rounded-full bg-linear-to-t from-teal-600 to-rose-500 transition-all duration-75 min-w-0.5"
            style={{
              height: `${Math.round(Math.max(0.18, Math.min(1, lvl)) * 24)}px`,
            }}
          />
        ))}
      </div>

      <div className="flex items-center gap-1.5 ml-auto shrink-0">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onCancel}
          className="h-8 px-2.5 rounded-xl text-[11px] font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 gap-1"
        >
          <Trash2 className="size-3.5" />
          <span>Cancelar</span>
        </Button>

        <Button
          type="button"
          size="sm"
          onClick={onFinish}
          className="h-8 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold gap-1 shadow-xs"
        >
          <Check className="size-3.5" />
          <span>Listo</span>
        </Button>
      </div>
    </div>
  );
}

interface PqrsVoiceRecordButtonProps {
  disabled?: boolean;
  isRecording?: boolean;
  compact?: boolean;
  onStart: () => void;
}

export function PqrsVoiceRecordButton({
  disabled = false,
  isRecording = false,
  compact = false,
  onStart,
}: PqrsVoiceRecordButtonProps) {
  if (isRecording) return null;

  if (compact) {
    return (
      <Button
        type="button"
        variant="outline"
        size="icon"
        disabled={disabled}
        onClick={onStart}
        title="Grabar nota de voz"
        aria-label="Grabar nota de voz"
        className="size-10 rounded-xl border-slate-200 text-slate-600 hover:text-teal-700 hover:bg-teal-50/70 hover:border-teal-200"
      >
        <Mic className="size-4" />
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={onStart}
      className="h-8 rounded-xl text-[11px] font-semibold gap-1.5 border-slate-200 bg-white hover:bg-teal-50/70 hover:border-teal-200 text-slate-700 hover:text-teal-800"
    >
      <Mic className="size-3.5 text-teal-600" />
      <span>Grabar audio</span>
    </Button>
  );
}
