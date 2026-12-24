import { describe, it, expect } from "vitest";
import {
  filterPosVisibleOrders,
  getOrderPaidAmount,
  isAppOrder,
  isCashOnDeliveryAppOrder,
  isPayInStoreAppOrder,
  isPrepaidOrder,
  isUnpaidAppDraftOrder,
  isUnpaidAppOrder,
  isUnpaidCashOnDeliveryAppOrder,
  isUnpaidPayInStoreAppOrder,
} from "../orderUtils";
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

  it("hides unpaid mobile app checkout drafts in POS while preserving cancelled POS and paid app orders", () => {
    const unpaidAppDraft = makeBaseOrder({
      id: "draft-1",
      order_source: "app",
      status: "cancelado",
      is_prepaid: false,
      payments: [],
    });
    const paidThenCancelledApp = makeBaseOrder({
      id: "app-cancelled-paid",
      order_source: "app",
      status: "cancelado",
      is_prepaid: true,
    });
    const activeAppOrder = makeBaseOrder({
      id: "app-active",
      order_source: "app",
      status: "pendiente",
      is_prepaid: true,
    });
    const cancelledPosOrder = makeBaseOrder({
      id: "pos-cancelled",
      order_source: "pwa",
      app_customer_id: null,
      status: "cancelado",
      is_prepaid: false,
    });

    expect(isUnpaidAppDraftOrder(unpaidAppDraft)).toBe(true);
    expect(isUnpaidAppDraftOrder(paidThenCancelledApp)).toBe(false);
    expect(isUnpaidAppDraftOrder(activeAppOrder)).toBe(false);
    expect(isUnpaidAppDraftOrder(cancelledPosOrder)).toBe(false);

    const visible = filterPosVisibleOrders([
      unpaidAppDraft,
      paidThenCancelledApp,
      activeAppOrder,
      cancelledPosOrder,
    ]);
    expect(visible.map((o) => o.id)).toEqual([
      "app-cancelled-paid",
      "app-active",
      "pos-cancelled",
    ]);
  });

  it("identifies pay-in-store pickup app orders and tracks unpaid vs paid state", () => {
    const unpaidPickup = makeBaseOrder({
      id: "app-store-cash-1",
      order_source: "app",
      is_delivery: false,
      is_prepaid: false,
      app_payment_method: "efectivo_tienda",
      status: "listo",
      total: 42000,
      payments: [],
    });

    const paidPickup = makeBaseOrder({
      id: "app-store-cash-2",
      order_source: "app",
      is_delivery: false,
      is_prepaid: false,
      app_payment_method: "efectivo_tienda",
      status: "listo",
      total: 42000,
      payments: [
        {
          id: "pay-store-1",
          order_id: "app-store-cash-2",
          method: "mixto",
          amount_total: 42000,
          amount_received: 50000,
          amount_change: 8000,
          amount_efectivo: 22000,
          amount_tarjeta: 0,
          amount_nequi: 20000,
          processed_by: "cashier-1",
          created_at: "2026-12-22T15:00:00.000Z",
        },
      ] as Order["payments"],
    });

    const cancelledStoreCash = makeBaseOrder({
      id: "app-store-cash-cancelled",
      order_source: "app",
      is_delivery: false,
      is_prepaid: false,
      app_payment_method: "efectivo_tienda",
      status: "cancelado",
      total: 42000,
      payments: [],
    });

    expect(isPayInStoreAppOrder(unpaidPickup)).toBe(true);
    expect(isUnpaidPayInStoreAppOrder(unpaidPickup)).toBe(true);
    expect(getOrderPaidAmount(unpaidPickup)).toBe(0);

    expect(isPayInStoreAppOrder(paidPickup)).toBe(true);
    expect(isUnpaidPayInStoreAppOrder(paidPickup)).toBe(false);
    expect(getOrderPaidAmount(paidPickup)).toBe(42000);

    // A POS-cancelled pay-in-store app order must remain visible in reports & closings
    expect(isUnpaidAppDraftOrder(cancelledStoreCash)).toBe(false);
  });

  it("identifies cash-on-delivery app orders across pending, dispatched, paid, and cancelled states", () => {
    const unpaidCod = makeBaseOrder({
      id: "app-cod-unpaid",
      order_source: "app",
      is_delivery: true,
      is_dispatched: true,
      is_prepaid: false,
      app_payment_method: "efectivo_contraentrega",
      status: "listo",
      total: 48000,
      payments: [],
    });

    const paidCod = makeBaseOrder({
      id: "app-cod-paid",
      order_source: "app",
      is_delivery: true,
      is_dispatched: true,
      is_prepaid: false,
      app_payment_method: "efectivo_contraentrega",
      status: "entregado",
      total: 48000,
      payments: [
        {
          id: "pay-cod",
          order_id: "app-cod-paid",
          method: "efectivo",
          amount_total: 48000,
          amount_received: 50000,
          amount_change: 2000,
          amount_efectivo: 48000,
          amount_tarjeta: 0,
          amount_nequi: 0,
          processed_by: "cashier-1",
          created_at: "2026-12-24T13:00:00.000Z",
        },
      ] as Order["payments"],
    });

    const cancelledCod = makeBaseOrder({
      id: "app-cod-cancelled",
      order_source: "app",
      is_delivery: true,
      is_prepaid: false,
      app_payment_method: "efectivo_contraentrega",
      status: "cancelado",
      total: 48000,
      payments: [],
    });

    const wompiDraft = makeBaseOrder({
      id: "app-wompi-draft",
      order_source: "app",
      is_delivery: true,
      is_prepaid: false,
      app_payment_method: "wompi",
      status: "cancelado",
      total: 48000,
      payments: [],
    });

    expect(isCashOnDeliveryAppOrder(unpaidCod)).toBe(true);
    expect(isUnpaidCashOnDeliveryAppOrder(unpaidCod)).toBe(true);
    expect(isUnpaidAppOrder(unpaidCod)).toBe(true);
    expect(isUnpaidAppDraftOrder(unpaidCod)).toBe(false);
    expect(getOrderPaidAmount(unpaidCod)).toBe(0);

    expect(isCashOnDeliveryAppOrder(paidCod)).toBe(true);
    expect(isUnpaidCashOnDeliveryAppOrder(paidCod)).toBe(false);
    expect(isUnpaidAppOrder(paidCod)).toBe(false);
    expect(getOrderPaidAmount(paidCod)).toBe(48000);

    // Cancelled cash-on-delivery orders stay visible (never dropped as Wompi drafts)
    expect(isUnpaidAppDraftOrder(cancelledCod)).toBe(false);
    expect(isUnpaidAppDraftOrder(wompiDraft)).toBe(true);

    // Unpaid contraentrega orders enter POS Domicilios immediately, while unpaid Wompi drafts wait for webhook
    const visible = filterPosVisibleOrders([unpaidCod, wompiDraft]);
    expect(visible.map((o) => o.id)).toEqual(["app-cod-unpaid"]);
  });
});
