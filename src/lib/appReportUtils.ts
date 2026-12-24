// Pure utilities, strict TypeScript interfaces, and formatters for the exclusive la30-app reporting module.

export type AppPaymentChannel =
  | "wompi"
  | "efectivo_tienda"
  | "efectivo_contraentrega"
  | "pos_legacy"
  | "otro_app"
  | "borrador_abandonado";

export type AppReportSubTab =
  | "resumen"
  | "clientes"
  | "productos"
  | "domiciliarios"
  | "pedidos";

export type AppCustomerFilter =
  | "all"
  | "with_orders"
  | "registered_in_period"
  | "verified"
  | "repeat_buyers"
  | "no_orders";

export interface AppSummaryStats {
  total_orders_valid: number;
  completed_orders: number;
  active_orders: number;
  cancelled_orders: number;
  abandoned_wompi_count: number;
  abandoned_wompi_amount: number;
  total_revenue: number;
  active_pipeline_revenue: number;
  valid_sales_total: number;
  avg_ticket: number;
  delivery_orders_count: number;
  pickup_orders_count: number;
  delivery_revenue: number;
  pickup_revenue: number;
  delivery_fees_total: number;
  coupon_discount_total: number;
  coupon_orders_count: number;
  unique_customers_count: number;
  items_sold: number;
}

export interface AppWompiMethodStat {
  method: string;
  orders_count: number;
  gross_total: number;
  fee_total: number;
  vat_total: number;
  deducted_total: number;
  net_total: number;
}

export interface AppFinancialStats {
  wompi_orders_count: number;
  wompi_gross_total: number;
  wompi_fee_total: number;
  wompi_vat_total: number;
  wompi_deducted_total: number;
  wompi_net_total: number;
  wompi_delivered_gross: number;
  wompi_by_method: AppWompiMethodStat[];
  cash_store_orders_count: number;
  cash_store_ordered_total: number;
  cash_store_collected_total: number;
  cash_store_pending_total: number;
  cash_delivery_orders_count: number;
  cash_delivery_ordered_total: number;
  cash_delivery_collected_total: number;
  cash_delivery_pending_total: number;
  pos_legacy_orders_count: number;
  pos_legacy_total: number;
  other_app_orders_count: number;
  other_app_total: number;
  pos_collected_cash_total: number;
  pos_collected_card_total: number;
  pos_collected_transfer_total: number;
}

export interface AppCustomersSummary {
  total_registered: number;
  verified_registered: number;
  new_in_period: number;
  active_buyers_in_period: number;
  repeat_buyers_in_period: number;
}

export interface AppCustomerStat {
  id: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string;
  phone: string | null;
  email: string | null;
  is_verified: boolean;
  created_at: string;
  addresses_count: number;
  period_orders: number;
  period_delivered: number;
  period_spent: number;
  period_delivered_spent: number;
  period_wompi_spent: number;
  period_cash_spent: number;
  period_other_spent: number;
  period_discount: number;
  period_delivery_fees: number;
  period_delivery_count: number;
  period_pickup_count: number;
  period_abandoned_count: number;
  lifetime_orders: number;
  lifetime_spent: number;
  last_order_at: string | null;
}

export interface AppTopProductStat {
  product_id: string | null;
  product_name: string;
  category_name: string;
  units_sold: number;
  revenue: number;
  orders_count: number;
  unique_customers: number;
}

export interface AppTopComboStat {
  combo_label: string;
  times_ordered: number;
  total_revenue: number;
  avg_order_value: number;
  unique_customers: number;
  last_ordered_at: string | null;
}

export interface AppDriverStat {
  driver_id: string;
  driver_name: string;
  phone: string | null;
  motorcycle_plate: string | null;
  orders_count: number;
  delivered_count: number;
  in_route_count: number;
  total_sales: number;
  delivery_fees_total: number;
  wompi_orders_count: number;
  cash_delivery_orders_count: number;
  cash_delivery_total: number;
}

export interface AppCouponStat {
  coupon_code: string;
  uses_count: number;
  discount_total: number;
  orders_revenue: number;
}

export interface AppDailySeriesPoint {
  date: string;
  ventas: number;
  pedidos: number;
  wompi: number;
  efectivo: number;
}

