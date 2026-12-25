import { lazy, Suspense, useEffect } from "react";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster, toast } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/context/AuthContext";
import { StoreProvider } from "@/context/StoreContext";
import { CompanyProvider } from "@/context/CompanyContext";
import { NotificationProvider } from "@/context/NotificationContext";
import { OrderProvider } from "@/context/OrderContext";
import { PqrsProvider } from "@/context/PqrsContext";
import { AppLayout } from "@/components/AppLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { reportSystemErrorForPqrs } from "@/lib/pqrsErrorBus";

// Lazy loading components for performance
const Index = lazy(() => import("./pages/Index"));
const Login = lazy(() => import("./pages/Login"));
const Kiosko = lazy(() => import("./pages/Kiosko"));
const Caja = lazy(() => import("./pages/Caja"));
const Cocina = lazy(() => import("./pages/Cocina"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const MisPedidos = lazy(() => import("./pages/MisPedidos"));
const Domicilios = lazy(() => import("./pages/Domicilios"));
const Administracion = lazy(() => import("./pages/Administracion"));
const Consultas = lazy(() => import("./pages/Consultas"));
const ConsumoInterno = lazy(() => import("./pages/ConsumoInterno"));
const StoreSelector = lazy(() => import("./pages/StoreSelector"));
const CompanySelector = lazy(() => import("./pages/CompanySelector"));
const NotFound = lazy(() => import("./pages/NotFound"));

const PageLoading = () => (
  <div className="p-8 space-y-4">
    <Skeleton className="h-12 w-full max-w-md" />
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <Skeleton key={i} className="aspect-square w-full" />
      ))}
    </div>
  </div>
);

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      void reportSystemErrorForPqrs({
        error,
        source: "query_cache",
      });
    },
  }),
  mutationCache: new MutationCache({
    onError: (error) => {
      void reportSystemErrorForPqrs({
        error,
        source: "mutation_cache",
      });
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      gcTime: 1000 * 60 * 30, // 30 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

import { ErrorBoundary } from "@/components/ErrorBoundary";

const isSystemEnabled =
  import.meta.env.VITE_SYSTEM_ENABLED !== "false" &&
  import.meta.env.VITE_SYSTEM_ENABLED !== false &&
  import.meta.env.VITE_SYSTEM_ENABLED !== "0";

const SystemDisabledView = () => {
  useEffect(() => {
    toast.error("Load Failed");
  }, []);

  return (
    <div
      className="min-h-screen w-full bg-background"
      onClick={() => toast.error("Load Failed")}
    />
  );
};

const App = () => {
  if (!isSystemEnabled) {
    return (
      <>
        <Toaster position="top-right" richColors closeButton />
        <SystemDisabledView />
      </>
    );
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster position="top-right" richColors closeButton />
          <AuthProvider>
            <CompanyProvider>
              <StoreProvider>
                <NotificationProvider>
                  <OrderProvider>
                    <BrowserRouter
                      future={{
                        v7_startTransition: true,
                        v7_relativeSplatPath: true,
                      }}
                    >
                      <PqrsProvider>
                        <ErrorBoundary>
                          <Suspense fallback={<PageLoading />}>
                            <Routes>
                              <Route path="/login" element={<Login />} />
                              <Route
                                path="/select-company"
                                element={<CompanySelector />}
                              />
                              <Route
                                path="/select-store"
                                element={<StoreSelector />}
                              />
                              <Route element={<AppLayout />}>
                                <Route path="/" element={<Index />} />
                                <Route
                                  path="/dashboard"
                                  element={<Dashboard />}
                                />
                                <Route path="/kiosko" element={<Kiosko />} />
                                <Route path="/caja" element={<Caja />} />
                                <Route
                                  path="/domicilios"
                                  element={<Domicilios />}
                                />
                                <Route path="/cocina" element={<Cocina />} />
                                <Route
                                  path="/administracion"
                                  element={<Administracion />}
                                />
                                <Route
                                  path="/pqrs"
                                  element={
                                    <Navigate
                                      to="/administracion?tab=pqrs"
                                      replace
                                    />
                                  }
                                />
                                <Route
                                  path="/reporteria"
                                  element={
                                    <Navigate
                                      to="/administracion?tab=reportes"
                                      replace
                                    />
                                  }
                                />
                                <Route
                                  path="/inventario"
                                  element={
                                    <Navigate
                                      to="/administracion?tab=inventario"
                                      replace
                                    />
                                  }
                                />
                                <Route
                                  path="/bodega"
                                  element={
                                    <Navigate
                                      to="/administracion?tab=bodega"
                                      replace
                                    />
                                  }
                                />
                                <Route
                                  path="/usuarios"
                                  element={
                                    <Navigate
                                      to="/administracion?tab=usuarios"
                                      replace
                                    />
                                  }
                                />
                                <Route
                                  path="/app-config"
                                  element={
                                    <Navigate
                                      to="/administracion?tab=config-app"
                                      replace
                                    />
                                  }
                                />

                                <Route
                                  path="/mis-pedidos"
                                  element={<MisPedidos />}
                                />
                                <Route
                                  path="/consumo-interno"
                                  element={<ConsumoInterno />}
                                />
                                <Route
                                  path="/consultas"
                                  element={<Consultas />}
                                />
                              </Route>
                              <Route path="*" element={<NotFound />} />
                            </Routes>
                          </Suspense>
                        </ErrorBoundary>
                      </PqrsProvider>
                    </BrowserRouter>
                  </OrderProvider>
                </NotificationProvider>
              </StoreProvider>
            </CompanyProvider>
          </AuthProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
};

export default App;
