import "server-only";
import { headers } from "next/headers";
import { db } from "./db";
import { joinNames, personForUser, signatureLines, signersOf, type ClientWithPeople } from "./client-people";
import { clientIp } from "./client-ip";

/**
 * A client person signing a proposal or change order in their portal. Every signer in the household signs
 * (client-people.ts): each signature is kept with when and from where (ClientSignature), and the client's
 * answer is in once the last one signs.
 */

export type SignTarget = { estimateId: string } | { changeOrderId: string };

const where = (t: SignTarget) => ("estimateId" in t ? { estimateId: t.estimateId } : { changeOrderId: t.changeOrderId });

/** The household with its people — enough to know who signs. */
export function loadHousehold(clientId: string) {
  return db.client.findUnique({ where: { id: clientId }, include: { people: { orderBy: { sort: "asc" } } } });
}

/** The signatures on a proposal or change order, oldest first. */
export function signaturesOn(t: SignTarget) {
  return db.clientSignature.findMany({ where: where(t), orderBy: { signedAt: "asc" } });
}

/** Where the signature came from: the IP address (client-ip.ts — one that can't be faked) and the browser. */
async function origin() {
  const h = await headers();
  return { ip: clientIp(h), userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}

/**
 * Records this person's signature. Throws if they don't sign for the household or already signed.
 * Returns whether every signer has now signed, who's still to, and every typed name so far.
 */
export async function addSignature(t: SignTarget, clientId: string, userId: string, typed: string) {
  const client = await loadHousehold(clientId);
  if (!client) throw new Error("Client not found");
  const me = personForUser(client as ClientWithPeople, userId);
  if (!me) throw new Error("Your sign-in isn't one of this client's people.");
  const signers = signersOf(client as ClientWithPeople);
  if (!signers.some((s) => s.personId === me.personId)) throw new Error(`${joinNames(signers.map((s) => s.name))} sign${signers.length === 1 ? "s" : ""} this, not you.`);
  const before = await signaturesOn(t);
  if (before.some((s) => s.personId === me.personId)) throw new Error("You've already signed this.");
  await db.clientSignature.create({ data: { ...where(t), personId: me.personId, signerName: me.name, typed: typed.slice(0, 120), userId, ...(await origin()) } });
  const after = await signaturesOn(t);
  const r = signatureLines(client as ClientWithPeople, after);
  return { ...r, me, typedNames: joinNames(r.lines.flatMap((l) => (l.signature ? [l.signature.typed] : []))) };
}

/** A fresh send: any signatures from before don't count (it may have changed). */
export async function clearSignatures(t: SignTarget) {
  await db.clientSignature.deleteMany({ where: where(t) });
  // The builder signs after the client: sent fresh, theirs goes too.
  const builder = { builderSignedBy: null, builderSignedAt: null, builderSignerId: null };
  if ("estimateId" in t) await db.estimate.updateMany({ where: { id: t.estimateId }, data: builder });
  else await db.changeOrder.updateMany({ where: { id: t.changeOrderId }, data: builder });
}

/**
 * Where this portal sign-in stands on a proposal or change order: whether they still sign it, their own
 * signature if they have, and who else is still to sign. (Client view — you looking — counts as the main contact.)
 */
export async function mySigning(t: SignTarget, clientId: string, userId: string, preview = false) {
  const client = await loadHousehold(clientId);
  const sigs = await signaturesOn(t);
  if (!client) return { canSign: false, mine: null, waiting: [] as string[], signers: [] as string[] };
  const c = client as ClientWithPeople;
  const me = personForUser(c, userId) ?? (preview ? { personId: null } : null);
  const signers = signersOf(c);
  const { waiting } = signatureLines(c, sigs);
  const mine = me ? (sigs.find((s) => s.personId === me.personId) ?? null) : null;
  const isSigner = !!me && signers.some((s) => s.personId === me.personId);
  return {
    canSign: isSigner && !mine,
    mine,
    waiting: waiting.filter((p) => !me || p.personId !== me.personId).map((p) => p.name),
    signers: signers.map((s) => s.name),
  };
}
