import { describe, expect, it } from "vitest";
import {
  applyRealtimeOrderUpdate,
  getRealtimeReconnectDelayMs,
  shouldProcessStoreRealtimePayload,
} from "@/lib/orderRealtimeUtils";
import type { Order } from "@/types";

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "order-1",
    locator: "1234",
    status: "pendiente",
    total: 35000,
    total_amount: 35000,
    notes: null,
    created_by: "user-1",
    store_id: "store-restaurante",
    created_at: "2026-12-23T19:00:00.000Z",
    updated_at: "2026-12-23T19:00:00.000Z",
    order_items: [
      {
        id: "item-1",
        order_id: "order-1",
        product_id: "prod-1",
        quantity: 1,
        unit_price: 35000,
        subtotal: 35000,
        notes: null,
        customizations: null,
        extras: null,
        created_at: "2026-12-23T19:00:00.000Z",
      } as Order["order_items"][number],
    ],
    ...overrides,
  } as Order;
}

describe("orderRealtimeUtils", () => {
  describe("shouldProcessStoreRealtimePayload", () => {
    it("processes any payload when currentStoreId is not set", () => {
      expect(
        shouldProcessStoreRealtimePayload(null, { store_id: "store-a" }, null),
      ).toBe(true);
      expect(
        shouldProcessStoreRealtimePayload(
          undefined,
          { store_id: "store-a" },
          null,
        ),
      ).toBe(true);
    });

    it("processes payload when payload has no store_id metadata (e.g. DELETE)", () => {
      expect(
        shouldProcessStoreRealtimePayload("store-a", {}, { store_id: null }),
      ).toBe(true);
    });

    it("filters out payloads from a different store and accepts matching store", () => {
      expect(
        shouldProcessStoreRealtimePayload(
          "store-a",
          { store_id: "store-b" },
          null,
        ),
      ).toBe(false);
      expect(
        shouldProcessStoreRealtimePayload(
          "store-a",
          null,
          { store_id: "store-b" },
        ),
      ).toBe(false);
      expect(
        shouldProcessStoreRealtimePayload(
          "store-a",
          { store_id: "store-a" },
          null,
        ),
      ).toBe(true);
    });
  });

  describe("getRealtimeReconnectDelayMs", () => {
    it("uses bounded exponential backoff from 1.5s up to 15s", () => {
      expect(getRealtimeReconnectDelayMs(-1)).toBe(1500);
      expect(getRealtimeReconnectDelayMs(0)).toBe(1500);
      expect(getRealtimeReconnectDelayMs(1)).toBe(3000);
      expect(getRealtimeReconnectDelayMs(2)).toBe(6000);
      expect(getRealtimeReconnectDelayMs(3)).toBe(12000);
      expect(getRealtimeReconnectDelayMs(4)).toBe(15000);
      expect(getRealtimeReconnectDelayMs(10)).toBe(15000);
    });
  });

  describe("applyRealtimeOrderUpdate", () => {
    it("requests refetch when cache is undefined and updated order should be shown", () => {
      const result = applyRealtimeOrderUpdate(
        undefined,
        { id: "order-1", status: "pendiente" },
        { activeOnly: true },
      );

      expect(result.nextOrders).toBeUndefined();
      expect(result.needsRefetch).toBe(true);
    });

    it("ignores undefined cache when updated row is an unpaid app Wompi draft", () => {
      const result = applyRealtimeOrderUpdate(
        undefined,
        {
          id: "order-draft",
          status: "cancelado",
          order_source: "app",
          app_payment_method: "wompi",
          is_prepaid: false,
        },
        { activeOnly: false },
      );

      expect(result.nextOrders).toBeUndefined();
      expect(result.needsRefetch).toBe(false);
    });

    it("requests refetch when an unpaid app draft activates into pendiente after Wompi approval", () => {
      const existing = [makeOrder({ id: "order-other" })];
      const result = applyRealtimeOrderUpdate(
        existing,
        {
          id: "order-app-1",
          status: "pendiente",
          order_source: "app",
          app_payment_method: "wompi",
          is_prepaid: true,
        },
        { activeOnly: true },
      );

      expect(result.needsRefetch).toBe(true);
      expect(result.nextOrders).toBe(existing);
    });

    it("removes completed orders from active-orders without refetching", () => {
      const existing = [makeOrder({ id: "order-1", status: "listo" })];
      const result = applyRealtimeOrderUpdate(
        existing,
        { id: "order-1", status: "entregado" },
        { activeOnly: true },
      );

      expect(result.needsRefetch).toBe(false);
      expect(result.nextOrders).toEqual([]);
    });

    it("merges status/delivery updates cleanly when order exists with items", () => {
      const existing = [
        makeOrder({
          id: "order-1",
          status: "pendiente",
          driver_id: null,
        }),
      ];
      const result = applyRealtimeOrderUpdate(
        existing,
        {
          id: "order-1",
          status: "confirmado",
          is_delivery: true,
          delivery_name: "Ana",
        },
        { activeOnly: true },
      );

      expect(result.needsRefetch).toBe(false);
      expect(result.nextOrders?.[0]?.status).toBe("confirmado");
      expect(result.nextOrders?.[0]?.delivery_name).toBe("Ana");
      expect(result.nextOrders?.[0]?.order_items).toHaveLength(1);
    });

    it("requests refetch when driver_id changes on an existing order", () => {
      const existing = [makeOrder({ id: "order-1", driver_id: null })];
      const result = applyRealtimeOrderUpdate(
        existing,
        { id: "order-1", driver_id: "driver-99" },
        { activeOnly: true },
      );

      expect(result.needsRefetch).toBe(true);
      expect(result.nextOrders?.[0]?.driver_id).toBe("driver-99");
    });

    it("removes unpaid Wompi drafts from orders list if reverted to unpaid cancelado", () => {
      const existing = [makeOrder({ id: "order-1", status: "pendiente" })];
      const result = applyRealtimeOrderUpdate(
        existing,
        {
          id: "order-1",
          status: "cancelado",
          order_source: "app",
          app_payment_method: "wompi",
          is_prepaid: false,
        },
        { activeOnly: false },
      );

      expect(result.needsRefetch).toBe(false);
      expect(result.nextOrders).toEqual([]);
    });
  });
});
