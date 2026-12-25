import pkg from "../../package.json";
import {
  extractRawErrorMessage,
  inferModuleFromLocation,
  translateSystemErrorToSpanish,
} from "./pqrsConstants";
import { captureAppScreenshot } from "./screenshotCapture";
import type { PendingSystemErrorReport, PqrsErrorSource } from "@/types";

export interface ReportSystemErrorInput {
  error: unknown;
  source: PqrsErrorSource;
  httpStatus?: number | null;
  url?: string;
  customRoute?: string;
}

type ErrorReportListener = (report: PendingSystemErrorReport) => void;

const COOLDOWN_MS = 45_000;
const IGNORED_PATTERNS = [
  "pqrs_tickets",
  "pqrs_messages",
  "pqrs-screenshots",
  "get_pqrs_contacts",
  "create_pqrs_ticket",
  "send_pqrs_message",
  "mark_pqrs_ticket_read",
  "update_pqrs_ticket_status",
  "resizeobserver loop",
  "aborterror",
  "err_canceled",
  "the operation was aborted",
  "user aborted a request",
];

let isEnabled = false;
let isSessionMuted = false;
let isFetchPatched = false;
const recentSignatures = new Map<string, number>();
const listeners = new Set<ErrorReportListener>();

export function setPqrsErrorMonitorEnabled(enabled: boolean): void {
  isEnabled = enabled;
}

export function isPqrsErrorMonitorEnabled(): boolean {
  return isEnabled;
}

export function setPqrsErrorAlertsMutedForSession(muted: boolean): void {
  isSessionMuted = muted;
}

export function isPqrsErrorAlertsMutedForSession(): boolean {
  return isSessionMuted;
}

export function resetPqrsErrorCooldowns(): void {
  recentSignatures.clear();
}

export function subscribePqrsSystemErrors(
  listener: ErrorReportListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function shouldIgnorePqrsSystemError(
  rawMessage: string,
  url = "",
): boolean {
  const combined = `${rawMessage} ${url}`.toLowerCase();
  if (IGNORED_PATTERNS.some((pattern) => combined.includes(pattern))) {
    return true;
  }

  // No disparar sobre errores transitorios de conectividad cuando no hay internet
  if (
    typeof navigator !== "undefined" &&
    navigator.onLine === false &&
    (combined.includes("failed to fetch") ||
      combined.includes("networkerror") ||
      combined.includes("load failed"))
  ) {
    return true;
  }

  return false;
}

export async function reportSystemErrorForPqrs(
  input: ReportSystemErrorInput,
): Promise<void> {
  if (!isEnabled || isSessionMuted) return;

  const extracted = extractRawErrorMessage(input.error);
  if (shouldIgnorePqrsSystemError(extracted.message, input.url)) {
    return;
  }

  const currentPathname =
    typeof window !== "undefined" ? window.location.pathname : "/";
  const currentSearch =
    typeof window !== "undefined" ? window.location.search : "";
  const route = input.customRoute ?? `${currentPathname}${currentSearch}`;
  const routePathname = route.split("?")[0] || "/";
  const routeSearch = route.includes("?") ? `?${route.split("?")[1]}` : "";

  const { key: moduleKey, label: moduleLabel } = inferModuleFromLocation(
    routePathname,
    routeSearch,
    `${extracted.message} ${input.url ?? ""}`,
  );

  const signature = `${input.source}::${moduleKey}::${extracted.message.slice(0, 120)}`;
  const now = Date.now();
  const prevAt = recentSignatures.get(signature);
  if (prevAt && now - prevAt < COOLDOWN_MS) {
    return;
  }
  recentSignatures.set(signature, now);

  // Limpiar firmas expiradas para evitar crecimiento del Map
  for (const [sig, ts] of recentSignatures.entries()) {
    if (now - ts > COOLDOWN_MS * 4) {
      recentSignatures.delete(sig);
    }
  }

  const translated = translateSystemErrorToSpanish(
    input.error,
    moduleLabel,
    input.httpStatus ?? extracted.status,
  );

  let screenshot = null;
  try {
    screenshot = await captureAppScreenshot({
      label: `Fallo detectado en ${moduleLabel}`,
      errorBannerText: `${translated.spanishSummary} (${extracted.message})`,
    });
  } catch {
    screenshot = null;
  }

  if (!isEnabled || isSessionMuted) return;

  const report: PendingSystemErrorReport = {
    id: crypto.randomUUID(),
    source: input.source,
    route,
    moduleKey,
    moduleLabel,
    rawMessage: extracted.message,
    spanishSummary: translated.spanishSummary,
    technicalDetails: [
      translated.technicalDetails,
      input.url ? `Endpoint: ${input.url}` : null,
      `Ruta: ${route}`,
      `Versión POS: v${pkg.version}`,
    ]
      .filter(Boolean)
      .join("\n"),
    suggestedSubject: translated.suggestedSubject,
    suggestedBody: translated.suggestedBody,
    suggestedPriority: translated.suggestedPriority,
    httpStatus: input.httpStatus ?? extracted.status,
    occurredAt: new Date().toISOString(),
    screenshot,
  };

  listeners.forEach((listener) => {
    try {
      listener(report);
    } catch (err) {
      console.error("Error entregando reporte PQRS al listener:", err);
    }
  });
}

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

/**
 * Intercepta respuestas críticas de red (5xx, RPCs y Edge Functions fallidas)
 * únicamente cuando un administrador de La 30 tiene sesión activa.
 */
export function installGlobalPqrsFetchInterceptor(): void {
  if (typeof window === "undefined" || isFetchPatched) return;
  if (typeof window.fetch !== "function") return;

  const originalFetch = window.fetch.bind(window);
  isFetchPatched = true;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = getRequestUrl(input);

    try {
      const response = await originalFetch(input, init);

      if (
        isEnabled &&
        !isSessionMuted &&
        !response.ok &&
        !shouldIgnorePqrsSystemError("", url)
      ) {
        const isCriticalEndpoint =
          url.includes("/rest/v1/rpc/") ||
          url.includes("/functions/v1/") ||
          response.status >= 500 ||
          response.status === 403;

        // Ignorar consultas auxiliares de sesión que ya manejan fallback propio
        const isAuxSessionRpc =
          url.includes("has_other_sessions") || url.includes("/auth/v1/");

        if (isCriticalEndpoint && !isAuxSessionRpc) {
          void response
            .clone()
            .text()
            .then((bodyText) => {
              const snippet = bodyText.trim().slice(0, 350);
              return reportSystemErrorForPqrs({
                error: new Error(
                  `HTTP ${response.status}: ${snippet || response.statusText || "Fallo en servidor"}`,
                ),
                source: "network_rpc",
                httpStatus: response.status,
                url,
              });
            })
            .catch(() => {
              // ignore clone errors
            });
        }
      }

      return response;
    } catch (err) {
      if (isEnabled && !isSessionMuted) {
        const isApiCall =
          url.includes("/rest/v1/") || url.includes("/functions/v1/");
        if (isApiCall && !shouldIgnorePqrsSystemError(String(err), url)) {
          void reportSystemErrorForPqrs({
            error: err,
            source: "network_rpc",
            url,
          });
        }
      }
      throw err;
    }
  };
}
