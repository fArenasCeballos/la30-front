import React, { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CreditCard,
  Filter,
  Loader2,
  MapPin,
  Package,
  Receipt,
  Search,
  Truck,
  User,
  X,
} from "lucide-react";
import { fetchAppOrdersDetailPage } from "@/lib/appReportService";
import {
  formatAppCurrency,
  formatOrderStatusInfo,
  formatPaymentChannelInfo,
  formatWompiMethodLabel,
  type AppDriverStat,
  type AppOrderDetail,
} from "@/lib/appReportUtils";

interface AppPedidosDetailSectionProps {
  startIso: string;
  endIso: string;
  storeId: string | null;
  companyId: string | null;
  drivers: AppDriverStat[];
  selectedDriverId: string | null;
  onClearDriverFilter: () => void;
}

const ORDERS_PER_PAGE = 50;

export const AppPedidosDetailSection: React.FC<AppPedidosDetailSectionProps> = ({
  startIso,
  endIso,
  storeId,
  companyId,
  drivers,
  selectedDriverId,
  onClearDriverFilter,
}) => {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [channel, setChannel] = useState<"all" | "delivery" | "pickup">("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [includeAbandoned, setIncludeAbandoned] = useState(false);
  const [page, setPage] = useState(0);

  const [orders, setOrders] = useState<AppOrderDetail[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(0);
  }, [startIso, endIso, storeId, companyId, selectedDriverId, channel, paymentFilter, statusFilter, includeAbandoned]);

  useEffect(() => {
    let active = true;
    const loadPage = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAppOrdersDetailPage({
          startIso,
          endIso,
          storeId,
          companyId,
          driverId: selectedDriverId,
          channel,
          paymentFilter,
          statusFilter,
          search: debouncedSearch,
          includeAbandoned,
          limit: ORDERS_PER_PAGE,
          offset: page * ORDERS_PER_PAGE,
        });
        if (!active) return;
        setOrders(res.orders);
        setTotalCount(res.total_count);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : "Error cargando pedidos de la App");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadPage();
    return () => {
      active = false;
    };
  }, [
    startIso,
    endIso,
    storeId,
    companyId,
    selectedDriverId,
    channel,
    paymentFilter,
    statusFilter,
    debouncedSearch,
    includeAbandoned,
    page,
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / ORDERS_PER_PAGE));
  const activeDriver = selectedDriverId
    ? drivers.find((d) => d.driver_id === selectedDriverId) ?? null
    : null;

  const toggleExpand = (orderId: string) => {
    setExpandedOrderIds((prev) => ({ ...prev, [orderId]: !prev[orderId] }));
  };

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
            <Receipt className="size-5 text-sky-600" />
            Detalle Completo de Pedidos App & Productos
          </h3>
          <p className="text-xs text-slate-500">
            {totalCount.toLocaleString("es-CO")} pedido{totalCount === 1 ? "" : "s"} encontrados ·
            Haz clic en cada pedido para ver sus productos, domiciliario y desglose Wompi
          </p>
        </div>

        {activeDriver && (
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
            <Truck className="size-3.5" />
            Domiciliario: {activeDriver.driver_name}
            <button
              type="button"
              onClick={onClearDriverFilter}
              className="rounded-full p-0.5 hover:bg-sky-100"
              aria-label="Quitar filtro de domiciliario"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 md:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar ticket, localizador, cliente, teléfono o cupón..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-300 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="size-3.5 text-slate-400 shrink-0" />
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value as "all" | "delivery" | "pickup")}
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-sky-300 focus:outline-none"
          >
            <option value="all">Modalidad: Todas</option>
            <option value="delivery">Solo Domicilio</option>
            <option value="pickup">Solo Recoger en Tienda</option>
          </select>
        </div>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-sky-300 focus:outline-none"
        >
          <option value="all">Medio de Pago: Todos</option>
          <option value="wompi">Wompi Online</option>
          <option value="efectivo_tienda">Efectivo en Tienda</option>
          <option value="efectivo_contraentrega">Efectivo Contraentrega</option>
          <option value="pos_legacy">Cobrado en Caja POS</option>
          <option value="otro_app">Cierre Manual App</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-sky-300 focus:outline-none"
        >
          <option value="all">Estado: Todos</option>
          <option value="entregado">Entregado</option>
          <option value="pendiente">Pendiente</option>
          <option value="confirmado">Confirmado</option>
          <option value="en_preparacion">En Preparación</option>
          <option value="listo">Listo / En Ruta</option>
          <option value="cancelado">Cancelado</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={includeAbandoned}
            onChange={(e) => setIncludeAbandoned(e.target.checked)}
            className="size-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
          />
          Incluir intentos Wompi abandonados / borradores cancelados
        </label>
        <span className="text-[11px] text-slate-400">
          Mostrando página {page + 1} de {totalPages}
        </span>
      </div>

      {/* Results List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-14 text-slate-500 gap-2">
          <Loader2 className="size-6 animate-spin text-sky-500" />
          <p className="text-xs font-medium">Cargando pedidos de la App...</p>
        </div>
      ) : errorMsg ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          {errorMsg}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-12 text-center">
          <Package className="mx-auto size-8 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-600">
            No hay pedidos App que coincidan con estos filtros
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const expanded = Boolean(expandedOrderIds[order.id]);
            const statusInfo = formatOrderStatusInfo(order.status);
            const payInfo = formatPaymentChannelInfo(order.effective_payment_channel);
            const itemsCount = order.items.reduce((acc, item) => acc + item.quantity, 0);

            return (
              <div
                key={order.id}
                className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition-all hover:border-sky-200"
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(order.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-50/60"
                >
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800">
                      #{order.ticket_number ?? "S/T"}
                    </span>
                    {order.locator && (
                      <span className="rounded-xl bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 border border-sky-100">
                        Loc {order.locator}
                      </span>
                    )}
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusInfo.badgeClass}`}
                    >
                      {statusInfo.label}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${payInfo.badgeClass}`}
                    >
                      {payInfo.shortLabel}
                      {order.effective_payment_channel === "wompi"
                        ? ` · ${formatWompiMethodLabel(order.wompi_method)}`
                        : ""}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-800">
                        {order.customer_name}
                        {order.driver_name ? (
                          <span className="ml-2 font-medium text-slate-500">
                            · Repartidor: {order.driver_name}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {new Date(order.created_at).toLocaleString("es-CO", {
                          timeZone: "America/Bogota",
                        })}{" "}
                        · {order.store_name || "Sede"} · {itemsCount} prod.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 ml-auto">
                    <div className="text-right">
                      <p className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {formatAppCurrency(order.total)}
                      </p>
                      {order.effective_payment_channel === "wompi" && order.wompi_deducted > 0 && (
                        <p className="text-[11px] font-semibold text-teal-700 tabular-nums">
                          Neto Wompi: {formatAppCurrency(order.wompi_net, true)}
                        </p>
                      )}
                    </div>
                    {expanded ? (
                      <ChevronUp className="size-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="size-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="border-t border-slate-100 bg-slate-50/50 p-4 space-y-4">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                      {/* Customer & Delivery */}
                      <div className="rounded-2xl border border-slate-200/70 bg-white p-3.5 space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          <User className="size-3.5" /> Cliente & Entrega
                        </p>
                        <p className="font-bold text-slate-800">{order.customer_name}</p>
                        {order.customer_phone && (
                          <p className="text-slate-600">Tel: {order.customer_phone}</p>
                        )}
                        {order.customer_email && (
                          <p className="text-slate-500 break-all">{order.customer_email}</p>
                        )}
                        <p className="flex items-start gap-1 text-slate-600 pt-1">
                          <MapPin className="size-3.5 mt-0.5 text-slate-400 shrink-0" />
                          <span>
                            {order.is_delivery
                              ? order.delivery_address || "Domicilio"
                              : `Recoger en sede (${order.store_name || "LA30"})`}
                            {order.delivery_zone_name ? ` · Zona: ${order.delivery_zone_name}` : ""}
                          </span>
                        </p>
                      </div>

                      {/* Driver */}
                      <div className="rounded-2xl border border-slate-200/70 bg-white p-3.5 space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          <Truck className="size-3.5" /> Domiciliario & Logística
                        </p>
                        {order.is_delivery ? (
                          <>
                            <p className="font-bold text-slate-800">
                              {order.driver_name || "Sin domiciliario asignado"}
                            </p>
                            {order.driver_plate && (
                              <p className="text-slate-600">Placa moto: {order.driver_plate}</p>
                            )}
                            {order.driver_phone && (
                              <p className="text-slate-500">Cel: {order.driver_phone}</p>
                            )}
                            <p className="text-slate-600 pt-1">
                              Costo envío: <strong>{formatAppCurrency(order.delivery_fee)}</strong>
                            </p>
                          </>
                        ) : (
                          <p className="text-slate-500">
                            Pedido para recoger en mostrador (no requiere domiciliario).
                          </p>
                        )}
                      </div>

                      {/* Financial / Wompi / POS */}
                      <div className="rounded-2xl border border-slate-200/70 bg-white p-3.5 space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          <CreditCard className="size-3.5" /> Conciliación Financiera
                        </p>
                        {order.effective_payment_channel === "wompi" ? (
                          <>
                            <p className="text-slate-700">
                              Bruto Wompi:{" "}
                              <strong>{formatAppCurrency(order.wompi_gross)}</strong>
                            </p>
                            <p className="text-amber-700">
                              Comisión: -{formatAppCurrency(order.wompi_fee, true)} · IVA: -
                              {formatAppCurrency(order.wompi_vat, true)}
                            </p>
                            <p className="font-bold text-teal-700">
                              Neto Real Recibido: {formatAppCurrency(order.wompi_net, true)}
                            </p>
                            {order.wompi_reference && (
                              <p className="text-[11px] text-slate-400 break-all">
                                Ref: {order.wompi_reference}
                              </p>
                            )}
                          </>
                        ) : (
                          <>
                            <p className="text-slate-700">
                              Canal: <strong>{payInfo.label}</strong>
                            </p>
                            <p className="text-emerald-700">
                              Cobrado POS: <strong>{formatAppCurrency(order.pos_paid_total)}</strong>
                            </p>
                            {order.coupon_code && (
                              <p className="text-violet-700">
                                Cupón {order.coupon_code}: -{formatAppCurrency(order.coupon_discount)}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Items inside order */}
                    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500">
                          <tr>
                            <th className="px-3.5 py-2">Producto</th>
                            <th className="px-3 py-2">Categoría</th>
                            <th className="px-3 py-2 text-center">Cant.</th>
                            <th className="px-3 py-2 text-right">Precio Unit.</th>
                            <th className="px-3.5 py-2 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {order.items.map((item) => (
                            <tr key={item.id}>
                              <td className="px-3.5 py-2">
                                <p className="font-semibold text-slate-800">{item.product_name}</p>
                                {item.notes && (
                                  <p className="text-[11px] text-amber-700">Notas: {item.notes}</p>
                                )}
                              </td>
                              <td className="px-3 py-2 text-slate-500">{item.category_name}</td>
                              <td className="px-3 py-2 text-center font-bold text-slate-700">
                                {item.quantity}
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600 tabular-nums">
                                {formatAppCurrency(item.unit_price)}
                              </td>
                              <td className="px-3.5 py-2 text-right font-bold text-slate-900 tabular-nums">
                                {formatAppCurrency(item.subtotal)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {order.notes && (
                      <p className="rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2 text-xs text-amber-900">
                        <strong>Nota general del pedido:</strong> {order.notes}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Server-side Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
          <span>
            Página {page + 1} de {totalPages} ({totalCount.toLocaleString("es-CO")} pedidos)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronLeft className="size-4" /> Anterior
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:opacity-40 hover:bg-slate-50"
            >
              Siguiente <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
