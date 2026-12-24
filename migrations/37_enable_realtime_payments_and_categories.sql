-- ============================================================
-- SCRIPT 37: Habilitar Realtime para public.payments y public.categories
-- Fecha: 2026-12-23
-- Motivo:
--   OrderContext suscribe `payments` junto con `orders` y `order_items`
--   en el canal Realtime del POS (`orders-realtime-speed`). Al no estar
--   `payments` en la publicación `supabase_realtime`, Supabase Realtime
--   rechaza/cierra el canal completo con mismatch de bindings, impidiendo
--   recibir pedidos e ítems en vivo sin recargar la página.
--   De igual forma, `la30-app` suscribe `categories` junto con `products`
--   en `useMenu.ts`.
-- ============================================================

DO $$
BEGIN
  IF to_regclass('public.payments') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'payments'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payments;
  END IF;

  IF to_regclass('public.categories') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'categories'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.categories;
  END IF;
END $$;
