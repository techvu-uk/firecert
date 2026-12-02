/**
 * Database schema (PostgreSQL, Drizzle ORM).
 *
 * To change the database: edit this file, then run `npm run db:generate -- --name <change>`
 * to produce a SQL migration in /drizzle, and `npm run db:migrate` to apply it.
 */
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  date,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const roleEnum = pgEnum("role", ["ADMIN", "ENGINEER", "CUSTOMER"]);
export const visitTypeEnum = pgEnum("visit_type", ["SERVICE", "INSTALLATION", "REMEDIAL", "OTHER"]);
export const visitStatusEnum = pgEnum("visit_status", ["DUE", "BOOKED", "COMPLETED", "CANCELLED"]);
export const certStatusEnum = pgEnum("certificate_status", ["DRAFT", "ISSUED", "VOID"]);
export const tokenTypeEnum = pgEnum("token_type", ["INVITE", "RESET"]);
export const projectStageEnum = pgEnum("project_stage", [
  "ENQUIRY",
  "SURVEY",
  "QUOTED",
  "WON",
  "IN_PROGRESS",
  "COMMISSIONING",
  "COMPLETE",
  "INVOICED",
  "CLOSED",
  "LOST",
]);
export const taskStatusEnum = pgEnum("task_status", ["TODO", "IN_PROGRESS", "DONE"]);
export const taskPriorityEnum = pgEnum("task_priority", ["LOW", "NORMAL", "HIGH", "URGENT"]);
export const leadStatusEnum = pgEnum("lead_status", ["NEW", "CONTACTED", "CONVERTED", "LOST"]);
export const leadSourceEnum = pgEnum("lead_source", ["PHONE", "EMAIL", "WEBSITE", "TRADE_SITE", "REFERRAL", "OTHER"]);
export const activityKindEnum = pgEnum("activity_kind", ["NOTE", "CALL", "EMAIL", "MEETING", "WHATSAPP", "SMS"]);
export const bookingKindEnum = pgEnum("booking_kind", ["SURVEY", "INSTALLATION", "SERVICE", "CALLOUT", "MEETING", "OTHER"]);
export const bookingStatusEnum = pgEnum("booking_status", ["BOOKED", "DONE", "CANCELLED"]);

export type Role = (typeof roleEnum.enumValues)[number];
export type VisitType = (typeof visitTypeEnum.enumValues)[number];
export type VisitStatus = (typeof visitStatusEnum.enumValues)[number];
export type CertificateStatus = (typeof certStatusEnum.enumValues)[number];
export type ProjectStage = (typeof projectStageEnum.enumValues)[number];
export type TaskStatus = (typeof taskStatusEnum.enumValues)[number];
export type TaskPriority = (typeof taskPriorityEnum.enumValues)[number];
export type LeadStatus = (typeof leadStatusEnum.enumValues)[number];
export type LeadSource = (typeof leadSourceEnum.enumValues)[number];
export type ActivityKind = (typeof activityKindEnum.enumValues)[number];
export type BookingKind = (typeof bookingKindEnum.enumValues)[number];
export type BookingStatus = (typeof bookingStatusEnum.enumValues)[number];

