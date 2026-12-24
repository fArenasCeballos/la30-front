import React, { useState } from "react";
import {
  AlertCircle,
  Banknote,
  Clock,
  CreditCard,
  Crown,
  Flame,
  Package,
  ShieldCheck,
  Store,
  Tag,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  computeFinancialShares,
  formatAppCurrency,
  formatWompiMethodLabel,
  type AppCustomerStat,
  type AppReportSubTab,
  type AppReporteriaStats,
} from "@/lib/appReportUtils";

interface AppResumenSectionProps {
  stats: AppReporteriaStats;
  onNavigateSubTab: (subTab: AppReportSubTab) => void;
  onInspectCustomer: (customer: AppCustomerStat) => void;
}

export const AppResumenSection: React.FC<AppResumenSectionProps> = ({
  stats,
  onNavigateSubTab,
  onInspectCustomer,
}) => {
  const [chartMode, setChartMode] = useState<"day" | "hour">(
    stats.sales_by_day.length > 1 ? "day" : "hour",
  );

  const { financial, summary } = stats;
  const { wompiFeeRatePct, totalAppCollected, wompiSharePct, cashSharePct } =
    computeFinancialShares(financial);

  const chartData =
    chartMode === "day"
      ? stats.sales_by_day.map((d) => ({
          label: d.date,
          Wompi: d.wompi,
          Efectivo: d.efectivo,
          Total: d.ventas,
          Pedidos: d.pedidos,
        }))
      : stats.sales_by_hour.map((h) => ({
          label: h.hora,
          Wompi: h.wompi,
          Efectivo: h.efectivo,
          Total: h.ventas,
          Pedidos: h.pedidos,
        }));

  const topProductsChart = stats.top_products.slice(0, 7).map((p) => ({
    name: p.product_name.length > 20 ? `${p.product_name.slice(0, 18)}...` : p.product_name,
    Unidades: p.units_sold,
    Ingresos: p.revenue,
  }));

  const topBuyers = stats.customers.filter((c) => c.period_orders > 0).slice(0, 5);
  const topCombos = stats.top_combos.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Financial Split Grid: Wompi vs Cash */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Card 1: Wompi Online Breakdown */}
        <section className="rounded-3xl border border-sky-200/70 bg-white p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sky-600">
                <CreditCard className="size-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  Recaudo Wompi Online & Descuentos
                </h3>
                <p className="text-xs text-slate-500">
                  {financial.wompi_orders_count} pedido
                  {financial.wompi_orders_count === 1 ? "" : "s"} aprobado
                  {financial.wompi_orders_count === 1 ? "" : "s"} · {wompiSharePct}% del volumen App
                </p>
              </div>
            </div>
            <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
              Tasa desc. {wompiFeeRatePct}%
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Bruto Pedido</p>
              <p className="mt-1 text-sm font-bold text-slate-800 tabular-nums">
                {formatAppCurrency(financial.wompi_gross_total)}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-3.5">
              <p className="text-[11px] font-medium text-amber-700">Comisión Pasarela</p>
              <p className="mt-1 text-sm font-bold text-amber-800 tabular-nums">
                -{formatAppCurrency(financial.wompi_fee_total, true)}
              </p>
            </div>
            <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-3.5">
              <p className="text-[11px] font-medium text-rose-700">IVA Wompi (19%)</p>
              <p className="mt-1 text-sm font-bold text-rose-800 tabular-nums">
                -{formatAppCurrency(financial.wompi_vat_total, true)}
              </p>
            </div>
            <div className="rounded-2xl border border-teal-200/80 bg-teal-50/70 p-3.5">
              <p className="text-[11px] font-semibold text-teal-700">Neto Real Recibido</p>
              <p className="mt-1 text-sm font-extrabold text-teal-900 tabular-nums">
                {formatAppCurrency(financial.wompi_net_total, true)}
              </p>
            </div>
          </div>

          {/* Sub-methods inside Wompi */}
          {financial.wompi_by_method.length > 0 ? (
            <div className="overflow-hidden rounded-2xl border border-slate-100">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2.5">Medio Wompi</th>
                    <th className="px-2 py-2.5 text-center">Ped.</th>
                    <th className="px-2 py-2.5 text-right">Bruto</th>
                    <th className="px-2 py-2.5 text-right">Descontado</th>
                    <th className="px-3.5 py-2.5 text-right">Neto Real</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {financial.wompi_by_method.map((m) => (
                    <tr key={m.method} className="hover:bg-sky-50/30">
                      <td className="px-3.5 py-2.5 font-semibold text-slate-800">
                        {formatWompiMethodLabel(m.method)}
                      </td>
                      <td className="px-2 py-2.5 text-center tabular-nums">{m.orders_count}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        {formatAppCurrency(m.gross_total)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-rose-600 tabular-nums">
                        -{formatAppCurrency(m.deducted_total, true)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold text-teal-700 tabular-nums">
                        {formatAppCurrency(m.net_total, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center text-xs text-slate-400">
              Sin pagos aprobados por Wompi en el rango seleccionado.
            </div>
          )}

          {/* Abandoned drafts transparency callout */}
          {summary.abandoned_wompi_count > 0 && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200/70 bg-rose-50/50 px-4 py-3 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-500" />
              <div>
                <p className="font-semibold">
                  {summary.abandoned_wompi_count} intentos Wompi abandonados / expirados (
                  {formatAppCurrency(summary.abandoned_wompi_amount)})
                </p>
                <p className="mt-0.5 text-[11px] text-rose-700/80">
                  Excluidos automáticamente de las ventas y consumos reales; disponibles en Auditoría
                  de Pedidos App si deseas revisarlos.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Card 2: Cash in Store + Cash on Delivery + POS Legacy + Coupons */}
        <section className="rounded-3xl border border-emerald-200/70 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600">
                <Banknote className="size-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  Efectivo en Tienda, Contraentrega & Conciliación
                </h3>
                <p className="text-xs text-slate-500">
                  Control de recaudo presencial, contraentrega en puerta y cobros en POS
                </p>
              </div>
            </div>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              {cashSharePct}% Efectivo App
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Efectivo en Tienda */}
            <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/40 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                  <Store className="size-4 text-emerald-600" /> Efectivo en Tienda
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  {financial.cash_store_orders_count} ped.
                </span>
              </div>
              <p className="text-lg font-extrabold text-emerald-900 tabular-nums">
                {formatAppCurrency(financial.cash_store_ordered_total)}
              </p>
              <div className="flex items-center justify-between text-[11px] text-emerald-800/80 border-t border-emerald-200/60 pt-2">
                <span>Cobrado POS: {formatAppCurrency(financial.cash_store_collected_total)}</span>
                <span>Pendiente: {formatAppCurrency(financial.cash_store_pending_total)}</span>
              </div>
            </div>

            {/* Efectivo Contraentrega (Puerta) */}
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/45 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <Truck className="size-4 text-amber-600" /> Efectivo Contraentrega (Puerta)
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                  {financial.cash_delivery_orders_count} ped.
                </span>
              </div>
              <p className="text-lg font-extrabold text-amber-950 tabular-nums">
                {formatAppCurrency(financial.cash_delivery_ordered_total)}
              </p>
              <div className="flex items-center justify-between text-[11px] text-amber-800/85 border-t border-amber-200/60 pt-2">
                <span>Cobrado: {formatAppCurrency(financial.cash_delivery_collected_total)}</span>
                <span>Pendiente: {formatAppCurrency(financial.cash_delivery_pending_total)}</span>
              </div>
            </div>
          </div>

          {/* POS Legacy / Other Reconciliation & Total Check */}
          <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <Wallet className="size-4 text-violet-500" />
                Cobrado en Caja POS / Cierre Manual App
              </span>
              <span className="font-bold text-slate-800 tabular-nums">
                {formatAppCurrency(financial.pos_legacy_total + financial.other_app_total)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Caja POS ({financial.pos_legacy_orders_count}):{" "}
                <strong className="text-slate-700">
                  {formatAppCurrency(financial.pos_legacy_total)}
                </strong>
              </span>
              <span>
                Cierre manual ({financial.other_app_orders_count}):{" "}
                <strong className="text-slate-700">
                  {formatAppCurrency(financial.other_app_total)}
                </strong>
              </span>
              <span>
                Total conciliado:{" "}
                <strong className="text-slate-800">{formatAppCurrency(totalAppCollected)}</strong>
              </span>
            </div>
            {(financial.pos_collected_cash_total > 0 ||
              financial.pos_collected_card_total > 0 ||
              financial.pos_collected_transfer_total > 0) && (
              <div className="flex flex-wrap gap-2 border-t border-slate-200/70 pt-2 text-[11px]">
                <span className="rounded-lg bg-white px-2 py-0.5 text-slate-600 border border-slate-200/70">
                  POS Efectivo: {formatAppCurrency(financial.pos_collected_cash_total)}
                </span>
                <span className="rounded-lg bg-white px-2 py-0.5 text-slate-600 border border-slate-200/70">
                  POS Tarjeta: {formatAppCurrency(financial.pos_collected_card_total)}
                </span>
                <span className="rounded-lg bg-white px-2 py-0.5 text-slate-600 border border-slate-200/70">
                  POS Transferencia: {formatAppCurrency(financial.pos_collected_transfer_total)}
                </span>
              </div>
            )}
          </div>

          {/* Coupons summary */}
          <div className="rounded-2xl border border-violet-100 bg-violet-50/40 p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-900">
                <Tag className="size-4 text-violet-600" /> Cupones Promocionales App
              </span>
              <span className="text-xs font-bold text-violet-800 tabular-nums">
                -{formatAppCurrency(summary.coupon_discount_total)} ({summary.coupon_orders_count}{" "}
                usos)
              </span>
            </div>
            {stats.coupons.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {stats.coupons.map((cp) => (
                  <div
                    key={cp.coupon_code}
                    className="rounded-xl border border-violet-200/80 bg-white px-3 py-1.5 text-[11px]"
                  >
                    <span className="font-bold text-violet-800">{cp.coupon_code}</span> ·{" "}
                    <span className="text-slate-600">{cp.uses_count}x</span> ·{" "}
                    <span className="font-semibold text-rose-600">
                      -{formatAppCurrency(cp.discount_total)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 text-[11px] text-violet-700/70">
                No se redimieron cupones en pedidos válidos dentro de este período.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Tendencia Diaria / Horaria App */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
                <TrendingUp className="size-4.5 text-sky-600" />
                Tendencia de Ventas App
              </h3>
              <p className="text-xs text-slate-500">Wompi Online vs Efectivo / Caja POS</p>
            </div>
            <div className="inline-flex rounded-2xl border border-slate-200/80 bg-slate-50 p-1 text-xs">
              <button
                type="button"
                onClick={() => setChartMode("day")}
                className={`rounded-xl px-3 py-1 font-semibold transition-all ${
                  chartMode === "day"
                    ? "bg-white text-sky-700 shadow-2xs"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Por Día
              </button>
              <button
                type="button"
                onClick={() => setChartMode("hour")}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1 font-semibold transition-all ${
                  chartMode === "hour"
                    ? "bg-white text-sky-700 shadow-2xs"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                <Clock className="size-3.5" /> Por Hora
              </button>
            </div>
          </div>

          {chartData.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="appWompiGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="appCashGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(value) => formatAppCurrency(Number(value ?? 0))}
                    contentStyle={{
                      borderRadius: "14px",
                      border: "1px solid #e2e8f0",
                      boxShadow: "0 8px 24px rgba(15, 23, 42, 0.08)",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="Wompi"
                    stroke="#0ea5e9"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#appWompiGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="Efectivo"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#appCashGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-400">
              No hay suficientes ventas App para graficar este rango.
            </div>
          )}
        </section>

        {/* Top Productos App Chart */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
                <Flame className="size-4.5 text-teal-600" />
                Productos Más Pedidos en la App
              </h3>
              <p className="text-xs text-slate-500">Unidades vendidas exclusivamente por App</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSubTab("productos")}
              className="rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100/70 transition-colors"
            >
              Ver ranking completo
            </button>
          </div>

          {topProductsChart.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topProductsChart}
                  layout="vertical"
                  margin={{ top: 4, right: 18, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={130}
                    tick={{ fontSize: 11, fill: "#334155" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value, name) =>
                      name === "Ingresos" ? formatAppCurrency(Number(value ?? 0)) : `${value} uds`
                    }
                    contentStyle={{
                      borderRadius: "14px",
                      border: "1px solid #e2e8f0",
                      boxShadow: "0 8px 24px rgba(15, 23, 42, 0.08)",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="Unidades" fill="#14b8a6" radius={[0, 8, 8, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-400">
              Aún no hay productos vendidos en pedidos App dentro del período.
            </div>
          )}
        </section>
      </div>

      {/* Preview Leaderboards: Top Consumidores + Pedidos Más Populares */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Top Consumidores del Período */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
                <Crown className="size-4.5 text-violet-600" />
                Top Consumidores del Período
              </h3>
              <p className="text-xs text-slate-500">
                Quién ha consumido o pedido más desde la App en el rango
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSubTab("clientes")}
              className="rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100/70 transition-colors"
            >
              Ver todas las cuentas ({stats.customers_summary.total_registered})
            </button>
          </div>

          {topBuyers.length > 0 ? (
            <div className="space-y-2.5">
              {topBuyers.map((buyer, idx) => (
                <button
                  key={buyer.id}
                  type="button"
                  onClick={() => onInspectCustomer(buyer)}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 px-4 py-3 text-left hover:border-violet-200 hover:bg-violet-50/40 transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex size-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                        idx === 0
                          ? "bg-amber-100 text-amber-800"
                          : idx === 1
                            ? "bg-slate-200 text-slate-700"
                            : "bg-violet-100 text-violet-700"
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-sm font-bold text-slate-800">
                        {buyer.full_name}
                        {buyer.is_verified && <ShieldCheck className="size-3.5 text-emerald-500 shrink-0" />}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {buyer.phone || buyer.email || "Sin contacto"} · {buyer.period_orders} pedido
                        {buyer.period_orders === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatAppCurrency(buyer.period_spent)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Hist: {formatAppCurrency(buyer.lifetime_spent)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center text-xs text-slate-400">
              Ningún cliente App registró pedidos válidos en este rango.
            </div>
          )}
        </section>

        {/* Pedidos / Combinaciones más vendidos en la App */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
                <Package className="size-4.5 text-amber-600" />
                Pedidos Más Vendidos en la App
              </h3>
              <p className="text-xs text-slate-500">
                Combinaciones de ítems más repetidas por clientes App
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSubTab("productos")}
              className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100/70 transition-colors"
            >
              Explorar catálogo App
            </button>
          </div>

          {topCombos.length > 0 ? (
            <div className="space-y-2.5">
              {topCombos.map((combo, idx) => (
                <div
                  key={`${combo.combo_label}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 leading-snug line-clamp-2">
                      {combo.combo_label}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Pedido {combo.times_ordered} ve{combo.times_ordered === 1 ? "z" : "ces"} ·{" "}
                      {combo.unique_customers} cliente{combo.unique_customers === 1 ? "" : "s"} ·
                      Ticket prom. {formatAppCurrency(combo.avg_order_value)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-slate-800 tabular-nums">
                      {formatAppCurrency(combo.total_revenue)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center text-xs text-slate-400">
              Sin combinaciones registradas en este período.
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
