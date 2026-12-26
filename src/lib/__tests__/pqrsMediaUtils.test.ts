import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  buildCapturedAudioFromBlob,
  DEFAULT_PQRS_WAVEFORM_BARS,
  formatAudioDuration,
  formatBytesCompact,
  formatPqrsAttachmentsPreview,
  getAudioFileExtension,
  getFallbackWaveform,
  isAudioAttachment,
  MAX_PQRS_AUDIO_BYTES,
  normalizeWaveformPeaks,
  stripMimeParameters,
} from "../pqrsMediaUtils";
import type { PqrsAttachment } from "@/types";

describe("pqrsMediaUtils", () => {
  beforeEach(() => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-audio-url");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes MIME parameters and maps file extensions safely", () => {
    expect(stripMimeParameters("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(stripMimeParameters("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(stripMimeParameters("audio/x-wav")).toBe("audio/wav");
    expect(stripMimeParameters("audio/mp3")).toBe("audio/mpeg");

    expect(getAudioFileExtension("audio/webm;codecs=opus")).toBe("webm");
    expect(getAudioFileExtension("audio/mp4")).toBe("m4a");
    expect(getAudioFileExtension("audio/ogg;codecs=opus")).toBe("ogg");
    expect(getAudioFileExtension("audio/mpeg")).toBe("mp3");
    expect(getAudioFileExtension("audio/wav")).toBe("wav");
  });

  it("formats durations and byte sizes gracefully for invalid and valid inputs", () => {
    expect(formatAudioDuration(0)).toBe("0:00");
    expect(formatAudioDuration(14)).toBe("0:14");
    expect(formatAudioDuration(125)).toBe("2:05");
    expect(formatAudioDuration(Number.POSITIVE_INFINITY)).toBe("0:00");
    expect(formatAudioDuration(Number.NaN)).toBe("0:00");
    expect(formatAudioDuration(-5)).toBe("0:00");

    expect(formatBytesCompact(512)).toBe("1 KB");
    expect(formatBytesCompact(48_000)).toBe("47 KB");
    expect(formatBytesCompact(2_500_000)).toBe("2.4 MB");
  });

  it("builds bounded waveforms and deterministic fallback bars", () => {
    const emptyBars = normalizeWaveformPeaks([], 20);
    expect(emptyBars).toHaveLength(20);
    expect(emptyBars.every((v) => v >= 0.15 && v <= 1)).toBe(true);

    const bars = normalizeWaveformPeaks([0.1, 0.4, 0.9, 0.2, 0.5, 0.8], 28);
    expect(bars).toHaveLength(DEFAULT_PQRS_WAVEFORM_BARS);
    expect(bars.every((v) => v >= 0.16 && v <= 1)).toBe(true);

    expect(getFallbackWaveform("seed-a")).toEqual(
      getFallbackWaveform("seed-a"),
    );
    expect(getFallbackWaveform("seed-a")).not.toEqual(
      getFallbackWaveform("seed-b"),
    );
  });

  it("detects audio attachments and renders crisp preview labels", () => {
    const audioAtt: PqrsAttachment = {
      path: "t/u/nota.webm",
      file_name: "nota.webm",
      mime_type: "audio/webm",
      size_bytes: 12000,
      kind: "audio",
      duration_seconds: 18,
    };
    const imgAtt: PqrsAttachment = {
      path: "t/u/captura.png",
      file_name: "captura.png",
      mime_type: "image/png",
      size_bytes: 42000,
      kind: "image",
    };

    expect(isAudioAttachment(audioAtt)).toBe(true);
    expect(isAudioAttachment(imgAtt)).toBe(false);
    expect(
      isAudioAttachment({
        path: "t/u/voice.m4a",
        file_name: "voice.m4a",
        mime_type: "",
        size_bytes: 1000,
      }),
    ).toBe(true);

    expect(formatPqrsAttachmentsPreview([audioAtt])).toBe(
      "🎤 Nota de voz (0:18)",
    );
    expect(formatPqrsAttachmentsPreview([audioAtt, audioAtt])).toBe(
      "🎤 2 notas de voz",
    );
    expect(formatPqrsAttachmentsPreview([audioAtt, imgAtt])).toBe(
      "🎤 Nota de voz y pantallazo(s) adjunto(s)",
    );
    expect(formatPqrsAttachmentsPreview([imgAtt, imgAtt])).toBe(
      "📷 2 pantallazo(s) adjunto(s)",
    );
  });

  it("builds sanitized CapturedAudio objects and guards size limits", () => {
    const emptyBlob = new Blob([], { type: "audio/webm" });
    expect(() => buildCapturedAudioFromBlob(emptyBlob, 2, [])).toThrow();

    const oversized = {
      size: MAX_PQRS_AUDIO_BYTES + 1,
      type: "audio/webm",
    } as Blob;
    expect(() => buildCapturedAudioFromBlob(oversized, 10, [])).toThrow();

    const validBlob = new Blob(["audio-bytes"], {
      type: "audio/webm;codecs=opus",
    });
    const captured = buildCapturedAudioFromBlob(
      validBlob,
      9.4,
      [0.2, 0.7, 0.4, 0.9],
    );
    expect(captured.mimeType).toBe("audio/webm");
    expect(captured.fileName).toMatch(/\.webm$/);
    expect(captured.durationSeconds).toBe(9);
    expect(captured.waveform).toHaveLength(DEFAULT_PQRS_WAVEFORM_BARS);
    expect(captured.previewUrl).toBe("blob:mock-audio-url");
  });
});
