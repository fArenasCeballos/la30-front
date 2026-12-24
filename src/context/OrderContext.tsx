/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { useStore } from "@/context/StoreContext";
import type { Order, OrderStatus, ProductWithCategory } from "@/types";
import { supabase } from "@/lib/supabase";
import type { Json, UpdateDto } from "@/types/database.types";
import { toast } from "sonner";

import { getShiftStart } from "@/lib/shiftUtils";
import { deductStockFromOrder } from "@/lib/inventoryService";
import {
  filterPosVisibleOrders,
  isUnpaidAppDraftOrder,
} from "@/lib/orderUtils";
import {
  applyRealtimeOrderItemUpdate,
  applyRealtimeOrderUpdate,
  applyRealtimePaymentChange,
  getRealtimeReconnectDelayMs,
  shouldProcessStoreRealtimePayload,
  type RealtimeOrderItemRow,
  type RealtimeOrderRow,
  type RealtimePaymentRow,
  type StoreScopedPayload,
} from "@/lib/orderRealtimeUtils";

const REQUEST_TIMEOUT_MS = 15000;

async function withTimeout<T>(
  promise: PromiseLike<T>,
  timeoutMs = REQUEST_TIMEOUT_MS,
  timeoutMessage = "Tiempo de espera agotado al conectar con el servidor",
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`TIMEOUT: ${timeoutMessage}`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([Promise.resolve(promise), timeoutPromise]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

type OrderItemInput = {
  product_id: string;
  quantity: number;
  unit_price: number;
  notes?: string;
};

export interface OrderContextType {
  orders: Order[];
  activeOrders: Order[];
  loading: boolean;
  loadingActive: boolean;
  addOrder: (
    locator: string,
    items: OrderItemInput[],
    notes?: string,
  ) => Promise<boolean>;
  addDeliveryOrder: (
    locator: string,
    items: OrderItemInput[],
    deliveryInfo: {
      name: string;
      address: string;
      phone: string;
      fee: number;
      driver_id?: string;
    },
    notes?: string,
  ) => Promise<boolean>;
  updateOrder: (
    orderId: string,
    locator: string,
    items: OrderItemInput[],
    notes?: string,
    deliveryInfo?: {
      name?: string;
      address?: string;
      phone?: string;
      fee?: number;
      driver_id?: string;
    },
  ) => Promise<void>;
  updateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    reason?: string,
  ) => Promise<boolean>;
  dispatchOrder: (orderId: string) => Promise<void>;
  toggleOrderItem: (itemId: string, completed: boolean) => Promise<void>;
  processPayment: (
    orderId: string,
    method: string,
    amountReceived: number,
    breakdown?: {
      efectivo?: number;
      tarjeta?: number;
      nequi?: number;
      tarjeta_credito?: number;
      tarjeta_debito?: number;
      daviplata?: number;
    },
    targetStatus?: OrderStatus | null,
  ) => Promise<boolean>;
  getOrdersByStatus: (...statuses: OrderStatus[]) => Order[];
  getCompletedOrders: () => Order[];
  refreshOrders: () => Promise<void>;
}

export const OrderContext = createContext<OrderContextType | undefined>(
  undefined,
);

const STATUS_LABELS: Record<OrderStatus, string> = {
  pendiente: "Pendiente",
  confirmado: "Confirmado",
  en_preparacion: "En preparación",
  listo: "¡Listo!",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

function sanitizeOrders(raw: unknown[]): Order[] {
  return (raw ?? [])
    .filter(
      (o): o is Record<string, unknown> => o != null && typeof o === "object",
    )
    .map((o) => {
      const total_amount =
        Number(
          (o.total_amount as number | null | undefined) ||
            (o.total as number | null | undefined) ||
            0,
        ) || 0;
      return {
        ...o,
        created_at: (o.created_at as string) ?? new Date().toISOString(),
        total_amount,
        total: total_amount,
        order_items: ((o.order_items as unknown[]) ?? [])
          .filter(
            (item): item is Record<string, unknown> =>
              item != null &&
              typeof item === "object" &&
              (item as Record<string, unknown>).products != null,
          )
          .map((item) => {
            const rawProd = (item as Record<string, unknown>)
              .products as Record<string, unknown> | null;
            const unit_price =
              Number(
                (item.unit_price as number | null | undefined) ||
                  rawProd?.price ||
                  0,
              ) || 0;
            const quantity =
              Number((item.quantity as number | null | undefined) ?? 1) || 1;
            return {
              ...item,
              quantity,
              unit_price,
              subtotal:
                Number(
                  (item.subtotal as number | null | undefined) ||
                    quantity * unit_price,
                ) || 0,
            };
          }),
      };
    }) as unknown as Order[];
}

export interface OfflineOrderQueueItem {
  id: string;
  type: "standard" | "delivery";
  locator: string;
  items: OrderItemInput[];
  notes?: string;
  deliveryInfo?: {
    name: string;
    address: string;
    phone: string;
    fee: number;
    driver_id?: string;
  };
  order: Order;
}

const OFFLINE_QUEUE_KEY = "la30_offline_orders_queue";

export function getOfflineQueue(): OfflineOrderQueueItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue: OfflineOrderQueueItem[]) {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch (err) {
    console.error("Failed to save offline queue:", err);
  }
}

export function OrderProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { activeStore } = useStore();
  const queryClient = useQueryClient();
  const storeId = activeStore?.id;
  const storeName = activeStore?.name;
  const storeCompanyId = activeStore?.company_id;
  const userId = user?.id;
  const storeIdRef = useRef(storeId);
  const [isRealtimeHealthy, setIsRealtimeHealthy] = useState(false);

  useEffect(() => {
    storeIdRef.current = storeId;
  }, [storeId]);

  useEffect(() => {
    if (authLoading || !user || user.role !== "admin") return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const CLEANUP_KEY = "la30-last-cleanup";
    const today = new Date().toDateString();
    if (localStorage.getItem(CLEANUP_KEY) === today) return;

    let cancelled = false;
    void (async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (cancelled || !session?.access_token) return;

        const { error } = await supabase.rpc("cleanup_old_records");
        if (!cancelled && !error) {
          localStorage.setItem(CLEANUP_KEY, today);
        }
      } catch {
        // Silencioso en errores transitorios para no ensuciar la consola
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  // Query global (historial del día para Dashboard/Reportería)
  const {
    data: orders = [],
    isLoading: loadingOrders,
    refetch: refreshOrders,
  } = useQuery({
    queryKey: ["orders", user?.id, storeId],
    queryFn: async () => {
      try {
        const shiftStart = getShiftStart().toISOString();
        let query = supabase
          .from("orders")
          .select(
            "*, order_items(*, products(id, name, price, siigo_code, sort_order, category_id, categories(id, name, sort_order))), payments(id, method, amount_total, amount_efectivo, amount_tarjeta, amount_nequi), siigo_invoices(id, status, error_message), profiles(id, name), delivery_drivers(id, first_name, last_name)",
          )
          .gte("created_at", shiftStart)
          .order("created_at", { ascending: false });
        if (storeId) query = query.eq("store_id", storeId);
        const { data, error } = await query;
        if (error) throw error;
        const sanitized = filterPosVisibleOrders(
          sanitizeOrders((data as unknown[]) ?? []),
        );
        localStorage.setItem(
          `la30_cached_orders_${user?.id}_${storeId}`,
          JSON.stringify(sanitized),
        );
        return sanitized;
      } catch (err) {
        console.warn("Error fetching orders, falling back to cache:", err);
        const cached = localStorage.getItem(
          `la30_cached_orders_${user?.id}_${storeId}`,
        );
        if (cached) return filterPosVisibleOrders(JSON.parse(cached) as Order[]);
        return [];
      }
    },
    staleTime: 1000 * 60 * 5,
    refetchInterval: isRealtimeHealthy ? false : 15_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    enabled: !authLoading && !!user?.id,
  });

  // Query quirúrgica para Cocina/Caja (solo pedidos activos del turno actual)
  const { data: activeOrders = [], isLoading: loadingActive } = useQuery({
    queryKey: ["active-orders", user?.id, storeId],
    queryFn: async () => {
      try {
        const shiftStart = getShiftStart().toISOString();
        let query = supabase
          .from("orders")
          .select(
            "*, order_items(*, products(id, name, price, siigo_code, sort_order, category_id, categories(id, name, sort_order))), payments(id, method, amount_total, amount_efectivo, amount_tarjeta, amount_nequi), siigo_invoices(id, status, error_message), profiles(id, name), delivery_drivers(id, first_name, last_name)",
          )
          .in("status", ["pendiente", "confirmado", "en_preparacion", "listo"])
          .gte("created_at", shiftStart)
          .order("created_at", { ascending: true });
        if (storeId) query = query.eq("store_id", storeId);
        const { data, error } = await query;
        if (error) throw error;
        const sanitized = filterPosVisibleOrders(
          sanitizeOrders((data as unknown[]) ?? []),
        );
        localStorage.setItem(
          `la30_cached_active_orders_${user?.id}_${storeId}`,
          JSON.stringify(sanitized),
        );
        return sanitized;
      } catch (err) {
        console.warn(
          "Error fetching active orders, falling back to cache:",
          err,
        );
        const cached = localStorage.getItem(
          `la30_cached_active_orders_${user?.id}_${storeId}`,
        );
        const localActive = cached
          ? filterPosVisibleOrders(JSON.parse(cached) as Order[])
          : [];
        const queue = getOfflineQueue();
        const pendingLocalOrders = queue.map((q) => q.order);
        return [...localActive, ...pendingLocalOrders];
      }
    },
    staleTime: 1000 * 60 * 2,
    refetchInterval: isRealtimeHealthy ? false : 5_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    enabled: !authLoading && !!user?.id,
  });

  useEffect(() => {
    if (authLoading || !user?.id) {
      setIsRealtimeHealthy(false);
      return;
    }

    let disposed = false;
    let channelSeq = 0;
    let debounceTimeout: ReturnType<typeof setTimeout> | null = null;
    let ordersReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let paymentsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let ordersChannel: ReturnType<typeof supabase.channel> | null = null;
    let paymentsChannel: ReturnType<typeof supabase.channel> | null = null;
    let ordersReconnectAttempt = 0;
    let paymentsReconnectAttempt = 0;
    let ordersHealthy = false;
    let paymentsHealthy = false;
    let hadOrdersDisconnect = false;
    let hiddenSince: number | null = null;
    // Evita refetches innecesarios cuando la app crea borradores Wompi aún sin pagar
    const ignoredDraftOrderIds = new Map<string, number>();

    const trackIgnoredDraft = (orderId: string) => {
      const now = Date.now();
      ignoredDraftOrderIds.set(orderId, now);
      if (ignoredDraftOrderIds.size > 30) {
        for (const [id, ts] of ignoredDraftOrderIds) {
          if (now - ts > 15_000) ignoredDraftOrderIds.delete(id);
        }
      }
    };

    const isRecentlyIgnoredDraft = (orderId?: string | null) => {
      if (!orderId) return false;
      const ts = ignoredDraftOrderIds.get(orderId);
      if (!ts) return false;
      if (Date.now() - ts > 15_000) {
        ignoredDraftOrderIds.delete(orderId);
        return false;
      }
      return true;
    };

    const scheduleInvalidate = (delayMs = 200) => {
      if (disposed) return;
      if (debounceTimeout) clearTimeout(debounceTimeout);
      debounceTimeout = setTimeout(() => {
        if (disposed) return;
        const latestStoreId = storeIdRef.current;
        void queryClient.invalidateQueries({
          queryKey: ["orders", user.id, latestStoreId],
        });
        void queryClient.invalidateQueries({
          queryKey: ["active-orders", user.id, latestStoreId],
        });
      }, delayMs);
    };

    const cleanupChannel = (
      ch: ReturnType<typeof supabase.channel> | null,
    ) => {
      if (ch) {
        void supabase.removeChannel(ch);
      }
    };

    const scheduleOrdersReconnect = () => {
      if (disposed || ordersReconnectTimer) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      const delay = getRealtimeReconnectDelayMs(ordersReconnectAttempt++);
      ordersReconnectTimer = setTimeout(() => {
        ordersReconnectTimer = null;
        connectOrdersChannel();
      }, delay);
    };

    const schedulePaymentsReconnect = () => {
      if (disposed || paymentsReconnectTimer) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      const delay = getRealtimeReconnectDelayMs(paymentsReconnectAttempt++);
      paymentsReconnectTimer = setTimeout(() => {
        paymentsReconnectTimer = null;
        connectPaymentsChannel();
      }, delay);
    };

    const connectOrdersChannel = () => {
      if (disposed) return;
      if (ordersReconnectTimer) {
        clearTimeout(ordersReconnectTimer);
        ordersReconnectTimer = null;
      }
      const prevChannel = ordersChannel;
      ordersChannel = null;
      cleanupChannel(prevChannel);

      const currentSeq = ++channelSeq;
      const channel = supabase
        .channel(`orders-realtime-speed-${user.id}-${currentSeq}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "orders" },
          (payload) => {
            try {
              const currentStoreId = storeIdRef.current;
              if (
                !shouldProcessStoreRealtimePayload(
                  currentStoreId,
                  payload.new as StoreScopedPayload,
                  payload.old as StoreScopedPayload,
                )
              ) {
                return;
              }

              if (payload.eventType === "UPDATE") {
                const nextRow = payload.new as RealtimeOrderRow;
                if (!isUnpaidAppDraftOrder(nextRow)) {
                  ignoredDraftOrderIds.delete(nextRow.id);
                }
                let needsRefetch = false;

                queryClient.setQueryData(
                  ["orders", user.id, currentStoreId],
                  (old: Order[] | undefined) => {
                    const res = applyRealtimeOrderUpdate(old, nextRow, {
                      activeOnly: false,
                    });
                    if (res.needsRefetch) needsRefetch = true;
                    return res.nextOrders;
                  },
                );
                queryClient.setQueryData(
                  ["active-orders", user.id, currentStoreId],
                  (old: Order[] | undefined) => {
                    const res = applyRealtimeOrderUpdate(old, nextRow, {
                      activeOnly: true,
                    });
                    if (res.needsRefetch) needsRefetch = true;
                    return res.nextOrders;
                  },
                );

                // Solo recargar si pasó de borrador oculto a activa o cambió relaciones (driver/items)
                if (needsRefetch) {
                  scheduleInvalidate(200);
                }
              } else if (payload.eventType === "INSERT") {
                const insertedRow = payload.new as RealtimeOrderRow;
                if (isUnpaidAppDraftOrder(insertedRow)) {
                  trackIgnoredDraft(insertedRow.id);
                  return;
                }
                scheduleInvalidate(200);
              } else {
                scheduleInvalidate(200);
              }
            } catch (err) {
              console.error("Error handling realtime order:", err);
            }
          },
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "order_items" },
          (payload) => {
            try {
              const itemRow = (
                payload.eventType === "DELETE" ? payload.old : payload.new
              ) as RealtimeOrderItemRow | null;
              if (isRecentlyIgnoredDraft(itemRow?.order_id)) {
                return;
              }

              if (payload.eventType === "UPDATE" && itemRow?.id) {
                const currentStoreId = storeIdRef.current;
                let foundInOrders = false;
                let foundInActive = false;

                queryClient.setQueryData(
                  ["orders", user.id, currentStoreId],
                  (old: Order[] | undefined) => {
                    const res = applyRealtimeOrderItemUpdate(old, itemRow);
                    foundInOrders = res.foundOrder;
                    return res.nextOrders;
                  },
                );
                queryClient.setQueryData(
                  ["active-orders", user.id, currentStoreId],
                  (old: Order[] | undefined) => {
                    const res = applyRealtimeOrderItemUpdate(old, itemRow);
                    foundInActive = res.foundOrder;
                    return res.nextOrders;
                  },
                );

                // Parche en memoria exitoso: 0 consultas extra cuando solo cambia is_completed en cocina
                if (foundInOrders || foundInActive) {
                  return;
                }
              }

              scheduleInvalidate(200);
            } catch (err) {
              console.error("Error handling realtime order item:", err);
            }
          },
        )
        .subscribe((status, err) => {
          if (disposed || ordersChannel !== channel) return;
          if (status === "SUBSCRIBED") {
            ordersReconnectAttempt = 0;
            ordersHealthy = true;
            setIsRealtimeHealthy(true);
            if (hadOrdersDisconnect) {
              hadOrdersDisconnect = false;
              scheduleInvalidate(50);
            }
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            hadOrdersDisconnect = true;
            ordersHealthy = false;
            setIsRealtimeHealthy(false);
            console.warn(
              `[Orders Realtime] Canal principal en estado ${status}:`,
              err?.message || err || "",
            );
            scheduleInvalidate(100);
            scheduleOrdersReconnect();
          }
        });

      ordersChannel = channel;
    };

    const connectPaymentsChannel = () => {
      if (disposed) return;
      if (paymentsReconnectTimer) {
        clearTimeout(paymentsReconnectTimer);
        paymentsReconnectTimer = null;
      }
      const prevChannel = paymentsChannel;
      paymentsChannel = null;
      cleanupChannel(prevChannel);

      const currentSeq = ++channelSeq;
      // Canal aislado para payments: un fallo en esta tabla nunca tumba orders/order_items
      const channel = supabase
        .channel(`payments-realtime-sync-${user.id}-${currentSeq}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "payments" },
          (payload) => {
            try {
              const eventType = payload.eventType as
                | "INSERT"
                | "UPDATE"
                | "DELETE";
              const paymentRow = (
                eventType === "DELETE" ? payload.old : payload.new
              ) as RealtimePaymentRow | null;
              if (!paymentRow?.id) {
                scheduleInvalidate(250);
                return;
              }

              const currentStoreId = storeIdRef.current;
              let foundInOrders = false;
              let foundInActive = false;

              queryClient.setQueryData(
                ["orders", user.id, currentStoreId],
                (old: Order[] | undefined) => {
                  const res = applyRealtimePaymentChange(
                    old,
                    paymentRow,
                    eventType,
                  );
                  foundInOrders = res.foundOrder;
                  return res.nextOrders;
                },
              );
              queryClient.setQueryData(
                ["active-orders", user.id, currentStoreId],
                (old: Order[] | undefined) => {
                  const res = applyRealtimePaymentChange(
                    old,
                    paymentRow,
                    eventType,
                  );
                  foundInActive = res.foundOrder;
                  return res.nextOrders;
                },
              );

              if (!foundInOrders && !foundInActive) {
                scheduleInvalidate(250);
              }
            } catch (err) {
              console.error("Error handling realtime payment:", err);
            }
          },
        )
        .subscribe((status, err) => {
          if (disposed || paymentsChannel !== channel) return;
          if (status === "SUBSCRIBED") {
            paymentsReconnectAttempt = 0;
            paymentsHealthy = true;
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            paymentsHealthy = false;
            console.warn(
              `[Payments Realtime] Canal secundario en estado ${status}:`,
              err?.message || err || "",
            );
            schedulePaymentsReconnect();
          }
        });

      paymentsChannel = channel;
    };

    const handleOnline = () => {
      if (disposed) return;
      scheduleInvalidate(50);
      if (!ordersHealthy) {
        ordersReconnectAttempt = 0;
        connectOrdersChannel();
      }
      if (!paymentsHealthy) {
        paymentsReconnectAttempt = 0;
        connectPaymentsChannel();
      }
    };

    const handleVisibilityChange = () => {
      if (disposed || typeof document === "undefined") return;
      if (document.visibilityState === "hidden") {
        hiddenSince = Date.now();
        return;
      }

      const sleptMs = hiddenSince ? Date.now() - hiddenSince : 0;
      hiddenSince = null;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;

      // Solo refetchear si Realtime estuvo caído o si la tablet/celular durmió >= 2 min
      if (!ordersHealthy || sleptMs >= 120_000) {
        scheduleInvalidate(50);
      }
      if (!ordersHealthy) {
        ordersReconnectAttempt = 0;
        connectOrdersChannel();
      }
      if (!paymentsHealthy) {
        paymentsReconnectAttempt = 0;
        connectPaymentsChannel();
      }
    };

    const connectTimer = setTimeout(() => {
      connectOrdersChannel();
      connectPaymentsChannel();
    }, 150);

    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      clearTimeout(connectTimer);
      if (debounceTimeout) clearTimeout(debounceTimeout);
      if (ordersReconnectTimer) clearTimeout(ordersReconnectTimer);
      if (paymentsReconnectTimer) clearTimeout(paymentsReconnectTimer);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      cleanupChannel(ordersChannel);
      cleanupChannel(paymentsChannel);
      ordersChannel = null;
      paymentsChannel = null;
    };
  }, [queryClient, user?.id, authLoading]);

  // Sincronización de pedidos guardados sin conexión
  const syncOfflineQueue = useCallback(async () => {
    const queue = getOfflineQueue();
    if (queue.length === 0) return;

    if ((window as { _isSyncingOrders?: boolean })._isSyncingOrders) return;
    (window as { _isSyncingOrders?: boolean })._isSyncingOrders = true;

    const toastId = toast.loading(
      "Sincronizando pedidos guardados sin internet...",
    );

    const failedItems: OfflineOrderQueueItem[] = [];

    for (const item of queue) {
      try {
        if (item.type === "delivery" && item.deliveryInfo) {
          const { data, error } = await withTimeout(
            supabase.rpc("create_order", {
              p_locator: item.locator,
              p_items: item.items as unknown as Json,
              p_notes: item.notes || null,
              p_store_id: storeId || null,
            }),
          );
          if (error) throw error;

          const createdOrder = data as unknown as {
            order_id: string;
            locator: string;
          };
          const itemsTotal = item.items.reduce(
            (s, i) => s + i.unit_price * i.quantity,
            0,
          );
          const grandTotal = itemsTotal + item.deliveryInfo.fee;

          const { data: updatedOrder, error: updateError } = await withTimeout(
            supabase
              .from("orders")
              .update({
                delivery_name: item.deliveryInfo.name,
                delivery_address: item.deliveryInfo.address,
                delivery_phone: item.deliveryInfo.phone,
                delivery_fee: item.deliveryInfo.fee,
                driver_id: item.deliveryInfo.driver_id || null,
                is_delivery: true,
                total: grandTotal,
              })
              .eq("id", createdOrder.order_id)
              .select("id")
              .maybeSingle(),
          );

          if (updateError) throw updateError;
          if (!updatedOrder) {
            throw new Error(
              "No se pudieron guardar los datos de domicilio (sin permisos)",
            );
          }
        } else {
          const { error } = await withTimeout(
            supabase.rpc("create_order", {
              p_locator: item.locator,
              p_items: item.items as unknown as Json,
              p_notes: item.notes || null,
              p_store_id: storeId || null,
            }),
          );
          if (error) throw error;
        }
      } catch (err) {
        console.error(
          `Error al sincronizar pedido sin conexión ${item.locator}:`,
          err,
        );
        failedItems.push(item);
      }
    }

    saveOfflineQueue(failedItems);
    (window as { _isSyncingOrders?: boolean })._isSyncingOrders = false;

    if (failedItems.length === 0) {
      toast.success(
        "¡Todos los pedidos sin conexión han sido sincronizados correctamente!",
        {
          id: toastId,
          duration: 4000,
        },
      );
    } else {
      toast.error(
        `No se pudieron sincronizar ${failedItems.length} pedidos. Se reintentará después.`,
        {
          id: toastId,
          duration: 4000,
        },
      );
    }

    queryClient.invalidateQueries({ queryKey: ["orders", user?.id, storeId] });
    queryClient.invalidateQueries({
      queryKey: ["active-orders", user?.id, storeId],
    });
  }, [queryClient, user?.id, storeId]);

  // Escuchar cambio a estado online
  useEffect(() => {
    window.addEventListener("online", syncOfflineQueue);
    return () => {
      window.removeEventListener("online", syncOfflineQueue);
    };
  }, [syncOfflineQueue]);

  // Polling como plan de respaldo cada 30 segundos
  useEffect(() => {
    const interval = setInterval(() => {
      if (navigator.onLine) {
        syncOfflineQueue();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [syncOfflineQueue]);

  const addOrder = useCallback(
    async (
      locator: string,
      items: OrderItemInput[],
      notes?: string,
    ): Promise<boolean> => {
      const tempId = crypto.randomUUID();
      const total_amount = items.reduce(
        (sum, i) =>
          sum + (Number(i.unit_price) || 0) * (Number(i.quantity) || 0),
        0,
      );
      const newOrderOptimistic = {
        id: tempId,
        user_id: user?.id || null,
        locator,
        status: "pendiente" as OrderStatus,
        total_amount,
        total: total_amount,
        notes: notes || null,
        isOptimistic: false,
        isOfflinePending: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        profiles: user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
              avatar_url: user.avatar_url,
              is_active: user.is_active,
              store_id: user.store_id,
              created_at: user.created_at,
              updated_at: user.updated_at,
            }
          : null,
        order_items: items.map((i) => ({
          id: crypto.randomUUID(),
          order_id: tempId,
          product_id: i.product_id,
          quantity: i.quantity,
          unit_price: i.unit_price,
          subtotal: i.unit_price * i.quantity,
          notes: i.notes || null,
          customizations: null,
          extras: null,
          created_at: new Date().toISOString(),
          products: {
            id: i.product_id,
            category_id: null,
            name: "Cargando productos...",
            description: null,
            price: i.unit_price,
            image_url: null,
            is_active: true,
            available: true,
            created_at: new Date().toISOString(),
            categories: {
              id: "",
              name: "",
              description: null,
              is_active: true,
              created_at: new Date().toISOString(),
            },
          } as unknown as ProductWithCategory,
        })),
      } as Order;

      // Si no hay red, guardar en cola local de inmediato
      if (!navigator.onLine) {
        const queueItem: OfflineOrderQueueItem = {
          id: tempId,
          type: "standard",
          locator,
          items,
          notes,
          order: newOrderOptimistic,
        };
        const queue = getOfflineQueue();
        queue.push(queueItem);
        saveOfflineQueue(queue);

        toast.warning(
          `Pedido ${locator} guardado localmente (sin internet). Se sincronizará automáticamente al restablecerse la red.`,
          {
            duration: 7000,
          },
        );

        const updateList = (old: Order[] | undefined) => [
          newOrderOptimistic,
          ...(old || []),
        ];
        queryClient.setQueryData(["orders", user?.id, storeId], updateList);
        queryClient.setQueryData(
          ["active-orders", user?.id, storeId],
          updateList,
        );
        return true;
      }

      // Flujo normal con soporte de fallo de internet imprevisto
      const updateList = (old: Order[] | undefined) => [
        { ...newOrderOptimistic, isOfflinePending: false, isOptimistic: true },
        ...(old || []),
      ];
      queryClient.setQueryData(["orders", user?.id, storeId], updateList);
      queryClient.setQueryData(
        ["active-orders", user?.id, storeId],
        updateList,
      );

      try {
        const { data, error } = await withTimeout(
          supabase.rpc("create_order", {
            p_locator: locator,
            p_items: items as unknown as Json,
            p_notes: notes || null,
            p_store_id: storeId || null,
          }),
        );

        if (error) throw error;

        const createdOrder = data as unknown as { locator: string };
        toast.success(`Pedido ${createdOrder?.locator || locator} enviado`);
        queryClient.invalidateQueries({
          queryKey: ["orders", user?.id, storeId],
        });
        queryClient.invalidateQueries({
          queryKey: ["active-orders", user?.id, storeId],
        });
        return true;
      } catch (e: unknown) {
        const err = e as { message?: string; status?: number };
        console.warn("Fallo al enviar pedido, analizando conexión:", err);
        const isNetworkError =
          !navigator.onLine ||
          err.message?.includes("Failed to fetch") ||
          err.status === 0;

        if (isNetworkError) {
          const queueItem: OfflineOrderQueueItem = {
            id: tempId,
            type: "standard",
            locator,
            items,
            notes,
            order: newOrderOptimistic,
          };
          const queue = getOfflineQueue();
          queue.push(queueItem);
          saveOfflineQueue(queue);

          toast.warning(
            `Bajón de internet detectado. Pedido ${locator} guardado localmente y en espera de red.`,
            {
              duration: 7000,
            },
          );

          const updateListOffline = (old: Order[] | undefined) => [
            newOrderOptimistic,
            ...(old || []).filter((o) => o.id !== tempId),
          ];
          queryClient.setQueryData(
            ["orders", user?.id, storeId],
            updateListOffline,
          );
          queryClient.setQueryData(
            ["active-orders", user?.id, storeId],
            updateListOffline,
          );
          return true;
        } else {
          toast.error(`Error: ${err.message || "Error al crear el pedido"}`);
          queryClient.invalidateQueries({
            queryKey: ["orders", user?.id, storeId],
          });
          queryClient.invalidateQueries({
            queryKey: ["active-orders", user?.id, storeId],
          });
          return false;
        }
      }
    },
    [user, queryClient, storeId],
  );

  const addDeliveryOrder = useCallback(
    async (
      locator: string,
      items: OrderItemInput[],
      deliveryInfo: {
        name: string;
        address: string;
        phone: string;
        fee: number;
        driver_id?: string;
      },
      notes?: string,
    ): Promise<boolean> => {
      const tempId = crypto.randomUUID();
      const itemsTotal = items.reduce(
        (s, i) => s + (Number(i.unit_price) || 0) * (Number(i.quantity) || 0),
        0,
      );
      const grandTotal = itemsTotal + (Number(deliveryInfo.fee) || 0);

      const newOrderOptimistic = {
        id: tempId,
        user_id: user?.id || null,
        locator,
        status: "pendiente" as OrderStatus,
        total_amount: grandTotal,
        total: grandTotal,
        notes: notes || null,
        isOptimistic: false,
        isOfflinePending: true,
        is_delivery: true,
        delivery_name: deliveryInfo.name,
        delivery_address: deliveryInfo.address,
        delivery_phone: deliveryInfo.phone,
        delivery_fee: deliveryInfo.fee,
        driver_id: deliveryInfo.driver_id || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        profiles: user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
              avatar_url: user.avatar_url,
              is_active: user.is_active,
              store_id: user.store_id,
              created_at: user.created_at,
              updated_at: user.updated_at,
            }
          : null,
        order_items: items.map((i) => ({
          id: crypto.randomUUID(),
          order_id: tempId,
          product_id: i.product_id,
          quantity: i.quantity,
          unit_price: i.unit_price,
          subtotal: i.unit_price * i.quantity,
          notes: i.notes || null,
          customizations: null,
          extras: null,
          created_at: new Date().toISOString(),
          products: {
            id: i.product_id,
            category_id: null,
            name: "Cargando productos...",
            description: null,
            price: i.unit_price,
            image_url: null,
            is_active: true,
            available: true,
            created_at: new Date().toISOString(),
          } as unknown as ProductWithCategory,
        })),
      } as Order;

      // Si no hay red, guardar en cola local de inmediato
      if (!navigator.onLine) {
        const queueItem: OfflineOrderQueueItem = {
          id: tempId,
          type: "delivery",
          locator,
          items,
          notes,
          deliveryInfo,
          order: newOrderOptimistic,
        };
        const queue = getOfflineQueue();
        queue.push(queueItem);
        saveOfflineQueue(queue);

        toast.warning(
          `Domicilio ${locator} guardado localmente (sin internet). Se enviará al restablecerse la red.`,
          {
            duration: 7000,
          },
        );

        const updateList = (old: Order[] | undefined) => [
          newOrderOptimistic,
          ...(old || []),
        ];
        queryClient.setQueryData(["orders", user?.id, storeId], updateList);
        queryClient.setQueryData(
          ["active-orders", user?.id, storeId],
          updateList,
        );
        return true;
      }

      let createdOrderId: string | null = null;
      let createdLocator: string | null = null;

      try {
        const { data, error } = await withTimeout(
          supabase.rpc("create_order", {
            p_locator: locator,
            p_items: items as unknown as Json,
            p_notes: notes || null,
            p_store_id: storeId || null,
          }),
        );

        if (error) throw error;

        const createdOrder = data as unknown as {
          order_id: string;
          locator: string;
        };
        createdOrderId = createdOrder.order_id;
        createdLocator = createdOrder.locator;

        const { data: updatedOrder, error: updateError } = await withTimeout(
          supabase
            .from("orders")
            .update({
              delivery_name: deliveryInfo.name,
              delivery_address: deliveryInfo.address,
              delivery_phone: deliveryInfo.phone,
              delivery_fee: deliveryInfo.fee,
              driver_id: deliveryInfo.driver_id || null,
              is_delivery: true,
              total: grandTotal,
            })
            .eq("id", createdOrder.order_id)
            .select("id")
            .maybeSingle(),
        );

        if (updateError) throw updateError;
        if (!updatedOrder) {
          throw new Error(
            "No tienes permisos para guardar los datos de domicilio en este pedido",
          );
        }

        toast.success(
          `🛵 Domicilio ${createdOrder?.locator || locator} creado`,
        );
        queryClient.invalidateQueries({
          queryKey: ["orders", user?.id, storeId],
        });
        queryClient.invalidateQueries({
          queryKey: ["active-orders", user?.id, storeId],
        });
        return true;
      } catch (e: unknown) {
        const err = e as { message?: string; status?: number };
        console.warn("Fallo al crear domicilio, analizando conexión:", err);
        const isNetworkError =
          !navigator.onLine ||
          err.message?.includes("Failed to fetch") ||
          err.status === 0;

        if (!createdOrderId && isNetworkError) {
          const queueItem: OfflineOrderQueueItem = {
            id: tempId,
            type: "delivery",
            locator,
            items,
            notes,
            deliveryInfo,
            order: newOrderOptimistic,
          };
          const queue = getOfflineQueue();
          queue.push(queueItem);
          saveOfflineQueue(queue);

          toast.warning(
            `Bajón de internet. Domicilio ${locator} en cola local para sincronización.`,
            {
              duration: 7000,
            },
          );

          const updateListOffline = (old: Order[] | undefined) => [
            newOrderOptimistic,
            ...(old || []),
          ];
          queryClient.setQueryData(
            ["orders", user?.id, storeId],
            updateListOffline,
          );
          queryClient.setQueryData(
            ["active-orders", user?.id, storeId],
            updateListOffline,
          );
          return true;
        } else {
          if (createdOrderId) {
            toast.error(
              `Pedido ${createdLocator || locator} creado, pero falló guardar datos de domicilio: ${err.message || "Error al actualizar"}`,
            );
          } else {
            toast.error(`Error: ${err.message || "Error al crear domicilio"}`);
          }
          queryClient.invalidateQueries({
            queryKey: ["orders", user?.id, storeId],
          });
          queryClient.invalidateQueries({
            queryKey: ["active-orders", user?.id, storeId],
          });
          return false;
        }
      }
    },
    [user, queryClient, storeId],
  );

  const updateOrder = useCallback(
    async (
      orderId: string,
      locator: string,
      items: OrderItemInput[],
      notes?: string,
      deliveryInfo?: {
        name?: string;
        address?: string;
        phone?: string;
        fee?: number;
        driver_id?: string;
      },
    ) => {
      const itemsTotal = items.reduce(
        (s, i) => s + (Number(i.unit_price) || 0) * (Number(i.quantity) || 0),
        0,
      );
      const grandTotal = itemsTotal + (Number(deliveryInfo?.fee) || 0);

      const { error } = await withTimeout(
        supabase.rpc("update_order", {
          p_order_id: orderId,
          p_locator: locator,
          p_items: items as unknown as Json,
          p_notes: notes || null,
        }),
      ).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : "Error de conexión";
        toast.error(`Error: ${msg}`);
        throw err;
      });
      if (error) {
        toast.error(`Error: ${error.message}`);
        throw error;
      }

      const updatePayload: UpdateDto<"orders"> = {
        total: grandTotal,
      };

      if (deliveryInfo) {
        updatePayload.delivery_name = deliveryInfo.name || null;
        updatePayload.delivery_address = deliveryInfo.address || null;
        updatePayload.delivery_phone = deliveryInfo.phone || null;
        updatePayload.delivery_fee = Number(deliveryInfo.fee) || 0;
        updatePayload.driver_id = deliveryInfo.driver_id || null;
        updatePayload.is_delivery = true;
      }

      const { data: updatedOrder, error: updateOrderError } = await withTimeout(
        supabase
          .from("orders")
          .update(updatePayload)
          .eq("id", orderId)
          .select("id")
          .maybeSingle(),
      ).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : "Error de conexión";
        toast.error(`Error al actualizar total del pedido: ${msg}`);
        throw err;
      });

      if (updateOrderError) {
        toast.error(
          `Error al actualizar total del pedido: ${updateOrderError.message}`,
        );
        throw updateOrderError;
      }
      if (!updatedOrder) {
        const msg =
          "No se pudo actualizar el pedido (verifica permisos de tu rol)";
        toast.error(msg);
        throw new Error(msg);
      }

      toast.success("Pedido actualizado");
      queryClient.invalidateQueries({
        queryKey: ["orders", user?.id, storeId],
      });
      queryClient.invalidateQueries({
        queryKey: ["active-orders", user?.id, storeId],
      });
    },
    [queryClient, user?.id, storeId],
  );

  const updateOrderStatus = useCallback(
    async (
      orderId: string,
      status: OrderStatus,
      reason?: string,
    ): Promise<boolean> => {
      const previousOrders = queryClient.getQueryData([
        "orders",
        userId,
        storeId,
      ]);
      const previousActive = queryClient.getQueryData([
        "active-orders",
        userId,
        storeId,
      ]);

      const updateFn = (old: Order[] | undefined) => {
        if (!old) return old;
        if (["entregado", "cancelado"].includes(status))
          return old.filter((o) => o.id !== orderId);
        return old.map((o) => (o.id === orderId ? { ...o, status } : o));
      };

      queryClient.setQueryData(["active-orders", userId, storeId], updateFn);
      queryClient.setQueryData(["orders", userId, storeId], updateFn);

      try {
        let rpcRes = await withTimeout(
          supabase.rpc("update_order_status", {
            p_order_id: orderId,
            p_status: status as string,
            p_reason: reason?.trim() || null,
          }),
        );

        // Fallback si la versión en base de datos aún no tiene la firma con p_reason
        if (
          rpcRes.error &&
          (rpcRes.error.message?.includes("p_reason") ||
            rpcRes.error.code === "PGRST202")
        ) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          rpcRes = await withTimeout((supabase.rpc as any)("update_order_status", {
            p_order_id: orderId,
            p_status: status as string,
          }));
        }

        if (rpcRes.error) {
          toast.error(`Error: ${rpcRes.error.message}`);
          queryClient.setQueryData(["orders", userId, storeId], previousOrders);
          queryClient.setQueryData(
            ["active-orders", userId, storeId],
            previousActive,
          );
          return false;
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : "Error al actualizar estado";
        toast.error(`Error: ${message}`);
        queryClient.setQueryData(["orders", userId, storeId], previousOrders);
        queryClient.setQueryData(
          ["active-orders", userId, storeId],
          previousActive,
        );
        return false;
      }

      toast.success(`Pedido: ${STATUS_LABELS[status]}`);
      queryClient.invalidateQueries({
        queryKey: ["active-orders", userId, storeId],
      });
      queryClient.invalidateQueries({
        queryKey: ["orders", userId, storeId],
      });
      return true;
    },
    [queryClient, userId, storeId],
  );

  const dispatchOrder = useCallback(
    async (orderId: string) => {
      const previousOrders = queryClient.getQueryData([
        "orders",
        user?.id,
        storeId,
      ]);
      const previousActive = queryClient.getQueryData([
        "active-orders",
        user?.id,
        storeId,
      ]);

      const updateFn = (old: Order[] | undefined) => {
        if (!old) return old;
        return old.map((o) =>
          o.id === orderId ? { ...o, is_dispatched: true } : o,
        );
      };

      queryClient.setQueryData(["orders", user?.id, storeId], updateFn);
      queryClient.setQueryData(["active-orders", user?.id, storeId], updateFn);

      try {
        const { data: dispatchedOrder, error } = await withTimeout(
          supabase
            .from("orders")
            .update({ is_dispatched: true })
            .eq("id", orderId)
            .select("id")
            .maybeSingle(),
        );

        if (error) throw error;
        if (!dispatchedOrder) {
          throw new Error("No tienes permisos para despachar este domicilio");
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : "Error desconocido";
        toast.error(`Error al despachar: ${message}`);
        queryClient.setQueryData(["orders", user?.id, storeId], previousOrders);
        queryClient.setQueryData(
          ["active-orders", user?.id, storeId],
          previousActive,
        );
        return;
      }
      toast.success("Domicilio despachado (en camino) 🛵");
    },
    [queryClient, user?.id, storeId],
  );

  const toggleOrderItem = useCallback(
    async (itemId: string, completed: boolean) => {
      const previousOrders = queryClient.getQueryData([
        "orders",
        user?.id,
        storeId,
      ]);
      const previousActive = queryClient.getQueryData([
        "active-orders",
        user?.id,
        storeId,
      ]);

      const updateFn = (old: Order[] | undefined) => {
        if (!old) return old;
        return old.map((order) => {
          if (!order.order_items?.some((item) => item.id === itemId))
            return order;
          return {
            ...order,
            order_items: order.order_items.map((item) =>
              item.id === itemId ? { ...item, is_completed: completed } : item,
            ),
          };
        });
      };

      queryClient.setQueryData(["orders", user?.id, storeId], updateFn);
      queryClient.setQueryData(["active-orders", user?.id, storeId], updateFn);

      const { error } = await supabase.rpc("toggle_order_item_completed", {
        p_item_id: itemId,
        p_completed: completed,
      });

      if (error) {
        toast.error(`Error: ${error.message}`);
        queryClient.setQueryData(["orders", user?.id, storeId], previousOrders);
        queryClient.setQueryData(
          ["active-orders", user?.id, storeId],
          previousActive,
        );
      }
    },
    [queryClient, user?.id, storeId],
  );

  const processPayment = useCallback(
    async (
      orderId: string,
      method: string,
      amountReceived: number,
      breakdown?: {
        efectivo?: number;
        tarjeta?: number;
        nequi?: number;
        tarjeta_credito?: number;
        tarjeta_debito?: number;
        daviplata?: number;
      },
      targetStatus: OrderStatus | null = "en_preparacion",
    ) => {
      const cardAmt =
        (breakdown?.tarjeta || 0) +
        (breakdown?.tarjeta_credito || 0) +
        (breakdown?.tarjeta_debito || 0);
      const transferAmt = (breakdown?.nequi || 0) + (breakdown?.daviplata || 0);

      try {
        const { error: paymentError } = await withTimeout(
          supabase.rpc("process_payment", {
            p_order_id: orderId,
            p_method: method,
            p_amount_received: amountReceived,
            p_amt_efectivo: breakdown?.efectivo || 0,
            p_amt_tarjeta: cardAmt,
            p_amt_nequi: transferAmt,
          }),
        );
        if (paymentError) {
          toast.error(`Error de pago: ${paymentError.message}`);
          return false;
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : "Error de conexión al pagar";
        toast.error(`Error de pago: ${message}`);
        return false;
      }
      if (targetStatus) {
        await updateOrderStatus(orderId, targetStatus);

        // Fire-and-forget: deducir stock de materia prima vía recetas
        // No bloquea el flujo de pago — errores se logean silenciosamente
        if (targetStatus === "en_preparacion") {
          deductStockFromOrder(orderId)
            .then((result) => {
              if (
                result.low_stock_alerts &&
                result.low_stock_alerts.length > 0
              ) {
                toast.warning(
                  `⚠️ Alerta de Stock Negativo en: ${result.low_stock_alerts.join(", ")}`,
                  {
                    duration: 6000,
                  },
                );

                // Insert notifications for each low stock item
                result.low_stock_alerts.forEach(async (materialName) => {
                  const storeTag = storeName ? ` [${storeName}]` : "";
                  const { error } = await supabase
                    .from("notifications")
                    .insert({
                      title: `Stock Mínimo Alcanzado${storeTag}`,
                      message: `El insumo ${materialName} se está quedando sin stock en ${storeName || "la tienda"} tras un pedido reciente.`,
                      type: "warning",
                      user_id: userId,
                      company_id: storeCompanyId || null,
                    });
                  if (error) {
                    console.error(
                      "Error creating low stock notification",
                      error,
                    );
                  }
                });
              }
            })
            .catch((err: unknown) => {
              console.warn("[Inventory] Error al descontar stock:", err);
            });
        }
      }
      toast.success("Pago procesado");
      if (!targetStatus) {
        queryClient.invalidateQueries({
          queryKey: ["orders", userId, storeId],
        });
        queryClient.invalidateQueries({
          queryKey: ["active-orders", userId, storeId],
        });
      }
      return true;
    },
    [
      queryClient,
      userId,
      storeId,
      updateOrderStatus,
      storeName,
      storeCompanyId,
    ],
  );

  const getOrdersByStatus = useCallback(
    (...statuses: OrderStatus[]) =>
      activeOrders.filter((o) => statuses.includes(o.status)),
    [activeOrders],
  );

  const getCompletedOrders = useCallback(
    () =>
      filterPosVisibleOrders(orders).filter((o) =>
        ["entregado", "cancelado"].includes(o.status),
      ),
    [orders],
  );

  const handleRefreshOrders = useCallback(async () => {
    await refreshOrders();
  }, [refreshOrders]);

  const value = useMemo(
    () => ({
      orders,
      activeOrders,
      loading: loadingOrders,
      loadingActive,
      addOrder,
      addDeliveryOrder,
      updateOrder,
      updateOrderStatus,
      dispatchOrder,
      toggleOrderItem,
      processPayment,
      getOrdersByStatus,
      getCompletedOrders,
      refreshOrders: handleRefreshOrders,
    }),
    [
      orders,
      activeOrders,
      loadingOrders,
      loadingActive,
      addOrder,
      addDeliveryOrder,
      updateOrder,
      updateOrderStatus,
      dispatchOrder,
      toggleOrderItem,
      processPayment,
      getOrdersByStatus,
      getCompletedOrders,
      handleRefreshOrders,
    ],
  );

  return (
    <OrderContext.Provider value={value}>{children}</OrderContext.Provider>
  );
}

export function useOrders() {
  const ctx = useContext(OrderContext);
  if (!ctx) throw new Error("useOrders must be used within OrderProvider");
  return ctx;
}
