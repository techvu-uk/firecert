import "server-only";
/**
 * Projects, tasks, notes and time. Every change is permission-checked by the caller
 * (server actions) and written to the audit log here.
 */
import { and, asc, desc, eq, inArray, isNotNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  counters,
  customers,
  leads,
  projectNotes,
  projects,
  sites,
  tasks,
  timeEntries,
  users,
  type ChecklistItem,
  type ProjectStage,
  type TaskPriority,
  type TaskStatus,
  type User,
} from "@/db/schema";
import { audit } from "@/server/audit";
import { addDaysISO, todayISO } from "@/lib/dates";
import { INSTALL_TEMPLATE, OPEN_STAGES, STAGES, compareTasks, stageInfo } from "@/lib/projects";
import { env } from "@/lib/env";
import { notify } from "@/server/notify";
import { taskDigestMessage } from "@/server/notify/templates";
import { getCompany } from "./company";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Db = typeof db | Tx;

export class ProjectError extends Error {}

/** Next number in a named sequence, e.g. ("project", "P") -> "P-0001". Safe under concurrency. */
export async function nextCounter(tx: Db, key: string, prefix: string, pad = 4): Promise<string> {
  const [row] = await tx
    .insert(counters)
    .values({ key, lastNumber: 1 })
    .onConflictDoUpdate({ target: counters.key, set: { lastNumber: sql`${counters.lastNumber} + 1` } })
    .returning({ n: counters.lastNumber });
  return `${prefix}-${String(row.n).padStart(pad, "0")}`;
}

// ---- Projects ----------------------------------------------------------------
export interface ProjectInput {
  title: string;
  customerId: string;
  siteId: string | null;
  stage: ProjectStage;
  ownerId: string | null;
  value: number | null;
  startDate: string | null;
  targetDate: string | null;
  description: string;
}

async function checkSiteBelongs(tx: Db, customerId: string, siteId: string | null) {
  const [c] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId));
  if (!c) throw new ProjectError("Customer not found");
  if (!siteId) return;
  const [s] = await tx.select({ customerId: sites.customerId }).from(sites).where(eq(sites.id, siteId));
  if (!s || s.customerId !== customerId) throw new ProjectError("That site doesn't belong to the chosen customer");
}

export async function createProject(user: User, input: ProjectInput): Promise<string> {
  return db.transaction(async (tx) => {
    await checkSiteBelongs(tx, input.customerId, input.siteId);
    const number = await nextCounter(tx, "project", "P");
    const { value, ...rest } = input;
    const [p] = await tx
      .insert(projects)
      .values({ ...rest, valuePence: value, number, ownerId: input.ownerId ?? user.id })
      .returning({ id: projects.id });
    await tx.insert(projectNotes).values({ projectId: p.id, userId: user.id, kind: "CREATED", body: `Project created at stage ${stageInfo(input.stage).label}` });
    await audit(tx, user.id, "project.created", "project", p.id, { number });
    return p.id;
  });
}

export async function updateProject(user: User, id: string, input: ProjectInput) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(projects).where(eq(projects.id, id)).for("update");
    if (!before) throw new ProjectError("Project not found");
    await checkSiteBelongs(tx, input.customerId, input.siteId);
    const { value, ...rest } = input;
    const stageChanged = before.stage !== input.stage;
    await tx
      .update(projects)
      .set({ ...rest, valuePence: value, ...(stageChanged ? { stageChangedAt: new Date() } : {}) })
      .where(eq(projects.id, id));
    // Keep the project's tasks pointing at the right customer / site
    if (before.customerId !== input.customerId || before.siteId !== input.siteId)
      await tx.update(tasks).set({ customerId: input.customerId, siteId: input.siteId }).where(eq(tasks.projectId, id));
    if (stageChanged)
      await tx.insert(projectNotes).values({ projectId: id, userId: user.id, kind: "STAGE", body: `Stage changed from ${stageInfo(before.stage).label} to ${stageInfo(input.stage).label}` });
    await audit(tx, user.id, "project.updated", "project", id);
  });
}

