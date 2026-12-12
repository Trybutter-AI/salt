import type { Metadata } from "next";
import LicensesTable from "../../components/buyer/LicensesTable";
import { requireBuyer } from "../../../lib/buyer-portal";
import { listBuyerLicenses } from "../../../lib/licenses";

export const metadata: Metadata = { title: "SOWs and licenses", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Every open SOW and license the buyer's company holds with Butter. */
export default async function LicensesPage() {
  const buyer = await requireBuyer("/licenses");
  const licenses = buyer.buyerId === null ? [] : await listBuyerLicenses(buyer.buyerId);

  return (
    <main className="buyerPage">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">SOWs and licenses</h1>
      <LicensesTable licenses={licenses} />
    </main>
  );
}
