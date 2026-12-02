/**
 * CRM & diary constants and small helpers shared by screens and server code (no database access).
 */
import type { ActivityKind, BookingKind, LeadSource, LeadStatus } from "@/db/schema";
import { toE164 } from "./utils";

type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "draft";

export const LEAD_STATUSES: { value: LeadStatus; label: string; tone: Tone }[] = [
  { value: "NEW", label: "New", tone: "info" },
  { value: "CONTACTED", label: "Contacted", tone: "warn" },
  { value: "CONVERTED", label: "Converted", tone: "good" },
  { value: "LOST", label: "Lost", tone: "bad" },
];
export const LEAD_STATUS_VALUES = LEAD_STATUSES.map((s) => s.value) as [LeadStatus, ...LeadStatus[]];
export const leadStatusInfo = (s: string) => LEAD_STATUSES.find((x) => x.value === s) ?? LEAD_STATUSES[0];

export const LEAD_SOURCES: { value: LeadSource; label: string }[] = [
  { value: "PHONE", label: "Phone call" },
  { value: "EMAIL", label: "Email" },
  { value: "WEBSITE", label: "Website form" },
  { value: "TRADE_SITE", label: "Trade site (Checkatrade, Bark…)" },
  { value: "REFERRAL", label: "Referral / word of mouth" },
  { value: "OTHER", label: "Other" },
];
export const LEAD_SOURCE_VALUES = LEAD_SOURCES.map((s) => s.value) as [LeadSource, ...LeadSource[]];
export const leadSourceLabel = (s: string) => LEAD_SOURCES.find((x) => x.value === s)?.label ?? s;

export const ACTIVITY_KINDS: { value: ActivityKind; label: string; icon: string }[] = [
  { value: "CALL", label: "Phone call", icon: "📞" },
  { value: "EMAIL", label: "Email", icon: "✉️" },
  { value: "WHATSAPP", label: "WhatsApp", icon: "💬" },
  { value: "SMS", label: "Text message", icon: "📱" },
  { value: "MEETING", label: "Meeting / visit", icon: "🤝" },
  { value: "NOTE", label: "Note", icon: "📝" },
];
export const ACTIVITY_KIND_VALUES = ACTIVITY_KINDS.map((s) => s.value) as [ActivityKind, ...ActivityKind[]];
export const activityInfo = (k: string) => ACTIVITY_KINDS.find((x) => x.value === k) ?? ACTIVITY_KINDS[5];

/** Diary appointment types, with a default length and a colour for the diary. */
export const BOOKING_KINDS: { value: BookingKind; label: string; minutes: number; color: string }[] = [
  { value: "SURVEY", label: "Site survey", minutes: 60, color: "bg-sky-100 border-sky-300 text-sky-900" },
  { value: "INSTALLATION", label: "Installation", minutes: 480, color: "bg-amber-100 border-amber-300 text-amber-900" },
  { value: "SERVICE", label: "Service / inspection", minutes: 120, color: "bg-emerald-100 border-emerald-300 text-emerald-900" },
  { value: "CALLOUT", label: "Call-out / fault", minutes: 120, color: "bg-rose-100 border-rose-300 text-rose-900" },
  { value: "MEETING", label: "Meeting", minutes: 60, color: "bg-violet-100 border-violet-300 text-violet-900" },
  { value: "OTHER", label: "Other", minutes: 60, color: "bg-ink-100 border-ink-300 text-ink-900" },
];
export const BOOKING_KIND_VALUES = BOOKING_KINDS.map((s) => s.value) as [BookingKind, ...BookingKind[]];
export const bookingKindInfo = (k: string) => BOOKING_KINDS.find((x) => x.value === k) ?? BOOKING_KINDS[5];
/** Booked service visits (from the schedule) shown in the diary. */
export const VISIT_COLOR = "bg-emerald-50 border-emerald-300 text-emerald-900 border-dashed";

/**
 * Link that opens WhatsApp (app or web) with a message ready to send from your own number.
 * Returns null if the phone number can't be read.
 */
export function whatsAppLink(phone: string, text: string): string | null {
  const e164 = toE164(phone);
  if (!e164) return null;
  return `https://wa.me/${e164.replace(/^\+/, "")}?text=${encodeURIComponent(text)}`;
}

// ---- Calendar files (.ics) -----------------------------------------------------
const icsEsc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** Lines longer than 75 octets must be folded (RFC 5545). */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest, "utf8") > 74) {
    let cut = 74;
    while (Buffer.byteLength(rest.slice(0, cut), "utf8") > 74) cut--;
    out.push(rest.slice(0, cut));
    rest = " " + rest.slice(cut);
  }
  out.push(rest);
  return out.join("\r\n");
}

export interface IcsEvent {
  uid: string;
  start: Date;
  end: Date;
  summary: string;
  description?: string;
  location?: string;
  cancelled?: boolean;
  sequence?: number;
}

export function buildIcs(events: IcsEvent[], opts: { name?: string; method?: "PUBLISH" | "REQUEST" | "CANCEL" } = {}): string {
  const now = icsDate(new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TechVu//Smart Manager//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${opts.method ?? "PUBLISH"}`,
    ...(opts.name ? [`X-WR-CALNAME:${icsEsc(opts.name)}`] : []),
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${now}`,
      `DTSTART:${icsDate(e.start)}`,
      `DTEND:${icsDate(e.end)}`,
      `SUMMARY:${icsEsc(e.summary)}`,
      ...(e.description ? [`DESCRIPTION:${icsEsc(e.description)}`] : []),
      ...(e.location ? [`LOCATION:${icsEsc(e.location)}`] : []),
      `SEQUENCE:${e.sequence ?? 0}`,
      `STATUS:${e.cancelled ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