export async function setProjectStage(user: User, id: string, stage: ProjectStage) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(projects).where(eq(projects.id, id)).for("update");
    if (!before) throw new ProjectError("Project not found");
    if (before.stage === stage) return;
    await tx.update(projects).set({ stage, stageChangedAt: new Date() }).where(eq(projects.id, id));
    await tx.insert(projectNotes).values({ projectId: id, userId: user.id, kind: "STAGE", body: `Stage changed from ${stageInfo(before.stage).label} to ${stageInfo(stage).label}` });
    await audit(tx, user.id, "project.stage", "project", id, { from: before.stage, to: stage });
  });
}

export async function setProjectArchived(user: User, id: string, archived: boolean) {
  await db.update(projects).set({ archived }).where(eq(projects.id, id));
  await audit(db, user.id, archived ? "project.archived" : "project.restored", "project", id);
}

export async function addProjectNote(user: User, projectId: string, body: string) {
  const [p] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId));
  if (!p) throw new ProjectError("Project not found");
  await db.insert(projectNotes).values({ projectId, userId: user.id, kind: "NOTE", body });
}

/** Adds the standard install task list, dated from the project's start date (or today). */
export async function addStandardTasks(user: User, projectId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(projects).where(eq(projects.id, projectId)).for("update");
    if (!p) throw new ProjectError("Project not found");
    const existing = await tx.select({ title: tasks.title }).from(tasks).where(eq(tasks.projectId, projectId));
    const have = new Set(existing.map((t) => t.title.toLowerCase()));
    const base = p.startDate ?? todayISO();
    // Skip steps from stages the project has already passed (e.g. no survey tasks for a job that's already Won)
    const order = STAGES.map((x) => x.value);
    const current = p.stage === "LOST" ? 0 : order.indexOf(p.stage);
    const template = INSTALL_TEMPLATE.filter((t) => order.indexOf(t.stage) >= current);
    const firstOffset = template[0]?.offsetDays ?? 0;
    const rows = template.filter((t) => !have.has(t.title.toLowerCase())).map((t, i) => ({
      title: t.title,
      projectId,
      customerId: p.customerId,
      siteId: p.siteId,
      assigneeId: p.ownerId ?? user.id,
      createdById: user.id,
      dueDate: addDaysISO(base, t.offsetDays - firstOffset),
      checklist: (t.checklist ?? []).map((text) => ({ text, done: false })),
      sortOrder: existing.length + i,
    }));
    if (rows.length) await tx.insert(tasks).values(rows);
    await tx.insert(projectNotes).values({ projectId, userId: user.id, kind: "TASK", body: `Added ${rows.length} standard install tasks` });
    await audit(tx, user.id, "project.template", "project", projectId, { added: rows.length });
    return rows.length;
  });
}

// ---- Tasks -------------------------------------------------------------------
export interface TaskInput {
  title: string;
  notes: string;
  leadId?: string | null;
  projectId: string | null;
  customerId: string | null;
  siteId: string | null;
  assigneeId: string | null;
  dueDate: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  checklist?: ChecklistItem[];
}

/** A task on a project always takes the project's customer and site. */
async function resolveLinks(tx: Db, input: TaskInput) {
  if (input.projectId) {
    const [p] = await tx.select({ customerId: projects.customerId, siteId: projects.siteId }).from(projects).where(eq(projects.id, input.projectId));
    if (!p) throw new ProjectError("Project not found");
    return { customerId: p.customerId, siteId: p.siteId };
  }
  if (input.siteId) {
    const [s] = await tx.select({ customerId: sites.customerId }).from(sites).where(eq(sites.id, input.siteId));
    if (!s) throw new ProjectError("Site not found");
    return { customerId: s.customerId, siteId: input.siteId };
  }
  return { customerId: input.customerId, siteId: null };
}

