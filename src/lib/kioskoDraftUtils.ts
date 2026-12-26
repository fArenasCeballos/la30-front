import type { CustomizationValues } from "@/components/ProductCustomizer";

export type KioskoStep = "locator" | "menu" | "confirm";

export interface KioskoCartDraftItem {
  productId: string;
  quantity: number;
  notes?: string;
  unitPrice: number;
  customizationValues?: CustomizationValues;
}

export interface KioskoCartDraft {
  storeId?: string;
  locator: string;
  step: KioskoStep;
  orderNotes: string;
  items: KioskoCartDraftItem[];
  isDeliveryOrder?: boolean;
  deliveryName?: string;
  deliveryAddress?: string;
  deliveryPhone?: string;
  deliveryFee?: number;
  selectedZoneId?: string;
  driverId?: string;
}

export interface ResolvedKioskoDraft {
  locator: string;
  step: KioskoStep;
  orderNotes: string;
  isDeliveryOrder: boolean;
  deliveryName: string;
  deliveryAddress: string;
  deliveryPhone: string;
  deliveryFee: number;
  selectedZoneId?: string;
  driverId?: string;
  shouldHydrateItems: boolean;
}

const EMPTY_RESOLVED_DRAFT: ResolvedKioskoDraft = {
  locator: "",
  step: "locator",
  orderNotes: "",
  isDeliveryOrder: false,
  deliveryName: "",
  deliveryAddress: "",
  deliveryPhone: "",
  deliveryFee: 0,
  selectedZoneId: undefined,
  driverId: undefined,
  shouldHydrateItems: false,
};

/**
 * Resuelve de forma segura el estado inicial de Kiosko a partir de un borrador en sessionStorage.
 * Evita reanudar en "menu" o "confirm" cuando falta el localizador, y descarta borradores de otra sede.
 */
export function resolveInitialKioskoDraft(
  draft: KioskoCartDraft | null,
  options: { currentStoreId?: string | null; isDeliveryStore: boolean },
): ResolvedKioskoDraft {
  if (!draft) return { ...EMPTY_RESOLVED_DRAFT };

  if (
    draft.storeId &&
    options.currentStoreId &&
    draft.storeId !== options.currentStoreId
  ) {
    return { ...EMPTY_RESOLVED_DRAFT };
  }

  const isDeliveryDraft = Boolean(draft.isDeliveryOrder);
  if (isDeliveryDraft && !options.isDeliveryStore) {
    return { ...EMPTY_RESOLVED_DRAFT };
  }

  const normalizedLocator = (draft.locator ?? "").trim();
  const hasItems = Array.isArray(draft.items) && draft.items.length > 0;

  let safeStep: KioskoStep = draft.step ?? "locator";
  if (!normalizedLocator) {
    // Nunca restaurar menu o confirm si no hay localizador valido
    safeStep = "locator";
  } else if (safeStep === "confirm" && !hasItems) {
    safeStep = "menu";
  }

  return {
    locator: normalizedLocator,
    step: safeStep,
    orderNotes: draft.orderNotes ?? "",
    isDeliveryOrder: isDeliveryDraft,
    deliveryName: draft.deliveryName ?? "",
    deliveryAddress: draft.deliveryAddress ?? "",
    deliveryPhone: draft.deliveryPhone ?? "",
    deliveryFee: Number(draft.deliveryFee) || 0,
    selectedZoneId: draft.selectedZoneId,
    driverId: draft.driverId,
    shouldHydrateItems: hasItems,
  };
}

/**
 * Determina si el estado actual del carrito merece persistirse en sessionStorage.
 * Impide reescribir un borrador vacio en "confirm" mientras React Router transiciona de ruta.
 */
export function shouldPersistKioskoDraft(params: {
  cartLength: number;
  step: KioskoStep;
  locator: string;
}): boolean {
  const hasLocator = params.locator.trim().length > 0;
  return !(params.cartLength === 0 && !hasLocator);
}

/**
 * Resuelve el localizador efectivo al confirmar un pedido en Kiosko.
 */
export function resolveKioskoSubmissionLocator(params: {
  locator: string;
  isDeliveryOrder: boolean;
  editOrderId: string | null;
  nextDeliveryLocator: string;
}): string {
  if (params.isDeliveryOrder && !params.editOrderId) {
    return params.nextDeliveryLocator.trim() || params.locator.trim();
  }
  return params.locator.trim();
}
