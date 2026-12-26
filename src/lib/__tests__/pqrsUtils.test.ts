import { describe, it, expect, beforeEach } from "vitest";
import {
  buildPqrsUrl,
  canAccessPqrs,
  canSeePqrsPromoBanner,
  getOutgoingTicketReadState,
  getPqrsDefaultModuleForRole,
  getPqrsRoleLabel,
  inferModuleFromLocation,
  isPqrsSuperAdminUser,
  isTicketUnreadForUser,
  PQRS_LA30_COMPANY_ID,
  PQRS_SUPER_ADMIN_EMAIL,
  PQRS_SUPER_ADMIN_ID,
  translateSystemErrorToSpanish,
} from "../pqrsConstants";
import {
  isPqrsErrorMonitorEnabled,
  reportSystemErrorForPqrs,
  resetPqrsErrorCooldowns,
  setPqrsErrorAlertsMutedForSession,
  setPqrsErrorMonitorEnabled,
  shouldIgnorePqrsSystemError,
  subscribePqrsSystemErrors,
} from "../pqrsErrorBus";
import type { Company, PqrsTicket, User } from "@/types";

const la30Company: Company = {
  id: PQRS_LA30_COMPANY_ID,
  name: "La 30 Perros y Hamburguesas",
  slug: "la30",
  color: "#F97316",
  icon: "🏪",
  logo_url: null,
  is_active: true,
  siigo_enabled: true,
  profitability_enabled: true,
  created_at: "2026-01-01T00:00:00.000Z",
};

