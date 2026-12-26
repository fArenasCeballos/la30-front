import type { CapturedAudio, PqrsAttachment } from "@/types";

export const MAX_PQRS_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PQRS_AUDIO_DURATION_SECONDS = 300; // 5 minutos
export const DEFAULT_PQRS_WAVEFORM_BARS = 28;

const SUPPORTED_AUDIO_MIMES = new Set<string>([
  "audio/webm",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/aac",
]);

/**
 * Elimina parámetros de códec del MIME (ej. "audio/webm;codecs=opus" -> "audio/webm")
 * para cumplir estrictamente con allowed_mime_types de Supabase Storage.
 */
export function stripMimeParameters(mimeType?: string | null): string {
  const base = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (base === "audio/x-wav") return "audio/wav";
  if (base === "audio/mp3") return "audio/mpeg";
  return base;
}

export function getAudioFileExtension(mimeType?: string | null): string {
  const base = stripMimeParameters(mimeType);
  if (
    base === "audio/mp4" ||
    base === "audio/m4a" ||
    base === "audio/x-m4a" ||
    base === "audio/aac"
  ) {
    return "m4a";
  }
  if (base === "audio/ogg") return "ogg";
  if (base === "audio/wav") return "wav";
  if (base === "audio/mpeg" || base === "audio/mp3") return "mp3";
  return "webm";
}

export function pickSupportedAudioRecorderMimeType(): string {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return "";
  }

  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];

  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return "";
}

export function formatAudioDuration(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatBytesCompact(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function normalizeWaveformPeaks(
  samples: number[],
  barCount = DEFAULT_PQRS_WAVEFORM_BARS,
): number[] {
  const safeCount = Math.max(4, barCount);
  if (!samples || samples.length === 0) {
    return Array.from({ length: safeCount }, () => 0.24);
  }

  const maxPeak = Math.max(
    ...samples.map((v) => (Number.isFinite(v) ? Math.abs(v) : 0)),
    0.01,
  );
  const result: number[] = [];

  for (let i = 0; i < safeCount; i += 1) {
    const startIdx = Math.floor((i * samples.length) / safeCount);
    const endIdx = Math.max(
      startIdx + 1,
      Math.floor(((i + 1) * samples.length) / safeCount),
    );
    let bucketPeak = 0;
    for (let j = startIdx; j < endIdx && j < samples.length; j += 1) {
      const val = Number.isFinite(samples[j]) ? Math.abs(samples[j]) : 0;
      if (val > bucketPeak) bucketPeak = val;
    }
    const normalized = 0.16 + (bucketPeak / maxPeak) * 0.84;
    result.push(Math.min(1, Math.max(0.16, Number(normalized.toFixed(2)))));
  }

  return result;
}

export function getFallbackWaveform(
  seed: string,
  barCount = DEFAULT_PQRS_WAVEFORM_BARS,
): number[] {
  const safeCount = Math.max(4, barCount);
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    hash ^= i + 0x9e3779b9;
    hash = Math.imul(hash, 0x85ebca6b);
    const unit = ((hash >>> 0) % 1000) / 1000;
    bars.push(Number((0.24 + unit * 0.64).toFixed(2)));
  }
  return bars;
}

export function isAudioAttachment(
  attachment: Pick<PqrsAttachment, "kind" | "mime_type" | "file_name">,
): boolean {
  if (attachment.kind === "audio") return true;
  const mime = (attachment.mime_type ?? "").toLowerCase();
  if (mime.startsWith("audio/")) return true;
  const file = (attachment.file_name ?? "").toLowerCase();
  return (
    file.endsWith(".m4a") ||
    file.endsWith(".mp3") ||
    file.endsWith(".ogg") ||
    file.endsWith(".wav") ||
    file.endsWith(".aac")
  );
}

export function formatPqrsAttachmentsPreview(
  attachments?: PqrsAttachment[] | null,
): string {
  if (!attachments || attachments.length === 0) return "";
  const audios = attachments.filter((a) => isAudioAttachment(a));
  const imagesCount = attachments.length - audios.length;

  if (audios.length > 0 && imagesCount > 0) {
    return "🎤 Nota de voz y pantallazo(s) adjunto(s)";
  }
  if (audios.length === 1) {
    const dur = audios[0].duration_seconds;
    return dur != null && Number.isFinite(dur) && dur >= 0
      ? `🎤 Nota de voz (${formatAudioDuration(dur)})`
      : "🎤 Nota de voz";
  }
  if (audios.length > 1) {
    return `🎤 ${audios.length} notas de voz`;
  }
  return `📷 ${attachments.length} pantallazo(s) adjunto(s)`;
}

export function buildCapturedAudioFromBlob(
  blob: Blob,
  durationSeconds: number,
  rawSamples: number[],
): CapturedAudio {
  if (!blob || blob.size === 0) {
    throw new Error("El audio grabado está vacío. Intenta grabar nuevamente.");
  }
  if (blob.size > MAX_PQRS_AUDIO_BYTES) {
    throw new Error("El audio supera el límite máximo permitido de 10 MB.");
  }

  const normalizedMime = stripMimeParameters(blob.type) || "audio/webm";
  const finalMime = SUPPORTED_AUDIO_MIMES.has(normalizedMime)
    ? normalizedMime
    : "audio/webm";

  const cleanBlob = new Blob([blob], { type: finalMime });
  const ext = getAudioFileExtension(finalMime);
  const safeDuration = Math.max(1, Math.round(durationSeconds));

  return {
    id: crypto.randomUUID(),
    fileName: `nota-voz-${Date.now()}.${ext}`,
    mimeType: finalMime,
    blob: cleanBlob,
    previewUrl: URL.createObjectURL(cleanBlob),
    sizeBytes: cleanBlob.size,
    durationSeconds: safeDuration,
    waveform: normalizeWaveformPeaks(rawSamples),
  };
}
