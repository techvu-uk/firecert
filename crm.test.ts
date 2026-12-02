import { describe, expect, it, vi } from "vitest";
import { buildIcs, whatsAppLink, LEAD_SOURCES, BOOKING_KINDS } from "@/lib/crm";
import { bookingSchema, enquirySchema, leadSchema, convertLeadSchema } from "@/server/validation";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL ??= "postgres://u:p@localhost:1/none";
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-123";

describe("WhatsApp links", () => {
  it("open a chat with the message written", () => {
    expect(whatsAppLink("07700 900123", "Hi Jane, booked for 10am")).toBe("https://wa.me/447700900123?text=Hi%20Jane%2C%20booked%20for%2010am");
    expect(whatsAppLink("+44 20 7946 0000", "x")).toBe("https://wa.me/442079460000?text=x");
    expect(whatsAppLink("not a number", "x")).toBeNull();
  });
});

describe("calendar files", () => {
  it("escape text and fold long lines", () => {
    const ics = buildIcs([
      { uid: "b1@x", start: new Date("2026-12-03T10:00:00Z"), end: new Date("2026-12-03T11:00:00Z"), summary: "Survey, Acme; floor 1", location: "22 Station Road, Croydon", description: "x".repeat(200) },
    ]);
    expect(ics).toContain("DTSTART:20261203T100000Z");
    expect(ics).toContain("SUMMARY:Survey\\, Acme\\; floor 1");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
  });
});

describe("CRM form checks", () => {
  it("enquiries need a phone or email", () => {
    const r = leadSchema.safeParse({ name: "Tom", source: "PHONE" });
    expect(r.success).toBe(false);
    const ok = leadSchema.parse({ name: "Tom", phone: "07700 900123", source: "WEBSITE", value: "£5,200" });
    expect(ok).toMatchObject({ value: 520000, source: "WEBSITE", status: "NEW", ownerId: null });
    expect(LEAD_SOURCES.map((s) => s.value)).toEqual(["PHONE", "EMAIL", "WEBSITE", "TRADE_SITE", "REFERRAL", "OTHER"]);
  });
  it("bookings work out the end time from the length", () => {
    const b = bookingSchema.parse({ kind: "SURVEY", startsAt: "2026-12-03T10:00", durationMinutes: "90", notifyCustomer: "on" });
    expect(b.startsAt.toISOString()).toBe("2026-12-03T10:00:00.000Z");
    expect(b.endsAt.toISOString()).toBe("2026-12-03T11:30:00.000Z");
    expect(b.notifyCustomer).toBe(true);
    // British Summer Time: 10:00 UK = 09:00 UTC
    expect(bookingSchema.parse({ startsAt: "2027-06-01T10:00", durationMinutes: "60" }).startsAt.toISOString()).toBe("2027-06-01T09:00:00.000Z");
    expect(bookingSchema.safeParse({ startsAt: "", durationMinutes: "60" }).success).toBe(false);
    expect(BOOKING_KINDS.find((k) => k.value === "INSTALLATION")?.minutes).toBe(480);
  });
  it("website enquiries are checked and kept short", () => {
    expect(enquirySchema.safeParse({ name: "A", message: "Need a quote please", email: "a@b.co" }).success).toBe(true);
    expect(enquirySchema.safeParse({ name: "A", message: "Need a quote please" }).success).toBe(false);
    expect(enquirySchema.safeParse({ name: "A".repeat(200), message: "Need a quote", email: "a@b.co" }).success).toBe(false);
  });
  it("converting needs a customer and (optionally) a project title", () => {
    expect(convertLeadSchema.safeParse({ mode: "existing", customerId: "" }).success).toBe(false);
    expect(convertLeadSchema.safeParse({ mode: "new", customerName: "Acme", createProject: "on", projectTitle: "" }).success).toBe(false);
    expect(convertLeadSchema.parse({ mode: "new", customerName: "Acme", createProject: "on", projectTitle: "Install" })).toMatchObject({ createProject: true });
  });
});

describe("Google Calendar", () => {
  it("encrypts the stored token and builds the sign-in link", async () => {
    process.env.GOOGLE_CLIENT_ID = "cid.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "secret";
    process.env.APP_URL = "https://app.example.com";
    const g = await import("@/server/services/google-calendar");
    const enc = g.encryptSecret("1//refresh-token");
    expect(enc).not.toContain("refresh-token");
    expect(g.decryptSecret(enc)).toBe("1//refresh-token");
    const url = new URL(g.authorizationUrl("st4te"));
    expect(url.searchParams.get("redirect_uri")).toBe("https://app.example.com/api/google/callback");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("scope")).toContain("calendar.events");
    expect(url.searchParams.get("state")).toBe("st4te");
  });
});
