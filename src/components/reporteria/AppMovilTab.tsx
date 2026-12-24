import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Banknote,
  Bike,
  CreditCard,
  Download,
  FileSpreadsheet,
  Flame,
  LayoutDashboard,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  fetchAllAppOrdersBatched,
  fetchAppOrdersDetailPage,
  fetchAppReporteriaStats,
} from "@/lib/appReportService";
import { exportAppReportToExcel } from "@/lib/appReportExcel";
import {
  formatAppCurrency,
  isMassiveDateRange,
  type AppCustomerStat,
  type AppLoadProgress,
  type AppReportSubTab,
  type AppReporteriaStats,
} from "@/lib/appReportUtils";
import { AppClientesSection } from "./AppClientesSection";
import { AppCustomerDetailModal } from "./AppCustomerDetailModal";
import { AppMassiveReportModal } from "./AppMassiveReportModal";
import { AppPedidosDetailSection } from "./AppPedidosDetailSection";
import { AppDriversSection, AppProductosSection } from "./AppProductosDriversSection";
import { AppReportSkeleton } from "./AppReportSkeleton";
import { AppResumenSection } from "./AppResumenSection";

interface AppMovilTabProps {
  startIso: string;
  endIso: string;
  storeId: string | null;
  companyId: string | null;
  storeName: string;
  periodLabel: string;
  exportRequestKey: number;
}

