import { isUnpaidAppDraftOrder, type PosOrderLike } from "@/lib/orderUtils";
import type { Order } from "@/types";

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

export interface StoreScopedPayload {
  store_id?: string | null;
}

export type RealtimeOrderRow = Partial<Order> & {
  id: string;
  status?: string;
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
    existingIndex >= 0 && cachedOrders ? cachedOrders[existingIndex] : undefined;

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
