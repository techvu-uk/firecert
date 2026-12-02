/** Project & task building blocks (server-safe). */
import Link from "next/link";
import { Badge } from "@/components/ui";
import { IconCheck } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatUK } from "@/lib/dates";
import { DUE_GROUP_LABEL, dueGroup, priorityInfo, stageInfo, type DueGroup } from "@/lib/projects";
import { toggleTaskAction } from "@/app/actions/projects";
import type { TaskRow } from "@/server/services/projects";

export function StageBadge({ stage }: { stage: string }) {
  const s = stageInfo(stage);
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  if (priority === "NORMAL") return null;
  const p = priorityInfo(priority);
  return <Badge tone={p.tone}>{p.label}</Badge>;
}

export function DueText({ due, done, today }: { due: string | null; done: boolean; today: string }) {
  if (!due) return null;
  const g = dueGroup({ status: done ? "DONE" : "TODO", dueDate: due }, today);
  return (
    <span className={cn(g === "overdue" && "font-semibold text-brand-700", g === "today" && "font-semibold text-amber-700")}>
      {g === "today" ? "Today" : formatUK(due)}
    </span>
  );
}

/** One task line with a tick box. `show` controls which links appear underneath. */
export function TaskLine({ row, today, show = { project: true, assignee: true } }: { row: TaskRow; today: string; show?: { project?: boolean; assignee?: boolean } }) {
  const t = row.task;
  const done = t.status === "DONE";
  const checklistDone = t.checklist.filter((c) => c.done).length;
  return (
    <div className="flex items-start gap-3 px-4 py-3 sm:px-5">
      <form action={toggleTaskAction.bind(null, t.id, !done)}>
        <button
          aria-label={done ? `Reopen ${t.title}` : `Mark ${t.title} done`}
          title={done ? "Reopen" : "Mark done"}
          className={cn(
            "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition",
            done ? "border-emerald-600 bg-emerald-600 text-white" : "border-ink-300 bg-white text-transparent hover:border-emerald-600 hover:text-emerald-600",
          )}
        >
          <IconCheck width={16} height={16} />
        </button>
      </form>
      <Link href={`/tasks/${t.id}`} className="min-w-0 flex-1 group">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("font-medium group-hover:underline", done && "text-ink-400 line-through")}>{t.title}</span>
          {!done && <PriorityBadge priority={t.priority} />}
          {t.status === "IN_PROGRESS" && <Badge tone="warn">In progress</Badge>}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-sm text-ink-500">
          {t.dueDate && <DueText due={t.dueDate} done={done} today={today} />}
          {show.project && row.project?.id && <span>{row.project.number} {row.project.title}</span>}
          {!row.project?.id && row.lead?.id && (
            <span>
              {row.lead.number} {row.lead.name}
            </span>
          )}
          {!row.project?.id && !row.lead?.id && row.customer?.id && <span>{row.customer.name}</span>}
          {show.assignee && <span>{row.assignee?.name ?? "Unassigned"}</span>}
          {t.checklist.length > 0 && (
            <span>
              ☑ {checklistDone}/{t.checklist.length}
            </span>
          )}
        </div>
      </Link>
    </div>
  );
}

/** Tasks grouped under Overdue / Today / Next 7 days / Later / No due date / Done. */
export function GroupedTasks({ rows, today, show, groups }: { rows: TaskRow[]; today: string; show?: { project?: boolean; assignee?: boolean }; groups?: DueGroup[] }) {
  const order: DueGroup[] = groups ?? ["overdue", "today", "week", "later", "none", "done"];
  const by = new Map<DueGroup, TaskRow[]>();
  for (const r of rows) {
    const g = dueGroup(r.task, today);
    by.set(g, [...(by.get(g) ?? []), r]);
  }
  return (
    <>
      {order
        .filter((g) => by.get(g)?.length)
        .map((g) => (
          <section key={g}>
            <h3
              className={cn(
                "border-y border-ink-100 bg-ink-50 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide sm:px-5",
                g === "overdue" ? "text-brand-700" : "text-ink-500",
              )}
            >
              {DUE_GROUP_LABEL[g]} · {by.get(g)!.length}
            </h3>
            <div className="divide-y divide-ink-100">
              {by.get(g)!.map((r) => (
                <TaskLine key={r.task.id} row={r} today={today} show={show} />
              ))}
            </div>
          </section>
        ))}
    </>
  );
}

/** Thin progress bar for task completion. */
export function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2" title={`${done} of ${total} tasks done`}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="shrink-0 text-xs tabular-nums text-ink-500">
        {done}/{total}
      </span>
    </div>
  );
}
