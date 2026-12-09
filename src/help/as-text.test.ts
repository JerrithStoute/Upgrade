import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { HelpArticle } from "./types";
import { ARTICLES } from "./index";
import { manualText, pageFor } from "./as-text";

const art = (pages: string[]): HelpArticle => ({ slug: "x", title: "X", group: "Jobs", area: null, pages, what: "", how: [], sections: [] });

describe("help bot manual text", () => {
  it("has every article, plain (no ** marks)", () => {
    const t = manualText(ARTICLES);
    for (const a of ARTICLES) assert.ok(t.includes(`=== ARTICLE ${a.slug}:`), a.slug);
    assert.ok(!t.includes("**"));
  });
  it("is the same every time (so the AI service can reuse it)", () => {
    assert.equal(manualText(ARTICLES), manualText(ARTICLES));
  });
});

describe("Go to address for an article", () => {
  it("fills the job from the page you're on", () => {
    assert.equal(pageFor(art(["/projects/*/change-orders"]), "/projects/abc/budget"), "/projects/abc/change-orders");
  });
  it("takes a fixed address as is", () => {
    assert.equal(pageFor(art(["/settings/invoices"]), "/dashboard"), "/settings/invoices");
  });
  it("never guesses a job it doesn't know", () => {
    assert.equal(pageFor(art(["/projects/*/change-orders"]), "/dashboard"), null);
    assert.equal(pageFor(art(["/projects/*/change-orders/*"]), "/projects/abc/budget"), null);
  });
  it("only goes to the article's main page, never a side page (its settings) instead", () => {
    assert.equal(pageFor(art(["/projects/*/change-orders", "/settings/change-orders"]), "/dashboard"), null);
  });
});
