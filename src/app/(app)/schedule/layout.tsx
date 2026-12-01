import { requireView } from "@/lib/auth";
import { PageHeader, Tabs } from "@/components/ui";

/** Schedule across all jobs: the 4-week look-ahead and the company calendar. */
export default async function ScheduleLayout({ children }: { children: React.ReactNode }) {
  await requireView("field");
  return (
    <div>
      <PageHeader title="Schedule" description="Work on all active jobs, plus the company calendar: holidays, time off and reminders." />
      <Tabs
        className="mb-6"
        items={[
          { href: "/schedule", label: "Look-ahead", exact: true },
          { href: "/schedule/calendar", label: "Calendar" },
        ]}
      />
      {children}
    </div>
  );
}
