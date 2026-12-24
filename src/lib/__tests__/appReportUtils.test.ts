import { describe, it, expect } from "vitest";
import {
  buildEngagingHighlights,
  computeFinancialShares,
  filterAppCustomers,
  formatAppCurrency,
  formatPaymentChannelInfo,
  formatWompiMethodLabel,
  isMassiveDateRange,
  normalizeAppOrdersDetailResponse,
  normalizeAppReporteriaStats,
  type AppCustomerStat,
} from "../appReportUtils";

describe("appReportUtils", () => {
  it("normalizes Wompi decimals, top_combos, and missing arrays safely", () => {
    const normalized = normalizeAppReporteriaStats({
      summary: {
        total_orders_valid: "3",
        completed_orders: 3,
        total_revenue: "415500",
        valid_sales_total: 415500,
        items_sold: 17,
      },
      financial: {
        wompi_orders_count: 1,
        wompi_gross_total: 175000,
        wompi_fee_total: "5337.5",
        wompi_vat_total: 1014.12,
        wompi_deducted_total: 6351.62,
        wompi_net_total: 168648.38,
        cash_delivery_orders_count: 1,
        cash_delivery_ordered_total: 52000,
        wompi_by_method: null,
      },
      top_combos: [
        {
          combo_label: "2x Arepa Burger + 1x Ranchero",
          times_ordered: 4,
          total_revenue: 160000,
          avg_order_value: 40000,
          unique_customers: 3,
        },
      ],
    });

    expect(normalized.summary.total_orders_valid).toBe(3);
    expect(normalized.summary.valid_sales_total).toBe(415500);
    expect(normalized.financial.wompi_fee_total).toBeCloseTo(5337.5, 2);
    expect(normalized.financial.wompi_vat_total).toBeCloseTo(1014.12, 2);
    expect(normalized.financial.wompi_net_total).toBeCloseTo(168648.38, 2);
    expect(normalized.financial.cash_delivery_ordered_total).toBe(52000);
    expect(normalized.financial.wompi_by_method).toEqual([]);
    expect(normalized.top_combos).toHaveLength(1);
    expect(normalized.top_combos[0].times_ordered).toBe(4);
  });

  it("normalizes paged app order details with fallback defaults", () => {
    const res = normalizeAppOrdersDetailResponse({
      total_count: 1,
      orders: [
        {
          id: "ord-app-1",
          ticket_number: 35318,
          locator: "2619",
          status: "entregado",
          total: 175000,
          effective_payment_channel: "wompi",
          wompi_method: "NEQUI",
          wompi_deducted: 6351.62,
          wompi_net: 168648.38,
          items: [
            {
              id: "oi-1",
              product_name: "Perro Sencillo",
              quantity: 2,
              unit_price: 19000,
              subtotal: 38000,
            },
          ],
        },
      ],
    });

    expect(res.total_count).toBe(1);
    expect(res.orders[0].effective_payment_channel).toBe("wompi");
    expect(res.orders[0].wompi_net).toBeCloseTo(168648.38, 2);
    expect(res.orders[0].items[0].product_name).toBe("Perro Sencillo");
  });

  it("detects massive date ranges strictly over 72 hours", () => {
    expect(
      isMassiveDateRange("2026-12-20T17:00:00.000Z", "2026-12-21T16:59:59.000Z"),
    ).toBe(false);
    expect(
      isMassiveDateRange("2026-12-18T17:00:00.000Z", "2026-12-20T17:00:00.000Z"),
    ).toBe(false);
    expect(
      isMassiveDateRange("2026-12-01T17:00:00.000Z", "2026-12-23T16:59:59.000Z"),
    ).toBe(true);
  });

  it("filters app customers by segment and search query", () => {
    const customers: AppCustomerStat[] = [
      {
        id: "c1",
        first_name: "Valentín",
        last_name: "Campos",
        full_name: "Valentín Campos",
        phone: "+573006213094",
        email: "pablo-050@hotmail.com",
        is_verified: true,
        created_at: "2026-12-14T04:06:04.000Z",
        addresses_count: 1,
        period_orders: 2,
        period_delivered: 2,
        period_spent: 240500,
        period_delivered_spent: 240500,
        period_wompi_spent: 0,
        period_cash_spent: 0,
        period_other_spent: 240500,
        period_discount: 0,
        period_delivery_fees: 10000,
        period_delivery_count: 2,
        period_pickup_count: 0,
        period_abandoned_count: 1,
        lifetime_orders: 2,
        lifetime_spent: 240500,
        last_order_at: "2026-12-20T01:55:54.000Z",
      },
      {
        id: "c2",
        first_name: "Maria",
        last_name: "Bolaños",
        full_name: "Maria Bolaños",
        phone: "+573244566390",
        email: "maria@example.com",
        is_verified: false,
        created_at: "2026-12-21T15:59:07.000Z",
        addresses_count: 0,
        period_orders: 0,
        period_delivered: 0,
        period_spent: 0,
        period_delivered_spent: 0,
        period_wompi_spent: 0,
        period_cash_spent: 0,
        period_other_spent: 0,
        period_discount: 0,
        period_delivery_fees: 0,
        period_delivery_count: 0,
        period_pickup_count: 0,
        period_abandoned_count: 0,
        lifetime_orders: 0,
        lifetime_spent: 0,
        last_order_at: null,
      },
    ];

    const startIso = "2026-12-18T00:00:00.000Z";
    const endIso = "2026-12-23T23:59:59.000Z";

    expect(filterAppCustomers(customers, "", "all", startIso, endIso)).toHaveLength(2);
    expect(filterAppCustomers(customers, "", "repeat_buyers", startIso, endIso)).toHaveLength(1);
    expect(filterAppCustomers(customers, "", "no_orders", startIso, endIso)).toHaveLength(1);
    expect(filterAppCustomers(customers, "", "verified", startIso, endIso)).toHaveLength(1);
    expect(filterAppCustomers(customers, "", "registered_in_period", startIso, endIso)[0].id).toBe(
      "c2",
    );
    expect(filterAppCustomers(customers, "3006213094", "all", startIso, endIso)[0].id).toBe("c1");
  });

  it("computes Wompi deduction rate and cash/online channel percentages", () => {
    const stats = normalizeAppReporteriaStats({
      financial: {
        wompi_gross_total: 200000,
        wompi_deducted_total: 7000,
        wompi_net_total: 193000,
        cash_store_ordered_total: 100000,
        cash_delivery_ordered_total: 100000,
        pos_legacy_total: 0,
        other_app_total: 0,
      },
    });

    const shares = computeFinancialShares(stats.financial);
    expect(shares.wompiFeeRatePct).toBe(3.5);
    expect(shares.totalAppCollected).toBe(400000);
    expect(shares.wompiSharePct).toBe(50);
    expect(shares.cashSharePct).toBe(50);
  });

  it("formats currency, payment channels, Wompi methods, and highlights", () => {
    expect(formatPaymentChannelInfo("efectivo_contraentrega").label).toBe(
      "Efectivo Contraentrega",
    );
    expect(formatWompiMethodLabel("NEQUI")).toBe("Nequi");
    expect(formatAppCurrency(5337.5, true)).toContain("5.337");

    const stats = normalizeAppReporteriaStats({
      financial: {
        wompi_gross_total: 175000,
        wompi_deducted_total: 6351.62,
        wompi_net_total: 168648.38,
      },
      customers_summary: {
        total_registered: 9,
        new_in_period: 5,
        active_buyers_in_period: 2,
      },
      customers: [
        {
          id: "c1",
          full_name: "Andres Arenas",
          period_orders: 3,
          period_spent: 175000,
        },
      ],
      top_products: [
        {
          product_id: "p1",
          product_name: "Perro Sencillo",
          units_sold: 10,
          revenue: 190000,
        },
      ],
    });

    const highlights = buildEngagingHighlights(stats);
    expect(highlights).toHaveLength(4);
    expect(highlights.map((h) => h.id)).toEqual([
      "top-buyer",
      "top-product",
      "wompi-net",
      "registered",
    ]);
  });
});
