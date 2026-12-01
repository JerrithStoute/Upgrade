import Link from "@/components/link";
import { GripVertical, Play, Plus, List, GanttChartSquare, ChevronRight, ChevronsRight, CheckCircle2, CloudRain, LayoutTemplate, Bell, Settings2, ChevronDown } from "lucide-react";
import { requireView } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProject, staffUsers } from "@/lib/projects";
import { dateInput, fmtDate, cn } from "@/lib/utils";
import { groupByPhase, isTaskOverdue, overallPercent } from "@/lib/schedule";
import { placeTask, startAfter, taskWorkdays } from "@/lib/workdays";
import { canDelay, loadWorkCal } from "@/lib/work-calendar";
import { scheduleTemplateOptions } from "@/lib/schedule-templates";
import { Gantt, InsertLinks } from "@/components/schedule/gantt";
import { EraseTaskButton } from "@/components/schedule/erase-task-button";
import {
  SubmitButton,
  ConfirmForm,
  Button,
  ButtonLink,
  Field,
  FormGrid,
  Table,
  TBody,
  Tr,
  Td,
  Progress,
  Avatar,
  buttonClasses,
} from "@/components/ui";
import { TaskFields } from "./_components/task-form";
import { vendorChoices } from "@/lib/paperwork-server";
import { ScheduleReorder } from "./_components/schedule-reorder";
import { setScheduleOn, startTask, deleteSchedule, createTask, updateTask, deleteTask, shiftTask, completeTask, delayJob, startFromTemplate, saveAsScheduleTemplate } from "./actions";
import { addReminder } from "../../../schedule/actions";
import { companyClock } from "@/lib/company-zone";

