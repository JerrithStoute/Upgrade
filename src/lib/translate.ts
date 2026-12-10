import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { db } from "@/lib/db";
import { LANGUAGES, isLang, langName, langOf, looksEnglish, parseTranslations, targetsFor, type Lang } from "@/lib/languages";
import { parseWritingHelp } from "@/lib/writing-help";

/**
 * Job messages in each reader's language: when a message is sent, it's translated once into the
 * languages of the people who read that conversation (the team, and the client's sign-ins when the
 * client sees it). Everyone English (the usual case): no AI call at all. A failure never stops
 * the message: it just stays as written.
 */

const MODEL = "claude-haiku-5-5";
let client: Anthropic | null = null;

const Out = z.object({
  source: z.string().describe("Language code the message is written in (en, es, pt, fr, ht, vi, zh, ko, tl, ru, uk, pl, ar, de)"),
  translations: z.array(z.object({ lang: z.string(), text: z.string() })),
});

const RULES = `You translate job messages between a home builder, their team and their clients.
- First decide which language the message is written in (one of: ${LANGUAGES.map((l) => `${l.code} = ${l.name}`).join(", ")}).
- Translate it into each requested language that is different from that one. Skip the language it's already in.
- Keep every fact exactly: names, addresses, dates, times, money, numbers and sizes stay as written (7/16, 2x6, 3'-0", 4/12, 16" o.c.).
- Use the words builders and trades use in that language for construction terms; keep a brand or product name as is.
- Same tone and length; keep line breaks. Don't add, explain or answer anything.`;

/** Translate a just-sent message for its readers and save it. Quietly does nothing when it isn't needed or can't. */
export async function translateMessage(messageId: string): Promise<void> {
  try {
    if (!process.env.ANTHROPIC_API_KEY) return;
    const company = await db.company.findFirst({ select: { writingHelp: true } });
    if (!parseWritingHelp(company?.writingHelp).translation) return;
    const m = await db.message.findUnique({
      where: { id: messageId },
      select: {
        body: true,
        author: { select: { language: true } },
        thread: { select: { clientVisible: true, project: { select: { client: { select: { user: { select: { language: true, active: true } }, people: { select: { user: { select: { language: true, active: true } } } } } } } } } },
      },
    });
    if (!m?.body.trim()) return;
    const team = await db.user.findMany({ where: { role: { in: ["ADMIN", "STAFF"] }, active: true }, select: { language: true } });
    const c = m.thread.clientVisible ? (m.thread.project?.client ?? null) : null;
    const clients = c ? [c.user, ...c.people.map((p) => p.user)].filter((u) => u?.active) : [];
    const readers = [...team, ...clients].map((u) => u!.language);
    const said = langOf(m.author?.language);
    // Everyone reads the writer's language and it's written in it: nothing to do (no AI call, no cost).
    if (!targetsFor(said, readers).length && (said !== "en" || looksEnglish(m.body))) return;
    const wanted = [...new Set([...readers.map(langOf), said])];

    client ??= new Anthropic();
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      system: RULES,
      messages: [{ role: "user", content: `Translate into: ${wanted.map((l) => `${l} (${langName(l)})`).join(", ")}\n\nMessage:\n${m.body.slice(0, 6000)}` }],
      output_config: { effort: "low", format: zodOutputFormat(Out) },
    });
    const out = res.parsed_output;
    if (res.stop_reason === "refusal" || !out) return;
    const source = isLang(out.source) ? out.source : said;
    const translations: Partial<Record<Lang, string>> = {};
    for (const t of out.translations) if (isLang(t.lang) && t.lang !== source && wanted.includes(t.lang) && t.text.trim()) translations[t.lang] = t.text.trim();
    await db.message.update({ where: { id: messageId }, data: { lang: source, translations: JSON.stringify(translations) } });
  } catch (e) {
    console.error("message translation failed", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
  }
}

/**
 * An email about a message: the text in the recipients' language when they all read the same one
 * (and it differs from the original), with the original under it. Otherwise as written.
 */
export async function messageForEmail(messageId: string | undefined, body: string, emails: string[]): Promise<string[]> {
  const short = (t: string) => (t.length > 600 ? `${t.slice(0, 600)}…` : t);
  if (!messageId || !emails.length) return [short(body)];
  const m = await db.message.findUnique({ where: { id: messageId }, select: { lang: true, translations: true } });
  if (!m?.lang) return [short(body)];
  const people = await db.user.findMany({ where: { email: { in: emails, mode: "insensitive" } }, select: { language: true } });
  const langs = [...new Set(people.map((p) => langOf(p.language)))];
  const t = langs.length === 1 ? parseTranslations(m.translations)[langs[0]] : undefined;
  return t ? [short(t), `Translated from ${langName(m.lang)}. Original: ${short(body)}`] : [short(body)];
}
