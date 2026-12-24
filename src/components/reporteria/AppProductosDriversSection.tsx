import React from "react";
import { Award, Bike, Eye, Flame, Package, Phone, ShieldAlert, Truck } from "lucide-react";
import {
  formatAppCurrency,
  type AppDriverStat,
  type AppTopComboStat,
  type AppTopProductStat,
} from "@/lib/appReportUtils";

interface AppProductosSectionProps {
  topProducts: AppTopProductStat[];
  topCombos: AppTopComboStat[];
  totalItemsSold: number;
}

export const AppProductosSection: React.FC<AppProductosSectionProps> = ({
  topProducts,
  topCombos,
  totalItemsSold,
}) => {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Top Individual Products */}
      <section className="lg:col-span-7 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
              <Flame className="size-5 text-teal-600" />
              Productos Más Vendidos desde la App
            </h3>
            <p className="text-xs text-slate-500">
              Top 30 exclusivo de la App · {totalItemsSold} unidades vendidas en total
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-3 py-3">Producto / Categoría</th>
                <th className="px-3 py-3 text-center">Unidades</th>
                <th className="px-3 py-3 text-center">Pedidos</th>
                <th className="px-3 py-3 text-center">Clientes</th>
                <th className="px-4 py-3 text-right">Ingresos App</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {topProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    No hay productos vendidos desde la App en este rango.
                  </td>
                </tr>
              ) : (
                topProducts.map((p, idx) => {
                  const sharePct =
                    totalItemsSold > 0 ? Math.round((p.units_sold / totalItemsSold) * 100) : 0;
                  return (
                    <tr key={`${p.product_id ?? p.product_name}-${idx}`} className="hover:bg-teal-50/30">
                      <td className="px-4 py-3 font-bold text-slate-400">#{idx + 1}</td>
                      <td className="px-3 py-3">
                        <p className="font-bold text-slate-800">{p.product_name}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            {p.category_name}
                          </span>
                          <span className="text-[10px] text-teal-700 font-semibold">
                            {sharePct}% de uds.
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center font-extrabold text-teal-800 tabular-nums">
                        {p.units_sold}
                      </td>
                      <td className="px-3 py-3 text-center text-slate-600 tabular-nums">
                        {p.orders_count}
                      </td>
                      <td className="px-3 py-3 text-center text-slate-600 tabular-nums">
                        {p.unique_customers}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">
                        {formatAppCurrency(p.revenue)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Top Combos / Repeated Orders */}
      <section className="lg:col-span-5 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
            <Award className="size-5 text-amber-500" />
            Pedidos / Combinaciones Más Vendidas
          </h3>
          <p className="text-xs text-slate-500">
            Qué conjuntos completos de productos piden más desde la App
          </p>
        </div>

        {topCombos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-10 text-center">
            <Package className="mx-auto size-8 text-slate-300" />
            <p className="mt-2 text-xs text-slate-400">
              Sin pedidos disponibles para analizar combinaciones.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {topCombos.map((combo, idx) => (
              <div
                key={`${combo.combo_label}-${idx}`}
                className="rounded-2xl border border-slate-200/70 bg-slate-50/50 p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    Top #{idx + 1} · {combo.times_ordered}x pedido
                  </span>
                  <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                    {formatAppCurrency(combo.total_revenue)}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-800 leading-relaxed">
                  {combo.combo_label}
                </p>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{combo.unique_customers} cliente(s) distintos</span>
                  <span>Prom: {formatAppCurrency(combo.avg_order_value)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

interface AppDriversSectionProps {
  drivers: AppDriverStat[];
  onFilterByDriver: (driverId: string) => void;
}

export const AppDriversSection: React.FC<AppDriversSectionProps> = ({
  drivers,
  onFilterByDriver,
}) => {
  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
              <Bike className="size-5 text-sky-600" />
              Domiciliarios que Han Atendido Pedidos de la App
            </h3>
            <p className="text-xs text-slate-500">
              Control de entregas, fletes, pedidos pagados online vs efectivo contraentrega por
              repartidor
            </p>
          </div>
          <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
            {drivers.length} domiciliario{drivers.length === 1 ? "" : "s"} activos en App
          </span>
        </div>

        {drivers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-12 text-center">
            <ShieldAlert className="mx-auto size-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-600">
              Sin domiciliarios asignados a pedidos App en este rango
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Cuando se despachen domicilios App asignados a un repartidor aparecerán aquí.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {drivers.map((driver) => (
              <div
                key={driver.driver_id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-slate-50/40 p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex size-11 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sky-700">
                      <Truck className="size-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-800">{driver.driver_name}</h4>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        {driver.motorcycle_plate && (
                          <span className="rounded-md bg-white px-2 py-0.5 font-semibold text-slate-700 border border-slate-200">
                            Placa: {driver.motorcycle_plate}
                          </span>
                        )}
                        {driver.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="size-3" /> {driver.phone}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                    {driver.orders_count} ped.
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border border-slate-200/70 bg-white p-3">
                    <p className="text-[11px] text-slate-500">Entregados / En Ruta</p>
                    <p className="mt-0.5 font-bold text-slate-800">
                      {driver.delivered_count} ent. / {driver.in_route_count} ruta
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/70 bg-white p-3">
                    <p className="text-[11px] text-slate-500">Fletes Domicilio</p>
                    <p className="mt-0.5 font-bold text-emerald-700 tabular-nums">
                      {formatAppCurrency(driver.delivery_fees_total)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/70 bg-white p-3">
                    <p className="text-[11px] text-slate-500">Ventas Atendidas</p>
                    <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                      {formatAppCurrency(driver.total_sales)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-200/70 bg-amber-50/50 p-3">
                    <p className="text-[11px] text-amber-800">Contraentrega Puerta</p>
                    <p className="mt-0.5 font-bold text-amber-950 tabular-nums">
                      {formatAppCurrency(driver.cash_delivery_total)} ({driver.cash_delivery_orders_count})
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onFilterByDriver(driver.driver_id)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-50 transition-colors"
                >
                  <Eye className="size-3.5" /> Ver pedidos atendidos en App
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
