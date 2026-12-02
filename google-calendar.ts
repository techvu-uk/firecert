import "server-only";
/**
 * One-way sync of diary bookings and booked service visits into the company Google Calendar.
 *
 * Setup: create an OAuth client (Web application) in Google Cloud Console with redirect URI
 * <APP_URL>/api/google/callback, set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then an admin
 * clicks "Connect Google Calendar" in Settings → Calendar.
 *
 * Sync is best-effort: a Google error never blocks saving a booking. Errors are stored on the
 * booking (and on the connection) and shown in the app.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, customers, googleCalendar, leads, sites, users, visits } from "@/db/schema";
import { env } from "@/lib/env";
import { APP_TZ } from "@/lib/dates";
import { bookingKindInfo } from "@/lib/crm";
import { serviceKind } from "@/lib/service-kinds";
import { oneLine } from "@/lib/utils";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/calendar/v3";
export const GOOGLE_SCOPES = "openid email https://www.googleapis.com/auth/calendar.events";

export const googleConfigured = () => !!(env.google.clientId && env.google.clientSecret);
export const redirectUri = () => `${env.appUrl}/api/google/callback`;

// ---- Token encryption ------------------------------------------------------------
const key = () => createHash("sha256").update(`google-calendar:${env.authSecret}`).digest();

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}

export function decryptSecret(token: string): string {
  const [iv, tag, enc] = token.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

// ---- OAuth -----------------------------------------------------------------------
export function authorizationUrl(state: string) {
  const q = new URLSearchParams({
    client_id: env.google.clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GOOGLE_SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${AUTH_URL}?${q}`;
}

/** Exchanges the code from Google's redirect and stores the (encrypted) refresh token. */
export async function connectWithCode(code: string, userId: string) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.google.clientId,
      client_secret: env.google.clientSecret,
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string; expires_in?: number; id_token?: string; error_description?: string };
  if (!res.ok || !json.refresh_token) throw new Error(json.error_description ?? "Google did not return a refresh token – please try connecting again.");
  let email = "";
  if (json.id_token) {
    try {
      email = JSON.parse(Buffer.from(json.id_token.split(".")[1], "base64url").toString("utf8")).email ?? "";
    } catch {
      /* email is only for display */
    }
  }
  const values = { accountEmail: email, refreshTokenEnc: encryptSecret(json.refresh_token), calendarId: "primary", connectedById: userId, lastError: null, connectedAt: new Date() };
  await db.insert(googleCalendar).values({ id: "company", ...values }).onConflictDoUpdate({ target: googleCalendar.id, set: values });
  cached = json.access_token ? { token: json.access_token, expires: Date.now() + (json.expires_in ?? 3000) * 1000 - 60_000 } : null;
}

