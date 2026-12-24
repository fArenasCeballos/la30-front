import { supabase } from "./supabase";
import {
  normalizeAppOrdersDetailResponse,
  normalizeAppReporteriaStats,
  type AppOrderDetail,
  type AppOrdersDetailResponse,
  type AppReporteriaStats,
} from "./appReportUtils";

type DynamicRpcCaller = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

function callDynamicRpc(fn: string, args: Record<string, unknown>) {
  // Typed wrapper to call new SQL RPCs without editing auto-generated database.types.ts
  const rpc = supabase.rpc.bind(supabase) as unknown as DynamicRpcCaller;
  return rpc(fn, args);
}

export interface FetchAppStatsParams {
  startIso: string;
  endIso: string;
  storeId: string | null;
  companyId: string | null;
}

export interface FetchAppOrdersParams {
  startIso: string;
  endIso: string;
  storeId: string | null;
  companyId: string | null;
  customerId?: string | null;
  driverId?: string | null;
  channel?: "all" | "delivery" | "pickup";
  paymentFilter?: string;
  statusFilter?: string;
  search?: string;
  includeAbandoned?: boolean;
  limit?: number;
  offset?: number;
}

export async function fetchAppReporteriaStats(
  params: FetchAppStatsParams,
): Promise<AppReporteriaStats> {
  const { data, error } = await callDynamicRpc("get_app_reporteria_stats", {
    p_start: params.startIso,
    p_end: params.endIso,
    p_store_id: params.storeId,
    p_company_id: params.companyId,
  });

  if (error) {
    throw new Error(error.message || "No se pudieron consultar las estadísticas de la App");
  }

  return normalizeAppReporteriaStats(data);
}

export async function fetchAppOrdersDetailPage(
  params: FetchAppOrdersParams,
): Promise<AppOrdersDetailResponse> {
  const { data, error } = await callDynamicRpc("get_app_orders_detail", {
    p_start: params.startIso,
    p_end: params.endIso,
    p_store_id: params.storeId,
    p_company_id: params.companyId,
    p_customer_id: params.customerId ?? null,
    p_driver_id: params.driverId ?? null,
    p_channel: params.channel ?? "all",
    p_payment_filter: params.paymentFilter ?? "all",
    p_status: params.statusFilter ?? "all",
    p_search: params.search?.trim() ? params.search.trim() : null,
    p_include_abandoned: params.includeAbandoned ?? false,
    p_limit: params.limit ?? 50,
    p_offset: params.offset ?? 0,
  });

  if (error) {
    throw new Error(error.message || "No se pudo consultar el detalle de pedidos de la App");
  }

  return normalizeAppOrdersDetailResponse(data);
}

export async function fetchAllAppOrdersBatched(
  params: Omit<FetchAppOrdersParams, "limit" | "offset">,
  onBatchProgress?: (loaded: number, total: number) => void,
): Promise<AppOrderDetail[]> {
  const batchSize = 500;
  const firstPage = await fetchAppOrdersDetailPage({
    ...params,
    limit: batchSize,
    offset: 0,
  });

  const totalCount = firstPage.total_count;
  const collected: AppOrderDetail[] = [...firstPage.orders];
  onBatchProgress?.(collected.length, totalCount);

  let offset = firstPage.orders.length;
  while (collected.length < totalCount && offset < 25000) {
    const nextPage = await fetchAppOrdersDetailPage({
      ...params,
      limit: batchSize,
      offset,
    });
    if (nextPage.orders.length === 0) break;
    collected.push(...nextPage.orders);
    offset += nextPage.orders.length;
    onBatchProgress?.(Math.min(collected.length, totalCount), totalCount);
  }

  return collected;
}