export async function createTask(user: User, input: TaskInput): Promise<string> {
  return db.transaction(async (tx) => {
    const links = await resolveLinks(tx, input);
    const done = input.status === "DONE";
    const [t] = await tx
      .insert(tasks)
      .values({
        ...input,
        ...links,
        checklist: input.checklist ?? [],
        createdById: user.id,
        completedAt: done ? new Date() : null,
        completedById: done ? user.id : null,
      })
      .returning({ id: tasks.id });
    await audit(tx, user.id, "task.created", "task", t.id);
    return t.id;
  });
}

export async function updateTask(user: User, id: string, input: TaskInput) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(tasks).where(eq(tasks.id, id)).for("update");
    if (!before) throw new ProjectError("Task not found");
    const links = await resolveLinks(tx, input);
    const nowDone = input.status === "DONE";
    const wasDone = before.status === "DONE";
    await tx
      .update(tasks)
      .set({
        ...input,
        ...links,
        checklist: input.checklist ?? before.checklist,
        completedAt: nowDone ? (before.completedAt ?? new Date()) : null,
        completedById: nowDone ? (before.completedById ?? user.id) : null,
      })
      .where(eq(tasks.id, id));
    if (nowDone && !wasDone && before.projectId)
      await tx.insert(projectNotes).values({ projectId: before.projectId, userId: user.id, kind: "TASK", body: `Completed task: ${before.title}` });
    await audit(tx, user.id, "task.updated", "task", id);
  });
}

export async function setTaskDone(user: User, id: string, done: boolean) {
  await db.transaction(async (tx) => {
    const [t] = await tx.select().from(tasks).where(eq(tasks.id, id)).for("update");
    if (!t) throw new ProjectError("Task not found");
    if ((t.status === "DONE") === done) return;
    await tx
      .update(tasks)
      .set(done ? { status: "DONE", completedAt: new Date(), completedById: user.id } : { status: "TODO", completedAt: null, completedById: null })
      .where(eq(tasks.id, id));
    if (t.projectId)
      await tx.insert(projectNotes).values({ projectId: t.projectId, userId: user.id, kind: "TASK", body: `${done ? "Completed" : "Reopened"} task: ${t.title}` });
    await audit(tx, user.id, done ? "task.completed" : "task.reopened", "task", id);
  });
}

export async function toggleChecklistItem(user: User, id: string, index: number) {
  await db.transaction(async (tx) => {
    const [t] = await tx.select().from(tasks).where(eq(tasks.id, id)).for("update");
    if (!t) throw new ProjectError("Task not found");
    const list = [...(t.checklist ?? [])];
    if (!list[index]) return;
    list[index] = { ...list[index], done: !list[index].done };
    await tx.update(tasks).set({ checklist: list }).where(eq(tasks.id, id));
  });
}

export async function deleteTask(user: User, id: string) {
  const [t] = await db.delete(tasks).where(eq(tasks.id, id)).returning({ projectId: tasks.projectId, title: tasks.title });
  if (t) await audit(db, user.id, "task.deleted", "task", id, { title: t.title });
  return t?.projectId ?? null;
}

// ---- Time --------------------------------------------------------------------
export async function logTime(user: User, projectId: string, v: { workDate: string; minutes: number; userId: string; taskId: string | null; note: string }) {
  const [p] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId));
  if (!p) throw new ProjectError("Project not found");
  // Only admins can log time for someone else
  const who = user.role === "ADMIN" && v.userId ? v.userId : user.id;
  const [e] = await db
    .insert(timeEntries)
    .values({ projectId, taskId: v.taskId, userId: who, workDate: v.workDate, minutes: v.minutes, note: v.note })
    .returning({ id: timeEntries.id });
  await audit(db, user.id, "time.logged", "project", projectId, { minutes: v.minutes, for: who });
  return e.id;
}

