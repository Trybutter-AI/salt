import type { Metadata } from "next";
import Link from "next/link";
import { payAction } from "../../actions/payment";
import { requireBuyer } from "../../../lib/buyer-portal";
import { notFound } from "next/navigation";
import { canTakePayment, listPayments, money, PAYMENT_OPEN, settleReturn } from "../../../lib/payments";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "Payment", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * What the buyer's company owes Butter for delivery, and what it has paid.
 * Paying happens on Stripe's page; coming back with `?session=` has the
 * session read from Stripe before the list is drawn.
 */
export default async function PaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string | string[]; failed?: string | string[] }>;
}) {
  if (!PAYMENT_OPEN) notFound();
  const buyer = await requireBuyer("/payment");
  const { session, failed } = await searchParams;
  if (buyer.buyerId !== null && typeof session === "string") await settleReturn(buyer.buyerId, session);

  const payments = buyer.buyerId === null ? [] : await listPayments(buyer.buyerId);
  const due = payments.filter((p) => p.status === "due");
  const paid = payments.filter((p) => p.status === "paid");
  const open = canTakePayment();

  return (
    <main className="buyerPage">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Payment</h1>

      {failed && (
        <p className="buyerNotice" role="alert">
          The payment page did not open. Try again, or tell your Butter contact.
        </p>
      )}

      {payments.length === 0 ? (
        <p className="wbEmpty">Nothing to pay.</p>
      ) : (
        <>
          {due.length > 0 && (
            <>
              <h2 className="buyerH2 buyerH2First">Due</h2>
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
                  {due.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.description}
                        {p.orderId !== null && (
                          <div className="portalRowMeta">
                            <Link href={`/orders/${p.orderId}`}>Order #{p.orderId}</Link>
                          </div>
                        )}
                      </td>
                      <td>{day(p.createdAt.toISOString())}</td>
                      <td className="wbNum buyerHours">{money(p.amountCents, p.currency)}</td>
                      <td className="buyerRowAction">
                        {open && (
                          <form action={payAction}>
                            <input type="hidden" name="id" value={p.id} />
                            <button type="submit" className="formLinkBtn">
                              Pay
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!open && <p className="wbEmpty">Payment can&apos;t be taken right now. Tell your Butter contact.</p>}
            </>
          )}

          {paid.length > 0 && (
            <>
              <h2 className={`buyerH2${due.length === 0 ? " buyerH2First" : ""}`}>Paid</h2>
              <table className="wbTable buyerList">
                <thead>
                  <tr>
                    <th scope="col">For</th>
                    <th scope="col">Paid</th>
                    <th scope="col" className="buyerHours">Amount</th>
                    <th scope="col">Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {paid.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.description}
                        {p.orderId !== null && (
                          <div className="portalRowMeta">
                            <Link href={`/orders/${p.orderId}`}>Order #{p.orderId}</Link>
                          </div>
                        )}
                      </td>
                      <td>{day(p.paidAt?.toISOString() ?? null)}</td>
                      <td className="wbNum buyerHours">{money(p.amountCents, p.currency)}</td>
                      <td>
                        {p.receiptUrl ? (
                          <a href={p.receiptUrl} target="_blank" rel="noopener noreferrer" className="portalRowLink">
                            Open
                          </a>
                        ) : (
                          "Not on file"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </main>
  );
}
