import { useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Loader2, Mic, Pause, Play, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { getSignedPqrsScreenshotUrl } from "@/lib/pqrsService";
import {
  formatAudioDuration,
  formatBytesCompact,
  getFallbackWaveform,
} from "@/lib/pqrsMediaUtils";
import type { CapturedAudio, PqrsAttachment } from "@/types";

const PQRS_AUDIO_PLAY_EVENT = "la30:pqrs-audio-play";
const PLAYBACK_RATES = [1, 1.5, 2] as const;

interface PqrsAudioPlayerProps {
  attachment?: PqrsAttachment;
  draftAudio?: CapturedAudio;
  variant?: "sent" | "received" | "draft";
  onRemoveDraft?: () => void;
}

export function PqrsAudioPlayer({
  attachment,
  draftAudio,
  variant = "received",
  onRemoveDraft,
}: PqrsAudioPlayerProps) {
  const playerId = useId();
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [signedUrl, setSignedUrl] = useState<string | null>(
    draftAudio ? draftAudio.previewUrl : null,
  );
  const [loadingUrl, setLoadingUrl] = useState<boolean>(
    Boolean(attachment && !draftAudio),
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRateIdx, setPlaybackRateIdx] = useState(0);

  const initialDuration =
    draftAudio?.durationSeconds ?? attachment?.duration_seconds ?? 0;
  const [duration, setDuration] = useState<number>(initialDuration);

  useEffect(() => {
    setDuration(
      draftAudio?.durationSeconds ?? attachment?.duration_seconds ?? 0,
    );
  }, [draftAudio?.durationSeconds, attachment?.duration_seconds]);

  useEffect(() => {
    if (draftAudio) {
      setSignedUrl(draftAudio.previewUrl);
      setLoadingUrl(false);
      return;
    }
    if (!attachment?.path) {
      setLoadingUrl(false);
      return;
    }

    let active = true;
    setLoadingUrl(true);
    void getSignedPqrsScreenshotUrl(attachment.path)
      .then((url) => {
        if (active) setSignedUrl(url);
      })
      .finally(() => {
        if (active) setLoadingUrl(false);
      });

    return () => {
      active = false;
    };
  }, [attachment?.path, draftAudio]);

  // Coordinar reproducción exclusiva: pausar otros reproductores al iniciar este
  useEffect(() => {
    const handleOtherPlay = (event: Event) => {
      const custom = event as CustomEvent<string>;
      if (
        custom.detail !== playerId &&
        audioRef.current &&
        !audioRef.current.paused
      ) {
        audioRef.current.pause();
      }
    };
    window.addEventListener(PQRS_AUDIO_PLAY_EVENT, handleOtherPlay);
    return () => {
      window.removeEventListener(PQRS_AUDIO_PLAY_EVENT, handleOtherPlay);
    };
  }, [playerId]);

  const bars = useMemo(() => {
    const source = draftAudio?.waveform ?? attachment?.waveform;
    if (Array.isArray(source) && source.length >= 8) {
      return source;
    }
    return getFallbackWaveform(
      draftAudio?.id ??
        attachment?.path ??
        attachment?.file_name ??
        "pqrs-audio",
    );
  }, [draftAudio, attachment]);

  const playbackRate = PLAYBACK_RATES[playbackRateIdx];

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !signedUrl) return;

    if (el.paused) {
      window.dispatchEvent(
        new CustomEvent<string>(PQRS_AUDIO_PLAY_EVENT, { detail: playerId }),
      );
      el.playbackRate = playbackRate;
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        toast.error("No se pudo reproducir la nota de voz.");
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const cycleRate = () => {
    setPlaybackRateIdx((prev) => (prev + 1) % PLAYBACK_RATES.length);
  };

  const handleSeek = (event: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    if (!el || duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(
      1,
      Math.max(0, (event.clientX - rect.left) / rect.width),
    );
    const nextTime = ratio * duration;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const sizeBytes = draftAudio?.sizeBytes ?? attachment?.size_bytes ?? 0;

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-2xl border px-3 py-2.5 shadow-2xs transition-all min-w-60 sm:min-w-72 max-w-sm",
        variant === "sent"
          ? "bg-white/90 border-teal-200/80 text-slate-900"
          : variant === "draft"
            ? "bg-white border-teal-200/90 text-slate-900"
            : "bg-slate-50/90 border-slate-200/90 text-slate-900",
      )}
    >
      <audio
        ref={audioRef}
        src={signedUrl ?? undefined}
        preload="metadata"
        className="hidden"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime || 0);
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
      />

      {/* Botón Play / Pause */}
      <button
        type="button"
        disabled={loadingUrl || !signedUrl}
        onClick={() => void togglePlay()}
        aria-label={isPlaying ? "Pausar nota de voz" : "Reproducir nota de voz"}
        className={cn(
          "size-9 rounded-full flex items-center justify-center shrink-0 transition-all shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
          isPlaying
            ? "bg-slate-900 text-white hover:bg-slate-800"
            : "bg-teal-600 text-white hover:bg-teal-700",
        )}
      >
        {loadingUrl ? (
          <Loader2 className="size-4 animate-spin" />
        ) : isPlaying ? (
          <Pause className="size-4 fill-current" />
        ) : (
          <Play className="size-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Forma de onda interactiva + tiempos */}
      <div className="flex-1 min-w-0 space-y-1.5">
        <div
          role="slider"
          aria-label="Progreso de nota de voz"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={handleSeek}
          className="h-7 flex items-center gap-0.5 cursor-pointer select-none"
        >
          {bars.map((peak, idx) => {
            const threshold = idx / bars.length;
            const filled =
              isPlaying || currentTime > 0 ? threshold <= progress : false;
            return (
              <span
                key={idx}
                className={cn(
                  "flex-1 rounded-full transition-colors duration-150 min-w-0.5",
                  filled
                    ? "bg-teal-600"
                    : variant === "sent" || variant === "draft"
                      ? "bg-teal-200/90 hover:bg-teal-300"
                      : "bg-slate-300/85 hover:bg-slate-400/80",
                )}
                style={{
                  height: `${Math.round(Math.max(0.18, Math.min(1, peak)) * 24)}px`,
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] font-medium text-slate-500">
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-600">
            <Mic className="size-2.5 text-teal-600" />
            <span>
              {isPlaying || currentTime > 0
                ? `${formatAudioDuration(currentTime)} / ${formatAudioDuration(duration)}`
                : formatAudioDuration(duration)}
            </span>
          </span>

          <div className="flex items-center gap-1.5">
            {sizeBytes > 0 && (
              <span className="text-[9px] text-slate-400 hidden sm:inline">
                {formatBytesCompact(sizeBytes)}
              </span>
            )}
            <button
              type="button"
              onClick={cycleRate}
              title="Cambiar velocidad de reproducción"
              className="px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-800 font-mono text-[9px] font-bold transition-colors cursor-pointer"
            >
              {playbackRate}x
            </button>
          </div>
        </div>
      </div>

      {/* Acción derecha: eliminar borrador o descargar */}
      {variant === "draft" && onRemoveDraft ? (
        <button
          type="button"
          onClick={onRemoveDraft}
          title="Quitar nota de voz"
          className="size-7 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
        >
          <Trash2 className="size-3.5" />
        </button>
      ) : attachment && signedUrl ? (
        <a
          href={signedUrl}
          download={attachment.file_name}
          target="_blank"
          rel="noreferrer"
          title="Descargar audio"
          className="size-7 rounded-full text-slate-400 hover:text-teal-700 hover:bg-teal-50 flex items-center justify-center transition-colors shrink-0"
        >
          <Download className="size-3.5" />
        </a>
      ) : null}
    </div>
  );
}
