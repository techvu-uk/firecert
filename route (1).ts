import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { assertUser } from "@/server/auth";
import { handle } from "@/server/api";
import { env } from "@/lib/env";
import { authorizationUrl, googleConfigured } from "@/server/services/google-calendar";

/** Starts "Connect Google Calendar" (admin only). */
export const GET = handle(async () => {
  await assertUser(["ADMIN"]);
  if (!googleConfigured()) return NextResponse.redirect(`${env.appUrl}/account/calendar?error=${encodeURIComponent("Google sync isn't set up on the server yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).")}`);
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set("g_oauth_state", state, { httpOnly: true, secure: env.appUrl.startsWith("https://"), sameSite: "lax", path: "/api/google", maxAge: 600 });
  return NextResponse.redirect(authorizationUrl(state));
});
