import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthProviderButtons from "../../components/auth/AuthProviderButtons";
import BuyerLoginForm from "../../components/BuyerLoginForm";
import { verifyBuyerSession } from "../../../lib/buyer-auth";
import { isGoogleAuthConfigured } from "../../../lib/auth/google";
import { localPath, loginUrl } from "../../../lib/urls";

export const metadata: Metadata = {
  title: "Log in",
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

/** Why a buyer comes here, beside the form. */
const POINTS = [
  {
    title: "Diverse",
    text: "Real work from construction sites, garment floors, kitchens, auto shops and more.",
  },
  {
    title: "Direct to data collectors",
    text: "Footage comes straight from the small businesses and workers who record it.",
  },
  {
    title: "Data provenance",
    text: "Every recording is tied to the worker who made it and the release they signed.",
  },
];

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
  const safeNext = localPath(next, "/start");

  if (await verifyBuyerSession()) redirect(safeNext);

  return (
    <main className="loginSplit">
      <section className="loginPitch">
        <h2 className="loginPitchHeading">Human data for physical AI</h2>
        <ul className="loginPoints">
          {POINTS.map((point) => (
            <li key={point.title}>
              <h3>{point.title}</h3>
              <p>{point.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="loginForm">
        <h1 className="formH1">Log in</h1>

        {error && GOOGLE_ERRORS[error] && (
          <p className="formMsg formMsg-error" role="alert">
            {GOOGLE_ERRORS[error]}
          </p>
        )}

        {isGoogleAuthConfigured() && <AuthProviderButtons next={safeNext} />}

        <BuyerLoginForm next={safeNext} />

        <p className="formSwitch">
          Not invited yet? <Link href="/signup">Request access</Link>
        </p>
        <p className="formSwitch">
          Selling data? <a href={loginUrl("/login")}>Provider log in</a>
        </p>
      </div>
    </main>
  );
}
