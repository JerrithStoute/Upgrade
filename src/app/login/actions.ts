"use server";

import { redirect } from "next/navigation";
import { systemDb } from "@/lib/db";
import { hashPassword, upgradePasswordHash, verifyPassword } from "@/lib/auth";
import { afterFirstStep } from "@/lib/two-step";
import { clearFailures, failures, recordFailure, retryAfter } from "@/lib/rate-limit";
import { passedRobotCheck, robotCheckKey, ROBOT_CHECK_FAILED } from "@/lib/turnstile";
import { clientIp, logSecurity } from "@/lib/security-log";
import { PAUSED_MESSAGE } from "@/lib/builder-status";

export type LoginState = { error?: string; unconfirmed?: string; check?: boolean } | undefined;

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES_PER_EMAIL = 5;
const MAX_FAILURES_PER_IP = 20;
/** After this many wrong tries, the "I'm not a robot" check is added. */
const CHECK_AFTER = 2;

/** Roles that can sign in today. SUB is excluded until there is a subcontractor portal. */
const LOGIN_ROLES = ["ADMIN", "STAFF", "CLIENT", "VENDOR"];

// Compared against when the email doesn't exist, so a miss takes as long as a wrong password.
let dummyHash: Promise<string> | null = null;
function getDummyHash() {
  dummyHash ??= hashPassword("not-a-real-password");
  return dummyHash;
}

function tooMany(seconds: number): LoginState {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return { error: `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` };
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "");

  if (!email || !password) return { error: "Enter your email and password." };

  const emailKey = `login:email:${email}`;
  const ipKey = `login:ip:${await clientIp()}`;
  const wait = Math.max(await retryAfter(emailKey, MAX_FAILURES_PER_EMAIL), await retryAfter(ipKey, MAX_FAILURES_PER_IP));
  if (wait > 0) return tooMany(wait);
  const needsCheck = async () => !!robotCheckKey() && Math.max(await failures(emailKey), await failures(ipKey)) >= CHECK_AFTER;
  if ((await needsCheck()) && !(await passedRobotCheck(formData))) return { error: ROBOT_CHECK_FAILED, check: true };

  // One main login per email, whatever companies it works in (companies.ts); signing in comes before knowing the company.
  const user = await systemDb.user.findFirst({ where: { email, loginUserId: null } });
  const passwordOk = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  // Active here, or in another company of theirs (that's the one they'll land in).
  const active = !!user && (user.active || (await systemDb.user.count({ where: { loginUserId: user.id, active: true } })) > 0);
  if (!user || !active || !passwordOk) {
    await recordFailure(emailKey, WINDOW_MS);
    await recordFailure(ipKey, WINDOW_MS);
    if (user && active) await logSecurity(user, "failed", "entered a wrong password");
    return { error: "Invalid email or password.", check: await needsCheck() };
  }

  if (!LOGIN_ROLES.includes(user.role)) {
    return { error: "Subcontractor sign-in isn't available yet. Contact your project manager." };
  }

  await clearFailures(emailKey);
  if ((await systemDb.stationBuilder.findUnique({ where: { companyId: user.companyId }, select: { status: true } }))?.status === "PAUSED") return { error: PAUSED_MESSAGE };
  await upgradePasswordHash(user.id, password, user.passwordHash);
  if (!user.emailVerifiedAt) return { error: `Confirm your email address first. A confirmation link was sent to ${user.email} when you signed up.`, unconfirmed: user.email };
  // Signed in now — or on to the authenticator code, when they use one.
  redirect(await afterFirstStep(user.id, next));
}
