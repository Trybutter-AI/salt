import type { Metadata } from "next";
import Link from "next/link";
import LiveRefresh from "../../components/buyer/LiveRefresh";
import OrderViews, { viewOf } from "../../components/buyer/OrderViews";
import { requireBuyer } from "../../../lib/buyer-portal";
import { hoursOf, orderStage, stageName } from "../../../lib/order-terms.mjs";
import { listOrders, orderProgress } from "../../../lib/orders";
import { money } from "../../../lib/payments";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "Open orders", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The account's orders, one kind at a time, with where each stands: its off
 * the shelf orders (footage already recorded) and its bounties (in the wild
 * orders, footage recorded for it). New order starts one of the kind on show.
 */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const buyer = await requireBuyer("/orders");
  const view = viewOf((await searchParams).view);
  const orders = buyer.buyerId === null ? [] : (await listOrders(buyer.buyerId)).filter((o) => o.kind === view);
  const progress = await orderProgress(orders.map((o) => o.id));

  return (
    <main className="buyerPage buyerPageBands">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Open orders</h1>
      <LiveRefresh seconds={60} />

      {buyer.buyerId === null ? (
        <p className="wbEmpty orderViewsEmpty">Orders open once Butter has set up your account.</p>
      ) : (
        <>
          <OrderViews base="/orders" view={view} canOrder />
          {orders.length === 0 ? (
            <p className="wbEmpty orderViewsEmpty">{view === "shelf" ? "No off the shelf orders" : "No bounties"}</p>
          ) : (
            <table className="wbTable buyerList orderViewsList">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Status</th>
                  <th scope="col">Needed by</th>
                  <th scope="col" className="buyerHours">Price per hour</th>
                  <th scope="col" className="buyerHours">Delivered</th>
                  <th scope="col" className="buyerHours">Hours</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const p = progress.get(o.id)!;
                  return (
                    <tr key={o.id}>
                      <td>
                        <Link href={`/orders/${o.id}`} className="portalRowLink">
                          {o.title}
                        </Link>
                        <div className="portalRowMeta">
                          #{o.id} · {day(o.createdAt.toISOString())}
                        </div>
                      </td>
                      <td>{stageName(orderStage(o.status, p))}</td>
                      <td>{day(o.dueOn) ?? "No date"}</td>
                      <td className="wbNum buyerHours">{o.centsPerHour === null ? "Not quoted" : money(o.centsPerHour, o.currency)}</td>
                      <td className="wbNum buyerHours">{hoursOf(p.deliveredSeconds)}</td>
                      <td className="wbNum buyerHours">{o.hours}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </main>
  );
}
