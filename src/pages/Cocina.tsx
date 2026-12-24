import { useState, useEffect } from "react";
import { useOrders } from "@/context/OrderContext";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { toast } from "sonner";
import {
  ChefHat,
  Loader2,
  CheckCircle,
  Flame,
  BellRing,
  Clock,
  AlertTriangle,
  AlertCircle,
  Truck,
  MapPin,
  Smartphone,
  ShoppingBag,
} from "lucide-react";
import type { OrderStatus, Order } from "@/types";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { cn } from "@/lib/utils";
import {
  isAppOrder,
  isUnpaidCashOnDeliveryAppOrder,
  isUnpaidPayInStoreAppOrder,
} from "@/lib/orderUtils";

const OrderTimer = ({ createdAt }: { createdAt: string }) => {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = new Date(createdAt).getTime();
    const tick = () => {
      setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    };
    tick();
    const intervalId = setInterval(tick, 1000);
    return () => clearInterval(intervalId);
  }, [createdAt]);

  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;

  let state: "normal" | "warning" | "danger" = "normal";
  if (minutes >= 10) state = "danger";
  else if (minutes >= 5) state = "warning";

  const config = {
    normal: {
      colors: "text-muted-foreground/60 bg-white/50 border-accent/10",
      icon: <Clock className="h-3 w-3" />,
    },
    warning: {
      colors: "text-yellow-600 font-bold bg-yellow-500/10 border-yellow-500/30",
      icon: <AlertTriangle className="h-3 w-3" />,
    },
    danger: {
      colors:
        "text-red-600 font-black bg-red-500/10 border-red-500/30 animate-pulse shadow-sm",
      icon: <AlertCircle className="h-3 w-3" />,
    },
  }[state];

  return (
    <div
      className={cn(
        "flex items-center gap-1.5 text-[11px] font-mono tracking-widest px-2 py-0.5 rounded-md border shrink-0 transition-colors duration-300",
        config.colors,
      )}
    >
      {config.icon}
      <span>
        {minutes.toString().padStart(2, "0")}:
        {seconds.toString().padStart(2, "0")}
      </span>
    </div>
  );
};

