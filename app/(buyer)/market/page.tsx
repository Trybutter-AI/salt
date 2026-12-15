import type { Metadata } from "next";
import Link from "next/link";
import LiveRefresh from "../../components/buyer/LiveRefresh";
import { requireBuyer } from "../../../lib/buyer-portal";
import { marketBook } from "../../../lib/orders";
import { ORDER_REGIONS, ORDER_RIGS, ORDER_SCENES, listed } from "../../../lib/order-terms.mjs";
import { money } from "../../../lib/payments";

export const metadata: Metadata = { title: "Market", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Line = Awaited<ReturnType<typeof marketBook>>["bids"][number];

function Lines({ lines, price, empty, footage = false }: { lines: Line[]; price: string; empty: string; footage?: boolean }) {
  if (lines.length === 0) return <p className="wbEmpty">{empty}</p>;
  return (
    <table className="wbTable buyerList">
      <thead>
        <tr>
          <th scope="col" className="buyerHours">{price}</th>
          <th scope="col" className="buyerHours">Hours</th>
          <th scope="col">Scenes</th>
          <th scope="col">Region</th>
          <th scope="col">Rig</th>
          {footage && <th scope="col">Footage</th>}
          <th scope="col" />
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.id}>
            <td className="wbNum buyerHours">{money(line.centsPerHour, "usd")}</td>
            <td className="wbNum buyerHours">{line.hours.toLocaleString("en-US")}</td>
            <td>{listed(ORDER_SCENES, line.scenes, line.otherScene)}</td>
            <td>{listed(ORDER_REGIONS, line.regions) || "Anywhere"}</td>
            <td>{listed(ORDER_RIGS, line.rigs)}</td>
            {footage && <td>{line.recorded ? "Recorded" : "To collect"}</td>}
            <td>
              {line.mine && (
                <Link href={`/orders/${line.id}`} className="portalRowLink">
                  Yours
                </Link>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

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
      <h2 className="buyerH2 buyerH2First">Asks</h2>
      <Lines lines={book.asks} price="Ask per hour" empty="No open asks." footage />
      <h2 className="buyerH2">Bids</h2>
      <Lines lines={book.bids} price="Bid per hour" empty="No open bids." />
    </main>
  );
}
