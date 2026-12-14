/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  useMemo,
} from "react";
import type { User, UserRole } from "@/types";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

const INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000; // 1 hora

export interface AuthContextType {
  user: User | null;
  login: (
    email: string,
    password: string,
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  logoutAll: () => Promise<void>;
  forceReset: () => void;
  isAuthenticated: boolean;
  loading: boolean;
}

const STORAGE_USER_KEY = "la30_cached_user";
const AUTH_STORAGE_KEY = "la30-auth";

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(STORAGE_USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function clearLocalAuthCaches(clearSupabaseToken = false) {
  localStorage.removeItem("la30_active_store");
  localStorage.removeItem("la30_active_store_data");
  localStorage.removeItem("la30_active_company");
  localStorage.removeItem("la30_active_company_data");
  localStorage.removeItem(STORAGE_USER_KEY);
  if (clearSupabaseToken) {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }
}

function isNetworkLikeError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg =
    typeof err === "object" && err !== null && "message" in err
      ? String((err as { message?: unknown }).message ?? "")
      : String(err ?? "");
  return (
    msg.includes("Failed to fetch") ||
    msg.includes("NetworkError") ||
    msg.includes("Load failed")
  );
}

export const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    // En modo offline se restaura la caché; online esperamos verificación real de sesión
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return readCachedUser();
    }
    return null;
  });
  const [loading, setLoading] = useState(true);

  // Fetch profile from DB given auth user id
  const fetchProfile = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();

      if (error) {
        console.error("Profile fetch error:", error);
        // Resiliencia offline: Si la consulta falla por caída de red, conservar perfil en caché
        const isNetworkErr =
          !navigator.onLine ||
          error.message?.includes("Failed to fetch") ||
          error.message?.includes("NetworkError");

        if (isNetworkErr) {
          const raw = localStorage.getItem(STORAGE_USER_KEY);
          if (raw) {
            try {
              const cached = JSON.parse(raw) as User;
              if (cached && cached.id === userId) {
                console.warn("[Auth] Red inaccesible. Conservando perfil offline en caché.");
                setUser(cached);
                return;
              }
            } catch {
              // ignore parse error
            }
          }
        }
        localStorage.removeItem(STORAGE_USER_KEY);
        setUser(null);
        return;
      }

      if (!data) {
        setUser(null);
        localStorage.removeItem(STORAGE_USER_KEY);
        return;
      }

      if (data.is_active === false) {
        toast.error("Cuenta inactiva. Comunícate con administración.");
        await supabase.auth.signOut({ scope: "local" });
        clearLocalAuthCaches(true);
        setUser(null);
        return;
      }

      setUser((prev) =>
        prev && JSON.stringify(prev) === JSON.stringify(data) ? prev : data,
      );
      localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(data));
    } catch (err: unknown) {
      console.error("Profile fetch exception:", err);
      // Fallback a perfil en caché si ocurrió una excepción de red
      const raw = localStorage.getItem(STORAGE_USER_KEY);
      if (raw) {
        try {
          const cached = JSON.parse(raw) as User;
          if (cached && cached.id === userId) {
            console.warn("[Auth] Excepción de conexión. Conservando perfil offline en caché.");
            setUser(cached);
            return;
          }
        } catch {
          // ignore
        }
      }
      setUser(null);
    }
  }, []);

  const lastFetchedId = useRef<string | null>(null);
  const initialSessionHandled = useRef(false);

  // ─── Auth state listener ─────────────────────────────────
  useEffect(() => {
    let mounted = true;
    let deferredLoadTimer: ReturnType<typeof setTimeout> | null = null;

    // Reset refs al montar (necesario para StrictMode que remonta)
    lastFetchedId.current = null;
    initialSessionHandled.current = false;

    const clearCachedSession = (clearToken = false) => {
      lastFetchedId.current = null;
      clearLocalAuthCaches(clearToken);
      setUser(null);
    };

    const loadProfile = async (userId: string) => {
      if (!mounted) return;
      lastFetchedId.current = userId;
      try {
        // Timeout de seguridad de 5s para no bloquear en conexiones congeladas
        const profileTimeout = new Promise((resolve) =>
          setTimeout(() => resolve({ isTimeout: true }), 5000),
        );
        await Promise.race([fetchProfile(userId), profileTimeout]);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    // Si el dispositivo está offline, restaurar usuario en caché sin esperar timeouts de red
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const cached = readCachedUser();
      if (cached) setUser(cached);
      setLoading(false);
      return () => {
        mounted = false;
      };
    }

    // 1. Restaurar sesión del storage con timeout de seguridad (5s)
    const sessionTimeout = new Promise<{ data: { session: null }; isTimeout: boolean }>((resolve) =>
      setTimeout(() => resolve({ data: { session: null }, isTimeout: true }), 5000),
    );

    Promise.race([
      supabase.auth.getSession().catch((err) => {
        return { data: { session: null }, error: err };
      }),
      sessionTimeout,
    ])
      .then((res) => {
        if (!mounted) return;
        const typedRes = res as {
          data?: { session?: { user?: { id?: string } } | null };
          error?: unknown;
          isTimeout?: boolean;
        };
        const session = typedRes?.data?.session;
        if (session?.user?.id) {
          initialSessionHandled.current = true;
          loadProfile(session.user.id);
        } else if (typedRes?.isTimeout || isNetworkLikeError(typedRes?.error)) {
          const cached = readCachedUser();
          if (cached) setUser(cached);
          setLoading(false);
        } else {
          // Sesión ausente o refresh token inválido/expirado: purgar estado corrupto localmente
          clearCachedSession(true);
          if (typedRes?.error) {
            void supabase.auth.signOut({ scope: "local" }).catch(() => {});
          }
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isNetworkLikeError(err)) {
          const cached = readCachedUser();
          if (mounted && cached) setUser(cached);
        } else if (mounted) {
          clearCachedSession(true);
        }
        if (mounted) setLoading(false);
      });

    // 2. Escuchar cambios (login, logout, token refresh)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (event === "INITIAL_SESSION") {
        if (initialSessionHandled.current) return;
        const userId = session?.user?.id;
        if (userId) {
          initialSessionHandled.current = true;
          if (deferredLoadTimer) clearTimeout(deferredLoadTimer);
          deferredLoadTimer = setTimeout(() => {
            if (mounted) void loadProfile(userId);
          }, 0);
        } else {
          if (navigator.onLine) {
            clearCachedSession(true);
          }
          setLoading(false);
        }
        return;
      }

      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        const userId = session?.user?.id;
        if (userId) {
          initialSessionHandled.current = true;
          if (lastFetchedId.current === userId) {
            setLoading(false);
            return;
          }
          if (deferredLoadTimer) clearTimeout(deferredLoadTimer);
          deferredLoadTimer = setTimeout(() => {
            if (mounted) void loadProfile(userId);
          }, 0);
        }
        return;
      }

      if (event === "SIGNED_OUT") {
        clearCachedSession(true);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      if (deferredLoadTimer) clearTimeout(deferredLoadTimer);
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  // ─── Logout ───────────────────────────────────────────────
  const logout = useCallback(async () => {
    try {
      // Cerrar solo la sesión local para no invalidar el refresh token de otras pestañas o dispositivos
      const signOutPromise = supabase.auth.signOut({ scope: "local" });
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error("TIMEOUT")), 2000),
      );
      await Promise.race([signOutPromise, timeoutPromise]);
    } catch {
      // Siempre limpiamos aunque falle signOut
    } finally {
      clearLocalAuthCaches(true);
      setUser(null);
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      if (user) {
        const activeChannel = supabase.getChannels().find((c) => c.topic === `realtime:user-${user.id}`);
        if (activeChannel) {
          await activeChannel.send({
            type: "broadcast",
            event: "global-logout",
            payload: {},
          });
        }
      }

      const signOutPromise = supabase.auth.signOut({ scope: "global" });
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error("TIMEOUT")), 2000),
      );
      await Promise.race([signOutPromise, timeoutPromise]);
      toast.success("Sesión cerrada en todos los dispositivos");
    } catch {
      // Siempre limpiamos aunque falle signOut
    } finally {
      clearLocalAuthCaches(true);
      setUser(null);
    }
  }, [user]);

  // ─── Realtime Global Logout Listener ────────────────────────
  useEffect(() => {
    if (loading || !user?.id) return;

    let channel: ReturnType<typeof supabase.channel> | null = null;
    const connectTimer = setTimeout(() => {
      channel = supabase.channel(`user-${user.id}`);
      channel
        .on("broadcast", { event: "global-logout" }, () => {
          toast.info("Sesión cerrada desde otro dispositivo");
          void logout();
        })
        .subscribe();
    }, 150);

    return () => {
      clearTimeout(connectTimer);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [loading, user?.id, logout]);

  // ─── Auto-logout por inactividad (1 hora) ─────────────────
  useEffect(() => {
    if (loading || !user) return; // Solo rastrear cuando hay sesión activa validada

    let timer: ReturnType<typeof setTimeout>;
    let lastActivityAt = Date.now();

    const triggerInactivityLogout = () => {
      toast.info("Sesión cerrada por inactividad");
      void logout();
    };

    const resetTimer = () => {
      lastActivityAt = Date.now();
      clearTimeout(timer);
      timer = setTimeout(triggerInactivityLogout, INACTIVITY_TIMEOUT_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastActivityAt >= INACTIVITY_TIMEOUT_MS) {
          clearTimeout(timer);
          triggerInactivityLogout();
        }
      }
    };

    const ACTIVITY_EVENTS: (keyof WindowEventMap)[] = [
      "mousemove",
      "mousedown",
      "keydown",
      "touchstart",
      "scroll",
      "click",
    ];

    // Iniciar timer
    resetTimer();

    // Escuchar actividad del usuario y retorno a la pestaña tras suspensión
    ACTIVITY_EVENTS.forEach((evt) =>
      window.addEventListener(evt, resetTimer, { passive: true }),
    );
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((evt) =>
        window.removeEventListener(evt, resetTimer),
      );
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [loading, user, logout]);

  // ─── Login ────────────────────────────────────────────────
  const login = useCallback(
    async (
      email: string,
      password: string,
    ): Promise<{ success: boolean; error?: string }> => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data.user) {
        return {
          success: false,
          error: error?.message || "Credenciales inválidas",
        };
      }

      await fetchProfile(data.user.id);
      return { success: true };
    },
    [fetchProfile],
  );

  const forceReset = useCallback(() => {
    import("@/lib/systemUtils").then((m) => m.forceSystemReset());
  }, []);

  const value = useMemo(() => ({
    user,
    login,
    logout,
    logoutAll,
    forceReset,
    isAuthenticated: !!user,
    loading,
  }), [user, login, logout, logoutAll, forceReset, loading]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function useRequireRole(...roles: UserRole[]) {
  const { user } = useAuth();
  return user && roles.includes(user.role);
}
