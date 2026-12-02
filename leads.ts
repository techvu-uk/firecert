import "server-only";
/** Leads (enquiries), the customer/lead activity timeline, and website enquiries. */
import { and, asc, desc, eq, inArray, isNull, min, ne, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  activities,
  bookings,
  customers,
  leads,
  projectNotes,
  projects,
  sites,
  tasks,
  users,
  type ActivityKind,
  type LeadSource,
  type LeadStatus,
  type User,
} from "@/db/schema";
import { audit } from "@/server/audit";
import { env } from "@/lib/env";
import { leadStatusInfo } from "@/lib/crm";
import { todayISO } from "@/lib/dates";
import { notify } from "@/server/notify";
import { enquiryReceivedMessage, newEnquiryMessage } from "@/server/notify/templates";
import { getCompany } from "./company";
import { nextCounter, ProjectError } from "./projects";

export interface LeadInput {
  name: string;
  company: string;
  email: string;
  phone: string;
  addressLines: string;
  postcode: string;
  source: LeadSource;
  sourceDetail: string;
  status: LeadStatus;
  description: string;
  value: number | null;
  ownerId: string | null;
  lostReason: string;
}

export async function createLead(user: User | null, input: LeadInput): Promise<{ id: string; number: string }> {
  return db.transaction(async (tx) => {
    const number = await nextCounter(tx, "lead", "L");
    const { value, ...rest } = input;
    const [l] = await tx
      .insert(leads)
      .values({ ...rest, status: input.status === "CONVERTED" ? "NEW" : input.status, valuePence: value, number, ownerId: input.ownerId ?? user?.id ?? null })
      .returning({ id: leads.id });
    await audit(tx, user?.id ?? null, "lead.created", "lead", l.id, { number, source: input.source });
    return { id: l.id, number };
  });
}

export async function updateLead(user: User, id: string, input: LeadInput) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(leads).where(eq(leads.id, id)).for("update");
    if (!before) throw new ProjectError("Lead not found");
    const { value, ...rest } = input;
    // Converted is only set by converting; keep it once set
    const status = before.status === "CONVERTED" ? "CONVERTED" : input.status === "CONVERTED" ? before.status : input.status;
    await tx.update(leads).set({ ...rest, status, valuePence: value }).where(eq(leads.id, id));
    if (status !== before.status)
      await tx.insert(activities).values({ kind: "NOTE", leadId: id, customerId: before.customerId, userId: user.id, body: `Status changed to ${leadStatusInfo(status).label}${status === "LOST" && input.lostReason ? ` – ${input.lostReason}` : ""}` });
    await audit(tx, user.id, "lead.updated", "lead", id);
  });
}

export async function setLeadStatus(user: User, id: string, status: "NEW" | "CONTACTED" | "LOST", reason = "") {
  await db.transaction(async (tx) => {
    const [l] = await tx.select().from(leads).where(eq(leads.id, id)).for("update");
    if (!l) throw new ProjectError("Lead not found");
    if (l.status === "CONVERTED" || l.status === status) return;
    await tx.update(leads).set({ status, ...(status === "LOST" ? { lostReason: reason } : {}) }).where(eq(leads.id, id));
    await tx.insert(activities).values({ kind: "NOTE", leadId: id, userId: user.id, body: `Status changed to ${leadStatusInfo(status).label}${reason ? ` – ${reason}` : ""}` });
    await audit(tx, user.id, "lead.status", "lead", id, { status });
  });
}

export async function addActivity(user: User, v: { kind: ActivityKind; body: string; customerId?: string | null; leadId?: string | null }) {
  if (!v.customerId && !v.leadId) throw new ProjectError("Nothing to log this against");
  let customerId = v.customerId ?? null;
  if (v.leadId) {
    const [l] = await db.select({ customerId: leads.customerId, status: leads.status }).from(leads).where(eq(leads.id, v.leadId));
    if (!l) throw new ProjectError("Lead not found");
    customerId = customerId ?? l.customerId;
    // Logging a call or email on a new lead means they've been contacted
    if (l.status === "NEW" && v.kind !== "NOTE") await db.update(leads).set({ status: "CONTACTED" }).where(eq(leads.id, v.leadId));
  }
  await db.insert(activities).values({ kind: v.kind, body: v.body, customerId, leadId: v.leadId ?? null, userId: user.id });
}