const miraVeCompany: Company = {
  ...la30Company,
  id: "5364f907-ef59-49f4-88f4-5ef8ba992425",
  name: "Mirá Ve",
  slug: "mira-ve",
};

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "admin-1",
    name: "Admin Test",
    email: "admin@example.com",
    role: "admin",
    avatar_url: null,
    is_active: true,
    store_id: null,
    allowed_store_ids: null,
    company_ids: [PQRS_LA30_COMPANY_ID],
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("pqrsConstants & access control", () => {
  const andres = makeUser({
    id: PQRS_SUPER_ADMIN_ID,
    name: "Andres Felipe Arenas",
    email: PQRS_SUPER_ADMIN_EMAIL,
    company_ids: null,
  });

  const saraCarmona = makeUser({
    id: "1ad94846-e200-4572-bf2a-1badf682977f",
    name: "Sara Carmona",
    email: "carmonamadridsara@gmail.com",
  });

  const saraMadrid = makeUser({
    id: "c7f544ab-b541-4429-849c-44dcf866e13b",
    name: "Sara Madrid ",
    email: "sara0304@gmail.com",
  });

  const otherLa30Admin = makeUser({
    id: "387f1a8e-9e50-4ba4-9d26-23a6c92214b8",
    name: "Pablo Carmona",
    email: "pablo-050@hotmail.com",
  });

  const miraVeAdmin = makeUser({
    id: "f136c3d8-160c-41de-b994-7c4a2b685125",
    name: "Juan Arenas",
    email: "juanandrenas@gmail.com",
    company_ids: [miraVeCompany.id],
  });

  const cashier = makeUser({
    id: "cashier-1",
    name: "Cajero La 30",
    email: "caja@example.com",
    role: "caja",
  });

  const waiter = makeUser({
    id: "waiter-1",
    name: "Mesero La 30",
    email: "mesero@example.com",
    role: "mesero",
  });

  const kitchen = makeUser({
    id: "kitchen-1",
    name: "Cocina La 30",
    email: "cocina@example.com",
    role: "cocina",
  });

  const bodega = makeUser({
    id: "bodega-1",
    name: "Bodega La 30",
    email: "bodega@example.com",
    role: "bodega",
  });

  const appCustomer = makeUser({
    id: "app-cust-1",
    name: "cliente_3022083853",
    email: "cliente_3022083853@la30app.local",
    role: "mesero",
    company_ids: null,
  });

  const miraVeWaiter = makeUser({
    id: "mira-ve-waiter-1",
    name: "Mesero Mira Ve",
    email: "mesero.mv@example.com",
    role: "mesero",
    company_ids: [miraVeCompany.id],
  });

  it("identifies Andres Felipe Arenas exclusively as Super Admin", () => {
    expect(isPqrsSuperAdminUser(andres)).toBe(true);
    expect(isPqrsSuperAdminUser(saraCarmona)).toBe(false);
    expect(isPqrsSuperAdminUser(otherLa30Admin)).toBe(false);
    expect(isPqrsSuperAdminUser(cashier)).toBe(false);
    expect(isPqrsSuperAdminUser(waiter)).toBe(false);
    expect(isPqrsSuperAdminUser(kitchen)).toBe(false);
  });

  it("grants PQRS module access to active La 30 POS roles (admin, caja, mesero, cocina)", () => {
    expect(canAccessPqrs(andres, la30Company)).toBe(true);
    expect(canAccessPqrs(saraCarmona, la30Company)).toBe(true);
    expect(canAccessPqrs(saraMadrid, la30Company)).toBe(true);
    expect(canAccessPqrs(otherLa30Admin, la30Company)).toBe(true);
    expect(canAccessPqrs(cashier, la30Company)).toBe(true);
    expect(canAccessPqrs(waiter, la30Company)).toBe(true);
    expect(canAccessPqrs(kitchen, la30Company)).toBe(true);

    // Denied outside La 30, for bodega, inactive users, app customers, or Mirá Ve staff
    expect(canAccessPqrs(andres, miraVeCompany)).toBe(false);
    expect(canAccessPqrs(miraVeAdmin, la30Company)).toBe(false);
    expect(canAccessPqrs(miraVeAdmin, miraVeCompany)).toBe(false);
    expect(canAccessPqrs(miraVeWaiter, la30Company)).toBe(false);
    expect(canAccessPqrs(bodega, la30Company)).toBe(false);
    expect(canAccessPqrs(appCustomer, la30Company)).toBe(false);
    expect(
      canAccessPqrs(
        makeUser({ email: "sara0304@gmail.com", is_active: false }),
        la30Company,
      ),
    ).toBe(false);
  });

  it("builds role-specific PQRS URLs and defaults cleanly", () => {
    expect(buildPqrsUrl("admin", { ticketId: "t-1" })).toBe(
      "/administracion?tab=pqrs&ticket=t-1",
    );
    expect(buildPqrsUrl("caja", { ticketId: "t-1" })).toBe(
      "/pqrs?ticket=t-1",
    );
    expect(buildPqrsUrl("mesero", { isNew: true })).toBe("/pqrs?new=1");
    expect(buildPqrsUrl("cocina")).toBe("/pqrs");

    expect(getPqrsDefaultModuleForRole("mesero")).toBe("kiosko");
    expect(getPqrsDefaultModuleForRole("cocina")).toBe("cocina");
    expect(getPqrsDefaultModuleForRole("caja")).toBe("caja");
    expect(getPqrsDefaultModuleForRole("admin")).toBe("caja");

    expect(getPqrsRoleLabel("caja")).toBe("Caja");
    expect(getPqrsRoleLabel("mesero")).toBe("Mesero");
    expect(getPqrsRoleLabel("cocina")).toBe("Cocina");
    expect(getPqrsRoleLabel("admin")).toBe("Admin");
  });

  it("restricts the automatic Dashboard promo banner solely to Andres, Sara Carmona, and Sara Madrid in La 30", () => {
    expect(canSeePqrsPromoBanner(andres, la30Company)).toBe(true);
    expect(canSeePqrsPromoBanner(saraCarmona, la30Company)).toBe(true);
    expect(canSeePqrsPromoBanner(saraMadrid, la30Company)).toBe(true);

    expect(canSeePqrsPromoBanner(otherLa30Admin, la30Company)).toBe(false);
    expect(canSeePqrsPromoBanner(miraVeAdmin, la30Company)).toBe(false);
    expect(canSeePqrsPromoBanner(cashier, la30Company)).toBe(false);
    expect(canSeePqrsPromoBanner(waiter, la30Company)).toBe(false);
    expect(canSeePqrsPromoBanner(kitchen, la30Company)).toBe(false);
    expect(canSeePqrsPromoBanner(andres, miraVeCompany)).toBe(false);
  });

  it("tracks per-user unread ticket state accurately", () => {
    const ticket: PqrsTicket = {
      id: "t-1",
      ticket_code: "PQRS-0001",
      company_id: PQRS_LA30_COMPANY_ID,
      store_id: null,
      pqrs_type: "peticion",
      module_key: "caja",
      module_label: "Caja y Cobros",
      subject: "Ajuste en tirilla",
      status: "abierto",
      priority: "media",
      created_by: saraCarmona.id,
      participant_admin_id: saraCarmona.id,
      recipient_id: andres.id,
      is_auto_error: false,
      error_context: null,
      last_message_preview: "Hola",
      last_message_at: "2026-12-25T05:00:00.000Z",
      last_message_by: saraCarmona.id,
      last_message_read_at: null,
      unread_by_super_admin: true,
      unread_by_participant: false,
      created_at: "2026-12-25T05:00:00.000Z",
      updated_at: "2026-12-25T05:00:00.000Z",
    };

    expect(isTicketUnreadForUser(ticket, andres)).toBe(true);
    expect(isTicketUnreadForUser(ticket, saraCarmona)).toBe(false);
    expect(isTicketUnreadForUser(ticket, otherLa30Admin)).toBe(false);

    // Remitente ve que el destinatario aún no ha abierto su mensaje
    const saraUnseen = getOutgoingTicketReadState(ticket, saraCarmona);
    expect(saraUnseen.isOutgoing).toBe(true);
    expect(saraUnseen.isReadByRecipient).toBe(false);
    expect(saraUnseen.readAt).toBeNull();

    // Cuando Andrés abre el hilo
    const openedByAndres: PqrsTicket = {
      ...ticket,
      unread_by_super_admin: false,
      last_message_read_at: "2026-12-25T05:05:00.000Z",
    };
    const saraSeen = getOutgoingTicketReadState(openedByAndres, saraCarmona);
    expect(saraSeen.isOutgoing).toBe(true);
    expect(saraSeen.isReadByRecipient).toBe(true);
    expect(saraSeen.readAt).toBe("2026-12-25T05:05:00.000Z");

    // Cuando Andrés responde a Sara
    const afterSuperAdminReply: PqrsTicket = {
      ...ticket,
      last_message_by: andres.id,
      last_message_read_at: null,
      unread_by_super_admin: false,
      unread_by_participant: true,
    };

    expect(isTicketUnreadForUser(afterSuperAdminReply, andres)).toBe(false);
    expect(isTicketUnreadForUser(afterSuperAdminReply, saraCarmona)).toBe(true);
    expect(isTicketUnreadForUser(afterSuperAdminReply, saraMadrid)).toBe(false);

    const andresUnseen = getOutgoingTicketReadState(
      afterSuperAdminReply,
      andres,
    );
    expect(andresUnseen.isOutgoing).toBe(true);
    expect(andresUnseen.isReadByRecipient).toBe(false);

    const afterSaraReadReply: PqrsTicket = {
      ...afterSuperAdminReply,
      unread_by_participant: false,
      last_message_read_at: "2026-12-25T05:10:00.000Z",
    };
    const andresSeen = getOutgoingTicketReadState(afterSaraReadReply, andres);
    expect(andresSeen.isOutgoing).toBe(true);
    expect(andresSeen.isReadByRecipient).toBe(true);
    expect(andresSeen.readAt).toBe("2026-12-25T05:10:00.000Z");
  });
});

