import "server-only";
import { systemDb } from "./db";

/**
 * One person, more than one company (a builder who runs two businesses): one sign-in — their main
 * login — and a seat in each other company, a User row there with the same email whose loginUserId
 * points back to the main login. Password, two-step and sign-out-everywhere live on the main login
 * (auth.ts); everything else (role, position, dashboard, to-dos) is the seat's own, in its own company.
 * Each company is its own builder: its own QuickBooks connection, its own lists, its own bill.
 */

export type MyCompany = { seatId: string; companyId: string; name: string; current: boolean };

/** The companies this sign-in works in (team seats only), by name; `current` marks the one in use now. */
export async function myCompanies(loginId: string, currentSeatId: string): Promise<MyCompany[]> {
  const seats = await systemDb.user.findMany({
    where: { OR: [{ id: loginId }, { loginUserId: loginId }], active: true, role: { in: ["ADMIN", "STAFF"] } },
    select: { id: true, companyId: true },
  });
  const companies = await systemDb.company.findMany({
    where: { id: { in: seats.map((s) => s.companyId) }, NOT: { station: { status: "PAUSED" } } },
    select: { id: true, name: true },
  });
  const nameOf = new Map(companies.map((c) => [c.id, c.name]));
  return seats
    .filter((s) => nameOf.has(s.companyId))
    .map((s) => ({ seatId: s.id, companyId: s.companyId, name: nameOf.get(s.companyId)!, current: s.id === currentSeatId }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * For the Station's Builders list: each company's owners' other companies (each billed on its own).
 * Map of companyId → the other companies' names.
 */
export async function linkedCompanies(): Promise<Map<string, string[]>> {
  const seats = await systemDb.user.findMany({ where: { loginUserId: { not: null }, role: "ADMIN" }, select: { companyId: true, loginUserId: true } });
  if (!seats.length) return new Map();
  const mains = await systemDb.user.findMany({ where: { id: { in: [...new Set(seats.map((s) => s.loginUserId!))] } }, select: { id: true, companyId: true, role: true } });
  // Each sign-in's admin companies.
  const byLogin = new Map<string, Set<string>>();
  const add = (login: string, companyId: string) => byLogin.set(login, (byLogin.get(login) ?? new Set()).add(companyId));
  for (const m of mains) if (m.role === "ADMIN") add(m.id, m.companyId);
  for (const s of seats) add(s.loginUserId!, s.companyId);
  const ids = [...new Set([...byLogin.values()].flatMap((s) => [...s]))];
  const names = new Map((await systemDb.company.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const out = new Map<string, Set<string>>();
  for (const group of byLogin.values()) {
    if (group.size < 2) continue;
    for (const id of group) for (const other of group) if (other !== id) out.set(id, (out.get(id) ?? new Set()).add(names.get(other) ?? "(no name)"));
  }
  return new Map([...out].map(([k, v]) => [k, [...v].sort()]));
}