export interface AppHourlySeriesPoint {
  hora: string;
  ventas: number;
  pedidos: number;
  wompi: number;
  efectivo: number;
}

export interface AppReporteriaStats {
  summary: AppSummaryStats;
  financial: AppFinancialStats;
  customers_summary: AppCustomersSummary;
  customers: AppCustomerStat[];
  top_products: AppTopProductStat[];
  top_combos: AppTopComboStat[];
  drivers: AppDriverStat[];
  coupons: AppCouponStat[];
  sales_by_day: AppDailySeriesPoint[];
  sales_by_hour: AppHourlySeriesPoint[];
}

export interface AppOrderItemDetail {
  id: string;
  product_id: string | null;
  product_name: string;
  category_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  notes: string | null;
}

export interface AppOrderDetail {
  id: string;
  ticket_number: number | null;
  locator: string | null;
  status: string;
  total: number;
  delivery_fee: number;
  coupon_code: string | null;
  coupon_discount: number;
  is_delivery: boolean;
  is_dispatched: boolean;
  is_prepaid: boolean;
  app_payment_method: string | null;
  effective_payment_channel: AppPaymentChannel;
  delivery_name: string | null;
  delivery_phone: string | null;
  delivery_address: string | null;
  delivery_zone_name: string | null;
  delivery_distance_km: number | null;
  notes: string | null;
  created_at: string;
  store_id: string;
  store_name: string | null;
  store_slug: string | null;
  app_customer_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  customer_verified: boolean;
  driver_id: string | null;
  driver_name: string | null;
  driver_plate: string | null;
  driver_phone: string | null;
  wompi_transaction_id: string | null;
  wompi_reference: string | null;
  wompi_status: string | null;
  wompi_method: string;
  wompi_gross: number;
  wompi_fee: number;
  wompi_vat: number;
  wompi_deducted: number;
  wompi_net: number;
  pos_paid_total: number;
  pos_cash_total: number;
  pos_card_total: number;
  pos_transfer_total: number;
  items: AppOrderItemDetail[];
}

export interface AppOrdersDetailResponse {
  total_count: number;
  orders: AppOrderDetail[];
}

export interface AppLoadProgress {
  mode: "query" | "excel";
  stageIndex: number;
  stageLabel: string;
  stageDetail: string;
  percent: number;
  loadedOrders?: number;
  totalOrders?: number;
  isCompleted: boolean;
  errorMessage?: string | null;
}

export interface AppReportHighlight {
  id: string;
  title: string;
  value: string;
  subtitle: string;
  tone: "sky" | "teal" | "violet" | "amber" | "rose";
}

function toNum(val: unknown, fallback = 0): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function toStr(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback;
}

function toNullableStr(val: unknown): string | null {
  return typeof val === "string" && val.trim() !== "" ? val : null;
}

