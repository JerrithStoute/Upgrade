"use server";

import { friendly } from "@/lib/friendly-action";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireEdit } from "@/lib/auth";
import { sendResetEmail } from "@/lib/account";
import { cancelInvite, invite, resendInvite } from "@/lib/invites";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { str, strOrNull } from "@/lib/utils";

function readClientFields(fd: FormData) {
  const firstName = str(fd, "firstName");
  const lastName = str(fd, "lastName");
  if (!firstName || !lastName) throw new Error("First and last name are required.");
  return {
    firstName,
    lastName,
    company: strOrNull(fd, "company"),
    email: strOrNull(fd, "email")?.toLowerCase() ?? null,
    phone: strOrNull(fd, "phone"),
    address: strOrNull(fd, "address"),
    city: strOrNull(fd, "city"),
    state: strOrNull(fd, "state"),
    zip: strOrNull(fd, "zip"),
    source: strOrNull(fd, "source"),
    notes: strOrNull(fd, "notes"),
  };
}

/** The household's shared info (its name: saveClientName; its people one by one: savePerson). */
function readHouseholdFields(fd: FormData) {
  return {
    company: strOrNull(fd, "company"),
    address: strOrNull(fd, "address"),
    city: strOrNull(fd, "city"),
    state: strOrNull(fd, "state"),
    zip: strOrNull(fd, "zip"),
    source: strOrNull(fd, "source"),
    notes: strOrNull(fd, "notes"),
  };
}

/** A client shows on its page and on each of its jobs' Client tab. */
function revalidateClient(id: string) {
  revalidatePath("/clients");
  revalidatePath(`/clients/${id}`);
  revalidatePath("/projects/[id]", "layout");
}

export const createClient = friendly(async function createClient(formData: FormData) {
  const user = await requireEdit("leads");
  const data = readClientFields(formData);
  const client = await db.client.create({ data });
  await logActivity({
    userId: user.id,
    type: "client.created",
    description: `Added client ${client.firstName} ${client.lastName}`,
  });
  revalidatePath("/clients");
  redirect(`/clients/${client.id}`);
});

type Result = { ok: true } | { ok: false; error: string };

