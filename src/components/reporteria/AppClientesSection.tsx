import React, { useMemo, useState } from "react";
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  Mail,
  Phone,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import {
  filterAppCustomers,
  formatAppCurrency,
  type AppCustomerFilter,
  type AppCustomerStat,
  type AppCustomersSummary,
} from "@/lib/appReportUtils";

interface AppClientesSectionProps {
  customers: AppCustomerStat[];
  summary: AppCustomersSummary;
  startIso: string;
  endIso: string;
  onInspectCustomer: (customer: AppCustomerStat) => void;
}

const PAGE_SIZE = 25;

export const AppClientesSection: React.FC<AppClientesSectionProps> = ({
  customers,
  summary,
  startIso,
  endIso,
  onInspectCustomer,
}) => {
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<AppCustomerFilter>("all");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    return filterAppCustomers(customers, search, filterMode, startIso, endIso);
  }, [customers, search, filterMode, startIso, endIso]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const topPodium = useMemo(
    () => customers.filter((c) => c.period_orders > 0).slice(0, 3),
    [customers],
  );

  const handleFilterChange = (next: AppCustomerFilter) => {
    setFilterMode(next);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Community Registration KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <Users className="size-3.5 text-sky-500" /> Cuentas Totales
          </p>
          <p className="mt-1 text-xl font-extrabold text-slate-800">
            {summary.total_registered}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/40 p-4 shadow-2xs">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
            <UserCheck className="size-3.5" /> Verificadas
          </p>
          <p className="mt-1 text-xl font-extrabold text-emerald-900">
            {summary.verified_registered}
          </p>
        </div>
        <div className="rounded-2xl border border-sky-200/70 bg-sky-50/40 p-4 shadow-2xs">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-sky-700">
            <UserPlus className="size-3.5" /> Nuevas en Rango
          </p>
          <p className="mt-1 text-xl font-extrabold text-sky-900">
            {summary.new_in_period}
          </p>
        </div>
        <div className="rounded-2xl border border-violet-200/70 bg-violet-50/40 p-4 shadow-2xs">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-violet-700">
            <Crown className="size-3.5" /> Compraron en Rango
          </p>
          <p className="mt-1 text-xl font-extrabold text-violet-900">
            {summary.active_buyers_in_period}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200/70 bg-amber-50/40 p-4 shadow-2xs">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
            <BadgeCheck className="size-3.5" /> Recurrentes (2+)
          </p>
          <p className="mt-1 text-xl font-extrabold text-amber-950">
            {summary.repeat_buyers_in_period}
          </p>
        </div>
      </div>

      {/* Top 3 Leaderboard Podium */}
      {topPodium.length > 0 && (
        <section className="rounded-3xl border border-violet-200/60 bg-linear-to-br from-violet-50/60 via-white to-sky-50/50 p-6 shadow-xs">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
            <Crown className="size-5 text-amber-500" />
            Podio de Mayor Consumo en el Período Seleccionado
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Haz clic en cualquier persona para ver el detalle exacto de sus
            pedidos y productos
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {topPodium.map((c, idx) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onInspectCustomer(c)}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-2xs hover:border-violet-300 hover:shadow-md transition-all"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        idx === 0
                          ? "bg-amber-100 text-amber-800"
                          : idx === 1
                            ? "bg-slate-200 text-slate-700"
                            : "bg-orange-100 text-orange-800"
                      }`}
                    >
                      Puesto #{idx + 1}
                    </span>
                    <span className="text-xs font-semibold text-violet-700">
                      {c.period_orders} pedido{c.period_orders === 1 ? "" : "s"}
                    </span>
                  </div>
                  <p className="mt-2.5 truncate text-base font-bold text-slate-800">
                    {c.full_name}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {c.phone || c.email || "Sin datos"}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 flex items-end justify-between">
                  <div>
                    <p className="text-[11px] text-slate-400">
                      Consumo Período
                    </p>
                    <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatAppCurrency(c.period_spent)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                    <Eye className="size-3.5" /> Ver pedidos
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Search & Filters Directory */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-800">
              Directorio de Cuentas Registradas y Consumo por Persona
            </h3>
            <p className="text-xs text-slate-500">
              Mostrando {filtered.length} de {customers.length} cuentas App
            </p>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar nombre, celular o correo..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-4 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "all", label: "Todos" },
              { id: "with_orders", label: "Con compras en período" },
              { id: "registered_in_period", label: "Registrados en rango" },
              { id: "repeat_buyers", label: "Recurrentes (2+)" },
              { id: "verified", label: "Verificados" },
              { id: "no_orders", label: "Sin pedidos aún" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => handleFilterChange(f.id)}
              className={`rounded-2xl border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                filterMode === f.id
                  ? "border-sky-300 bg-sky-50 text-sky-800 shadow-2xs"
                  : "border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
          <table className="w-full min-w-220 text-left text-xs">
            <thead className="bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Cliente App</th>
                <th className="px-3 py-3">Contacto</th>
                <th className="px-3 py-3">Registro</th>
                <th className="px-3 py-3 text-center">Ped. Rango</th>
                <th className="px-3 py-3 text-right">Consumo Período</th>
                <th className="px-3 py-3 text-right">Wompi / Efec / POS</th>
                <th className="px-3 py-3 text-right">Histórico</th>
                <th className="px-4 py-3 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-12 text-center text-slate-400"
                  >
                    No se encontraron clientes que coincidan con el filtro
                    actual.
                  </td>
                </tr>
              ) : (
                pageItems.map((customer) => (
                  <tr
                    key={customer.id}
                    className="hover:bg-sky-50/30 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-xs font-bold text-violet-700 border border-violet-100">
                          {(customer.full_name[0] || "A").toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 font-bold text-slate-800">
                            {customer.full_name}
                            {customer.is_verified && (
                              <BadgeCheck className="size-3.5 text-emerald-500 shrink-0" />
                            )}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {customer.period_abandoned_count > 0
                              ? `${customer.period_abandoned_count} Wompi expirado(s)`
                              : customer.last_order_at
                                ? `Últ. pedido: ${new Date(customer.last_order_at).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}`
                                : "Cuenta sin compras aún"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      <div className="space-y-0.5">
                        {customer.phone && (
                          <p className="inline-flex items-center gap-1 text-[11px]">
                            <Phone className="size-3 text-slate-400" />{" "}
                            {customer.phone}
                          </p>
                        )}
                        {customer.email && (
                          <p className="flex items-center gap-1 text-[11px] text-slate-500">
                            <Mail className="size-3 text-slate-400 shrink-0" />{" "}
                            {customer.email}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[11px] text-slate-600 whitespace-nowrap">
                      {new Date(customer.created_at).toLocaleDateString(
                        "es-CO",
                        {
                          timeZone: "America/Bogota",
                          year: "numeric",
                          month: "short",
                          day: "2-digit",
                        },
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          customer.period_orders > 0
                            ? "bg-sky-50 text-sky-700 border border-sky-200"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {customer.period_orders}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-slate-900 tabular-nums">
                      {formatAppCurrency(customer.period_spent)}
                    </td>
                    <td className="px-3 py-3 text-right text-[11px] tabular-nums">
                      <div className="space-y-0.5">
                        <p className="text-sky-700 font-medium">
                          W: {formatAppCurrency(customer.period_wompi_spent)}
                        </p>
                        <p className="text-emerald-700">
                          E/P:{" "}
                          {formatAppCurrency(
                            customer.period_cash_spent +
                              customer.period_other_spent,
                          )}
                        </p>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right text-[11px] tabular-nums">
                      <p className="font-semibold text-slate-800">
                        {formatAppCurrency(customer.lifetime_spent)}
                      </p>
                      <p className="text-slate-400">
                        {customer.lifetime_orders} ped.
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectCustomer(customer)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 transition-colors"
                      >
                        <Eye className="size-3.5" /> Detalle
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
            <span>
              Página {safePage} de {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronLeft className="size-4" /> Anterior
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:opacity-40 hover:bg-slate-50"
              >
                Siguiente <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
