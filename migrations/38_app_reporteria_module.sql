-- ============================================================================
-- SCRIPT 38: Módulo Exclusivo de Reportería de la App Móvil (la30-app)
-- Fecha: 2026-12-23
-- Descripción:
--   1. Índices de alto rendimiento para consultas masivas sobre órdenes App,
--      clientes registrados (app_customers) y transacciones Wompi (app_payments).
--   2. RPC get_app_reporteria_stats: agregaciones en servidor para cuentas
--      registradas, consumo por persona (período + histórico), desglose Wompi
--      bruto/comisión/IVA/neto, efectivo en tienda, efectivo contraentrega,
--      cupones, domiciliarios, top productos y series diarias/horarias.
--   3. RPC get_app_orders_detail: paginación rápida y carga por lotes para
--      detalle de pedidos App, productos por orden, repartidor y exportación.
-- ============================================================================

-- 1. Índices optimizados para rangos largos y reportes masivos
CREATE INDEX IF NOT EXISTS idx_orders_app_source_created_at
  ON public.orders (created_at DESC, store_id)
  WHERE COALESCE(lower(trim(order_source)), '') IN ('app', 'app_movil', 'mobile');

CREATE INDEX IF NOT EXISTS idx_orders_app_customer_created_at
  ON public.orders (app_customer_id, created_at DESC)
  WHERE app_customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_app_payments_order_status
  ON public.app_payments (order_id, status);

