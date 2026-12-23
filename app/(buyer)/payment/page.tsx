import type { Metadata } from "next";
import Link from "next/link";
import { addMethodAction, payAction, removeMethodAction } from "../../actions/payment";
import { canManage } from "../../../lib/buyer-roles.mjs";
import { requireBuyer } from "../../../lib/buyer-portal";
import { notFound } from "next/navigation";
import { canTakePayment, listPayments, money, PAYMENT_OPEN, saveMethodReturn, savedMethod, settleReturn } from "../../../lib/payments";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "Payment", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The payment method the buyer's company has saved, what it owes Butter for
 * delivery, and what it has paid. With a method saved each amount is charged
 * to it as Butter raises it, so Due holds only what was raised before there
 * was one and what a charge failed on. Saving and paying happen on Stripe's
 * pages; coming back with `?session=` or `?method=` has that session read
 * from Stripe before the page is drawn.
 */
export default async function PaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string | string[]; method?: string | string[]; failed?: string | string[] }>;
}) {
  if (!PAYMENT_OPEN) notFound();
  const buyer = await requireBuyer("/payment");
  const { session, method: methodSession, failed } = await searchParams;
  if (buyer.buyerId !== null && typeof session === "string") await settleReturn(buyer.buyerId, session);
  if (buyer.buyerId !== null && typeof methodSession === "string") await saveMethodReturn(buyer.buyerId, methodSession);

  const [payments, method] =
    buyer.buyerId === null ? [[], null] : await Promise.all([listPayments(buyer.buyerId), savedMethod(buyer.buyerId)]);
  const manages = buyer.buyerId !== null && canManage(buyer.role);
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

      {buyer.buyerId !== null && (
        <>
          <h2 className="buyerH2 buyerH2First">Payment method</h2>
          <table className="wbTable buyerList">
            <tbody>
              <tr>
                <td>
                  {method ? method.label : "None saved"}
                  <div className="portalRowMeta">Charged for each delivery</div>
                </td>
                <td className="buyerRowAction">
                  <div className="buyerRowActions">
                  {manages && open && (
                    <form action={addMethodAction}>
                      <button type="submit" className="formLinkBtn">
                        {method ? "Change" : "Add"}
                      </button>
                    </form>
                  )}
                  {manages && method && (
                    <form action={removeMethodAction}>
                      <button type="submit" className="formLinkBtn">
                        Remove
                      </button>
                    </form>
                  )}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      {payments.length === 0 ? (
        <p className="wbEmpty">Nothing to pay.</p>
      ) : (
        <>
          {due.length > 0 && (
            <>
              <h2 className="buyerH2">Due</h2>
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
                        {p.chargeError && <div className="portalRowMeta">{p.chargeError}</div>}
                      </td>
                      <td>{day(p.createdAt.toISOString())}</td>
                      <td className="wbNum buyerHours">{money(p.amountCents, p.currency)}</td>
                      <td className="buyerRowAction">
                        {/* A bank debit on its way has an invoice and nothing refused. */}
                        {p.invoiceUrl && !p.chargeError ? (
                          "Processing"
                        ) : (
                          open && (
                            <form action={payAction}>
                              <input type="hidden" name="id" value={p.id} />
                              <button type="submit" className="formLinkBtn">
                                Pay
                              </button>
                            </form>
                          )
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
              <h2 className="buyerH2">Paid</h2>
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
