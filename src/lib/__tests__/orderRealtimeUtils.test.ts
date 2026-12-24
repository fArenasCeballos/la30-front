import { describe, expect, it } from "vitest";
import {
  applyRealtimeOrderItemUpdate,
  applyRealtimeOrderUpdate,
  applyRealtimePaymentChange,
  getRealtimeReconnectDelayMs,
  shouldProcessStoreRealtimePayload,
} from "@/lib/orderRealtimeUtils";
import type { Order, Payment } from "@/types";

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "order-1",
    locator: "1234",
    status: "pendiente",
    is_paid: false,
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
        is_completed: false,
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

  describe("applyRealtimeOrderItemUpdate", () => {
    it("patches is_completed directly in memory without needing a refetch", () => {
      const existing = [makeOrder({ id: "order-1" })];
      const result = applyRealtimeOrderItemUpdate(existing, {
        id: "item-1",
        order_id: "order-1",
        product_id: "prod-1",
        is_completed: true,
      });

      expect(result.foundOrder).toBe(true);
      expect(result.nextOrders?.[0]?.order_items[0]?.is_completed).toBe(true);
    });

    it("returns foundOrder=false if the parent order or item is missing or product changed", () => {
      const existing = [makeOrder({ id: "order-1" })];

      expect(
        applyRealtimeOrderItemUpdate(existing, {
          id: "item-1",
          order_id: "order-unknown",
          is_completed: true,
        }).foundOrder,
      ).toBe(false);

      expect(
        applyRealtimeOrderItemUpdate(existing, {
          id: "item-1",
          order_id: "order-1",
          product_id: "prod-2",
          is_completed: true,
        }).foundOrder,
      ).toBe(false);
    });
  });

  describe("applyRealtimePaymentChange", () => {
    it("appends, updates, and deletes payments in cache when order is present", () => {
      const existing = [makeOrder({ id: "order-1", payments: [] })];

      const inserted = applyRealtimePaymentChange(
        existing,
        {
          id: "pay-1",
          order_id: "order-1",
          method: "efectivo",
          amount_total: 35000,
        } as Payment,
        "INSERT",
      );
      expect(inserted.foundOrder).toBe(true);
      expect(inserted.nextOrders?.[0]?.payments).toHaveLength(1);
      expect(inserted.nextOrders?.[0]?.payments?.[0]?.amount_total).toBe(35000);

      const updated = applyRealtimePaymentChange(
        inserted.nextOrders,
        {
          id: "pay-1",
          order_id: "order-1",
          amount_total: 40000,
        } as Payment,
        "UPDATE",
      );
      expect(updated.nextOrders?.[0]?.payments?.[0]?.amount_total).toBe(40000);

      const deleted = applyRealtimePaymentChange(
        updated.nextOrders,
        { id: "pay-1", order_id: "order-1" },
        "DELETE",
      );
      expect(deleted.nextOrders?.[0]?.payments).toHaveLength(0);
    });

    it("returns foundOrder=false when parent order is not in cache", () => {
      const existing = [makeOrder({ id: "order-1" })];
      const result = applyRealtimePaymentChange(
        existing,
        { id: "pay-1", order_id: "order-999", amount_total: 10000 },
        "INSERT",
      );
      expect(result.foundOrder).toBe(false);
    });
  });
});
