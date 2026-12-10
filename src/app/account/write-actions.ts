"use server";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { failures, recordFailure } from "@/lib/rate-limit";
import { isWritingArea, parseWritingHelp, type WritingArea, type WritingHelp } from "@/lib/writing-help";

/**
 * Writing help: Draft (from what's on the screen) and Make this clearer (the builder's own words),
 * shown as a suggestion — nothing is saved until they click Use this and save as usual.
 * Each part has its own switch (Settings → Company → Writing help).
 */

/** Drafts that go to clients: the stronger writer. Tidying text: the quick one. */
const DRAFT_MODEL = "claude-sonnet-5-5";
const CLEAN_MODEL = "claude-haiku-5-5";

/** The switches for this person's company, and whether the AI service is set up at all. */
export async function getWritingHelp(): Promise<WritingHelp & { ready: boolean }> {
  await requireStaff();
  const c = await db.company.findFirst({ select: { writingHelp: true } });
  return { ...parseWritingHelp(c?.writingHelp), ready: !!process.env.ANTHROPIC_API_KEY };
}

/** Settings → Company → Writing help: one switch, saved as it's flipped. Admins only. */
export async function saveWritingHelp(area: string, on: boolean): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (!isWritingArea(area)) return { ok: false };
  const c = await db.company.findFirst({ select: { id: true, writingHelp: true } });
  if (!c) return { ok: false };
  const next = { ...parseWritingHelp(c.writingHelp), [area]: on };
  await db.company.update({ where: { id: c.id }, data: { writingHelp: JSON.stringify(next) } });
  // Every page carries the switches (the app's layout): refresh them all.
  revalidatePath("/", "layout");
  return { ok: true };
}

export type WriteRequest = {
  area: Exclude<WritingArea, "help" | "matchStyle" | "translation">;
  /** draft: write it from `facts`; clearer: tidy `text`; prompt: do what `prompt` asks (Prompt AI). */
  mode: "draft" | "clearer" | "prompt";
  /** Prompt AI: what the builder typed ("terms for a fixed price job, 10% deposit"). */
  prompt?: string;
  /** What's on the screen to write from (draft): the category and its items, the change order's lines… */
  facts?: string;
  /** The builder's own text (clearer). */
  text?: string;
  /** Reshaping the last suggestion. */
  adjust?: { previous: string; how: "shorter" | "longer" | "again" };
  /** Proposals only: the proposal's introduction or its closing (the Terms box), not a category's text. */
  part?: "intro" | "closing";
};

const WHAT: Record<WriteRequest["area"], string> = {
  proposals: `the Specifications text for one category of a home builder's proposal: what is included, read by the client and by trade partners.
- 1 to 4 plain sentences (or a few short lines if the facts are a list of parts).
- Use the sizes, materials, brands and what's included from the facts.
- Never mention prices, costs, markup, profit, quantities of money, cost codes, internal item numbers, or vendor/supplier names.`,
  changeOrders: `the intro of a change order, read by the client: what is changing on their home and why.
- 1 to 3 plain sentences. Don't state prices or totals (the change order lists them below).`,
  messages: "a message on a job, between a home builder and their client or team.",
  logs: "a daily log entry on a construction job.",
  selections: "the description of a client selection (a choice the homeowner makes, like flooring or fixtures).",
};

/** The proposal's opening and closing (same switch as Proposals). */
const PART: Record<NonNullable<WriteRequest["part"]>, string> = {
  intro: `the introduction of a home builder's proposal, read by the client: a short opening, like the start of a letter.
- 2 to 4 plain sentences: thank the client, name the home or project and its address, and say what the proposal covers.
- Never mention prices, totals, costs, markup or vendor/supplier names.`,
  closing: `the closing paragraph of a home builder's proposal, read by the client, printed at the end before the signatures.
- 2 to 4 plain sentences: thank them, say how to accept (sign below) and that questions are welcome; mention the date pricing is good through if it's in the facts.
- Never mention prices, totals or costs. Don't write warranty, legal, payment or contract terms: the builder writes those.`,
};