CREATE INDEX IF NOT EXISTS idx_app_customers_created_at
  ON public.app_customers (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id_product
  ON public.order_items (order_id, product_id);

-- 2. Helper interno para clasificar el canal de pago efectivo de una orden App
CREATE OR REPLACE FUNCTION public._resolve_app_payment_channel(
  p_status TEXT,
  p_is_prepaid BOOLEAN,
  p_app_payment_method TEXT,
  p_has_approved_wompi BOOLEAN,
  p_pos_paid_total INTEGER
)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN COALESCE(p_is_prepaid, false) = true OR COALESCE(p_has_approved_wompi, false) = true
      THEN 'wompi'
    WHEN lower(trim(COALESCE(p_app_payment_method, ''))) = 'efectivo_tienda'
      THEN 'efectivo_tienda'
    WHEN lower(trim(COALESCE(p_app_payment_method, ''))) IN (
      'efectivo_domicilio',
      'efectivo_contraentrega',
      'efectivo_puerta',
      'contraentrega',
      'cash_on_delivery'
    )
      THEN 'efectivo_contraentrega'
    WHEN p_status = 'cancelado'
      THEN 'borrador_abandonado'
    WHEN COALESCE(p_pos_paid_total, 0) > 0
      THEN 'pos_legacy'
    ELSE 'otro_app'
  END;
$$;

-- 3. RPC Principal de Estadísticas y Rankings de la App Móvil
CREATE OR REPLACE FUNCTION public.get_app_reporteria_stats(
  p_start TIMESTAMPTZ,
  p_end TIMESTAMPTZ,
  p_store_id UUID DEFAULT NULL,
  p_company_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_role TEXT;
  v_allowed_stores UUID[];
  v_result JSONB;
BEGIN
  -- Validar rol autenticado autorizado (admin o caja)
  SELECT role::TEXT INTO v_user_role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = TRUE;

  IF COALESCE(v_user_role, '') NOT IN ('admin', 'caja') THEN
    RAISE EXCEPTION 'Sin permisos para consultar reportes de la app móvil';
  END IF;

  -- Resolver sedes accesibles respetando tienda o empresa seleccionada
  IF p_store_id IS NOT NULL THEN
    IF NOT public.user_has_store_access(p_store_id) THEN
      RAISE EXCEPTION 'Sin acceso autorizado a esta sede';
    END IF;
    v_allowed_stores := ARRAY[p_store_id];
  ELSIF p_company_id IS NOT NULL THEN
    SELECT COALESCE(array_agg(s.id), ARRAY[]::UUID[])
    INTO v_allowed_stores
    FROM public.stores s
    WHERE s.company_id = p_company_id
      AND public.user_has_store_access(s.id);
  ELSE
    SELECT COALESCE(array_agg(s.id), ARRAY[]::UUID[])
    INTO v_allowed_stores
    FROM public.stores s
    WHERE public.user_has_store_access(s.id);
  END IF;

  WITH target_orders AS (
    SELECT
      o.id,
      o.locator,
      o.ticket_number,
      o.status::TEXT AS status,
      COALESCE(o.total, 0)::NUMERIC AS total,
      COALESCE(o.delivery_fee, 0)::NUMERIC AS delivery_fee,
      NULLIF(TRIM(o.coupon_code), '') AS coupon_code,
      COALESCE(o.coupon_discount, 0)::NUMERIC AS coupon_discount,
      COALESCE(o.is_delivery, false) AS is_delivery,
      COALESCE(o.is_dispatched, false) AS is_dispatched,
      COALESCE(o.is_prepaid, false) AS is_prepaid,
      o.app_payment_method,
      o.app_customer_id,
      o.driver_id,
      o.store_id,
      o.created_at
    FROM public.orders o
    WHERE COALESCE(lower(trim(o.order_source)), '') IN ('app', 'app_movil', 'mobile')
      AND o.store_id = ANY(v_allowed_stores)
      AND o.created_at >= p_start
      AND o.created_at <= p_end
  ),
  app_pay_agg AS (
    SELECT
      ap.order_id,
      BOOL_OR(ap.status = 'approved') AS has_approved,
      COUNT(*)::INT AS attempts_count,
      COALESCE(SUM(ap.amount) FILTER (WHERE ap.status = 'approved'), 0)::NUMERIC AS approved_amount,
      COALESCE((
        SELECT UPPER(TRIM(COALESCE(ap2.webhook_payload->>'payment_method_type', ap2.method, 'WOMPI')))
        FROM public.app_payments ap2
        WHERE ap2.order_id = ap.order_id
        ORDER BY (ap2.status = 'approved') DESC, ap2.updated_at DESC, ap2.created_at DESC
        LIMIT 1
      ), 'WOMPI') AS wompi_method,
      COALESCE((
        SELECT SUM(
          CASE
            WHEN jsonb_typeof(ap_fee.webhook_payload->'entries') = 'array' THEN
              COALESCE((
                SELECT SUM(ABS(COALESCE((entry->>'amount_in_cents')::NUMERIC, 0)) / 100.0)
                FROM jsonb_array_elements(ap_fee.webhook_payload->'entries') AS entry
                WHERE entry->>'concept' = 'TRANSACTION_FEE'
              ), 0)
            ELSE 0
          END
        )
        FROM public.app_payments ap_fee
        WHERE ap_fee.order_id = ap.order_id AND ap_fee.status = 'approved'
      ), 0)::NUMERIC AS wompi_fee,
      COALESCE((
        SELECT SUM(
          CASE
            WHEN jsonb_typeof(ap_vat.webhook_payload->'entries') = 'array' THEN
              COALESCE((
                SELECT SUM(ABS(COALESCE((entry->>'amount_in_cents')::NUMERIC, 0)) / 100.0)
                FROM jsonb_array_elements(ap_vat.webhook_payload->'entries') AS entry
                WHERE entry->>'concept' = 'TRANSACTION_FEE_VAT'
              ), 0)
            ELSE 0
          END
        )
        FROM public.app_payments ap_vat
        WHERE ap_vat.order_id = ap.order_id AND ap_vat.status = 'approved'
      ), 0)::NUMERIC AS wompi_vat
    FROM public.app_payments ap
    WHERE ap.order_id IN (SELECT id FROM target_orders)
    GROUP BY ap.order_id
  ),
  pos_pay_agg AS (
    SELECT
      p.order_id,
      COALESCE(SUM(
        COALESCE(
          NULLIF(p.amount_total, 0),
          COALESCE(p.amount_efectivo, 0) + COALESCE(p.amount_tarjeta, 0) + COALESCE(p.amount_nequi, 0)
        )
      ), 0)::INT AS pos_paid_total,
      COALESCE(SUM(
        CASE
          WHEN p.method::TEXT = 'efectivo' THEN COALESCE(NULLIF(p.amount_total, 0), COALESCE(p.amount_efectivo, 0))
          WHEN p.method::TEXT = 'mixto' THEN COALESCE(p.amount_efectivo, 0)
          ELSE 0
        END
      ), 0)::INT AS pos_cash_total,
      COALESCE(SUM(
        CASE
          WHEN p.method::TEXT IN ('tarjeta', 'tarjeta_debito', 'tarjeta_credito') THEN COALESCE(NULLIF(p.amount_total, 0), COALESCE(p.amount_tarjeta, 0))
          WHEN p.method::TEXT = 'mixto' THEN COALESCE(p.amount_tarjeta, 0)
          ELSE 0
        END
      ), 0)::INT AS pos_card_total,
      COALESCE(SUM(
        CASE
          WHEN p.method::TEXT IN ('nequi', 'daviplata', 'transferencia') THEN COALESCE(NULLIF(p.amount_total, 0), COALESCE(p.amount_nequi, 0))
          WHEN p.method::TEXT = 'mixto' THEN COALESCE(p.amount_nequi, 0)
          ELSE 0
        END
      ), 0)::INT AS pos_transfer_total
    FROM public.payments p
    WHERE p.order_id IN (SELECT id FROM target_orders)
    GROUP BY p.order_id
  ),
  scoped_app_orders AS (
    SELECT
      o.id,
      o.locator,
      o.ticket_number,
      o.status,
      o.total,
      o.delivery_fee,
      o.coupon_code,
      o.coupon_discount,
      o.is_delivery,
      o.is_dispatched,
      o.is_prepaid,
      o.app_payment_method,
      o.app_customer_id,
      o.driver_id,
      o.store_id,
      o.created_at,
      COALESCE(apa.has_approved, false) AS has_approved_wompi,
      COALESCE(apa.attempts_count, 0) AS wompi_attempts_count,
      COALESCE(apa.wompi_method, 'WOMPI') AS wompi_method,
      COALESCE(apa.approved_amount, 0) AS wompi_approved_amount,
      COALESCE(apa.wompi_fee, 0) AS wompi_fee,
      COALESCE(apa.wompi_vat, 0) AS wompi_vat,
      (COALESCE(apa.wompi_fee, 0) + COALESCE(apa.wompi_vat, 0)) AS wompi_deducted,
      COALESCE(ppa.pos_paid_total, 0) AS pos_paid_total,
      COALESCE(ppa.pos_cash_total, 0) AS pos_cash_total,
      COALESCE(ppa.pos_card_total, 0) AS pos_card_total,
      COALESCE(ppa.pos_transfer_total, 0) AS pos_transfer_total,
      public._resolve_app_payment_channel(
        o.status,
        o.is_prepaid,
        o.app_payment_method,
        apa.has_approved,
        ppa.pos_paid_total
      ) AS payment_channel
    FROM target_orders o
    LEFT JOIN app_pay_agg apa ON apa.order_id = o.id
    LEFT JOIN pos_pay_agg ppa ON ppa.order_id = o.id
  ),
  valid_orders AS (
    SELECT *
    FROM scoped_app_orders
    WHERE payment_channel <> 'borrador_abandonado'
  ),
  real_non_cancelled AS (
    SELECT *
    FROM valid_orders
    WHERE status <> 'cancelado'
  ),
  all_time_customer_orders AS (
    SELECT
      o.app_customer_id,
      COUNT(*) FILTER (WHERE o.status::TEXT <> 'cancelado')::INT AS lifetime_orders,
      COALESCE(SUM(o.total) FILTER (WHERE o.status::TEXT <> 'cancelado'), 0)::NUMERIC AS lifetime_spent,
      MAX(o.created_at) FILTER (WHERE o.status::TEXT <> 'cancelado') AS last_order_at
    FROM public.orders o
    WHERE COALESCE(lower(trim(o.order_source)), '') IN ('app', 'app_movil', 'mobile')
      AND o.app_customer_id IS NOT NULL
      AND o.store_id = ANY(v_allowed_stores)
    GROUP BY o.app_customer_id
  ),
  period_customer_orders AS (
    SELECT
      vo.app_customer_id,
      COUNT(*) FILTER (WHERE vo.status <> 'cancelado')::INT AS period_orders,
      COUNT(*) FILTER (WHERE vo.status = 'entregado')::INT AS period_delivered,
      COALESCE(SUM(vo.total) FILTER (WHERE vo.status <> 'cancelado'), 0)::NUMERIC AS period_spent,
      COALESCE(SUM(vo.total) FILTER (WHERE vo.status = 'entregado'), 0)::NUMERIC AS period_delivered_spent,
      COALESCE(SUM(vo.total) FILTER (WHERE vo.status <> 'cancelado' AND vo.payment_channel = 'wompi'), 0)::NUMERIC AS period_wompi_spent,
      COALESCE(SUM(vo.total) FILTER (WHERE vo.status <> 'cancelado' AND vo.payment_channel IN ('efectivo_tienda', 'efectivo_contraentrega')), 0)::NUMERIC AS period_cash_spent,
      COALESCE(SUM(vo.total) FILTER (WHERE vo.status <> 'cancelado' AND vo.payment_channel IN ('pos_legacy', 'otro_app')), 0)::NUMERIC AS period_other_spent,
      COALESCE(SUM(vo.coupon_discount) FILTER (WHERE vo.status <> 'cancelado'), 0)::NUMERIC AS period_discount,
      COALESCE(SUM(vo.delivery_fee) FILTER (WHERE vo.status <> 'cancelado'), 0)::NUMERIC AS period_delivery_fees,
      COUNT(*) FILTER (WHERE vo.status <> 'cancelado' AND vo.is_delivery = true)::INT AS period_delivery_count,
      COUNT(*) FILTER (WHERE vo.status <> 'cancelado' AND vo.is_delivery = false)::INT AS period_pickup_count
    FROM valid_orders vo
    WHERE vo.app_customer_id IS NOT NULL
    GROUP BY vo.app_customer_id
  ),
  abandoned_customer_orders AS (
    SELECT
      sao.app_customer_id,
      COUNT(*)::INT AS abandoned_count
    FROM scoped_app_orders sao
    WHERE sao.payment_channel = 'borrador_abandonado'
      AND sao.app_customer_id IS NOT NULL
    GROUP BY sao.app_customer_id
  ),
  customer_addresses_agg AS (
    SELECT
      aca.customer_id,
      COUNT(*)::INT AS addresses_count
    FROM public.app_customer_addresses aca
    GROUP BY aca.customer_id
  ),
  customer_rows AS (
    SELECT
      ac.id,
      ac.first_name,
      ac.last_name,
      NULLIF(TRIM(CONCAT(COALESCE(ac.first_name, ''), ' ', COALESCE(ac.last_name, ''))), '') AS full_name,
      ac.phone,
      ac.email,
      COALESCE(ac.is_verified, false) AS is_verified,
      ac.created_at,
      COALESCE(caa.addresses_count, 0) AS addresses_count,
      COALESCE(pco.period_orders, 0) AS period_orders,
      COALESCE(pco.period_delivered, 0) AS period_delivered,
      COALESCE(pco.period_spent, 0) AS period_spent,
      COALESCE(pco.period_delivered_spent, 0) AS period_delivered_spent,
      COALESCE(pco.period_wompi_spent, 0) AS period_wompi_spent,
      COALESCE(pco.period_cash_spent, 0) AS period_cash_spent,
      COALESCE(pco.period_other_spent, 0) AS period_other_spent,
      COALESCE(pco.period_discount, 0) AS period_discount,
      COALESCE(pco.period_delivery_fees, 0) AS period_delivery_fees,
      COALESCE(pco.period_delivery_count, 0) AS period_delivery_count,
      COALESCE(pco.period_pickup_count, 0) AS period_pickup_count,
      COALESCE(aco.abandoned_count, 0) AS period_abandoned_count,
      COALESCE(atco.lifetime_orders, 0) AS lifetime_orders,
      COALESCE(atco.lifetime_spent, 0) AS lifetime_spent,
      atco.last_order_at
    FROM public.app_customers ac
    LEFT JOIN customer_addresses_agg caa ON caa.customer_id = ac.id
    LEFT JOIN period_customer_orders pco ON pco.app_customer_id = ac.id
    LEFT JOIN abandoned_customer_orders aco ON aco.app_customer_id = ac.id
    LEFT JOIN all_time_customer_orders atco ON atco.app_customer_id = ac.id
  )
  SELECT jsonb_build_object(
    'summary', (
      SELECT jsonb_build_object(
        'total_orders_valid', COUNT(*),
        'completed_orders', COUNT(*) FILTER (WHERE status = 'entregado'),
        'active_orders', COUNT(*) FILTER (WHERE status IN ('pendiente', 'confirmado', 'en_preparacion', 'listo')),
        'cancelled_orders', COUNT(*) FILTER (WHERE status = 'cancelado'),
        'abandoned_wompi_count', (SELECT COUNT(*) FROM scoped_app_orders WHERE payment_channel = 'borrador_abandonado'),
        'abandoned_wompi_amount', (SELECT COALESCE(SUM(total), 0) FROM scoped_app_orders WHERE payment_channel = 'borrador_abandonado'),
        'total_revenue', COALESCE(SUM(total) FILTER (WHERE status = 'entregado'), 0),
        'active_pipeline_revenue', COALESCE(SUM(total) FILTER (WHERE status IN ('pendiente', 'confirmado', 'en_preparacion', 'listo')), 0),
        'valid_sales_total', COALESCE(SUM(total) FILTER (WHERE status <> 'cancelado'), 0),
        'avg_ticket', COALESCE(ROUND(AVG(total) FILTER (WHERE status <> 'cancelado')), 0),
        'delivery_orders_count', COUNT(*) FILTER (WHERE status <> 'cancelado' AND is_delivery = true),
        'pickup_orders_count', COUNT(*) FILTER (WHERE status <> 'cancelado' AND is_delivery = false),
        'delivery_revenue', COALESCE(SUM(total) FILTER (WHERE status <> 'cancelado' AND is_delivery = true), 0),
        'pickup_revenue', COALESCE(SUM(total) FILTER (WHERE status <> 'cancelado' AND is_delivery = false), 0),
        'delivery_fees_total', COALESCE(SUM(delivery_fee) FILTER (WHERE status <> 'cancelado'), 0),
        'coupon_discount_total', COALESCE(SUM(coupon_discount) FILTER (WHERE status <> 'cancelado'), 0),
        'coupon_orders_count', COUNT(*) FILTER (WHERE status <> 'cancelado' AND coupon_discount > 0),
        'unique_customers_count', COUNT(DISTINCT app_customer_id) FILTER (WHERE status <> 'cancelado' AND app_customer_id IS NOT NULL),
        'items_sold', COALESCE((
          SELECT SUM(oi.quantity)
          FROM public.order_items oi
          JOIN real_non_cancelled rnc ON rnc.id = oi.order_id
        ), 0)
      )
      FROM valid_orders
    ),
    'financial', (
      SELECT jsonb_build_object(
        'wompi_orders_count', COUNT(*) FILTER (WHERE payment_channel = 'wompi'),
        'wompi_gross_total', COALESCE(SUM(
          CASE WHEN payment_channel = 'wompi' THEN COALESCE(NULLIF(wompi_approved_amount, 0), total) ELSE 0 END
        ), 0),
        'wompi_fee_total', COALESCE(SUM(CASE WHEN payment_channel = 'wompi' THEN wompi_fee ELSE 0 END), 0),
        'wompi_vat_total', COALESCE(SUM(CASE WHEN payment_channel = 'wompi' THEN wompi_vat ELSE 0 END), 0),
        'wompi_deducted_total', COALESCE(SUM(CASE WHEN payment_channel = 'wompi' THEN wompi_deducted ELSE 0 END), 0),
        'wompi_net_total', COALESCE(SUM(
          CASE
            WHEN payment_channel = 'wompi'
            THEN GREATEST(0, COALESCE(NULLIF(wompi_approved_amount, 0), total) - wompi_deducted)
            ELSE 0
          END
        ), 0),
        'wompi_delivered_gross', COALESCE(SUM(
          CASE WHEN payment_channel = 'wompi' AND status = 'entregado' THEN COALESCE(NULLIF(wompi_approved_amount, 0), total) ELSE 0 END
        ), 0),
        'wompi_by_method', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'method', m.method_name,
              'orders_count', m.orders_count,
              'gross_total', m.gross_total,
              'fee_total', m.fee_total,
              'vat_total', m.vat_total,
              'deducted_total', m.deducted_total,
              'net_total', m.net_total
            )
            ORDER BY m.gross_total DESC
          )
          FROM (
            SELECT
              wompi_method AS method_name,
              COUNT(*)::INT AS orders_count,
              COALESCE(SUM(COALESCE(NULLIF(wompi_approved_amount, 0), total)), 0)::NUMERIC AS gross_total,
              COALESCE(SUM(wompi_fee), 0)::NUMERIC AS fee_total,
              COALESCE(SUM(wompi_vat), 0)::NUMERIC AS vat_total,
              COALESCE(SUM(wompi_deducted), 0)::NUMERIC AS deducted_total,
              COALESCE(SUM(GREATEST(0, COALESCE(NULLIF(wompi_approved_amount, 0), total) - wompi_deducted)), 0)::NUMERIC AS net_total
            FROM real_non_cancelled
            WHERE payment_channel = 'wompi'
            GROUP BY wompi_method
          ) m
        ), '[]'::JSONB),
        'cash_store_orders_count', COUNT(*) FILTER (WHERE payment_channel = 'efectivo_tienda'),
        'cash_store_ordered_total', COALESCE(SUM(total) FILTER (WHERE payment_channel = 'efectivo_tienda'), 0),
        'cash_store_collected_total', COALESCE(SUM(
          CASE WHEN payment_channel = 'efectivo_tienda' THEN LEAST(total, pos_paid_total) ELSE 0 END
        ), 0),
        'cash_store_pending_total', COALESCE(SUM(
          CASE WHEN payment_channel = 'efectivo_tienda' AND status <> 'entregado' THEN GREATEST(0, total - pos_paid_total) ELSE 0 END
        ), 0),
        'cash_delivery_orders_count', COUNT(*) FILTER (WHERE payment_channel = 'efectivo_contraentrega'),
        'cash_delivery_ordered_total', COALESCE(SUM(total) FILTER (WHERE payment_channel = 'efectivo_contraentrega'), 0),
        'cash_delivery_collected_total', COALESCE(SUM(
          CASE WHEN payment_channel = 'efectivo_contraentrega' THEN LEAST(total, pos_paid_total) ELSE 0 END
        ), 0),
        'cash_delivery_pending_total', COALESCE(SUM(
          CASE WHEN payment_channel = 'efectivo_contraentrega' AND status <> 'entregado' THEN GREATEST(0, total - pos_paid_total) ELSE 0 END
        ), 0),
        'pos_legacy_orders_count', COUNT(*) FILTER (WHERE payment_channel = 'pos_legacy'),
        'pos_legacy_total', COALESCE(SUM(total) FILTER (WHERE payment_channel = 'pos_legacy'), 0),
        'other_app_orders_count', COUNT(*) FILTER (WHERE payment_channel = 'otro_app'),
        'other_app_total', COALESCE(SUM(total) FILTER (WHERE payment_channel = 'otro_app'), 0),
        'pos_collected_cash_total', COALESCE(SUM(pos_cash_total) FILTER (WHERE payment_channel IN ('efectivo_tienda', 'efectivo_contraentrega', 'pos_legacy')), 0),
        'pos_collected_card_total', COALESCE(SUM(pos_card_total) FILTER (WHERE payment_channel IN ('efectivo_tienda', 'efectivo_contraentrega', 'pos_legacy')), 0),
        'pos_collected_transfer_total', COALESCE(SUM(pos_transfer_total) FILTER (WHERE payment_channel IN ('efectivo_tienda', 'efectivo_contraentrega', 'pos_legacy')), 0)
      )
      FROM real_non_cancelled
    ),
    'top_combos', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'combo_label', tc.combo_label,
          'times_ordered', tc.times_ordered,
          'total_revenue', tc.total_revenue,
          'avg_order_value', tc.avg_order_value,
          'unique_customers', tc.unique_customers,
          'last_ordered_at', tc.last_ordered_at
        )
        ORDER BY tc.times_ordered DESC, tc.total_revenue DESC
      )
      FROM (
        SELECT
          ord_sig.combo_label,
          COUNT(*)::INT AS times_ordered,
          COALESCE(SUM(ord_sig.order_total), 0)::NUMERIC AS total_revenue,
          COALESCE(ROUND(AVG(ord_sig.order_total)), 0)::NUMERIC AS avg_order_value,
          COUNT(DISTINCT ord_sig.app_customer_id) FILTER (WHERE ord_sig.app_customer_id IS NOT NULL)::INT AS unique_customers,
          MAX(ord_sig.created_at) AS last_ordered_at
        FROM (
          SELECT
            agg.order_id,
            agg.order_total,
            agg.app_customer_id,
            agg.created_at,
            STRING_AGG(
              agg.qty::TEXT || 'x ' || agg.product_name,
              ' + '
              ORDER BY agg.product_name
            ) AS combo_label
          FROM (
            SELECT
              rnc.id AS order_id,
              rnc.total AS order_total,
              rnc.app_customer_id,
              rnc.created_at,
              COALESCE(p.name, 'Producto') AS product_name,
              SUM(oi.quantity)::INT AS qty
            FROM real_non_cancelled rnc
            JOIN public.order_items oi ON oi.order_id = rnc.id
            LEFT JOIN public.products p ON p.id = oi.product_id
            GROUP BY rnc.id, rnc.total, rnc.app_customer_id, rnc.created_at, COALESCE(p.name, 'Producto')
          ) agg
          GROUP BY agg.order_id, agg.order_total, agg.app_customer_id, agg.created_at
        ) ord_sig
        WHERE ord_sig.combo_label IS NOT NULL
        GROUP BY ord_sig.combo_label
        ORDER BY times_ordered DESC, total_revenue DESC
        LIMIT 15
      ) tc
    ), '[]'::JSONB),
    'customers_summary', (
      SELECT jsonb_build_object(
        'total_registered', COUNT(*),
        'verified_registered', COUNT(*) FILTER (WHERE is_verified = true),
        'new_in_period', COUNT(*) FILTER (WHERE created_at >= p_start AND created_at <= p_end),
        'active_buyers_in_period', COUNT(*) FILTER (WHERE period_orders > 0),
        'repeat_buyers_in_period', COUNT(*) FILTER (WHERE period_orders >= 2)
      )
      FROM customer_rows
    ),
    'customers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', cr.id,
          'first_name', cr.first_name,
          'last_name', cr.last_name,
          'full_name', COALESCE(cr.full_name, 'Sin nombre'),
          'phone', cr.phone,
          'email', cr.email,
          'is_verified', cr.is_verified,
          'created_at', cr.created_at,
          'addresses_count', cr.addresses_count,
          'period_orders', cr.period_orders,
          'period_delivered', cr.period_delivered,
          'period_spent', cr.period_spent,
          'period_delivered_spent', cr.period_delivered_spent,
          'period_wompi_spent', cr.period_wompi_spent,
          'period_cash_spent', cr.period_cash_spent,
          'period_other_spent', cr.period_other_spent,
          'period_discount', cr.period_discount,
          'period_delivery_fees', cr.period_delivery_fees,
          'period_delivery_count', cr.period_delivery_count,
          'period_pickup_count', cr.period_pickup_count,
          'period_abandoned_count', cr.period_abandoned_count,
          'lifetime_orders', cr.lifetime_orders,
          'lifetime_spent', cr.lifetime_spent,
          'last_order_at', cr.last_order_at
        )
        ORDER BY cr.period_spent DESC, cr.period_orders DESC, cr.lifetime_spent DESC, cr.created_at DESC
      )
      FROM (
        SELECT * FROM customer_rows
        ORDER BY period_spent DESC, period_orders DESC, lifetime_spent DESC, created_at DESC
        LIMIT 1000
      ) cr
    ), '[]'::JSONB),
    'top_products', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'product_id', tp.product_id,
          'product_name', tp.product_name,
          'category_name', tp.category_name,
          'units_sold', tp.units_sold,
          'revenue', tp.revenue,
          'orders_count', tp.orders_count,
          'unique_customers', tp.unique_customers
        )
        ORDER BY tp.units_sold DESC, tp.revenue DESC
      )
      FROM (
        SELECT
          oi.product_id,
          COALESCE(p.name, 'Producto eliminado') AS product_name,
          COALESCE(c.label, c.name, 'Sin categoría') AS category_name,
          SUM(oi.quantity)::INT AS units_sold,
          COALESCE(SUM(oi.unit_price * oi.quantity), 0)::NUMERIC AS revenue,
          COUNT(DISTINCT rnc.id)::INT AS orders_count,
          COUNT(DISTINCT rnc.app_customer_id) FILTER (WHERE rnc.app_customer_id IS NOT NULL)::INT AS unique_customers
        FROM public.order_items oi
        JOIN real_non_cancelled rnc ON rnc.id = oi.order_id
        LEFT JOIN public.products p ON p.id = oi.product_id
        LEFT JOIN public.categories c ON c.id = p.category_id
        GROUP BY oi.product_id, p.name, c.label, c.name
        ORDER BY units_sold DESC, revenue DESC
        LIMIT 30
      ) tp
    ), '[]'::JSONB),
    'drivers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'driver_id', d_agg.driver_id,
          'driver_name', d_agg.driver_name,
          'phone', d_agg.phone,
          'motorcycle_plate', d_agg.motorcycle_plate,
          'orders_count', d_agg.orders_count,
          'delivered_count', d_agg.delivered_count,
          'in_route_count', d_agg.in_route_count,
          'total_sales', d_agg.total_sales,
          'delivery_fees_total', d_agg.delivery_fees_total,
          'wompi_orders_count', d_agg.wompi_orders_count,
          'cash_delivery_orders_count', d_agg.cash_delivery_orders_count,
          'cash_delivery_total', d_agg.cash_delivery_total
        )
        ORDER BY d_agg.orders_count DESC, d_agg.total_sales DESC
      )
      FROM (
        SELECT
          dd.id AS driver_id,
          TRIM(CONCAT(dd.first_name, ' ', dd.last_name)) AS driver_name,
          dd.phone,
          dd.motorcycle_plate,
          COUNT(*)::INT AS orders_count,
          COUNT(*) FILTER (WHERE rnc.status = 'entregado')::INT AS delivered_count,
          COUNT(*) FILTER (WHERE rnc.status <> 'entregado')::INT AS in_route_count,
          COALESCE(SUM(rnc.total), 0)::NUMERIC AS total_sales,
          COALESCE(SUM(rnc.delivery_fee), 0)::NUMERIC AS delivery_fees_total,
          COUNT(*) FILTER (WHERE rnc.payment_channel = 'wompi')::INT AS wompi_orders_count,
          COUNT(*) FILTER (WHERE rnc.payment_channel = 'efectivo_contraentrega')::INT AS cash_delivery_orders_count,
          COALESCE(SUM(rnc.total) FILTER (WHERE rnc.payment_channel = 'efectivo_contraentrega'), 0)::NUMERIC AS cash_delivery_total
        FROM real_non_cancelled rnc
        JOIN public.delivery_drivers dd ON dd.id = rnc.driver_id
        WHERE rnc.is_delivery = true
        GROUP BY dd.id, dd.first_name, dd.last_name, dd.phone, dd.motorcycle_plate
      ) d_agg
    ), '[]'::JSONB),
    'coupons', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'coupon_code', cp.coupon_code,
          'uses_count', cp.uses_count,
          'discount_total', cp.discount_total,
          'orders_revenue', cp.orders_revenue
        )
        ORDER BY cp.discount_total DESC, cp.uses_count DESC
      )
      FROM (
        SELECT
          UPPER(rnc.coupon_code) AS coupon_code,
          COUNT(*)::INT AS uses_count,
          COALESCE(SUM(rnc.coupon_discount), 0)::NUMERIC AS discount_total,
          COALESCE(SUM(rnc.total), 0)::NUMERIC AS orders_revenue
        FROM real_non_cancelled rnc
        WHERE rnc.coupon_code IS NOT NULL AND rnc.coupon_discount > 0
        GROUP BY UPPER(rnc.coupon_code)
      ) cp
    ), '[]'::JSONB),
    'sales_by_day', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'date', d.date_txt,
          'ventas', d.ventas,
          'pedidos', d.pedidos,
          'wompi', d.wompi_ventas,
          'efectivo', d.cash_ventas
        )
        ORDER BY d.day_bucket
      )
      FROM (
        SELECT
          date_trunc('day', timezone('America/Bogota', created_at)) AS day_bucket,
          to_char(timezone('America/Bogota', created_at), 'DD/MM') AS date_txt,
          COALESCE(SUM(total), 0)::NUMERIC AS ventas,
          COUNT(*)::INT AS pedidos,
          COALESCE(SUM(total) FILTER (WHERE payment_channel = 'wompi'), 0)::NUMERIC AS wompi_ventas,
          COALESCE(SUM(total) FILTER (WHERE payment_channel IN ('efectivo_tienda', 'efectivo_contraentrega', 'pos_legacy')), 0)::NUMERIC AS cash_ventas
        FROM real_non_cancelled
        GROUP BY day_bucket, date_txt
      ) d
    ), '[]'::JSONB),
    'sales_by_hour', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'hora', h.hour_txt,
          'ventas', h.ventas,
          'pedidos', h.pedidos,
          'wompi', h.wompi_ventas,
          'efectivo', h.cash_ventas
        )
        ORDER BY h.hour_num
      )
      FROM (
        SELECT
          EXTRACT(HOUR FROM timezone('America/Bogota', created_at))::INT AS hour_num,
          LPAD(EXTRACT(HOUR FROM timezone('America/Bogota', created_at))::INT::TEXT, 2, '0') || ':00' AS hour_txt,
          COALESCE(SUM(total), 0)::NUMERIC AS ventas,
          COUNT(*)::INT AS pedidos,
          COALESCE(SUM(total) FILTER (WHERE payment_channel = 'wompi'), 0)::NUMERIC AS wompi_ventas,
          COALESCE(SUM(total) FILTER (WHERE payment_channel IN ('efectivo_tienda', 'efectivo_contraentrega', 'pos_legacy')), 0)::NUMERIC AS cash_ventas
        FROM real_non_cancelled
        GROUP BY hour_num, hour_txt
      ) h
    ), '[]'::JSONB)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_app_reporteria_stats(TIMESTAMPTZ, TIMESTAMPTZ, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_app_reporteria_stats(TIMESTAMPTZ, TIMESTAMPTZ, UUID, UUID) TO authenticated, service_role;

-- 4. RPC Paginado / Por Lotes de Órdenes de la App con Ítems, Wompi, Cliente y Domiciliario
CREATE OR REPLACE FUNCTION public.get_app_orders_detail(
  p_start TIMESTAMPTZ,
  p_end TIMESTAMPTZ,
  p_store_id UUID DEFAULT NULL,
  p_company_id UUID DEFAULT NULL,
  p_customer_id UUID DEFAULT NULL,
  p_driver_id UUID DEFAULT NULL,
  p_channel TEXT DEFAULT 'all',
  p_payment_filter TEXT DEFAULT 'all',
  p_status TEXT DEFAULT 'all',
  p_search TEXT DEFAULT NULL,
  p_include_abandoned BOOLEAN DEFAULT FALSE,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_role TEXT;
  v_allowed_stores UUID[];
  v_safe_limit INTEGER := GREATEST(1, LEAST(1000, COALESCE(p_limit, 50)));
  v_safe_offset INTEGER := GREATEST(0, COALESCE(p_offset, 0));
  v_clean_search TEXT := NULLIF(lower(trim(COALESCE(p_search, ''))), '');
  v_total_count INTEGER := 0;
  v_orders JSONB := '[]'::JSONB;
BEGIN
  SELECT role::TEXT INTO v_user_role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = TRUE;

  IF COALESCE(v_user_role, '') NOT IN ('admin', 'caja') THEN
    RAISE EXCEPTION 'Sin permisos para consultar detalle de pedidos de la app';
  END IF;

  IF p_store_id IS NOT NULL THEN
    IF NOT public.user_has_store_access(p_store_id) THEN
      RAISE EXCEPTION 'Sin acceso autorizado a esta sede';
    END IF;
    v_allowed_stores := ARRAY[p_store_id];
  ELSIF p_company_id IS NOT NULL THEN
    SELECT COALESCE(array_agg(s.id), ARRAY[]::UUID[])
    INTO v_allowed_stores
    FROM public.stores s
    WHERE s.company_id = p_company_id
      AND public.user_has_store_access(s.id);
  ELSE
    SELECT COALESCE(array_agg(s.id), ARRAY[]::UUID[])
    INTO v_allowed_stores
    FROM public.stores s
    WHERE public.user_has_store_access(s.id);
  END IF;

  WITH target_orders AS (
    SELECT
      o.id,
      o.ticket_number,
      o.locator,
      o.status::TEXT AS status,
      COALESCE(o.total, 0)::NUMERIC AS total,
      COALESCE(o.delivery_fee, 0)::NUMERIC AS delivery_fee,
      o.coupon_code,
      COALESCE(o.coupon_discount, 0)::NUMERIC AS coupon_discount,
      COALESCE(o.is_delivery, false) AS is_delivery,
      COALESCE(o.is_dispatched, false) AS is_dispatched,
      COALESCE(o.is_prepaid, false) AS is_prepaid,
      o.app_payment_method,
      o.delivery_name,
      o.delivery_phone,
      o.delivery_address,
      o.delivery_zone_name,
      o.delivery_distance_km,
      o.notes,
      o.created_at,
      o.store_id,
      o.app_customer_id,
      o.driver_id
    FROM public.orders o
    WHERE COALESCE(lower(trim(o.order_source)), '') IN ('app', 'app_movil', 'mobile')
      AND o.store_id = ANY(v_allowed_stores)
      AND o.created_at >= p_start
      AND o.created_at <= p_end
  ),
  app_pay_agg AS (
    SELECT
      ap.order_id,
      BOOL_OR(ap.status = 'approved') AS has_approved,
      (
        SELECT ap2.wompi_transaction_id
        FROM public.app_payments ap2
        WHERE ap2.order_id = ap.order_id
        ORDER BY (ap2.status = 'approved') DESC, ap2.updated_at DESC, ap2.created_at DESC
        LIMIT 1
      ) AS wompi_transaction_id,
      (
        SELECT ap2.wompi_reference
        FROM public.app_payments ap2
        WHERE ap2.order_id = ap.order_id
        ORDER BY (ap2.status = 'approved') DESC, ap2.updated_at DESC, ap2.created_at DESC
        LIMIT 1
      ) AS wompi_reference,
      (
        SELECT ap2.status
        FROM public.app_payments ap2
        WHERE ap2.order_id = ap.order_id
        ORDER BY (ap2.status = 'approved') DESC, ap2.updated_at DESC, ap2.created_at DESC
        LIMIT 1
      ) AS wompi_status,
      COALESCE((
        SELECT UPPER(TRIM(COALESCE(ap2.webhook_payload->>'payment_method_type', ap2.method, 'WOMPI')))
        FROM public.app_payments ap2
        WHERE ap2.order_id = ap.order_id
        ORDER BY (ap2.status = 'approved') DESC, ap2.updated_at DESC, ap2.created_at DESC
        LIMIT 1
      ), 'WOMPI') AS wompi_method,
      COALESCE(SUM(ap.amount) FILTER (WHERE ap.status = 'approved'), 0)::NUMERIC AS approved_amount,
      COALESCE((
        SELECT SUM(
          CASE
            WHEN jsonb_typeof(ap_fee.webhook_payload->'entries') = 'array' THEN
              COALESCE((
                SELECT SUM(ABS(COALESCE((entry->>'amount_in_cents')::NUMERIC, 0)) / 100.0)
                FROM jsonb_array_elements(ap_fee.webhook_payload->'entries') AS entry
                WHERE entry->>'concept' = 'TRANSACTION_FEE'
              ), 0)
            ELSE 0
          END
        )
        FROM public.app_payments ap_fee
        WHERE ap_fee.order_id = ap.order_id AND ap_fee.status = 'approved'
      ), 0)::NUMERIC AS wompi_fee,
      COALESCE((
        SELECT SUM(
          CASE
            WHEN jsonb_typeof(ap_vat.webhook_payload->'entries') = 'array' THEN
              COALESCE((
                SELECT SUM(ABS(COALESCE((entry->>'amount_in_cents')::NUMERIC, 0)) / 100.0)
                FROM jsonb_array_elements(ap_vat.webhook_payload->'entries') AS entry
                WHERE entry->>'concept' = 'TRANSACTION_FEE_VAT'
              ), 0)
            ELSE 0
          END
        )
        FROM public.app_payments ap_vat
        WHERE ap_vat.order_id = ap.order_id AND ap_vat.status = 'approved'
      ), 0)::NUMERIC AS wompi_vat
    FROM public.app_payments ap
    WHERE ap.order_id IN (SELECT id FROM target_orders)
    GROUP BY ap.order_id
  ),
  pos_pay_agg AS (
    SELECT
      p.order_id,
      COALESCE(SUM(
        COALESCE(
          NULLIF(p.amount_total, 0),
          COALESCE(p.amount_efectivo, 0) + COALESCE(p.amount_tarjeta, 0) + COALESCE(p.amount_nequi, 0)
        )
      ), 0)::INT AS pos_paid_total,
      COALESCE(SUM(
        CASE
          WHEN p.method::TEXT = 'efectivo' THEN COALESCE(NULLIF(p.amount_total, 0), COALESCE(p.amount_efectivo, 0))
          WHEN p.method::TEXT = 'mixto' THEN COALESCE(p.amount_efectivo, 0)
          ELSE 0
        END
      ), 0)::INT AS pos_cash_total,
      COALESCE(SUM(
        CASE
          WHEN p.method::TEXT IN ('tarjeta', 'tarjeta_debito', 'tarjeta_credito') THEN COALESCE(NULLIF(p.amount_total, 0), COALESCE(p.amount_tarjeta, 0))
          WHEN p.method::TEXT = 'mixto' THEN COALESCE(p.amount_tarjeta, 0)
          ELSE 0
        END
      ), 0)::INT AS pos_card_total,
      COALESCE(SUM(
        CASE
          WHEN p.method::TEXT IN ('nequi', 'daviplata', 'transferencia') THEN COALESCE(NULLIF(p.amount_total, 0), COALESCE(p.amount_nequi, 0))
          WHEN p.method::TEXT = 'mixto' THEN COALESCE(p.amount_nequi, 0)
          ELSE 0
        END
      ), 0)::INT AS pos_transfer_total
    FROM public.payments p
    WHERE p.order_id IN (SELECT id FROM target_orders)
    GROUP BY p.order_id
  ),
  base_orders AS (
    SELECT
      o.id,
      o.ticket_number,
      o.locator,
      o.status,
      o.total,
      o.delivery_fee,
      o.coupon_code,
      o.coupon_discount,
      o.is_delivery,
      o.is_dispatched,
      o.is_prepaid,
      o.app_payment_method,
      o.delivery_name,
      o.delivery_phone,
      o.delivery_address,
      o.delivery_zone_name,
      o.delivery_distance_km,
      o.notes,
      o.created_at,
      o.store_id,
      s.name AS store_name,
      s.slug AS store_slug,
      o.app_customer_id,
      NULLIF(TRIM(CONCAT(COALESCE(ac.first_name, ''), ' ', COALESCE(ac.last_name, ''))), '') AS customer_full_name,
      ac.phone AS customer_phone,
      ac.email AS customer_email,
      COALESCE(ac.is_verified, false) AS customer_verified,
      o.driver_id,
      NULLIF(TRIM(CONCAT(COALESCE(dd.first_name, ''), ' ', COALESCE(dd.last_name, ''))), '') AS driver_name,
      dd.motorcycle_plate AS driver_plate,
      dd.phone AS driver_phone,
      apa.wompi_transaction_id,
      apa.wompi_reference,
      apa.wompi_status,
      COALESCE(apa.wompi_method, 'WOMPI') AS wompi_method,
      CASE
        WHEN public._resolve_app_payment_channel(o.status, o.is_prepaid, o.app_payment_method, apa.has_approved, ppa.pos_paid_total) = 'wompi'
        THEN COALESCE(NULLIF(apa.approved_amount, 0), o.total, 0)::NUMERIC
        ELSE 0::NUMERIC
      END AS wompi_gross,
      COALESCE(apa.wompi_fee, 0)::NUMERIC AS wompi_fee,
      COALESCE(apa.wompi_vat, 0)::NUMERIC AS wompi_vat,
      (COALESCE(apa.wompi_fee, 0) + COALESCE(apa.wompi_vat, 0))::NUMERIC AS wompi_deducted,
      COALESCE(ppa.pos_paid_total, 0) AS pos_paid_total,
      COALESCE(ppa.pos_cash_total, 0) AS pos_cash_total,
      COALESCE(ppa.pos_card_total, 0) AS pos_card_total,
      COALESCE(ppa.pos_transfer_total, 0) AS pos_transfer_total,
      public._resolve_app_payment_channel(
        o.status,
        o.is_prepaid,
        o.app_payment_method,
        apa.has_approved,
        ppa.pos_paid_total
      ) AS effective_payment_channel
    FROM target_orders o
    LEFT JOIN public.stores s ON s.id = o.store_id
    LEFT JOIN public.app_customers ac ON ac.id = o.app_customer_id
    LEFT JOIN public.delivery_drivers dd ON dd.id = o.driver_id
    LEFT JOIN app_pay_agg apa ON apa.order_id = o.id
    LEFT JOIN pos_pay_agg ppa ON ppa.order_id = o.id
  ),
  filtered_orders AS (
    SELECT *
    FROM base_orders bo
    WHERE (p_include_abandoned = TRUE OR bo.effective_payment_channel <> 'borrador_abandonado')
      AND (p_customer_id IS NULL OR bo.app_customer_id = p_customer_id)
      AND (p_driver_id IS NULL OR bo.driver_id = p_driver_id)
      AND (
        p_channel = 'all'
        OR (p_channel = 'delivery' AND bo.is_delivery = true)
        OR (p_channel = 'pickup' AND bo.is_delivery = false)
      )
      AND (
        p_payment_filter = 'all'
        OR bo.effective_payment_channel = p_payment_filter
      )
      AND (
        p_status = 'all'
        OR bo.status = p_status
      )
      AND (
        v_clean_search IS NULL
        OR lower(COALESCE(bo.locator, '')) LIKE '%' || v_clean_search || '%'
        OR bo.ticket_number::TEXT LIKE '%' || v_clean_search || '%'
        OR lower(COALESCE(bo.customer_full_name, bo.delivery_name, '')) LIKE '%' || v_clean_search || '%'
        OR lower(COALESCE(bo.customer_phone, bo.delivery_phone, '')) LIKE '%' || v_clean_search || '%'
        OR lower(COALESCE(bo.driver_name, '')) LIKE '%' || v_clean_search || '%'
        OR lower(COALESCE(bo.delivery_address, '')) LIKE '%' || v_clean_search || '%'
        OR lower(COALESCE(bo.coupon_code, '')) LIKE '%' || v_clean_search || '%'
      )
  ),
  paged_orders AS (
    SELECT *
    FROM filtered_orders
    ORDER BY created_at DESC
    LIMIT v_safe_limit OFFSET v_safe_offset
  )
  SELECT
    (SELECT COUNT(*)::INT FROM filtered_orders),
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', po.id,
          'ticket_number', po.ticket_number,
          'locator', po.locator,
          'status', po.status,
          'total', po.total,
          'delivery_fee', po.delivery_fee,
          'coupon_code', po.coupon_code,
          'coupon_discount', po.coupon_discount,
          'is_delivery', po.is_delivery,
          'is_dispatched', po.is_dispatched,
          'is_prepaid', po.is_prepaid,
          'app_payment_method', po.app_payment_method,
          'effective_payment_channel', po.effective_payment_channel,
          'delivery_name', po.delivery_name,
          'delivery_phone', po.delivery_phone,
          'delivery_address', po.delivery_address,
          'delivery_zone_name', po.delivery_zone_name,
          'delivery_distance_km', po.delivery_distance_km,
          'notes', po.notes,
          'created_at', po.created_at,
          'store_id', po.store_id,
          'store_name', po.store_name,
          'store_slug', po.store_slug,
          'app_customer_id', po.app_customer_id,
          'customer_name', COALESCE(po.customer_full_name, po.delivery_name, 'Cliente App'),
          'customer_phone', COALESCE(po.customer_phone, po.delivery_phone),
          'customer_email', po.customer_email,
          'customer_verified', po.customer_verified,
          'driver_id', po.driver_id,
          'driver_name', po.driver_name,
          'driver_plate', po.driver_plate,
          'driver_phone', po.driver_phone,
          'wompi_transaction_id', po.wompi_transaction_id,
          'wompi_reference', po.wompi_reference,
          'wompi_status', po.wompi_status,
          'wompi_method', po.wompi_method,
          'wompi_gross', po.wompi_gross,
          'wompi_fee', po.wompi_fee,
          'wompi_vat', po.wompi_vat,
          'wompi_deducted', po.wompi_deducted,
          'wompi_net', GREATEST(0, po.wompi_gross - po.wompi_deducted),
          'pos_paid_total', po.pos_paid_total,
          'pos_cash_total', po.pos_cash_total,
          'pos_card_total', po.pos_card_total,
          'pos_transfer_total', po.pos_transfer_total,
          'items', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', oi.id,
                'product_id', oi.product_id,
                'product_name', COALESCE(p.name, 'Producto'),
                'category_name', COALESCE(c.label, c.name, 'General'),
                'quantity', oi.quantity,
                'unit_price', oi.unit_price,
                'subtotal', (oi.unit_price * oi.quantity),
                'notes', oi.notes
              )
              ORDER BY oi.created_at ASC
            )
            FROM public.order_items oi
            LEFT JOIN public.products p ON p.id = oi.product_id
            LEFT JOIN public.categories c ON c.id = p.category_id
            WHERE oi.order_id = po.id
          ), '[]'::JSONB)
        )
        ORDER BY po.created_at DESC
      )
      FROM paged_orders po
    ), '[]'::JSONB)
  INTO v_total_count, v_orders;

  RETURN jsonb_build_object(
    'total_count', v_total_count,
    'orders', v_orders
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_app_orders_detail(TIMESTAMPTZ, TIMESTAMPTZ, UUID, UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_app_orders_detail(TIMESTAMPTZ, TIMESTAMPTZ, UUID, UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, INTEGER, INTEGER) TO authenticated, service_role;
