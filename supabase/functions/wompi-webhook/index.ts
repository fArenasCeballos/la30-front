// @ts-nocheck — Runs in Deno (Supabase Edge Functions)
// supabase/functions/wompi-webhook/index.ts
// Webhook autoritativo de Wompi con verificación criptográfica de firma, validación contra API y confirmación idempotente.
// IMPORTANTE: Desactivar verificación JWT en Supabase para esta función (verify_jwt = false), ya que Wompi no envía JWT de Supabase.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-event-checksum",
  "Content-Type": "application/json",
};

interface WompiTransactionPayload {
  id: string;
  reference: string;
  amount_in_cents: number;
  currency: string;
  status: string;
  status_message?: string | null;
  payment_method_type?: string | null;
}

interface WompiWebhookEvent {
  event?: string;
  data?: {
    transaction?: WompiTransactionPayload;
  };
  timestamp?: number | string;
  sent_at?: string;
  environment?: "prod" | "test" | string;
  signature?: {
    properties?: string[];
    checksum?: string;
  };
}

function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object" && key in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toLowerCase();
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

async function verifyWompiChecksum(
  eventData: WompiWebhookEvent,
  headerChecksum: string | null,
  eventsSecret: string,
): Promise<boolean> {
  const properties = eventData.signature?.properties;
  const providedChecksum = (
    eventData.signature?.checksum ||
    headerChecksum ||
    ""
  )
    .trim()
    .toLowerCase();

  if (!Array.isArray(properties) || properties.length === 0 || !providedChecksum) {
    return false;
  }
  if (eventData.timestamp === undefined || eventData.timestamp === null) {
    return false;
  }

  let concatenated = "";
  const dataObj = (eventData.data || {}) as Record<string, unknown>;
  for (const prop of properties) {
    const val = getNestedValue(dataObj, prop);
    if (val === undefined || val === null) {
      return false;
    }
    concatenated += String(val);
  }
  concatenated += String(eventData.timestamp);
  concatenated += eventsSecret;

  const expectedChecksum = await sha256Hex(concatenated);
  return timingSafeEqualHex(expectedChecksum, providedChecksum);
}

async function fetchAuthoritativeTransaction(
  transactionId: string,
  environment: string,
  bearerKey: string,
): Promise<WompiTransactionPayload | null> {
  const baseUrl =
    environment === "test" || environment === "sandbox"
      ? "https://sandbox.wompi.co/v1"
      : "https://production.wompi.co/v1";

  try {
    const res = await fetch(`${baseUrl}/transactions/${encodeURIComponent(transactionId)}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${bearerKey}`,
      },
    });
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as WompiTransactionPayload) || null;
  } catch (err) {
    console.warn("[Wompi Webhook] Error consulting Wompi API:", err);
    return null;
  }
}

