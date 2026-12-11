import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import BuyerLoginForm from "../components/BuyerLoginForm";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { isGoogleAuthConfigured } from "../../lib/auth/google";
import { localPath, loginUrl } from "../../lib/urls";

export const metadata: Metadata = {
  title: "Buyer log in",
  description: "Log in to your Butter buyer account. Buyer accounts are by invitation.",
  alternates: { canonical: "/login" },
  robots: { index: false },
};

/** What went wrong on the way back from Google. */
const GOOGLE_ERRORS: Record<string, string> = {
  not_invited: "That Google account's email is not invited. Sign in with the work email Butter invited, or request access.",
  google_email_unverified: "Google has not confirmed that email address. Use the code instead.",
  google_auth_failed: "Google sign-in did not finish. Try again.",
};

/**
 * Buyer sign-in. Accounts are by invitation: an address on Butter's list
 * signs in by proving it owns the address, through Google or a code sent to
 * it. There is no password to set or forget.
 */
export default async function MarketplaceLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const safeNext = localPath(next, "/sample-room");

  if (await verifyBuyerSession()) redirect(safeNext);

  return (
    <main className="formSection">
      <h1 className="formH1">Buyer log in</h1>

      {error && GOOGLE_ERRORS[error] && (
        <p className="formMsg formMsg-error" role="alert">
          {GOOGLE_ERRORS[error]}
        </p>
      )}

      {isGoogleAuthConfigured() && (
        <>
          <a href={`/auth/google?next=${encodeURIComponent(safeNext)}`} className="formBtn formBtnGoogle">
            Continue with Google
          </a>
          <p className="formOr">or</p>
        </>
      )}

      <BuyerLoginForm next={safeNext} />

      <p className="formSwitch">
        Not invited yet? <Link href="/signup">Request access</Link>
      </p>
      <p className="formSwitch">
        Selling data? <a href={loginUrl("/login")}>Provider log in</a>
      </p>
    </main>
  );
}