export async function deleteActivity(user: User, id: string) {
  const [a] = await db.select().from(activities).where(eq(activities.id, id));
  if (!a) return;
  if (user.role !== "ADMIN" && a.userId !== user.id) throw new ProjectError("You can only delete your own entries");
  await db.delete(activities).where(eq(activities.id, id));
}

export interface ConvertInput {
  mode: "new" | "existing";
  customerId: string;
  customerName: string;
  siteName: string;
  createProject: boolean;
  projectTitle: string;
}

/**
 * Turns a lead into a customer (new or existing), optionally a site and a project.
 * Everything already logged against the lead (activity, tasks, bookings) moves to the customer.
 */
export async function convertLead(user: User, leadId: string, input: ConvertInput) {
  return db.transaction(async (tx) => {
    const [l] = await tx.select().from(leads).where(eq(leads.id, leadId)).for("update");
    if (!l) throw new ProjectError("Lead not found");
    if (l.status === "CONVERTED") throw new ProjectError("This lead has already been converted");

    let customerId: string;
    if (input.mode === "existing") {
      const [c] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.id, input.customerId));
      if (!c) throw new ProjectError("Customer not found");
      customerId = c.id;
    } else {
      const [c] = await tx
        .insert(customers)
        .values({
          name: input.customerName,
          contactName: l.name,
          contactEmail: l.email,
          contactPhone: l.phone,
          addressLines: l.addressLines,
          postcode: l.postcode,
          notes: l.description ? `From enquiry ${l.number}: ${l.description}` : `From enquiry ${l.number}`,
        })
        .returning({ id: customers.id });
      customerId = c.id;
      await audit(tx, user.id, "customer.created", "customer", c.id, { fromLead: l.number });
    }

    let siteId: string | null = null;
    if (input.siteName) {
      const [s] = await tx
        .insert(sites)
        .values({ customerId, name: input.siteName, addressLines: l.addressLines, postcode: l.postcode, contactName: l.name, contactEmail: l.email, contactPhone: l.phone })
        .returning({ id: sites.id });
      siteId = s.id;
    }

    let projectId: string | null = null;
    if (input.createProject) {
      const number = await nextCounter(tx, "project", "P");
      const [p] = await tx
        .insert(projects)
        .values({ number, title: input.projectTitle, customerId, siteId, stage: "ENQUIRY", ownerId: l.ownerId ?? user.id, valuePence: l.valuePence, description: l.description })
        .returning({ id: projects.id });
      projectId = p.id;
      await tx.insert(projectNotes).values({ projectId, userId: user.id, kind: "CREATED", body: `Project created from enquiry ${l.number}` });
    }

    await tx.update(leads).set({ status: "CONVERTED", customerId, projectId, convertedAt: new Date() }).where(eq(leads.id, leadId));
    await tx.update(activities).set({ customerId }).where(and(eq(activities.leadId, leadId), isNull(activities.customerId)));
    await tx.update(tasks).set({ customerId, ...(siteId ? { siteId } : {}), ...(projectId ? { projectId } : {}) }).where(and(eq(tasks.leadId, leadId), ne(tasks.status, "DONE")));
    await tx.update(tasks).set({ customerId }).where(and(eq(tasks.leadId, leadId), isNull(tasks.customerId)));
    await tx.update(bookings).set({ customerId, ...(siteId ? { siteId } : {}), ...(projectId ? { projectId } : {}) }).where(and(eq(bookings.leadId, leadId), isNull(bookings.customerId)));
    await tx.insert(activities).values({ kind: "NOTE", leadId, customerId, userId: user.id, body: `Enquiry ${l.number} converted${projectId ? " and project created" : ""}` });
    await audit(tx, user.id, "lead.converted", "lead", leadId, { customerId, siteId, projectId });
    return { customerId, siteId, projectId };
  });
}

