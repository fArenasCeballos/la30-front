import type {
  Company,
  PqrsModuleOption,
  PqrsPriority,
  PqrsStatus,
  PqrsTicket,
  PqrsType,
  User,
} from "@/types";

export const PQRS_LA30_COMPANY_SLUG = "la30";
export const PQRS_LA30_COMPANY_ID = "c224d3fc-4c27-499c-b288-1f25087b9776";
export const PQRS_SUPER_ADMIN_ID = "57bfa564-bb1d-4a05-849e-924fcf252d42";
export const PQRS_SUPER_ADMIN_EMAIL = "andresfelipearenasceballos@gmail.com";

export const PQRS_ALLOWED_ROLES = [
  "admin",
  "caja",
  "mesero",
  "cocina",
] as const;

export const PQRS_ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  caja: "Caja",
  mesero: "Mesero",
  cocina: "Cocina",
  bodega: "Bodega",
};

export function getPqrsRoleLabel(role?: string | null): string {
  if (!role) return "POS";
  return PQRS_ROLE_LABELS[role] ?? role;
}

export function getPqrsDefaultModuleForRole(role?: string | null): string {
  if (role === "mesero") return "kiosko";
  if (role === "cocina") return "cocina";
  return "caja";
}

export function buildPqrsUrl(
  userRole?: string | null,
  options?: { ticketId?: string; isNew?: boolean; recipientId?: string },
): string {
  const isAdmin = userRole === "admin";
  const basePath = isAdmin ? "/administracion" : "/pqrs";
  const params = new URLSearchParams();
  if (isAdmin) {
    params.set("tab", "pqrs");
  }
  if (options?.ticketId) {
    params.set("ticket", options.ticketId);
  }
  if (options?.isNew) {
    params.set("new", "1");
  }
  if (options?.recipientId) {
    params.set("recipient", options.recipientId);
  }
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/**
 * Correos autorizados exclusivamente para visualizar el banner emergente
 * del módulo PQRS al ingresar al Dashboard de La 30 Perros y Hamburguesas.
 */
export const PQRS_BANNER_ELIGIBLE_EMAILS = [
  "andresfelipearenasceballos@gmail.com",
  "carmonamadridsara@gmail.com",
  "sara0304@gmail.com",
] as const;

export const PQRS_MODULES: readonly PqrsModuleOption[] = [
  {
    key: "dashboard",
    label: "Dashboard Principal",
    description: "Indicadores del turno, gráficas y resumen operativo",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200/80",
    dotClass: "bg-sky-500",
  },
  {
    key: "kiosko",
    label: "Kiosko / Toma de Pedidos",
    description: "Carrito, personalización de productos y comandas",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200/80",
    dotClass: "bg-amber-500",
  },
  {
    key: "caja",
    label: "Caja y Cobros",
    description: "Cobro en mesa, pagos mixtos, tirillas y cierre de turno",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    dotClass: "bg-emerald-500",
  },
  {
    key: "cocina",
    label: "Cocina (KDS)",
    description: "Pantallas de preparación, alertas y tiempos de comanda",
    badgeClass: "bg-orange-50 text-orange-700 border-orange-200/80",
    dotClass: "bg-orange-500",
  },
  {
    key: "domicilios",
    label: "Domicilios y Reparto",
    description: "Despacho, asignación de domiciliarios, zonas y liquidación",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200/80",
    dotClass: "bg-violet-500",
  },
  {
    key: "inventario",
    label: "Inventario & Menú",
    description: "Productos, categorías, precios, extras y opciones",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200/80",
    dotClass: "bg-teal-500",
  },
  {
    key: "bodega",
    label: "Bodega & Recetas",
    description: "Materia prima, compras, proveedores y descuento de stock",
    badgeClass: "bg-cyan-50 text-cyan-700 border-cyan-200/80",
    dotClass: "bg-cyan-500",
  },
  {
    key: "reporteria",
    label: "Reportería & KPIs",
    description: "Reportes por turno, meseros, rentabilidad y descargas Excel",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
    dotClass: "bg-indigo-500",
  },
  {
    key: "app_movil",
    label: "App Móvil (la30-app)",
    description: "Horarios de atención, combos, cupones y pagos Wompi",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200/80",
    dotClass: "bg-purple-500",
  },
  {
    key: "siigo_facturacion",
    label: "Facturación Siigo",
    description: "Facturas electrónicas DIAN, clientes y códigos Siigo",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200/80",
    dotClass: "bg-blue-500",
  },
  {
    key: "consumo_interno",
    label: "Consumo Interno",
    description: "Cuentas de empleados, socios, abonos y descuentos",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200/80",
    dotClass: "bg-rose-400",
  },
  {
    key: "consultas",
    label: "Consultas & Auditoría",
    description: "Búsqueda de órdenes, reimpresión y bitácora de cambios",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-500",
  },
  {
    key: "usuarios",
    label: "Usuarios & Permisos",
    description: "Perfiles, roles, accesos de sede y sesiones",
    badgeClass: "bg-stone-100 text-stone-700 border-stone-200",
    dotClass: "bg-stone-500",
  },
  {
    key: "sistema_general",
    label: "Sistema / Otro",
    description: "Rendimiento general, impresión térmica, sesión o red",
    badgeClass: "bg-zinc-100 text-zinc-700 border-zinc-200",
    dotClass: "bg-zinc-500",
  },
] as const;

export const PQRS_TYPE_META: Record<
  PqrsType,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  peticion: {
    label: "Petición",
    shortLabel: "Petición",
    description: "Solicitar una nueva función, ajuste o cambio en el sistema",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200/80",
  },
  queja: {
    label: "Queja",
    shortLabel: "Queja",
    description: "Reportar una molestia o lentitud operativa",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200/80",
  },
  reclamo: {
    label: "Reclamo",
    shortLabel: "Reclamo",
    description: "Reportar un dato inconsistente o cálculo incorrecto",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200/80",
  },
  sugerencia: {
    label: "Sugerencia",
    shortLabel: "Sugerencia",
    description: "Proponer una mejora visual, de flujo o reporte",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  },
  fallo_sistema: {
    label: "Fallo del Sistema",
    shortLabel: "Fallo Auto",
    description: "Error técnico detectado o falla en un módulo",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
  },
};

