"use client";

/**
 * A company in the Switch company menu. Sends the page you're on with the switch, so this company
 * remembers your spot for when you come back (switchCompany in companies/actions.ts).
 */
export function CompanySwitchButton({ seatId, name }: { seatId: string; name: string }) {
  return (
    <>
      <input type="hidden" name="seat" value={seatId} />
      <input type="hidden" name="spot" defaultValue="" />
      <button
        type="submit"
        onClick={(e) => {
          const spot = e.currentTarget.form?.elements.namedItem("spot");
          if (spot instanceof HTMLInputElement) spot.value = window.location.pathname + window.location.search;
        }}
        className="block w-full truncate px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100"
      >
        {name}
      </button>
    </>
  );
}
