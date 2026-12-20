// @ts-nocheck — Runs in Deno (Supabase Edge Functions)
// supabase/functions/verify-wompi-payment/index.ts
// Verificación autoritativa server-side contra Wompi API por transactionId y/o wompi_reference.
// Garantiza que ningún pago aprobado quede atrapado validando aunque falle el redirect o el webhook.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

interface VerifyRequestBody {
  orderId?: string;
  wompiReference?: string | null;
  transactionId?: string | null;
}

interface WompiTransaction {
  id: string;
  reference: string;
  amount_in_cents: number;
  currency: string;
  status: string;
  status_message?: string | null;
  payment_method_type?: string | null;
  created_at?: string;
  finalized_at?: string;
}

function getWompiApiBase(): string {
  const env = (Deno.env.get("WOMPI_ENV") || "production").trim().toLowerCase();
  const pubKey = (Deno.env.get("WOMPI_PUBLIC_KEY") || "").trim();
  if (env === "sandbox" || pubKey.startsWith("pub_test_")) {
    return "https://sandbox.wompi.co/v1";
  }
  return "https://production.wompi.co/v1";
}

async function fetchWompiById(
  apiBase: string,
  txId: string,
  bearerKey: string,
): Promise<WompiTransaction | null> {
  try {
    const res = await fetch(`${apiBase}/transactions/${encodeURIComponent(txId)}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${bearerKey}`,
      },
    });
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as WompiTransaction) || null;
  } catch (err) {
    console.warn("[verify-wompi-payment] fetchWompiById error:", err);
    return null;
  }
}

