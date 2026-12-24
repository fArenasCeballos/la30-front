import { useRef } from "react";
import type { Order, OrderItem } from "@/types";
import {
  formatPrice,
  formatTaxNumber,
  formatTaxPrice,
} from "@/lib/formatPrice";
import {
  silentPrint,
  buildCustomerReceiptHTML,
  buildKitchenReceiptHTML,
  extractFirstName,
  COMPANY_NAME,
  COMPANY_NIT,
  COMPANY_LEGAL_NAME,
  RECEIPT_LOGO_DATA_URL,
} from "@/lib/receiptUtils";
import {
  isAppOrder,
  isCashOnDeliveryAppOrder,
  isUnpaidCashOnDeliveryAppOrder,
  isUnpaidPayInStoreAppOrder,
} from "@/lib/orderUtils";
import { useAuth } from "@/context/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Printer, X } from "lucide-react";

interface OrderReceiptProps {
  order: Order | null;
  open: boolean;
  onClose: () => void;
  type: "customer" | "kitchen";
  paymentMethod?: string;
  paymentReceived?: number;
  paymentChange?: number;
  paymentBreakdown?: { efectivo?: number; tarjeta?: number; nequi?: number };
  sharedPayments?: Array<{
    method: string;
    subMethod?: string;
    amount: number;
  }>;
  driverName?: string;
}

