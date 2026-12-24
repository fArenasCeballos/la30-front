import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import {
  formatPaymentChannelInfo,
  formatWompiMethodLabel,
  type AppOrderDetail,
  type AppReporteriaStats,
} from "./appReportUtils";

export interface AppExcelExportParams {
  stats: AppReporteriaStats;
  orders: AppOrderDetail[];
  periodLabel: string;
  storeName: string;
  onStageChange?: (stageLabel: string, percent: number) => void;
}

const SOFT_HEADER_FILL: ExcelJS.FillPattern = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFEFF6FF" }, // Soft sky-50
};

const SOFT_SECTION_FILL: ExcelJS.FillPattern = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF0FDFA" }, // Soft teal-50
};

const BORDER_THIN: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFE2E8F0" } },
  left: { style: "thin", color: { argb: "FFE2E8F0" } },
  bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
  right: { style: "thin", color: { argb: "FFE2E8F0" } },
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FF1E293B" }, size: 10 };
    cell.fill = SOFT_HEADER_FILL;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: "middle", horizontal: "left" };
  });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function exportAppReportToExcel({
  stats,
  orders,
  periodLabel,
  storeName,
  onStageChange,
}: AppExcelExportParams): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "LA30 POS · Módulo App Móvil";
  wb.created = new Date();

  onStageChange?.("Construyendo hoja Resumen Ejecutivo & Wompi...", 62);

  // =========================================================================
  // HOJA 1: RESUMEN EJECUTIVO, WOMPI Y EFECTIVO
  // =========================================================================
  const wsSummary = wb.addWorksheet("Resumen App y Wompi");
  wsSummary.views = [{ state: "frozen", ySplit: 4 }];
  wsSummary.columns = [
    { key: "concept", width: 42 },
    { key: "value", width: 24 },
    { key: "extra", width: 40 },
  ];

  wsSummary.addRow(["REPORTE EXCLUSIVO APP MÓVIL — LA30 BURGER"]);
  wsSummary.getRow(1).font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  wsSummary.addRow([`Sede / Alcance: ${storeName}`, `Período: ${periodLabel}`]);
  wsSummary.addRow([`Generado: ${new Date().toLocaleString("es-CO", { timeZone: "America/Bogota" })}`]);

  const titleRowSummary = wsSummary.addRow(["Indicador Clave", "Valor", "Observación / Desglose"]);
  styleHeaderRow(titleRowSummary);

  const summaryRows: Array<[string, number, string, string]> = [
    ["Ventas App Entregadas", stats.summary.total_revenue, `${stats.summary.completed_orders} pedidos completados`, '"$#,##0"'],
    ["Ventas App Válidas (Incluye Activos)", stats.summary.valid_sales_total, `${stats.summary.total_orders_valid - stats.summary.cancelled_orders} pedidos no cancelados`, '"$#,##0"'],
    ["Pedidos Activos en Curso", stats.summary.active_orders, `Pipeline por ${stats.summary.active_pipeline_revenue.toLocaleString("es-CO")} COP`, "0"],
    ["Ticket Promedio App", stats.summary.avg_ticket, `${stats.summary.items_sold} productos vendidos`, '"$#,##0"'],
    ["Domicilios App", stats.summary.delivery_revenue, `${stats.summary.delivery_orders_count} entregas · Fletes ${stats.summary.delivery_fees_total.toLocaleString("es-CO")}`, '"$#,##0"'],
    ["Recoger en Tienda App", stats.summary.pickup_revenue, `${stats.summary.pickup_orders_count} pedidos Pickup`, '"$#,##0"'],
    ["Descuentos por Cupones", stats.summary.coupon_discount_total, `${stats.summary.coupon_orders_count} pedidos con cupón`, '"$#,##0"'],
    ["Intentos Wompi Abandonados", stats.summary.abandoned_wompi_amount, `${stats.summary.abandoned_wompi_count} borradores expirados (no sumados a ventas)`, '"$#,##0"'],
    ["Cuentas App Registradas Totales", stats.customers_summary.total_registered, `${stats.customers_summary.verified_registered} verificadas · ${stats.customers_summary.new_in_period} nuevas en período`, "0"],
    ["Compradores Activos del Período", stats.customers_summary.active_buyers_in_period, `${stats.customers_summary.repeat_buyers_in_period} compradores recurrentes (2+ pedidos)`, "0"],
    ["Wompi Bruto Aprobado", stats.financial.wompi_gross_total, `${stats.financial.wompi_orders_count} pedidos pagados por Wompi`, '"$#,##0"'],
    ["Wompi Comisión Pasarela", stats.financial.wompi_fee_total, "TRANSACTION_FEE cobrado por Wompi", '"$#,##0.00"'],
    ["Wompi IVA sobre Comisión", stats.financial.wompi_vat_total, "TRANSACTION_FEE_VAT (19%)", '"$#,##0.00"'],
    ["Total Descontado por Wompi", stats.financial.wompi_deducted_total, "Comisión + IVA descontado", '"$#,##0.00"'],
    ["Wompi Neto Real Recibido", stats.financial.wompi_net_total, "Bruto menos descuentos Wompi", '"$#,##0.00"'],
    ["Efectivo en Tienda (Pedidos)", stats.financial.cash_store_ordered_total, `${stats.financial.cash_store_orders_count} pedidos · Cobrado ${stats.financial.cash_store_collected_total.toLocaleString("es-CO")}`, '"$#,##0"'],
    ["Efectivo Contraentrega (Puerta)", stats.financial.cash_delivery_ordered_total, `${stats.financial.cash_delivery_orders_count} pedidos · Cobrado ${stats.financial.cash_delivery_collected_total.toLocaleString("es-CO")}`, '"$#,##0"'],
    ["Cobrado en Caja POS (Histórico App)", stats.financial.pos_legacy_total, `${stats.financial.pos_legacy_orders_count} pedidos · ${stats.financial.other_app_orders_count} cierre manual ($${stats.financial.other_app_total.toLocaleString("es-CO")})`, '"$#,##0"'],
  ];

  for (const [label, val, note, fmt] of summaryRows) {
    const r = wsSummary.addRow([label, val, note]);
    r.getCell(2).numFmt = fmt;
    r.eachCell((cell) => {
      cell.border = BORDER_THIN;
    });
  }

  wsSummary.addRow([]);
  const wompiHeader = wsSummary.addRow(["Sub-método Wompi", "Pedidos", "Bruto / Descuento / Neto"]);
  wompiHeader.eachCell((c) => {
    c.font = { bold: true };
    c.fill = SOFT_SECTION_FILL;
    c.border = BORDER_THIN;
  });
  for (const m of stats.financial.wompi_by_method) {
    wsSummary.addRow([
      formatWompiMethodLabel(m.method),
      m.orders_count,
      `Bruto $${m.gross_total.toLocaleString("es-CO")} · Desc. $${m.deducted_total.toLocaleString("es-CO")} · Neto $${m.net_total.toLocaleString("es-CO")}`,
    ]);
  }

  onStageChange?.("Compilando cuentas registradas y consumo por cliente...", 72);

  // =========================================================================
  // HOJA 2: CLIENTES REGISTRADOS Y CONSUMO
  // =========================================================================
  const wsCustomers = wb.addWorksheet("Clientes y Consumo");
  wsCustomers.views = [{ state: "frozen", ySplit: 1 }];
  wsCustomers.columns = [
    { header: "Cliente", key: "full_name", width: 26 },
    { header: "Teléfono", key: "phone", width: 16 },
    { header: "Correo", key: "email", width: 28 },
    { header: "Verificado", key: "is_verified", width: 11 },
    { header: "Fecha Registro", key: "created_at", width: 18 },
    { header: "Pedidos Período", key: "period_orders", width: 14 },
    { header: "Consumo Período", key: "period_spent", width: 16 },
    { header: "Pagado Wompi", key: "period_wompi_spent", width: 15 },
    { header: "Pagado Efectivo", key: "period_cash_spent", width: 15 },
    { header: "Otros / POS", key: "period_other_spent", width: 15 },
    { header: "Descuento Cupón", key: "period_discount", width: 15 },
    { header: "Pedidos Históricos", key: "lifetime_orders", width: 16 },
    { header: "Consumo Histórico", key: "lifetime_spent", width: 17 },
    { header: "Último Pedido", key: "last_order_at", width: 18 },
    { header: "Intentos Abandonados", key: "period_abandoned_count", width: 16 },
  ];
  styleHeaderRow(wsCustomers.getRow(1));

  for (const c of stats.customers) {
    const row = wsCustomers.addRow({
      full_name: c.full_name,
      phone: c.phone ?? "",
      email: c.email ?? "",
      is_verified: c.is_verified ? "Sí" : "No",
      created_at: formatDateTime(c.created_at),
      period_orders: c.period_orders,
      period_spent: c.period_spent,
      period_wompi_spent: c.period_wompi_spent,
      period_cash_spent: c.period_cash_spent,
      period_other_spent: c.period_other_spent,
      period_discount: c.period_discount,
      lifetime_orders: c.lifetime_orders,
      lifetime_spent: c.lifetime_spent,
      last_order_at: formatDateTime(c.last_order_at),
      period_abandoned_count: c.period_abandoned_count,
    });
    for (const colIdx of [7, 8, 9, 10, 11, 13]) {
      row.getCell(colIdx).numFmt = '"$#,##0"';
    }
  }

  onStageChange?.(`Exportando ${orders.length} pedidos App y domiciliarios...`, 82);

  // =========================================================================
  // HOJA 3: PEDIDOS APP, WOMPI Y DOMICILIARIOS
  // =========================================================================
  const wsOrders = wb.addWorksheet("Pedidos y Domiciliarios");
  wsOrders.views = [{ state: "frozen", ySplit: 1 }];
  wsOrders.columns = [
    { header: "Ticket", key: "ticket", width: 11 },
    { header: "Localizador", key: "locator", width: 13 },
    { header: "Fecha / Hora", key: "created_at", width: 18 },
    { header: "Sede", key: "store_name", width: 15 },
    { header: "Estado", key: "status", width: 14 },
    { header: "Modalidad", key: "mode", width: 13 },
    { header: "Cliente", key: "customer_name", width: 24 },
    { header: "Teléfono", key: "customer_phone", width: 15 },
    { header: "Domiciliario", key: "driver_name", width: 22 },
    { header: "Placa", key: "driver_plate", width: 11 },
    { header: "Canal de Pago", key: "channel", width: 20 },
    { header: "Método Wompi", key: "wompi_method", width: 16 },
    { header: "Wompi Ref", key: "wompi_ref", width: 22 },
    { header: "Total Pedido", key: "total", width: 14 },
    { header: "Flete Domicilio", key: "delivery_fee", width: 14 },
    { header: "Cupón", key: "coupon_code", width: 14 },
    { header: "Descuento Cupón", key: "coupon_discount", width: 14 },
    { header: "Comisión Wompi", key: "wompi_fee", width: 15 },
    { header: "IVA Wompi", key: "wompi_vat", width: 13 },
    { header: "Neto Wompi", key: "wompi_net", width: 15 },
    { header: "Cobrado POS", key: "pos_paid_total", width: 14 },
    { header: "Dirección", key: "address", width: 32 },
    { header: "Productos Pedidos", key: "items_summary", width: 45 },
  ];
  styleHeaderRow(wsOrders.getRow(1));

  for (const ord of orders) {
    const channelInfo = formatPaymentChannelInfo(ord.effective_payment_channel);
    const itemsText = ord.items
      .map((i) => `${i.quantity}x ${i.product_name}${i.notes ? ` (${i.notes})` : ""}`)
      .join(" | ");
    const row = wsOrders.addRow({
      ticket: ord.ticket_number ?? "",
      locator: ord.locator ?? "",
      created_at: formatDateTime(ord.created_at),
      store_name: ord.store_name ?? "",
      status: ord.status,
      mode: ord.is_delivery ? "Domicilio" : "Recoger",
      customer_name: ord.customer_name,
      customer_phone: ord.customer_phone ?? "",
      driver_name: ord.driver_name ?? (ord.is_delivery ? "Sin asignar" : "N/A"),
      driver_plate: ord.driver_plate ?? "",
      channel: channelInfo.label,
      wompi_method: ord.effective_payment_channel === "wompi" ? formatWompiMethodLabel(ord.wompi_method) : "",
      wompi_ref: ord.wompi_reference ?? "",
      total: ord.total,
      delivery_fee: ord.delivery_fee,
      coupon_code: ord.coupon_code ?? "",
      coupon_discount: ord.coupon_discount,
      wompi_fee: ord.wompi_fee,
      wompi_vat: ord.wompi_vat,
      wompi_net: ord.wompi_net,
      pos_paid_total: ord.pos_paid_total,
      address: ord.delivery_address ?? "",
      items_summary: itemsText,
    });
    for (const colIdx of [14, 15, 17, 21]) row.getCell(colIdx).numFmt = '"$#,##0"';
    for (const colIdx of [18, 19, 20]) row.getCell(colIdx).numFmt = '"$#,##0.00"';
  }

  onStageChange?.("Desglosando ítem por ítem de cada pedido...", 90);

  // =========================================================================
  // HOJA 4: DETALLE PRODUCTOS POR PEDIDO
  // =========================================================================
  const wsOrderItems = wb.addWorksheet("Detalle Productos Pedido");
  wsOrderItems.views = [{ state: "frozen", ySplit: 1 }];
  wsOrderItems.columns = [
    { header: "Fecha / Hora", key: "created_at", width: 18 },
    { header: "Ticket", key: "ticket", width: 10 },
    { header: "Localizador", key: "locator", width: 12 },
    { header: "Cliente", key: "customer", width: 24 },
    { header: "Estado Pedido", key: "status", width: 13 },
    { header: "Canal Pago", key: "channel", width: 18 },
    { header: "Producto", key: "product_name", width: 26 },
    { header: "Categoría", key: "category_name", width: 18 },
    { header: "Cantidad", key: "quantity", width: 10 },
    { header: "Precio Unitario", key: "unit_price", width: 15 },
    { header: "Subtotal", key: "subtotal", width: 15 },
    { header: "Notas / Adiciones", key: "notes", width: 32 },
  ];
  styleHeaderRow(wsOrderItems.getRow(1));

  for (const ord of orders) {
    const channelLabel = formatPaymentChannelInfo(ord.effective_payment_channel).label;
    for (const item of ord.items) {
      const row = wsOrderItems.addRow({
        created_at: formatDateTime(ord.created_at),
        ticket: ord.ticket_number ?? "",
        locator: ord.locator ?? "",
        customer: ord.customer_name,
        status: ord.status,
        channel: channelLabel,
        product_name: item.product_name,
        category_name: item.category_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        subtotal: item.subtotal,
        notes: item.notes ?? "",
      });
      row.getCell(10).numFmt = '"$#,##0"';
      row.getCell(11).numFmt = '"$#,##0"';
    }
  }

  onStageChange?.("Agregando rankings Top Productos, Combos y Domiciliarios...", 95);

  // =========================================================================
  // HOJA 5: TOP PRODUCTOS, COMBINACIONES Y REPARTIDORES
  // =========================================================================
  const wsRankings = wb.addWorksheet("Top Productos y Repartidores");
  wsRankings.columns = [
    { key: "a", width: 38 },
    { key: "b", width: 18 },
    { key: "c", width: 14 },
    { key: "d", width: 16 },
    { key: "e", width: 18 },
    { key: "f", width: 18 },
  ];

  const prodHeader = wsRankings.addRow([
    "TOP PRODUCTOS APP",
    "Categoría",
    "Unidades",
    "Pedidos",
    "Clientes Únicos",
    "Ingresos",
  ]);
  styleHeaderRow(prodHeader);
  for (const tp of stats.top_products) {
    const r = wsRankings.addRow([
      tp.product_name,
      tp.category_name,
      tp.units_sold,
      tp.orders_count,
      tp.unique_customers,
      tp.revenue,
    ]);
    r.getCell(6).numFmt = '"$#,##0"';
  }

  wsRankings.addRow([]);
  const comboHeader = wsRankings.addRow([
    "PEDIDOS / COMBINACIONES MÁS VENDIDAS",
    "Veces Pedido",
    "Ticket Prom.",
    "Clientes Únicos",
    "Última Fecha",
    "Ingresos",
  ]);
  styleHeaderRow(comboHeader);
  for (const tc of stats.top_combos) {
    const r = wsRankings.addRow([
      tc.combo_label,
      tc.times_ordered,
      tc.avg_order_value,
      tc.unique_customers,
      formatDateTime(tc.last_ordered_at),
      tc.total_revenue,
    ]);
    r.getCell(3).numFmt = '"$#,##0"';
    r.getCell(6).numFmt = '"$#,##0"';
  }

  wsRankings.addRow([]);
  const drvHeader = wsRankings.addRow([
    "DOMICILIARIOS EN APP",
    "Placa / Teléfono",
    "Pedidos",
    "Entregados",
    "Fletes",
    "Ventas Atendidas",
  ]);
  styleHeaderRow(drvHeader);
  for (const dr of stats.drivers) {
    const r = wsRankings.addRow([
      dr.driver_name,
      `${dr.motorcycle_plate ?? "Sin placa"} · ${dr.phone ?? ""}`,
      dr.orders_count,
      dr.delivered_count,
      dr.delivery_fees_total,
      dr.total_sales,
    ]);
    r.getCell(5).numFmt = '"$#,##0"';
    r.getCell(6).numFmt = '"$#,##0"';
  }

  onStageChange?.("Generando archivo Excel...", 99);

  const buffer = await wb.xlsx.writeBuffer();
  const safeSlug = storeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/(^-|-$)/g, "");
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `Reporte-App-Movil-${safeSlug || "todas"}-${dateTag}.xlsx`;

  saveAs(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    fileName,
  );

  onStageChange?.("Archivo descargado", 100);
  return fileName;
}
