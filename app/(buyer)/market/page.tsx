import type { Metadata } from "next";
import Link from "next/link";
import MarketBook from "../../components/buyer/MarketBook";
import LiveRefresh from "../../components/buyer/LiveRefresh";
import { requireBuyer } from "../../../lib/buyer-portal";
import { marketBook } from "../../../lib/orders";

export const metadata: Metadata = { title: "Market", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The open book: what sellers ask and what buyers bid, per delivered hour,
 * without names. A bid is placed as a work order.
 */
export default async function MarketPage() {
  const buyer = await requireBuyer("/market");
  const book = await marketBook(buyer.buyerId);

  return (
    <main className="buyerPage">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Market</h1>
      <LiveRefresh seconds={60} />
      {buyer.buyerId !== null && (
        <p className="buyerPanelTop">
          <Link href="/orders/new" className="buyerBtn">
            New order
          </Link>
        </p>
      )}
      <MarketBook bids={book.bids} asks={book.asks} />
    </main>
  );
}
