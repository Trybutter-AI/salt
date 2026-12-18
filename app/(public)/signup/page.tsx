import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import BuyerInterestForm from "../../components/BuyerInterestForm";

export const metadata: Metadata = {
  title: "Request buyer access",
  description:
    "Request buyer access to Butter — browse pricing, sample episodes, and licensing terms, and talk directly to the people who collected the data.",
  alternates: { canonical: "/signup" },
};

export default function MarketplaceSignupPage() {
  return (
    <main className="formSection formSectionWide">
      <h1 className="formH1">Request access</h1>
      <p className="formIntro">
        Buyer accounts are by invitation. Tell us what your models need and we will invite your work email.
      </p>

      <Suspense fallback={null}>
        <BuyerInterestForm />
      </Suspense>

      <p className="formSwitch">
        <Link href="/">← Back to the marketplace</Link>
      </p>
    </main>
  );
}