Deno.serve(async (rawReq: Request) => {
  if (rawReq.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (rawReq.method !== "POST") {
    return new Response(
      JSON.stringify({ success: false, error: "Method not allowed" }),
      { status: 405, headers: corsHeaders },
    );
  }

  try {
    const eventData = (await rawReq.json()) as WompiWebhookEvent;
    const headerChecksum = rawReq.headers.get("x-event-checksum");

    if (eventData.event && eventData.event !== "transaction.updated") {
      return new Response(
        JSON.stringify({ success: true, ignored: true, event: eventData.event }),
        { status: 200, headers: corsHeaders },
      );
    }

    const rawTx = eventData?.data?.transaction;
    if (!rawTx?.id || !rawTx?.reference) {
      return new Response(
        JSON.stringify({ success: true, ignored: true, message: "No transaction data" }),
        { status: 200, headers: corsHeaders },
      );
    }

    const eventsSecret = (Deno.env.get("WOMPI_EVENTS_SECRET") || "").trim();
    const wompiPrivateKey = (Deno.env.get("WOMPI_PRIVATE_KEY") || "").trim();
    const envSetting = (Deno.env.get("WOMPI_ENV") || eventData.environment || "prod").toLowerCase();
    const isSandbox = envSetting.includes("test") || envSetting.includes("sandbox");
    const wompiPublicKey =
      (Deno.env.get("WOMPI_PUBLIC_KEY") || "").trim() ||
      (!isSandbox ? "pub_prod_gXYTxsk9U0KpKMmBzl0mOtgVSXR8gNx4" : "");

    let authoritativeTx: WompiTransactionPayload = rawTx;

    // 1. Verificación obligatoria de autenticidad del evento:
    //    - Si WOMPI_EVENTS_SECRET está configurado, exige firma SHA-256 válida.
    //    - Como defensa adicional (o si faltó el secreto de eventos), contrasta directamente contra la API de Wompi.
    if (eventsSecret) {
      const validSig = await verifyWompiChecksum(eventData, headerChecksum, eventsSecret);
      if (!validSig) {
        console.error("[Wompi Webhook] Invalid event checksum for reference:", rawTx.reference);
        return new Response(
          JSON.stringify({ success: false, error: "Invalid webhook signature" }),
          { status: 401, headers: corsHeaders },
        );
      }
    } else {
      const authKey = wompiPrivateKey || wompiPublicKey;
      if (!authKey) {
        console.error("[Wompi Webhook] Missing WOMPI_EVENTS_SECRET and Wompi API keys");
        return new Response(
          JSON.stringify({ success: false, error: "Webhook verification secrets not configured" }),
          { status: 500, headers: corsHeaders },
        );
      }
      const apiTx = await fetchAuthoritativeTransaction(rawTx.id, envSetting, authKey);
      if (!apiTx || apiTx.reference !== rawTx.reference) {
        console.error("[Wompi Webhook] Wompi API verification failed for tx:", rawTx.id);
        return new Response(
          JSON.stringify({ success: false, error: "Unable to verify transaction with Wompi API" }),
          { status: 401, headers: corsHeaders },
        );
      }
      authoritativeTx = apiTx;
    }

    // Doble verificación opcional contra API si se dispone de llave privada en eventos aprobados
    if (eventsSecret && wompiPrivateKey && authoritativeTx.status?.toUpperCase() === "APPROVED") {
      const apiTx = await fetchAuthoritativeTransaction(rawTx.id, envSetting, wompiPrivateKey);
      if (apiTx && apiTx.reference === rawTx.reference) {
        authoritativeTx = apiTx;
      }
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const reference = String(authoritativeTx.reference).trim();
    const txId = String(authoritativeTx.id).trim();
    const rawStatus = String(authoritativeTx.status || "PENDING").toUpperCase();
    const cleanStatus = ["APPROVED", "DECLINED", "VOIDED", "ERROR", "PENDING"].includes(rawStatus)
      ? rawStatus.toLowerCase()
      : "error";

    const currency = String(authoritativeTx.currency || "COP").toUpperCase();
    const amountCop = Math.round(Number(authoritativeTx.amount_in_cents || 0) / 100);

    // 2. Resolver orden asociada desde app_payments o fallback por locator en la referencia LA30-XXXX-TS
    let orderId: string | null = null;
    let customerId: string | null = null;

    const { data: paymentByRef } = await supabase
      .from("app_payments")
      .select("order_id, customer_id")
      .eq("wompi_reference", reference)
      .maybeSingle();

    if (paymentByRef?.order_id) {
      orderId = paymentByRef.order_id;
      customerId = paymentByRef.customer_id;
    } else {
      const { data: paymentByTx } = await supabase
        .from("app_payments")
        .select("order_id, customer_id")
        .eq("wompi_transaction_id", txId)
        .maybeSingle();

      if (paymentByTx?.order_id) {
        orderId = paymentByTx.order_id;
        customerId = paymentByTx.customer_id;
      }
    }

    if (!orderId) {
      const refMatch = reference.match(/^LA30-([A-Z0-9]+)-(\d+)$/i);
      if (refMatch) {
        const locator = refMatch[1];
        const cutoffIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
        const { data: fallbackOrder } = await supabase
          .from("orders")
          .select("id, app_customer_id")
          .eq("order_source", "app")
          .eq("locator", locator)
          .gte("created_at", cutoffIso)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (fallbackOrder?.id) {
          orderId = fallbackOrder.id;
          customerId = fallbackOrder.app_customer_id;
        }
      }
    }

    if (!orderId) {
      console.warn("[Wompi Webhook] No matching order found for reference:", reference);
      return new Response(
        JSON.stringify({ success: true, ignored: true, message: "Order not found for reference" }),
        { status: 200, headers: corsHeaders },
      );
    }

    const effectiveStatus = currency !== "COP" && cleanStatus === "approved" ? "declined" : cleanStatus;

    // 3. Ejecutar confirmación atómica e idempotente en PostgreSQL
    const { data: rpcResult, error: rpcError } = await supabase.rpc("confirm_wompi_order_payment", {
      p_order_id: orderId,
      p_customer_id: customerId,
      p_wompi_transaction_id: txId,
      p_wompi_reference: reference,
      p_method: authoritativeTx.payment_method_type || "WOMPI",
      p_amount: amountCop,
      p_currency: currency,
      p_status: effectiveStatus,
      p_webhook_payload: eventData as unknown as Record<string, unknown>,
    });

    if (rpcError) {
      console.error("[Wompi Webhook] RPC confirm_wompi_order_payment error:", rpcError);
      return new Response(
        JSON.stringify({ success: false, error: rpcError.message }),
        { status: 500, headers: corsHeaders },
      );
    }

    console.log(
      `[Wompi Webhook] Processed tx=${txId} ref=${reference} order=${orderId} status=${effectiveStatus}`,
    );

    return new Response(
      JSON.stringify({ success: true, orderId, status: effectiveStatus, result: rpcResult }),
      { status: 200, headers: corsHeaders },
    );
  } catch (err) {
    console.error("[Wompi Webhook] Unexpected error:", err);
    return new Response(
      JSON.stringify({
        success: false,
        error: err instanceof Error ? err.message : "Unknown error",
      }),
      { status: 500, headers: corsHeaders },
    );
  }
});
