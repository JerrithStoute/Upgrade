"use server";

import { friendly } from "@/lib/friendly-action";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireEdit } from "@/lib/auth";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { resolveMaterialItem } from "@/lib/material-items";
import { assemblyFields, conditionFields } from "@/lib/takeoff-forms";
import { str, strOrNull } from "@/lib/utils";
import { z } from "zod";

const PATH = "/catalog/takeoff-templates";

function detail(templateId: string, hash = "") {
  return `${PATH}/${templateId}${hash}`;
}

async function loadTemplate(id: string) {
  const t = await db.takeoffTemplate.findUnique({ where: { id } });
  if (!t) throw new Error("Template not found");
  return t;
}

async function loadTemplateCondition(templateId: string, id: string) {
  const c = await db.takeoffTemplateCondition.findFirst({ where: { id, templateId } });
  if (!c) throw new Error("Takeoff not found");
  return c;
}

export const createTakeoffTemplate = friendly(async function createTakeoffTemplate(fd: FormData) {
  const admin = await requireEdit("lists");
  const name = str(fd, "name");
  if (!name) throw new Error("Template name is required");
  const t = await db.takeoffTemplate.create({ data: { name, description: strOrNull(fd, "description") } });
  await logActivity({ userId: admin.id, type: "takeoff_template.created", description: `Created takeoff template "${name}"` });
  revalidatePath(PATH);
  redirect(detail(t.id));
});

export const updateTakeoffTemplate = friendly(async function updateTakeoffTemplate(fd: FormData) {
  await requireEdit("lists");
  const id = str(fd, "templateId");
  await loadTemplate(id);
  const name = str(fd, "name");
  if (!name) throw new Error("Template name is required");
  await db.takeoffTemplate.update({ where: { id }, data: { name, description: strOrNull(fd, "description") } });
  revalidatePath(PATH);
  redirect(detail(id));
});

/** Jobs that used the template keep their conditions. */
export const deleteTakeoffTemplate = friendly(async function deleteTakeoffTemplate(fd: FormData) {
  const admin = await requireEdit("lists");
  const t = await loadTemplate(str(fd, "templateId"));
  await db.takeoffTemplate.delete({ where: { id: t.id } });
  await logActivity({ userId: admin.id, type: "takeoff_template.deleted", description: `Deleted takeoff template "${t.name}"` });
  revalidatePath(PATH);
  redirect(PATH);
});

// --- Conditions ------------------------------------------------------------------

export const createTemplateCondition = friendly(async function createTemplateCondition(fd: FormData) {
  await requireEdit("lists");
  const templateId = str(fd, "templateId");
  await loadTemplate(templateId);
  const data = await conditionFields(fd);
  const last = await db.takeoffTemplateCondition.findFirst({ where: { templateId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const c = await db.takeoffTemplateCondition.create({ data: { ...data, templateId, sortOrder: (last?.sortOrder ?? -1) + 1 } });
  revalidatePath(detail(templateId));
  redirect(detail(templateId, `#condition-${c.id}`));
});

export const updateTemplateCondition = friendly(async function updateTemplateCondition(fd: FormData) {
  await requireEdit("lists");
  const templateId = str(fd, "templateId");
  const existing = await loadTemplateCondition(templateId, str(fd, "id"));
  const data = await conditionFields(fd);
  await db.$transaction([
    db.takeoffTemplateCondition.update({ where: { id: existing.id }, data }),
    ...(data.type !== existing.type ? [db.takeoffTemplateItem.updateMany({ where: { conditionId: existing.id }, data: { metric: data.metric } })] : []),
  ]);
  revalidatePath(detail(templateId));
  redirect(detail(templateId, `#condition-${existing.id}`));
});

export const deleteTemplateCondition = friendly(async function deleteTemplateCondition(fd: FormData) {
  await requireEdit("lists");
  const templateId = str(fd, "templateId");
  const c = await loadTemplateCondition(templateId, str(fd, "id"));
  await db.takeoffTemplateCondition.delete({ where: { id: c.id } });
  revalidatePath(detail(templateId));
  redirect(detail(templateId));
});

// --- Assembly items ----------------------------------------------------------------

async function itemData(fd: FormData, conditionType: string) {
  const data = await assemblyFields(fd, conditionType);
  // Same as on a job: link to the Item List by name, adding new names to it.
  const { id, name } = await resolveMaterialItem(db, data);
  return { ...data, description: name, materialItemId: id };
}

export const createTemplateItem = friendly(async function createTemplateItem(fd: FormData) {
  await requireEdit("lists");
  const templateId = str(fd, "templateId");
  const c = await loadTemplateCondition(templateId, str(fd, "conditionId"));
  const data = await itemData(fd, c.type);
  const last = await db.takeoffTemplateItem.findFirst({ where: { conditionId: c.id }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  await db.takeoffTemplateItem.create({ data: { ...data, conditionId: c.id, sortOrder: (last?.sortOrder ?? -1) + 1 } });
  revalidatePath(detail(templateId));
  revalidatePath("/catalog/items");
  redirect(detail(templateId, `#condition-${c.id}`));
});

async function loadTemplateItem(templateId: string, id: string) {
  const item = await db.takeoffTemplateItem.findFirst({ where: { id, condition: { templateId } }, include: { condition: true } });
  if (!item) throw new Error("Item not found");
  return item;
}

export const updateTemplateItem = friendly(async function updateTemplateItem(fd: FormData) {
  await requireEdit("lists");
  const templateId = str(fd, "templateId");
  const item = await loadTemplateItem(templateId, str(fd, "id"));
  await db.takeoffTemplateItem.update({ where: { id: item.id }, data: await itemData(fd, item.condition.type) });
  revalidatePath(detail(templateId));
  revalidatePath("/catalog/items");
  redirect(detail(templateId, `#condition-${item.conditionId}`));
});

export const deleteTemplateItem = friendly(async function deleteTemplateItem(fd: FormData) {
  await requireEdit("lists");
  const templateId = str(fd, "templateId");
  const item = await loadTemplateItem(templateId, str(fd, "id"));
  await db.takeoffTemplateItem.delete({ where: { id: item.id } });
  revalidatePath(detail(templateId));
  redirect(detail(templateId, `#condition-${item.conditionId}`));
});

/** The template's takeoffs in a new order (dragged on the template page): every id, top to bottom. Jobs get them in it. */
export async function reorderTemplateConditions(input: { templateId: string; ids: string[] }) {
  await requireEdit("lists");
  const { templateId, ids } = z.object({ templateId: z.string(), ids: z.array(z.string()).max(2000) }).parse(input);
  await loadTemplate(templateId);
  const mine = await db.takeoffTemplateCondition.findMany({ where: { templateId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true } });
  const known = new Set(mine.map((c) => c.id));
  // Ones not in the list (added in another window meanwhile) keep their place at the end.
  const order = [...ids.filter((id) => known.has(id)), ...mine.map((c) => c.id).filter((id) => !ids.includes(id))];
  await db.$transaction(order.map((id, i) => db.takeoffTemplateCondition.update({ where: { id }, data: { sortOrder: i } })));
  revalidatePath(detail(templateId));
}