async function fetchWompiByReference(
  apiBase: string,
  reference: string,
  privateKey: string,
): Promise<WompiTransaction[]> {
  if (!privateKey) return [];
  try {
    const res = await fetch(
      `${apiBase}/transactions?reference=${encodeURIComponent(reference)}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${privateKey}`,
        },
      },
    );
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.data) ? (json.data as WompiTransaction[]) : [];
  } catch (err) {
    console.warn("[verify-wompi-payment] fetchWompiByReference error:", err);
    return [];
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
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    // 1. Verificar JWT del usuario autenticado
    const authHeader = rawReq.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return new Response(
        JSON.stringify({ success: false, error: "Sesión no autenticada" }),
        { status: 401, headers: corsHeaders },
      );
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser(jwt);
    if (authErr || !authData?.user) {
      return new Response(
        JSON.stringify({ success: false, error: "Token de sesión inválido" }),
        { status: 401, headers: corsHeaders },
      );
    }

    const body = (await rawReq.json()) as VerifyRequestBody;
    const orderId = (body.orderId || "").trim();
    if (!orderId) {
      return new Response(
        JSON.stringify({ success: false, error: "orderId requerido" }),
        { status: 400, headers: corsHeaders },
      );
    }

    // 2. Verificar que el pedido pertenece al cliente autenticado
    const { data: customer } = await supabase
      .from("app_customers")
      .select("id")
      .eq("auth_user_id", authData.user.id)
      .maybeSingle();

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .select("id, locator, total, status, is_prepaid, app_customer_id")
      .eq("id", orderId)
      .maybeSingle();

    if (orderErr || !order) {
      return new Response(
        JSON.stringify({ success: false, error: "Pedido no encontrado" }),
        { status: 404, headers: corsHeaders },
      );
    }

    if (
      order.app_customer_id &&
      (!customer?.id || order.app_customer_id !== customer.id)
    ) {
      return new Response(
        JSON.stringify({ success: false, error: "No autorizado para verificar este pedido" }),
        { status: 403, headers: corsHeaders },
      );
    }

    // 3. Si el pedido ya figura aprobado en la BD (ej. webhook llegó antes), retornar de inmediato
    if (order.is_prepaid === true && order.status !== "cancelado") {
      return new Response(
        JSON.stringify({
          success: true,
          status: "approved",
          orderStatus: order.status,
          isPrepaid: true,
          total: Number(order.total || 0),
          source: "database_order",
        }),
        { status: 200, headers: corsHeaders },
      );
    }

    // 4. Recopilar referencias asociadas al pedido
    const { data: paymentRows } = await supabase
      .from("app_payments")
      .select("id, wompi_transaction_id, wompi_reference, status, amount, webhook_payload, created_at")
      .eq("order_id", orderId)
      .order("created_at", { ascending: false })
      .limit(10);

    const existingPayments = paymentRows || [];

    // Si alguna fila de app_payments ya quedó en approved, sincronizar orden por seguridad
    const approvedRow = existingPayments.find((p) => p.status === "approved");
    if (approvedRow) {
      await supabase.rpc("confirm_wompi_order_payment", {
        p_order_id: orderId,
        p_customer_id: customer?.id || order.app_customer_id || null,
        p_wompi_transaction_id: approvedRow.wompi_transaction_id || `SYNC-${orderId}`,
        p_wompi_reference: approvedRow.wompi_reference || body.wompiReference || null,
        p_method: "WOMPI",
        p_amount: Number(approvedRow.amount || order.total || 0),
        p_currency: "COP",
        p_status: "approved",
        p_webhook_payload: (approvedRow.webhook_payload as Record<string, unknown>) || {
          synced_from: "app_payments",
        },
      });

      return new Response(
        JSON.stringify({
          success: true,
          status: "approved",
          orderStatus: "pendiente",
          isPrepaid: true,
          total: Number(approvedRow.amount || order.total || 0),
          wompiReference: approvedRow.wompi_reference,
          transactionId: approvedRow.wompi_transaction_id,
          source: "database_payment",
        }),
        { status: 200, headers: corsHeaders },
      );
    }

    // 5. Consultar directamente a la API de Wompi (por ID y/o por referencia)
    const apiBase = getWompiApiBase();
    const privateKey = (Deno.env.get("WOMPI_PRIVATE_KEY") || "").trim();
    const envPublicKey = (Deno.env.get("WOMPI_PUBLIC_KEY") || "").trim();
    const publicKey =
      envPublicKey ||
      (apiBase.includes("production")
        ? "pub_prod_gXYTxsk9U0KpKMmBzl0mOtgVSXR8gNx4"
        : "");
    const lookupKey = privateKey || publicKey;

    const candidateRefs = new Set<string>();
    const expectedPrefix = `LA30-${String(order.locator || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase()}-`;
    if (body.wompiReference && body.wompiReference.startsWith(expectedPrefix)) {
      candidateRefs.add(body.wompiReference.trim());
    }
    for (const row of existingPayments) {
      if (row.wompi_reference) candidateRefs.add(String(row.wompi_reference).trim());
    }

    const foundTransactions: WompiTransaction[] = [];

    if (body.transactionId && lookupKey) {
      const txById = await fetchWompiById(apiBase, body.transactionId.trim(), lookupKey);
      if (txById) {
        const belongsToOrder =
          candidateRefs.has(txById.reference) ||
          (order.locator && String(txById.reference || "").startsWith(expectedPrefix));
        if (belongsToOrder) {
          foundTransactions.push(txById);
        }
      }
    }

    if (privateKey && candidateRefs.size > 0) {
      const refsToQuery = Array.from(candidateRefs).slice(0, 5);
      const refResults = await Promise.all(
        refsToQuery.map((ref) => fetchWompiByReference(apiBase, ref, privateKey)),
      );
      for (const list of refResults) {
        for (const tx of list) {
          if (!foundTransactions.some((t) => t.id === tx.id)) {
            foundTransactions.push(tx);
          }
        }
      }
    }

    // 6. Priorizar resolución entre transacciones encontradas en Wompi
    const orderTotalCop = Number(order.total || 0);

    const approvedTx = foundTransactions.find((tx) => {
      const txStatus = String(tx.status || "").toUpperCase();
      const currency = String(tx.currency || "COP").toUpperCase();
      const amountCop = Math.round(Number(tx.amount_in_cents || 0) / 100);
      return txStatus === "APPROVED" && currency === "COP" && amountCop >= orderTotalCop;
    });

    if (approvedTx) {
      const amountCop = Math.round(Number(approvedTx.amount_in_cents || 0) / 100);
      const { error: confirmErr } = await supabase.rpc("confirm_wompi_order_payment", {
        p_order_id: orderId,
        p_customer_id: customer?.id || order.app_customer_id || null,
        p_wompi_transaction_id: approvedTx.id,
        p_wompi_reference: approvedTx.reference,
        p_method: approvedTx.payment_method_type || "WOMPI",
        p_amount: amountCop,
        p_currency: approvedTx.currency || "COP",
        p_status: "approved",
        p_webhook_payload: approvedTx as unknown as Record<string, unknown>,
      });

      if (confirmErr) {
        throw new Error(confirmErr.message);
      }

      return new Response(
        JSON.stringify({
          success: true,
          status: "approved",
          orderStatus: "pendiente",
          isPrepaid: true,
          total: amountCop,
          transactionId: approvedTx.id,
          wompiReference: approvedTx.reference,
          source: "wompi_api",
        }),
        { status: 200, headers: corsHeaders },
      );
    }

    const pendingTx = foundTransactions.find(
      (tx) => String(tx.status || "").toUpperCase() === "PENDING",
    );

    if (pendingTx) {
      await supabase.rpc("confirm_wompi_order_payment", {
        p_order_id: orderId,
        p_customer_id: customer?.id || order.app_customer_id || null,
        p_wompi_transaction_id: pendingTx.id,
        p_wompi_reference: pendingTx.reference,
        p_method: pendingTx.payment_method_type || "WOMPI",
        p_amount: Math.round(Number(pendingTx.amount_in_cents || 0) / 100) || orderTotalCop,
        p_currency: pendingTx.currency || "COP",
        p_status: "pending",
        p_webhook_payload: pendingTx as unknown as Record<string, unknown>,
      });

      return new Response(
        JSON.stringify({
          success: true,
          status: "pending",
          transactionId: pendingTx.id,
          wompiReference: pendingTx.reference,
          statusMessage: pendingTx.status_message || null,
          source: "wompi_api",
        }),
        { status: 200, headers: corsHeaders },
      );
    }

    // Evaluar si el intento actual tiene un rechazo/anulación/error definitivo
    const sortedFailures = [...foundTransactions].sort((a, b) =>
      String(b.created_at || "").localeCompare(String(a.created_at || "")),
    );
    const activeFailure =
      (body.wompiReference
        ? sortedFailures.find((t) => t.reference === body.wompiReference)
        : undefined) || sortedFailures[0];

    if (activeFailure) {
      const rawStatus = String(activeFailure.status || "DECLINED").toUpperCase();
      const mappedStatus = ["DECLINED", "VOIDED", "ERROR"].includes(rawStatus)
        ? rawStatus.toLowerCase()
        : "declined";
      const amountCop = Math.round(Number(activeFailure.amount_in_cents || 0) / 100);
      const isAmountMismatch = rawStatus === "APPROVED" && amountCop < orderTotalCop;
      const finalStatus = isAmountMismatch ? "declined" : mappedStatus;

      await supabase.rpc("confirm_wompi_order_payment", {
        p_order_id: orderId,
        p_customer_id: customer?.id || order.app_customer_id || null,
        p_wompi_transaction_id: activeFailure.id,
        p_wompi_reference: activeFailure.reference,
        p_method: activeFailure.payment_method_type || "WOMPI",
        p_amount: amountCop || orderTotalCop,
        p_currency: activeFailure.currency || "COP",
        p_status: finalStatus,
        p_webhook_payload: activeFailure as unknown as Record<string, unknown>,
      });

      return new Response(
        JSON.stringify({
          success: true,
          status: finalStatus,
          transactionId: activeFailure.id,
          wompiReference: activeFailure.reference,
          statusMessage: isAmountMismatch
            ? "El monto pagado es inferior al total del pedido."
            : activeFailure.status_message || null,
          source: "wompi_api",
        }),
        { status: 200, headers: corsHeaders },
      );
    }

    // Respaldo: si hay un registro rechazado en app_payments para la referencia actual
    const targetRef = body.wompiReference?.trim();
    const matchedDbPayment = targetRef
      ? existingPayments.find((p) => p.wompi_reference === targetRef)
      : existingPayments[0];

    if (
      matchedDbPayment &&
      ["declined", "voided", "error"].includes(String(matchedDbPayment.status || ""))
    ) {
      const payload = (matchedDbPayment.webhook_payload || {}) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          success: true,
          status: matchedDbPayment.status,
          statusMessage:
            typeof payload.status_message === "string" ? payload.status_message : null,
          wompiReference: matchedDbPayment.wompi_reference,
          transactionId: matchedDbPayment.wompi_transaction_id,
          source: "database_payment",
        }),
        { status: 200, headers: corsHeaders },
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        status: "not_found",
        privateKeyConfigured: Boolean(privateKey),
        errorCode:
          !privateKey && !body.transactionId ? "MISSING_PRIVATE_KEY" : undefined,
        source: "none",
      }),
      { status: 200, headers: corsHeaders },
    );
  } catch (err) {
    console.error("[verify-wompi-payment] Unexpected error:", err);
    return new Response(
      JSON.stringify({
        success: false,
        error: err instanceof Error ? err.message : "Error interno al verificar pago",
      }),
      { status: 500, headers: corsHeaders },
    );
  }
});
