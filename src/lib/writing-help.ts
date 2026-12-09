/**
 * Writing help: AI drafts the builder edits before saving (src/app/account/write-actions.ts).
 * Each part of the program has its own switch (Settings → Company → Writing help), stored on the
 * company as JSON; anything not saved yet is on. No database code here.
 */

export const WRITING_AREAS = [
  { key: "help", label: "Help bot", note: "Answers questions from the help manual" },
  { key: "proposals", label: "Proposals", note: "Draft category specifications" },
  { key: "changeOrders", label: "Change orders", note: "Draft the intro for the client" },
  { key: "messages", label: "Job messages", note: "Make this clearer, you send" },
  { key: "logs", label: "Daily logs", note: "Make this clearer" },
  { key: "selections", label: "Selections", note: "Make this clearer" },
  { key: "translation", label: "Message translation", note: "Each person reads job messages in their own language (My profile)" },
  { key: "matchStyle", label: "Match our style", note: "Learn wording from our past proposals and change orders" },
] as const;

export type WritingArea = (typeof WRITING_AREAS)[number]["key"];
export type WritingHelp = Record<WritingArea, boolean>;

export const isWritingArea = (k: string): k is WritingArea => WRITING_AREAS.some((a) => a.key === k);

/** Saved switches (JSON), every one on unless saved off. */
export function parseWritingHelp(json: string | null | undefined): WritingHelp {
  let saved: Record<string, unknown> = {};
  try {
    const v = json ? JSON.parse(json) : {};
    if (v && typeof v === "object" && !Array.isArray(v)) saved = v;
  } catch {
    /* broken: all on */
  }
  return Object.fromEntries(WRITING_AREAS.map((a) => [a.key, saved[a.key] !== false])) as WritingHelp;
}
