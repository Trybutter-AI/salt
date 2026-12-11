import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { GOOGLE_NEXT_COOKIE, GOOGLE_OAUTH_STATE_COOKIE } from "../../../../lib/auth/cookies";
import { exchangeGoogleCode, fetchGoogleProfile, requestOrigin } from "../../../../lib/auth/google";
import { findInvite, startBuyerSession } from "../../../../lib/buyer-auth";
import { emailDomain } from "../../../../lib/auth/kyb";
import { captureServerEvent } from "../../../../lib/posthog-server";
import { localPath } from "../../../../lib/urls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Where Google sends the browser back. The address Google vouches for has to
 * be on the invite list; nothing is created here, so a Google account that is
 * not invited goes back to the form. Saying so gives nothing away: the person
 * has just proved the address is theirs.
 */
export async function GET(req: NextRequest) {
  const origin = requestOrigin(req.headers);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(GOOGLE_OAUTH_STATE_COOKIE)?.value;
  const next = localPath(cookieStore.get(GOOGLE_NEXT_COOKIE)?.value, "/sample-room");
  cookieStore.delete(GOOGLE_OAUTH_STATE_COOKIE);
  cookieStore.delete(GOOGLE_NEXT_COOKIE);

  const fail = (reason: string) =>
    NextResponse.redirect(new URL(`/login?error=${reason}&next=${encodeURIComponent(next)}`, origin));

  if (req.nextUrl.searchParams.get("error")) return fail("google_auth_failed");
  if (!code || !state || !expectedState || state !== expectedState) return fail("google_auth_failed");

  try {
    const { access_token } = await exchangeGoogleCode(code, new URL("/auth/google/callback", origin).toString());
    const profile = await fetchGoogleProfile(access_token);
    if (!profile.email || !profile.email_verified) return fail("google_email_unverified");

    const invite = await findInvite(profile.email);
    if (!invite) return fail("not_invited");

    await startBuyerSession(invite);
    await captureServerEvent(`buyer:${invite.email}`, "buyer_logged_in", {
      method: "google",
      email_domain: emailDomain(invite.email),
    });
    return NextResponse.redirect(new URL(next, origin));
  } catch (err) {
    console.error("[buyer sign-in] Google callback failed", err);
    return fail("google_auth_failed");
  }
}
