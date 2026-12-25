import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ArrowRight,
  Camera,
  Inbox,
  MessageSquareHeart,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { usePqrs } from "@/hooks/usePqrs";

const STORAGE_KEY_PREFIX = "la30_pqrs_banner_hidden_";

export function PqrsAnnouncementDialog() {
  const { user } = useAuth();
  const { canSeePromoBanner } = usePqrs();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    if (!canSeePromoBanner || !user?.id) {
      setOpen(false);
      return;
    }

    try {
      const hidden = localStorage.getItem(`${STORAGE_KEY_PREFIX}${user.id}`);
      if (hidden === "true") {
        return;
      }
    } catch {
      // ignore storage access errors
    }

    const timer = window.setTimeout(() => {
      setOpen(true);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [canSeePromoBanner, user?.id]);

  if (!canSeePromoBanner || !user) return null;

  const persistHideIfChecked = (forceHide = false) => {
    if (forceHide || dontShowAgain) {
      try {
        localStorage.setItem(`${STORAGE_KEY_PREFIX}${user.id}`, "true");
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleClose = (forceHide = false) => {
    persistHideIfChecked(forceHide);
    setOpen(false);
  };

  const handleGoToPqrs = () => {
    persistHideIfChecked(false);
    setOpen(false);
    navigate("/administracion?tab=pqrs");
  };

  const firstName = user.name?.trim().split(/\s+/)[0] || "Administrador";

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose(false);
      }}
    >
      <DialogContent className="max-w-lg p-0 overflow-hidden border border-slate-200/90 rounded-3xl bg-white shadow-2xl">
        {/* Hero suave */}
        <div className="relative p-6 sm:p-7 bg-linear-to-br from-slate-50 via-teal-50/70 to-sky-50/80 border-b border-slate-200/70">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <Badge className="bg-teal-600 text-white border-0 text-[10px] font-bold px-2.5 py-0.5 rounded-full gap-1">
              <Sparkles className="size-3" />
              <span>Nuevo Módulo Exclusivo</span>
            </Badge>
            <Badge
              variant="outline"
              className="bg-white/80 text-slate-700 border-slate-200 text-[10px] font-semibold"
            >
              La 30 Perros y Hamburguesas
            </Badge>
          </div>

          <DialogHeader className="space-y-1.5 text-left">
            <DialogTitle className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
              Hola {firstName}, ya está disponible el módulo PQRS
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Creamos un canal directo para Peticiones, Quejas, Reclamos y
              Sugerencias entre administradores, conectado directamente con
              Andrés Felipe Arenas.
            </DialogDescription>
          </DialogHeader>
        </div>

        {/* Highlights */}
        <div className="p-6 space-y-3.5 bg-white">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <MessageSquareHeart className="size-4 text-teal-600 shrink-0" />
                <span>Chat por Módulo</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Señala el módulo exacto (Caja, Domicilios, Bodega, Siigo, etc.)
                y escribe tu solicitud de forma guiada.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Camera className="size-4 text-sky-600 shrink-0" />
                <span>Pantallazos y Auto-Fallo</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Adjunta o pega pantallazos fácilmente. Si el sistema falla,
                preparará el reporte automáticamente para ti.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Inbox className="size-4 text-indigo-600 shrink-0" />
                <span>Buzón en Notificaciones</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Recibe respuestas nuevas y responde desde la campana de
                notificaciones sin perder tu ritmo.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <ShieldCheck className="size-4 text-emerald-600 shrink-0" />
                <span>100% Privado</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Cada conversación es privada entre el administrador remitente y
                Andrés Felipe Arenas.
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2.5 pt-1 text-xs font-medium text-slate-600 cursor-pointer select-none">
            <Checkbox
              checked={dontShowAgain}
              onCheckedChange={(checked) => setDontShowAgain(Boolean(checked))}
            />
            <span>No volver a mostrar este aviso al abrir el Dashboard</span>
          </label>
        </div>

        <DialogFooter className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex-col sm:flex-row gap-2 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => handleClose(true)}
            className="rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            No volver a mostrar
          </Button>
          <div className="flex items-center gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleClose(false)}
              className="rounded-xl text-xs font-semibold border-slate-200"
            >
              Cerrar
            </Button>
            <Button
              type="button"
              onClick={handleGoToPqrs}
              className="rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white gap-1.5 shadow-sm"
            >
              <span>Explorar Módulo PQRS</span>
              <ArrowRight className="size-3.5" />
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
