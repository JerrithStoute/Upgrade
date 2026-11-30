import { ACCESS_PURPOSES } from "@/lib/station-access";

/** "Why" on Station forms that open a builder's data (src/lib/station-access.ts). */
export function PurposeField() {
  return (
    <div>
      <label className="label" htmlFor="purpose">
        Why
      </label>
      <select id="purpose" name="purpose" required className="input" defaultValue="">
        <option value="" disabled>
          Pick the reason…
        </option>
        {ACCESS_PURPOSES.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
          </option>
        ))}
      </select>
      <p className="mt-1 text-xs text-slate-500">Goes in the Log with your name — the Terms allow only these reasons.</p>
    </div>
  );
}
