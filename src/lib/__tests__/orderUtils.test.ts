import { describe, it, expect } from "vitest";
import { isAppOrder, isPrepaidOrder } from "../orderUtils";
import type { Order } from "@/types";

function makeBaseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "order-1",
    locator: "4821",
    ticket_number: "1",
    status: "pendiente",
    total: 30000,
    is_delivery: true,
    delivery_name: "Cliente Prueba",
    delivery_address: "Cra 15 # 12-30",
    delivery_phone: "3001234567",
    delivery_fee: 5000,
    driver_id: null,
    created_at: "2026-12-14T20:00:00.000Z",
    updated_at: "2026-12-14T20:00:00.000Z",
    user_id: null,
    store_id: "store-1",
    notes: null,
    order_items: [],
    profiles: null,
    is_dispatched: false,
    siigo_invoice_id: null,
    siigo_invoice_number: null,
    is_paid: false,
    is_prepaid: false,
    order_source: "app",
    ...overrides,
  };
}

describe("orderUtils", () => {
  it("identifies mobile app orders correctly", () => {
    expect(isAppOrder(makeBaseOrder({ order_source: "app" }))).toBe(true);
    expect(
      isAppOrder(makeBaseOrder({ order_source: "pwa", is_prepaid: false })),
    ).toBe(false);
  });

  it("never marks an unpaid app order (is_prepaid=false) as prepaid", () => {
    const unpaidAppOrder = makeBaseOrder({
      order_source: "app",
      is_prepaid: false,
    });
    expect(isPrepaidOrder(unpaidAppOrder)).toBe(false);
  });

  it("marks app orders with is_prepaid=true or Wompi payment as prepaid", () => {
    expect(
      isPrepaidOrder(makeBaseOrder({ order_source: "app", is_prepaid: true })),
    ).toBe(true);
    expect(
      isPrepaidOrder(
        makeBaseOrder({
          order_source: "app",
          is_prepaid: undefined,
          payments: [
            {
              id: "pay-1",
              order_id: "order-1",
              method: "wompi" as unknown as Order["payment_method"] & string,
              amount_total: 30000,
              amount_received: 30000,
              amount_change: 0,
              amount_efectivo: 0,
              amount_tarjeta: 0,
              amount_nequi: 0,
              processed_by: "sys",
              created_at: "2026-12-14T20:00:00.000Z",
            },
          ] as Order["payments"],
        }),
      ),
    ).toBe(true);
  });
});
