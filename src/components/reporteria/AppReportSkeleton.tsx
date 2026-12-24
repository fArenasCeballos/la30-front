import React from "react";

export const AppReportSkeleton: React.FC = () => {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Cargando reporte de la app móvil">
      {/* Banner superior */}
      <div className="rounded-3xl border border-slate-200/80 bg-white/90 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2.5">
            <div className="h-5 w-48 rounded-full bg-sky-100/80" />
            <div className="h-7 w-72 rounded-xl bg-slate-200/80" />
            <div className="h-4 w-64 rounded-lg bg-slate-100" />
          </div>
          <div className="flex items-center gap-3">
            <div className="h-10 w-32 rounded-2xl bg-slate-100" />
            <div className="h-10 w-44 rounded-2xl bg-teal-100/70" />
          </div>
        </div>
      </div>

      {/* Sub-navegación */}
      <div className="flex flex-wrap gap-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-10 w-36 rounded-2xl bg-slate-200/70" />
        ))}
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {[1, 2, 3, 4, 5, 6].map((idx) => (
          <div
            key={idx}
            className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-24 rounded bg-slate-200/80" />
              <div className="size-9 rounded-2xl bg-slate-100" />
            </div>
            <div className="mt-4 h-7 w-32 rounded-lg bg-slate-200" />
            <div className="mt-2.5 h-3 w-28 rounded bg-slate-100" />
          </div>
        ))}
      </div>

      {/* Paneles financieros y gráficos */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {[1, 2].map((panel) => (
          <div
            key={panel}
            className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="h-5 w-48 rounded-lg bg-slate-200/80" />
              <div className="h-6 w-24 rounded-full bg-sky-100/70" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[1, 2, 3, 4].map((box) => (
                <div key={box} className="h-20 rounded-2xl bg-slate-100/80" />
              ))}
            </div>
            <div className="h-28 rounded-2xl bg-slate-50" />
          </div>
        ))}
      </div>

      {/* Tabla Skeleton */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-3">
        <div className="h-5 w-52 rounded-lg bg-slate-200/80" />
        {[1, 2, 3, 4, 5].map((row) => (
          <div key={row} className="h-12 w-full rounded-2xl bg-slate-100/70" />
        ))}
      </div>
    </div>
  );
};
