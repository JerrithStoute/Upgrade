"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { systemDb } from "@/lib/db";
import { createSession, destroySession, hashPassword, requireUser, signOutEverywhere, verifyPassword } from "@/lib/auth";
import { passwordProblem } from "@/lib/passwords";
import { newBackupCodes } from "@/lib/totp";
import { logSecurity } from "@/lib/security-log";
import { sendSecurityNotice } from "@/lib/account";
import { isPlatformAdmin } from "@/lib/builder-invites";
import { makeSetupLink, stationLog } from "@/lib/station-auth";
import { isLang } from "@/lib/languages";

export type AccountState = { error?: string; ok?: string; codes?: string[] } | undefined;

async function checkPassword(userId: string, password: string) {
  const u = await systemDb.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
  return verifyPassword(password, u.passwordHash);
}

export async function changePassword(_prev: AccountState, fd: FormData): Promise<AccountState> {
  const me = await requireUser();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("password") ?? "");
  if (next !== String(fd.get("confirm") ?? "")) return { error: "The new passwords do not match." };
  if (!(await checkPassword(me.loginId, current))) return { error: "Your current password is incorrect." };
  const problem = passwordProblem(next, me.email);
  if (problem) return { error: problem };
  await systemDb.user.update({ where: { id: me.loginId }, data: { passwordHash: await hashPassword(next), passwordChangedAt: new Date() } });
  // Everywhere else is signed out; this browser stays signed in (in this same company).
  await signOutEverywhere(me.loginId);
  await createSession(me.loginId, me.id);
  await logSecurity(me, "password", "changed their password");
  await sendSecurityNotice(me, "password-changed");
  return { ok: "Password changed. You have been signed out on all other devices." };
}

/** The morning email (what's due today), on or off for me. */
export async function setMorningEmail(fd: FormData) {
  const me = await requireUser();
  await systemDb.user.update({ where: { id: me.id }, data: { morningEmail: fd.get("on") === "1" } });
  revalidatePath("/account");
}

/** The language I read job messages in (null = English). */
export async function setLanguage(fd: FormData) {
  const me = await requireUser();
  const v = String(fd.get("language") ?? "");
  await systemDb.user.update({ where: { id: me.id }, data: { language: isLang(v) && v !== "en" ? v : null } });
  revalidatePath("/account");
  redirect("/account?language=1");
}

export async function signOutAll() {
  const me = await requireUser();
  await signOutEverywhere(me.loginId);
  await logSecurity(me, "sign-out", "signed out everywhere");
  await destroySession();
  redirect("/login");
}

export async function turnOffTwoStep(_prev: AccountState, fd: FormData): Promise<AccountState> {
  const me = await requireUser();
  if (!(await checkPassword(me.loginId, String(fd.get("password") ?? "")))) return { error: "Your password is incorrect." };
  const company = await systemDb.company.findUnique({ where: { id: me.companyId }, select: { requireTwoStep: true } });
  if (company?.requireTwoStep && (me.role === "ADMIN" || me.role === "STAFF")) return { error: "Your company requires two-step sign-in for the team, so it cannot be turned off." };
  await systemDb.user.update({ where: { id: me.loginId }, data: { totpSecret: null, totpEnabledAt: null, backupCodes: null } });
  await logSecurity(me, "two-step", "turned off two-step sign-in");
  await sendSecurityNotice(me, "two-step-off");
  return { ok: "Two-step sign-in is turned off." };
}

export async function newCodes(_prev: AccountState, fd: FormData): Promise<AccountState> {
  const me = await requireUser();
  if (!(await checkPassword(me.loginId, String(fd.get("password") ?? "")))) return { error: "Your password is incorrect." };
  const { codes, hashes } = newBackupCodes();
  await systemDb.user.update({ where: { id: me.loginId }, data: { backupCodes: JSON.stringify(hashes) } });
  await logSecurity(me, "two-step", "made new backup codes");
  return { codes, ok: "New backup codes created. The previous codes no longer work." };
}

/**
 * The Builder Station's first owner: whoever runs it (PLATFORM_ADMIN_EMAILS), signed in here as a
 * builder, starts their own Station sign-in — before the Station has a set-up owner (again, if they stopped
 * halfway: a new link, the old password and code gone). From then on
 * Station people are added inside the Station (Team), never from a builder's account.
 */
export async function startStationOwner() {
  const me = await requireUser();
  if (!isPlatformAdmin(me.email)) redirect("/account");
  // An owner who has finished setting up signs in at the Station; one left halfway (this person) starts over.
  if (await systemDb.stationUser.count({ where: { role: "OWNER", active: true, passwordHash: { not: null }, totpEnabledAt: { not: null } } })) redirect("/station/login");
  const user = await systemDb.stationUser.upsert({
    where: { email: me.email.toLowerCase() },
    create: { email: me.email.toLowerCase(), name: me.name, role: "OWNER" },
    update: { role: "OWNER", active: true, passwordHash: null, totpSecret: null, totpEnabledAt: null, backupCodes: null, sessionVersion: { increment: 1 } },
  });
  await stationLog(user.id, "owner.created", `${user.name} became The Builder Station's owner`);
  redirect(`/station/setup?t=${await makeSetupLink(user.id, user.sessionVersion)}`);
}