/** Who new website enquiries go to: the earliest-created active admin. */
async function defaultOwner() {
  const [u] = await db
    .select()
    .from(users)
    .where(and(eq(users.role, "ADMIN"), eq(users.active, true)))
    .orderBy(asc(users.createdAt))
    .limit(1);
  return u ?? null;
}

/** Saves a website enquiry, creates a reply task, alerts the office and thanks the customer. */
export async function createWebEnquiry(v: { name: string; company: string; email: string; phone: string; postcode: string; message: string }) {
  const owner = await defaultOwner();
  const { id, number } = await createLead(null, {
    name: v.name,
    company: v.company,
    email: v.email,
    phone: v.phone,
    addressLines: "",
    postcode: v.postcode,
    source: "WEBSITE",
    sourceDetail: "Website enquiry form",
    status: "NEW",
    description: v.message,
    value: null,
    ownerId: owner?.id ?? null,
    lostReason: "",
  });
  await db.insert(tasks).values({
    title: `Reply to website enquiry from ${v.name}`,
    leadId: id,
    assigneeId: owner?.id ?? null,
    dueDate: todayISO(),
    priority: "HIGH",
    notes: v.message.slice(0, 1000),
  });
  const company = await getCompany();
  const office = env.officeEmail || company.email || owner?.email || "";
  if (office) {
    await notify({
      kind: "NEW_ENQUIRY",
      channel: "email",
      dedupeKey: `enquiry:${id}:office`,
      message: {
        to: office,
        ...newEnquiryMessage({
          company: company.name,
          number,
          name: [v.name, v.company].filter(Boolean).join(", "),
          contact: [v.phone, v.email].filter(Boolean).join(" · "),
          postcode: v.postcode,
          message: v.message,
          url: `${env.appUrl}/leads/${id}`,
        }),
      },
    });
  }
  if (v.email) {
    await notify({
      kind: "ENQUIRY_RECEIVED",
      channel: "email",
      dedupeKey: `enquiry:${id}:ack`,
      message: { to: v.email, ...enquiryReceivedMessage({ company: company.name, companyPhone: company.phone, name: v.name }) },
    });
  }
  return { id, number };
}

// ---- Queries -----------------------------------------------------------------
export async function leadRows(opts: { status?: LeadStatus; open?: boolean; limit?: number } = {}) {
  const where: SQL[] = [];
  if (opts.status) where.push(eq(leads.status, opts.status));
  else if (opts.open) where.push(inArray(leads.status, ["NEW", "CONTACTED"]));
  const nextTask = db
    .select({ leadId: tasks.leadId, due: min(tasks.dueDate).as("due") })
    .from(tasks)
    .where(ne(tasks.status, "DONE"))
    .groupBy(tasks.leadId)
    .as("next_task");
  return db
    .select({ lead: leads, owner: { id: users.id, name: users.name }, nextFollowUp: nextTask.due })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.ownerId))
    .leftJoin(nextTask, eq(nextTask.leadId, leads.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(sql`case when ${leads.status} = 'NEW' then 0 when ${leads.status} = 'CONTACTED' then 1 else 2 end`, desc(leads.createdAt))
    .limit(opts.limit ?? 500);
}

export async function activityRows(opts: { customerId?: string; leadId?: string; limit?: number }) {
  const where = opts.customerId ? eq(activities.customerId, opts.customerId) : opts.leadId ? eq(activities.leadId, opts.leadId) : undefined;
  if (!where) return [];
  return db
    .select({ activity: activities, user: { name: users.name }, lead: { id: leads.id, number: leads.number } })
    .from(activities)
    .leftJoin(users, eq(users.id, activities.userId))
    .leftJoin(leads, eq(leads.id, activities.leadId))
    .where(where)
    .orderBy(desc(activities.occurredAt))
    .limit(opts.limit ?? 100);
}

/** Small in-memory limit for the public enquiry form (per IP). */
const recent = new Map<string, number[]>();
export function enquiryRateLimited(ip: string, now = Date.now()): boolean {
  const windowMs = 10 * 60_000;
  const list = (recent.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= 5) {
    recent.set(ip, list);
    return true;
  }
  list.push(now);
  recent.set(ip, list);
  if (recent.size > 5000) recent.clear();
  return false;
}