const CLEARER = `Rewrite the builder's text so it reads clearly and professionally.
- Fix spelling, grammar and wording. Keep the meaning and every fact, name, number, size and date exactly.
- Add nothing new; keep about the same length; keep the same language.
- Keep line breaks that separate items.`;

const OUT = "Return only the text itself: no quotes, no heading, no preamble, no notes about what you changed. Write plainly, no exclamation points, no filler.";

/** Prompt AI's answer: the text, and whether it's legal or contract wording (then a "not legal advice" note shows). */
const Prompted = z.object({
  /** The text for the box; "" when they only asked a legal question. */
  text: z.string(),
  /** True for terms, conditions, warranty, lien, contract or other legal wording, or a request for legal advice. */
  legal: z.boolean(),
});

const PROMPT = `Do what the builder asks: write new text for the box, or change the text already in it (add to it, shorten it, reword it).
- Use the job facts and the box's current text when they help. Never invent prices, totals or costs; leave a blank like ____ for any number the builder didn't give.
- Writing the wording they ask for is your job, including terms and conditions, warranty and payment terms: they review it. Only a question asking for legal advice (whether something is legal, their rights, liens, how to enforce a contract) instead of wording gets text "" and legal true.
- Add no details they didn't give or the facts don't show.
- Set legal to true whenever the text is terms and conditions, warranty, payment, lien, contract or other legal wording.
- Write it in the box's language; for text already in the box, return the whole box's new text.`;

let client: Anthropic | null = null;