export async function deleteTimeEntry(user: User, id: string) {
  const [e] = await db.select().from(timeEntries).where(eq(timeEntries.id, id));
  if (!e) return null;
  if (user.role !== "ADMIN" && e.userId !== user.id) throw new ProjectError("You can only delete your own time");
  await db.delete(timeEntries).where(eq(timeEntries.id, id));
  await audit(db, user.id, "time.deleted", "project", e.projectId, { minutes: e.minutes });
  return e.projectId;
}

// ---- Queries -----------------------------------------------------------------
export async function projectRows(opts: { stage?: ProjectStage; customerId?: string; siteId?: string; open?: boolean; ownerId?: string; limit?: number } = {}) {
  const today = todayISO();
  const where: SQL[] = [eq(projects.archived, false)];
  if (opts.stage) where.push(eq(projects.stage, opts.stage));
  else if (opts.open) where.push(inArray(projects.stage, OPEN_STAGES));
  if (opts.customerId) where.push(eq(projects.customerId, opts.customerId));
  if (opts.siteId) where.push(eq(projects.siteId, opts.siteId));
  if (opts.ownerId) where.push(eq(projects.ownerId, opts.ownerId));
  const rows = await db
    .select({
      project: projects,
      customer: { id: customers.id, name: customers.name },
      site: { id: sites.id, name: sites.name, postcode: sites.postcode },
      owner: { id: users.id, name: users.name },
      openTasks: sql<number>`(select count(*) from ${tasks} where ${tasks.projectId} = ${projects.id} and ${tasks.status} <> 'DONE')`.mapWith(Number),
      doneTasks: sql<number>`(select count(*) from ${tasks} where ${tasks.projectId} = ${projects.id} and ${tasks.status} = 'DONE')`.mapWith(Number),
      overdueTasks: sql<number>`(select count(*) from ${tasks} where ${tasks.projectId} = ${projects.id} and ${tasks.status} <> 'DONE' and ${tasks.dueDate} < ${today})`.mapWith(Number),
    })
    .from(projects)
    .innerJoin(customers, eq(customers.id, projects.customerId))
    .leftJoin(sites, eq(sites.id, projects.siteId))
    .leftJoin(users, eq(users.id, projects.ownerId))
    .where(and(...where))
    .orderBy(desc(projects.updatedAt))
    .limit(opts.limit ?? 500);
  return rows;
}

export type TaskRow = Awaited<ReturnType<typeof taskRows>>[number];

