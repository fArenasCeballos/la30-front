import type { Order, OrderStatus, Payment } from "@/types";

export interface PosOrderLike {
  status?: OrderStatus | string | null;
  order_source?: string | null;
  app_customer_id?: string | null;
  app_payment_method?: string | null;
  is_prepaid?: boolean | null;
  is_delivery?: boolean | null;
  total?: number | null;
  total_amount?: number | null;
  payments?:
    | Array<
        Pick<Payment, "method"> &
          Partial<
            Pick<
              Payment,
              | "amount_total"
              | "amount_efectivo"
              | "amount_tarjeta"
              | "amount_nequi"
            >
          >
      >
    | null;
}

/**
 * Computes total amount already recorded in POS payments for an order.
 */
export function getOrderPaidAmount(
  order: PosOrderLike | null | undefined,
): number {
  if (!order?.payments || order.payments.length === 0) return 0;
  return order.payments.reduce((sum, p) => {
    const amountTotal = Number(p.amount_total) || 0;
    if (amountTotal > 0) return sum + amountTotal;
    const breakdownSum =
      (Number(p.amount_efectivo) || 0) +
      (Number(p.amount_tarjeta) || 0) +
      (Number(p.amount_nequi) || 0);
    return sum + breakdownSum;
  }, 0);
}

/**
 * Checks whether an order originated from the mobile app.
 */
export function isAppOrder(order: PosOrderLike | null | undefined): boolean {
  if (!order) return false;
  const source = (order.order_source || "").trim().toLowerCase();
  if (source === "app" || source === "app_movil" || source === "mobile")
    return true;
  if (order.app_customer_id) return true;
  const withGeo = order as Pick<Order, "delivery_distance_km" | "delivery_lat">;
  if (withGeo.delivery_distance_km != null || withGeo.delivery_lat != null)
    return true;
  if (order.is_prepaid === true) return true;
  return false;
}

/**
 * Checks whether an order was prepaid online (e.g. via Wompi in the mobile app).
 */
export function isPrepaidOrder(order: PosOrderLike | null | undefined): boolean {
  if (!order) return false;
  if (order.is_prepaid === true) return true;
  if (order.is_prepaid === false) return false;
  if (
    order.payments?.some((p) =>
      ["wompi", "online", "tarjeta_wompi", "nequi_wompi"].includes(
        p.method?.toLowerCase(),
      ),
    )
  ) {
    return true;
  }
  return false;
}

const CASH_ON_DELIVERY_APP_METHODS = new Set([
  "efectivo_contraentrega",
  "efectivo_domicilio",
  "efectivo_puerta",
  "contraentrega",
  "cash_on_delivery",
]);

/**
 * Checks whether an app pickup order was explicitly created to be paid in store/cash at POS.
 */
export function isPayInStoreAppOrder(
  order: PosOrderLike | null | undefined,
): boolean {
  if (!order || !isAppOrder(order)) return false;
  if (isPrepaidOrder(order)) return false;
  return (order.app_payment_method || "").trim().toLowerCase() === "efectivo_tienda";
}

/**
 * Checks whether a pay-in-store app order still has balance pending to be collected in POS.
 */
export function isUnpaidPayInStoreAppOrder(
  order: PosOrderLike | null | undefined,
): boolean {
  if (!isPayInStoreAppOrder(order)) return false;
  if (order?.status === "entregado") return false;
  const orderTotal = Number(order?.total) || Number(order?.total_amount) || 0;
  if (orderTotal <= 0) return false;
  return getOrderPaidAmount(order) < orderTotal;
}

/**
 * Checks whether an app delivery order was created to be paid in cash at the customer's door.
 */
export function isCashOnDeliveryAppOrder(
  order: PosOrderLike | null | undefined,
): boolean {
  if (!order || !isAppOrder(order)) return false;
  if (isPrepaidOrder(order)) return false;
  const method = (order.app_payment_method || "").trim().toLowerCase();
  return CASH_ON_DELIVERY_APP_METHODS.has(method);
}

/**
 * Checks whether a cash-on-delivery app order still needs cash collection in POS.
 */
export function isUnpaidCashOnDeliveryAppOrder(
  order: PosOrderLike | null | undefined,
): boolean {
  if (!isCashOnDeliveryAppOrder(order)) return false;
  if (order?.status === "entregado") return false;
  const orderTotal = Number(order?.total) || Number(order?.total_amount) || 0;
  if (orderTotal <= 0) return false;
  return getOrderPaidAmount(order) < orderTotal;
}

/**
 * Checks whether an app order (pickup pay-in-store or delivery contraentrega) is still unpaid.
 */
export function isUnpaidAppOrder(
  order: PosOrderLike | null | undefined,
): boolean {
  return isUnpaidPayInStoreAppOrder(order) || isUnpaidCashOnDeliveryAppOrder(order);
}

/**
 * Identifies mobile app checkout drafts that were created with status 'cancelado'
 * before completing Wompi payment and have no approved payment yet.
 * These drafts must remain hidden in POS, closings, and revenue reports.
 * Cash app orders ('efectivo_tienda', 'efectivo_contraentrega') cancelled manually in POS stay visible.
 */
export function isUnpaidAppDraftOrder(
  order: PosOrderLike | null | undefined,
): boolean {
  if (!order || order.status !== "cancelado") return false;
  const source = (order.order_source || "").trim().toLowerCase();
  const isFromMobileApp =
    source === "app" ||
    source === "app_movil" ||
    source === "mobile" ||
    (!source && Boolean(order.app_customer_id));
  if (!isFromMobileApp) return false;
  const appMethod = (order.app_payment_method || "").trim().toLowerCase();
  if (
    appMethod === "efectivo_tienda" ||
    CASH_ON_DELIVERY_APP_METHODS.has(appMethod)
  ) {
    return false;
  }
  if (isPrepaidOrder(order)) return false;
  if (order.payments && order.payments.length > 0) return false;
  return true;
}

/**
 * Filters out unpaid mobile app drafts so only real or POS-cancelled orders
 * are displayed across POS screens, closings, and reports.
 */
export function filterPosVisibleOrders<T extends PosOrderLike>(orders: T[]): T[] {
  return orders.filter((o) => !isUnpaidAppDraftOrder(o));
}