export const PQRS_STATUS_META: Record<
  PqrsStatus,
  { label: string; badgeClass: string }
> = {
  abierto: {
    label: "Abierto",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200/80",
  },
  en_revision: {
    label: "En revisión",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200/80",
  },
  resuelto: {
    label: "Resuelto",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  },
  cerrado: {
    label: "Cerrado",
    badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

export const PQRS_PRIORITY_META: Record<
  PqrsPriority,
  { label: string; badgeClass: string }
> = {
  baja: {
    label: "Baja",
    badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
  },
  media: {
    label: "Media",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200/80",
  },
  alta: {
    label: "Alta",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200/80",
  },
  critica: {
    label: "Crítica",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200/80",
  },
};

export function normalizeEmail(email?: string | null): string {
  return (email ?? "").trim().toLowerCase();
}

export function isPqrsSuperAdminUser(
  user: Pick<User, "id" | "email" | "role" | "is_active"> | null | undefined,
): boolean {
  if (!user || !user.is_active || user.role !== "admin") return false;
  return (
    user.id === PQRS_SUPER_ADMIN_ID ||
    normalizeEmail(user.email) === PQRS_SUPER_ADMIN_EMAIL
  );
}

/**
 * Los usuarios activos del POS (admin, caja, mesero y cocina) con acceso a
 * La 30 Perros y Hamburguesas pueden ingresar a PQRS y reportar fallos.
 */
export function canAccessPqrs(
  user:
    | Pick<User, "id" | "email" | "role" | "is_active" | "company_ids">
    | null
    | undefined,
  activeCompany: Pick<Company, "id" | "slug"> | null | undefined,
): boolean {
  if (!user || !user.is_active) return false;
  if (!(PQRS_ALLOWED_ROLES as readonly string[]).includes(user.role)) {
    return false;
  }
  if (normalizeEmail(user.email).endsWith("@la30app.local")) {
    return false;
  }
  if (!activeCompany || activeCompany.slug !== PQRS_LA30_COMPANY_SLUG) {
    return false;
  }

  const companyIds = user.company_ids;
  if (!companyIds || companyIds.length === 0) {
    return true;
  }

  return (
    companyIds.includes(activeCompany.id) ||
    companyIds.includes(PQRS_LA30_COMPANY_ID)
  );
}

/**
 * El banner automático del Dashboard de La 30 se muestra EXCLUSIVAMENTE a
 * Andrés Felipe Arenas, Sara Carmona y Sara Madrid.
 */
export function canSeePqrsPromoBanner(
  user:
    | Pick<User, "id" | "email" | "role" | "is_active" | "company_ids">
    | null
    | undefined,
  activeCompany: Pick<Company, "id" | "slug"> | null | undefined,
): boolean {
  if (!canAccessPqrs(user, activeCompany)) return false;
  const normalized = normalizeEmail(user?.email);
  return (
    isPqrsSuperAdminUser(user) ||
    (PQRS_BANNER_ELIGIBLE_EMAILS as readonly string[]).includes(normalized)
  );
}

export function isTicketUnreadForUser(
  ticket: Pick<
    PqrsTicket,
    "unread_by_super_admin" | "unread_by_participant" | "participant_admin_id"
  >,
  user: Pick<User, "id" | "email" | "role" | "is_active"> | null | undefined,
): boolean {
  if (!user) return false;
  if (isPqrsSuperAdminUser(user)) {
    return Boolean(ticket.unread_by_super_admin);
  }
  return (
    ticket.participant_admin_id === user.id &&
    Boolean(ticket.unread_by_participant)
  );
}

export interface OutgoingTicketReadState {
  isOutgoing: boolean;
  isReadByRecipient: boolean;
  readAt: string | null;
  targetRecipientId: string;
}

/**
 * Determina para un hilo PQRS si el último mensaje fue enviado por el usuario actual
 * y si el destinatario ya lo abrió/leyó o todavía no lo ha visto.
 */
export function getOutgoingTicketReadState(
  ticket: Pick<
    PqrsTicket,
    | "last_message_by"
    | "last_message_read_at"
    | "unread_by_super_admin"
    | "unread_by_participant"
    | "participant_admin_id"
    | "recipient_id"
  >,
  user: Pick<User, "id" | "email" | "role" | "is_active"> | null | undefined,
): OutgoingTicketReadState {
  if (!user || ticket.last_message_by !== user.id) {
    return {
      isOutgoing: false,
      isReadByRecipient: false,
      readAt: null,
      targetRecipientId: ticket.recipient_id,
    };
  }

  const isSuper = isPqrsSuperAdminUser(user);
  const targetRecipientId = isSuper
    ? ticket.participant_admin_id
    : PQRS_SUPER_ADMIN_ID;

  // Si el remitente y el destinatario son la misma cuenta (ej. auto-reporte del Super Admin)
  if (targetRecipientId === user.id) {
    return {
      isOutgoing: false,
      isReadByRecipient: true,
      readAt: ticket.last_message_read_at,
      targetRecipientId,
    };
  }

  const isUnread = isSuper
    ? Boolean(ticket.unread_by_participant)
    : Boolean(ticket.unread_by_super_admin);

  return {
    isOutgoing: true,
    isReadByRecipient: Boolean(ticket.last_message_read_at) || !isUnread,
    readAt: ticket.last_message_read_at,
    targetRecipientId,
  };
}

export function getPqrsModuleMeta(moduleKey?: string | null): PqrsModuleOption {
  return (
    PQRS_MODULES.find((m) => m.key === moduleKey) ??
    PQRS_MODULES[PQRS_MODULES.length - 1]
  );
}

export function inferModuleFromLocation(
  pathname: string,
  search = "",
  rawErrorText = "",
): { key: string; label: string } {
  const lowerPath = pathname.toLowerCase();
  const params = new URLSearchParams(search);
  const tab = (params.get("tab") ?? "").toLowerCase();
  const errLower = rawErrorText.toLowerCase();

  if (errLower.includes("siigo")) {
    const mod = getPqrsModuleMeta("siigo_facturacion");
    return { key: mod.key, label: mod.label };
  }
  if (errLower.includes("wompi") || errLower.includes("app_reporteria")) {
    const mod = getPqrsModuleMeta("app_movil");
    return { key: mod.key, label: mod.label };
  }

  if (lowerPath.startsWith("/dashboard")) {
    const mod = getPqrsModuleMeta("dashboard");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/kiosko")) {
    const mod = getPqrsModuleMeta("kiosko");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/caja")) {
    const mod = getPqrsModuleMeta("caja");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/cocina")) {
    const mod = getPqrsModuleMeta("cocina");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/domicilios")) {
    const mod = getPqrsModuleMeta("domicilios");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/consumo-interno")) {
    const mod = getPqrsModuleMeta("consumo_interno");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/consultas")) {
    const mod = getPqrsModuleMeta("consultas");
    return { key: mod.key, label: mod.label };
  }

  if (lowerPath.startsWith("/administracion")) {
    const tabMap: Record<string, string> = {
      inventario: "inventario",
      bodega: "bodega",
      reportes: "reporteria",
      "config-app": "app_movil",
      "zonas-domicilio": "domicilios",
      domiciliarios: "domicilios",
      consultas: "consultas",
      usuarios: "usuarios",
    };
    const key = tabMap[tab] ?? "sistema_general";
    const mod = getPqrsModuleMeta(key);
    return { key: mod.key, label: mod.label };
  }

  if (lowerPath.startsWith("/inventario")) {
    const mod = getPqrsModuleMeta("inventario");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/bodega")) {
    const mod = getPqrsModuleMeta("bodega");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/reporteria")) {
    const mod = getPqrsModuleMeta("reporteria");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/usuarios")) {
    const mod = getPqrsModuleMeta("usuarios");
    return { key: mod.key, label: mod.label };
  }
  if (lowerPath.startsWith("/app-config")) {
    const mod = getPqrsModuleMeta("app_movil");
    return { key: mod.key, label: mod.label };
  }

  const fallback = getPqrsModuleMeta("sistema_general");
  return { key: fallback.key, label: fallback.label };
}

export function extractRawErrorMessage(rawError: unknown): {
  message: string;
  stack: string;
  status: number | null;
} {
  if (rawError instanceof Error) {
    const withStatus = rawError as Error & { status?: unknown; code?: unknown };
    const status =
      typeof withStatus.status === "number" ? withStatus.status : null;
    const code =
      typeof withStatus.code === "string" ? `[${withStatus.code}] ` : "";
    return {
      message: `${code}${rawError.message || rawError.name}`.trim(),
      stack: (rawError.stack ?? "").slice(0, 1400),
      status,
    };
  }

  if (typeof rawError === "object" && rawError !== null) {
    const record = rawError as Record<string, unknown>;
    const msg =
      (typeof record.message === "string" && record.message) ||
      (typeof record.error_description === "string" &&
        record.error_description) ||
      (typeof record.error === "string" && record.error) ||
      (typeof record.details === "string" && record.details) ||
      JSON.stringify(record);
    const status =
      typeof record.status === "number"
        ? record.status
        : typeof record.statusCode === "number"
          ? record.statusCode
          : null;
    const code = typeof record.code === "string" ? `[${record.code}] ` : "";
    return {
      message: `${code}${msg}`.slice(0, 500),
      stack:
        typeof record.details === "string" ? record.details.slice(0, 1000) : "",
      status,
    };
  }

  return {
    message: String(rawError ?? "Error desconocido del sistema").slice(0, 500),
    stack: "",
    status: null,
  };
}

export function translateSystemErrorToSpanish(
  rawError: unknown,
  moduleLabel: string,
  httpStatus?: number | null,
): {
  spanishSummary: string;
  technicalDetails: string;
  suggestedSubject: string;
  suggestedBody: string;
  suggestedPriority: PqrsPriority;
} {
  const extracted = extractRawErrorMessage(rawError);
  const status = httpStatus ?? extracted.status;
  const lower = extracted.message.toLowerCase();

  let spanishSummary =
    "Se presentó un error inesperado durante la operación en pantalla.";
  let suggestedPriority: PqrsPriority = "alta";

  if (
    lower.includes("42501") ||
    lower.includes("permission denied") ||
    lower.includes("row-level security") ||
    status === 401 ||
    status === 403
  ) {
    spanishSummary =
      "El servidor bloqueó la operación por falta de permisos o políticas de acceso en la base de datos.";
    suggestedPriority = "critica";
  } else if (lower.includes("siigo")) {
    spanishSummary =
      "No fue posible completar la comunicación o emisión electrónica con Siigo para esta operación.";
    suggestedPriority = "critica";
  } else if (lower.includes("wompi") || lower.includes("payment")) {
    spanishSummary =
      "Ocurrió una falla al consultar o registrar el estado del pago.";
    suggestedPriority = "critica";
  } else if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("timeout") ||
    lower.includes("err_connection") ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    spanishSummary =
      "Se perdió temporalmente la conexión o tardó demasiado en responder el servidor de datos.";
    suggestedPriority = "alta";
  } else if (status !== null && status >= 500) {
    spanishSummary =
      "El servidor devolvió un fallo interno (HTTP 5xx) al procesar la solicitud.";
    suggestedPriority = "critica";
  } else if (
    lower.includes("chunkloaderror") ||
    lower.includes("dynamically imported module") ||
    lower.includes("loading chunk")
  ) {
    spanishSummary =
      "Un archivo de la pantalla no cargó correctamente (posible caché desactualizada tras un despliegue).";
    suggestedPriority = "media";
  } else if (lower.includes("p0001")) {
    spanishSummary =
      "El servidor rechazó la operación porque faltó un dato obligatorio o no cumplió una regla de validación.";
    suggestedPriority = "media";
  } else if (
    lower.includes("cannot read properties") ||
    lower.includes("cannot read property") ||
    lower.includes("is not a function") ||
    lower.includes("is not defined") ||
    lower.includes("is undefined") ||
    lower.includes("null is not an object") ||
    lower.includes("undefined is not an object") ||
    lower.includes("typeerror") ||
    lower.includes("referenceerror")
  ) {
    spanishSummary =
      "La interfaz encontró un dato inesperado o incompleto al intentar renderizar este módulo.";
    suggestedPriority = "alta";
  } else if (
    lower.includes("pgrst") ||
    lower.includes("42p01") ||
    lower.includes("42703") ||
    lower.includes("schema cache")
  ) {
    spanishSummary =
      "Ocurrió un desajuste en una consulta o función de la base de datos.";
    suggestedPriority = "critica";
  }

  const technicalDetails = [
    `Módulo detectado: ${moduleLabel}`,
    status ? `Código HTTP: ${status}` : null,
    `Detalle técnico: ${extracted.message}`,
    extracted.stack ? `Traza:\n${extracted.stack}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const suggestedSubject = `Fallo automático en ${moduleLabel}`.slice(0, 150);
  const suggestedBody = [
    `Se detectó una falla automática en el módulo "${moduleLabel}".`,
    "",
    `Resumen del problema: ${spanishSummary}`,
    "",
    "Observaciones adicionales (opcional): Estaba operando normalmente cuando ocurrió este inconveniente.",
  ].join("\n");

  return {
    spanishSummary,
    technicalDetails,
    suggestedSubject,
    suggestedBody,
    suggestedPriority,
  };
}
