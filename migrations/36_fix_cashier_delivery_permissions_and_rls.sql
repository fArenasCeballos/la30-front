-- ============================================================================
-- Migración 36: Desbloquear permisos RPC, sesión y RLS multi-tienda para rol caja
-- Corrige:
--   1) 42501 permission denied for function has_other_sessions y RPCs POS
--   2) Políticas RLS de orders/catálogos/cierres/siigo_invoices para soportar
--      allowed_store_ids y acceso global (store_id IS NULL) en rol caja
--   3) Políticas UPDATE en orders para creación/despacho/asignación de domicilios
-- ============================================================================

-- ── 1. Endurecer has_other_sessions() y evitar fallos con JWT sin session_id ──
CREATE OR REPLACE FUNCTION public.has_other_sessions()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_count int;
  v_current_session_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  BEGIN
    v_current_session_id := NULLIF(auth.jwt()->>'session_id', '')::uuid;
  EXCEPTION WHEN OTHERS THEN
    v_current_session_id := NULL;
  END;

  SELECT COUNT(*) INTO v_count
  FROM auth.sessions
  WHERE user_id = auth.uid()
    AND (v_current_session_id IS NULL OR id != v_current_session_id);

  RETURN COALESCE(v_count, 0) > 0;
END;
$$;

COMMENT ON FUNCTION public.has_other_sessions() IS 'Verifica si el usuario autenticado tiene sesiones activas en otros dispositivos.';


-- ── 2. Helper RLS: valida acceso del usuario autenticado a una sede ──────────
-- Replica exactamente la lógica de StoreContext.tsx + CompanyContext.tsx
CREATE OR REPLACE FUNCTION public.user_has_store_access(p_store_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile RECORD;
  v_store_company_id UUID;
BEGIN
  IF auth.uid() IS NULL OR p_store_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT role, is_active, store_id, allowed_store_ids, company_ids
  INTO v_profile
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_profile IS NULL OR v_profile.is_active = FALSE THEN
    RETURN FALSE;
  END IF;

  -- Validar aislamiento por empresa si company_ids está restringido
  IF v_profile.company_ids IS NOT NULL AND cardinality(v_profile.company_ids) > 0 THEN
    SELECT company_id INTO v_store_company_id
    FROM public.stores
    WHERE id = p_store_id;

    IF v_store_company_id IS NULL OR NOT (v_store_company_id = ANY(v_profile.company_ids)) THEN
      RETURN FALSE;
    END IF;
  END IF;

  IF v_profile.role = 'admin' THEN
    RETURN TRUE;
  END IF;

  IF v_profile.allowed_store_ids IS NOT NULL AND cardinality(v_profile.allowed_store_ids) > 0 THEN
    RETURN p_store_id = ANY(v_profile.allowed_store_ids);
  END IF;

  IF v_profile.store_id IS NOT NULL THEN
    RETURN p_store_id = v_profile.store_id;
  END IF;

  -- Si store_id y allowed_store_ids son NULL/vacíos -> acceso global en sus empresas
  RETURN TRUE;
END;
$$;

COMMENT ON FUNCTION public.user_has_store_access(UUID) IS 'Valida si auth.uid() tiene acceso a p_store_id considerando rol, company_ids, allowed_store_ids y store_id.';


-- ── 3. Actualizar create_order para soportar allowed_store_ids y acceso global ─
CREATE OR REPLACE FUNCTION public.create_order(
  p_locator  TEXT,
  p_items    JSONB,
  p_notes    TEXT DEFAULT NULL,
  p_store_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order_id       UUID;
  v_ticket_number  INTEGER;
  v_total          INTEGER := 0;
  v_item           JSONB;
  v_product        RECORD;
  v_profile        RECORD;
  v_resolved_store UUID;
BEGIN
  SELECT role, is_active, store_id, allowed_store_ids
  INTO v_profile
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_profile IS NULL OR v_profile.is_active IS NOT TRUE OR v_profile.role NOT IN ('admin', 'mesero', 'caja') THEN
    RAISE EXCEPTION 'Sin permisos para crear pedidos';
  END IF;

  IF p_locator IS NULL OR trim(p_locator) = '' THEN
    RAISE EXCEPTION 'El localizador es obligatorio';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El pedido debe tener al menos un producto';
  END IF;

  -- Resolver tienda: parámetro explícito > store_id del perfil > primera sede de allowed_store_ids
  v_resolved_store := COALESCE(
    p_store_id,
    v_profile.store_id,
    CASE
      WHEN v_profile.allowed_store_ids IS NOT NULL AND cardinality(v_profile.allowed_store_ids) > 0
      THEN v_profile.allowed_store_ids[1]
      ELSE NULL
    END
  );

  IF v_resolved_store IS NULL THEN
    RAISE EXCEPTION 'No se pudo determinar la tienda para este pedido';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.stores WHERE id = v_resolved_store AND is_active = TRUE) THEN
    RAISE EXCEPTION 'Tienda no encontrada o inactiva';
  END IF;

  IF NOT public.user_has_store_access(v_resolved_store) THEN
    RAISE EXCEPTION 'No tienes acceso autorizado a esta sede';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product FROM public.products WHERE id = (v_item->>'product_id')::UUID;
    IF v_product IS NULL THEN
      RAISE EXCEPTION 'Producto no encontrado: %', v_item->>'product_id';
    END IF;
    IF NOT v_product.available THEN
      RAISE EXCEPTION 'Producto no disponible: %', v_product.name;
    END IF;
    IF (v_item->>'quantity')::INTEGER < 1 THEN
      RAISE EXCEPTION 'Cantidad inválida para: %', v_product.name;
    END IF;
    v_total := v_total + (v_item->>'unit_price')::INTEGER * (v_item->>'quantity')::INTEGER;
  END LOOP;

  INSERT INTO public.orders (locator, status, total, notes, created_by, store_id)
  VALUES (trim(p_locator), 'pendiente', v_total, p_notes, auth.uid(), v_resolved_store)
  RETURNING id, ticket_number INTO v_order_id, v_ticket_number;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    INSERT INTO public.order_items (order_id, product_id, quantity, unit_price, notes)
    VALUES (
      v_order_id,
      (v_item->>'product_id')::UUID,
      (v_item->>'quantity')::INTEGER,
      (v_item->>'unit_price')::INTEGER,
      v_item->>'notes'
    );
  END LOOP;

  RETURN jsonb_build_object(
    'order_id',      v_order_id,
    'locator',       trim(p_locator),
    'total',         v_total,
    'status',        'pendiente',
    'ticket_number', v_ticket_number,
    'store_id',      v_resolved_store
  );
END;
$$;


-- ── 4. Políticas RLS compatibles con allowed_store_ids y acceso global ────────

-- 4.1 ORDERS: SELECT y UPDATE para domicilios/operación
DROP POLICY IF EXISTS "orders: ver" ON public.orders;
CREATE POLICY "orders: ver" ON public.orders
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

DROP POLICY IF EXISTS "orders: actualizar_operativo" ON public.orders;
CREATE POLICY "orders: actualizar_operativo" ON public.orders
  FOR UPDATE TO authenticated
  USING (
    public.user_has_store_access(store_id)
    AND (
      public.auth_user_role() IN ('admin', 'caja')
      OR (public.auth_user_role() = 'mesero' AND created_by = auth.uid())
    )
  )
  WITH CHECK (
    public.user_has_store_access(store_id)
    AND (
      public.auth_user_role() IN ('admin', 'caja')
      OR (public.auth_user_role() = 'mesero' AND created_by = auth.uid())
    )
  );

-- 4.2 ORDER_ITEMS & PAYMENTS: asegurar lectura en todas las sedes permitidas
DROP POLICY IF EXISTS "order_items: ver por tienda" ON public.order_items;
CREATE POLICY "order_items: ver por tienda" ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id
        AND public.user_has_store_access(o.store_id)
    )
  );

