import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import LiveRefresh from "../../../components/buyer/LiveRefresh";
import { acceptOrderAction, cancelOrderAction } from "../../../actions/orders";
import { payAction } from "../../../actions/payment";
import { requireBuyer } from "../../../../lib/buyer-portal";
import { canManage } from "../../../../lib/buyer-roles.mjs";
import { destinationName, getDelivery, getOrderDelivery } from "../../../../lib/delivery";
import {
  ORDER_REGIONS,
  ORDER_RIGS,
  ORDER_SCENES,
  ORDER_STAGES,
  kindName,
  rightsAsked,
  costCents,
  feeName,
  netOfFee,
  hoursOf,
  listed,
  orderStage,
} from "../../../../lib/order-terms.mjs";
import { getOrder, marketFee, orderDeliveries, orderMatched, orderMatchedPrice, orderProgress } from "../../../../lib/orders";
import { PAYMENT_OPEN, canTakePayment, listPayments, money, settleReturn } from "../../../../lib/payments";
import { day } from "../../../../lib/format";

export const metadata: Metadata = { title: "Order", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * One work order: what was asked for, its bid and the button that
 * accepts it, then collection and delivery as they happen, and what has
 * been billed. The figures are read again while the page is open.
 */
export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ session?: string | string[]; failed?: string | string[] }>;
}) {
  const { id: raw } = await params;
  const id = /^\d+$/.test(raw) ? Number(raw) : NaN;
  const buyer = await requireBuyer(`/orders/${raw}`);
  if (buyer.buyerId === null || !Number.isInteger(id)) notFound();

  const { session, failed } = await searchParams;
  if (PAYMENT_OPEN && typeof session === "string") await settleReturn(buyer.buyerId, session);

  const order = await getOrder(buyer.buyerId, id);
  if (!order) notFound();

  const [progressById, matchedById, matchedPriceById, days, accountDestination, ownDestination, payments, fee] = await Promise.all([
    orderProgress([id]),
    orderMatched([id]),
    orderMatchedPrice([id]),
    orderDeliveries(id),
    getDelivery(buyer.buyerId),
    getOrderDelivery(id),
    PAYMENT_OPEN ? listPayments(buyer.buyerId).then((all) => all.filter((p) => p.orderId === id)) : [],
    marketFee(),
  ]);
  /* The order keeps the most its account pays per hour. The bid is that less Butter's fee. */
  const bidCents = order.centsPerHour === null ? null : netOfFee(order.centsPerHour, fee);
  /* Where this order is delivered: its own destination, or else the account's. */
  const destination = ownDestination ?? accountDestination;
  const progress = progressById.get(id)!;
  /* Hours the market has paired with a workspace so far. */
  const matched = matchedById.get(id) ?? 0;
  /* What those hours cost: each match is at its ask and Butter's fee, at or under the bid. */
  const matchedCents = matchedPriceById.get(id);
  const stage = orderStage(order.status, progress);
  const reached = ORDER_STAGES.findIndex((s) => s.id === stage);
  const manages = canManage(buyer.role);
  const underway = order.status === "accepted" || order.status === "complete";
  const delivered = hoursOf(progress.deliveredSeconds);
  const share = Math.min(100, Math.round((delivered / order.hours) * 100));
  const where = listed(ORDER_REGIONS, order.regions, order.countries);
  const canPay = canTakePayment();

  const facts: [string, string][] = [
    ["Scenes", listed(ORDER_SCENES, order.scenes, order.otherScene)],
    ["Where", where || "Anywhere"],
    ["Hardware rig", [listed(ORDER_RIGS, order.rigs), order.rigNote].filter(Boolean).join(". ")],
    ["Hours", order.hours.toLocaleString("en-US")],
    ["Needed by", order.kind === "shelf" ? "" : (day(order.dueOn) ?? "No deadline")],
    ["Rights", rightsAsked(order.licenses)],
    ["Expires", day(order.expiresOn) ?? ""],
    ["Tasks and notes", order.notes],
    ["Ordered", [day(order.createdAt.toISOString()), order.placedBy].filter(Boolean).join(" by ")],
  ];

  return (
    <main className="buyerPage">
      <LiveRefresh />
      {/* The title, with the one thing that ends the order beside it. */}
      <header className="orderTop">
        <h1 className="buyerH2 buyerH2First">
          <span className="orderKind">{kindName(order.kind)}</span>
          {order.title} <span className="orderNumber">#{order.id}</span>
        </h1>
        {(order.status === "requested" || (order.status === "accepted" && !progress.linked && matched === 0)) && manages && (
          <form action={cancelOrderAction}>
            <input type="hidden" name="id" value={order.id} />
            <button type="submit" className="formLinkBtn">
              Cancel order
            </button>
          </form>
        )}
      </header>

      {stage === "cancelled" ? (
        <p className="buyerNotice">Cancelled.</p>
      ) : (
        <ol className="orderSteps" aria-label="Status">
          {ORDER_STAGES.map((s, i) => (
            <li key={s.id} className={i < reached ? "orderStepDone" : undefined} aria-current={i === reached ? "step" : undefined}>
              {s.name}
            </li>
          ))}
        </ol>
      )}

      {failed && (
        <p className="buyerNotice" role="alert">
          The payment page did not open. Try again, or tell your Butter contact.
        </p>
      )}

      {/* The price, and the one decision the buyer makes. */}
      {order.centsPerHour !== null && bidCents !== null && (
        <>
          <h2 className="buyerH2">Price</h2>
          <table className="wbTable buyerList buyerFacts">
            <tbody>
              <tr>
                <th scope="row">Bid per delivered hour</th>
                <td>{money(bidCents, order.currency)}</td>
              </tr>
              <tr>
                <th scope="row">Butter fee ({feeName(fee)})</th>
                <td>{money(order.centsPerHour - bidCents, order.currency)}</td>
              </tr>
              <tr>
                <th scope="row">You pay per delivered hour</th>
                <td>{money(order.centsPerHour, order.currency)}</td>
              </tr>
              <tr>
                <th scope="row">{order.hours.toLocaleString("en-US")} hours</th>
                <td>{money(costCents(order.hours, order.centsPerHour), order.currency)}</td>
              </tr>
              {order.quoteNote && (
                <tr>
                  <th scope="row">From Butter</th>
                  <td>{order.quoteNote}</td>
                </tr>
              )}
              {order.agreementUrl && (
                <tr>
                  <th scope="row">Agreement</th>
                  <td>
                    <a href={order.agreementUrl} target="_blank" rel="noopener noreferrer" className="portalRowLink">
                      Open
                    </a>
                  </td>
                </tr>
              )}
              {order.status === "accepted" && (
                <tr>
                  <th scope="row">Matched</th>
                  <td>
                    {matched.toLocaleString("en-US")} of {order.hours.toLocaleString("en-US")} hours
                    {matchedCents !== undefined && ` at ${money(matchedCents, order.currency)} with fee`}
                  </td>
                </tr>
              )}
              {order.acceptedAt && (
                <tr>
                  <th scope="row">Accepted</th>
                  <td>{day(order.acceptedAt.toISOString())}</td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
      {order.status === "quoted" &&
        (manages ? (
          <>
            <p className="orderConsequence">
              Accept to order {order.hours.toLocaleString("en-US")} hours at this price. You pay for hours as they are delivered.
            </p>
            <div className="orderActions">
              <form action={acceptOrderAction}>
                <input type="hidden" name="id" value={order.id} />
                <button type="submit" className="buyerBtn">
                  Accept
                </button>
              </form>
              <form action={cancelOrderAction}>
                <input type="hidden" name="id" value={order.id} />
                <button type="submit" className="formLinkBtn">
                  Cancel order
                </button>
              </form>
            </div>
          </>
        ) : (
          <p className="wbEmpty">An owner or admin accepts the price.</p>
        ))}
      {underway && (
        <>
          <h2 className="buyerH2">Delivery</h2>
          <dl className="orderStats">
            <div>
              <dt>Ordered</dt>
              <dd>{order.hours.toLocaleString("en-US")} h</dd>
            </div>
            <div>
              <dt>Recorded</dt>
              <dd>{hoursOf(progress.recordedSeconds)} h</dd>
            </div>
            <div>
              <dt>Ready to send</dt>
              <dd>{hoursOf(progress.stagedSeconds)} h</dd>
            </div>
            <div>
              <dt>Delivered</dt>
              <dd>{delivered} h</dd>
            </div>
          </dl>
          <div className="orderBar" role="progressbar" aria-label="Delivered" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share}>
            <span style={{ width: `${share}%` }} />
          </div>

          {days.length > 0 && (
            <table className="wbTable buyerList">
              <thead>
                <tr>
                  <th scope="col">Delivered</th>
                  <th scope="col" className="buyerHours">Recordings</th>
                  <th scope="col" className="buyerHours">Hours</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <td>{day(d.day)}</td>
                    <td className="wbNum buyerHours">{d.recordings}</td>
                    <td className="wbNum buyerHours">{hoursOf(d.seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {payments.length > 0 && (
        <>
          <h2 className="buyerH2">Payment</h2>
          <table className="wbTable buyerList">
            <thead>
              <tr>
                <th scope="col">For</th>
                <th scope="col">Asked</th>
                <th scope="col" className="buyerHours">Amount</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{p.description}</td>
                  <td>{day(p.createdAt.toISOString())}</td>
                  <td className="wbNum buyerHours">{money(p.amountCents, p.currency)}</td>
                  {p.status === "paid" ? (
                    <td>
                      {p.receiptUrl ? (
                        <a href={p.receiptUrl} target="_blank" rel="noopener noreferrer" className="portalRowLink">
                          Receipt
                        </a>
                      ) : (
                        "Paid"
                      )}
                    </td>
                  ) : (
                    <td className="buyerRowAction">
                      {p.invoiceUrl && !p.chargeError ? (
                        "Processing"
                      ) : (
                        canPay && (
                          <form action={payAction}>
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="back" value={`/orders/${order.id}`} />
                            <button type="submit" className="formLinkBtn">
                              Pay
                            </button>
                          </form>
                        )
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!canPay && payments.some((p) => p.status === "due") && (
            <p className="wbEmpty">Payment can&apos;t be taken right now. Tell your Butter contact.</p>
          )}
        </>
      )}

      {/* What was ordered, and where it is delivered: the order's own destination, or else the account's. */}
      <table className="wbTable buyerList buyerFacts orderAsked">
        <tbody>
          <tr>
            <th scope="row">Destination</th>
            <td>
              {destination ? (
                <>
                  <span className="wbMono">{destinationName(destination.settings)}</span>
                  {!ownDestination && " · The account's"}
                </>
              ) : (
                "No delivery destination saved."
              )}{" "}
              <Link href={`/orders/${order.id}/delivery`} className="portalRowLink">
                {destination ? "Change" : "Set up"}
              </Link>
            </td>
          </tr>
          {facts
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td className={label === "Tasks and notes" ? "orderNotes" : undefined}>{value}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </main>
  );
}
