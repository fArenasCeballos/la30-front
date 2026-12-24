import { isUnpaidAppDraftOrder, type PosOrderLike } from "@/lib/orderUtils";
import type { Order, OrderItem, Payment } from "@/types";

const ACTIVE_ORDER_STATUSES = new Set([
  "pendiente",
  "confirmado",
  "en_preparacion",
  "listo",
]);

export interface RealtimeOrderUpdateResult {
  nextOrders: Order[] | undefined;
  needsRefetch: boolean;
}

export interface RealtimePatchResult {
  nextOrders: Order[] | undefined;
  foundOrder: boolean;
}

export interface StoreScopedPayload {
  store_id?: string | null;
}

export type RealtimeOrderRow = Partial<Order> & {
  id: string;
  status?: string;
};

export type RealtimeOrderItemRow = Partial<OrderItem> & {
  id: string;
  order_id?: string | null;
};

export type RealtimePaymentRow = Partial<Payment> & {
  id: string;
  order_id?: string | null;
};

/**
 * Merges defined fields from a Realtime row patch into an existing Order,
 * preserving existing required properties if optional keys are omitted or undefined.
 */
function mergeOrderWithRealtimeRow(
  existing: Order,
  nextRow: RealtimeOrderRow,
): Order {
  const merged: Record<string, unknown> = { ...existing };
  for (const [key, value] of Object.entries(nextRow)) {
    if (value !== undefined) {
      merged[key] = value;
    }
  }
  return merged as unknown as Order;
}

/**
 * Checks whether a Postgres Realtime payload belongs to the active store,
 * or has no store metadata so it should be processed safely.
 */
export function shouldProcessStoreRealtimePayload(
  currentStoreId: string | null | undefined,
  payloadNew?: StoreScopedPayload | null,
  payloadOld?: StoreScopedPayload | null,
): boolean {
  if (!currentStoreId) return true;
  const payloadStoreId = payloadNew?.store_id || payloadOld?.store_id;
  if (!payloadStoreId) return true;
  return payloadStoreId === currentStoreId;
}

/**
 * Computes bounded exponential backoff delay (1.5s up to 15s) for Realtime reconnects.
 */
export function getRealtimeReconnectDelayMs(attempt: number): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(15_000, 1_500 * 2 ** safeAttempt);
}

/**
 * Applies a Realtime `orders` UPDATE payload to either the full `orders` cache
 * or the `active-orders` cache, returning whether a full relation refetch is needed.
 */
export function applyRealtimeOrderUpdate(
  cachedOrders: Order[] | undefined,
  nextRow: RealtimeOrderRow,
  options: { activeOnly: boolean },
): RealtimeOrderUpdateResult {
  const existingIndex = cachedOrders
    ? cachedOrders.findIndex((o) => o.id === nextRow.id)
    : -1;
  const existing =
    existingIndex >= 0 && cachedOrders
      ? cachedOrders[existingIndex]
      : undefined;

  const mergedOrder = existing
    ? mergeOrderWithRealtimeRow(existing, nextRow)
    : null;
  const filterCandidate: PosOrderLike = mergedOrder ?? nextRow;
  const isNextDraft = isUnpaidAppDraftOrder(filterCandidate);
  const isNextActive =
    !isNextDraft &&
    ACTIVE_ORDER_STATUSES.has(String(filterCandidate.status || ""));
  const shouldInclude = options.activeOnly ? isNextActive : !isNextDraft;

  if (!cachedOrders) {
    return {
      nextOrders: cachedOrders,
      needsRefetch: shouldInclude,
    };
  }

  if (!shouldInclude) {
    return {
      nextOrders: existing
        ? cachedOrders.filter((o) => o.id !== nextRow.id)
        : cachedOrders,
      needsRefetch: false,
    };
  }

  if (!existing || !mergedOrder) {
    return {
      nextOrders: cachedOrders,
      needsRefetch: true,
    };
  }

  const driverChanged =
    nextRow.driver_id !== undefined &&
    nextRow.driver_id !== existing.driver_id;
  const missingItems =
    !existing.order_items || existing.order_items.length === 0;

  const nextOrders: Order[] = cachedOrders.map((o, idx) =>
    idx === existingIndex ? mergedOrder : o,
  );

  return {
    nextOrders,
    needsRefetch: driverChanged || missingItems,
  };
}