export async function taskRows(opts: { assigneeId?: string; projectId?: string; customerId?: string; siteId?: string; leadId?: string; includeDone?: boolean; doneSinceDays?: number; limit?: number } = {}) {
  const where: SQL[] = [];
  if (opts.assigneeId) where.push(eq(tasks.assigneeId, opts.assigneeId));
  if (opts.projectId) where.push(eq(tasks.projectId, opts.projectId));
  if (opts.customerId) where.push(eq(tasks.customerId, opts.customerId));
  if (opts.siteId) where.push(eq(tasks.siteId, opts.siteId));
  if (opts.leadId) where.push(eq(tasks.leadId, opts.leadId));
  if (!opts.includeDone) {
    if (opts.doneSinceDays !== undefined) {
      const since = new Date(Date.now() - opts.doneSinceDays * 86_400_000);
      where.push(or(ne(tasks.status, "DONE"), sql`${tasks.completedAt} >= ${since}`)!);
    } else where.push(ne(tasks.status, "DONE"));
  }
  const rows = await db
    .select({
      task: tasks,
      project: { id: projects.id, number: projects.number, title: projects.title },
      customer: { id: customers.id, name: customers.name },
      assignee: { id: users.id, name: users.name },
      lead: { id: leads.id, number: leads.number, name: leads.name },
    })
    .from(tasks)
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(leads, eq(leads.id, tasks.leadId))
    .leftJoin(customers, eq(customers.id, tasks.customerId))
    .leftJoin(users, eq(users.id, tasks.assigneeId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(asc(tasks.dueDate), asc(tasks.sortOrder))
    .limit(opts.limit ?? 1000);
  return rows.sort((a, b) => compareTasks(a.task, b.task));
}

export async function projectHours(projectId: string) {
  return db
    .select({ entry: timeEntries, user: { id: users.id, name: users.name } })
    .from(timeEntries)
    .innerJoin(users, eq(users.id, timeEntries.userId))
    .where(eq(timeEntries.projectId, projectId))
    .orderBy(desc(timeEntries.workDate), desc(timeEntries.createdAt));
}

export async function staffList() {
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(inArray(users.role, ["ADMIN", "ENGINEER"]), eq(users.active, true)))
    .orderBy(asc(users.name));
}

// ---- Daily task reminders ------------------------------------------------------
/**
 * One email per person per day listing their overdue tasks and tasks due today.
 * Called from the daily reminder job; the dedupe key stops repeats on the same day.
 */
export async function runTaskReminders(now = new Date()) {
  const today = todayISO(now);
  const rows = await db
    .select({ task: tasks, user: users, project: { number: projects.number, title: projects.title }, lead: { number: leads.number, name: leads.name } })
    .from(tasks)
    .innerJoin(users, eq(users.id, tasks.assigneeId))
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(leads, eq(leads.id, tasks.leadId))
    .where(and(ne(tasks.status, "DONE"), isNotNull(tasks.dueDate), lte(tasks.dueDate, today), eq(users.active, true)));
  const byUser = new Map<string, { user: User; items: typeof rows }>();
  for (const r of rows) {
    const g = byUser.get(r.user.id) ?? { user: r.user, items: [] };
    g.items.push(r);
    byUser.set(r.user.id, g);
  }
  if (!byUser.size) return { taskDigests: 0 };
  const company = await getCompany();
  let sent = 0;
  for (const { user, items } of byUser.values()) {
    items.sort((a, b) => compareTasks(a.task, b.task));
    const msg = taskDigestMessage({
      company: company.name,
      name: user.name,
      today,
      items: items.map((i) => ({
        title: i.task.title,
        due: i.task.dueDate!,
        project: i.project?.number ? `${i.project.number} ${i.project.title}` : i.lead?.number ? `enquiry ${i.lead.number} ${i.lead.name}` : "",
        priority: i.task.priority,
      })),
      url: `${env.appUrl}/tasks`,
    });
    const r = await notify({ kind: "TASK_DIGEST", channel: "email", dedupeKey: `tasks:${user.id}:${today}`, message: { to: user.email, ...msg } });
    if (r === "SENT" || r === "LOGGED") sent++;
  }
  return { taskDigests: sent };
}

/** Open projects for pick lists, e.g. "P-0003 – Install at Acme House". */
export async function projectOptions() {
  const rows = await db
    .select({ id: projects.id, number: projects.number, title: projects.title })
    .from(projects)
    .where(and(eq(projects.archived, false), inArray(projects.stage, OPEN_STAGES)))
    .orderBy(desc(projects.number));
  return rows.map((r) => ({ id: r.id, label: `${r.number} – ${r.title}` }));
}

/** Customers with their sites, for the project form. */
export async function customerOptionsWithSites() {
  const [cs, ss] = await Promise.all([
    db.select({ id: customers.id, name: customers.name }).from(customers).where(eq(customers.archived, false)).orderBy(asc(customers.name)),
    db.select({ id: sites.id, name: sites.name, customerId: sites.customerId }).from(sites).where(eq(sites.archived, false)).orderBy(asc(sites.name)),
  ]);
  return cs.map((c) => ({ ...c, sites: ss.filter((s) => s.customerId === c.id).map(({ id, name }) => ({ id, name })) }));
}
