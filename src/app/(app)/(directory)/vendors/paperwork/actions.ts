"use server";

import { friendly } from "@/lib/friendly-action";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireEdit } from "@/lib/auth";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { deleteUpload } from "@/lib/uploads";
import { paperTypes } from "@/lib/paperwork-server";
import { readWho } from "@/lib/paperwork";
import { str } from "@/lib/utils";

const PATH = "/vendors/paperwork";
const MAX_TYPES = 20;

function done(note: string) {
  revalidatePath("/vendors", "layout");
  revalidatePath("/dashboard");
  redirect(`${PATH}?saved=${encodeURIComponent(note)}`);
}

const cleanName = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 60);

/** A kind of paper of your own (Contractor agreement, Business license…), or an insurance coverage to track. */
export const addPaperType = friendly(async function addPaperType(fd: FormData) {
  const user = await requireEdit("lists");
  const name = cleanName(str(fd, "name"));
  if (!name) throw new Error("Enter a name (for example, Contractor agreement or Business license).");
  const types = await paperTypes();
  const had = types.find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (had) throw new Error(`${had.name} already exists.`);
  if (types.length >= MAX_TYPES) throw new Error(`The limit of ${MAX_TYPES} paperwork types has been reached. Remove one first.`);
  const coverage = str(fd, "coverage") === "1";
  await db.paperworkType.create({
    data: {
      name,
      kind: coverage ? "INSURANCE" : null,
      expires: coverage || str(fd, "expires") === "on",
      usual: str(fd, "usual") === "on",
      sortOrder: Math.max(0, ...types.filter((t) => (coverage ? t.kind === "INSURANCE" : t.kind !== "INSURANCE")).map((t) => t.sortOrder)) + 1,
    },
  });
  await logActivity({ userId: user.id, type: "vendor.paperwork", description: `Paperwork kind added: ${name}` });
  done(`${name} added`);
});

/** A kind's name, whether it expires, and whether new vendors start needing it. */
export const savePaperType = friendly(async function savePaperType(fd: FormData) {
  await requireEdit("lists");
  const types = await paperTypes();
  const type = types.find((t) => t.id === str(fd, "id"));
  if (!type) throw new Error("This paperwork type no longer exists. Reload the page.");
  const name = cleanName(str(fd, "name")) || type.name;
  const clash = types.find((t) => t.id !== type.id && t.name.toLowerCase() === name.toLowerCase());
  if (clash) throw new Error(`${clash.name} already exists.`);
  await db.paperworkType.update({
    where: { id: type.id },
    // Insurance always expires; a W-9 never does.
    data: { name, usual: str(fd, "usual") === "on", expires: type.kind === "INSURANCE" ? true : type.kind === "W9" ? false : str(fd, "expires") === "on" },
  });
  done(`${name} saved`);
});

/** Takes one of your own kinds off — with the files vendors had on it. */
export const deletePaperType = friendly(async function deletePaperType(fd: FormData) {
  const user = await requireEdit("lists");
  const type = await db.paperworkType.findUnique({ where: { id: str(fd, "id") }, include: { docs: { select: { storagePath: true } } } });
  if (!type) return done("Removed");
  if (type.kind === "W9") throw new Error(`${type.name} is built in and can't be removed. Untick "New vendors need it" instead, and untick it on any vendor that doesn't need it.`);
  await db.paperworkType.delete({ where: { id: type.id } });
  // (A certificate still on another line stays.)
  for (const d of type.docs) if (d.storagePath && !(await db.vendorDoc.count({ where: { storagePath: d.storagePath } }))) await deleteUpload(d.storagePath);
  await logActivity({ userId: user.id, type: "vendor.paperwork", description: `Paperwork kind removed: ${type.name}` });
  done(`${type.name} removed`);
});

/** Who handles subs' paperwork — shown with each line on the dashboard. */
export const setPaperworkOwner = friendly(async function setPaperworkOwner(fd: FormData) {
  await requireEdit("lists");
  const who = readWho(JSON.stringify(fd.getAll("to").map(String))).filter((w) => !w.startsWith("role:"));
  const company = await db.company.findFirst({ select: { id: true } });
  if (company) await db.company.update({ where: { id: company.id }, data: { paperworkOwner: JSON.stringify(who) } });
  done("Paperwork contacts saved.");
});
