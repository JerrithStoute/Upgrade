/**
 * The visitor's internet (IP) address, from a request's headers — one way everywhere (sign-in limits, the security
 * log, e-signatures, website requests).
 *
 * Online, Cloudflare sits in front of Render (the response says "Server: cloudflare"). Cloudflare sets
 * CF-Connecting-IP to the address that actually connected and overwrites any value a visitor sends, so it can't be
 * faked. X-Forwarded-For can: its first entry is whatever the visitor's own request claimed, so only its last entry
 * (added by the proxy that received the request) is used, as a fallback.
 */
export function clientIp(h: { get(name: string): string | null }): string | null {
  const cf = h.get("cf-connecting-ip")?.trim();
  if (cf) return cf.slice(0, 60);
  const chain = (h.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const last = chain[chain.length - 1] ?? h.get("x-real-ip")?.trim();
  return last ? last.slice(0, 60) : null;
}