function toBool(val: unknown, fallback = false): boolean {
  return typeof val === "boolean" ? val : fallback;
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function asArray(val: unknown): Record<string, unknown>[] {
  return Array.isArray(val)
    ? val.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    : [];
}

function toPaymentChannel(val: unknown): AppPaymentChannel {
  const s = toStr(val);
  if (
    s === "wompi" ||
    s === "efectivo_tienda" ||
    s === "efectivo_contraentrega" ||
    s === "pos_legacy" ||
    s === "otro_app" ||
    s === "borrador_abandonado"
  ) {
    return s;
  }
  return "otro_app";
}

export function normalizeAppReporteriaStats(raw: unknown): AppReporteriaStats {
  const root = asRecord(raw);
  const summaryRaw = asRecord(root.summary);
  const financialRaw = asRecord(root.financial);
  const csRaw = asRecord(root.customers_summary);

  return {
    summary: {
      total_orders_valid: toNum(summaryRaw.total_orders_valid),
      completed_orders: toNum(summaryRaw.completed_orders),
      active_orders: toNum(summaryRaw.active_orders),
      cancelled_orders: toNum(summaryRaw.cancelled_orders),
      abandoned_wompi_count: toNum(summaryRaw.abandoned_wompi_count),
      abandoned_wompi_amount: toNum(summaryRaw.abandoned_wompi_amount),
      total_revenue: toNum(summaryRaw.total_revenue),
      active_pipeline_revenue: toNum(summaryRaw.active_pipeline_revenue),
      valid_sales_total: toNum(summaryRaw.valid_sales_total),
      avg_ticket: toNum(summaryRaw.avg_ticket),
      delivery_orders_count: toNum(summaryRaw.delivery_orders_count),
      pickup_orders_count: toNum(summaryRaw.pickup_orders_count),
      delivery_revenue: toNum(summaryRaw.delivery_revenue),
      pickup_revenue: toNum(summaryRaw.pickup_revenue),
      delivery_fees_total: toNum(summaryRaw.delivery_fees_total),
      coupon_discount_total: toNum(summaryRaw.coupon_discount_total),
      coupon_orders_count: toNum(summaryRaw.coupon_orders_count),
      unique_customers_count: toNum(summaryRaw.unique_customers_count),
      items_sold: toNum(summaryRaw.items_sold),
    },
    financial: {
      wompi_orders_count: toNum(financialRaw.wompi_orders_count),
      wompi_gross_total: toNum(financialRaw.wompi_gross_total),
      wompi_fee_total: toNum(financialRaw.wompi_fee_total),
      wompi_vat_total: toNum(financialRaw.wompi_vat_total),
      wompi_deducted_total: toNum(financialRaw.wompi_deducted_total),
      wompi_net_total: toNum(financialRaw.wompi_net_total),
      wompi_delivered_gross: toNum(financialRaw.wompi_delivered_gross),
      wompi_by_method: asArray(financialRaw.wompi_by_method).map((m) => ({
        method: toStr(m.method, "WOMPI"),
        orders_count: toNum(m.orders_count),
        gross_total: toNum(m.gross_total),
        fee_total: toNum(m.fee_total),
        vat_total: toNum(m.vat_total),
        deducted_total: toNum(m.deducted_total),
        net_total: toNum(m.net_total),
      })),
      cash_store_orders_count: toNum(financialRaw.cash_store_orders_count),
      cash_store_ordered_total: toNum(financialRaw.cash_store_ordered_total),
      cash_store_collected_total: toNum(financialRaw.cash_store_collected_total),
      cash_store_pending_total: toNum(financialRaw.cash_store_pending_total),
      cash_delivery_orders_count: toNum(financialRaw.cash_delivery_orders_count),
      cash_delivery_ordered_total: toNum(financialRaw.cash_delivery_ordered_total),
      cash_delivery_collected_total: toNum(financialRaw.cash_delivery_collected_total),
      cash_delivery_pending_total: toNum(financialRaw.cash_delivery_pending_total),
      pos_legacy_orders_count: toNum(financialRaw.pos_legacy_orders_count),
      pos_legacy_total: toNum(financialRaw.pos_legacy_total),
      other_app_orders_count: toNum(financialRaw.other_app_orders_count),
      other_app_total: toNum(financialRaw.other_app_total),
      pos_collected_cash_total: toNum(financialRaw.pos_collected_cash_total),
      pos_collected_card_total: toNum(financialRaw.pos_collected_card_total),
      pos_collected_transfer_total: toNum(financialRaw.pos_collected_transfer_total),
    },
    customers_summary: {
      total_registered: toNum(csRaw.total_registered),
      verified_registered: toNum(csRaw.verified_registered),
      new_in_period: toNum(csRaw.new_in_period),
      active_buyers_in_period: toNum(csRaw.active_buyers_in_period),
      repeat_buyers_in_period: toNum(csRaw.repeat_buyers_in_period),
    },
    customers: asArray(root.customers).map((c) => ({
      id: toStr(c.id),
      first_name: toNullableStr(c.first_name),
      last_name: toNullableStr(c.last_name),
      full_name: toStr(c.full_name, "Sin nombre"),
      phone: toNullableStr(c.phone),
      email: toNullableStr(c.email),
      is_verified: toBool(c.is_verified),
      created_at: toStr(c.created_at),
      addresses_count: toNum(c.addresses_count),
      period_orders: toNum(c.period_orders),
      period_delivered: toNum(c.period_delivered),
      period_spent: toNum(c.period_spent),
      period_delivered_spent: toNum(c.period_delivered_spent),
      period_wompi_spent: toNum(c.period_wompi_spent),
      period_cash_spent: toNum(c.period_cash_spent),
      period_other_spent: toNum(c.period_other_spent),
      period_discount: toNum(c.period_discount),
      period_delivery_fees: toNum(c.period_delivery_fees),
      period_delivery_count: toNum(c.period_delivery_count),
      period_pickup_count: toNum(c.period_pickup_count),
      period_abandoned_count: toNum(c.period_abandoned_count),
      lifetime_orders: toNum(c.lifetime_orders),
      lifetime_spent: toNum(c.lifetime_spent),
      last_order_at: toNullableStr(c.last_order_at),
    })),
    top_products: asArray(root.top_products).map((tp) => ({
      product_id: toNullableStr(tp.product_id),
      product_name: toStr(tp.product_name, "Producto"),
      category_name: toStr(tp.category_name, "General"),
      units_sold: toNum(tp.units_sold),
      revenue: toNum(tp.revenue),
      orders_count: toNum(tp.orders_count),
      unique_customers: toNum(tp.unique_customers),
    })),
    top_combos: asArray(root.top_combos).map((tc) => ({
      combo_label: toStr(tc.combo_label),
      times_ordered: toNum(tc.times_ordered),
      total_revenue: toNum(tc.total_revenue),
      avg_order_value: toNum(tc.avg_order_value),
      unique_customers: toNum(tc.unique_customers),
      last_ordered_at: toNullableStr(tc.last_ordered_at),
    })),
    drivers: asArray(root.drivers).map((d) => ({
      driver_id: toStr(d.driver_id),
      driver_name: toStr(d.driver_name, "Sin asignar"),
      phone: toNullableStr(d.phone),
      motorcycle_plate: toNullableStr(d.motorcycle_plate),
      orders_count: toNum(d.orders_count),
      delivered_count: toNum(d.delivered_count),
      in_route_count: toNum(d.in_route_count),
      total_sales: toNum(d.total_sales),
      delivery_fees_total: toNum(d.delivery_fees_total),
      wompi_orders_count: toNum(d.wompi_orders_count),
      cash_delivery_orders_count: toNum(d.cash_delivery_orders_count),
      cash_delivery_total: toNum(d.cash_delivery_total),
    })),
    coupons: asArray(root.coupons).map((cp) => ({
      coupon_code: toStr(cp.coupon_code),
      uses_count: toNum(cp.uses_count),
      discount_total: toNum(cp.discount_total),
      orders_revenue: toNum(cp.orders_revenue),
    })),
    sales_by_day: asArray(root.sales_by_day).map((pt) => ({
      date: toStr(pt.date),
      ventas: toNum(pt.ventas),
      pedidos: toNum(pt.pedidos),
      wompi: toNum(pt.wompi),
      efectivo: toNum(pt.efectivo),
    })),
    sales_by_hour: asArray(root.sales_by_hour).map((pt) => ({
      hora: toStr(pt.hora),
      ventas: toNum(pt.ventas),
      pedidos: toNum(pt.pedidos),
      wompi: toNum(pt.wompi),
      efectivo: toNum(pt.efectivo),
    })),
  };
}

export function normalizeAppOrdersDetailResponse(raw: unknown): AppOrdersDetailResponse {
  const root = asRecord(raw);
  return {
    total_count: toNum(root.total_count),
    orders: asArray(root.orders).map((o) => ({
      id: toStr(o.id),
      ticket_number: o.ticket_number === null || o.ticket_number === undefined ? null : toNum(o.ticket_number),
      locator: toNullableStr(o.locator),
      status: toStr(o.status, "pendiente"),
      total: toNum(o.total),
      delivery_fee: toNum(o.delivery_fee),
      coupon_code: toNullableStr(o.coupon_code),
      coupon_discount: toNum(o.coupon_discount),
      is_delivery: toBool(o.is_delivery),
      is_dispatched: toBool(o.is_dispatched),
      is_prepaid: toBool(o.is_prepaid),
      app_payment_method: toNullableStr(o.app_payment_method),
      effective_payment_channel: toPaymentChannel(o.effective_payment_channel),
      delivery_name: toNullableStr(o.delivery_name),
      delivery_phone: toNullableStr(o.delivery_phone),
      delivery_address: toNullableStr(o.delivery_address),
      delivery_zone_name: toNullableStr(o.delivery_zone_name),
      delivery_distance_km:
        o.delivery_distance_km === null || o.delivery_distance_km === undefined
          ? null
          : toNum(o.delivery_distance_km),
      notes: toNullableStr(o.notes),
      created_at: toStr(o.created_at),
      store_id: toStr(o.store_id),
      store_name: toNullableStr(o.store_name),
      store_slug: toNullableStr(o.store_slug),
      app_customer_id: toNullableStr(o.app_customer_id),
      customer_name: toStr(o.customer_name, "Cliente App"),
      customer_phone: toNullableStr(o.customer_phone),
      customer_email: toNullableStr(o.customer_email),
      customer_verified: toBool(o.customer_verified),
      driver_id: toNullableStr(o.driver_id),
      driver_name: toNullableStr(o.driver_name),
      driver_plate: toNullableStr(o.driver_plate),
      driver_phone: toNullableStr(o.driver_phone),
      wompi_transaction_id: toNullableStr(o.wompi_transaction_id),
      wompi_reference: toNullableStr(o.wompi_reference),
      wompi_status: toNullableStr(o.wompi_status),
      wompi_method: toStr(o.wompi_method, "WOMPI"),
      wompi_gross: toNum(o.wompi_gross),
      wompi_fee: toNum(o.wompi_fee),
      wompi_vat: toNum(o.wompi_vat),
      wompi_deducted: toNum(o.wompi_deducted),
      wompi_net: toNum(o.wompi_net),
      pos_paid_total: toNum(o.pos_paid_total),
      pos_cash_total: toNum(o.pos_cash_total),
      pos_card_total: toNum(o.pos_card_total),
      pos_transfer_total: toNum(o.pos_transfer_total),
      items: asArray(o.items).map((it) => ({
        id: toStr(it.id),
        product_id: toNullableStr(it.product_id),
        product_name: toStr(it.product_name, "Producto"),
        category_name: toStr(it.category_name, "General"),
        quantity: toNum(it.quantity, 1),
        unit_price: toNum(it.unit_price),
        subtotal: toNum(it.subtotal),
        notes: toNullableStr(it.notes),
      })),
    })),
  };
}

export function isMassiveDateRange(startIso: string, endIso: string): boolean {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return false;
  const diffHours = (endMs - startMs) / (1000 * 60 * 60);
  // Shifts are 24h; > 72h represents 3+ days and warrants the massive-report progress modal
  return diffHours > 72;
}

export function formatAppCurrency(value: number, allowDecimals = false): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const hasFraction = allowDecimals && Math.abs(safeVal - Math.round(safeVal)) >= 0.01;
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(safeVal);
}

