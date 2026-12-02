import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { companySettings } from "@/db/schema";
import { env } from "@/lib/env";
import { enquirySchema } from "@/server/validation";
import { createWebEnquiry, enquiryRateLimited } from "@/server/services/leads";

/**
 * Receives the contact form on your own website (plain HTML form, method="post").
 * Sends the visitor back to `return_to` on your website if it's on the same domain as the
 * website in Settings, otherwise to the app's own thank-you page.
 */
export async function POST(req: Request) {
  const fd = await req.formData().catch(() => null);
  if (!fd) return new Response("Bad request", { status: 400 });
  const o: Record<string, string> = {};
  fd.forEach((v, k) => {
    if (typeof v === "string") o[k] = v;
  });
  const [company] = await db.select().from(companySettings).where(eq(companySettings.id, "company"));
  const back = (ok: boolean) => {
    const target = safeReturn(o.return_to, company?.website ?? "");
    if (target) {
      const u = new URL(target);
      u.searchParams.set("enquiry", ok ? "sent" : "error");
      return NextResponse.redirect(u.toString(), 303);
    }
    return NextResponse.redirect(`${env.appUrl}/enquire?${ok ? "sent=1" : "error=1"}`, 303);
  };
  // Spam trap: hidden field real people leave empty
  if (o.website_url) return back(true);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (enquiryRateLimited(ip)) return back(false);
  const parsed = enquirySchema.safeParse(o);
  if (!parsed.success) return back(false);
  await createWebEnquiry(parsed.data);
  return back(true);
}

/** Only allow sending people back to the company's own website. */
function safeReturn(returnTo: string | undefined, website: string): string | null {
  if (!returnTo || !website) return null;
  try {
    const r = new URL(returnTo);
    const w = new URL(/^https?:\/\//.test(website) ? website : `https://${website}`);
    const strip = (h: string) => h.replace(/^www\./, "");
    return (r.protocol === "https:" || r.protocol === "http:") && strip(r.hostname) === strip(w.hostname) ? r.toString() : null;
  } catch {
    return null;
  }
}
