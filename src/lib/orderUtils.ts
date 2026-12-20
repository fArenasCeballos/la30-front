import type { Order, OrderStatus, Payment } from "@/types";

export interface PosOrderLike {
  status?: OrderStatus | string | null;
  order_source?: string | null;
  app_customer_id?: string | null;
  is_prepaid?: boolean | null;
  payments?: Pick<Payment, "method">[] | null;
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

/**
 * Identifies mobile app checkout drafts that were created with status 'cancelado'
 * before completing Wompi payment and have no approved payment yet.
 * These drafts must remain hidden in POS, closings, and revenue reports.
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
