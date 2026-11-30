/**
 * The Terms of Service everyone accepts (src/app/site/terms). Each user's accepted version and time
 * are kept on their login (User.termsVersion / termsAcceptedAt — Terms § 1.1).
 *
 * A MATERIAL change to the Terms: give 30 days' notice first (§ 18.1), then change TERMS_VERSION —
 * everyone is asked to accept again at their next page (/accept-terms) and can't go on until they do.
 * A small fix (a typo) changes only TERMS_UPDATED.
 */
export const TERMS_VERSION = "2026-11-23";
export const TERMS_UPDATED = "November 23, 2026";

/** Up to date with the Terms. */
export function acceptedTerms(version: string | null | undefined) {
  return version === TERMS_VERSION;
}

/** What gets saved on a login when its person accepts (sign-up, invitation, or the accept page). */
export function termsAcceptance(now = new Date()) {
  return { termsVersion: TERMS_VERSION, termsAcceptedAt: now };
}
