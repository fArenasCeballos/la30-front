import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { useStore } from "@/context/StoreContext";
import { useCompany } from "@/context/CompanyContext";
import { getProductRecipeCostMap } from "@/lib/inventoryService";
import type { OrderStatus } from "@/types";
import { filterPosVisibleOrders } from "@/lib/orderUtils";
import { supabase } from "@/lib/supabase";
import {
  format,
  startOfDay,
  subDays,
  startOfMonth,
  endOfMonth,
  isSameDay,
} from "date-fns";
import { es } from "date-fns/locale";
import { getCalendarShiftRange, getCurrentShiftDate } from "@/lib/shiftUtils";
import type { DateRange } from "react-day-picker";
import * as ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { ReportLoadingModal } from "@/components/ReportLoadingModal";
import {
  ReportHeader,
  type QuickRange,
} from "@/components/reporteria/ReportHeader";
import { SummaryTab } from "@/components/reporteria/SummaryTab";
import { CashTab } from "@/components/reporteria/CashTab";
import { StaffTab } from "@/components/reporteria/StaffTab";
import { AuditTab, type ReportOrder } from "@/components/reporteria/AuditTab";
import { ProductStaffTab } from "@/components/reporteria/ProductStaffTab";
import { AppMovilTab } from "@/components/reporteria/AppMovilTab";
import type { DetailedSaleItem } from "@/lib/detailedSalesReportUtils";
import { Loader2 } from "lucide-react";

const QUICK_RANGES: QuickRange[] = [
  {
    label: "Hoy",
    getValue: () => {
      const shift = getCurrentShiftDate();
      return { from: shift, to: shift };
    },
  },
  {
    label: "Ayer",
    getValue: () => {
      const shift = subDays(getCurrentShiftDate(), 1);
      return { from: shift, to: shift };
    },
  },
  {
    label: "Últimos 7 días",
    getValue: () => {
      const shift = getCurrentShiftDate();
      return { from: subDays(shift, 6), to: shift };
    },
  },
  {
    label: "Este mes",
    getValue: () => {
      const shift = getCurrentShiftDate();
      return {
        from: startOfMonth(shift),
        to: startOfDay(endOfMonth(shift)),
      };
    },
  },
  {
    label: "Mes pasado",
    getValue: () => {
      const shift = getCurrentShiftDate();
      const d = subDays(startOfMonth(shift), 1);
      return { from: startOfMonth(d), to: startOfDay(endOfMonth(d)) };
    },
  },
];

interface ReportStatsData {
  total_sales: number;
  active_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  avg_ticket: number;
  delivery_total: number;
  delivery_pending: number;
  caja_total: number;
  cash_total: number;
  card_total: number;
  nequi_total: number;
  siesa_total: number;
  transfer_total: number;
  pending_total: number;
  items_sold: number;
  sales_by_day: { date: string; ventas: number }[];
  sales_by_hour: { hora: string; ventas: number }[];
  top_products: { product_name: string; quantity: number }[];
  waiter_stats: { name: string; orders: number; total: number }[];
}

interface DetailedOrderItemProduct {
  id?: string;
  name?: string;
  category_id?: string | null;
  categories?: {
    id?: string;
    name?: string;
    label?: string | null;
    icon?: string | null;
  } | null;
}

interface DetailedOrderItemRow {
  id: string;
  product_id?: string | null;
  quantity: number;
  unit_price: number;
  subtotal?: number | null;
  notes?: string | null;
  products?: DetailedOrderItemProduct | null;
}

interface DetailedOrderRow {
  id: string;
  locator?: string | null;
  created_at: string;
  status: OrderStatus;
  order_source?: string | null;
  app_customer_id?: string | null;
  is_prepaid?: boolean | null;
  store_id: string;
  is_delivery?: boolean | null;
  created_by?: string | null;
  profiles?: {
    id?: string;
    name?: string | null;
  } | null;
  order_items?: DetailedOrderItemRow[] | null;
}

