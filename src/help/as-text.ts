import type { HelpArticle } from "./types";
import { plain } from "./find";

/**
 * The manual as plain text, for the help bot to answer from (src/app/account/help-actions.ts).
 * Same order every time, so the AI service can reuse it between questions (cheaper and faster).
 */
export function manualText(articles: HelpArticle[]) {
  return articles.map(articleText).join("\n\n");
}

function articleText(a: HelpArticle) {
  const out = [`=== ARTICLE ${a.slug}: ${a.title} (${a.group}) ===`];
  if (a.pages.length) out.push(`Pages: ${a.pages.join(", ")}`);
  out.push(`What it is: ${plain(a.what)}`);
  if (a.how.length) out.push("How to use it:", ...a.how.map((t, i) => `${i + 1}. ${plain(t)}`));
  for (const s of a.sections) {
    out.push(`--- Section: ${s.heading}`);
    for (const t of s.text ?? []) out.push(plain(t));
    (s.steps ?? []).forEach((t, i) => out.push(`${i + 1}. ${plain(t)}`));
    for (const i of s.items ?? []) out.push(`- ${plain(i.name)}: ${plain(i.what)}${i.how ? ` ${plain(i.how)}` : ""}`);
  }
  if (a.tips?.length) out.push("--- Section: Good to know", ...a.tips.map((t) => `- ${plain(t)}`));
  if (a.related?.length) out.push(`Related: ${a.related.join(", ")}`);
  return out.join("\n");
}

/**
 * Where "Go to" takes you for an article: its main page (the first listed), with any * filled from the
 * page you're on (the job you're in). Null when a * can't be filled — no guessing an address, and no
 * sending you to a side page (its settings) instead.
 */
export function pageFor(a: HelpArticle, pathname: string): string | null {
  const here = pathname.split("?")[0].split("#")[0].split("/").filter(Boolean);
  for (const p of a.pages.slice(0, 1)) {
    const parts = p.split("/").filter(Boolean);
    let ok = true;
    const filled = parts.map((seg, i) => {
      if (seg !== "*") return seg;
      // Fill a * only from the same spot of an address that matches everything before it.
      const same = here.length > i && parts.slice(0, i).every((s, j) => s === "*" || s === here[j]);
      if (!same) ok = false;
      return here[i] ?? "";
    });
    if (ok) return `/${filled.join("/")}`;
  }
  return null;
}
