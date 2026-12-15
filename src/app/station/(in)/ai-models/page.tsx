import { systemDb } from "@/lib/db";
import { requireStation } from "@/lib/station-auth";
import { aiModelsFile, versionName } from "@/lib/ai-read/models";
import { buttonClasses, Card, CardHeader, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/utils";
import { setAiOn, useAiSet } from "./actions";
import { UploadAiModelsForm } from "./upload-form";

export const metadata = { title: "AI models" };

/**
 * The plan-reading AI's models (src/lib/ai-read): the set in use, how the reader is keeping up, a new set uploaded
 * after a training round, and earlier sets to switch back to. Station owner only.
 */
export default async function AiModelsPage() {
  await requireStation({ owner: true });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);
  const [file, sets, readToday, waiting, failed] = await Promise.all([
    aiModelsFile(true),
    systemDb.aiModelSet.findMany({ orderBy: { usedAt: "desc" }, take: 20 }),
    systemDb.sheetAiRead.aggregate({ where: { status: "done", doneAt: { gte: today } }, _count: true, _avg: { ms: true } }),
    systemDb.sheetAiRead.count({ where: { status: { in: ["waiting", "reading"] }, tries: { lt: 3 } } }),
    systemDb.sheetAiRead.count({ where: { status: "failed", doneAt: null, askedAt: { gte: weekAgo } } }),
  ]);
  const on = !!file && !file.off && process.env.AI_READ !== "off";
  const inUse = file ? sets.find((s) => s.rooms === file.rooms && s.walls === file.walls && (s.lines ?? undefined) === file.lines) : undefined;
  const earlier = sets.filter((s) => s !== inUse);
  const avg = readToday._avg.ms;
  const stats = [
    { label: "Sheets read today", value: String(readToday._count) },
    { label: "Average read time", value: avg ? `${Math.round(avg / 1000)} s` : "—" },
    { label: "Waiting", value: String(waiting) },
    { label: "Failed (7 days)", value: String(failed), bad: failed > 0 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI models"
        description="Plan reading for Find area and Find walls, for every builder."
        actions={
          file ? (
            <form action={setAiOn}>
              <input type="hidden" name="on" value={on ? "0" : "1"} />
              <button className={buttonClasses(on ? "secondary" : "primary")} disabled={process.env.AI_READ === "off"}>
                {on ? "Turn AI off" : "Turn AI on"}
              </button>
            </form>
          ) : null
        }
      />
      {process.env.AI_READ === "off" ? <p className="text-sm text-amber-700">Off on this server (AI_READ=off).</p> : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg bg-slate-100 px-4 py-3">
            <div className="text-xs text-slate-600">{s.label}</div>
            <div className={`text-xl font-semibold ${s.bad ? "text-rose-700" : "text-slate-900"}`}>{s.value}</div>
          </div>
        ))}
      </div>

      <Card>
        <CardHeader title={on ? "In use" : "In use (AI off)"} />
        <div className="p-5 text-sm">
          {file ? (
            <>
              <table className="w-full">
                <tbody>
                  {(
                    [
                      ["Rooms", file.rooms],
                      ["Walls", file.walls],
                      ["Lines", file.lines],
                    ] as const
                  ).map(([label, v]) => (
                    <tr key={label} className="border-b border-slate-100 last:border-0">
                      <td className="w-24 py-1.5 text-slate-500">{label}</td>
                      <td className="py-1.5 font-mono text-xs">{v ? versionName(v) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {inUse ? (
                <p className="mt-2 text-xs text-slate-500">
                  Uploaded {fmtDate(inUse.createdAt)}
                  {inUse.note ? ` · ${inUse.note}` : ""}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-slate-600">No models yet. Upload a rooms and a walls model to turn the AI on.</p>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Upload a new set" description="Leave a box empty to keep the one in use. Sheets already read keep their reading; new sheets use the new set." />
        <div className="p-5">
          <UploadAiModelsForm />
        </div>
      </Card>

      {earlier.length ? (
        <Card>
          <CardHeader title="Earlier sets" />
          <div className="divide-y divide-slate-100 px-5 text-sm">
            {earlier.map((s) => (
              <div key={s.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-xs">
                    {versionName(s.rooms)} · {versionName(s.walls)}
                    {s.lines ? ` · ${versionName(s.lines)}` : ""}
                  </div>
                  <div className="text-xs text-slate-500">
                    Uploaded {fmtDate(s.createdAt)}
                    {s.note ? ` · ${s.note}` : ""}
                  </div>
                </div>
                <form action={useAiSet}>
                  <input type="hidden" name="id" value={s.id} />
                  <button className={buttonClasses("secondary", "xs")}>Switch back</button>
                </form>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
