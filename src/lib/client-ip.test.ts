import { test } from "node:test";
import assert from "node:assert/strict";
import { clientIp } from "./client-ip";

const h = (o: Record<string, string>) => new Headers(o);

test("Cloudflare's address wins; a made-up X-Forwarded-For can't fake it", () => {
  assert.equal(clientIp(h({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4, 203.0.113.7" })), "203.0.113.7");
});

test("without Cloudflare: the last X-Forwarded-For entry (the proxy's), never the first (the visitor's claim)", () => {
  assert.equal(clientIp(h({ "x-forwarded-for": "1.2.3.4, 198.51.100.9" })), "198.51.100.9");
  assert.equal(clientIp(h({ "x-real-ip": "198.51.100.10" })), "198.51.100.10");
  assert.equal(clientIp(h({})), null);
});
