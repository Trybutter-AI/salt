import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { BUSINESSES, SCENE_TYPES, TOTALS } from "../../lib/businesses";
import BusinessCard from "../components/BusinessCard";

export const metadata: Metadata = {
  title: "Marketplace",
  description: "Small and medium businesses that record real work on commission.",
  alternates: { canonical: "/" },
};

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ scene?: string | string[] }>;
}) {
  /* Signed in, the marketplace is the Get started chat. Signed out, it is this one. */
  if (await verifyBuyerSession()) redirect("/start");

  const { scene } = await searchParams;
  const chosen = SCENE_TYPES.find((s) => s.id === scene);
  const shown = chosen ? BUSINESSES.filter((b) => b.scenes.includes(chosen.id)) : BUSINESSES;

  return (
    <main>
      <header className="marketTop">
        <h1 className="marketTopHeadline">
          <span>Direct from source</span>
          <span>Diverse data</span>
        </h1>
        <dl className="marketTotals">
          {TOTALS.map((total) => (
            <div key={total.label}>
              <dt>{total.label}</dt>
              <dd>{total.value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <div className="marketplaceGrid">
        {shown.map((business, i) => (
          <BusinessCard key={business.id} business={business} index={i} />
        ))}
      </div>
    </main>
  );
}
