/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useCallback, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import type { Notification } from "@/types";
import { useStore } from "@/context/StoreContext";
import { useCompany } from "@/context/CompanyContext";

export interface NotificationContextType {
  notifications: Notification[];
  unreadCount: number;
  markAllRead: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  clearNotifications: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

function playNotificationSound() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 800;
    osc.type = "sine";
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Audio not available
  }
}

export function isNotificationForStore(
  n: { title?: string | null; message?: string | null },
  storeSlug: string | undefined,
): boolean {
  if (!storeSlug) return true;

  const title = (n.title || "").toLowerCase();
  const msg = (n.message || "").toLowerCase();
  const text = `${title} ${msg}`;

  const slug = storeSlug.toLowerCase().trim();

  // Tienda Domicilios
  if (slug === "domicilios" || slug === "domicilio") {
    return (
      text.includes("domicilio") ||
      text.includes("domicilios") ||
      text.includes("repartidor") ||
      text.includes("flete") ||
      text.includes("🛵") ||
      text.includes("🏍️")
    );
  }

  // Tienda Tráiler / Carrito Móvil
  if (
    slug === "trailer" ||
    slug === "tráiler" ||
    slug === "carrito" ||
    slug === "carrito-movil" ||
    slug === "carrito_movil"
  ) {
    return (
      text.includes("trailer") ||
      text.includes("tráiler") ||
      text.includes("carrito") ||
      text.includes("🛒")
    );
  }

  // Tienda Restaurante
  if (slug === "restaurante" || slug === "restaurant" || slug === "mira-ve-restaurante") {
    // Excluir estrictamente cualquier notificación que pertenezca a Domicilios o Tráiler
    const isDomicilio =
      text.includes("domicilio") ||
      text.includes("domicilios") ||
      text.includes("repartidor") ||
      text.includes("flete") ||
      text.includes("🛵") ||
      text.includes("🏍️");

    const isTrailer =
      text.includes("trailer") ||
      text.includes("tráiler") ||
      text.includes("carrito") ||
      text.includes("🛒");

    if (isDomicilio || isTrailer) {
      return false;
    }

    return true;
  }

  return true;
}

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { activeStore } = useStore();
  const { activeCompany } = useCompany();
  const queryClient = useQueryClient();

  const activeStoreRef = React.useRef(activeStore);
  const activeCompanyRef = React.useRef(activeCompany);

  useEffect(() => {
    activeStoreRef.current = activeStore;
  }, [activeStore]);
  useEffect(() => {
    activeCompanyRef.current = activeCompany;
  }, [activeCompany]);

  const { data: allNotifications = [], refetch: refreshNotifications } = useQuery({
    queryKey: ['notifications', user?.id, activeCompany?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      let query = supabase
        .from("notifications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);

      if (activeCompany?.id) {
        query = query.eq("company_id", activeCompany.id);
      }

      const { data, error } = await query;

      if (error) throw error;
      return (data || []) as Notification[];
    },
    enabled: !authLoading && !!user?.id,
    staleTime: 1000 * 60, // 1 minuto de caché para notificaciones
  });

  const notifications = React.useMemo(() => {
    if (!activeStore?.slug) return allNotifications;
    return allNotifications.filter((n) => isNotificationForStore(n, activeStore.slug));
  }, [allNotifications, activeStore]);


  useEffect(() => {
    if (authLoading || !user?.id) return;

    let notifChannel: ReturnType<typeof supabase.channel> | null = null;
    const connectTimer = setTimeout(() => {
      notifChannel = supabase
        .channel(`notifications-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            try {
              const newNotif = payload.new as Notification;
              if (!newNotif || !newNotif.id) return;
              const currentCompany = activeCompanyRef.current;

              // ── FILTRADO ESTRICTO DE NOTIFICACIONES Y SONIDOS POR EMPRESA ──
              if (currentCompany) {
                if (currentCompany.slug === "la30") {
                  // En La 30: rechazar si pertenece explícitamente a otra empresa (ej. Mirá Ve)
                  if (newNotif.company_id && newNotif.company_id !== currentCompany.id) {
                    return;
                  }
                } else {
                  // En Mirá Ve: rechazar OBLIGATORIAMENTE si no trae company_id o pertenece a La 30
                  if (!newNotif.company_id || newNotif.company_id !== currentCompany.id) {
                    return; // SILENCIO TOTAL: ni se agrega a la lista, ni suena el timbre
                  }
                }
              }

              queryClient.setQueryData(['notifications', user.id, currentCompany?.id], (old: Notification[] | undefined) => {
                const list = old || [];
                // Prevent duplicates
                if (list.some(n => n.id === newNotif.id)) return list;
                return [newNotif, ...list].slice(0, 50);
              });

              if (isNotificationForStore(newNotif, activeStoreRef.current?.slug)) {
                playNotificationSound();
              }
            } catch (err) {
              console.error("Error handling realtime notification:", err);
            }
          }
        )
        .subscribe();
    }, 150);

    return () => {
      clearTimeout(connectTimer);
      if (notifChannel) {
        void supabase.removeChannel(notifChannel);
      }
    };
  }, [queryClient, user?.id, authLoading]);

  const unreadCount = React.useMemo(() => 
    notifications.filter((n) => !n.read).length, 
    [notifications]
  );

  const markAllRead = useCallback(async () => {
    if (!user?.id) return;
    if (activeCompany?.id) {
      // La columna real en PostgreSQL es "read" (legacy database.types.ts conserva "is_read")
      await supabase
        .from("notifications")
        .update({ read: true } as never)
        .eq("user_id", user.id)
        .eq("company_id", activeCompany.id)
        .eq("read", false);
    } else {
      await supabase.rpc("mark_notifications_read");
    }
    queryClient.setQueryData(['notifications', user?.id, activeCompany?.id], (old: Notification[] | undefined) => {
      if (!old) return old;
      return old.map(n => ({ ...n, read: true }));
    });
  }, [queryClient, user, activeCompany]);

  const markAsRead = useCallback(async (id: string) => {
    if (!user?.id) return;
    queryClient.setQueryData(['notifications', user?.id, activeCompany?.id], (old: Notification[] | undefined) => {
      if (!old) return old;
      return old.map(n => n.id === id ? { ...n, read: true } : n);
    });
    try {
      await supabase.from("notifications").update({ read: true } as never).eq("id", id);
    } catch (err) {
      console.error("Error marking notification as read:", err);
    }
  }, [queryClient, user, activeCompany]);

  const clearNotifications = useCallback(async () => {
    if (!user?.id) return;
    if (activeCompany?.id) {
      await supabase
        .from("notifications")
        .delete()
        .eq("user_id", user.id)
        .eq("company_id", activeCompany.id);
    } else {
      await supabase.rpc("clear_my_notifications");
    }
    queryClient.setQueryData(['notifications', user?.id, activeCompany?.id], []);
  }, [queryClient, user, activeCompany]);

  const handleRefresh = useCallback(async () => {
    await refreshNotifications();
  }, [refreshNotifications]);

  const value = React.useMemo(() => ({
    notifications,
    unreadCount,
    markAllRead,
    markAsRead,
    clearNotifications,
    refreshNotifications: handleRefresh,
  }), [notifications, unreadCount, markAllRead, markAsRead, clearNotifications, handleRefresh]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationProvider");
  return ctx;
}
