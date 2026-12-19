"use server";

import { randomBytes } from "crypto";
import { guessCostType } from "@/lib/estimate-sheet";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db, systemDb } from "@/lib/db";
import { createSession, hashPassword, requireAdmin, requireStaff } from "@/lib/auth";
import { myCompanies } from "@/lib/companies";
import { runAsCompany } from "@/lib/tenant";
import { stationLog } from "@/lib/station-auth";
import { STARTER_COST_CODES } from "@/lib/starter-cost-codes";
import { addStarterLumber } from "@/lib/starter-lumber";
import { addSampleJob } from "@/lib/sample-job";
import { logActivity } from "@/lib/activity";
import { termsAcceptance } from "@/lib/terms";

export type AddCompanyState = { error?: string } | undefined;

/**
 * Add a company: a new builder company with this person as its admin, signed in with the same email and
 * password (companies.ts). It starts like a sign-up — the same starter choices and the Getting started
 * checklist — and is billed on its own.
 */
export async function addCompany(_prev: AddCompanyState, fd: FormData): Promise<AddCompanyState> {
  const me = await requireAdmin();
  const companyName = String(fd.get("companyName") ?? "").trim().slice(0, 120);
  if (!companyName) return { error: "Enter the company name." };
  if (fd.get("terms") !== "on") return { error: "Select the check box to agree to the Terms of Service and Privacy Policy." };
  const mine = await myCompanies(me.loginId, me.id);
  if (mine.some((c) => c.name.toLowerCase() === companyName.toLowerCase())) return { error: `You already have a company named ${companyName}.` };
  if (mine.length >= 10) return { error: "You can have up to 10 companies. Contact The Builder Station to add more." };
  const starter = fd.get("starter") === "standard";
  const starterLumber = fd.get("starterLumber") === "on";
  const sampleJob = fd.get("sampleJob") === "on";

  const from = await systemDb.company.findUnique({ where: { id: me.companyId }, select: { name: true } });
  // A new company starts with no automatic emails: each is its choice (notify-rules.ts).
  const company = await systemDb.company.create({ data: { name: companyName, notifyRules: "{}" } });
  const seat = await runAsCompany(company.id, async () => {
    // Its own row in the new company; the sign-in itself stays on the main login, so this password is never used.
    const u = await db.user.create({
      data: {
        email: me.email,
        name: me.name,
        passwordHash: await hashPassword(randomBytes(24).toString("hex")),
        role: "ADMIN",
        emailVerifiedAt: new Date(),
        passwordChangedAt: new Date(),
        loginUserId: me.loginId,
        ...termsAcceptance(),
      },
    });
    if (starter) await db.costCode.createMany({ data: STARTER_COST_CODES.map((c, i) => ({ code: c.code, name: c.name, division: c.division, costType: guessCostType(c.name), sortOrder: i })) });
    if (starterLumber) await addStarterLumber();
    if (sampleJob) await addSampleJob(u.id);
    await logActivity({ userId: u.id, type: "company.created", description: `${me.name} created ${companyName}` });
    return u;
  });
  await stationLog(null, "builder.signed-up", `${companyName} added by ${me.name} (${me.email}), who also owns ${from?.name ?? "another company"}; billed separately`, company.id);
  await createSession(me.loginId, seat.id);
  redirect("/dashboard?welcome=1");
}

/** A page in this app (never another site), as sent from the browser. */
function cleanSpot(raw: unknown): string | null {
  const spot = typeof raw === "string" ? raw : "";
  if (!spot.startsWith("/") || spot.startsWith("//") || spot.includes("\\") || spot.length > 500) return null;
  if (/^\/(login|logout|companies\/new|accept-terms|invite)\b/.test(spot)) return null;
  return spot;
}

/** The same page without one company's records in it: no ids in the path, no query. */
function samePageElsewhere(spot: string): string | null {
  const path = spot.split(/[?#]/)[0];
  return path.split("/").some((part) => /^c[a-z0-9]{20,}$/.test(part)) ? null : path;
}

const spotCookie = (companyId: string) => `bs_spot_${companyId}`;

/**
 * Switch company: work in another company of theirs, without signing in again. Saves their spot:
 * the page they leave is kept for this company, and they land where they last were in the other one
 * (first time there: the same page, unless it's one of this company's jobs or records; then the dashboard).
 */
export async function switchCompany(fd: FormData) {
  const me = await requireStaff();
  const seatId = String(fd.get("seat") ?? "");
  const target = (await myCompanies(me.loginId, me.id)).find((c) => c.seatId === seatId);
  if (!target || target.current) redirect("/dashboard");
  const store = await cookies();
  const leaving = cleanSpot(fd.get("spot"));
  const back = cleanSpot(store.get(spotCookie(target.companyId))?.value);
  const landing = back ?? (leaving ? samePageElsewhere(leaving) : null) ?? "/dashboard";
  // A company that requires two-step sign-in: set it up first (it's on the sign-in, so it then covers every company).
  const [company, login] = await Promise.all([
    systemDb.company.findUnique({ where: { id: target.companyId }, select: { requireTwoStep: true } }),
    systemDb.user.findUnique({ where: { id: me.loginId }, select: { totpEnabledAt: true } }),
  ]);
  if (company?.requireTwoStep && !login?.totpEnabledAt) redirect("/account?setup=1&twostep=required");
  if (leaving) {
    store.set(spotCookie(me.companyId), leaving, { path: "/", maxAge: 60 * 60 * 24 * 90, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  }
  await createSession(me.loginId, target.seatId);
  redirect(landing);
}