/** Info edited in place on the client's page: saved, and you stay there. */
export async function saveClientInfo(fd: FormData): Promise<Result> {
  try {
    await requireEdit("leads");
    const id = str(fd, "id");
    if (!(await db.client.findUnique({ where: { id }, select: { id: true } }))) throw new Error("Client not found");
    await db.client.update({ where: { id }, data: readHouseholdFields(fd) });
    revalidateClient(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Changes could not be saved. Please try again." };
  }
}

export const deleteClient = friendly(async function deleteClient(formData: FormData) {
  const user = await requireEdit("leads");
  const id = str(formData, "id");
  const existing = await db.client.findUnique({ where: { id }, include: { _count: { select: { projects: true } } } });
  if (!existing) throw new Error("Client not found.");
  if (existing._count.projects > 0) throw new Error("This client has jobs, so they can't be deleted.");
  await db.client.delete({ where: { id } });
  if (existing.userId) await db.user.delete({ where: { id: existing.userId } }).catch(() => undefined);
  await logActivity({
    userId: user.id,
    type: "client.deleted",
    description: `Deleted client ${existing.firstName} ${existing.lastName}`,
  });
  revalidatePath("/clients");
  redirect("/clients");
});

/**
 * One person in the household, edited (or added) right on their card: the main contact ("main") is the client's own
 * name, email and phone; anyone else is a ClientPerson ("new" adds one).
 */
export async function savePerson(fd: FormData): Promise<Result> {
  try {
    const user = await requireEdit("leads");
    const clientId = str(fd, "clientId");
    const key = str(fd, "key");
    const client = await db.client.findUnique({ where: { id: clientId }, select: { id: true, _count: { select: { people: true } } } });
    if (!client) throw new Error("Client not found");
    const firstName = str(fd, "firstName").slice(0, 80);
    const lastName = str(fd, "lastName").slice(0, 80);
    if (!firstName || !lastName) throw new Error("Enter a first and last name.");
    const email = strOrNull(fd, "email")?.toLowerCase() ?? null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    const data = { firstName, lastName, email, phone: strOrNull(fd, "phone"), role: strOrNull(fd, "role")?.slice(0, 60) ?? null, signs: fd.get("signs") === "on" };
    // The same person twice on one client (added twice by mistake): refused, so they never get two signature lines.
    const same = (f: string, l: string) => `${f} ${l}`.replace(/\s+/g, " ").trim().toLowerCase() === `${firstName} ${lastName}`.replace(/\s+/g, " ").trim().toLowerCase();
    const others = await db.client.findUnique({ where: { id: clientId }, select: { firstName: true, lastName: true, people: { select: { id: true, firstName: true, lastName: true } } } });
    if (others && ((key !== "main" && same(others.firstName, others.lastName)) || others.people.some((p) => p.id !== key && same(p.firstName, p.lastName))))
      throw new Error(`${firstName} ${lastName} is already on this client.`);
    if (key === "main") await db.client.update({ where: { id: clientId }, data });
    else if (key === "new") {
      await db.clientPerson.create({ data: { ...data, clientId, sort: client._count.people + 1 } });
      await logActivity({ userId: user.id, type: "client.person_added", description: `Added ${firstName} ${lastName} to a client` });
    } else {
      const { count } = await db.clientPerson.updateMany({ where: { id: key, clientId }, data });
      if (!count) throw new Error("That person is no longer on this client.");
    }
    revalidateClient(clientId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Changes could not be saved. Please try again." };
  }
}

/**
 * Takes someone off the household: their portal sign-in goes too; signatures they gave stay theirs. The main
 * contact can go once someone else is on the client — the next person becomes the main contact (their email,
 * phone and sign-in come with them).
 */
export async function removePerson(fd: FormData): Promise<Result> {
  try {
    const user = await requireEdit("leads");
    const clientId = str(fd, "clientId");
    const key = str(fd, "key");
    if (key === "main") {
      const client = await db.client.findUnique({ where: { id: clientId }, include: { people: { orderBy: { sort: "asc" }, take: 1 } } });
      if (!client) throw new Error("Client not found");
      const next = client.people[0];
      if (!next) throw new Error("Add someone else first: a client always has a main contact.");
      // Signatures on this client's papers: the old main contact's stay theirs (never the new one's), the new one's become the main contact's.
      const onThisClient = { OR: [{ estimate: { project: { clientId } } }, { changeOrder: { project: { clientId } } }] };
      await db.clientSignature.updateMany({ where: { personId: null, ...onThisClient }, data: { personId: `removed-${client.id}-${Date.now()}` } });
      await db.clientSignature.updateMany({ where: { personId: next.id }, data: { personId: null } });
      const oldLogin = client.userId;
      await db.clientPerson.delete({ where: { id: next.id } });
      await db.client.update({
        where: { id: clientId },
        data: { firstName: next.firstName, lastName: next.lastName, email: next.email, phone: next.phone, role: next.role, signs: next.signs, userId: next.userId },
      });
      if (oldLogin) await db.user.delete({ where: { id: oldLogin } }).catch(() => undefined);
      // Their invitation (if one was waiting) is now the main contact's.
      await db.invite.updateMany({ where: { clientId, personId: next.id, acceptedAt: null }, data: { personId: null } });
      await logActivity({ userId: user.id, type: "client.person_removed", description: `Removed ${client.firstName} ${client.lastName} from a client; ${next.firstName} ${next.lastName} is now the main contact` });
    } else {
      const person = await db.clientPerson.findFirst({ where: { id: key, clientId } });
      if (!person) throw new Error("That person is no longer on this client.");
      await db.clientPerson.delete({ where: { id: person.id } });
      if (person.userId) await db.user.delete({ where: { id: person.userId } }).catch(() => undefined);
      await logActivity({ userId: user.id, type: "client.person_removed", description: `Removed ${person.firstName} ${person.lastName} from a client` });
    }
    revalidateClient(clientId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Changes could not be saved. Please try again." };
  }
}

/** The client's name, edited at the top of its page: blank = made from the people who sign (client-people.ts). */
export async function saveClientName(fd: FormData): Promise<Result> {
  try {
    await requireEdit("leads");
    const id = str(fd, "id");
    const { count } = await db.client.updateMany({ where: { id }, data: { name: strOrNull(fd, "name")?.slice(0, 120) ?? null } });
    if (!count) throw new Error("Client not found");
    revalidateClient(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Changes could not be saved. Please try again." };
  }
}

/** The main contact (no personId) or someone else in the household: who they are and their sign-in. */
async function personOf(fd: FormData) {
  const id = str(fd, "id");
  const personId = strOrNull(fd, "personId");
  const client = await db.client.findUnique({ where: { id }, include: { user: true } });
  if (!client) throw new Error("Client not found.");
  if (!personId) return { id, client, personId: null, name: `${client.firstName} ${client.lastName}`.trim(), email: client.email, user: client.user };
  const p = await db.clientPerson.findFirst({ where: { id: personId, clientId: id }, include: { user: true } });
  if (!p) throw new Error("That person is no longer on this client.");
  return { id, client, personId, name: `${p.firstName} ${p.lastName}`.trim(), email: p.email, user: p.user };
}

/** Back to where the button was: the client's page, or a job's Client tab. */
const backTo = (fd: FormData, id: string) => {
  const back = strOrNull(fd, "back");
  return back && /^\/projects\/[\w-]+\/client$/.test(back) ? back : `/clients/${id}`;
};

/** Invites the client to their portal: an email with a link to choose their own password. */
export const grantPortalAccess = friendly(async function grantPortalAccess(formData: FormData) {
  const user = await requireEdit("leads");
  const who = await personOf(formData);
  if (who.user) throw new Error(`${who.name} already has portal access.`);
  const row = await invite({ kind: "CLIENT", email: str(formData, "email"), name: who.name, clientId: who.id, personId: who.personId }, user);
  if (!who.email) {
    if (who.personId) await db.clientPerson.update({ where: { id: who.personId }, data: { email: row.email } });
    else await db.client.update({ where: { id: who.id }, data: { email: row.email } });
  }
  await logActivity({ userId: user.id, type: "client.portal_invited", description: `Invited ${who.name} to the client portal (${row.email})` });
  revalidateClient(who.id);
});

export const resendPortalInvite = friendly(async function resendPortalInvite(formData: FormData) {
  const user = await requireEdit("leads");
  await resendInvite(str(formData, "inviteId"), user);
  revalidateClient(str(formData, "id"));
});

export const cancelPortalInvite = friendly(async function cancelPortalInvite(formData: FormData) {
  await requireEdit("leads");
  await cancelInvite(str(formData, "inviteId"));
  revalidateClient(str(formData, "id"));
});

/** Emails the client person a link to choose a new password (nobody types one for them). */
export const resetPortalPassword = friendly(async function resetPortalPassword(formData: FormData) {
  await requireEdit("leads");
  const who = await personOf(formData);
  if (!who.user) throw new Error(`${who.name} does not have portal access.`);
  await sendResetEmail(who.user);
  revalidateClient(who.id);
  redirect(`${backTo(formData, who.id)}?reset=${encodeURIComponent(who.user.email)}`);
});

export const revokePortalAccess = friendly(async function revokePortalAccess(formData: FormData) {
  const user = await requireEdit("leads");
  const who = await personOf(formData);
  if (!who.user) throw new Error(`${who.name} does not have portal access.`);
  await db.user.delete({ where: { id: who.user.id } });
  await logActivity({
    userId: user.id,
    type: "client.portal_revoked",
    description: `Revoked portal access for ${who.name}`,
  });
  revalidateClient(who.id);
});

/**
 * "+ New client…" on the job form: saved and picked without leaving the job you're making. A name and phone or
 * email is enough; the rest can be filled in on their page later.
 */
export async function quickClient(input: { firstName: string; lastName: string; phone?: string; email?: string; address?: string }) {
  const user = await requireEdit("leads");
  const firstName = (input.firstName ?? "").trim().slice(0, 80);
  const lastName = (input.lastName ?? "").trim().slice(0, 80);
  if (!firstName || !lastName) return { ok: false as const, error: "Enter a first and last name." };
  const email = (input.email ?? "").trim().toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false as const, error: "Enter a valid email address." };
  const client = await db.client.create({
    data: { firstName, lastName, email: email || null, phone: input.phone?.trim().slice(0, 60) || null, address: input.address?.trim().slice(0, 200) || null },
  });
  await logActivity({ userId: user.id, type: "client.created", description: `Added client ${client.firstName} ${client.lastName}` });
  revalidatePath("/clients");
  return { ok: true as const, option: { id: client.id, label: `${client.firstName} ${client.lastName}` } };
}
