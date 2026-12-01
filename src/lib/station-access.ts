/**
 * Why someone at The Builder Station opens a builder's data. The Terms (§ 5.3) allow only these:
 * support the builder asked for, keeping the program secure and running, plan reading (§ 5.4), or
 * because the law requires it. Station pages that open or change a builder's jobs ask which one,
 * and the Station's log keeps it with who and when.
 */
export const ACCESS_PURPOSES = [
  { key: "support", label: "Support the builder asked for" },
  { key: "operation", label: "Security or keeping the program running" },
  { key: "plan-reading", label: "Plan reading (making Find walls / Find area better)" },
  { key: "law", label: "Required by law" },
] as const;

/** The purpose picked on the form, as words for the log — or null when none was picked. */
export function readPurpose(fd: FormData): string | null {
  const key = String(fd.get("purpose") ?? "");
  return ACCESS_PURPOSES.find((p) => p.key === key)?.label ?? null;
}

export const PURPOSE_NEEDED = "Select the reason for opening this builder's data. The Terms allow only these reasons, and access is logged.";
