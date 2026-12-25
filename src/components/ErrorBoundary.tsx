import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle, MessageSquareWarning, RefreshCcw } from "lucide-react";
import {
  isPqrsErrorMonitorEnabled,
  reportSystemErrorForPqrs,
  resetPqrsErrorCooldowns,
} from "@/lib/pqrsErrorBus";

interface Props {
  children?: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
    void reportSystemErrorForPqrs({
      error,
      source: "react_boundary",
    });
  }

  private handleReportPqrs = () => {
    resetPqrsErrorCooldowns();
    void reportSystemErrorForPqrs({
      error: this.state.error ?? new Error("Fallo inesperado de renderizado"),
      source: "react_boundary",
    });
  };

  private handleReset = () => {
    this.setState({ hasError: false });
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister());
      });
    }
    if ("caches" in window) {
      caches.keys().then((names) => {
        names.forEach((name) => caches.delete(name));
      });
    }
    setTimeout(() => {
      window.location.reload();
    }, 200);
  };

  public render() {
    if (this.state.hasError) {
      return (
        this.props.fallback || (
          <div className="flex flex-col items-center justify-center min-h-100 p-6 text-center space-y-4 animate-in fade-in duration-500">
            <div className="w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center text-destructive">
              <AlertTriangle className="h-8 w-8" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold font-display">
                ¡Ups! Algo salió mal
              </h2>
              <p className="text-muted-foreground text-sm max-w-xs mx-auto">
                Hubo un problema al cargar este contenido. Puede ser un error
                temporal de conexión o datos.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button
                onClick={this.handleReset}
                variant="default"
                className="gap-2"
              >
                <RefreshCcw className="h-4 w-4" />
                Recargar aplicación
              </Button>
              {isPqrsErrorMonitorEnabled() && (
                <Button
                  type="button"
                  onClick={this.handleReportPqrs}
                  variant="outline"
                  className="gap-2 border-teal-200 text-teal-700 hover:bg-teal-50"
                >
                  <MessageSquareWarning className="h-4 w-4" />
                  Generar PQRS
                </Button>
              )}
            </div>
            {import.meta.env.DEV && (
              <pre className="text-[10px] bg-muted p-4 rounded-lg mt-4 text-left overflow-auto max-w-full">
                {this.state.error?.message}
              </pre>
            )}
          </div>
        )
      );
    }

    return this.props.children;
  }
}
