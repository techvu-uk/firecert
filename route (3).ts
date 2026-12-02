import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings } from "@/db/schema";
import { calendarFeed } from "@/server/services/bookings";

export const dynamic = "force-dynamic";

/** Read-only calendar feed for Google/Outlook/Apple "subscribe by URL". The token is the password. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/i, "");
  const [c] = await db.select().from(companySettings).where(eq(companySettings.id, "company"));
  const expected = c?.calendarFeedToken ?? "";
  const ok = expected.length >= 16 && token.length === expected.length && timingSafeEqual(Buffer.from(token), Buffer.from(expected));
  if (!ok) return new Response("Not found", { status: 404 });
  const ics = await calendarFeed(c.name);
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300" } });
}
