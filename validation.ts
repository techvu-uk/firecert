/** Input schemas for admin screens (customers, sites, users, settings). */
import { z } from "zod";
import { PANEL_GRADES, buildResidentialCategory } from "@/lib/premises";
import { PRIORITY_VALUES, STAGE_VALUES, parseHours } from "@/lib/projects";
import { ACTIVITY_KIND_VALUES, BOOKING_KIND_VALUES, LEAD_SOURCE_VALUES, LEAD_STATUS_VALUES } from "@/lib/crm";
import { ukLocalToDate } from "@/lib/dates";

const text = (max = 200) => z.string().trim().max(max, `Maximum ${max} characters`);
const optEmail = z
  .string()
  .trim()
  .max(200)
  .refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email address");
const optPhone = z
  .string()
  .trim()
  .max(40)
  .refine((v) => v === "" || /^[+\d][\d\s()-]{6,}$/.test(v), "Enter a valid phone number");
const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
const optDate = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter a valid date");

export const customerSchema = z
  .object({
    name: text().min(1, "Required"),
    accountRef: text(50),
    addressLines: text(500),
    postcode: text(12),
    contactName: text(),
    contactEmail: optEmail,
    contactPhone: optPhone,
    notifyEmail: checkbox,
    notifySms: checkbox,
    notifyWhatsapp: checkbox,
    notes: text(5000),
  })
  .superRefine((v, ctx) => {
    if ((v.notifySms || v.notifyWhatsapp) && !v.contactPhone)
      ctx.addIssue({ code: "custom", path: ["contactPhone"], message: "Phone number needed for SMS/WhatsApp reminders" });
    if (v.notifyEmail && !v.contactEmail)
      ctx.addIssue({ code: "custom", path: ["contactEmail"], message: "Email needed for email reminders" });
  });

export const SYSTEM_CATEGORIES = ["M", "L1", "L2", "L3", "L4", "L5", "P1", "P2", "L1/M", "L2/M", "L3/M", "L4/M", "L5/M", "P1/M", "P2/M", "LD1 – Grade A", "LD2 – Grade A", "LD3 – Grade A", "L2 – Grade A"];

const siteFields = z.object({
  name: text().min(1, "Required"),
  addressLines: text(500).min(1, "Required"),
  postcode: text(12).min(1, "Required"),
  contactName: text(),
  contactEmail: optEmail,
  contactPhone: optPhone,
  premisesType: z.enum(["COMMERCIAL", "RESIDENTIAL"]).catch("COMMERCIAL"),
  systemCategory: text(40).default(""),
  residentialGrade: z.enum(["", "A", "C", "D1", "D2", "F1", "F2"]).catch(""),
  residentialLife: z.enum(["", "LD1", "LD2", "LD3", "NONE"]).catch(""),
  residentialProperty: z.enum(["", "NONE", "PD1", "PD2"]).catch("NONE"),
  systemType: text(50).default(""),
  panelMake: text().default(""),
  panelModel: text().default(""),
  panelLocation: text().default(""),
  zoneCount: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().int("Whole number").min(0).max(9999).nullable(),
  ),
  arcConnected: checkbox,
  arcDetails: text().default(""),
  serviceIntervalMonths: z.preprocess((v) => Number(v), z.number().int().min(1, "1–24 months").max(24, "1–24 months")),
  assignedEngineerId: z.string().trim(),
  accessNotes: text(5000),
  nextServiceDue: optDate,
  nextElDue: optDate,
})
  .superRefine((v, ctx) => {
    if (v.premisesType !== "RESIDENTIAL") return;
    if (!v.residentialGrade) ctx.addIssue({ code: "custom", path: ["residentialGrade"], message: "Choose the grade" });
    if (!v.residentialLife) ctx.addIssue({ code: "custom", path: ["residentialLife"], message: "Choose the category" });
  });

/** Site form input. Residential sites store "LD2 – Grade D1" in systemCategory and drop fields that don't apply. */
export const siteSchema = siteFields.transform(({ residentialGrade, residentialLife, residentialProperty, ...v }) => {
  if (v.premisesType !== "RESIDENTIAL") return v;
  const hasPanel = PANEL_GRADES.includes(residentialGrade);
  return {
    ...v,
    systemCategory: buildResidentialCategory(residentialGrade, residentialLife, residentialProperty),
    panelMake: hasPanel ? v.panelMake : "",
    panelModel: hasPanel ? v.panelModel : "",
    panelLocation: hasPanel ? v.panelLocation : "",
    zoneCount: residentialGrade === "A" ? v.zoneCount : null,
  };
});