export default async function SchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ task?: string; view?: string; delayed?: string; insert?: string; at?: string; add?: string; delay?: string }>;
}) {
  const user = await requireView("field");
  const { id } = await params;
  const { task: taskId, view, delayed, insert, at, add, delay } = await searchParams;
  const project = await getProject(id);
  if (!project.scheduleOn) {
    const count = await db.scheduleTask.count({ where: { projectId: project.id } });
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm font-semibold text-slate-900">The schedule is off for this job</p>
        <p className="mt-1 text-sm text-slate-500">
          {count
            ? `Its ${count} task${count === 1 ? " is" : "s are"} saved but hidden from the calendar, the dashboard and the client portal.`
            : "Its tasks are hidden from the calendar, the dashboard and the client portal."}
        </p>
        <form action={setScheduleOn} className="mt-4">
          <input type="hidden" name="projectId" value={project.id} />
          <input type="hidden" name="on" value="on" />
          <SubmitButton size="sm">Turn on the schedule</SubmitButton>
        </form>
      </div>
    );
  }
  const [tasks, staff, links, delays, reasons, templates, cal, vendors] = await Promise.all([
    db.scheduleTask.findMany({
      where: { projectId: project.id },
      orderBy: [{ sortOrder: "asc" }, { startDate: "asc" }],
      include: { assignee: { select: { id: true, name: true } }, reminders: { where: { status: { not: "DONE" } }, include: { assignee: { select: { name: true } } } } },
    }),
    staffUsers(),
    db.taskLink.findMany({ where: { task: { projectId: project.id } } }),
    db.jobDelay.findMany({ where: { projectId: project.id }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: { user: { select: { name: true } } } }),
    db.delayReason.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    scheduleTemplateOptions(),
    loadWorkCal(),
    vendorChoices(),
  ]);
  const today = (await companyClock()).now; // today, on the company's clock
  const base = `/projects/${project.id}/schedule`;
  const editing = taskId ? tasks.find((t) => t.id === taskId) : undefined;
  // "Insert a task above / below" one: the new task starts in its phase, beside it.
  const near = !editing && insert ? tasks.find((t) => t.id === insert) : undefined;
  // "+ Add task": a new task at the end, starting the workday after the schedule's last one ends.
  const adding = !editing && !near && add === "1";
  const above = at === "above";
  const overdue = tasks.filter((t) => isTaskOverdue(t, today));
  const pctOverall = overallPercent(tasks);
  const scheduleEnd = tasks.reduce<Date | null>((m, t) => (!m || t.endDate > m ? t.endDate : m), null);
  const isList = view === "list";
  const mayDelay = canDelay(user);
  const waitsOn = (id: string) => links.filter((l) => l.taskId === id);
  const nameOf = (id: string) => tasks.find((t) => t.id === id)?.name ?? "?";
  const workWeek = cal.days.length;
  const listQ = view === "list" ? "&view=list" : "";
  const insertHref = (t: { id: string }, where: "above" | "below") => `${base}?insert=${t.id}&at=${where}${listQ}`;
  // Erase, on each row's hover tools (asks first).
  const eraseTool = (t: { id: string; name: string }) => (
    <EraseTaskButton action={deleteTask} hidden={{ projectId: project.id, id: t.id, view: isList ? "list" : "" }} name={t.name} />
  );
  // Below: starts the workday after it ends and waits on it. Above: starts when it does.
  const lastEnd = tasks.reduce<Date | null>((m, t) => (!m || t.endDate > m ? t.endDate : m), null);
  const addDates = lastEnd ? placeTask(cal, startAfter(cal, lastEnd, 0), 1) : placeTask(cal, today, 1);
  const nearDates = near ? (above ? placeTask(cal, near.startDate, 1) : placeTask(cal, startAfter(cal, near.endDate, 0), 1)) : null;

  // Start from a template / Save as one: in the toolbar's Templates menu (open on the page with no schedule yet).
  const templatesBody = (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <form action={startFromTemplate} className="space-y-3">
        <input type="hidden" name="projectId" value={project.id} />
        <p className="text-sm font-medium text-slate-800">Start from a template</p>
        {templates.length ? (
          <>
            <FormGrid>
              <Field label="Template" htmlFor="tpl">
                <select id="tpl" name="templateId" className="input">
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t._count.tasks})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Start" htmlFor="tpl-start" hint="On your workdays, holidays skipped">
                <input id="tpl-start" name="start" type="date" required className="input" defaultValue={dateInput(today)} />
              </Field>
            </FormGrid>
            <SubmitButton size="xs" variant={tasks.length ? "secondary" : "primary"}>
              {tasks.length ? "Add its tasks" : "Build the schedule"}
            </SubmitButton>
          </>
        ) : (
          <p className="text-xs text-slate-500">No schedule templates yet. Save this job&apos;s schedule as one, or build one in Catalog → Schedule templates.</p>
        )}
      </form>
      {tasks.length ? (
        <form action={saveAsScheduleTemplate} className="space-y-3">
          <input type="hidden" name="projectId" value={project.id} />
          <p className="text-sm font-medium text-slate-800">Save this schedule as a template</p>
          <Field label="Name" htmlFor="tpl-name" hint="Durations are saved in workdays, along with task dependencies">
            <input id="tpl-name" name="name" required className="input" placeholder="e.g. 2,400 sq ft one-story" />
          </Field>
          <SubmitButton size="xs" variant="secondary">
            Save as template
          </SubmitButton>
        </form>
      ) : null}
    </div>
  );
  // Closing an open box: back to the chart, in the view you were in.
  const closeHref = `${base}${isList ? "?view=list" : ""}`;

  return (
    <div className="space-y-3">
      {/* Where the job stands: the counts, and the two numbers that matter big on the right. */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <p className="flex flex-wrap items-center gap-x-1 text-xs text-slate-500">
          <span>
            {tasks.length} task{tasks.length === 1 ? "" : "s"} · {tasks.filter((t) => t.percentComplete >= 100).length} complete
          </span>
          {overdue.length ? (
            <span className="font-medium text-rose-700">
              · {overdue.length} overdue:{" "}
              {overdue
                .map((t) => t.name)
                .slice(0, 2)
                .join(", ")}
              {overdue.length > 2 ? "…" : ""}
            </span>
          ) : null}
          {delays.length ? <span>· {delays.reduce((n, d) => n + d.days, 0)} workday(s) of delays</span> : null}
        </p>
        {tasks.length ? (
          <div className="flex items-end gap-6">
            <div title="Weighted by how long each task is">
              <span className="block text-xs text-slate-500">Complete</span>
              <span className="text-xl font-semibold tabular-nums text-slate-900">{pctOverall}%</span>
            </div>
            <div title="The last task's end date (only your team sees it)">
              <span className="block text-xs text-slate-500">Schedule ends</span>
              <span className="text-xl font-semibold tabular-nums text-slate-900">{fmtDate(scheduleEnd)}</span>
            </div>
          </div>
        ) : null}
      </div>

      {delayed !== undefined ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
          Job delayed: {delayed} task{delayed === "1" ? "" : "s"} moved out. It&apos;s in the delay log below.
        </p>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 px-4 py-2.5">
          <Link
            href={`${base}?add=1${isList ? "&view=list" : ""}`}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-blue-700 px-2.5 text-xs font-medium text-white hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" /> Add task
          </Link>
          {mayDelay && tasks.length ? (
            <Link href={`${base}?delay=1${isList ? "&view=list" : ""}`} className={buttonClasses("secondary", "xs")}>
              <CloudRain className="h-3.5 w-3.5 text-amber-600" /> Delay this job…
            </Link>
          ) : null}
          {tasks.length ? (
            <details className="group relative">
              <summary className={cn(buttonClasses("secondary", "xs"), "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
                <LayoutTemplate className="h-3.5 w-3.5" /> Templates <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
              </summary>
              <div className="absolute left-0 z-30 mt-1 w-[36rem] max-w-[90vw] rounded-lg border border-slate-200 bg-white p-3 shadow-lg">{templatesBody}</div>
            </details>
          ) : null}
          <span className="ml-auto flex flex-wrap items-center gap-3">
            <Link href="/schedule/calendar" className="text-xs font-medium text-blue-700 hover:underline">
              Calendar
            </Link>
            <span className="hidden items-center gap-0.5 rounded-md border border-slate-200 bg-white p-0.5 text-xs md:flex">
              <Link href={base} className={cn("flex items-center gap-1 rounded px-2 py-0.5 font-medium", !isList ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
                <GanttChartSquare className="h-3.5 w-3.5" /> Gantt
              </Link>
              <Link
                href={`${base}?view=list`}
                className={cn("flex items-center gap-1 rounded px-2 py-0.5 font-medium", isList ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}
              >
                <List className="h-3.5 w-3.5" /> List
              </Link>
            </span>
            {tasks.length ? (
              <ConfirmForm
                action={deleteSchedule}
                hidden={{ projectId: project.id }}
                variant="ghost"
                size="xs"
                message={`Delete this job's entire schedule, including all ${tasks.length} tasks, their dependencies and related reminders? This can't be undone. (The delay log is kept; selections keep their deadlines.)`}
              >
                <span className="text-rose-600">Delete schedule…</span>
              </ConfirmForm>
            ) : null}
          </span>
        </header>

      {/* Delay the job: everything not finished moves out from that day. */}
      {mayDelay && tasks.length && delay === "1" && !editing && !near && !adding ? (
        <div className="border-b border-slate-100 bg-blue-50/40 px-4 py-3">
          <BoxHead title="Delay this job" note="All unfinished tasks move out; finished tasks stay. Tasks in progress that day finish later." closeHref={closeHref} />
          <form action={delayJob} className="space-y-2">
            <input type="hidden" name="projectId" value={project.id} />
            <FormGrid className="md:grid-cols-4">
              <Field label="Reason" htmlFor="delay-reason">
                <select id="delay-reason" name="reasonId" className="input" required={reasons.length > 0} defaultValue="">
                  <option value="" disabled>
                    Pick a reason…
                  </option>
                  {reasons.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Day" htmlFor="delay-date" hint="Usually today">
                <input id="delay-date" name="date" type="date" className="input" defaultValue={dateInput(today)} />
              </Field>
              <Field label="Workdays" htmlFor="delay-days">
                <input id="delay-days" name="days" type="number" min={1} max={60} defaultValue={1} className="input" />
              </Field>
              <Field label="Note (optional)" htmlFor="delay-notes">
                <input id="delay-notes" name="notes" className="input" placeholder="e.g. 2 in. of rain overnight" />
              </Field>
            </FormGrid>
            {reasons.length === 0 ? (
              <p className="text-xs text-amber-700">
                No delay reasons yet.{" "}
                {user.role === "ADMIN" ? (
                  <Link href="/settings/schedule" className="font-medium underline">
                    add them in Settings → Schedule
                  </Link>
                ) : (
                  "An admin can add them in Settings → Schedule"
                )}
                . Until then it&apos;s logged as &ldquo;Other&rdquo;.
              </p>
            ) : null}
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" name="share" className="h-4 w-4 rounded border-slate-300" /> Show the reason to the client (they always see the new dates)
            </label>
            <div className="flex items-center gap-3">
              <SubmitButton size="xs">Delay the job</SubmitButton>
              {user.role === "ADMIN" ? (
                <Link href="/settings/schedule" className="ml-auto inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
                  <Settings2 className="h-3.5 w-3.5" /> Reasons
                </Link>
              ) : null}
            </div>
          </form>
        </div>
      ) : null}

      {adding ? (
        <div className="border-b border-slate-100 bg-blue-50/40 px-4 py-3">
          <BoxHead title={"Add a task"} note={"The task is added at the end of its phase. To place it elsewhere, hover over a task and use Insert above / below, or drag it afterward."} closeHref={`${base}${isList ? "?view=list" : ""}`} />
          <div>
            <form action={createTask} className="space-y-3">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="view" value={isList ? "list" : ""} />
              <TaskFields
                values={{ startDate: addDates.startDate, endDate: addDates.endDate, percentComplete: 0, color: "#2563eb" }}
                staff={staff}
                vendors={vendors}
                otherTasks={tasks}
                idPrefix="new"
              />
              <div className="flex items-center gap-2">
                <SubmitButton size="xs">Add task</SubmitButton>
                <ButtonLink href={`${base}${isList ? "?view=list" : ""}`} variant="secondary">
                  Cancel
                </ButtonLink>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {near && nearDates ? (
        <div className="border-b border-slate-100 bg-blue-50/40 px-4 py-3">
          <BoxHead title={`Insert a task ${above ? "above" : "below"} "${near.name}"`} note={above ? "The new task is inserted above it and starts on the same day." : "The new task is inserted below it, starts the workday after it ends, and waits on it."} closeHref={`${base}${isList ? "?view=list" : ""}`} />
          <div>
            <form action={createTask} className="space-y-3">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="insertNear" value={near.id} />
              <input type="hidden" name="insertAt" value={above ? "above" : "below"} />
              <input type="hidden" name="view" value={isList ? "list" : ""} />
              <TaskFields
                key={`${near.id}:${above}`}
                values={{ phase: near.phase, startDate: nearDates.startDate, endDate: nearDates.endDate, percentComplete: 0, color: near.color }}
                staff={staff}
                vendors={vendors}
                otherTasks={tasks}
                links={above ? [] : [{ id: near.id, lag: 0 }]}
                idPrefix="ins"
              />
              <div className="flex items-center gap-2">
                <SubmitButton size="xs">Insert task</SubmitButton>
                <ButtonLink href={`${base}${isList ? "?view=list" : ""}`} variant="secondary">
                  Cancel
                </ButtonLink>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {editing ? (
        <div className="border-b border-slate-100 bg-blue-50/40 px-4 py-3">
          <BoxHead title={`Edit task — ${editing.name}`} note={`${fmtDate(editing.startDate)} – ${fmtDate(editing.endDate)} · ${taskWorkdays(cal, editing)} workday${taskWorkdays(cal, editing) === 1 ? "" : "s"} · ${editing.percentComplete}% complete`} closeHref={base} />
          <div className="space-y-3">
            <form action={updateTask} className="space-y-3">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="id" value={editing.id} />
              <TaskFields
                values={editing}
                staff={staff}
                vendors={vendors}
                otherTasks={tasks}
                links={waitsOn(editing.id).map((l) => ({ id: l.predecessorId, lag: l.lagDays }))}
                idPrefix="edit"
              />
              <div className="flex flex-wrap items-center gap-2">
                <SubmitButton size="xs">Save changes</SubmitButton>
                <Link href={base} className="text-xs font-medium text-blue-700 hover:underline">
                  Cancel
                </Link>
              </div>
            </form>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">Quick actions</span>
              <form action={shiftTask}>
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="id" value={editing.id} />
                <input type="hidden" name="days" value="1" />
                <Button type="submit" variant="secondary" size="xs" title="Move this task one workday later (dependent tasks move too)">
                  <ChevronRight className="h-3.5 w-3.5" /> +1 workday
                </Button>
              </form>
              <form action={shiftTask}>
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="id" value={editing.id} />
                <input type="hidden" name="days" value={workWeek} />
                <Button type="submit" variant="secondary" size="xs" title={`Move this task a work week (${workWeek} workdays) later (dependent tasks move too)`}>
                  <ChevronsRight className="h-3.5 w-3.5" /> +1 week
                </Button>
              </form>
              {editing.percentComplete === 0 ? (
                <form action={startTask}>
                  <input type="hidden" name="projectId" value={project.id} />
                  <input type="hidden" name="id" value={editing.id} />
                  <Button type="submit" variant="secondary" size="xs" title="In progress (noted in today's daily log)">
                    <Play className="h-3.5 w-3.5" /> Mark started
                  </Button>
                </form>
              ) : null}
              {editing.percentComplete < 100 ? (
                <form action={completeTask}>
                  <input type="hidden" name="projectId" value={project.id} />
                  <input type="hidden" name="id" value={editing.id} />
                  <Button type="submit" variant="success" size="xs">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark complete
                  </Button>
                </form>
              ) : null}
              <div className="ml-auto">
                <ConfirmForm
                  action={deleteTask}
                  hidden={{ projectId: project.id, id: editing.id }}
                  variant="ghost"
                  size="xs"
                  message={`Delete task "${editing.name}"? Tasks waiting on it stop waiting.`}
                >
                  <span className="text-rose-600">Delete task…</span>
                </ConfirmForm>
              </div>
            </div>
            {/* Reminders that move with the task. */}
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Bell className="h-3.5 w-3.5" /> Reminders
              </p>
              {editing.reminders.length ? (
                <ul className="space-y-1 text-sm text-slate-700">
                  {editing.reminders.map((r) => (
                    <li key={r.id}>
                      {fmtDate(r.dueDate)} · <span className="font-medium">{r.title}</span>
                      {r.assignee ? <span className="text-slate-500"> — {r.assignee.name}</span> : null}
                      <span className="text-xs text-slate-400">
                        {" "}
                        (
                        {(r.taskOffset ?? 0) === 0
                          ? "the day it starts"
                          : `${Math.abs(r.taskOffset ?? 0)} workday${Math.abs(r.taskOffset ?? 0) === 1 ? "" : "s"} ${(r.taskOffset ?? 0) < 0 ? "before" : "after"} it starts`}
                        )
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <form action={addReminder} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="taskId" value={editing.id} />
                <input type="hidden" name="back" value={`${base}?task=${editing.id}`} />
                <Field label="Remind" htmlFor="rem-title">
                  <input id="rem-title" name="title" required className="input !w-64" placeholder="e.g. Confirm lumber delivery" />
                </Field>
                <Field label="Who" htmlFor="rem-who">
                  <select id="rem-who" name="assigneeId" className="input !w-44" defaultValue={user.id}>
                    {staff.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="When" htmlFor="rem-days">
                  <span className="flex items-center gap-1.5 text-sm text-slate-600">
                    <input id="rem-days" name="offset" type="number" min={0} max={365} defaultValue={3} className="input !w-16 text-right" />
                    <select name="dir" className="input !w-48" defaultValue="before" aria-label="Before or after it starts">
                      <option value="before">workdays before it starts</option>
                      <option value="after">workdays after it starts</option>
                    </select>
                  </span>
                </Field>
                <SubmitButton size="xs" variant="secondary">
                  Add reminder
                </SubmitButton>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      {tasks.length === 0 ? (
        <>
          <div className="border-b border-slate-100 bg-blue-50/40 px-4 py-3">{templatesBody}</div>
          <p className="px-4 py-8 text-center text-sm text-slate-500">No schedule yet. Start from a template above, or click + Add task.</p>
        </>
      ) : (
        <>
          {/* Phones: the tasks by phase, each a tap away from its details (the Gantt and table need a bigger screen). */}
          <div className="divide-y divide-slate-100 md:hidden">
            {groupByPhase(tasks).map((g) => (
              <section key={g.phase}>
                <h3 className="border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs text-slate-500">{g.phase}</h3>
                <ul className="divide-y divide-slate-100">
                  {g.tasks.map((t) => {
                    const od = isTaskOverdue(t, today);
                    return (
                      <li key={t.id}>
                        <Link href={`${base}?task=${t.id}`} className={cn("block px-4 py-3 active:bg-slate-50", editing?.id === t.id && "bg-blue-50")}>
                          <span className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0 font-medium text-slate-900">
                              {t.isMilestone ? <span className="mr-1 text-violet-600">◆</span> : null}
                              {t.name}
                            </span>
                            <span className={cn("shrink-0 text-xs", od ? "font-medium text-rose-600" : "text-slate-500")}>
                              {t.isMilestone ? fmtDate(t.startDate, "MMM d") : `${fmtDate(t.startDate, "MMM d")} – ${fmtDate(t.endDate, "MMM d")}`}
                            </span>
                          </span>
                          {t.assignee ? <span className="mt-0.5 block truncate text-xs text-slate-500">{t.assignee.name}</span> : null}
                          <span className="mt-1.5 flex items-center gap-2">
                            <Progress value={t.percentComplete} color={t.color} className="flex-1" />
                            <span className="w-9 text-right text-xs tabular-nums text-slate-600">{t.percentComplete}%</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <div className="hidden md:block">
            {isList ? (
              <ScheduleReorder projectId={project.id} insertBase={`${base}?`} insertTail={listQ}>
                <Table className="rounded-none border-0 shadow-none">
                  <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2 font-normal">Task</th>
                      <th className="px-4 py-2 font-normal">Phase</th>
                      <th className="px-4 py-2 font-normal">Start</th>
                      <th className="px-4 py-2 font-normal">End</th>
                      <th className="px-4 py-2 text-right font-normal">Workdays</th>
                      <th className="px-4 py-2 font-normal">Assignee</th>
                      <th className="px-4 py-2 font-normal">Progress</th>
                      <th className="px-4 py-2 font-normal">Waits on</th>
                    </tr>
                  </thead>
                  <TBody>
                    {groupByPhase(tasks).flatMap((g) =>
                      g.tasks.map((t) => {
                        const od = isTaskOverdue(t, today);
                        return (
                          <tr key={t.id} data-drop-task={t.id} data-task-name={t.name} className="group/row hover:bg-slate-50/60">
                            <Td className="relative">
                              <span
                                draggable
                                data-drag-task={t.id}
                                title="Drag to move it in the schedule"
                                aria-hidden
                                className="absolute left-1 top-1/2 flex h-6 w-3 -translate-y-1/2 cursor-grab items-center justify-center text-slate-400 opacity-0 transition-opacity hover:text-slate-700 active:cursor-grabbing group-hover/row:opacity-100"
                              >
                                <GripVertical className="h-3.5 w-3.5" />
                              </span>
                              <InsertLinks above={insertHref(t, "above")} below={insertHref(t, "below")} name={t.name} more={eraseTool(t)} />
                              <Link href={`${base}?task=${t.id}&view=list`} className="font-medium text-slate-900 hover:underline">
                                {t.isMilestone ? <span className="mr-1 text-violet-600">◆</span> : null}
                                {t.name}
                              </Link>
                            </Td>
                            <Td className="text-slate-500">{t.phase}</Td>
                            <Td className="whitespace-nowrap">{fmtDate(t.startDate)}</Td>
                            <Td className={cn("whitespace-nowrap", od && "font-medium text-rose-600")}>{fmtDate(t.endDate)}</Td>
                            <Td right>{t.isMilestone ? "—" : taskWorkdays(cal, t)}</Td>
                            <Td>
                              {t.assignee ? (
                                <span className="flex items-center gap-1.5">
                                  <Avatar name={t.assignee.name} className="h-6 w-6 text-[10px]" /> {t.assignee.name}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </Td>
                            <Td>
                              <div className="flex items-center gap-2">
                                <Progress value={t.percentComplete} color={t.color} className="w-20" />
                                <span className="text-xs tabular-nums text-slate-600">{t.percentComplete}%</span>
                              </div>
                            </Td>
                            <Td className="text-slate-500">
                              {waitsOn(t.id).length
                                ? waitsOn(t.id)
                                    .map((l) => `${nameOf(l.predecessorId)}${l.lagDays ? ` +${l.lagDays}` : ""}`)
                                    .join(", ")
                                : "—"}
                            </Td>
                          </tr>
                        );
                      }),
                    )}
                  </TBody>
                </Table>
              </ScheduleReorder>
            ) : (
              <ScheduleReorder projectId={project.id} insertBase={`${base}?`} insertTail={listQ}>
                <Gantt bare tasks={tasks} today={today} taskHref={(t) => `${base}?task=${t.id}`} selectedTaskId={editing?.id} draggable insertHref={insertHref} rowTools={eraseTool} />
              </ScheduleReorder>
            )}
          </div>
        </>
      )}
      </section>

      {delays.length ? (
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <header className="flex flex-wrap items-baseline gap-2 border-b border-slate-100 px-4 py-2.5">
            <span className="text-sm font-semibold text-slate-900">Delays</span>
            <span className="text-xs text-slate-500">
              {delays.length} logged · {delays.reduce((n, d) => n + d.days, 0)} workday(s) in all
            </span>
          </header>
          <Table className="rounded-none border-0 shadow-none">
            <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-normal">Day</th>
                <th className="px-4 py-2 font-normal">Reason</th>
                <th className="px-4 py-2 text-right font-normal">Workdays</th>
                <th className="px-4 py-2 text-right font-normal">Tasks moved</th>
                <th className="px-4 py-2 font-normal">By</th>
                <th className="px-4 py-2 font-normal">Client sees</th>
              </tr>
            </thead>
            <TBody>
              {delays.map((d) => (
                <Tr key={d.id}>
                  <Td className="whitespace-nowrap">{fmtDate(d.date)}</Td>
                  <Td>
                    <span className="font-medium text-slate-900">{d.reason}</span>
                    {d.notes ? <span className="block text-xs text-slate-500">{d.notes}</span> : null}
                  </Td>
                  <Td right>{d.days}</Td>
                  <Td right>{d.moved}</Td>
                  <Td className="text-slate-600">{d.user?.name ?? "—"}</Td>
                  <Td className="text-slate-600">{d.shareWithClient ? "The reason" : "New dates only"}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </section>
      ) : null}
      {/* Not using a schedule on this job: hide it everywhere (nothing is deleted). */}
      <form action={setScheduleOn} className="flex justify-end pt-2">
        <input type="hidden" name="projectId" value={project.id} />
        <button type="submit" className="text-xs text-slate-500 hover:text-slate-800 hover:underline" title="Hides this job's schedule from the calendar, the dashboard and the client portal. Nothing is deleted.">
          Turn off the schedule for this job
        </button>
      </form>
    </div>
  );
}

/** The top of a box under the toolbar: what it is, a line about it, and the way out. */
function BoxHead({ title, note, closeHref }: { title: string; note?: string; closeHref: string }) {
  return (
    <div className="mb-2 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <span className="text-sm font-semibold text-slate-900">{title}</span>
        {note ? <p className="text-xs text-slate-500">{note}</p> : null}
      </div>
      <Link href={closeHref} className="shrink-0 text-xs font-medium text-blue-700 hover:underline">
        Cancel
      </Link>
    </div>
  );
}