describe("pqrs error inference, Spanish translation, and monitor bus", () => {
  beforeEach(() => {
    setPqrsErrorMonitorEnabled(false);
    setPqrsErrorAlertsMutedForSession(false);
    resetPqrsErrorCooldowns();
  });

  it("infers POS modules accurately from URL path, tab param, and error hints", () => {
    expect(inferModuleFromLocation("/caja").key).toBe("caja");
    expect(inferModuleFromLocation("/administracion", "?tab=bodega").key).toBe(
      "bodega",
    );
    expect(
      inferModuleFromLocation("/administracion", "?tab=reportes").key,
    ).toBe("reporteria");
    expect(
      inferModuleFromLocation("/domicilios", "", "Error enviando factura siigo")
        .key,
    ).toBe("siigo_facturacion");
  });

  it("translates technical errors into clear Spanish summaries", () => {
    const rlsErr = translateSystemErrorToSpanish(
      new Error("42501 permission denied for relation orders"),
      "Domicilios y Reparto",
      403,
    );
    expect(rlsErr.spanishSummary).toContain("permisos");
    expect(rlsErr.suggestedPriority).toBe("critica");
    expect(rlsErr.suggestedSubject).toContain("Domicilios");
    expect(rlsErr.technicalDetails).toContain("42501");

    const networkErr = translateSystemErrorToSpanish(
      new Error("Failed to fetch"),
      "Caja y Cobros",
    );
    expect(networkErr.spanishSummary).toContain("conexión");
    expect(networkErr.suggestedPriority).toBe("alta");

    const p0001ValidationErr = translateSystemErrorToSpanish(
      new Error(
        'HTTP 400: {"code":"P0001","details":null,"hint":null,"message":"El localizador es obligatorio"}',
      ),
      "Kiosko / Toma de Pedidos",
      400,
    );
    expect(p0001ValidationErr.spanishSummary).toContain("regla de validación");
    expect(p0001ValidationErr.spanishSummary).not.toContain("renderizar");
    expect(p0001ValidationErr.suggestedPriority).toBe("media");

    const jsonWithNullFieldErr = translateSystemErrorToSpanish(
      new Error('HTTP 400: {"details":null,"message":"Solicitud inválida"}'),
      "Caja y Cobros",
      400,
    );
    expect(jsonWithNullFieldErr.spanishSummary).not.toContain("renderizar");

    const jsRuntimeNullErr = translateSystemErrorToSpanish(
      new TypeError("Cannot read properties of null (reading 'id')"),
      "Kiosko / Toma de Pedidos",
    );
    expect(jsRuntimeNullErr.spanishSummary).toContain("renderizar");
    expect(jsRuntimeNullErr.suggestedPriority).toBe("alta");
  });

  it("ignores PQRS self-requests to prevent recursive loops", () => {
    expect(
      shouldIgnorePqrsSystemError(
        "permission denied",
        "https://example.supabase.co/rest/v1/rpc/create_pqrs_ticket",
      ),
    ).toBe(true);
    expect(
      shouldIgnorePqrsSystemError("AbortError: The user aborted a request"),
    ).toBe(true);
    expect(
      shouldIgnorePqrsSystemError(
        "Internal Server Error",
        "https://example.supabase.co/functions/v1/siigo-invoice",
      ),
    ).toBe(false);
  });

  it("emits automatic error reports only when enabled and deduplicates within cooldown", async () => {
    const received: string[] = [];
    const unsubscribe = subscribePqrsSystemErrors((rep) => {
      received.push(rep.rawMessage);
    });

    // Disabled by default -> no emission
    expect(isPqrsErrorMonitorEnabled()).toBe(false);
    await reportSystemErrorForPqrs({
      error: new Error("Boom 1"),
      source: "window_error",
    });
    expect(received).toHaveLength(0);

    // Enable -> emits once, deduplicates identical message inside cooldown
    setPqrsErrorMonitorEnabled(true);
    await reportSystemErrorForPqrs({
      error: new Error("Boom 2"),
      source: "window_error",
    });
    await reportSystemErrorForPqrs({
      error: new Error("Boom 2"),
      source: "window_error",
    });
    expect(received).toHaveLength(1);

    unsubscribe();
  });
});