export async function writeHelp(req: WriteRequest): Promise<{ ok: true; text: string; legal?: boolean } | { ok: false; error: string }> {
  const me = await requireStaff();
  const area = req.area;
  if (!(area in WHAT)) return { ok: false, error: "Writing help isn't available here." };
  const flags = (await getWritingHelp()) as WritingHelp & { ready: boolean };
  if (!flags.ready) return { ok: false, error: "Writing help is not set up." };
  if (!flags[area]) return { ok: false, error: "Writing help is turned off for this (Settings → Company)." };

  const text = (req.text ?? "").slice(0, 6000).trim();
  const facts = (req.facts ?? "").slice(0, 8000).trim();
  const prompt = (req.prompt ?? "").slice(0, 1000).trim();
  if (req.mode === "clearer" && !text) return { ok: false, error: "Type something first." };
  if (req.mode === "prompt" && !prompt) return { ok: false, error: "Type what you want it to write." };
  if (req.mode === "draft" && !facts) return { ok: false, error: "There's nothing to write from yet. Add items first, or type it yourself." };

  // Plenty for anyone; it keeps a stuck button or a script from running up the bill.
  if ((await failures(`write.ai:${me.id}`)) >= 100) return { ok: false, error: "Too many requests in the last hour. Try again later." };
  if ((await failures(`write.ai.company:${me.companyId}`)) >= 2000) return { ok: false, error: "Your company reached today's limit for writing help. Try again tomorrow." };
  await recordFailure(`write.ai:${me.id}`, 60 * 60 * 1000);
  await recordFailure(`write.ai.company:${me.companyId}`, 24 * 60 * 60 * 1000);

  // Match our style: a few of the company's own past texts of this kind, so drafts sound like them.
  let examples: string[] = [];
  if (req.mode === "draft" && flags.matchStyle) {
    if (area === "proposals" && req.part)
      examples = (await db.estimate.findMany({ where: req.part === "intro" ? { notes: { not: null } } : { terms: { not: null } }, orderBy: { createdAt: "desc" }, take: 20, select: { notes: true, terms: true } }))
        .map((s) => ((req.part === "intro" ? s.notes : s.terms) ?? "").trim())
        .filter((t) => t.length >= 30);
    else if (area === "proposals")
      examples = (await db.estimateSpec.findMany({ where: { specText: { not: null } }, orderBy: { createdAt: "desc" }, take: 40, select: { specText: true } }))
        .map((s) => (s.specText ?? "").trim())
        .filter((t) => t.length >= 30);
    if (area === "changeOrders")
      examples = (await db.changeOrder.findMany({ where: { introText: { not: null } }, orderBy: { createdAt: "desc" }, take: 20, select: { introText: true } }))
        .map((s) => (s.introText ?? "").trim())
        .filter((t) => t.length >= 30);
    examples = [...new Set(examples)].slice(0, 6).map((t) => t.slice(0, 800));
  }

  const what = area === "proposals" && req.part && req.part in PART ? PART[req.part] : WHAT[area];
  const system =
    req.mode === "draft"
      ? `You write ${what}\n- Use only the facts given; never invent materials, brands, sizes or work that aren't there.\n${examples.length ? `- Match the wording and style of these past texts from the same company (style only; their facts are for other jobs):\n${examples.map((e) => `---\n${e}`).join("\n")}\n---\n` : ""}${OUT}`
      : `The text is ${what}\n${CLEARER}\n${OUT}`;

  const ask =
    req.mode === "draft"
      ? `Facts:\n${facts}`
      : req.mode === "prompt"
        ? `${facts ? `Job facts:\n${facts}\n\n` : ""}Text in the box now:\n${text || "(empty)"}\n\nThe builder asks: ${prompt}`
        : `Text:\n${text}`;
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: ask }];
  if (req.adjust?.previous) {
    messages.push({ role: "assistant", content: req.adjust.previous.slice(0, 6000) });
    messages.push({
      role: "user",
      content:
        req.adjust.how === "shorter"
          ? "Make it shorter: keep the most important facts."
          : req.adjust.how === "longer"
            ? "Give more detail, using only the facts given."
            : "Write it another way, with the same facts.",
    });
  }

  try {
    client ??= new Anthropic();
    if (req.mode === "prompt") {
      const res = await client.messages.parse({
        model: DRAFT_MODEL,
        max_tokens: 4000,
        // The Terms box holds whatever the builder wants at the end, legal terms included.
        system: `The text is ${req.part === "closing" ? "the Terms box of a home builder's proposal: terms and conditions and a closing, read by the client, printed before the signatures. The proposal prints its own signature lines: never add signature, date or \"Accepted by\" lines." : what}\n${PROMPT}\n${OUT}`,
        messages,
        output_config: { effort: "low", format: zodOutputFormat(Prompted) },
      });
      if (res.stop_reason === "refusal" || !res.parsed_output) return { ok: false, error: "No suggestion for this. Try other words, or type it yourself." };
      const p = res.parsed_output;
      if (!p.text.trim() && !p.legal) return { ok: false, error: "No suggestion came back. Try again." };
      return { ok: true, text: p.text.trim(), legal: p.legal };
    }
    const draft = req.mode === "draft";
    const res = draft
      ? await client.beta.messages.create({
          model: DRAFT_MODEL,
          max_tokens: 4000,
          system,
          messages,
          output_config: { effort: "low" },
          // If the writer declines a request by mistake, the AI service retries it on another model by itself.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        })
      : await client.messages.create({ model: CLEAN_MODEL, max_tokens: 4000, system, messages, output_config: { effort: "low" } });
    if (res.stop_reason === "refusal") return { ok: false, error: "No suggestion for this text. Type it yourself." };
    const out = res.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim()
      .replace(/^["“]([\s\S]*)["”]$/, "$1");
    if (!out) return { ok: false, error: "No suggestion came back. Try again." };
    return { ok: true, text: out };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, error: "Writing help is not set up correctly (the AI key was rejected)." };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "Writing help is busy. Try again in a minute." };
    console.error("writing help failed", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return { ok: false, error: "Writing help is not available right now. Try again later." };
  }
}
