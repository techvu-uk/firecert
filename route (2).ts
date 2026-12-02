import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { assertUser } from "@/server/auth";
import { handle } from "@/server/api";
import { env } from "@/lib/env";
import { audit } from "@/server/audit";
import { db } from "@/db";
import { connectWithCode } from "@/server/services/google-calendar";

/** Google redirects here after the admin allows calendar access. */
export const GET = handle(async (req: Request) => {
  const user = await assertUser(["ADMIN"]);
  const url = new URL(req.url);
  const jar = await cookies();
  const expected = jar.get("g_oauth_state")?.value;
  jar.delete({ name: "g_oauth_state", path: "/api/google" });
  const back = (q: string) => NextResponse.redirect(`${env.appUrl}/account/calendar?${q}`);
  if (url.searchParams.get("error")) return back(`error=${encodeURIComponent("Google access was not allowed.")}`);
  const code = url.searchParams.get("code");
  if (!code || !expected || url.searchParams.get("state") !== expected) return back(`error=${encodeURIComponent("The connection attempt expired – please try again.")}`);
  try {
    await connectWithCode(code, user.id);
  } catch (e) {
    return back(`error=${encodeURIComponent(e instanceof Error ? e.message : "Could not connect")}`);
  }
  await audit(db, user.id, "google.connected", "company", "company");
  return back("connected=1");
});