export async function disconnectGoogle() {
  const [row] = await db.select().from(googleCalendar).where(eq(googleCalendar.id, "company"));
  await db.delete(googleCalendar).where(eq(googleCalendar.id, "company"));
  cached = null;
  if (row) {
    // Best effort: revoke at Google too
    try {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decryptSecret(row.refreshTokenEnc))}`, { method: "POST", signal: AbortSignal.timeout(10_000) });
    } catch {
      /* ignore */
    }
  }
}

export async function connectionStatus() {
  const [row] = await db.select().from(googleCalendar).where(eq(googleCalendar.id, "company"));
  return row ? { connected: true as const, email: row.accountEmail, calendarId: row.calendarId, lastError: row.lastError, connectedAt: row.connectedAt } : { connected: false as const };
}

let cached: { token: string; expires: number } | null = null;

async function accessToken(): Promise<{ token: string; calendarId: string } | null> {
  if (!googleConfigured()) return null;
  const [row] = await db.select().from(googleCalendar).where(eq(googleCalendar.id, "company"));
  if (!row) return null;
  if (cached && cached.expires > Date.now()) return { token: cached.token, calendarId: row.calendarId };
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.google.clientId,
      client_secret: env.google.clientSecret,
      refresh_token: decryptSecret(row.refreshTokenEnc),
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    const msg = json.error === "invalid_grant" ? "Google access was removed or expired – reconnect in Settings → Calendar." : `Google sign-in failed (${json.error ?? res.status}).`;
    await db.update(googleCalendar).set({ lastError: msg }).where(eq(googleCalendar.id, "company"));
    throw new Error(msg);
  }
  cached = { token: json.access_token, expires: Date.now() + (json.expires_in ?? 3000) * 1000 - 60_000 };
  return { token: json.access_token, calendarId: row.calendarId };
}

export interface CalendarEvent {
  summary: string;
  description: string;
  location: string;
  start: Date;
  end: Date;
}

/** Creates or updates an event; returns the Google event id. */
export async function upsertEvent(existingId: string | null, ev: CalendarEvent): Promise<string | null> {
  const auth = await accessToken();
  if (!auth) return null;
  const body = JSON.stringify({
    summary: ev.summary,
    description: ev.description,
    location: ev.location,
    start: { dateTime: ev.start.toISOString(), timeZone: APP_TZ },
    end: { dateTime: ev.end.toISOString(), timeZone: APP_TZ },
  });
  const base = `${API}/calendars/${encodeURIComponent(auth.calendarId)}/events`;
  const headers = { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json" };
  let res = existingId
    ? await fetch(`${base}/${encodeURIComponent(existingId)}`, { method: "PATCH", headers, body, signal: AbortSignal.timeout(20_000) })
    : await fetch(base, { method: "POST", headers, body, signal: AbortSignal.timeout(20_000) });
  // Event deleted in Google meanwhile: create a fresh one
  if (existingId && (res.status === 404 || res.status === 410)) res = await fetch(base, { method: "POST", headers, body, signal: AbortSignal.timeout(20_000) });
  const json = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!res.ok || !json.id) throw new Error(`Google Calendar error ${res.status}: ${json.error?.message ?? "unknown"}`);
  return json.id;
}

export async function deleteEvent(eventId: string) {
  const auth = await accessToken();
  if (!auth) return;
  const res = await fetch(`${API}/calendars/${encodeURIComponent(auth.calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${auth.token}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Google Calendar error ${res.status}`);
}

// ---- Sync helpers ------------------------------------------------------------------
/** Pushes a diary booking to Google (or removes it if cancelled). Never throws. */
export async function syncBooking(bookingId: string) {
  if (!googleConfigured()) return;
  const [row] = await db
    .select({ b: bookings, customer: customers, site: sites, lead: leads, engineer: { name: users.name } })
    .from(bookings)
    .leftJoin(customers, eq(customers.id, bookings.customerId))
    .leftJoin(sites, eq(sites.id, bookings.siteId))
    .leftJoin(leads, eq(leads.id, bookings.leadId))
    .leftJoin(users, eq(users.id, bookings.engineerId))
    .where(eq(bookings.id, bookingId));
  if (!row) return;
  const { b } = row;
  try {
    if (b.status === "CANCELLED") {
      if (b.googleEventId) await deleteEvent(b.googleEventId);
      await db.update(bookings).set({ googleEventId: null, googleSyncError: null }).where(eq(bookings.id, b.id));
      return;
    }
    const who = row.customer?.name ?? row.lead?.name ?? "";
    const id = await upsertEvent(b.googleEventId, {
      summary: `${b.status === "DONE" ? "✓ " : ""}${b.title}${row.engineer?.name ? ` – ${row.engineer.name}` : ""}`,
      description: [bookingKindInfo(b.kind).label, who && `Customer: ${who}`, row.site?.name && `Site: ${row.site.name}`, b.notes, `${env.appUrl}/diary/${b.id}`]
        .filter(Boolean)
        .join("\n"),
      location: b.location || (row.site ? oneLine(row.site.addressLines, row.site.postcode) : row.lead ? oneLine(row.lead.addressLines, row.lead.postcode) : ""),
      start: b.startsAt,
      end: b.endsAt,
    });
    if (id) await db.update(bookings).set({ googleEventId: id, googleSyncError: null }).where(eq(bookings.id, b.id));
  } catch (e) {
    await db.update(bookings).set({ googleSyncError: e instanceof Error ? e.message.slice(0, 300) : "Sync failed" }).where(eq(bookings.id, b.id));
  }
}

/** Pushes a booked service visit to Google (or removes it once it's no longer booked). Never throws. */
export async function syncVisit(visitId: string) {
  if (!googleConfigured()) return;
  const [row] = await db
    .select({ v: visits, site: sites, customer: customers, engineer: { name: users.name } })
    .from(visits)
    .innerJoin(sites, eq(sites.id, visits.siteId))
    .innerJoin(customers, eq(customers.id, sites.customerId))
    .leftJoin(users, eq(users.id, visits.engineerId))
    .where(eq(visits.id, visitId));
  if (!row) return;
  const { v } = row;
  try {
    if (v.status !== "BOOKED" || !v.bookedFor) {
      if (v.googleEventId && v.status !== "COMPLETED") {
        await deleteEvent(v.googleEventId);
        await db.update(visits).set({ googleEventId: null }).where(eq(visits.id, v.id));
      }
      return;
    }
    const start = v.bookedFor;
    const id = await upsertEvent(v.googleEventId, {
      summary: `${serviceKind(v.serviceKind).serviceTitle}: ${row.site.name}${row.engineer?.name ? ` – ${row.engineer.name}` : ""}`,
      description: [`Customer: ${row.customer.name}`, v.notes, `${env.appUrl}/schedule/${v.id}`].filter(Boolean).join("\n"),
      location: oneLine(row.site.addressLines, row.site.postcode),
      start,
      end: new Date(start.getTime() + 2 * 3600_000),
    });
    if (id) await db.update(visits).set({ googleEventId: id }).where(eq(visits.id, v.id));
  } catch {
    /* error recorded on the connection by accessToken(); visits have no error column */
  }
}