export default function Reporteria() {
  const { user } = useAuth();
  const { stores, activeStore } = useStore();
  const { activeCompany } = useCompany();
  const isProfitabilityEnabled = Boolean(activeCompany?.profitability_enabled);

  const [activeTab, setActiveTab] = useState<string>("resumen");
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "all">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "caja" | "delivery">(
    "all",
  );
  const [selectedStoreId, setSelectedStoreId] = useState<string>(
    activeStore?.id ?? (stores[0]?.id || "all"),
  );

  useEffect(() => {
    if (activeStore?.id) {
      setSelectedStoreId(activeStore.id);
    } else if (stores.length > 0) {
      setSelectedStoreId(stores[0].id);
    }
  }, [activeStore?.id, stores]);
  const [activeQuick, setActiveQuick] = useState<string>("Hoy");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const shift = getCurrentShiftDate();
    return { from: shift, to: shift };
  });
  const [expandedDetailId, setExpandedDetailId] = useState<string | null>(null);
  const [page, setPage] = useState<number>(0);
  const PAGE_SIZE = 50;
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [appExportRequestKey, setAppExportRequestKey] = useState<number>(0);

  const canChangeStore = user?.role === "admin";

  const selectedStoreName = useMemo(() => {
    if (selectedStoreId === "all") return "General (Todas las Sedes)";
    const current = stores.find((s) => s.id === selectedStoreId);
    return current?.name ?? activeStore?.name ?? "Sede Seleccionada";
  }, [selectedStoreId, stores, activeStore]);

  const isDomiciliosStore = useMemo(() => {
    if (selectedStoreId === "all") return true;
    const current = stores.find((s) => s.id === selectedStoreId);
    if (current) return current.slug === "domicilios";
    return activeStore?.slug === "domicilios";
  }, [selectedStoreId, stores, activeStore]);

  const shiftRange = useMemo(() => {
    if (!dateRange?.from) return null;
    return getCalendarShiftRange(dateRange.from, dateRange.to);
  }, [dateRange]);

  // ── Stats Query (RPC) ────────────────────────────────────────────────────────
  const { data: reportStatsRaw, isLoading: isStatsLoading } = useQuery({
    queryKey: [
      "report-stats",
      user?.id,
      shiftRange?.from?.toISOString(),
      shiftRange?.to?.toISOString(),
      selectedStoreId,
      typeFilter,
    ],
    queryFn: async () => {
      if (!shiftRange) return null;
      const from = shiftRange.from.toISOString();
      const to = shiftRange.to.toISOString();

      const targetStoreId =
        selectedStoreId !== "all"
          ? selectedStoreId
          : stores.length === 1
            ? stores[0].id
            : null;

      const { data, error } = await supabase.rpc("get_reporteria_stats", {
        p_start: from,
        p_end: to,
        p_store_id: targetStoreId,
        p_type_filter: typeFilter,
      });

      if (error) throw error;
      return data as unknown as ReportStatsData;
    },
    enabled: !!user && !!shiftRange && activeTab !== "app-movil",
  });

  // ── Paged Orders Query ─────────────────────────────────────────────────────────
  const {
    data: pagedOrdersResponse = { data: [], count: 0 },
    isLoading: isOrdersLoading,
  } = useQuery({
    queryKey: [
      "paged-orders",
      user?.id,
      shiftRange?.from?.toISOString(),
      shiftRange?.to?.toISOString(),
      selectedStoreId,
      typeFilter,
      statusFilter,
      page,
    ],
    queryFn: async () => {
      if (!shiftRange) return { data: [], count: 0 };
      const from = shiftRange.from.toISOString();
      const to = shiftRange.to.toISOString();

      let query = supabase
        .from("orders")
        .select(
          "*, profiles:profiles!orders_created_by_fkey(name), order_items(*, products(*)), siigo_invoices(*)",
          { count: "exact" },
        )
        .gte("created_at", from)
        .lte("created_at", to)
        .order("created_at", { ascending: false })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

      if (selectedStoreId !== "all") {
        query = query.eq("store_id", selectedStoreId);
      } else {
        const companyStoreIds = stores.map((s) => s.id);
        if (companyStoreIds.length > 0) {
          query = query.in("store_id", companyStoreIds);
        }
      }

      if (typeFilter !== "all") {
        if (typeFilter === "delivery") query = query.eq("is_delivery", true);
        if (typeFilter === "caja")
          query = query.filter("is_delivery", "in", "(false,null)");
      }

      if (statusFilter !== "all") {
        query = query.eq("status", statusFilter);
      }

      const { data, error, count } = await query;
      if (error) throw error;
      const rawOrders = (data as unknown as ReportOrder[]) ?? [];
      const visibleOrders = filterPosVisibleOrders(rawOrders);
      return {
        data: visibleOrders,
        count: Math.max(0, (count ?? 0) - (rawOrders.length - visibleOrders.length)),
      };
    },
    enabled: !!user && !!shiftRange && activeTab !== "app-movil",
  });

  // ── Derived State ────────────────────────────────────────────────────────────
  const isMultiDay =
    dateRange?.from && dateRange?.to
      ? !isSameDay(dateRange.from, dateRange.to)
      : false;

  const isLoading = isStatsLoading || isOrdersLoading || isExporting;

  const reportStats: ReportStatsData =
    reportStatsRaw ?? ({} as ReportStatsData);

  const summary = {
    total: reportStats.total_sales ?? 0,
    avgTicket: reportStats.avg_ticket ?? 0,
    count:
      (reportStats.completed_orders ?? 0) +
      (reportStats.active_orders ?? 0) +
      (reportStats.cancelled_orders ?? 0),
    itemsSold: reportStats.items_sold ?? 0,
  };

  const cashSummary = {
    totalSales: reportStats.total_sales ?? 0,
    deliveredCount: reportStats.completed_orders ?? 0,
    pendingCount: reportStats.active_orders ?? 0,
    pendingTotal: reportStats.delivery_pending ?? 0,
    cancelledCount: reportStats.cancelled_orders ?? 0,
    totalOrders:
      (reportStats.completed_orders ?? 0) +
      (reportStats.active_orders ?? 0) +
      (reportStats.cancelled_orders ?? 0),
  };

  const paymentSummary = {
    efectivo: reportStats.cash_total ?? 0,
    tarjeta: reportStats.card_total ?? 0,
    nequi: reportStats.nequi_total ?? 0,
    total:
      (reportStats.cash_total ?? 0) +
      (reportStats.card_total ?? 0) +
      (reportStats.nequi_total ?? 0),
  };

  const hourlyData = isMultiDay
    ? (reportStats.sales_by_day ?? [])
    : (reportStats.sales_by_hour ?? []);

  const waiterData = reportStats.waiter_stats ?? [];
  const pagedOrders = pagedOrdersResponse.data;
  const totalPages = Math.ceil(pagedOrdersResponse.count / PAGE_SIZE) || 1;

  // ── Profitability & Recipe Costing (Solo si la empresa tiene el check activo) ──
  const targetStoreIds = useMemo(() => {
    if (selectedStoreId !== "all") return [selectedStoreId];
    return stores.map((s) => s.id);
  }, [selectedStoreId, stores]);

  const { data: recipeCostMap = {} } = useQuery({
    queryKey: ["reporteria-recipe-costs", targetStoreIds],
    queryFn: () => getProductRecipeCostMap(targetStoreIds),
    enabled: isProfitabilityEnabled && targetStoreIds.length > 0,
    staleTime: 1000 * 60 * 5,
  });

  const { data: periodSoldItems = [] } = useQuery({
    queryKey: [
      "reporteria-sold-items",
      shiftRange?.from?.toISOString(),
      shiftRange?.to?.toISOString(),
      selectedStoreId,
      typeFilter,
    ],
    queryFn: async () => {
      if (!shiftRange) return [];
      let query = supabase
        .from("order_items")
        .select("product_id, quantity, orders!inner(created_at, status, store_id, is_delivery)")
        .gte("orders.created_at", shiftRange.from.toISOString())
        .lte("orders.created_at", shiftRange.to.toISOString())
        .eq("orders.status", "entregado");

      if (selectedStoreId !== "all") {
        query = query.eq("orders.store_id", selectedStoreId);
      } else {
        const companyStoreIds = stores.map((s) => s.id);
        if (companyStoreIds.length > 0) {
          query = query.in("orders.store_id", companyStoreIds);
        }
      }

      if (typeFilter === "delivery") query = query.eq("orders.is_delivery", true);
      if (typeFilter === "caja") query = query.filter("orders.is_delivery", "in", "(false,null)");

      const { data, error } = await query;
      if (error) {
        console.warn("Error fetching sold items for profitability:", error);
        return [];
      }
      return data || [];
    },
    enabled: isProfitabilityEnabled && !!shiftRange,
  });

  const profitabilityData = useMemo(() => {
    if (!isProfitabilityEnabled) return null;
    let totalCogs = 0;
    let itemsWithRecipe = 0;

    periodSoldItems.forEach((item) => {
      const unitCost = item.product_id ? (recipeCostMap[item.product_id] || 0) : 0;
      const qty = Number(item.quantity) || 1;
      if (unitCost > 0) {
        itemsWithRecipe += qty;
        totalCogs += qty * unitCost;
      }
    });

    const totalSales = reportStats.total_sales ?? 0;
    const grossProfit = totalSales - totalCogs;
    const marginPct = totalSales > 0 ? (grossProfit / totalSales) * 100 : 0;
    const cogsPct = totalSales > 0 ? (totalCogs / totalSales) * 100 : 0;

    return {
      enabled: true,
      totalCogs,
      grossProfit,
      marginPct,
      cogsPct,
      itemsWithRecipe,
    };
  }, [isProfitabilityEnabled, periodSoldItems, recipeCostMap, reportStats.total_sales]);

  // ── Categories & Products Metadata for Detailed Reporting ──────────────────
  const { data: allCategories = [] } = useQuery({
    queryKey: ["all-categories-reporteria", selectedStoreId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("categories")
        .select("id, name, label, icon")
        .order("sort_order");
      if (error) {
        console.warn("Error fetching categories:", error);
        return [];
      }
      return data || [];
    },
    staleTime: 1000 * 60 * 10,
  });

  const { data: allProducts = [] } = useQuery({
    queryKey: ["all-products-reporteria", selectedStoreId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, category_id, price")
        .order("name");
      if (error) {
        console.warn("Error fetching products:", error);
        return [];
      }
      return data || [];
    },
    staleTime: 1000 * 60 * 10,
  });

  // ── Detailed Sales Orders for Product & Waiter Analytics ───────────────────
  const {
    data: detailedOrdersData = [],
    isLoading: isDetailedOrdersLoading,
  } = useQuery({
    queryKey: [
      "detailed-sales-orders",
      user?.id,
      shiftRange?.from?.toISOString(),
      shiftRange?.to?.toISOString(),
      selectedStoreId,
      typeFilter,
      statusFilter,
    ],
    queryFn: async () => {
      if (!shiftRange) return [];
      const from = shiftRange.from.toISOString();
      const to = shiftRange.to.toISOString();

      let query = supabase
        .from("orders")
        .select(
          "id, locator, created_at, status, order_source, app_customer_id, is_prepaid, store_id, is_delivery, created_by, profiles:profiles!orders_created_by_fkey(id, name), order_items(*, products(id, name, category_id, categories(id, name, label, icon)))",
        )
        .gte("created_at", from)
        .lte("created_at", to)
        .order("created_at", { ascending: false })
        .limit(5000);

      if (selectedStoreId !== "all") {
        query = query.eq("store_id", selectedStoreId);
      } else {
        const companyStoreIds = stores.map((s) => s.id);
        if (companyStoreIds.length > 0) {
          query = query.in("store_id", companyStoreIds);
        }
      }

      if (typeFilter !== "all") {
        if (typeFilter === "delivery") query = query.eq("is_delivery", true);
        if (typeFilter === "caja")
          query = query.filter("is_delivery", "in", "(false,null)");
      }

      if (statusFilter !== "all") {
        query = query.eq("status", statusFilter);
      } else {
        query = query.neq("status", "cancelado");
      }

      const { data, error } = await query;
      if (error) {
        console.error("Error fetching detailed orders for reporteria:", error);
        throw error;
      }
      return filterPosVisibleOrders(
        (data as unknown as DetailedOrderRow[]) || [],
      );
    },
    enabled: !!user && !!shiftRange && activeTab === "productos-meseros",
    staleTime: 1000 * 60 * 2,
  });

  const detailedSoldItems: DetailedSaleItem[] = useMemo(() => {
    const items: DetailedSaleItem[] = [];
    const catMap = new Map(allCategories.map((c) => [c.id, c]));
    const prodMap = new Map(allProducts.map((p) => [p.id, p]));

    (detailedOrdersData as unknown as DetailedOrderRow[]).forEach((order) => {
      const waiterName = order.profiles?.name?.trim() || "Caja / Mostrador";
      const waiterId = order.created_by || "sistema";

      order.order_items?.forEach((oi) => {
        const prodMeta =
          oi.products ||
          (oi.product_id ? prodMap.get(oi.product_id) : undefined);
        const catId = prodMeta?.category_id || "";
        const catMeta =
          oi.products?.categories || (catId ? catMap.get(catId) : undefined);

        const categoryName =
          catMeta?.label || catMeta?.name || "Sin categoría";
        const categoryIcon = catMeta?.icon || "";
        const productName = prodMeta?.name || "Producto sin nombre";
        const qty = Number(oi.quantity) || 1;
        const unitPrice = Number(oi.unit_price) || 0;
        const lineSubtotal = Number(oi.subtotal);
        const totalPrice =
          !isNaN(lineSubtotal) && lineSubtotal > 0
            ? lineSubtotal
            : unitPrice * qty;
        const extrasTotal = Math.max(0, totalPrice - unitPrice * qty);

        items.push({
          id: oi.id,
          orderId: order.id,
          orderLocator: order.locator || "S/L",
          orderDate: order.created_at,
          orderStatus: order.status,
          isDelivery: Boolean(order.is_delivery),
          waiterId,
          waiterName,
          productId: oi.product_id || prodMeta?.id || oi.id,
          productName,
          categoryId: catId || "sin-categoria",
          categoryName,
          categoryIcon,
          quantity: qty,
          unitPrice,
          extrasTotal,
          totalPrice,
          notes: oi.notes,
        });
      });
    });

    return items;
  }, [detailedOrdersData, allCategories, allProducts]);

  // ── Handlers ─────────────────────────────────────────────────────────────────
  const handleQuickRangeSelect = (label: string) => {
    const range = QUICK_RANGES.find((r) => r.label === label);
    if (range) {
      setDateRange(range.getValue());
      setActiveQuick(label);
      setPage(0);
    }
  };

  const handleDateRangeChange = (range: DateRange | undefined) => {
    setDateRange(range);
    setActiveQuick("");
    setPage(0);
  };

  const handleStatusFilterChange = (status: OrderStatus | "all") => {
    setStatusFilter(status);
    setPage(0);
  };

  const handleTypeFilterChange = (type: "all" | "caja" | "delivery") => {
    setTypeFilter(type);
    setPage(0);
  };

  const handleStoreChange = (storeId: string) => {
    setSelectedStoreId(storeId);
    setPage(0);
  };

  // ── ExcelJS Multi-Sheet Export ────────────────────────────────────────────────
  const exportToExcel = async () => {
    if (!shiftRange) return;
    setIsExporting(true);
    try {
      const from = shiftRange.from.toISOString();
      const to = shiftRange.to.toISOString();

      let query = supabase
        .from("orders")
        .select(
          "*, profiles:profiles!orders_created_by_fkey(name), order_items(*, products(*))",
        )
        .gte("created_at", from)
        .lte("created_at", to)
        .order("created_at", { ascending: false });

      if (selectedStoreId !== "all") {
        query = query.eq("store_id", selectedStoreId);
      } else {
        const companyStoreIds = stores.map((s) => s.id);
        if (companyStoreIds.length > 0) {
          query = query.in("store_id", companyStoreIds);
        }
      }

      if (typeFilter !== "all") {
        if (typeFilter === "delivery") query = query.eq("is_delivery", true);
        if (typeFilter === "caja")
          query = query.filter("is_delivery", "in", "(false,null)");
      }

      if (statusFilter !== "all") {
        query = query.eq("status", statusFilter);
      }

      const { data: allExportOrders, error } = await query;
      if (error) throw error;

      const ordersToExport = filterPosVisibleOrders(
        (allExportOrders as unknown as ReportOrder[]) ?? [],
      );

      const wb = new ExcelJS.Workbook();
      wb.creator = "La 30";
      wb.lastModifiedBy = user?.email || "Sistema";
      wb.created = new Date();
      wb.modified = new Date();

      // HOJA 1: RESUMEN DE ÓRDENES
      const wsOrders = wb.addWorksheet("Órdenes", {
        views: [{ state: "frozen", ySplit: 1 }],
      });

      wsOrders.columns = [
        { header: "LOCALIZADOR", key: "loc", width: 16 },
        { header: "CANAL", key: "channel", width: 16 },
        { header: "ESTADO", key: "status", width: 18 },
        { header: "TOTAL", key: "total", width: 18 },
        { header: "CLIENTE / DIRECCIÓN", key: "customer", width: 32 },
        { header: "CANTIDAD ITEMS", key: "items", width: 18 },
        { header: "FECHA", key: "date", width: 28 },
        { header: "CREADO POR", key: "creator", width: 25 },
      ];

      wsOrders.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      wsOrders.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0D9488" }, // Teal 600
      };
      wsOrders.getRow(1).alignment = {
        vertical: "middle",
        horizontal: "center",
      };
      wsOrders.getRow(1).height = 25;

      ordersToExport.forEach((o) => {
        const row = wsOrders.addRow({
          loc: o.is_delivery ? `#DOM ${o.locator}` : `#ORD ${o.locator}`,
          channel: o.is_delivery ? "DOMICILIO" : "CAJA",
          status: o.status.toUpperCase(),
          total: o.total,
          customer: o.is_delivery
            ? `${o.delivery_name || "Cliente"} (${o.delivery_address || "Sin dirección"})`
            : "Venta en Local / Caja",
          items: o.order_items?.length ?? 0,
          date: format(new Date(o.created_at), "PPP pp", { locale: es }),
          creator: o.profiles?.name ?? "Sistema",
        });

        row.getCell("total").numFmt = '"$"#,##0.00';
        row.getCell("loc").font = { bold: true };
      });

      // HOJA 2: DETALLE DE PRODUCTOS
      const wsItems = wb.addWorksheet("Detalle Productos", {
        views: [{ state: "frozen", ySplit: 1 }],
      });

      wsItems.columns = [
        { header: "ORDEN", key: "loc", width: 15 },
        { header: "PRODUCTO", key: "product", width: 35 },
        { header: "CANTIDAD", key: "qty", width: 12 },
        { header: "PRECIO UNIT", key: "price", width: 16 },
        ...(isProfitabilityEnabled
          ? [
              { header: "COSTO RECETA", key: "recipe_cost", width: 16 },
              { header: "GANANCIA ITEM", key: "item_profit", width: 16 },
            ]
          : []),
        { header: "EXTRAS", key: "extras_total", width: 14 },
        { header: "TOTAL ITEM", key: "total", width: 18 },
        { header: "OPCIONES", key: "options", width: 30 },
        { header: "ADICIONALES", key: "addons", width: 30 },
        { header: "NOTAS", key: "notes", width: 35 },
        { header: "FECHA", key: "date", width: 28 },
      ];

      wsItems.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      wsItems.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0F172A" }, // Slate 900
      };
      wsItems.getRow(1).alignment = {
        vertical: "middle",
        horizontal: "center",
      };
      wsItems.getRow(1).height = 25;

      ordersToExport.forEach((o) => {
        o.order_items?.forEach((item) => {
          const productId = item.product_id || item.products?.id;
          const unitRecipeCost =
            isProfitabilityEnabled && productId
              ? recipeCostMap[productId] || 0
              : 0;
          const row = wsItems.addRow({
            loc: o.locator,
            product: item.products?.name,
            qty: item.quantity,
            price: item.unit_price,
            ...(isProfitabilityEnabled
              ? {
                  recipe_cost: unitRecipeCost * item.quantity,
                  item_profit:
                    (item.unit_price - unitRecipeCost) * item.quantity,
                }
              : {}),
            extras_total: item.extras_total ?? 0,
            total: (item.unit_price + (item.extras_total ?? 0)) * item.quantity,
            options: item.selected_options
              ? JSON.stringify(item.selected_options)
              : "",
            addons: item.selected_extras ? item.selected_extras.join(", ") : "",
            notes: item.notes ?? "",
            date: format(new Date(o.created_at), "PPP pp", { locale: es }),
          });

          row.getCell("loc").font = { bold: true };
          row.getCell("price").numFmt = '"$"#,##0.00';
          if (isProfitabilityEnabled) {
            row.getCell("recipe_cost").numFmt = '"$"#,##0.00';
            row.getCell("item_profit").numFmt = '"$"#,##0.00';
          }
          row.getCell("extras_total").numFmt = '"$"#,##0.00';
          row.getCell("total").numFmt = '"$"#,##0.00';
        });
      });

      // HOJA 3: PRODUCTOS Y MESEROS
      const wsProdStaff = wb.addWorksheet("Productos y Meseros", {
        views: [{ state: "frozen", ySplit: 1 }],
      });

      wsProdStaff.columns = [
        { header: "PRODUCTO", key: "product", width: 35 },
        { header: "CATEGORÍA", key: "category", width: 22 },
        { header: "UNIDADES TOTALES", key: "qty", width: 18 },
        { header: "TOTAL VENTAS", key: "total", width: 18 },
        { header: "COLABORADOR LÍDER", key: "top_waiter", width: 28 },
        { header: "UDS COLABORADOR LÍDER", key: "top_waiter_qty", width: 24 },
      ];

      wsProdStaff.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      wsProdStaff.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF047857" }, // Emerald 700
      };
      wsProdStaff.getRow(1).alignment = {
        vertical: "middle",
        horizontal: "center",
      };
      wsProdStaff.getRow(1).height = 25;

      const prodMapForExcel = new Map<
        string,
        {
          name: string;
          category: string;
          qty: number;
          total: number;
          waiters: Map<string, { name: string; qty: number }>;
        }
      >();

      ordersToExport.forEach((o) => {
        const waiterName = o.profiles?.name || "Caja / Sistema";
        o.order_items?.forEach((item) => {
          const pName = item.products?.name || "Sin nombre";
          const pCat = item.products?.categories?.name || "General";
          const existing = prodMapForExcel.get(pName) || {
            name: pName,
            category: pCat,
            qty: 0,
            total: 0,
            waiters: new Map(),
          };
          const itemTotal =
            (item.unit_price + (item.extras_total ?? 0)) * item.quantity;
          existing.qty += item.quantity;
          existing.total += itemTotal;

          const wEntry = existing.waiters.get(waiterName) || {
            name: waiterName,
            qty: 0,
          };
          wEntry.qty += item.quantity;
          existing.waiters.set(waiterName, wEntry);

          prodMapForExcel.set(pName, existing);
        });
      });

      const sortedProdList = Array.from(prodMapForExcel.values()).sort(
        (a, b) => b.qty - a.qty,
      );

      sortedProdList.forEach((p) => {
        const sortedWaiters = Array.from(p.waiters.values()).sort(
          (a, b) => b.qty - a.qty,
        );
        const topWaiter = sortedWaiters[0];

        const row = wsProdStaff.addRow({
          product: p.name,
          category: p.category,
          qty: p.qty,
          total: p.total,
          top_waiter: topWaiter ? topWaiter.name : "N/A",
          top_waiter_qty: topWaiter ? topWaiter.qty : 0,
        });

        row.getCell("total").numFmt = '"$"#,##0.00';
      });

      // Format cells & borders
      [wsOrders, wsItems, wsProdStaff].forEach((ws) => {
        ws.eachRow((row, rowNumber) => {
          row.eachCell((cell) => {
            cell.border = {
              top: { style: "thin", color: { argb: "FFE2E8F0" } },
              left: { style: "thin", color: { argb: "FFE2E8F0" } },
              bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
              right: { style: "thin", color: { argb: "FFE2E8F0" } },
            };
            if (rowNumber > 1) {
              cell.alignment = {
                vertical: "middle",
                horizontal: "left",
                wrapText: true,
              };
              if (cell.numFmt) {
                cell.alignment.horizontal = "right";
              }
            }
          });
        });
      });

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      saveAs(
        blob,
        `Reporte_La30_${format(new Date(), "yyyy-MM-dd_HHmm")}.xlsx`,
      );
    } catch (e) {
      console.error("Error exporting to Excel:", e);
    } finally {
      setIsExporting(false);
    }
  };

  const appPeriodLabel = useMemo(() => {
    if (activeQuick) return activeQuick;
    if (!dateRange?.from) return "Rango seleccionado";
    return dateRange.to
      ? `${format(dateRange.from, "d MMM yyyy", { locale: es })} - ${format(dateRange.to, "d MMM yyyy", { locale: es })}`
      : format(dateRange.from, "d MMM yyyy", { locale: es });
  }, [activeQuick, dateRange]);

  const appTargetStoreId =
    selectedStoreId !== "all"
      ? selectedStoreId
      : stores.length === 1
        ? stores[0].id
        : null;

  return (
    <div className="min-h-[calc(100dvh-3.5rem)] bg-slate-50/50 flex flex-col">
      <ReportLoadingModal
        isLoading={activeTab !== "app-movil" && isLoading && isMultiDay}
      />

      {/* ── Docking Header with Filter Controls & Segmented Navigation ── */}
      <ReportHeader
        activeTab={activeTab}
        onTabChange={setActiveTab}
        quickRanges={QUICK_RANGES}
        activeQuick={activeQuick}
        onQuickRangeSelect={handleQuickRangeSelect}
        dateRange={dateRange}
        onDateRangeChange={handleDateRangeChange}
        statusFilter={statusFilter}
        onStatusFilterChange={handleStatusFilterChange}
        typeFilter={typeFilter}
        onTypeFilterChange={handleTypeFilterChange}
        isDomiciliosStore={isDomiciliosStore}
        stores={stores}
        selectedStoreId={selectedStoreId}
        onStoreChange={handleStoreChange}
        canChangeStore={canChangeStore}
        onExportExcel={() => {
          if (activeTab === "app-movil") {
            setAppExportRequestKey((prev) => prev + 1);
            return;
          }
          void exportToExcel();
        }}
        isExporting={isExporting}
        totalOrdersCount={pagedOrdersResponse.count}
      />

      {/* ── Main Tab Content ── */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-6">
        {activeTab === "app-movil" && shiftRange ? (
          <AppMovilTab
            startIso={shiftRange.from.toISOString()}
            endIso={shiftRange.to.toISOString()}
            storeId={appTargetStoreId}
            companyId={activeCompany?.id ?? null}
            storeName={selectedStoreName}
            periodLabel={appPeriodLabel}
            exportRequestKey={appExportRequestKey}
          />
        ) : isStatsLoading && !reportStatsRaw ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="size-8 animate-spin text-teal-600" />
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Cargando estadísticas de reportería...
            </p>
          </div>
        ) : (
          <>
            {activeTab === "resumen" && (
              <SummaryTab
                summary={summary}
                isDomiciliosStore={isDomiciliosStore}
                reportStats={reportStats}
                paymentSummary={paymentSummary}
                hourlyData={hourlyData}
                isMultiDay={isMultiDay}
                profitabilityData={profitabilityData}
              />
            )}

            {activeTab === "caja" && (
              <CashTab
                cashSummary={cashSummary}
                paymentSummary={paymentSummary}
                isDomiciliosStore={isDomiciliosStore}
                reportStats={reportStats}
              />
            )}

            {activeTab === "meseros" && <StaffTab waiterData={waiterData} />}

            {activeTab === "productos-meseros" && (
              <ProductStaffTab
                soldItems={detailedSoldItems}
                allCategories={allCategories}
                allProducts={allProducts}
                isLoading={isDetailedOrdersLoading}
                activeStoreName={selectedStoreName}
              />
            )}

            {activeTab === "detalle" && (
              <AuditTab
                orders={pagedOrders}
                totalOrdersCount={pagedOrdersResponse.count}
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                expandedDetailId={expandedDetailId}
                onToggleDetail={(orderId) =>
                  setExpandedDetailId((prev) =>
                    prev === orderId ? null : orderId,
                  )
                }
                activeStoreName={selectedStoreName}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