export const AppMovilTab: React.FC<AppMovilTabProps> = ({
  startIso,
  endIso,
  storeId,
  companyId,
  storeName,
  periodLabel,
  exportRequestKey,
}) => {
  const [subTab, setSubTab] = useState<AppReportSubTab>("resumen");
  const [stats, setStats] = useState<AppReporteriaStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedCustomer, setSelectedCustomer] = useState<AppCustomerStat | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [loadProgress, setLoadProgress] = useState<AppLoadProgress | null>(null);

  const requestSeqRef = useRef<number>(0);
  const handledExportKeyRef = useRef<number>(exportRequestKey);

  const loadAppReportData = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    const isMassive = isMassiveDateRange(startIso, endIso);

    setLoading(true);
    setErrorMsg(null);

    if (isMassive) {
      setModalOpen(true);
      setLoadProgress({
        mode: "query",
        stageIndex: 0,
        stageLabel: "Explorando cuentas registradas y actividad App",
        stageDetail: "Consultando perfiles, clientes frecuentes y métricas base...",
        percent: 18,
        isCompleted: false,
      });
    }

    try {
      const nextStats = await fetchAppReporteriaStats({
        startIso,
        endIso,
        storeId,
        companyId,
      });

      if (requestSeqRef.current !== reqId) return;
      setStats(nextStats);

      if (isMassive) {
        setLoadProgress({
          mode: "query",
          stageIndex: 1,
          stageLabel: "Analizando Wompi bruto, comisiones, IVA y efectivos",
          stageDetail: `Calculados ${nextStats.summary.total_orders_valid} pedidos válidos y ${nextStats.customers_summary.total_registered} cuentas...`,
          percent: 56,
          loadedOrders: nextStats.summary.total_orders_valid,
          totalOrders: nextStats.summary.total_orders_valid,
          isCompleted: false,
        });

        // Pre-warm first page of detail orders cleanly so switching to Detalle de Pedidos is instant
        await fetchAppOrdersDetailPage({
          startIso,
          endIso,
          storeId,
          companyId,
          limit: 50,
          offset: 0,
        });

        if (requestSeqRef.current !== reqId) return;

        setLoadProgress({
          mode: "query",
          stageIndex: 3,
          stageLabel: "Reporte masivo App listo",
          stageDetail: `Procesados ${nextStats.summary.total_orders_valid.toLocaleString("es-CO")} pedidos y ${nextStats.summary.items_sold.toLocaleString("es-CO")} productos.`,
          percent: 100,
          loadedOrders: nextStats.summary.total_orders_valid,
          totalOrders: nextStats.summary.total_orders_valid,
          isCompleted: true,
        });
      }
    } catch (err) {
      if (requestSeqRef.current !== reqId) return;
      const msg = err instanceof Error ? err.message : "No se pudo cargar el reporte App Móvil";
      setErrorMsg(msg);
      if (isMassive) {
        setLoadProgress({
          mode: "query",
          stageIndex: 0,
          stageLabel: "Error generando reporte masivo",
          stageDetail: msg,
          percent: 100,
          isCompleted: true,
          errorMessage: msg,
        });
      }
    } finally {
      if (requestSeqRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [startIso, endIso, storeId, companyId]);

  useEffect(() => {
    void loadAppReportData();
  }, [loadAppReportData]);

  const handleFullExcelExport = useCallback(async () => {
    let activeStats = stats;
    setModalOpen(true);
    setLoadProgress({
      mode: "excel",
      stageIndex: 0,
      stageLabel: "Preparando exportación completa de la App Móvil",
      stageDetail: "Verificando agregaciones y listado de cuentas...",
      percent: 10,
      isCompleted: false,
    });

    try {
      if (!activeStats) {
        activeStats = await fetchAppReporteriaStats({
          startIso,
          endIso,
          storeId,
          companyId,
        });
        setStats(activeStats);
      }

      const allOrders = await fetchAllAppOrdersBatched(
        {
          startIso,
          endIso,
          storeId,
          companyId,
          includeAbandoned: true,
        },
        (loaded, total) => {
          const batchRatio = total > 0 ? loaded / total : 1;
          setLoadProgress({
            mode: "excel",
            stageIndex: batchRatio >= 1 ? 1 : 0,
            stageLabel: "Descargando lotes de pedidos, ítems y domiciliarios",
            stageDetail: `Obtenidos ${loaded.toLocaleString("es-CO")} de ${total.toLocaleString("es-CO")} pedidos App...`,
            percent: Math.round(15 + batchRatio * 45),
            loadedOrders: loaded,
            totalOrders: total,
            isCompleted: false,
          });
        },
      );

      const fileName = await exportAppReportToExcel({
        stats: activeStats,
        orders: allOrders,
        periodLabel,
        storeName,
        onStageChange: (stageLabel, percent) => {
          setLoadProgress({
            mode: "excel",
            stageIndex: percent >= 99 ? 3 : percent >= 65 ? 2 : 1,
            stageLabel: "Compilando libro Excel profesional",
            stageDetail: stageLabel,
            percent,
            loadedOrders: allOrders.length,
            totalOrders: allOrders.length,
            isCompleted: false,
          });
        },
      });

      setLoadProgress({
        mode: "excel",
        stageIndex: 3,
        stageLabel: "Excel App Móvil descargado",
        stageDetail: `Archivo listo: ${fileName}`,
        percent: 100,
        loadedOrders: allOrders.length,
        totalOrders: allOrders.length,
        isCompleted: true,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error exportando Excel de la App Móvil";
      setLoadProgress({
        mode: "excel",
        stageIndex: 0,
        stageLabel: "Error al exportar reporte App",
        stageDetail: msg,
        percent: 100,
        isCompleted: true,
        errorMessage: msg,
      });
    }
  }, [stats, startIso, endIso, storeId, companyId, periodLabel, storeName]);

  useEffect(() => {
    if (exportRequestKey > handledExportKeyRef.current) {
      handledExportKeyRef.current = exportRequestKey;
      void handleFullExcelExport();
    }
  }, [exportRequestKey, handleFullExcelExport]);

  const handleFilterByDriver = (driverId: string) => {
    setSelectedDriverId(driverId);
    setSubTab("pedidos");
  };

  if (loading && !stats) {
    return (
      <>
        <AppReportSkeleton />
        <AppMassiveReportModal
          isOpen={modalOpen}
          progress={loadProgress}
          stats={stats}
          periodLabel={periodLabel}
          onViewReport={() => setModalOpen(false)}
          onClose={() => setModalOpen(false)}
        />
      </>
    );
  }

  const validOrdersTotal = stats
    ? Math.max(0, stats.summary.total_orders_valid - stats.summary.cancelled_orders)
    : 0;
  const cashCombinedTotal = stats
    ? stats.financial.cash_store_ordered_total + stats.financial.cash_delivery_ordered_total
    : 0;
  const cashCombinedCount = stats
    ? stats.financial.cash_store_orders_count + stats.financial.cash_delivery_orders_count
    : 0;

  return (
    <div className="space-y-6 pb-8">
      {/* Calm Branded Header Banner */}
      <div className="rounded-3xl border border-sky-200/70 bg-linear-to-r from-sky-50/80 via-white to-teal-50/70 p-5 shadow-xs">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-sky-700 shadow-2xs">
              <Smartphone className="size-3.5" /> Exclusivo la30-app · Solo lectura
            </div>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight text-slate-800">
              Inteligencia & Reportería de la App Móvil
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Sede: <strong className="text-slate-700">{storeName}</strong> · Rango:{" "}
              <strong className="text-slate-700">{periodLabel}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {loadProgress && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-violet-200 bg-violet-50/80 px-3.5 py-2.5 text-xs font-semibold text-violet-700 hover:bg-violet-100/80 transition-colors"
              >
                <Sparkles className="size-4" /> Ver progreso / hallazgos
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadAppReportData()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`size-4 ${loading ? "animate-spin text-sky-600" : ""}`} />
              Actualizar
            </button>
            <button
              type="button"
              onClick={() => void handleFullExcelExport()}
              className="inline-flex items-center gap-2 rounded-2xl bg-linear-to-r from-teal-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:from-teal-500 hover:to-sky-500 transition-all"
            >
              <FileSpreadsheet className="size-4" />
              <Download className="size-3.5" />
              Exportar Excel Completo
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Sub-Navigation Pills */}
      {stats && (
        <>
          <div className="flex flex-wrap gap-2">
            {(
              [
                {
                  id: "resumen",
                  label: "Resumen & Finanzas",
                  icon: LayoutDashboard,
                  badge: null,
                },
                {
                  id: "clientes",
                  label: "Clientes & Consumo",
                  icon: Users,
                  badge: stats.customers_summary.total_registered,
                },
                {
                  id: "productos",
                  label: "Productos & Pedidos Top",
                  icon: Flame,
                  badge: stats.top_products.length,
                },
                {
                  id: "domiciliarios",
                  label: "Domiciliarios App",
                  icon: Bike,
                  badge: stats.drivers.length,
                },
                {
                  id: "pedidos",
                  label: "Detalle de Pedidos App",
                  icon: ShoppingBag,
                  badge: validOrdersTotal,
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold transition-all ${
                    active
                      ? "border-sky-300 bg-sky-50 text-sky-900 shadow-xs"
                      : "border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Icon className={`size-4 ${active ? "text-sky-600" : "text-slate-400"}`} />
                  <span>{item.label}</span>
                  {item.badge !== null && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        active ? "bg-sky-200/70 text-sky-900" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 6 Soft Executive KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div className="rounded-3xl border border-teal-200/70 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-500">Ventas App Válidas</p>
                <div className="flex size-9 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
                  <TrendingUp className="size-4.5" />
                </div>
              </div>
              <p className="mt-3 text-xl font-extrabold text-slate-900 tabular-nums">
                {formatAppCurrency(stats.summary.valid_sales_total)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Entregadas: {formatAppCurrency(stats.summary.total_revenue)}
              </p>
            </div>

            <div className="rounded-3xl border border-sky-200/70 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-500">Pedidos App</p>
                <div className="flex size-9 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
                  <ShoppingBag className="size-4.5" />
                </div>
              </div>
              <p className="mt-3 text-xl font-extrabold text-slate-900 tabular-nums">
                {validOrdersTotal}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {stats.summary.delivery_orders_count} dom · {stats.summary.pickup_orders_count} rec.
              </p>
            </div>

            <div className="rounded-3xl border border-violet-200/70 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-500">Ticket Promedio</p>
                <div className="flex size-9 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
                  <Sparkles className="size-4.5" />
                </div>
              </div>
              <p className="mt-3 text-xl font-extrabold text-slate-900 tabular-nums">
                {formatAppCurrency(stats.summary.avg_ticket)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {stats.summary.items_sold} ítems vendidos
              </p>
            </div>

            <div className="rounded-3xl border border-indigo-200/70 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-500">Cuentas App</p>
                <div className="flex size-9 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <Users className="size-4.5" />
                </div>
              </div>
              <p className="mt-3 text-xl font-extrabold text-slate-900 tabular-nums">
                {stats.customers_summary.total_registered}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {stats.customers_summary.new_in_period} nuevas ·{" "}
                {stats.customers_summary.active_buyers_in_period} activas
              </p>
            </div>

            <div className="rounded-3xl border border-sky-200/70 bg-sky-50/35 p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-sky-800">Wompi Neto Real</p>
                <div className="flex size-9 items-center justify-center rounded-2xl bg-white text-sky-600 border border-sky-100">
                  <CreditCard className="size-4.5" />
                </div>
              </div>
              <p className="mt-3 text-xl font-extrabold text-sky-950 tabular-nums">
                {formatAppCurrency(stats.financial.wompi_net_total, true)}
              </p>
              <p className="mt-1 text-[11px] text-rose-700 font-medium">
                Desc: -{formatAppCurrency(stats.financial.wompi_deducted_total, true)}
              </p>
            </div>

            <div className="rounded-3xl border border-emerald-200/70 bg-emerald-50/35 p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-emerald-800">Efectivo Tienda/Puerta</p>
                <div className="flex size-9 items-center justify-center rounded-2xl bg-white text-emerald-600 border border-emerald-100">
                  <Banknote className="size-4.5" />
                </div>
              </div>
              <p className="mt-3 text-xl font-extrabold text-emerald-950 tabular-nums">
                {formatAppCurrency(cashCombinedTotal)}
              </p>
              <p className="mt-1 text-[11px] text-emerald-800/80">
                {cashCombinedCount} pedido{cashCombinedCount === 1 ? "" : "s"} en efectivo
              </p>
            </div>
          </div>

          {/* Sub-tab Body */}
          {loading ? (
            <AppReportSkeleton />
          ) : (
            <>
              {subTab === "resumen" && (
                <AppResumenSection
                  stats={stats}
                  onNavigateSubTab={setSubTab}
                  onInspectCustomer={setSelectedCustomer}
                />
              )}

              {subTab === "clientes" && (
                <AppClientesSection
                  customers={stats.customers}
                  summary={stats.customers_summary}
                  startIso={startIso}
                  endIso={endIso}
                  onInspectCustomer={setSelectedCustomer}
                />
              )}

              {subTab === "productos" && (
                <AppProductosSection
                  topProducts={stats.top_products}
                  topCombos={stats.top_combos}
                  totalItemsSold={stats.summary.items_sold}
                />
              )}

              {subTab === "domiciliarios" && (
                <AppDriversSection
                  drivers={stats.drivers}
                  onFilterByDriver={handleFilterByDriver}
                />
              )}

              {subTab === "pedidos" && (
                <AppPedidosDetailSection
                  startIso={startIso}
                  endIso={endIso}
                  storeId={storeId}
                  companyId={companyId}
                  drivers={stats.drivers}
                  selectedDriverId={selectedDriverId}
                  onClearDriverFilter={() => setSelectedDriverId(null)}
                />
              )}
            </>
          )}
        </>
      )}

      {/* Modals */}
      <AppMassiveReportModal
        isOpen={modalOpen}
        progress={loadProgress}
        stats={stats}
        periodLabel={periodLabel}
        onViewReport={() => setModalOpen(false)}
        onClose={() => setModalOpen(false)}
      />

      <AppCustomerDetailModal
        customer={selectedCustomer}
        startIso={startIso}
        endIso={endIso}
        storeId={storeId}
        companyId={companyId}
        onClose={() => setSelectedCustomer(null)}
      />
    </div>
  );
};