DROP POLICY IF EXISTS "payments: ver por tienda" ON public.payments;
CREATE POLICY "payments: ver por tienda" ON public.payments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id
        AND public.user_has_store_access(o.store_id)
    )
  );

-- 4.3 CATÁLOGOS (store_ids[]): soportar allowed_store_ids y acceso global
DROP POLICY IF EXISTS "categories: ver" ON public.categories;
CREATE POLICY "categories: ver" ON public.categories
  FOR SELECT TO authenticated
  USING (
    public.auth_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM unnest(store_ids) AS sid
      WHERE public.user_has_store_access(sid)
    )
  );

DROP POLICY IF EXISTS "products: ver" ON public.products;
CREATE POLICY "products: ver" ON public.products
  FOR SELECT TO authenticated
  USING (
    public.auth_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM unnest(store_ids) AS sid
      WHERE public.user_has_store_access(sid)
    )
  );

DROP POLICY IF EXISTS "custom_options: ver" ON public.product_custom_options;
CREATE POLICY "custom_options: ver" ON public.product_custom_options
  FOR SELECT TO authenticated
  USING (
    public.auth_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM unnest(store_ids) AS sid
      WHERE public.user_has_store_access(sid)
    )
  );

DROP POLICY IF EXISTS "extras: ver" ON public.product_extras;
CREATE POLICY "extras: ver" ON public.product_extras
  FOR SELECT TO authenticated
  USING (
    public.auth_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM unnest(store_ids) AS sid
      WHERE public.user_has_store_access(sid)
    )
  );

-- 4.4 CASH_REGISTER_CLOSINGS & SIIGO_INVOICES
DROP POLICY IF EXISTS "cash_closings: ver" ON public.cash_register_closings;
CREATE POLICY "cash_closings: ver" ON public.cash_register_closings
  FOR SELECT TO authenticated
  USING (
    public.auth_user_role() IN ('admin', 'caja')
    AND public.user_has_store_access(store_id)
  );

DROP POLICY IF EXISTS "siigo_invoices: caja ver" ON public.siigo_invoices;
CREATE POLICY "siigo_invoices: caja ver" ON public.siigo_invoices
  FOR SELECT TO authenticated
  USING (public.auth_user_role() IN ('admin', 'caja'));


-- ── 5. Desbloquear EXECUTE para authenticated en todas las RPCs operativas ───
DO $$
DECLARE
  v_proc RECORD;
BEGIN
  FOR v_proc IN
    SELECT p.oid::regprocedure AS func_sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'has_other_sessions',
        'auth_user_role',
        'user_has_store_access',
        'get_my_profile',
        'get_user_companies',
        'mark_notifications_read',
        'clear_my_notifications',
        'get_unread_count',
        'get_customization_for_category',
        'create_order',
        'update_order',
        'update_order_status',
        'toggle_order_item_completed',
        'process_payment',
        'deduct_stock_from_order',
        'generate_cash_closing',
        'get_dashboard_stats',
        'get_top_products',
        'get_reporteria_stats'
      )
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role;', v_proc.func_sig);
  END LOOP;
END $$;
