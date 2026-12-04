import "server-only";
import { db } from "./db";
import { openInvites } from "./invites";
import { householdName } from "./client-people";
import type { PersonCardValues } from "@/components/clients/client-people";

const login = { select: { email: true, lastSignInAt: true } };

/** A client household for its page or a job's Client tab: its own info, its name, and a card's worth on each person. */
export async function loadHouseholdCards(clientId: string) {
  const [client, invites] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, include: { user: login, people: { orderBy: { sort: "asc" }, include: { user: login } } } }),
    openInvites({ clientId }),
  ]);
  if (!client) return null;
  const portal = (personId: string | null, user: { email: string; lastSignInAt: Date | null } | null): PersonCardValues["portal"] => {
    if (user) return { state: "on", email: user.email, lastSignInAt: user.lastSignInAt, inviteId: null, inviteExpires: null };
    const inv = invites.find((i) => (i.personId ?? null) === personId);
    return inv
      ? { state: "invited", email: inv.email, lastSignInAt: null, inviteId: inv.id, inviteExpires: inv.expiresAt }
      : { state: "none", email: null, lastSignInAt: null, inviteId: null, inviteExpires: null };
  };
  const people: PersonCardValues[] = [
    { key: "main", personId: null, firstName: client.firstName, lastName: client.lastName, email: client.email, phone: client.phone, role: client.role, signs: client.signs, portal: portal(null, client.user) },
    ...client.people.map((p) => ({ key: p.id, personId: p.id, firstName: p.firstName, lastName: p.lastName, email: p.email, phone: p.phone, role: p.role, signs: p.signs, portal: portal(p.id, p.user) })),
  ];
  return { client, people, autoName: householdName({ ...client, name: null }), name: householdName(client) };
}