/**
 * Patches an updated `order_items` row directly in cached orders (e.g. `is_completed` toggles
 * from Cocina) to avoid refetching the whole order list on every item check.
 */
export function applyRealtimeOrderItemUpdate(
  cachedOrders: Order[] | undefined,
  nextItem: RealtimeOrderItemRow,
): RealtimePatchResult {
  if (!cachedOrders || !nextItem.order_id) {
    return { nextOrders: cachedOrders, foundOrder: false };
  }

  const orderIndex = cachedOrders.findIndex((o) => o.id === nextItem.order_id);
  if (orderIndex < 0) {
    return { nextOrders: cachedOrders, foundOrder: false };
  }

  const targetOrder = cachedOrders[orderIndex];
  const itemIndex = (targetOrder.order_items ?? []).findIndex(
    (item) => item.id === nextItem.id,
  );
  if (itemIndex < 0) {
    return { nextOrders: cachedOrders, foundOrder: false };
  }

  const existingItem = targetOrder.order_items[itemIndex];
  if (
    nextItem.product_id &&
    existingItem.product_id !== nextItem.product_id
  ) {
    return { nextOrders: cachedOrders, foundOrder: false };
  }

  const patchedItem: OrderItem = {
    ...existingItem,
    ...(nextItem.is_completed !== undefined
      ? { is_completed: nextItem.is_completed }
      : {}),
    ...(nextItem.quantity !== undefined
      ? { quantity: nextItem.quantity }
      : {}),
    ...(nextItem.unit_price !== undefined
      ? { unit_price: nextItem.unit_price }
      : {}),
    ...(nextItem.subtotal !== undefined
      ? { subtotal: nextItem.subtotal }
      : {}),
    ...(nextItem.notes !== undefined ? { notes: nextItem.notes } : {}),
  };

  const nextItems = targetOrder.order_items.map((item, idx) =>
    idx === itemIndex ? patchedItem : item,
  );
  const nextOrders = cachedOrders.map((order, idx) =>
    idx === orderIndex ? { ...order, order_items: nextItems } : order,
  );

  return { nextOrders, foundOrder: true };
}

/**
 * Patches a `payments` change (INSERT/UPDATE/DELETE) directly onto the parent Order
 * in cache when present, eliminating redundant full-shift refetches.
 */
export function applyRealtimePaymentChange(
  cachedOrders: Order[] | undefined,
  paymentRow: RealtimePaymentRow,
  eventType: "INSERT" | "UPDATE" | "DELETE",
): RealtimePatchResult {
  if (!cachedOrders || !paymentRow.order_id) {
    return { nextOrders: cachedOrders, foundOrder: false };
  }

  const orderIndex = cachedOrders.findIndex(
    (o) => o.id === paymentRow.order_id,
  );
  if (orderIndex < 0) {
    return { nextOrders: cachedOrders, foundOrder: false };
  }

  const targetOrder = cachedOrders[orderIndex];
  const existingPayments = targetOrder.payments ?? [];
  let nextPayments: Payment[];

  if (eventType === "DELETE") {
    nextPayments = existingPayments.filter((p) => p.id !== paymentRow.id);
  } else {
    const existingIdx = existingPayments.findIndex((p) => p.id === paymentRow.id);
    if (existingIdx >= 0) {
      nextPayments = existingPayments.map((p, idx) =>
        idx === existingIdx ? ({ ...p, ...paymentRow } as Payment) : p,
      );
    } else {
      nextPayments = [...existingPayments, paymentRow as Payment];
    }
  }

  const nextOrders = cachedOrders.map((order, idx) =>
    idx === orderIndex ? { ...order, payments: nextPayments } : order,
  );

  return { nextOrders, foundOrder: true };
}