export const userSchema = z.object({
  name: text().min(1, "Required"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  phone: optPhone,
  role: z.enum(["ADMIN", "ENGINEER"]),
  position: text(),
  qualification: text(),
  active: checkbox,
});

export const portalUserSchema = z.object({
  name: text().min(1, "Required"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export const settingsSchema = z.object({
  name: text().min(1, "Required"),
  addressLines: text(500),
  phone: optPhone,
  email: optEmail,
  website: text(),
  certificationBody: text(),
  certificationNo: text(50),
  certPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{1,6}$/, "1–6 letters"),
  defaultServiceMonths: z.preprocess((v) => Number(v), z.number().int().min(1).max(24)),
  tagline: text(),
  companyRegNo: text(30),
  mobile: optPhone,
});

// ---- Projects & tasks --------------------------------------------------------
const optId = z.string().trim().max(64).default("");
const optDateOrNull = optDate.default("").transform((v) => v || null);

export const projectSchema = z.object({
  title: text().min(1, "Required"),
  customerId: z.string().trim().min(1, "Choose a customer"),
  siteId: optId.transform((v) => v || null),
  stage: z.enum(STAGE_VALUES).catch("ENQUIRY"),
  ownerId: optId.transform((v) => v || null),
  value: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || /^\d{1,9}(\.\d{1,2})?$/.test(v.replace(/[£,\s]/g, "")), "Enter an amount, e.g. 4500")
    .transform((v) => (v === "" ? null : Math.round(Number(v.replace(/[£,\s]/g, "")) * 100))),
  startDate: optDateOrNull,
  targetDate: optDateOrNull,
  description: text(5000).default(""),
});

export const taskSchema = z.object({
  title: text().min(1, "Required"),
  notes: text(5000).default(""),
  leadId: optId.transform((v) => v || null),
  projectId: optId.transform((v) => v || null),
  customerId: optId.transform((v) => v || null),
  siteId: optId.transform((v) => v || null),
  assigneeId: optId.transform((v) => v || null),
  dueDate: optDateOrNull,
  priority: z.enum(PRIORITY_VALUES).catch("NORMAL"),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE"]).catch("TODO"),
  /** One checklist item per line; "[x] " marks an item done. */
  checklistText: text(5000).default(""),
});

export function parseChecklist(text: string) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 50)
    .map((l) => {
      const m = l.match(/^\[(x| )\]\s*(.*)$/i);
      return m ? { text: m[2].slice(0, 300), done: m[1].toLowerCase() === "x" } : { text: l.slice(0, 300), done: false };
    })
    .filter((i) => i.text);
}

export const noteSchema = z.object({ body: text(5000).min(1, "Write a note first") });

export const timeSchema = z.object({
  workDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date"),
  hours: z
    .string()
    .trim()
    .refine((v) => {
      const m = parseHours(v);
      return m !== null && m > 0 && m <= 24 * 60;
    }, "Enter hours, e.g. 1.5 or 1:30")
    .transform((v) => parseHours(v)!),
  userId: optId,
  taskId: optId.transform((v) => v || null),
  note: text(500).default(""),
});

// ---- CRM & diary -------------------------------------------------------------
const pounds = z
  .string()
  .trim()
  .default("")
  .refine((v) => v === "" || /^\d{1,9}(\.\d{1,2})?$/.test(v.replace(/[£,\s]/g, "")), "Enter an amount, e.g. 4500")
  .transform((v) => (v === "" ? null : Math.round(Number(v.replace(/[£,\s]/g, "")) * 100)));

export const leadSchema = z
  .object({
    name: text().min(1, "Required"),
    company: text().default(""),
    email: optEmail.default(""),
    phone: optPhone.default(""),
    addressLines: text(500).default(""),
    postcode: text(12).default(""),
    source: z.enum(LEAD_SOURCE_VALUES).catch("PHONE"),
    sourceDetail: text().default(""),
    status: z.enum(LEAD_STATUS_VALUES).catch("NEW"),
    description: text(5000).default(""),
    value: pounds,
    ownerId: optId.transform((v) => v || null),
    lostReason: text(500).default(""),
  })
  .superRefine((v, ctx) => {
    if (!v.email && !v.phone) ctx.addIssue({ code: "custom", path: ["phone"], message: "Add a phone number or email so you can get back to them" });
  });

export const activitySchema = z.object({
  kind: z.enum(ACTIVITY_KIND_VALUES).catch("NOTE"),
  body: text(5000).min(1, "Write what happened"),
});

const ukDateTime = z
  .string()
  .trim()
  .refine((v) => ukLocalToDate(v) !== null, "Choose a date and time")
  .transform((v) => ukLocalToDate(v)!);

export const bookingSchema = z
  .object({
    kind: z.enum(BOOKING_KIND_VALUES).catch("SURVEY"),
    title: text().default(""),
    startsAt: ukDateTime,
    durationMinutes: z.preprocess((v) => Number(v), z.number().int().min(15, "At least 15 minutes").max(14 * 24 * 60, "Too long")),
    engineerId: optId.transform((v) => v || null),
    customerId: optId.transform((v) => v || null),
    siteId: optId.transform((v) => v || null),
    projectId: optId.transform((v) => v || null),
    leadId: optId.transform((v) => v || null),
    location: text(500).default(""),
    notes: text(5000).default(""),
    notifyCustomer: checkbox,
  })
  .transform(({ durationMinutes, ...v }) => ({ ...v, endsAt: new Date(v.startsAt.getTime() + durationMinutes * 60_000) }));

export const convertLeadSchema = z
  .object({
    mode: z.enum(["new", "existing"]).catch("new"),
    customerId: optId,
    customerName: text().default(""),
    siteName: text().default(""),
    createProject: checkbox,
    projectTitle: text().default(""),
  })
  .superRefine((v, ctx) => {
    if (v.mode === "existing" && !v.customerId) ctx.addIssue({ code: "custom", path: ["customerId"], message: "Choose the customer" });
    if (v.mode === "new" && !v.customerName) ctx.addIssue({ code: "custom", path: ["customerName"], message: "Required" });
    if (v.createProject && !v.projectTitle) ctx.addIssue({ code: "custom", path: ["projectTitle"], message: "Required" });
  });

/** Public website enquiry. Lengths are kept tight because anyone can submit it. */
export const enquirySchema = z
  .object({
    name: text(120).min(1, "Please tell us your name"),
    company: text(120).default(""),
    email: optEmail.default(""),
    phone: optPhone.default(""),
    postcode: text(12).default(""),
    message: text(3000).min(5, "Please tell us a little about what you need"),
  })
  .superRefine((v, ctx) => {
    if (!v.email && !v.phone) ctx.addIssue({ code: "custom", path: ["phone"], message: "Please give a phone number or email" });
  });

export function formToObject(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  fd.forEach((v, k) => {
    if (typeof v === "string" && !k.startsWith("$ACTION")) o[k] = v;
  });
  return o;
}
