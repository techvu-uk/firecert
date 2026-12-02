import "server-only";
/** Diary: bookings (surveys, installs, call-outs, meetings) plus booked service visits. */
import { and, asc, eq, gte, inArray, lt, ne, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { bookings, customers, leads, projects, sites, users, visits, type BookingKind, type BookingStatus, type User } from "@/db/schema";
import { audit } from "@/server/audit";
import { env } from "@/lib/env";
import { addDaysISO, formatUKDateTime, todayISO } from "@/lib/dates";
import { buildIcs, bookingKindInfo, VISIT_COLOR } from "@/lib/crm";
import { serviceKind } from "@/lib/service-kinds";
import { oneLine } from "@/lib/utils";
import { notify } from "@/server/notify";
import { bookingConfirmationMessage, bookingReminderMessage } from "@/server/notify/templates";
import { getCompany } from "./company";
import { syncBooking } from "./google-calendar";
import { ProjectError } from "./projects";
import { siteContact } from "./scheduling";

export interface BookingInput {
  kind: BookingKind;
  title: string;
  startsAt: Date;
  endsAt: Date;
  engineerId: string | null;
  customerId: string | null;
  siteId: string | null;
  projectId: string | null;
  leadId: string | null;
  location: string;
  notes: string;
  notifyCustomer: boolean;
}

/** Fill in customer/site from the project or site, and a title and address if left blank. */
async function resolve(input: BookingInput) {
  let { customerId, siteId } = input;
  if (input.projectId) {
    const [p] = await db.select({ customerId: projects.customerId, siteId: projects.siteId }).from(projects).where(eq(projects.id, input.projectId));
    if (!p) throw new ProjectError("Project not found");
    customerId = p.customerId;
    siteId = siteId ?? p.siteId;
  }
  let site = null;
  if (siteId) {
    [site] = await db.select().from(sites).where(eq(sites.id, siteId));
    if (!site) throw new ProjectError("Site not found");
    if (customerId && site.customerId !== customerId) throw new ProjectError("That site doesn't belong to the chosen customer");
    customerId = site.customerId;
  }
  const [customer] = customerId ? await db.select().from(customers).where(eq(customers.id, customerId)) : [null];
  const [lead] = input.leadId ? await db.select().from(leads).where(eq(leads.id, input.leadId)) : [null];
  if (input.leadId && !lead) throw new ProjectError("Lead not found");
  const who = site?.name ?? customer?.name ?? lead?.name ?? "";
  const title = input.title || `${bookingKindInfo(input.kind).label}${who ? ` – ${who}` : ""}`;
  const location = input.location || (site ? oneLine(site.addressLines, site.postcode) : lead ? oneLine(lead.addressLines, lead.postcode) : customer ? oneLine(customer.addressLines, customer.postcode) : "");
  return { ...input, customerId: customerId ?? null, siteId: siteId ?? null, title, location };
}

export async function createBooking(user: User, input: BookingInput): Promise<string> {
  if (input.endsAt <= input.startsAt) throw new ProjectError("The end must be after the start");
  const v = await resolve(input);
  const [b] = await db.insert(bookings).values({ ...v, createdById: user.id }).returning({ id: bookings.id });
  await audit(db, user.id, "booking.created", "booking", b.id, { startsAt: v.startsAt.toISOString() });
  await syncBooking(b.id);
  if (v.notifyCustomer) await sendBookingConfirmation(b.id);
  return b.id;
}

export async function updateBooking(user: User, id: string, input: BookingInput) {
  if (input.endsAt <= input.startsAt) throw new ProjectError("The end must be after the start");
  const [before] = await db.select().from(bookings).where(eq(bookings.id, id));
  if (!before) throw new ProjectError("Booking not found");
  const v = await resolve(input);
  await db.update(bookings).set(v).where(eq(bookings.id, id));
  await audit(db, user.id, "booking.updated", "booking", id);
  await syncBooking(id);
  // New time: let the customer know (the dedupe key includes the time, so no repeats)
  if (v.notifyCustomer && before.status === "BOOKED" && before.startsAt.getTime() !== v.startsAt.getTime()) await sendBookingConfirmation(id);
}

export async function setBookingStatus(user: User, id: string, status: BookingStatus) {
  const [b] = await db.update(bookings).set({ status }).where(eq(bookings.id, id)).returning({ id: bookings.id });
  if (!b) throw new ProjectError("Booking not found");
  await audit(db, user.id, `booking.${status.toLowerCase()}`, "booking", id);
  await syncBooking(id);
}

export async function bookingDetail(id: string) {
  const [row] = await db
    .select({ booking: bookings, customer: customers, site: sites, lead: leads, project: { id: projects.id, number: projects.number, title: projects.title }, engineer: { id: users.id, name: users.name } })
    .from(bookings)
    .leftJoin(customers, eq(customers.id, bookings.customerId))
    .leftJoin(sites, eq(sites.id, bookings.siteId))
    .leftJoin(leads, eq(leads.id, bookings.leadId))
    .leftJoin(projects, eq(projects.id, bookings.projectId))
    .leftJoin(users, eq(users.id, bookings.engineerId))
    .where(eq(bookings.id, id));
  return row ?? null;
}
export type BookingDetail = NonNullable<Awaited<ReturnType<typeof bookingDetail>>>;

/** Name / email / phone of the person the booking is with. */
export function bookingContact(d: Pick<BookingDetail, "customer" | "site" | "lead">) {
  if (d.customer && d.site) return { ...siteContact(d.site, d.customer), optedOutOfEmail: !d.customer.notifyEmail };
  if (d.customer) return { name: d.customer.contactName || d.customer.name, email: d.customer.contactEmail, phone: d.customer.contactPhone, optedOutOfEmail: !d.customer.notifyEmail };
  if (d.lead) return { name: d.lead.name, email: d.lead.email, phone: d.lead.phone, optedOutOfEmail: false };
  return { name: "", email: "", phone: "", optedOutOfEmail: true };
}

async function messageContext(d: BookingDetail) {
  const company = await getCompany();
  const contact = bookingContact(d);
  return {
    contact,
    ctx: {
      company: company.name,
      companyPhone: company.phone,
      name: contact.name || "there",
      what: bookingKindInfo(d.booking.kind).label,
      when: d.booking.startsAt,
      durationMinutes: Math.round((d.booking.endsAt.getTime() - d.booking.startsAt.getTime()) / 60_000),
      where: d.booking.location,
      engineer: d.engineer?.name ?? "",
      notes: "",
    },
    company,
  };
}

/** The message the "Send on WhatsApp" button pre-fills. */
export async function bookingWhatsAppText(d: BookingDetail) {
  const { ctx } = await messageContext(d);
  return `Hi ${ctx.name.split(" ")[0]}, this is ${ctx.company}. Your ${ctx.what.toLowerCase()} is booked for ${formatUKDateTime(ctx.when)}${ctx.where ? ` at ${ctx.where}` : ""}.${ctx.engineer ? ` Your engineer will be ${ctx.engineer}.` : ""} Please let us know if this time doesn't suit.`;
}

export function bookingIcs(d: BookingDetail, companyName: string) {
  return buildIcs(
    [
      {
        uid: `booking-${d.booking.id}@techvu-smart-manager`,
        start: d.booking.startsAt,
        end: d.booking.endsAt,
        summary: `${bookingKindInfo(d.booking.kind).label} – ${companyName}`,
        location: d.booking.location,
        description: d.engineer?.name ? `Engineer: ${d.engineer.name}` : undefined,
        cancelled: d.booking.status === "CANCELLED",
        sequence: Math.floor(d.booking.updatedAt.getTime() / 1000) % 100000,
      },
    ],
    { method: "PUBLISH" },
  );
}

/** Emails the customer (or lead) a confirmation with a calendar file attached. */
export async function sendBookingConfirmation(id: string, opts: { force?: boolean } = {}) {
  const d = await bookingDetail(id);
  if (!d || d.booking.status !== "BOOKED") return "SKIPPED" as const;
  const { contact, ctx, company } = await messageContext(d);
  if (!contact.email || contact.optedOutOfEmail) return "NO_EMAIL" as const;
  const msg = bookingConfirmationMessage(ctx);
  const r = await notify({
    kind: "BOOKING_CONFIRMED",
    channel: "email",
    dedupeKey: opts.force ? undefined : `booking:${id}:confirm:${d.booking.startsAt.toISOString()}`,
    message: {
      to: contact.email,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      attachments: [{ filename: "booking.ics", content: new TextEncoder().encode(bookingIcs(d, company.name)), contentType: "text/calendar; charset=utf-8" }],
    },
  });
  if (r === "SENT" || r === "LOGGED") await db.update(bookings).set({ confirmationSentAt: new Date() }).where(eq(bookings.id, id));
  return r;
}

/** Day-before reminders for diary bookings. Called from the daily job. */
export async function runBookingReminders(now = new Date()) {
  const tomorrow = addDaysISO(todayISO(now), 1);
  const from = new Date(`${addDaysISO(tomorrow, -1)}T00:00:00Z`);
  const to = new Date(`${addDaysISO(tomorrow, 2)}T00:00:00Z`);
  const rows = await db
    .select({ id: bookings.id, startsAt: bookings.startsAt })
    .from(bookings)
    .where(and(eq(bookings.status, "BOOKED"), eq(bookings.notifyCustomer, true), gte(bookings.startsAt, from), lt(bookings.startsAt, to)));
  let sent = 0;
  for (const r of rows) {
    if (todayISO(r.startsAt) !== tomorrow) continue;
    const d = await bookingDetail(r.id);
    if (!d) continue;
    const { contact, ctx } = await messageContext(d);
    if (!contact.email || contact.optedOutOfEmail) continue;
    const res = await notify({
      kind: "BOOKING_TOMORROW",
      channel: "email",
      dedupeKey: `booking:${r.id}:tomorrow:${tomorrow}`,
      message: { to: contact.email, ...bookingReminderMessage(ctx) },
    });
    if (res === "SENT" || res === "LOGGED") sent++;
  }
  return { bookingReminders: sent };
}

// ---- Diary query ---------------------------------------------------------------
export interface DiaryItem {
  type: "booking" | "visit";
  id: string;
  href: string;
  title: string;
  kindLabel: string;
  color: string;
  start: Date;
  end: Date;
  status: string;
  engineerId: string | null;
  engineerName: string;
  customerName: string;
  location: string;
}

/** Bookings and booked service visits between two dates (UK, inclusive of `from`, exclusive of `to`). */
export async function diaryItems(fromISO: string, toISO: string, opts: { engineerId?: string; customerId?: string; includeCancelled?: boolean } = {}): Promise<DiaryItem[]> {
  // Pad by a day either side; exact UK-day filtering happens below
  const from = new Date(`${addDaysISO(fromISO, -1)}T00:00:00Z`);
  const to = new Date(`${addDaysISO(toISO, 1)}T00:00:00Z`);
  const bw: SQL[] = [gte(bookings.startsAt, from), lt(bookings.startsAt, to)];
  if (!opts.includeCancelled) bw.push(ne(bookings.status, "CANCELLED"));
  if (opts.engineerId) bw.push(eq(bookings.engineerId, opts.engineerId));
  if (opts.customerId) bw.push(eq(bookings.customerId, opts.customerId));
  const vw: SQL[] = [eq(visits.status, "BOOKED"), gte(visits.bookedFor, from), lt(visits.bookedFor, to)];
  if (opts.engineerId) vw.push(eq(visits.engineerId, opts.engineerId));
  if (opts.customerId) vw.push(eq(sites.customerId, opts.customerId));

  const [bs, vs] = await Promise.all([
    db
      .select({ b: bookings, engineer: { name: users.name }, customer: { name: customers.name }, lead: { name: leads.name } })
      .from(bookings)
      .leftJoin(users, eq(users.id, bookings.engineerId))
      .leftJoin(customers, eq(customers.id, bookings.customerId))
      .leftJoin(leads, eq(leads.id, bookings.leadId))
      .where(and(...bw))
      .orderBy(asc(bookings.startsAt)),
    db
      .select({ v: visits, site: sites, customer: { name: customers.name }, engineer: { name: users.name } })
      .from(visits)
      .innerJoin(sites, eq(sites.id, visits.siteId))
      .innerJoin(customers, eq(customers.id, sites.customerId))
      .leftJoin(users, eq(users.id, visits.engineerId))
      .where(and(...vw))
      .orderBy(asc(visits.bookedFor)),
  ]);
  const items: DiaryItem[] = [
    ...bs.map(({ b, engineer, customer, lead }) => ({
      type: "booking" as const,
      id: b.id,
      href: `/diary/${b.id}`,
      title: b.title,
      kindLabel: bookingKindInfo(b.kind).label,
      color: bookingKindInfo(b.kind).color,
      start: b.startsAt,
      end: b.endsAt,
      status: b.status,
      engineerId: b.engineerId,
      engineerName: engineer?.name ?? "",
      customerName: customer?.name ?? lead?.name ?? "",
      location: b.location,
    })),
    ...vs.map(({ v, site, customer, engineer }) => ({
      type: "visit" as const,
      id: v.id,
      href: `/schedule/${v.id}`,
      title: `${serviceKind(v.serviceKind).serviceTitle} – ${site.name}`,
      kindLabel: serviceKind(v.serviceKind).serviceTitle,
      color: VISIT_COLOR,
      start: v.bookedFor!,
      end: new Date(v.bookedFor!.getTime() + 2 * 3600_000),
      status: v.status,
      engineerId: v.engineerId,
      engineerName: engineer?.name ?? "",
      customerName: customer.name,
      location: oneLine(site.addressLines, site.postcode),
    })),
  ];
  return items.filter((i) => todayISO(i.start) >= fromISO && todayISO(i.start) < toISO).sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Everything for the read-only calendar feed (last month to 6 months ahead). */
export async function calendarFeed(companyName: string) {
  const today = todayISO();
  const items = await diaryItems(addDaysISO(today, -31), addDaysISO(today, 183));
  return buildIcs(
    items.map((i) => ({
      uid: `${i.type}-${i.id}@techvu-smart-manager`,
      start: i.start,
      end: i.end,
      summary: `${i.status === "DONE" ? "✓ " : ""}${i.title}${i.engineerName ? ` – ${i.engineerName}` : ""}`,
      location: i.location,
      description: [i.kindLabel, i.customerName && `Customer: ${i.customerName}`, `${env.appUrl}${i.href}`].filter(Boolean).join("\n"),
    })),
    { name: `${companyName} diary` },
  );
}

export async function upcomingForCustomer(customerId: string) {
  const today = todayISO();
  return diaryItems(today, addDaysISO(today, 120), { customerId });
}

export async function staffForDiary() {
  return db.select({ id: users.id, name: users.name }).from(users).where(and(inArray(users.role, ["ADMIN", "ENGINEER"]), eq(users.active, true))).orderBy(asc(users.name));
}
