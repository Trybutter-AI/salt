import type { Metadata } from "next";
import Link from "next/link";
import LiveRefresh from "../../components/buyer/LiveRefresh";
import { requireBuyer } from "../../../lib/buyer-portal";
import { hoursOf, orderStage, stageName } from "../../../lib/order-terms.mjs";
import { listOrders, orderProgress } from "../../../lib/orders";
import { money } from "../../../lib/payments";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "Work orders", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Every work order the account has commissioned, with where each stands. */
export default async function OrdersPage() {
  const buyer = await requireBuyer("/orders");
  const orders = buyer.buyerId === null ? [] : await listOrders(buyer.buyerId);
  const progress = await orderProgress(orders.map((o) => o.id));

  return (
    <main className="buyerPage">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Work orders</h1>
      <LiveRefresh seconds={60} />

      {buyer.buyerId === null ? (
        <p className="wbEmpty">Work orders open once Butter has set up your account.</p>
      ) : (
        <>
          <p className="buyerPanelTop">
            <Link href="/orders/new" className="buyerBtn">
              New order
            </Link>
          </p>
          {orders.length === 0 ? (
            <p className="wbEmpty">No work orders.</p>
          ) : (
            <table className="wbTable buyerList">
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