export function OrderReceipt({
  order,
  open,
  onClose,
  type,
  paymentMethod,
  paymentReceived,
  paymentChange,
  paymentBreakdown,
  sharedPayments,
  driverName,
}: OrderReceiptProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();

  const { data: activeDrivers = [] } = useQuery({
    queryKey: ["delivery-drivers-active"],
    queryFn: async () => {
      const { data } = await supabase
        .from("delivery_drivers")
        .select("*")
        .order("first_name", { ascending: true });
      return data || [];
    },
    enabled:
      !!order?.is_delivery &&
      !!order?.driver_id &&
      !order?.delivery_drivers &&
      !driverName,
  });

  if (!order) return null;

  const matchedDriver = order.driver_id
    ? activeDrivers.find((d: { id: string | null }) => d.id === order.driver_id)
    : null;
  const rawDriverName =
    driverName ||
    order.delivery_drivers?.first_name ||
    order.driver?.first_name ||
    matchedDriver?.first_name;
  const driverFirstName = extractFirstName(rawDriverName);

  /* ── Datos comunes ─────────────────────────────────────── */
  const cajeroName = user?.name ?? "Cajero";
  const now = order.created_at ? new Date(order.created_at) : new Date();
  const dateOnly = new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(now);
  const timeOnly = new Intl.DateTimeFormat("es-CO", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now);
  const printDate = new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());

  const validItems = (order.order_items ?? []).filter(
    (item) => item?.products != null,
  );
  const subtotal = validItems.reduce(
    (s, i) => s + (i.unit_price ?? 0) * (i.quantity ?? 1),
    0,
  );

  // Impoconsumo (8%) calculations:
  // En restaurantes en Colombia (actividad 5619), el precio de venta incluye el 8% de Impuesto Nacional al Consumo (INC / tarifa A).
  // Base gravable = subtotal / 1.08
  // Impuesto impoconsumo = subtotal - Base gravable
  const taxBase = subtotal > 0 ? subtotal / 1.08 : 0;
  const impoconsumo = subtotal > 0 ? subtotal - taxBase : 0;

  /* ── Ticket # consecutivo desde la BD ── */
  const ticketNumber = order.ticket_number ?? "—";

  /* ── Imprimir ──────────────────────────────────────────── */
  const handlePrint = async () => {
    const receiptData = {
      order,
      cajeroName,
      paymentMethod,
      paymentReceived,
      paymentChange,
      paymentBreakdown,
      sharedPayments,
      driverName: driverFirstName,
    };

    if (type === "customer") {
      await silentPrint(
        buildCustomerReceiptHTML(receiptData),
        `Recibo - ${order.locator}`,
      );
    } else {
      // Agrupar por categoría para comandas separadas
      const items = (order.order_items ?? []).filter((i) => i.products != null);
      const categoryGroups: Record<string, OrderItem[]> = {};

      items.forEach((item) => {
        const catName = item.products?.categories?.name || "General";
        if (!categoryGroups[catName]) categoryGroups[catName] = [];
        categoryGroups[catName].push(item);
      });

      const categoryKeys = Object.keys(categoryGroups);

      // Imprimir comandas agrupadas en un único diálogo
      if (categoryKeys.length > 0) {
        const kitchenHTMLs = categoryKeys.map((catName) =>
          buildKitchenReceiptHTML(receiptData, categoryGroups[catName]),
        );

        // Combinar todos los HTMLs interconectados por un separador de salto de página
        const combinedKitchenHTML = kitchenHTMLs.join(
          '<div class="print-page-break"></div>',
        );

        await silentPrint(combinedKitchenHTML);
      }
    }
    onClose();
  };

  /* ═══════════════════════════════════════════════════════════
     RECIBO DE VENTA (customer)
     ═══════════════════════════════════════════════════════════ */
  const customerReceipt = (
    <>
      {/* Encabezado con Logo y Datos de la Empresa */}
      <div className="center" style={{ marginBottom: "5px" }}>
        <img
          src={RECEIPT_LOGO_DATA_URL}
          alt="La 30"
          className="receipt-logo"
          style={{
            maxWidth: "140px",
            width: "50%",
            height: "auto",
            margin: "0 auto 4px auto",
            display: "block",
          }}
        />
        <div
          className="bold"
          style={{
            fontSize: "14px",
            textTransform: "uppercase",
            letterSpacing: "0.5px",
          }}
        >
          {COMPANY_NAME}
        </div>
        <div className="bold" style={{ fontSize: "11.5px", marginTop: "2px" }}>
          NIT: {COMPANY_NIT}
        </div>
        <div className="bold" style={{ fontSize: "11px", marginTop: "1px" }}>
          {COMPANY_LEGAL_NAME}
        </div>
      </div>

      <div className="divider" />

      <div className="center">
        <p className="header-title">
          {order.is_delivery
            ? "VENTA A DOMICILIO"
            : isAppOrder(order)
              ? "APP - RECOGER EN TIENDA"
              : "VENTA A LA MESA"}
        </p>
      </div>

      <div className="double-divider">
        <div className="row">
          <span className="bold">TIQUETE DE CONSUMO</span>
          <span className="bold">{ticketNumber}</span>
        </div>
      </div>

      <div className="row" style={{ fontSize: "11px" }}>
        <span className="bold">Fecha Hora Impr.:</span>
        <span className="bold">{printDate}</span>
      </div>
      <div className="divider" />

      <div className="row">
        <span className="bold">Fecha :</span>
        <span className="bold">{dateOnly}</span>
      </div>
      <div className="row">
        <span className="bold">Hora :</span>
        <span className="bold">{timeOnly}</span>
      </div>

      <div className="row">
        <span className="bold">
          {order.is_delivery
            ? "Domicilio No."
            : isAppOrder(order)
              ? "Pedido No."
              : "Mesa No."}
          :
        </span>
        <span className="bold">{order.locator}</span>
      </div>

      {!order.is_delivery && isAppOrder(order) && (
        <>
          <div className="row">
            <span className="bold">Modalidad:</span>
            <span className="bold">RECOGER EN TIENDA</span>
          </div>
          {order.delivery_name && (
            <div className="row">
              <span className="bold">Cliente:</span>
              <span className="bold">{order.delivery_name.toUpperCase()}</span>
            </div>
          )}
          {order.delivery_phone && (
            <div className="row">
              <span className="bold">Teléfono:</span>
              <span className="bold">{order.delivery_phone}</span>
            </div>
          )}
        </>
      )}

      {order.is_delivery && (
        <>
          <div className="row">
            <span className="bold">Cliente:</span>
            <span className="bold">
              {(order.delivery_name ?? "Cliente").toUpperCase()}
            </span>
          </div>
          {order.delivery_address && (
            <div className="row">
              <span className="bold">Dirección:</span>
              <span className="bold">
                {order.delivery_address.toUpperCase()}
              </span>
            </div>
          )}
          {order.delivery_phone && (
            <div className="row">
              <span className="bold">Teléfono:</span>
              <span className="bold">{order.delivery_phone}</span>
            </div>
          )}
          {driverFirstName && (
            <div className="row">
              <span className="bold">Domiciliario:</span>
              <span className="bold">{driverFirstName.toUpperCase()}</span>
            </div>
          )}
          {isCashOnDeliveryAppOrder(order) && (
            <div className="row">
              <span className="bold">Pago:</span>
              <span className="bold">
                {paymentMethod || !isUnpaidCashOnDeliveryAppOrder(order)
                  ? "CONTRAENTREGA COBRADA"
                  : "CONTRAENTREGA (COBRAR EFECTIVO)"}
              </span>
            </div>
          )}
        </>
      )}

      <div className="row">
        <span className="bold">Cajero :</span>
        <span className="bold">{cajeroName.toUpperCase()}</span>
      </div>

      <div className="divider" />

      {/* Tabla de productos */}
      <table>
        <thead>
          <tr>
            <th>Producto Nombre</th>
            <th>Cant.</th>
            <th>Valor</th>
          </tr>
        </thead>
        <tbody>
          {validItems.map((item) => (
            <tr key={item.id}>
              <td>
                <span className="bold">
                  {(item.products?.name ?? "Producto").toUpperCase()}
                </span>
                {item.notes && <div className="item-notes">↳ {item.notes}</div>}
              </td>
              <td style={{ textAlign: "center" }} className="bold">
                {item.quantity}
              </td>
              <td className="bold">
                {formatPrice((item.unit_price ?? 0) * (item.quantity ?? 1))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="divider" />

      {/* Impuestos (Impoconsumo 8%) */}
      <div className="divider" />
      <div
        className="center bold"
        style={{ fontSize: "12px", margin: "3px 0 2px" }}
      >
        IMPUESTOS
      </div>
      <div className="divider" />
      <div className="row" style={{ fontSize: "11px" }}>
        <span className="bold" style={{ width: "15%" }}>
          ID
        </span>
        <span className="bold" style={{ width: "20%", textAlign: "center" }}>
          %
        </span>
        <span className="bold" style={{ width: "32%", textAlign: "right" }}>
          Base
        </span>
        <span className="bold" style={{ width: "33%", textAlign: "right" }}>
          Impuesto
        </span>
      </div>
      <div className="row" style={{ fontSize: "11.5px" }}>
        <span className="bold" style={{ width: "15%" }}>
          A
        </span>
        <span className="bold" style={{ width: "20%", textAlign: "center" }}>
          8,00
        </span>
        <span className="bold" style={{ width: "32%", textAlign: "right" }}>
          {formatTaxNumber(taxBase)}
        </span>
        <span className="bold" style={{ width: "33%", textAlign: "right" }}>
          {formatTaxNumber(impoconsumo)}
        </span>
      </div>
      <div
        className="center bold"
        style={{ fontSize: "10.5px", margin: "2px 0" }}
      >
        A = Impoconsumo 8%
      </div>
      <div className="divider" />

      {/* Subtotal y Total */}
      <div className="row">
        <span className="bold">Total Bruto</span>
        <span className="bold">{formatTaxPrice(taxBase)}</span>
      </div>
      <div className="row">
        <span className="bold">Subtotal</span>
        <span className="bold">{formatTaxPrice(taxBase)}</span>
      </div>
      <div className="row">
        <span className="bold">Impoconsumo 8%</span>
        <span className="bold">{formatTaxPrice(impoconsumo)}</span>
      </div>
      {(order.delivery_fee ?? 0) > 0 && (
        <div className="row">
          <span className="bold">Costo Envío</span>
          <span className="bold">{formatPrice(order.delivery_fee)}</span>
        </div>
      )}

      <div className="divider" />

      <div className="row total-row">
        <span className="bold">Total a Pagar</span>
        <span className="big-total">{formatPrice(order.total ?? 0)}</span>
      </div>

      <div className="divider" />

      {/* Pago */}
      {paymentMethod && (
        <>
          <div className="row">
            <span className="bold">Entregado</span>
            <span className="bold">
              {formatPrice(paymentReceived ?? order.total ?? 0)}
            </span>
          </div>
          <div className="row">
            <span className="bold">Cambio</span>
            <span className="bold">{formatPrice(paymentChange ?? 0)}</span>
          </div>

          <div style={{ fontSize: "11.5px", padding: "4px 0 0" }}>
            {paymentMethod === "mixto" &&
            sharedPayments &&
            sharedPayments.length > 0 ? (
              <div className="space-y-0.5">
                <div
                  className="center bold"
                  style={{ fontSize: "12px", padding: "2px 0" }}
                >
                  PAGO COMPARTIDO
                </div>
                {sharedPayments.map((p, idx) => {
                  const getLabel = (m: string, sub?: string) => {
                    if (sub === "tarjeta_credito") return "T. Crédito";
                    if (sub === "tarjeta_debito") return "T. Débito";
                    if (sub === "daviplata") return "Daviplata";
                    if (sub === "nequi") return "Nequi";
                    if (m === "efectivo") return "Efectivo";
                    if (m === "tarjeta") return "Tarjeta";
                    return "Nequi";
                  };
                  return (
                    <div key={idx} className="row">
                      <span className="bold">
                        Pago {idx + 1} ({getLabel(p.method, p.subMethod)}):
                      </span>
                      <span className="bold">{formatPrice(p.amount)}</span>
                    </div>
                  );
                })}
              </div>
            ) : paymentMethod === "mixto" && paymentBreakdown ? (
              <div className="space-y-0.5">
                {paymentBreakdown.efectivo ? (
                  <div className="row">
                    <span className="bold">Efectivo:</span>
                    <span className="bold">
                      {formatPrice(paymentBreakdown.efectivo)}
                    </span>
                  </div>
                ) : null}
                {paymentBreakdown.tarjeta ? (
                  <div className="row">
                    <span className="bold">Tarjeta:</span>
                    <span className="bold">
                      {formatPrice(paymentBreakdown.tarjeta)}
                    </span>
                  </div>
                ) : null}
                {paymentBreakdown.nequi ? (
                  <div className="row">
                    <span className="bold">Nequi:</span>
                    <span className="bold">
                      {formatPrice(paymentBreakdown.nequi)}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="row">
                <span className="bold">
                  {paymentMethod === "efectivo"
                    ? "Efectivo"
                    : paymentMethod === "tarjeta"
                      ? "Tarjeta"
                      : "Nequi"}
                  :
                </span>
                <span className="bold">
                  {formatPrice(paymentReceived ?? order.total ?? 0)}
                </span>
              </div>
            )}
          </div>
          <div className="divider" />
        </>
      )}

      {!paymentMethod && isUnpaidCashOnDeliveryAppOrder(order) && (
        <>
          <div
            className="center bold"
            style={{
              fontSize: "12px",
              padding: "3px 0",
              margin: "3px 0",
              borderTop: "1px dashed #000",
              borderBottom: "1px dashed #000",
            }}
          >
            *** PENDIENTE DE PAGO • CONTRAENTREGA ***
            <br />
            COBRAR EFECTIVO EN PUERTA AL ENTREGAR
          </div>
          <div className="divider" />
        </>
      )}

      {!paymentMethod && isUnpaidPayInStoreAppOrder(order) && (
        <>
          <div
            className="center bold"
            style={{
              fontSize: "12px",
              padding: "3px 0",
              margin: "3px 0",
              borderTop: "1px dashed #000",
              borderBottom: "1px dashed #000",
            }}
          >
            *** PENDIENTE DE PAGO ***
            <br />
            COBRAR AL CLIENTE EN TIENDA
          </div>
          <div className="divider" />
        </>
      )}

      {/* Footer */}
      <div className="center" style={{ padding: "4px 0" }}>
        <p className="bold" style={{ fontSize: "14px" }}>
          ¡Gracias por tu compra!
        </p>
        <p className="bold" style={{ fontSize: "13px", marginTop: "2px" }}>
          Espera tu número: <span className="bold">{order.locator}</span>
        </p>
        <div className="divider" />
        <p className="bold" style={{ fontSize: "12px", paddingTop: "4px" }}>
          La 30 Perros y Hamburguesas
        </p>
      </div>
    </>
  );

  /* ═══════════════════════════════════════════════════════════
     COMANDA DE COCINA (kitchen)
     ═══════════════════════════════════════════════════════════ */
  const kitchenReceipt = (
    <>
      <div className="center">
        <p className="kitchen-title">
          {order.is_delivery ? "DOMICILIO" : "PEDIDO"}
        </p>
      </div>

      <div className="row" style={{ alignItems: "baseline" }}>
        <span className="bold" style={{ fontSize: "16px" }}>
          {order.is_delivery
            ? "Domicilio #"
            : isAppOrder(order)
              ? "Pedido #"
              : "Mesa #"}
        </span>
        <span className="kitchen-locator">{order.locator}</span>
      </div>

      {!order.is_delivery && isAppOrder(order) && (
        <div
          style={{
            fontSize: "13px",
            fontWeight: "bold",
            marginTop: "6px",
            border: "2px dashed #000000",
            padding: "6px",
            background: "#ffffff",
            color: "#000000",
          }}
        >
          <div>
            <strong>CLIENTE:</strong>{" "}
            {(order.delivery_name ?? "Cliente").toUpperCase()}
          </div>
          {order.delivery_phone && (
            <div>
              <strong>TEL:</strong> {order.delivery_phone}
            </div>
          )}
          <div style={{ marginTop: "2px", fontSize: "12px" }}>
            {order.is_prepaid
              ? "*** 100% PAGADO WOMPI ***"
              : isUnpaidPayInStoreAppOrder(order)
                ? "*** NO PAGADO - COBRAR EN TIENDA ***"
                : "*** PAGADO EN TIENDA ***"}
          </div>
        </div>
      )}

      {order.is_delivery &&
        (driverFirstName || isUnpaidCashOnDeliveryAppOrder(order)) && (
          <div
            style={{
              fontSize: "14px",
              fontWeight: "bold",
              marginTop: "6px",
              border: "2px dashed #000000",
              padding: "6px",
              background: "#ffffff",
              color: "#000000",
            }}
          >
            {driverFirstName && (
              <div>
                <strong>DOMICILIARIO:</strong> {driverFirstName.toUpperCase()}
              </div>
            )}
            {isUnpaidCashOnDeliveryAppOrder(order) && (
              <div style={{ marginTop: "2px", fontSize: "12px" }}>
                *** CONTRAENTREGA • NO PAGADO ***
              </div>
            )}
          </div>
        )}

      <div className="row" style={{ marginTop: "4px" }}>
        <span className="bold">Ticket Control</span>
        <span className="bold kitchen-ticket">{ticketNumber}</span>
      </div>

      <div className="center" style={{ padding: "3px 0" }}>
        <span className="kitchen-cashier">{cajeroName.toUpperCase()}</span>
      </div>

      <div className="divider" />

      <div className="row" style={{ fontSize: "13px" }}>
        <span className="bold">Cant.</span>
        <span className="bold">Producto</span>
      </div>
      <div className="divider" />

      {validItems.map((item) => (
        <div key={item.id} style={{ marginBottom: "10px" }}>
          <p className="kitchen-item-name">
            {item.quantity} {(item.products?.name ?? "Producto").toUpperCase()}
          </p>
          {item.notes && (
            <div className="kitchen-item-notes">
              {item.notes.split(",").map((note, idx) => {
                const trimmed = note.trim();
                if (trimmed.startsWith("Obs:")) {
                  return (
                    <div
                      key={idx}
                      style={{
                        marginTop: "4px",
                        color: "#000000",
                        borderTop: "2.5px solid #000000",
                        paddingTop: "3px",
                        fontSize: "19px",
                        fontWeight: 900,
                      }}
                    >
                      <strong>OBS:</strong> {trimmed.replace("Obs:", "").trim()}
                    </div>
                  );
                }
                return (
                  <p key={idx} style={{ margin: "1px 0" }}>
                    • {trimmed}
                  </p>
                );
              })}
            </div>
          )}
        </div>
      ))}

      {(() => {
        const rawNotes = order.notes?.trim() || "";
        const isAddressNote =
          rawNotes.startsWith("📍") ||
          (order.delivery_address &&
            rawNotes.toLowerCase() === order.delivery_address.toLowerCase());
        if (!rawNotes || isAddressNote) return null;
        return (
          <>
            <div className="divider" />
            <div className="bold" style={{ fontSize: "15px" }}>
              NOTAS DEL PEDIDO:
            </div>
            <div className="kitchen-footer-notes">{rawNotes.toUpperCase()}</div>
          </>
        );
      })()}

      <div className="divider" />

      <div
        className="center kitchen-footer"
        style={{ fontSize: "13px", fontWeight: "bold", marginTop: "4px" }}
      >
        <p>Hora: {timeOnly}</p>
        <p>{dateOnly}</p>
      </div>
    </>
  );

  /* ═══════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════ */
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-sm p-0 gap-0 max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="p-4 pb-2 border-b flex-row items-center justify-between">
          <DialogTitle className="font-display text-lg">
            {type === "customer"
              ? "🧾 Recibo de Venta"
              : "👨‍🍳 Comanda de Cocina"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Visualización previa del ticket para imprimir.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4">
          <div
            ref={printRef}
            className="font-mono text-xs space-y-1 bg-white text-black p-4 rounded-lg border shadow-inner"
            style={{ maxWidth: 280, margin: "0 auto" }}
          >
            {type === "customer" ? customerReceipt : kitchenReceipt}
          </div>
        </div>

        <div className="p-4 border-t flex gap-2">
          <Button
            variant="outline"
            size="touch"
            className="flex-1"
            onClick={onClose}
          >
            <X className="h-4 w-4 mr-2" /> Cerrar
          </Button>
          <Button size="touch" className="flex-2" onClick={handlePrint}>
            <Printer className="h-5 w-5 mr-2" /> Imprimir
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
