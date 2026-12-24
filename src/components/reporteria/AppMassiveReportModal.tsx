import React from "react";
import {
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  Loader2,
  PackageCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  buildEngagingHighlights,
  type AppLoadProgress,
  type AppReporteriaStats,
} from "@/lib/appReportUtils";

interface AppMassiveReportModalProps {
  isOpen: boolean;
  progress: AppLoadProgress | null;
  stats: AppReporteriaStats | null;
  periodLabel: string;
  onViewReport: () => void;
  onClose: () => void;
}

const QUERY_STEPS = [
  { id: 0, label: "Consultando cuentas y clientes App", icon: Users },
  { id: 1, label: "Calculando Wompi neto, comisiones e IVA", icon: CreditCard },
  { id: 2, label: "Consolidando productos, combos y domicilios", icon: PackageCheck },
  { id: 3, label: "Reporte masivo listo para explorar", icon: Sparkles },
];

const EXCEL_STEPS = [
  { id: 0, label: "Cargando lotes históricos de pedidos App", icon: PackageCheck },
  { id: 1, label: "Desglosando ítems, Wompi y domiciliarios", icon: CreditCard },
  { id: 2, label: "Compilando libro Excel multi-hoja", icon: FileSpreadsheet },
  { id: 3, label: "Exportación completada", icon: CheckCircle2 },
];

const TONE_MAP = {
  sky: "border-sky-200/80 bg-sky-50/70 text-sky-900",
  teal: "border-teal-200/80 bg-teal-50/70 text-teal-900",
  violet: "border-violet-200/80 bg-violet-50/70 text-violet-900",
  amber: "border-amber-200/80 bg-amber-50/70 text-amber-900",
  rose: "border-rose-200/80 bg-rose-50/70 text-rose-900",
} as const;

export const AppMassiveReportModal: React.FC<AppMassiveReportModalProps> = ({
  isOpen,
  progress,
  stats,
  periodLabel,
  onViewReport,
  onClose,
}) => {
  if (!isOpen || !progress) return null;

  const isExcelMode = progress.mode === "excel";
  const steps = isExcelMode ? EXCEL_STEPS : QUERY_STEPS;
  const highlights = buildEngagingHighlights(stats);
  const clampedPercent = Math.max(0, Math.min(100, Math.round(progress.percent)));
  const hasError = Boolean(progress.errorMessage);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-massive-modal-title"
    >
      <div className="relative w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl">
        {/* Soft top bar */}
        <div className="bg-linear-to-r from-sky-50 via-teal-50/80 to-violet-50 px-6 py-5 border-b border-slate-200/70">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`flex size-12 shrink-0 items-center justify-center rounded-2xl border shadow-xs ${
                  hasError
                    ? "border-rose-200 bg-rose-50 text-rose-600"
                    : progress.isCompleted
                      ? "border-emerald-200 bg-emerald-50 text-emerald-600"
                      : "border-sky-200 bg-white text-sky-600"
                }`}
              >
                {hasError ? (
                  <X className="size-6" />
                ) : progress.isCompleted ? (
                  <CheckCircle2 className="size-6" />
                ) : (
                  <Loader2 className="size-6 animate-spin" />
                )}
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                  <Sparkles className="size-3" />
                  {isExcelMode ? "Exportación Masiva App Móvil" : "Generador de Reporte Masivo App"}
                </div>
                <h3
                  id="app-massive-modal-title"
                  className="mt-1 text-lg font-bold text-slate-800"
                >
                  {hasError
                    ? "Ocurrió un inconveniente al procesar"
                    : progress.isCompleted
                      ? isExcelMode
                        ? "Archivo Excel generado correctamente"
                        : "Reporte masivo listo para analizar"
                      : progress.stageLabel}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Período analizado: <span className="font-medium text-slate-700">{periodLabel}</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-400 hover:bg-white/80 hover:text-slate-600 transition-colors"
              aria-label="Cerrar ventana"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Progress Bar + Batch Counter */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-600">
              <span>{hasError ? progress.errorMessage : progress.stageDetail}</span>
              <span className="tabular-nums font-bold text-slate-800">{clampedPercent}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ease-out ${
                  hasError
                    ? "bg-rose-400"
                    : progress.isCompleted
                      ? "bg-linear-to-r from-teal-400 to-emerald-500"
                      : "bg-linear-to-r from-sky-400 via-teal-400 to-violet-400"
                }`}
                style={{ width: `${clampedPercent}%` }}
              />
            </div>
            {typeof progress.loadedOrders === "number" &&
              typeof progress.totalOrders === "number" &&
              progress.totalOrders > 0 && (
                <p className="text-[11px] text-slate-500 text-right tabular-nums">
                  Procesando lote: {progress.loadedOrders.toLocaleString("es-CO")} de{" "}
                  {progress.totalOrders.toLocaleString("es-CO")} pedidos App
                </p>
              )}
          </div>

          {/* Live Steps Pipeline */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {steps.map((step) => {
              const Icon = step.icon;
              const isDone =
                progress.isCompleted || (!hasError && progress.stageIndex > step.id);
              const isCurrent = !progress.isCompleted && !hasError && progress.stageIndex === step.id;

              return (
                <div
                  key={step.id}
                  className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition-all ${
                    isCurrent
                      ? "border-sky-200 bg-sky-50/70 text-sky-900 shadow-2xs"
                      : isDone
                        ? "border-emerald-200/80 bg-emerald-50/50 text-emerald-800"
                        : "border-slate-100 bg-slate-50/60 text-slate-400"
                  }`}
                >
                  <div className="shrink-0">
                    {isDone ? (
                      <CheckCircle2 className="size-4.5 text-emerald-600" />
                    ) : isCurrent ? (
                      <Loader2 className="size-4.5 animate-spin text-sky-600" />
                    ) : (
                      <Icon className="size-4.5 opacity-60" />
                    )}
                  </div>
                  <span className="text-xs font-medium leading-tight">{step.label}</span>
                </div>
              );
            })}
          </div>

          {/* Real-Time Engaging Highlights while/after loading */}
          {highlights.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Hallazgos detectados en tiempo real
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {highlights.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-2xl border px-3.5 py-2.5 transition-all ${TONE_MAP[item.tone]}`}
                  >
                    <p className="text-[11px] font-medium opacity-75">{item.title}</p>
                    <p className="mt-0.5 truncate text-sm font-bold">{item.value}</p>
                    <p className="mt-0.5 truncate text-[11px] opacity-80">{item.subtitle}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            {!progress.isCompleted && !hasError && (
              <span className="mr-auto text-xs text-slate-400">
                Consultando índices optimizados en servidor...
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
            >
              {progress.isCompleted || hasError ? "Cerrar" : "Seguir en segundo plano"}
            </button>
            {progress.isCompleted && !hasError && (
              <button
                type="button"
                onClick={onViewReport}
                className="inline-flex items-center gap-2 rounded-2xl bg-linear-to-r from-sky-600 to-teal-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:from-sky-500 hover:to-teal-500 transition-all"
              >
                <Sparkles className="size-4" />
                Ver Reporte
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