// ---------------------------------------------------------------------------
// Company settings (single row, id = "company")
// ---------------------------------------------------------------------------
export const companySettings = pgTable("company_settings", {
  id: text("id").primaryKey().default("company"),
  name: text("name").notNull().default("TechVu Fire & Security"),
  addressLines: text("address_lines").notNull().default(""),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  website: text("website").notNull().default(""),
  certificationBody: text("certification_body").notNull().default(""),
  certificationNo: text("certification_no").notNull().default(""),
  certPrefix: text("cert_prefix").notNull().default("TV"),
  defaultServiceMonths: integer("default_service_months").notNull().default(6),
  tagline: text("tagline").notNull().default(""),
  companyRegNo: text("company_reg_no").notNull().default(""),
  mobile: text("mobile").notNull().default(""),
  /** Secret token for the read-only calendar feed (/api/calendar/<token>.ics). */
  calendarFeedToken: text("calendar_feed_token"),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Customers & users
// ---------------------------------------------------------------------------
export const customers = pgTable(
  "customers",
  {
    id: id(),
    name: text("name").notNull(),
    accountRef: text("account_ref"),
    addressLines: text("address_lines").notNull().default(""),
    postcode: text("postcode").notNull().default(""),
    contactName: text("contact_name").notNull().default(""),
    contactEmail: text("contact_email").notNull().default(""),
    contactPhone: text("contact_phone").notNull().default(""),
    notifyEmail: boolean("notify_email").notNull().default(true),
    notifySms: boolean("notify_sms").notNull().default(false),
    notifyWhatsapp: boolean("notify_whatsapp").notNull().default(false),
    notes: text("notes").notNull().default(""),
    archived: boolean("archived").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("customers_account_ref_uq").on(t.accountRef), index("customers_name_idx").on(t.name)],
);

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    phone: text("phone").notNull().default(""),
    role: roleEnum("role").notNull(),
    passwordHash: text("password_hash"),
    active: boolean("active").notNull().default(true),
    position: text("position").notNull().default(""),
    qualification: text("qualification").notNull().default(""),
    customerId: text("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`), index("users_customer_idx").on(t.customerId)],
);

export const authTokens = pgTable("auth_tokens", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  type: tokenTypeEnum("type").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Sites
// ---------------------------------------------------------------------------
export const sites = pgTable(
  "sites",
  {
    id: id(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    addressLines: text("address_lines").notNull().default(""),
    postcode: text("postcode").notNull().default(""),
    contactName: text("contact_name").notNull().default(""),
    contactEmail: text("contact_email").notNull().default(""),
    contactPhone: text("contact_phone").notNull().default(""),
    // COMMERCIAL (BS 5839-1) or RESIDENTIAL (BS 5839-6)
    premisesType: text("premises_type").notNull().default("COMMERCIAL"),
    systemCategory: text("system_category").notNull().default(""),
    systemType: text("system_type").notNull().default(""),
    panelMake: text("panel_make").notNull().default(""),
    panelModel: text("panel_model").notNull().default(""),
    panelLocation: text("panel_location").notNull().default(""),
    zoneCount: integer("zone_count"),
    arcConnected: boolean("arc_connected").notNull().default(false),
    arcDetails: text("arc_details").notNull().default(""),
    serviceIntervalMonths: integer("service_interval_months").notNull().default(6),
    lastServiceDate: date("last_service_date"),
    assignedEngineerId: text("assigned_engineer_id").references(() => users.id, { onDelete: "set null" }),
    accessNotes: text("access_notes").notNull().default(""),
    archived: boolean("archived").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sites_customer_idx").on(t.customerId)],
);

// A visit is a planned or completed attendance. Each active site has at most one
// open SERVICE visit (status DUE or BOOKED) representing its next service.
export const visits = pgTable(
  "visits",
  {
    id: id(),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    type: visitTypeEnum("type").notNull().default("SERVICE"),
    // Which recurring service this is (see src/lib/service-kinds.ts)
    serviceKind: text("service_kind").notNull().default("FIRE_ALARM"),
    status: visitStatusEnum("status").notNull().default("DUE"),
    dueDate: date("due_date").notNull(),
    bookedFor: timestamp("booked_for", { withTimezone: true }),
    engineerId: text("engineer_id").references(() => users.id, { onDelete: "set null" }),
    notes: text("notes").notNull().default(""),
    /** Google Calendar event for this booked visit (if calendar sync is on). */
    googleEventId: text("google_event_id"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // Date the service was actually carried out (from the certificate)
    serviceDate: date("service_date"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("visits_site_status_idx").on(t.siteId, t.status),
    index("visits_due_idx").on(t.dueDate),
    // Guarantees one open service visit per site per service kind
    uniqueIndex("visits_one_open_service_uq")
      .on(t.siteId, t.serviceKind)
      .where(sql`${t.type} = 'SERVICE' AND ${t.status} IN ('DUE','BOOKED')`),
  ],
);

// ---------------------------------------------------------------------------
// Certificates
// ---------------------------------------------------------------------------
export const certificates = pgTable(
  "certificates",
  {
    id: id(),
    number: text("number").unique(),
    formId: text("form_id").notNull(),
    formVersion: integer("form_version").notNull(),
    status: certStatusEnum("status").notNull().default("DRAFT"),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "restrict" }),
    visitId: text("visit_id").references(() => visits.id, { onDelete: "set null" }),
    // Optional link to the project this certificate belongs to
    projectId: text("project_id").references((): AnyPgColumn => projects.id, { onDelete: "set null" }),
    engineerId: text("engineer_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    outcome: text("outcome"),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    pdfKey: text("pdf_key"),
    pdfSha256: text("pdf_sha256"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
    supersedesId: text("supersedes_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("certs_site_status_idx").on(t.siteId, t.status),
    index("certs_status_issued_idx").on(t.status, t.issuedAt),
  ],
);

export const attachments = pgTable(
  "attachments",
  {
    id: id(),
    certificateId: text("certificate_id")
      .notNull()
      .references(() => certificates.id, { onDelete: "cascade" }),
    fieldName: text("field_name").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    caption: text("caption").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("attachments_cert_idx").on(t.certificateId)],
);

export const certificateSequences = pgTable("certificate_sequences", {
  year: integer("year").primaryKey(),
  lastNumber: integer("last_number").notNull().default(0),
});

// ---------------------------------------------------------------------------
// Projects & tasks
// ---------------------------------------------------------------------------
/** Running counters for document numbers (e.g. "project" -> P-0001). */
export const counters = pgTable("counters", {
  key: text("key").primaryKey(),
  lastNumber: integer("last_number").notNull().default(0),
});

export const projects = pgTable(
  "projects",
  {
    id: id(),
    number: text("number").notNull().unique(),
    title: text("title").notNull(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    siteId: text("site_id").references(() => sites.id, { onDelete: "set null" }),
    stage: projectStageEnum("stage").notNull().default("ENQUIRY"),
    ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
    /** Estimated value in pence (whole pounds entered on screen). */
    valuePence: integer("value_pence"),
    startDate: date("start_date"),
    targetDate: date("target_date"),
    description: text("description").notNull().default(""),
    stageChangedAt: timestamp("stage_changed_at", { withTimezone: true }).notNull().defaultNow(),
    archived: boolean("archived").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("projects_stage_idx").on(t.stage), index("projects_customer_idx").on(t.customerId), index("projects_site_idx").on(t.siteId)],
);

export type ChecklistItem = { text: string; done: boolean };

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    title: text("title").notNull(),
    notes: text("notes").notNull().default(""),
    projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
    customerId: text("customer_id").references(() => customers.id, { onDelete: "set null" }),
    siteId: text("site_id").references(() => sites.id, { onDelete: "set null" }),
    leadId: text("lead_id").references((): AnyPgColumn => leads.id, { onDelete: "set null" }),
    assigneeId: text("assignee_id").references(() => users.id, { onDelete: "set null" }),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    dueDate: date("due_date"),
    priority: taskPriorityEnum("priority").notNull().default("NORMAL"),
    status: taskStatusEnum("status").notNull().default("TODO"),
    checklist: jsonb("checklist").$type<ChecklistItem[]>().notNull().default([]),
    sortOrder: integer("sort_order").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedById: text("completed_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("tasks_assignee_status_idx").on(t.assigneeId, t.status),
    index("tasks_project_idx").on(t.projectId),
    index("tasks_due_idx").on(t.status, t.dueDate),
  ],
);

/** Project activity timeline: notes plus automatic entries (stage changes, tasks completed). */
export const projectNotes = pgTable(
  "project_notes",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    kind: text("kind").notNull().default("NOTE"), // NOTE | STAGE | TASK | CREATED
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("project_notes_project_idx").on(t.projectId, t.createdAt)],
);

/** Hours worked, for job costing and reports. */
export const timeEntries = pgTable(
  "time_entries",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    taskId: text("task_id").references(() => tasks.id, { onDelete: "set null" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    workDate: date("work_date").notNull(),
    minutes: integer("minutes").notNull(),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("time_project_idx").on(t.projectId), index("time_user_date_idx").on(t.userId, t.workDate)],
);

// ---------------------------------------------------------------------------
// CRM: leads, activity timeline, bookings, calendar sync
// ---------------------------------------------------------------------------
export const leads = pgTable(
  "leads",
  {
    id: id(),
    number: text("number").notNull().unique(),
    status: leadStatusEnum("status").notNull().default("NEW"),
    source: leadSourceEnum("source").notNull().default("PHONE"),
    /** e.g. "Checkatrade", "Referred by Acme" */
    sourceDetail: text("source_detail").notNull().default(""),
    name: text("name").notNull(),
    company: text("company").notNull().default(""),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    addressLines: text("address_lines").notNull().default(""),
    postcode: text("postcode").notNull().default(""),
    description: text("description").notNull().default(""),
    valuePence: integer("value_pence"),
    ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
    customerId: text("customer_id").references(() => customers.id, { onDelete: "set null" }),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    lostReason: text("lost_reason").notNull().default(""),
    convertedAt: timestamp("converted_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("leads_status_idx").on(t.status, t.createdAt), index("leads_customer_idx").on(t.customerId)],
);

/** Calls, emails, notes etc. against a customer and/or lead. */
export const activities = pgTable(
  "activities",
  {
    id: id(),
    kind: activityKindEnum("kind").notNull().default("NOTE"),
    body: text("body").notNull(),
    customerId: text("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    leadId: text("lead_id").references(() => leads.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index("activities_customer_idx").on(t.customerId, t.occurredAt), index("activities_lead_idx").on(t.leadId, t.occurredAt)],
);

/** Diary appointments (surveys, installs, call-outs, meetings). Service visits stay in `visits`. */
export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    kind: bookingKindEnum("kind").notNull().default("SURVEY"),
    title: text("title").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: bookingStatusEnum("status").notNull().default("BOOKED"),
    engineerId: text("engineer_id").references(() => users.id, { onDelete: "set null" }),
    customerId: text("customer_id").references(() => customers.id, { onDelete: "set null" }),
    siteId: text("site_id").references(() => sites.id, { onDelete: "set null" }),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
    location: text("location").notNull().default(""),
    notes: text("notes").notNull().default(""),
    /** Email the customer a confirmation and a reminder the day before. */
    notifyCustomer: boolean("notify_customer").notNull().default(true),
    confirmationSentAt: timestamp("confirmation_sent_at", { withTimezone: true }),
    googleEventId: text("google_event_id"),
    googleSyncError: text("google_sync_error"),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("bookings_starts_idx").on(t.startsAt), index("bookings_engineer_idx").on(t.engineerId, t.startsAt), index("bookings_customer_idx").on(t.customerId)],
);

/** Company Google Calendar connection (single row, id = "company"). */
export const googleCalendar = pgTable("google_calendar", {
  id: text("id").primaryKey().default("company"),
  accountEmail: text("account_email").notNull().default(""),
  /** Refresh token, encrypted with a key derived from AUTH_SECRET. */
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  calendarId: text("calendar_id").notNull().default("primary"),
  connectedById: text("connected_by_id").references(() => users.id, { onDelete: "set null" }),
  lastError: text("last_error"),
  connectedAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Notifications & audit
// ---------------------------------------------------------------------------
export const notificationLogs = pgTable(
  "notification_logs",
  {
    id: id(),
    kind: text("kind").notNull(),
    channel: text("channel").notNull(),
    recipient: text("recipient").notNull(),
    status: text("status").notNull(),
    error: text("error"),
    subject: text("subject").notNull().default(""),
    visitId: text("visit_id").references(() => visits.id, { onDelete: "set null" }),
    certificateId: text("certificate_id").references(() => certificates.id, { onDelete: "set null" }),
    // Prevents the same reminder reaching the same person twice
    dedupeKey: text("dedupe_key").unique(),
    createdAt: createdAt(),
  },
  (t) => [index("notif_visit_idx").on(t.visitId), index("notif_created_idx").on(t.createdAt)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId)],
);

// ---------------------------------------------------------------------------
// Relations (for db.query.* helpers)
// ---------------------------------------------------------------------------
export const customersRelations = relations(customers, ({ many }) => ({
  sites: many(sites),
  users: many(users),
}));

export const usersRelations = relations(users, ({ one }) => ({
  customer: one(customers, { fields: [users.customerId], references: [customers.id] }),
}));

export const sitesRelations = relations(sites, ({ one, many }) => ({
  customer: one(customers, { fields: [sites.customerId], references: [customers.id] }),
  assignedEngineer: one(users, { fields: [sites.assignedEngineerId], references: [users.id] }),
  visits: many(visits),
  certificates: many(certificates),
}));

export const visitsRelations = relations(visits, ({ one }) => ({
  site: one(sites, { fields: [visits.siteId], references: [sites.id] }),
  engineer: one(users, { fields: [visits.engineerId], references: [users.id] }),
}));

export const certificatesRelations = relations(certificates, ({ one, many }) => ({
  site: one(sites, { fields: [certificates.siteId], references: [sites.id] }),
  engineer: one(users, { fields: [certificates.engineerId], references: [users.id] }),
  visit: one(visits, { fields: [certificates.visitId], references: [visits.id] }),
  attachments: many(attachments),
}));

export const attachmentsRelations = relations(attachments, ({ one }) => ({
  certificate: one(certificates, { fields: [attachments.certificateId], references: [certificates.id] }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  customer: one(customers, { fields: [projects.customerId], references: [customers.id] }),
  site: one(sites, { fields: [projects.siteId], references: [sites.id] }),
  owner: one(users, { fields: [projects.ownerId], references: [users.id] }),
  tasks: many(tasks),
}));

export const tasksRelations = relations(tasks, ({ one }) => ({
  project: one(projects, { fields: [tasks.projectId], references: [projects.id] }),
  assignee: one(users, { fields: [tasks.assigneeId], references: [users.id] }),
  customer: one(customers, { fields: [tasks.customerId], references: [customers.id] }),
  site: one(sites, { fields: [tasks.siteId], references: [sites.id] }),
}));

export const leadsRelations = relations(leads, ({ one }) => ({
  owner: one(users, { fields: [leads.ownerId], references: [users.id] }),
  customer: one(customers, { fields: [leads.customerId], references: [customers.id] }),
  project: one(projects, { fields: [leads.projectId], references: [projects.id] }),
}));

export type Customer = typeof customers.$inferSelect;
export type User = typeof users.$inferSelect;
export type Site = typeof sites.$inferSelect;
export type Visit = typeof visits.$inferSelect;
export type Certificate = typeof certificates.$inferSelect;
export type Attachment = typeof attachments.$inferSelect;
export type CompanySettings = typeof companySettings.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type ProjectNote = typeof projectNotes.$inferSelect;
export type TimeEntry = typeof timeEntries.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type Activity = typeof activities.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