export default function Cocina() {
  const { getOrdersByStatus, updateOrderStatus, toggleOrderItem } = useOrders();
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [dismissedSalidaIds, setDismissedSalidaIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem("kds_dismissed_salida");
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const enPreparacion =
    getOrdersByStatus("en_preparacion", "confirmado") || [];
  const listos = (getOrdersByStatus("listo") || []).filter(
    (o) => !dismissedSalidaIds.has(o.id) && (!o.is_delivery || !o.is_dispatched),
  );

  const handleDismissDeliveryFromKitchen = (orderId: string) => {
    setDismissedSalidaIds((prev) => {
      const next = new Set(prev).add(orderId);
      try {
        localStorage.setItem("kds_dismissed_salida", JSON.stringify([...next]));
      } catch (err) {
        console.warn("Error saving dismissed salida:", err);
      }
      return next;
    });
    toast.success("Domicilio listo y retirado de cocina");
  };

  const handleUpdateStatus = async (orderId: string, status: OrderStatus) => {
    if (updatingIds.has(orderId)) return;

    setUpdatingIds((prev) => {
      const next = new Set(prev);
      next.add(orderId);
      return next;
    });

    try {
      await updateOrderStatus(orderId, status);
    } finally {
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
    }
  };

  const renderOrderCard = (order: Order, idx: number, isSalida = false) => {
    const validItems = (order.order_items ?? []).filter(
      (item) => item != null && item.products != null,
    );
    const allChecked =
      validItems.length > 0 && validItems.every((item) => item.is_completed);
    const unpaidStoreApp = isUnpaidPayInStoreAppOrder(order);
    const unpaidCashDeliveryApp = isUnpaidCashOnDeliveryAppOrder(order);

    return (
      <div
        key={order.id}
        className={cn(
          "pos-card overflow-hidden border-2 p-2 lg:p-3 group animate-in fade-in slide-in-from-bottom-2 duration-300 fill-mode-both flex flex-col min-h-fit",
          order.is_delivery
            ? "border-l-4 border-l-purple-600 bg-purple-50/15 border-purple-500/20"
            : isSalida
              ? "border-l-4 border-l-green-500 bg-green-50/10"
              : "border-l-4 border-l-preparing",
        )}
        style={{ animationDelay: `${idx * 50}ms` }}
      >
        <div className="flex items-start justify-between mb-2.5 gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div
              className={cn(
                "h-10 w-10 shrink-0 rounded-xl flex items-center justify-center font-black text-base shadow-inner",
                order.is_delivery
                  ? "bg-purple-600 text-white shadow-purple-500/20"
                  : isSalida
                    ? "bg-green-500 text-white"
                    : "bg-preparing/10 text-preparing",
              )}
            >
              {order.locator}
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[8px] font-black text-muted-foreground/40 tracking-widest uppercase mb-0.5">
                {order.is_delivery ? (
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[7px] font-black bg-purple-600 text-white px-1.5 py-0.5 rounded uppercase tracking-wider shadow-sm">
                      <Truck className="h-2.5 w-2.5" strokeWidth={2.5} /> DOMICILIO
                    </span>
                    {isAppOrder(order) && (
                      <span className="inline-flex items-center gap-1 text-[7px] font-black bg-blue-600 text-white px-1.5 py-0.5 rounded uppercase tracking-wider shadow-sm">
                        <Smartphone className="h-2.5 w-2.5" strokeWidth={2.5} /> APP
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="inline-flex items-center gap-1">
                      {isSalida ? (
                        <BellRing className="h-2.5 w-2.5 shrink-0" />
                      ) : (
                        <Flame className="h-2.5 w-2.5 animate-pulse shrink-0" />
                      )}
                      <span>{isSalida ? "LISTO" : "FUEGO"}</span>
                    </span>
                    {isAppOrder(order) && (
                      <span className="inline-flex items-center gap-1 text-[7px] font-black bg-blue-600 text-white px-1.5 py-0.5 rounded uppercase tracking-wider shadow-sm">
                        <Smartphone className="h-2.5 w-2.5" strokeWidth={2.5} /> APP
                      </span>
                    )}
                    {!order.is_delivery && isAppOrder(order) && (
                      <span className="inline-flex items-center gap-1 text-[7px] font-black bg-amber-500 text-white px-1.5 py-0.5 rounded uppercase tracking-wider shadow-sm">
                        <ShoppingBag className="h-2.5 w-2.5" strokeWidth={2.5} /> RECOGER
                      </span>
                    )}
                  </div>
                )}
              </div>
              <span className="text-[10px] font-black text-primary/70 uppercase truncate">
                {order.is_delivery || isAppOrder(order)
                  ? `Cliente: ${order.delivery_name || (order.is_delivery ? "Domicilio" : "App")}`
                  : (order.profiles?.name || "Kiosko")}
              </span>
              {(unpaidStoreApp || unpaidCashDeliveryApp) && (
                <span className="inline-flex items-center gap-1 text-[8px] font-black bg-red-600 text-white px-1.5 py-0.5 rounded uppercase tracking-wider mt-1 w-fit shadow-xs">
                  <AlertCircle className="h-2.5 w-2.5 shrink-0" />{" "}
                  {unpaidCashDeliveryApp
                    ? "NO PAGADO • CONTRAENTREGA (PUERTA)"
                    : "NO PAGADO • COBRAR EN TIENDA"}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <OrderTimer createdAt={order.created_at} />
            <StatusBadge
              status={order.status}
              className="h-4 text-[7px] px-1.5 py-0"
            />
          </div>
        </div>

        {order.is_delivery && order.delivery_address && (
          <div className="flex items-center gap-1 text-[8px] font-semibold text-purple-700/80 bg-purple-500/5 px-2 py-1 rounded-md border border-purple-500/10 mb-2 truncate">
            <MapPin className="h-2.5 w-2.5 shrink-0 text-purple-500" />
            <span className="truncate">{order.delivery_address}</span>
          </div>
        )}

        <div
          className={cn(
            "space-y-1 mb-3 p-2 rounded-lg border shadow-inner flex-1",
            order.is_delivery
              ? "bg-white/70 border-purple-500/10"
              : isSalida
                ? "bg-white/60 border-green-500/10"
                : "bg-preparing/5 border-preparing/10",
          )}
        >
          {validItems.map((item) => (
            <div
              key={item.id}
              className={cn(
                "flex gap-1.5 text-[10px] lg:text-[11px] items-start py-0.5 px-1 rounded transition-all",
                !isSalida && "cursor-pointer hover:bg-preparing/5",
                item.is_completed && "opacity-40",
              )}
              onClick={() => {
                if (!isSalida) {
                  toggleOrderItem(item.id, !item.is_completed);
                }
              }}
            >
              <span
                className={cn(
                  "font-black h-5 min-w-5 px-1 rounded flex items-center justify-center border text-[8px]",
                  item.is_completed
                    ? "bg-preparing text-white border-transparent"
                    : "bg-white text-primary border-accent/10",
                )}
              >
                {item.quantity}
              </span>
              <div className="flex-1 min-w-0">
                <p
                  className={cn(
                    "font-bold leading-tight truncate",
                    item.is_completed && "line-through",
                  )}
                >
                  {item.products?.name}
                </p>
                {item.notes && (
                  <p className="text-[8px] text-muted-foreground italic leading-tight mt-0.5 line-clamp-1">
                    "{item.notes}"
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        <Button
          size="sm"
          className={cn(
            "w-full rounded-lg h-8 font-black text-[9px] uppercase tracking-widest shadow-sm transition-all active:scale-95",
            isSalida
              ? order.is_delivery
                ? "bg-purple-600 hover:bg-purple-700 text-white"
                : unpaidStoreApp
                  ? "bg-amber-500 hover:bg-amber-600 text-white"
                  : "bg-green-500 hover:bg-green-600 text-white"
              : allChecked
                ? "bg-green-500 hover:bg-green-600 text-white"
                : "bg-accent/20 text-muted-foreground/30 cursor-not-allowed",
          )}
          onClick={() => {
            if (isSalida) {
              if (order.is_delivery) {
                handleDismissDeliveryFromKitchen(order.id);
              } else if (unpaidStoreApp) {
                toast.warning(
                  "Este pedido tiene pago pendiente en tienda. Cóbrenlo desde Caja antes de entregar.",
                );
              } else {
                handleUpdateStatus(order.id, "entregado");
              }
            } else if (allChecked) {
              handleUpdateStatus(order.id, "listo");
            }
          }}
          disabled={updatingIds.has(order.id) || (!isSalida && !allChecked)}
        >
          {updatingIds.has(order.id) ? (
            <Loader2 className="h-3 w-3 mr-2 animate-spin" />
          ) : isSalida && !order.is_delivery && unpaidStoreApp ? (
            <AlertTriangle className="h-3 w-3 mr-1.5" />
          ) : (
            <CheckCircle className="h-3 w-3 mr-2" />
          )}
          {isSalida
            ? order.is_delivery
              ? "LISTO"
              : unpaidStoreApp
                ? "COBRAR EN CAJA"
                : "ENTREGAR"
            : "TERMINAR"}
        </Button>
      </div>
    );
  };

  return (
    <div className="section-container min-h-[calc(100vh-6rem)] pb-20 animate-in fade-in duration-300 space-y-4 max-w-[98vw] mx-auto">
      {/* Compact Header & Stats */}
      <div className="sticky top-18 z-30 bg-white/80 backdrop-blur-xl border border-white shadow-strong rounded-2xl p-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 px-2">
          <ChefHat className="h-5 w-5 text-primary" />
          <h1 className="text-lg font-black tracking-tighter text-foreground">
            Kitchen KDS
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {[
            {
              label: "CALOR",
              count: enPreparacion.length,
              color: "text-preparing",
              bg: "bg-preparing/5",
            },
            {
              label: "SALIDA",
              count: listos.length,
              color: "text-green-600",
              bg: "bg-green-500/5",
            },
          ].map((stat, i) => (
            <div
              key={i}
              className={cn(
                "flex items-center gap-2 px-3 py-1 rounded-lg border border-accent/10 shadow-sm",
                stat.bg,
              )}
            >
              <span
                className={cn(
                  "text-xl font-black tracking-tighter",
                  stat.color,
                )}
              >
                {stat.count}
              </span>
              <span className="text-[8px] font-black uppercase text-muted-foreground/40 tracking-widest hidden sm:block">
                {stat.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      <ErrorBoundary>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Column 1: Estación de Calor (3/4 of space) */}
          <div className="lg:col-span-9 space-y-3">
            <div className="flex items-center justify-between px-2">
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-preparing animate-pulse shadow-sm" />
                <h3 className="text-[9px] font-black uppercase tracking-[0.2em] text-preparing/80">
                  ESTACIÓN DE CALOR
                </h3>
              </div>
              <span className="bg-preparing/5 text-preparing font-black px-2 py-0.5 rounded-full text-[9px]">
                {enPreparacion.length} EN COLA
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
              {enPreparacion.map((order, idx) => renderOrderCard(order, idx))}
              {enPreparacion.length === 0 && (
                <div className="col-span-full py-20 flex flex-col items-center justify-center opacity-20 grayscale scale-75">
                  <Flame className="h-12 w-12 mb-2" />
                  <p className="text-xs font-black tracking-widest">
                    SIN PEDIDOS AL FUEGO
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Column 2: Estación de Salida (1/4 of space) */}
          <div className="lg:col-span-3 space-y-3 border-l-2 border-dashed border-accent/10 pl-2 lg:pl-4">
            <div className="flex items-center justify-between px-2">
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-green-500 shadow-sm" />
                <h3 className="text-[9px] font-black uppercase tracking-[0.2em] text-green-600">
                  ESTACIÓN DE SALIDA
                </h3>
              </div>
              <span className="bg-green-500/5 text-green-600 font-black px-2 py-0.5 rounded-full text-[9px]">
                {listos.length}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {listos.map((order, idx) => renderOrderCard(order, idx, true))}
              {listos.length === 0 && (
                <div className="py-10 flex flex-col items-center justify-center opacity-10">
                  <BellRing className="h-8 w-8 mb-2" />
                  <p className="text-[10px] font-black">NADA LISTO</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </ErrorBoundary>
    </div>
  );
}
