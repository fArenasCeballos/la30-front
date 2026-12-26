import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  buildCapturedAudioFromBlob,
  MAX_PQRS_AUDIO_DURATION_SECONDS,
  pickSupportedAudioRecorderMimeType,
} from "@/lib/pqrsMediaUtils";
import type { CapturedAudio } from "@/types";

interface UseVoiceRecorderOptions {
  onCaptured: (audio: CapturedAudio) => void;
}

const LIVE_METER_BARS = 24;

export function useVoiceRecorder({ onCaptured }: UseVoiceRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [liveLevels, setLiveLevels] = useState<number[]>(() =>
    Array.from({ length: LIVE_METER_BARS }, () => 0.18),
  );

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const timerIdRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const samplesRef = useRef<number[]>([]);
  const startedAtRef = useRef<number>(0);
  const actionModeRef = useRef<"save" | "cancel">("save");

  const cleanupResources = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (timerIdRef.current !== null) {
      window.clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {
        // ignore close errors
      });
      audioContextRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      actionModeRef.current = "cancel";
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore stop errors on unmount
        }
      }
      cleanupResources();
    };
  }, [cleanupResources]);

  const stopAndSave = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    actionModeRef.current = "save";
    recorder.stop();
  }, []);

  const cancelRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    actionModeRef.current = "cancel";
    setIsRecording(false);
    setElapsedSeconds(0);
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        cleanupResources();
      }
    } else {
      cleanupResources();
    }
  }, [cleanupResources]);

  const startRecording = useCallback(async () => {
    if (isRecording) return;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      toast.error(
        "Tu navegador o dispositivo no permite grabar audio directamente.",
      );
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const domErr = err as { name?: string };
      if (
        domErr?.name === "NotAllowedError" ||
        domErr?.name === "PermissionDeniedError"
      ) {
        toast.error(
          "Permiso de micrófono denegado. Habilítalo en tu navegador para grabar.",
        );
      } else if (domErr?.name === "NotFoundError") {
        toast.error("No se encontró un micrófono conectado en este equipo.");
      } else {
        toast.error("No fue posible iniciar el micrófono.");
      }
      return;
    }

    mediaStreamRef.current = stream;
    chunksRef.current = [];
    samplesRef.current = [];
    startedAtRef.current = Date.now();
    actionModeRef.current = "save";

    const preferredMime = pickSupportedAudioRecorderMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      const mode = actionModeRef.current;
      const recordedChunks = chunksRef.current;
      const recordedSamples = [...samplesRef.current];
      const finalDuration = Math.max(
        1,
        Math.round((Date.now() - startedAtRef.current) / 1000),
      );
      const mimeType = recorder.mimeType || preferredMime || "audio/webm";

      cleanupResources();
      setIsRecording(false);
      setElapsedSeconds(0);
      setLiveLevels(Array.from({ length: LIVE_METER_BARS }, () => 0.18));

      if (mode === "cancel") {
        return;
      }

      try {
        const blob = new Blob(recordedChunks, { type: mimeType });
        const audio = buildCapturedAudioFromBlob(
          blob,
          finalDuration,
          recordedSamples,
        );
        onCaptured(audio);
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : "No se pudo procesar la nota de voz.",
        );
      }
    };

    recorder.onerror = () => {
      actionModeRef.current = "cancel";
      cleanupResources();
      setIsRecording(false);
      setElapsedSeconds(0);
      toast.error("Ocurrió un error durante la grabación de audio.");
    };

    // Analizador de nivel de voz en tiempo real para la forma de onda viva
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.fftSize);
        let lastFrameTime = 0;

        const sampleLoop = (ts: number) => {
          if (ts - lastFrameTime >= 75) {
            lastFrameTime = ts;
            analyser.getByteTimeDomainData(dataArray);
            let sumSquares = 0;
            for (let i = 0; i < dataArray.length; i += 1) {
              const centered = (dataArray[i] - 128) / 128;
              sumSquares += centered * centered;
            }
            const rms = Math.sqrt(sumSquares / dataArray.length);
            const normalizedLevel = Math.min(1, Math.max(0.16, rms * 3.8));
            samplesRef.current.push(normalizedLevel);
            setLiveLevels((prev) => [
              ...prev.slice(1),
              Number(normalizedLevel.toFixed(2)),
            ]);
          }
          rafIdRef.current = window.requestAnimationFrame(sampleLoop);
        };
        rafIdRef.current = window.requestAnimationFrame(sampleLoop);
      }
    } catch {
      // Fallback sin analizador en navegadores restringidos
    }

    recorder.start(250);
    setIsRecording(true);
    setElapsedSeconds(0);

    timerIdRef.current = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setElapsedSeconds(elapsed);
      if (elapsed >= MAX_PQRS_AUDIO_DURATION_SECONDS) {
        toast.info("Se alcanzó el límite de 5 minutos por nota de voz.");
        stopAndSave();
      }
    }, 500);
  }, [cleanupResources, isRecording, onCaptured, stopAndSave]);

  return {
    isRecording,
    elapsedSeconds,
    liveLevels,
    startRecording,
    stopAndSave,
    cancelRecording,
  };
}
