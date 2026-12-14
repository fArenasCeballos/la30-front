import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useStore } from "@/context/StoreContext";
import { useCompany } from "@/context/CompanyContext";
import { supabase } from "@/lib/supabase";
import { formatPrice } from "@/lib/formatPrice";
import {
  DAY_LABELS_BY_DOW,
  SCHEDULE_PRESETS,
  type ScheduleDayRow,
  type StoreScheduleStatus,
  evaluateScheduleIsOpen,
  formatScheduleRange12h,
  formatTime12h,
  getBogotaClockParts,
  isOvernightShift,
  normalizeTimeHHMM,
  normalizeWeeklySchedule,
} from "@/lib/scheduleUtils";
import { toast } from "sonner";
import {
  Smartphone,
  Flame,
  Ticket,
  Clock,
  Plus,
  Sparkles,
  Save,
  RotateCcw,
  Copy,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Category, Product, Combo, Coupon } from "@/types";

export default function AppConfigAdmin() {
  const queryClient = useQueryClient();
  const { stores } = useStore();
  const { activeCompany } = useCompany();
  const companyStoreIds = useMemo(() => new Set(stores.map((s) => s.id)), [stores]);
  const [activeTab, setActiveTab] = useState("catalog");

  // ─── Fetch Categories & Products ────────────────────────────
  const { data: categories = [] } = useQuery<Category[]>({
    queryKey: ["admin-app-categories", Array.from(companyStoreIds)],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("categories")
        .select("*")
        .order("sort_order");
      if (error) throw error;
      const all = (data || []) as Category[];
      return all.filter(
        (c) =>
          stores.length === 0 ||
          !c.store_ids ||
          c.store_ids.length === 0 ||
          c.store_ids.some((id) => companyStoreIds.has(id)),
      );
    },
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["admin-app-products", Array.from(companyStoreIds)],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .order("name");
      if (error) throw error;
      const all = (data || []) as Product[];
      return all.filter(
        (p) =>
          stores.length === 0 ||
          !p.store_ids ||
          p.store_ids.length === 0 ||
          p.store_ids.some((id) => companyStoreIds.has(id)),
      );
    },
  });

  // ─── Fetch Combos ───────────────────────────────────────────
  const { data: combos = [] } = useQuery<Combo[]>({
    queryKey: ["admin-app-combos", Array.from(companyStoreIds)],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("combos")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const all = (data || []) as Combo[];
      return all.filter(
        (c) =>
          stores.length === 0 ||
          !c.store_ids ||
          c.store_ids.length === 0 ||
          c.store_ids.some((id) => companyStoreIds.has(id)),
      );
    },
  });

  // ─── Fetch Coupons ──────────────────────────────────────────
  const { data: coupons = [] } = useQuery<Coupon[]>({
    queryKey: ["admin-app-coupons", activeCompany?.id],
    queryFn: async () => {
      let query = supabase
        .from("coupons")
        .select("*")
        .order("created_at", { ascending: false });

      if (activeCompany?.id) {
        query = query.eq("company_id", activeCompany.id);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as Coupon[];
    },
  });

  // ─── Mutations for Catalog Toggles ──────────────────────────
  const toggleProductMutation = useMutation({
    mutationFn: async ({
      id,
      available,
    }: {
      id: string;
      available: boolean;
    }) => {
      const { error } = await supabase
        .from("products")
        .update({ available })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-app-products"] });
      toast.success("Estado del producto actualizado");
    },
    onError: (err: Error) => toast.error(`Error: ${err.message}`),
  });

  const toggleCategoryMutation = useMutation({
    mutationFn: async ({
      id,
      is_active,
    }: {
      id: string;
      is_active: boolean;
    }) => {
      const { error } = await supabase
        .from("categories")
        .update({ is_active })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-app-categories"] });
      toast.success("Estado de categoría actualizado");
    },
    onError: (err: Error) => toast.error(`Error: ${err.message}`),
  });

  // ─── New Combo Modal State ──────────────────────────────────
  const [comboModalOpen, setComboModalOpen] = useState(false);
  const [comboName, setComboName] = useState("");
  const [comboDesc, setComboDesc] = useState("");
  const [comboPrice, setComboPrice] = useState("");
  const [comboOriginalPrice, setComboOriginalPrice] = useState("");
  const [comboImageUrl, setComboImageUrl] = useState("");

  const createComboMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("combos").insert({
        name: comboName,
        description: comboDesc || null,
        combo_price: parseInt(comboPrice, 10) || 0,
        original_price:
          parseInt(comboOriginalPrice, 10) || parseInt(comboPrice, 10) || 0,
        image_url: comboImageUrl || null,
        is_active: true,
        store_ids: stores.map((s) => s.id),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-app-combos"] });
      toast.success("Combo creado exitosamente");
      setComboModalOpen(false);
      setComboName("");
      setComboDesc("");
      setComboPrice("");
      setComboOriginalPrice("");
      setComboImageUrl("");
    },
    onError: (err: Error) => toast.error(`Error: ${err.message}`),
  });

  // ─── New Coupon Modal State ─────────────────────────────────
  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscountType, setCouponDiscountType] = useState<
    "percentage" | "fixed"
  >("percentage");
  const [couponDiscountValue, setCouponDiscountValue] = useState("");
  const [couponMinTotal, setCouponMinTotal] = useState("");

  const createCouponMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("coupons").insert({
        code: couponCode.toUpperCase().trim(),
        discount_type: couponDiscountType,
        discount_value: parseInt(couponDiscountValue, 10) || 0,
        min_order_total: parseInt(couponMinTotal, 10) || 0,
        is_active: true,
        company_id: activeCompany?.id || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-app-coupons"] });
      toast.success("Cupón creado exitosamente");
      setCouponModalOpen(false);
      setCouponCode("");
      setCouponDiscountValue("");
      setCouponMinTotal("");
    },
    onError: (err: Error) => toast.error(`Error: ${err.message}`),
  });

  // ─── App Operating Hours State & Queries ────────────────────
  const primaryAppStoreId = useMemo(() => {
    const restaurant = stores.find((s) => s.slug === "restaurante");
    const delivery = stores.find((s) => s.slug === "domicilios");
    return restaurant?.id ?? delivery?.id ?? stores[0]?.id ?? null;
  }, [stores]);

  const targetScheduleStoreIds = useMemo(() => {
    const ids = stores
      .filter((s) => s.slug === "restaurante" || s.slug === "domicilios")
      .map((s) => s.id);
    if (ids.length > 0) return ids;
    return primaryAppStoreId ? [primaryAppStoreId] : [];
  }, [stores, primaryAppStoreId]);

  const [draftSchedule, setDraftSchedule] = useState<ScheduleDayRow[]>(() =>
    normalizeWeeklySchedule([]),
  );
  const [bulkOpenTime, setBulkOpenTime] = useState("17:00");
  const [bulkCloseTime, setBulkCloseTime] = useState("00:00");
  const [hasEditedSchedule, setHasEditedSchedule] = useState(false);

  const scheduleQuery = useQuery<StoreScheduleStatus>({
    queryKey: ["admin-app-schedule", primaryAppStoreId],
    queryFn: async () => {
      const invokeRpc = supabase.rpc.bind(supabase) as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{
        data: StoreScheduleStatus | null;
        error: { message: string; code?: string } | null;
      }>;

      const { data: rpcData, error: rpcErr } = await invokeRpc(
        "get_app_schedule_status",
        { p_store_id: primaryAppStoreId },
      );

      if (!rpcErr && rpcData) {
        return {
          ...rpcData,
          schedule: normalizeWeeklySchedule(rpcData.schedule),
        };
      }

      // Respaldo directo si la migración 44 aún no se ejecuta en Supabase
      const fromHours = supabase.from.bind(supabase) as unknown as (
        table: string,
      ) => {
        select: (cols: string) => {
          in: (
            col: string,
            vals: string[],
          ) => Promise<{
            data: ScheduleDayRow[] | null;
            error: { message: string } | null;
          }>;
        };
      };

      const rowsRes =
        targetScheduleStoreIds.length > 0
          ? await fromHours("store_operating_hours")
              .select("day_of_week, is_open, open_time, close_time")
              .in("store_id", targetScheduleStoreIds)
          : { data: [], error: null };

      const rows = rowsRes.data || [];
      const normalized = normalizeWeeklySchedule(rows);
      const bogotaNow = getBogotaClockParts();

      return {
        store_id: primaryAppStoreId,
        configured: rows.length > 0,
        is_open: evaluateScheduleIsOpen(normalized),
        timezone: "America/Bogota",
        server_time_bogota: null,
        today_day_of_week: bogotaNow.dayOfWeek,
        schedule: normalized,
      };
    },
  });

  const savedSchedule = useMemo(
    () => normalizeWeeklySchedule(scheduleQuery.data?.schedule),
    [scheduleQuery.data?.schedule],
  );

  useEffect(() => {
    if (scheduleQuery.data && !hasEditedSchedule) {
      setDraftSchedule(normalizeWeeklySchedule(scheduleQuery.data.schedule));
    }
  }, [scheduleQuery.data, hasEditedSchedule]);

  const hasUnsavedScheduleChanges = useMemo(() => {
    return JSON.stringify(draftSchedule) !== JSON.stringify(savedSchedule);
  }, [draftSchedule, savedSchedule]);

  const saveScheduleMutation = useMutation({
    mutationFn: async (rowsToSave: ScheduleDayRow[]) => {
      const payload = rowsToSave.map((r) => ({
        day_of_week: r.day_of_week,
        is_open: r.is_open,
        open_time: normalizeTimeHHMM(r.open_time),
        close_time: normalizeTimeHHMM(r.close_time, "00:00"),
      }));

      const invokeRpc = supabase.rpc.bind(supabase) as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{
        data: StoreScheduleStatus | null;
        error: { message: string; code?: string } | null;
      }>;

      const { data, error } = await invokeRpc("upsert_app_operating_hours", {
        p_hours: payload,
        p_store_id: primaryAppStoreId,
      });

      if (!error && data) {
        return {
          ...data,
          schedule: normalizeWeeklySchedule(data.schedule),
        };
      }

      const isMissingRpc =
        error?.code === "PGRST202" ||
        error?.code === "42883" ||
        error?.message?.toLowerCase().includes("upsert_app_operating_hours");

      if (!isMissingRpc && error) {
        throw new Error(error.message);
      }

      // Respaldo directo en tabla si la migración 44 aún no está aplicada
      if (targetScheduleStoreIds.length === 0) {
        throw new Error("No se encontraron sedes activas para guardar el horario.");
      }

      const directRows = targetScheduleStoreIds.flatMap((storeId) =>
        payload.map((day) => ({
          store_id: storeId,
          day_of_week: day.day_of_week,
          is_open: day.is_open,
          open_time: day.open_time,
          close_time: day.close_time,
        })),
      );

      const upsertTable = supabase.from.bind(supabase) as unknown as (
        table: string,
      ) => {
        upsert: (
          values: unknown[],
          opts: { onConflict: string },
        ) => Promise<{ error: { message: string } | null }>;
      };

      const { error: directErr } = await upsertTable("store_operating_hours").upsert(
        directRows,
        { onConflict: "store_id,day_of_week" },
      );

      if (directErr) {
        throw new Error(directErr.message);
      }

      const bogotaNow = getBogotaClockParts();
      return {
        store_id: primaryAppStoreId,
        configured: true,
        is_open: evaluateScheduleIsOpen(payload),
        timezone: "America/Bogota",
        server_time_bogota: null,
        today_day_of_week: bogotaNow.dayOfWeek,
        schedule: normalizeWeeklySchedule(payload),
      };
    },
    onSuccess: (updatedStatus) => {
      setHasEditedSchedule(false);
      setDraftSchedule(normalizeWeeklySchedule(updatedStatus.schedule));
      queryClient.setQueryData(
        ["admin-app-schedule", primaryAppStoreId],
        updatedStatus,
      );
      queryClient.invalidateQueries({ queryKey: ["admin-app-schedule"] });
      toast.success("Horarios de la app guardados y sincronizados ⚡");
    },
    onError: (err: Error) => {
      toast.error(`Error al guardar horarios: ${err.message}`);
    },
  });

  const handleUpdateDay = (
    dayOfWeek: number,
    patch: Partial<ScheduleDayRow>,
  ) => {
    setHasEditedSchedule(true);
    setDraftSchedule((prev) =>
      prev.map((row) =>
        row.day_of_week === dayOfWeek ? { ...row, ...patch } : row,
      ),
    );
  };

  const handleApplyToAllDays = (
    openTime: string,
    closeTime: string,
    enableAll: boolean = true,
  ) => {
    const cleanOpen = normalizeTimeHHMM(openTime, "17:00");
    const cleanClose = normalizeTimeHHMM(closeTime, "00:00");
    setHasEditedSchedule(true);
    setBulkOpenTime(cleanOpen);
    setBulkCloseTime(cleanClose);
    setDraftSchedule((prev) =>
      prev.map((row) => ({
        ...row,
        open_time: cleanOpen,
        close_time: cleanClose,
        is_open: enableAll ? true : row.is_open,
      })),
    );
  };

  const bogotaNow = getBogotaClockParts();
  const isDraftCurrentlyOpen = evaluateScheduleIsOpen(draftSchedule);
  const isSavedCurrentlyOpen =
    scheduleQuery.data?.is_open ?? evaluateScheduleIsOpen(savedSchedule);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-linear-to-r from-orange-500 to-amber-500 text-white rounded-3xl p-6 shadow-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black flex items-center gap-3">
            <Smartphone className="w-8 h-8" />
            Configuración de la App Móvil
          </h1>
          <p className="text-orange-100 text-sm mt-1">
            Administra los productos, categorías, combos promocionales y cupones
            visibles en la30-app.
          </p>
        </div>

        <Badge className="bg-white/20 hover:bg-white/30 text-white border-none text-xs px-3 py-1.5 backdrop-blur-md">
          Sincronizado en Tiempo Real ⚡
        </Badge>
      </div>

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid grid-cols-4 bg-muted/60 p-1.5 rounded-2xl h-14">
          <TabsTrigger
            value="catalog"
            className="rounded-xl font-bold gap-2 text-xs sm:text-sm"
          >
            <Smartphone className="w-4 h-4 text-orange-500" />
            Catálogo App
          </TabsTrigger>
          <TabsTrigger
            value="combos"
            className="rounded-xl font-bold gap-2 text-xs sm:text-sm"
          >
            <Flame className="w-4 h-4 text-red-500" />
            Combos Promocionales
          </TabsTrigger>
          <TabsTrigger
            value="coupons"
            className="rounded-xl font-bold gap-2 text-xs sm:text-sm"
          >
            <Ticket className="w-4 h-4 text-purple-500" />
            Cupones Descuento
          </TabsTrigger>
          <TabsTrigger
            value="hours"
            className="rounded-xl font-bold gap-2 text-xs sm:text-sm"
          >
            <Clock className="w-4 h-4 text-emerald-500" />
            Horarios App
          </TabsTrigger>
        </TabsList>

        {/* ─── TAB 1: CATÁLOGO APP ────────────────────────────────── */}
        <TabsContent value="catalog" className="mt-6 space-y-6">
          {/* Categories Manager */}
          <div className="bg-card rounded-2xl p-5 border shadow-sm">
            <h2 className="text-lg font-bold flex items-center gap-2 mb-4">
              <Sparkles className="w-5 h-5 text-orange-500" />
              Categorías Visibles en la App
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between p-3.5 bg-muted/30 border rounded-xl"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xl">{cat.icon || "📦"}</span>
                    <span className="font-bold text-sm truncate">
                      {cat.label || cat.name}
                    </span>
                  </div>
                  <Switch
                    checked={cat.is_active}
                    onCheckedChange={(checked) =>
                      toggleCategoryMutation.mutate({
                        id: cat.id,
                        is_active: checked,
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Products Table */}
          <div className="bg-card rounded-2xl p-5 border shadow-sm">
            <h2 className="text-lg font-bold mb-4">
              Productos en la App Móvil
            </h2>

            <div className="space-y-3">
              {products.map((prod) => (
                <div
                  key={prod.id}
                  className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-muted/20 border rounded-2xl gap-4"
                >
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    {prod.image_url ? (
                      <img
                        src={prod.image_url}
                        alt={prod.name}
                        className="w-14 h-14 rounded-xl object-cover border"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-orange-100 flex items-center justify-center text-2xl">
                        🍔
                      </div>
                    )}

                    <div>
                      <h3 className="font-bold text-sm text-foreground">
                        {prod.name}
                      </h3>
                      <p className="text-xs text-muted-foreground line-clamp-1">
                        {prod.description || "Sin descripción"}
                      </p>
                      <span className="font-black text-sm text-orange-600 mt-1 block">
                        {formatPrice(prod.price)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 self-end sm:self-center">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {prod.available ? "Visible en App" : "Oculto"}
                      </span>
                      <Switch
                        checked={prod.available}
                        onCheckedChange={(checked) =>
                          toggleProductMutation.mutate({
                            id: prod.id,
                            available: checked,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </TabsContent>

        {/* ─── TAB 2: COMBOS PROMOCIONALES ────────────────────────── */}
        <TabsContent value="combos" className="mt-6 space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-bold">Combos Activos para la App</h2>

            <Dialog open={comboModalOpen} onOpenChange={setComboModalOpen}>
              <DialogTrigger asChild>
                <Button className="bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl gap-2">
                  <Plus className="w-4 h-4" />
                  Nuevo Combo
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md rounded-2xl">
                <DialogHeader>
                  <DialogTitle className="font-black text-lg">
                    Crear Nuevo Combo
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div>
                    <label className="text-xs font-bold mb-1 block">
                      Nombre del Combo
                    </label>
                    <Input
                      placeholder="Ej: Combo Pareja La 30 🔥"
                      value={comboName}
                      onChange={(e) => setComboName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold mb-1 block">
                      Descripción
                    </label>
                    <Input
                      placeholder="Ej: 2 Hamburguesas + 1 Papas + 2 Gaseosas"
                      value={comboDesc}
                      onChange={(e) => setComboDesc(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold mb-1 block">
                        Precio Combo ($)
                      </label>
                      <Input
                        placeholder="52900"
                        type="number"
                        value={comboPrice}
                        onChange={(e) => setComboPrice(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold mb-1 block">
                        Precio Original ($)
                      </label>
                      <Input
                        placeholder="64700"
                        type="number"
                        value={comboOriginalPrice}
                        onChange={(e) => setComboOriginalPrice(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold mb-1 block">
                      URL de Imagen (Opcional)
                    </label>
                    <Input
                      placeholder="https://..."
                      value={comboImageUrl}
                      onChange={(e) => setComboImageUrl(e.target.value)}
                    />
                  </div>
                  <Button
                    className="w-full bg-red-600 hover:bg-red-700 font-bold rounded-xl mt-2"
                    onClick={() => createComboMutation.mutate()}
                    disabled={
                      createComboMutation.isPending || !comboName || !comboPrice
                    }
                  >
                    {createComboMutation.isPending
                      ? "Guardando..."
                      : "Guardar Combo"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {combos.map((c) => (
              <div
                key={c.id}
                className="bg-card rounded-2xl p-5 border shadow-sm space-y-3"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-black text-lg">{c.name}</h3>
                    <p className="text-xs text-muted-foreground mt-1">
                      {c.description}
                    </p>
                  </div>
                  <Badge className="bg-red-100 text-red-700 font-bold border-none text-xs">
                    🔥 Combo
                  </Badge>
                </div>

                <div className="flex justify-between items-center pt-2 border-t">
                  <div>
                    <span className="text-xs text-muted-foreground line-through mr-2">
                      {formatPrice(c.original_price)}
                    </span>
                    <span className="font-black text-lg text-red-600">
                      {formatPrice(c.combo_price)}
                    </span>
                  </div>
                  <Switch checked={c.is_active} />
                </div>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* ─── TAB 3: CUPONES DESCUENTO ───────────────────────────── */}
        <TabsContent value="coupons" className="mt-6 space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-bold">Cupones de Descuento</h2>

            <Dialog open={couponModalOpen} onOpenChange={setCouponModalOpen}>
              <DialogTrigger asChild>
                <Button className="bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl gap-2">
                  <Plus className="w-4 h-4" />
                  Nuevo Cupón
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md rounded-2xl">
                <DialogHeader>
                  <DialogTitle className="font-black text-lg">
                    Crear Nuevo Cupón
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div>
                    <label className="text-xs font-bold mb-1 block">
                      Código del Cupón
                    </label>
                    <Input
                      placeholder="Ej: LA30APP"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold mb-1 block">
                        Tipo Descuento
                      </label>
                      <select
                        className="w-full h-10 border rounded-xl px-3 text-sm font-semibold bg-background"
                        value={couponDiscountType}
                        onChange={(e) =>
                          setCouponDiscountType(
                            e.target.value as "percentage" | "fixed",
                          )
                        }
                      >
                        <option value="percentage">Porcentaje (%)</option>
                        <option value="fixed">Monto Fijo ($ COP)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-bold mb-1 block">
                        Valor Descuento
                      </label>
                      <Input
                        placeholder={
                          couponDiscountType === "percentage"
                            ? "15 (para 15%)"
                            : "5000"
                        }
                        type="number"
                        value={couponDiscountValue}
                        onChange={(e) => setCouponDiscountValue(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold mb-1 block">
                      Monto Mínimo de Pedido ($)
                    </label>
                    <Input
                      placeholder="30000"
                      type="number"
                      value={couponMinTotal}
                      onChange={(e) => setCouponMinTotal(e.target.value)}
                    />
                  </div>
                  <Button
                    className="w-full bg-purple-600 hover:bg-purple-700 font-bold rounded-xl mt-2"
                    onClick={() => createCouponMutation.mutate()}
                    disabled={
                      createCouponMutation.isPending ||
                      !couponCode ||
                      !couponDiscountValue
                    }
                  >
                    {createCouponMutation.isPending
                      ? "Guardando..."
                      : "Guardar Cupón"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {coupons.map((coup) => (
              <div
                key={coup.id}
                className="bg-card rounded-2xl p-5 border shadow-sm space-y-2"
              >
                <div className="flex justify-between items-center">
                  <Badge className="bg-purple-100 text-purple-700 font-black text-sm tracking-wider px-3 py-1">
                    🎟️ {coup.code}
                  </Badge>
                  <Switch checked={coup.is_active} />
                </div>
                <p className="font-black text-xl text-purple-700 pt-2">
                  {coup.discount_type === "percentage"
                    ? `${coup.discount_value}% OFF`
                    : `-${formatPrice(coup.discount_value)}`}
                </p>
                <p className="text-xs text-muted-foreground">
                  Mínimo pedido: {formatPrice(coup.min_order_total || 0)}
                </p>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* ─── TAB 4: HORARIOS DE ATENCIÓN ────────────────────────── */}
        <TabsContent value="hours" className="mt-6 space-y-6">
          <div className="bg-card rounded-2xl p-6 border shadow-sm space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Clock className="w-5 h-5 text-emerald-600" />
                  Horarios de Operación de la App Móvil
                </h2>
                <p className="text-xs text-muted-foreground mt-1">
                  Controla cuándo pueden realizar pedidos los clientes desde la
                  app (hora oficial Colombia ·{" "}
                  <strong className="text-foreground">
                    {formatTime12h(bogotaNow.formattedTimeHHMM)}
                  </strong>
                  ). El POS del local sigue operando sin restricción.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Badge
                  className={
                    isSavedCurrentlyOpen
                      ? "bg-emerald-100 text-emerald-800 border-emerald-200 px-3 py-1.5 text-xs font-bold gap-1.5"
                      : "bg-red-100 text-red-800 border-red-200 px-3 py-1.5 text-xs font-bold gap-1.5"
                  }
                >
                  {isSavedCurrentlyOpen ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  {isSavedCurrentlyOpen
                    ? "App Abierta ahora"
                    : "App Cerrada ahora"}
                </Badge>

                {hasUnsavedScheduleChanges && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDraftSchedule(savedSchedule);
                      setHasEditedSchedule(false);
                    }}
                    disabled={saveScheduleMutation.isPending}
                    className="rounded-xl gap-1.5 font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Descartar
                  </Button>
                )}

                <Button
                  type="button"
                  onClick={() => saveScheduleMutation.mutate(draftSchedule)}
                  disabled={
                    saveScheduleMutation.isPending ||
                    (!hasUnsavedScheduleChanges &&
                      Boolean(scheduleQuery.data?.configured))
                  }
                  className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold gap-2 shadow-sm"
                >
                  <Save className="w-4 h-4" />
                  {saveScheduleMutation.isPending
                    ? "Guardando..."
                    : hasUnsavedScheduleChanges
                      ? "Guardar Cambios"
                      : scheduleQuery.data?.configured
                        ? "Horarios Guardados"
                        : "Activar y Guardar Horarios"}
                </Button>
              </div>
            </div>

            {!scheduleQuery.data?.configured && !scheduleQuery.isLoading && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs font-semibold text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Aún no hay horarios guardados en base de datos; mientras tanto la
                  app opera con el horario predeterminado de{" "}
                  <strong>4:00 PM a 4:00 AM</strong>. Ajusta tus horas y presiona{" "}
                  <strong>Activar y Guardar Horarios</strong>.
                </span>
              </div>
            )}

            {hasUnsavedScheduleChanges && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs font-semibold text-blue-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Tienes cambios pendientes por guardar. Con este borrador, la app
                  en este instante estaría{" "}
                  <strong>
                    {isDraftCurrentlyOpen ? "ABIERTA" : "CERRADA"}
                  </strong>
                  .
                </span>
              </div>
            )}

            {/* Barra de aplicación rápida semanal */}
            <div className="bg-muted/30 border rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Configuración Rápida Semanal
                </span>
                <div className="flex flex-wrap gap-2">
                  {SCHEDULE_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleApplyToAllDays(
                          preset.openTime,
                          preset.closeTime,
                          true,
                        )
                      }
                      className="rounded-lg text-xs font-semibold h-8"
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                    Apertura
                  </label>
                  <Input
                    type="time"
                    value={bulkOpenTime}
                    onChange={(e) => setBulkOpenTime(e.target.value)}
                    className="w-36 h-9 bg-background"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                    Cierre (00:00 = medianoche)
                  </label>
                  <Input
                    type="time"
                    value={bulkCloseTime}
                    onChange={(e) => setBulkCloseTime(e.target.value)}
                    className="w-40 h-9 bg-background"
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    handleApplyToAllDays(bulkOpenTime, bulkCloseTime, true)
                  }
                  className="h-9 rounded-xl font-bold text-xs gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Aplicar a toda la semana
                </Button>
                <span className="text-xs font-semibold text-muted-foreground pb-2">
                  Vista: {formatScheduleRange12h(bulkOpenTime, bulkCloseTime)}
                </span>
              </div>
            </div>

            {/* Listado por día (Lunes a Domingo) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              {draftSchedule.map((dayRow) => {
                const isToday = dayRow.day_of_week === bogotaNow.dayOfWeek;
                const overnight =
                  dayRow.is_open &&
                  isOvernightShift(dayRow.open_time, dayRow.close_time);

                return (
                  <div
                    key={dayRow.day_of_week}
                    className={`p-4 border rounded-2xl transition-colors space-y-3 ${
                      dayRow.is_open
                        ? isToday
                          ? "bg-emerald-50/40 border-emerald-300"
                          : "bg-muted/20 border-border"
                        : "bg-muted/50 border-dashed opacity-85"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm">
                          {DAY_LABELS_BY_DOW[dayRow.day_of_week]}
                        </span>
                        {isToday && (
                          <Badge className="bg-emerald-600 text-white text-[10px] px-2 py-0.5 font-bold">
                            HOY
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span
                          className={`text-xs font-bold ${
                            dayRow.is_open
                              ? "text-emerald-700"
                              : "text-muted-foreground"
                          }`}
                        >
                          {dayRow.is_open ? "Abierto" : "Cerrado"}
                        </span>
                        <Switch
                          checked={dayRow.is_open}
                          onCheckedChange={(checked) =>
                            handleUpdateDay(dayRow.day_of_week, {
                              is_open: checked,
                            })
                          }
                        />
                      </div>
                    </div>

                    {dayRow.is_open ? (
                      <>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                              Hora apertura
                            </label>
                            <Input
                              type="time"
                              value={dayRow.open_time}
                              onChange={(e) =>
                                handleUpdateDay(dayRow.day_of_week, {
                                  open_time: e.target.value,
                                })
                              }
                              className="h-9 bg-background text-xs font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                              Hora cierre
                            </label>
                            <Input
                              type="time"
                              value={dayRow.close_time}
                              onChange={(e) =>
                                handleUpdateDay(dayRow.day_of_week, {
                                  close_time: e.target.value,
                                })
                              }
                              className="h-9 bg-background text-xs font-semibold"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <span className="text-xs font-semibold text-emerald-700 bg-emerald-100/80 px-2.5 py-1 rounded-lg">
                            {formatScheduleRange12h(
                              dayRow.open_time,
                              dayRow.close_time,
                            )}
                          </span>
                          <div className="flex items-center gap-2">
                            {overnight && (
                              <span className="text-[11px] text-amber-700 font-semibold">
                                Cierra madrugada sig.
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleApplyToAllDays(
                                  dayRow.open_time,
                                  dayRow.close_time,
                                  false,
                                )
                              }
                              className="text-[11px] font-semibold text-muted-foreground hover:text-foreground underline"
                            >
                              Copiar hora
                            </button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="text-xs font-medium text-muted-foreground bg-background/70 border rounded-xl px-3 py-2">
                        Día marcado como cerrado — los clientes verán el menú sin
                        opción de pedido.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
