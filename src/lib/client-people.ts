/**
 * A client is a household: its main contact (the client's own name, email, phone, portal login) and the
 * other people in it (ClientPerson). Each person can sign; a proposal or change order is the client's
 * answer once every signer has signed. Plain functions (no database) — tested in client-people.test.ts.
 */

export type ClientWithPeople = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  name?: string | null;
  role?: string | null;
  signs?: boolean;
  userId?: string | null;
  people?: { id: string; firstName: string; lastName: string; email: string | null; phone: string | null; role: string | null; signs: boolean; sort?: number; userId: string | null }[];
};

export type HouseholdPerson = {
  /** The ClientPerson's id; null = the main contact. */
  personId: string | null;
  firstName: string;
  lastName: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string | null;
  signs: boolean;
  userId: string | null;
};

const full = (f: string, l: string) => `${f} ${l}`.replace(/\s+/g, " ").trim();

/** Everyone in the household: the main contact first, then the others in their order. */
export function peopleOf(c: ClientWithPeople): HouseholdPerson[] {
  const main: HouseholdPerson = {
    personId: null,
    firstName: c.firstName,
    lastName: c.lastName,
    name: full(c.firstName, c.lastName),
    email: c.email,
    phone: c.phone,
    role: c.role ?? null,
    signs: c.signs ?? true,
    userId: c.userId ?? null,
  };
  const others = [...(c.people ?? [])]
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
    .map((p) => ({ personId: p.id, firstName: p.firstName, lastName: p.lastName, name: full(p.firstName, p.lastName), email: p.email, phone: p.phone, role: p.role, signs: p.signs, userId: p.userId }));
  return [main, ...others];
}

/** Who signs proposals and change orders. Nobody checked = the main contact (someone always signs). */
export function signersOf(c: ClientWithPeople): HouseholdPerson[] {
  const all = peopleOf(c);
  const signing = all.filter((p) => p.signs);
  return signing.length ? signing : [all[0]];
}

/**
 * What the client is called: the name typed for the household, else made from the people who sign (a lender
 * or attorney isn't part of the name) —
 * "Floyd Jordan"; "Floyd and Charlee Jordan" (one last name); "Floyd Jordan and Ted Geller";
 * "Jordan, Geller and Wells" (three); "Floyd Jordan + 3 others" (four or more).
 */
export function householdName(c: ClientWithPeople): string {
  const typed = c.name?.trim();
  if (typed) return typed;
  const all = signersOf(c);
  if (all.length === 1) return all[0].name;
  const lasts = [...new Set(all.map((p) => p.lastName.trim()))];
  if (all.length <= 3 && lasts.length === 1) {
    const firsts = all.map((p) => p.firstName.trim());
    return `${firsts.slice(0, -1).join(", ")} and ${firsts[firsts.length - 1]} ${lasts[0]}`;
  }
  if (all.length === 2) return `${all[0].name} and ${all[1].name}`;
  if (all.length === 3) return `${lasts.slice(0, -1).join(", ")} and ${lasts[lasts.length - 1]}`;
  return `${all[0].name} + ${all.length - 1} others`;
}

/** Every email in the household, once each (lower case). */
export function householdEmails(c: ClientWithPeople): string[] {
  return [...new Set(peopleOf(c).map((p) => (p.email ?? "").trim().toLowerCase()).filter(Boolean))];
}

/** Which household person a portal login is: the main contact (null) or one of the others. */
export function personForUser(c: ClientWithPeople, userId: string): HouseholdPerson | null {
  return peopleOf(c).find((p) => p.userId === userId) ?? null;
}

export type SignatureRow = { personId: string | null; typed: string; signedAt: Date };

/**
 * Each signer's line: their signature if they've signed. `done` when every signer has — the client's answer.
 * A person who signed but is no longer a signer still counts for nothing (and isn't listed).
 */
export function signatureLines(c: ClientWithPeople, sigs: SignatureRow[]) {
  const lines = signersOf(c).map((p) => ({ person: p, signature: sigs.find((s) => s.personId === p.personId) ?? null }));
  return { lines, done: lines.every((l) => !!l.signature), waiting: lines.filter((l) => !l.signature).map((l) => l.person) };
}

/** "Floyd Jordan", "Floyd Jordan and Charlee Jordan", "A, B and C". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
