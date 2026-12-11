import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { GOOGLE_NEXT_COOKIE, GOOGLE_OAUTH_STATE_COOKIE } from "../../../lib/auth/cookies";
import { googleAuthUrl, isGoogleAuthConfigured, requestOrigin } from "../../../lib/auth/google";
import { localPath } from "../../../lib/urls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sends the browser to Google, remembering where the buyer was headed. */
export async function GET(req: NextRequest) {
  const origin = requestOrigin(req.headers);
  if (!isGoogleAuthConfigured()) return NextResponse.redirect(new URL("/login", origin));

  const state = randomBytes(24).toString("hex");
  const short = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 };
  const cookieStore = await cookies();
  cookieStore.set(GOOGLE_OAUTH_STATE_COOKIE, state, short);
  cookieStore.set(GOOGLE_NEXT_COOKIE, localPath(req.nextUrl.searchParams.get("next"), "/sample-room"), short);

  return NextResponse.redirect(googleAuthUrl(new URL("/auth/google/callback", origin).toString(), state));
}
