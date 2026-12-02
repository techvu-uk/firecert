"use server";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { companySettings } from "@/db/schema";
import { fail, success, zodErrors, type ActionState } from "@/lib/action-state";
import { ADMIN, assertUser, STAFF } from "@/server/auth";
import { activitySchema, bookingSchema, convertLeadSchema, enquirySchema, formToObject, leadSchema } from "@/server/validation";
import { addActivity, convertLead, createLead, createWebEnquiry, deleteActivity, enquiryRateLimited, setLeadStatus, updateLead } from "@/server/services/leads";
import { createBooking, sendBookingConfirmation, setBookingStatus, updateBooking } from "@/server/services/bookings";
import { disconnectGoogle } from "@/server/services/google-calendar";
import { ProjectError } from "@/server/services/projects";

const refresh = () => revalidatePath("/", "layout");
const safe = (path: string, fallback: string) => (path && path.startsWith("/") && !path.startsWith("//") ? path : fallback);

function handle(e: unknown): ActionState {
  if (e instanceof ProjectError) return fail(e.message);
  throw e;
}

// ---- Leads -------------------------------------------------------------------
export async function saveLead(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser(STAFF);
  const parsed = leadSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fail("Please fix the highlighted fields", zodErrors(parsed.error.issues));
  let leadId = id;
  try {
    if (id) await updateLead(user, id, parsed.data);
    else leadId = (await createLead(user, parsed.data)).id;
  } catch (e) {
    return handle(e);
  }
  refresh();
  redirect(`/leads/${leadId}`);
}

export async function setLeadStatusAction(id: string, status: "NEW" | "CONTACTED" | "LOST", fd?: FormData) {
  const user = await assertUser(STAFF);
  const reason = String(fd?.get("reason") ?? "").slice(0, 500);
  await setLeadStatus(user, id, status, reason);
  refresh();
}

export async function convertLeadAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser(STAFF);
  const parsed = convertLeadSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fail("Please fix the highlighted fields", zodErrors(parsed.error.issues));
  let out;
  try {
    out = await convertLead(user, id, parsed.data);
  } catch (e) {
    return handle(e);
  }
  refresh();
  redirect(out.projectId ? `/projects/${out.projectId}` : `/customers/${out.customerId}`);
}

// ---- Activity timeline ---------------------------------------------------------
export async function logActivityAction(target: { customerId?: string; leadId?: string }, _: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser(STAFF);
  const parsed = activitySchema.safeParse(formToObject(fd));
  if (!parsed.success) return fail("Please fix the highlighted fields", zodErrors(parsed.error.issues));
  try {
    await addActivity(user, { ...parsed.data, customerId: target.customerId ?? null, leadId: target.leadId ?? null });
  } catch (e) {
    return handle(e);
  }
  refresh();
  return success("Saved");
}

export async function deleteActivityAction(id: string) {
  const user = await assertUser(STAFF);
  await deleteActivity(user, id);
  refresh();
}

// ---- Diary -------------------------------------------------------------------
export async function saveBooking(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser(STAFF);
  const parsed = bookingSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fail("Please fix the highlighted fields", zodErrors(parsed.error.issues));
  let bookingId = id;
  try {
    if (id) await updateBooking(user, id, parsed.data);
    else bookingId = await createBooking(user, parsed.data);
  } catch (e) {
    return handle(e);
  }
  refresh();
  redirect(`/diary/${bookingId}`);
}

export async function bookingStatusAction(id: string, status: "BOOKED" | "DONE" | "CANCELLED") {
  const user = await assertUser(STAFF);
  await setBookingStatus(user, id, status);
  refresh();
}

export async function resendConfirmationAction(id: string): Promise<void> {
  await assertUser(STAFF);
  await sendBookingConfirmation(id, { force: true });
  refresh();
}

// ---- Calendar settings (admin) ----------------------------------------------------
export async function disconnectGoogleAction() {
  await assertUser(ADMIN);
  await disconnectGoogle();
  refresh();
}

export async function newFeedTokenAction() {
  await assertUser(ADMIN);
  await db.update(companySettings).set({ calendarFeedToken: randomBytes(24).toString("base64url") }).where(eq(companySettings.id, "company"));
  refresh();
}

// ---- Public enquiry form (no sign-in) ------------------------------------------------
export async function publicEnquiryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const o = formToObject(fd);
  // Spam traps: a hidden field people never fill in, and a minimum time on the page
  const started = Number(o.t ?? 0);
  if (o.website_url || !started || Date.now() - started < 3000) return success("Thank you – we'll be in touch shortly.");
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (enquiryRateLimited(ip)) return fail("Too many enquiries from this connection. Please try again later or give us a call.");
  const parsed = enquirySchema.safeParse(o);
  if (!parsed.success) return fail("Please check the highlighted fields", zodErrors(parsed.error.issues));
  await createWebEnquiry(parsed.data);
  return success("Thank you – we've received your enquiry and will be in touch shortly.");
}

export async function redirectTo(path: string) {
  redirect(safe(path, "/dashboard"));
}
