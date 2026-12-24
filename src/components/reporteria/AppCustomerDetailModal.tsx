import React, { useEffect, useState } from "react";
import {
  BadgeCheck,
  Calendar,
  CreditCard,
  Loader2,
  Mail,
  MapPin,
  Package,
  Phone,
  Receipt,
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
  type AppCustomerStat,
  type AppOrderDetail,
} from "@/lib/appReportUtils";

interface AppCustomerDetailModalProps {
  customer: AppCustomerStat | null;
  startIso: string;
  endIso: string;
  storeId: string | null;
  companyId: string | null;
  onClose: () => void;
}

export const AppCustomerDetailModal: React.FC<AppCustomerDetailModalProps> = ({
  customer,
  startIso,
  endIso,
  storeId,
  companyId,
  onClose,
}) => {
  const [orders, setOrders] = useState<AppOrderDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [includeAbandoned, setIncludeAbandoned] = useState(false);

  useEffect(() => {
    if (!customer) return;
    let active = true;
    const loadCustomerOrders = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAppOrdersDetailPage({
          startIso,
          endIso,
          storeId,
          companyId,
          customerId: customer.id,
          includeAbandoned,
          limit: 100,
          offset: 0,
        });
        if (!active) return;
        setOrders(res.orders);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : "Error cargando historial del cliente");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadCustomerOrders();
    return () => {
      active = false;
    };
  }, [customer, startIso, endIso, storeId, companyId, includeAbandoned]);

  if (!customer) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-customer-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 bg-linear-to-r from-violet-50/70 via-sky-50/60 to-teal-50/50 px-6 py-5">
          <div className="flex items-start gap-3.5">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-violet-200/80 bg-white text-violet-600 shadow-2xs">
              <User className="size-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="app-customer-modal-title"
                  className="text-lg font-bold text-slate-800"
                >
                  {customer.full_name}
                </h3>
                {customer.is_verified && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <BadgeCheck className="size-3.5" /> Cuenta verificada
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                {customer.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="size-3.5 text-slate-400" /> {customer.phone}
                  </span>
                )}
                {customer.email && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="size-3.5 text-slate-400" /> {customer.email}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Calendar className="size-3.5 text-slate-400" /> Registrado:{" "}
                  {new Date(customer.created_at).toLocaleDateString("es-CO", {
                    timeZone: "America/Bogota",
                  })}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-white/80 hover:text-slate-600"
            aria-label="Cerrar detalle de cliente"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50/60 px-6 py-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">Consumo en Período</p>
            <p className="mt-0.5 text-base font-bold text-slate-800">
              {formatAppCurrency(customer.period_spent)}
            </p>
            <p className="text-[11px] text-slate-500">{customer.period_orders} pedidos válidos</p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">Pagado en Wompi / Efectivo</p>
            <p className="mt-0.5 text-xs font-bold text-sky-700">
              Wompi: {formatAppCurrency(customer.period_wompi_spent)}
            </p>
            <p className="text-xs font-semibold text-emerald-700">
              Efec/POS: {formatAppCurrency(customer.period_cash_spent + customer.period_other_spent)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">Acumulado Histórico</p>
            <p className="mt-0.5 text-base font-bold text-violet-700">
              {formatAppCurrency(customer.lifetime_spent)}
            </p>
            <p className="text-[11px] text-slate-500">{customer.lifetime_orders} pedidos totales</p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">Cupones & Modalidad</p>
            <p className="mt-0.5 text-sm font-bold text-amber-700">
              Desc: {formatAppCurrency(customer.period_discount)}
            </p>
            <p className="text-[11px] text-slate-500">
              {customer.period_delivery_count} dom · {customer.period_pickup_count} recoger
            </p>
          </div>
        </div>

        {/* Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-6 py-3">
          <span className="text-xs font-semibold text-slate-600">
            Pedidos del cliente en el rango seleccionado ({orders.length})
          </span>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={includeAbandoned}
              onChange={(e) => setIncludeAbandoned(e.target.checked)}
              className="size-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            Mostrar intentos Wompi abandonados ({customer.period_abandoned_count})
          </label>
        </div>

        {/* Body Orders List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500 gap-2">
              <Loader2 className="size-6 animate-spin text-sky-500" />
              <p className="text-xs font-medium">Cargando pedidos y productos del cliente...</p>
            </div>
          ) : errorMsg ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
              {errorMsg}
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-10 text-center">
              <Package className="mx-auto size-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">
                Sin pedidos registrados en este rango
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Amplía el filtro de fechas en Reportería o activa los intentos Wompi abandonados.
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const statusInfo = formatOrderStatusInfo(order.status);
              const channelInfo = formatPaymentChannelInfo(order.effective_payment_channel);
              return (
                <div
                  key={order.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800">
                        <Receipt className="size-3.5 text-slate-500" />
                        #{order.ticket_number ?? "S/T"} · Loc {order.locator ?? "---"}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusInfo.badgeClass}`}
                      >
                        {statusInfo.label}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${channelInfo.badgeClass}`}
                      >
                        {channelInfo.label}
                        {order.effective_payment_channel === "wompi"
                          ? ` (${formatWompiMethodLabel(order.wompi_method)})`
                          : ""}
                      </span>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-slate-900">
                        {formatAppCurrency(order.total)}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {new Date(order.created_at).toLocaleString("es-CO", {
                          timeZone: "America/Bogota",
                        })}
                      </p>
                    </div>
                  </div>

                  {/* Driver & Delivery metadata */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 bg-slate-50/70 rounded-xl px-3 py-2">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5 text-slate-400" />
                      {order.is_delivery
                        ? order.delivery_address || "Domicilio"
                        : `Recoger en ${order.store_name || "tienda"}`}
                    </span>
                    {order.is_delivery && (
                      <span className="inline-flex items-center gap-1">
                        <Truck className="size-3.5 text-slate-400" />
                        {order.driver_name
                          ? `${order.driver_name}${order.driver_plate ? ` (${order.driver_plate})` : ""}`
                          : "Sin domiciliario asignado"}
                      </span>
                    )}
                    {order.effective_payment_channel === "wompi" && (
                      <span className="inline-flex items-center gap-1 text-sky-700">
                        <CreditCard className="size-3.5" />
                        Desc. Wompi: {formatAppCurrency(order.wompi_deducted, true)} · Neto:{" "}
                        {formatAppCurrency(order.wompi_net, true)}
                      </span>
                    )}
                  </div>

                  {/* Order Items */}
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-700">
                            {item.quantity}x {item.product_name}
                          </p>
                          {item.notes && (
                            <p className="text-[11px] text-amber-700 mt-0.5">Nota: {item.notes}</p>
                          )}
                        </div>
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatAppCurrency(item.subtotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
