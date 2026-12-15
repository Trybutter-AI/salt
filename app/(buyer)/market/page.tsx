import type { Metadata } from "next";
import MarketBook from "../../components/buyer/MarketBook";
import OrderViews, { viewOf } from "../../components/buyer/OrderViews";
import LiveRefresh from "../../components/buyer/LiveRefresh";
import { requireBuyer } from "../../../lib/buyer-portal";
import { marketBook } from "../../../lib/orders";

export const metadata: Metadata = { title: "Market", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The market, without names, one list at a time: footage sold off the shelf,
 * or bounties, the open in the wild orders buyers have put a price on. New
 * order starts an order of the kind on show.
 */
export default async function MarketPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const buyer = await requireBuyer("/market");
  const view = viewOf((await searchParams).view);
  const book = await marketBook(buyer.buyerId);

  return (
    <main className="buyerPage buyerPageBands">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Market</h1>
      <LiveRefresh seconds={60} />
      <OrderViews base="/market" view={view} canOrder={buyer.buyerId !== null} />
      <MarketBook view={view} shelf={book.asks.filter((ask) => ask.recorded)} bounties={book.bids.filter((bid) => bid.kind === "wild")} />
    </main>
  );
}
