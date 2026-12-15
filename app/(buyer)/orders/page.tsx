import type { Metadata } from "next";
import LiveRefresh from "../../components/buyer/LiveRefresh";
import { OwnOrders } from "../../components/buyer/MarketBook";
import OrderViews, { viewOf } from "../../components/buyer/OrderViews";
import { requireBuyer } from "../../../lib/buyer-portal";
import { hoursOf, netOfFee, orderStatusName, timeframeOf } from "../../../lib/order-terms.mjs";
import { listOrders, marketFee, orderMatched, orderProgress } from "../../../lib/orders";

export const metadata: Metadata = { title: "Orders", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The account's own orders, one kind at a time, laid out as the market is:
 * its off the shelf orders (footage already recorded) and its in the wild
 * orders (footage recorded for it), each with where it stands
 * (`orderStatusName`). A line goes to its order, where it is
 * changed or cancelled. New order starts one of the kind on show.
 */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const buyer = await requireBuyer("/orders");
  const view = viewOf((await searchParams).view);
  const today = new Date().toISOString().slice(0, 10);
  const orders = buyer.buyerId === null ? [] : (await listOrders(buyer.buyerId)).filter((o) => o.kind === view && o.status !== "cancelled");
  const ids = orders.map((o) => o.id);
  const [matched, progress, fee] = await Promise.all([orderMatched(ids), orderProgress(ids), marketFee()]);

  return (
    <main className="buyerPage buyerPageBands">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Orders</h1>
      <LiveRefresh seconds={60} />

      {buyer.buyerId === null ? (
        <p className="wbEmpty orderViewsEmpty">Orders open once Butter has set up your account.</p>
      ) : (
        <>
          <OrderViews base="/orders" view={view} canOrder />
          <OwnOrders
            view={view}
            today={today}
            lines={orders.map((o) => ({
              id: o.id,
              scenes: o.scenes,
              otherScene: o.otherScene,
              regions: o.regions,
              rigs: o.rigs,
              hours: o.hours,
              /* The bid, as the market shows it: the order's price less Butter's fee. */
              centsPerHour: o.centsPerHour === null ? 0 : netOfFee(o.centsPerHour, fee),
              payCentsPerHour: o.centsPerHour ?? 0,
              mine: true,
              recorded: false,
              timeframe: timeframeOf(o.dueOn, today),
              party: "",
              expiresOn: o.expiresOn,
              status: orderStatusName({ kind: o.kind, status: o.status, hours: o.hours, matched: matched.get(o.id) ?? 0, expiresOn: o.expiresOn }, today),
              ordered: o.hours,
              delivered: hoursOf(progress.get(o.id)?.deliveredSeconds ?? 0),
            }))}
          />
        </>
      )}
    </main>
  );
}