export function formatPaymentChannelInfo(channel: AppPaymentChannel): {
  label: string;
  shortLabel: string;
  badgeClass: string;
} {
  switch (channel) {
    case "wompi":
      return {
        label: "Wompi Online",
        shortLabel: "Wompi",
        badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
      };
    case "efectivo_tienda":
      return {
        label: "Efectivo en Tienda",
        shortLabel: "Efec. Tienda",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "efectivo_contraentrega":
      return {
        label: "Efectivo Contraentrega",
        shortLabel: "Contraentrega",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
      };
    case "pos_legacy":
      return {
        label: "Cobro en Caja POS",
        shortLabel: "Caja POS",
        badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
      };
    case "borrador_abandonado":
      return {
        label: "Intento Wompi Abandonado",
        shortLabel: "Abandonado",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
      };
    default:
      return {
        label: "Cierre Manual App",
        shortLabel: "Otro App",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
      };
  }
}

export function formatWompiMethodLabel(method: string): string {
  const normalized = (method || "").trim().toUpperCase();
  const map: Record<string, string> = {
    NEQUI: "Nequi",
    CARD: "Tarjeta Crédito / Débito",
    PSE: "PSE",
    BANCOLOMBIA_TRANSFER: "Botón Bancolombia",
    BANCOLOMBIA_QR: "QR Bancolombia",
    BANCOLOMBIA_COLLECT: "Corresponsal Bancolombia",
    DAVIPLATA: "Daviplata",
    PCOL: "Puntos Colombia",
    SU_PLUS: "Sú Pay+",
    WOMPI: "Pasarela Wompi",
  };
  return map[normalized] || normalized || "Wompi";
}

export function formatOrderStatusInfo(status: string): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case "entregado":
      return { label: "Entregado", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "pendiente":
      return { label: "Pendiente", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" };
    case "confirmado":
      return { label: "Confirmado", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" };
    case "en_preparacion":
      return { label: "En Preparación", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" };
    case "listo":
      return { label: "Listo / En Ruta", badgeClass: "bg-teal-50 text-teal-700 border-teal-200" };
    case "cancelado":
      return { label: "Cancelado", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" };
    default:
      return { label: status, badgeClass: "bg-slate-100 text-slate-700 border-slate-200" };
  }
}

export function filterAppCustomers(
  customers: AppCustomerStat[],
  searchTerm: string,
  filterMode: AppCustomerFilter,
  rangeStartIso: string,
  rangeEndIso: string,
): AppCustomerStat[] {
  const cleanSearch = searchTerm.trim().toLowerCase();
  const startMs = new Date(rangeStartIso).getTime();
  const endMs = new Date(rangeEndIso).getTime();

  return customers.filter((customer) => {
    if (filterMode === "with_orders" && customer.period_orders <= 0) return false;
    if (filterMode === "repeat_buyers" && customer.period_orders < 2) return false;
    if (filterMode === "verified" && !customer.is_verified) return false;
    if (filterMode === "no_orders" && customer.lifetime_orders > 0) return false;
    if (filterMode === "registered_in_period") {
      const createdMs = new Date(customer.created_at).getTime();
      if (!Number.isFinite(createdMs) || createdMs < startMs || createdMs > endMs) {
        return false;
      }
    }

    if (!cleanSearch) return true;
    const haystack = [
      customer.full_name,
      customer.phone ?? "",
      customer.email ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(cleanSearch);
  });
}

export function computeFinancialShares(financial: AppFinancialStats) {
  const wompiFeeRatePct =
    financial.wompi_gross_total > 0
      ? Number(((financial.wompi_deducted_total / financial.wompi_gross_total) * 100).toFixed(2))
      : 0;

  const totalAppCollected =
    financial.wompi_gross_total +
    financial.cash_store_ordered_total +
    financial.cash_delivery_ordered_total +
    financial.pos_legacy_total +
    financial.other_app_total;

  const wompiSharePct =
    totalAppCollected > 0
      ? Math.round((financial.wompi_gross_total / totalAppCollected) * 100)
      : 0;

  const cashSharePct =
    totalAppCollected > 0
      ? Math.round(
          ((financial.cash_store_ordered_total + financial.cash_delivery_ordered_total) /
            totalAppCollected) *
            100,
        )
      : 0;

  return {
    wompiFeeRatePct,
    totalAppCollected,
    wompiSharePct,
    cashSharePct,
  };
}

export function buildEngagingHighlights(stats: AppReporteriaStats | null): AppReportHighlight[] {
  if (!stats) return [];
  const highlights: AppReportHighlight[] = [];

  const topBuyer = stats.customers.find((c) => c.period_orders > 0);
  if (topBuyer) {
    highlights.push({
      id: "top-buyer",
      title: "Mayor Consumidor del Período",
      value: topBuyer.full_name,
      subtitle: `${formatAppCurrency(topBuyer.period_spent)} en ${topBuyer.period_orders} pedido${topBuyer.period_orders === 1 ? "" : "s"}`,
      tone: "violet",
    });
  }

  const topProduct = stats.top_products[0];
  if (topProduct) {
    highlights.push({
      id: "top-product",
      title: "Producto Estrella App",
      value: topProduct.product_name,
      subtitle: `${topProduct.units_sold} uds · ${formatAppCurrency(topProduct.revenue)}`,
      tone: "teal",
    });
  }

  if (stats.financial.wompi_gross_total > 0) {
    highlights.push({
      id: "wompi-net",
      title: "Wompi Neto Real Recibido",
      value: formatAppCurrency(stats.financial.wompi_net_total, true),
      subtitle: `Descontado ${formatAppCurrency(stats.financial.wompi_deducted_total, true)} en comisión + IVA`,
      tone: "sky",
    });
  }

  highlights.push({
    id: "registered",
    title: "Comunidad App Registrada",
    value: `${stats.customers_summary.total_registered} cuentas`,
    subtitle: `${stats.customers_summary.new_in_period} nuevas en rango · ${stats.customers_summary.active_buyers_in_period} compraron`,
    tone: "amber",
  });

  return highlights;
}
