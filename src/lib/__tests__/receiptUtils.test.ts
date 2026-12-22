import { describe, it, expect } from "vitest";
import {
  extractFirstName,
  buildCustomerReceiptHTML,
  buildKitchenReceiptHTML,
} from "../receiptUtils";
import type { Order } from "@/types";

describe("receiptUtils", () => {
  describe("extractFirstName", () => {
    it("should return only the first name when given full or compound names", () => {
      expect(extractFirstName("Carlos")).toBe("Carlos");
      expect(extractFirstName("Carlos Alberto")).toBe("Carlos");
      expect(extractFirstName("JUAN MANUEL")).toBe("JUAN");
      expect(extractFirstName("  Andres  Felipe  ")).toBe("Andres");
      expect(extractFirstName("Maria-Jose Gomez")).toBe("Maria-Jose");
    });

    it("should return empty string for falsy/empty values", () => {
      expect(extractFirstName("")).toBe("");
      expect(extractFirstName(null)).toBe("");
      expect(extractFirstName(undefined)).toBe("");
      expect(extractFirstName("   ")).toBe("");
    });
  });

  describe("buildCustomerReceiptHTML with delivery driver", () => {
    const baseDeliveryOrder: Order = {
      id: "order-123",
      locator: "D-A01",
      ticket_number: "0001",
      status: "pendiente",
      total: 35000,
      total_amount: 35000,
      is_delivery: true,
      delivery_name: "Pepito Perez",
      delivery_address: "Calle 10 # 20-30",
      delivery_phone: "3001234567",
      delivery_fee: 5000,
      driver_id: "driver-1",
      created_at: "2026-08-26T20:00:00.000Z",
      updated_at: "2026-08-26T20:00:00.000Z",
      user_id: "user-1",
      store_id: "store-1",
      notes: null,
      order_items: [],
      profiles: null,
      delivery_drivers: {
        id: "driver-1",
        first_name: "Santiago Alejandro",
        last_name: "Rodriguez",
      },
      is_dispatched: false,
      siigo_invoice_id: null,
      siigo_invoice_number: null,
      is_paid: false,
    };

    it("should render only the first name of the delivery driver in receipt", () => {
      const html = buildCustomerReceiptHTML({
        order: baseDeliveryOrder,
        cajeroName: "Cajero Test",
      });

      expect(html).toContain("Domiciliario:");
      expect(html).toContain("SANTIAGO");
      expect(html).not.toContain("SANTIAGO ALEJANDRO");
    });

    it("should prioritize driverName passed explicitly in ReceiptData", () => {
      const html = buildCustomerReceiptHTML({
        order: baseDeliveryOrder,
        cajeroName: "Cajero Test",
        driverName: "Mateo Fernando",
      });

      expect(html).toContain("Domiciliario:");
      expect(html).toContain("MATEO");
      expect(html).not.toContain("SANTIAGO");
    });

    it("should not render Domiciliario if not a delivery or no driver", () => {
      const mesaOrder: Order = {
        ...baseDeliveryOrder,
        is_delivery: false,
        delivery_drivers: null,
      };

      const html = buildCustomerReceiptHTML({
        order: mesaOrder,
        cajeroName: "Cajero Test",
      });

      expect(html).not.toContain("Domiciliario:");
    });

    it("should render impoconsumo 8% breakdown correctly for an order", () => {
      const singleProductOrder: Order = {
        ...baseDeliveryOrder,
        is_delivery: false,
        delivery_fee: 0,
        total: 19000,
        total_amount: 19000,
        order_items: [
          {
            id: "item-perro",
            order_id: "order-123",
            product_id: "p-perro",
            quantity: 1,
            unit_price: 19000,
            subtotal: 19000,
            notes: null,
            customizations: null,
            extras: null,
            is_completed: false,
            created_at: "2026-08-26T20:00:00.000Z",
            choices: {},
            products: {
              id: "p-perro",
              name: "Perro Sencillo",
              price: 19000,
              available: true,
              category_id: "cat-perros",
              description: null,
              image_url: null,
              sort_order: 1,
              store_ids: ["store-1"],
              created_at: "2026-08-26T20:00:00.000Z",
              siigo_code: "101",
              categories: {
                id: "cat-perros",
                name: "Perros",
                label: "Perros",
                icon: "hotdog",
                description: null,
                is_active: true,
                store_ids: ["store-1"],
                sort_order: 1,
                created_at: "2026-08-26T20:00:00.000Z",
                is_available_app: false,
              },
              is_available_app: true,
            },
          },
        ],
      };

      const html = buildCustomerReceiptHTML({
        order: singleProductOrder,
        cajeroName: "Cajero Test",
      });

      // Validar bloque de Impuestos
      expect(html).toContain("IMPUESTOS");
      expect(html).toContain("17.592,59"); // Base gravable
      expect(html).toContain("1.407,41"); // Impoconsumo 8%
      expect(html).toContain("A = Impoconsumo 8%");

      // Validar totales
      expect(html).toContain("Total Bruto");
      expect(html).toContain("Subtotal");
      expect(html).toContain("Impoconsumo 8%");
      expect(html).toContain("Total a Pagar");
    });

    it("should render logo, company name, NIT and corporate name on customer receipt", () => {
      const html = buildCustomerReceiptHTML({
        order: baseDeliveryOrder,
        cajeroName: "Cajero Test",
      });

      expect(html).toContain("data:image/jpeg;base64,");
      expect(html).toContain("LA 30 PERROS Y HAMBURGUESAS");
      expect(html).toContain("NIT: 901857721-9");
      expect(html).toContain("CARMONA MADRID COMPANY S.A.S.");
    });
  });

  describe("buildKitchenReceiptHTML with delivery order", () => {
    const baseDeliveryOrder: Order = {
      id: "order-123",
      locator: "D-A01",
      ticket_number: "0001",
      status: "pendiente",
      total: 35000,
      total_amount: 35000,
      is_delivery: true,
      delivery_name: "Pepito Perez",
      delivery_address: "Calle 10 # 20-30",
      delivery_phone: "3001234567",
      delivery_fee: 5000,
      driver_id: "driver-1",
      created_at: "2026-08-26T20:00:00.000Z",
      updated_at: "2026-08-26T20:00:00.000Z",
      user_id: "user-1",
      store_id: "store-1",
      notes: null,
      order_items: [],
      profiles: null,
      delivery_drivers: {
        id: "driver-1",
        first_name: "Santiago Alejandro",
        last_name: "Rodriguez",
      },
      is_dispatched: false,
      siigo_invoice_id: null,
      siigo_invoice_number: null,
      is_paid: false,
    };

    it("should organize multiple categories in a single kitchen receipt", () => {
      const orderWithMultipleCategories: Order = {
        ...baseDeliveryOrder,
        order_items: [
          {
            id: "item-1",
            order_id: "order-123",
            product_id: "p-1",
            quantity: 2,
            unit_price: 10000,
            subtotal: 20000,
            notes: null,
            customizations: null,
            extras: null,
            is_completed: false,
            created_at: "2026-08-26T20:00:00.000Z",
            choices: {},
            products: {
              id: "p-1",
              name: "Hamburguesa Doble",
              price: 10000,
              available: true,
              category_id: "cat-1",
              description: null,
              image_url: null,
              sort_order: 1,
              store_ids: ["store-1"],
              created_at: "2026-08-26T20:00:00.000Z",
              siigo_code: null,
              categories: {
                id: "cat-1",
                name: "Hamburguesas",
                label: "Hamburguesas",
                icon: "burger",
                description: null,
                is_active: true,
                store_ids: ["store-1"],
                sort_order: 1,
                created_at: "2026-08-26T20:00:00.000Z",
                is_available_app: false,
              },
              is_available_app: false,
            },
          },
          {
            id: "item-2",
            order_id: "order-123",
            product_id: "p-2",
            quantity: 1,
            unit_price: 5000,
            subtotal: 5000,
            notes: null,
            customizations: null,
            extras: null,
            is_completed: false,
            created_at: "2026-08-26T20:00:00.000Z",
            choices: {},
            products: {
              id: "p-2",
              name: "Papas Fritas",
              price: 5000,
              available: true,
              category_id: "cat-2",
              description: null,
              image_url: null,
              sort_order: 2,
              store_ids: ["store-1"],
              created_at: "2026-08-26T20:00:00.000Z",
              siigo_code: null,
              categories: {
                id: "cat-2",
                name: "Acompañamientos",
                label: "Acompañamientos",
                icon: "fries",
                description: null,
                is_active: true,
                store_ids: ["store-1"],
                sort_order: 2,
                created_at: "2026-08-26T20:00:00.000Z",
                is_available_app: false,
              },
              is_available_app: false,
            },
          },
        ],
      };

      const html = buildKitchenReceiptHTML({
        order: orderWithMultipleCategories,
        cajeroName: "Cajero Test",
      });

      expect(html).toContain("Hamburguesas");
      expect(html).toContain("Acompañamientos");
      expect(html).toContain("HAMBURGUESA DOBLE");
      expect(html).toContain("PAPAS FRITAS");
    });

    it("should render kitchen ticket for internal consumption correctly", () => {
      const internalOrder: Order = {
        id: "int-123",
        locator: "Andres Felipe Arenas",
        ticket_number: "INT-1234",
        status: "confirmado",
        total: 15000,
        total_amount: 15000,
        is_delivery: false,
        delivery_name: null,
        delivery_address: null,
        delivery_phone: null,
        delivery_fee: 0,
        driver_id: null,
        created_at: "2026-10-02T20:00:00.000Z",
        updated_at: "2026-10-02T20:00:00.000Z",
        user_id: "user-1",
        store_id: "store-1",
        notes: "Sin cebolla",
        order_items: [
          {
            id: "item-1",
            order_id: "int-123",
            product_id: "p-1",
            quantity: 1,
            unit_price: 15000,
            subtotal: 15000,
            notes: "Obs: Sin cebolla",
            choices: {},
            customizations: null,
            extras: null,
            is_completed: false,
            created_at: "2026-10-02T20:00:00.000Z",
            products: {
              id: "p-1",
              name: "Hamburguesa Sencilla",
              description: null,
              price: 15000,
              available: true,
              is_available_app: true,
              siigo_code: null,
              category_id: "cat-1",
              store_ids: ["store-1"],
              image_url: null,
              sort_order: 1,
              created_at: "2026-10-02T20:00:00.000Z",
              categories: {
                id: "cat-1",
                name: "Hamburguesas",
                label: "Hamburguesas",
                icon: "burger",
                description: null,
                is_active: true,
                store_ids: ["store-1"],
                sort_order: 1,
                created_at: "2026-10-02T20:00:00.000Z",
                is_available_app: false,
              },
            },
          },
        ],
        profiles: null,
        is_paid: true,
        is_internal_consumption: true,
        consumer_type: "employee",
        is_dispatched: false,
        siigo_invoice_id: null,
        siigo_invoice_number: null,
      };

      const html = buildKitchenReceiptHTML({
        order: internalOrder,
        cajeroName: "Cajero Test",
      });

      expect(html).toContain("CONSUMO INTERNO");
      expect(html).toContain("Beneficiario:");
      expect(html).toContain("Andres Felipe Arenas");
      expect(html).toContain("EMPLEADO");
      expect(html).toContain("kitchen-locator-internal");
      expect(html).toContain("HAMBURGUESA SENCILLA");
      expect(html).toContain("OBS:</strong> Sin cebolla");
      expect(html).toContain("INT-1234");
    });

    it("prints NO PAGADO - COBRAR EN TIENDA on pickup tickets when pay-in-store is pending", () => {
      const pickupUnpaidOrder: Order = {
        id: "pickup-unpaid-1",
        locator: "8842",
        ticket_number: "99",
        status: "en_preparacion",
        total: 32000,
        total_amount: 32000,
        is_delivery: false,
        delivery_name: "Laura Gómez",
        delivery_address: null,
        delivery_phone: "3115551234",
        delivery_fee: 0,
        driver_id: null,
        created_at: "2026-12-22T15:00:00.000Z",
        updated_at: "2026-12-22T15:00:00.000Z",
        user_id: "user-1",
        store_id: "store-1",
        notes: null,
        order_source: "app",
        app_payment_method: "efectivo_tienda",
        is_prepaid: false,
        order_items: [
          {
            id: "item-pickup-1",
            order_id: "pickup-unpaid-1",
            product_id: "p-1",
            quantity: 1,
            unit_price: 32000,
            subtotal: 32000,
            notes: null,
            choices: {},
            customizations: null,
            extras: null,
            is_completed: false,
            created_at: "2026-12-22T15:00:00.000Z",
            products: {
              id: "p-1",
              name: "Perro Especial",
              description: null,
              price: 32000,
              available: true,
              is_available_app: true,
              siigo_code: null,
              category_id: "cat-1",
              store_ids: ["store-1"],
              image_url: null,
              sort_order: 1,
              created_at: "2026-12-22T15:00:00.000Z",
              categories: {
                id: "cat-1",
                name: "Perros",
                label: "Perros",
                icon: "hotdog",
                description: null,
                is_active: true,
                store_ids: ["store-1"],
                sort_order: 1,
                created_at: "2026-12-22T15:00:00.000Z",
                is_available_app: true,
              },
            },
          },
        ],
        profiles: null,
        payments: [],
        is_paid: false,
        is_dispatched: false,
        siigo_invoice_id: null,
        siigo_invoice_number: null,
      };

      const kitchenHtml = buildKitchenReceiptHTML({
        order: pickupUnpaidOrder,
        cajeroName: "Cajero Test",
      });
      expect(kitchenHtml).toContain("NO PAGADO - COBRAR EN TIENDA");
      expect(kitchenHtml).not.toContain("100% PAGADO WOMPI");

      const customerUnpaidHtml = buildCustomerReceiptHTML({
        order: pickupUnpaidOrder,
        cajeroName: "Cajero Test",
      });
      expect(customerUnpaidHtml).toContain("PENDIENTE DE PAGO");
      expect(customerUnpaidHtml).toContain("COBRAR AL CLIENTE EN TIENDA");
    });
  });
});
