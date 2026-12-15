import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import DeliveryForm from "../../../../components/buyer/DeliveryForm";
import { removeOrderDeliveryAction } from "../../../../actions/delivery";
import { requireBuyer } from "../../../../../lib/buyer-portal";
import { canManage } from "../../../../../lib/buyer-roles.mjs";
import { DELIVERY_KINDS, canSaveDelivery, destinationName, getDelivery, getOrderDelivery } from "../../../../../lib/delivery";
import { getOrder } from "../../../../../lib/orders";
import { day } from "../../../../../lib/format";

export const metadata: Metadata = { title: "Delivery", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Where one order's footage is delivered. An order uses the account's
 * destination until it is given one of its own here; owners and admins
 * change it, and can put the order back on the account's.
 */
export default async function OrderDeliveryPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const buyer = await requireBuyer(`/orders/${id}/delivery`);
  const order = buyer.buyerId === null ? null : await getOrder(buyer.buyerId, id);
  if (!order || buyer.buyerId === null) notFound();
  const [own, account] = await Promise.all([getOrderDelivery(id), getDelivery(buyer.buyerId)]);
  const manages = canManage(buyer.role);

  return (
    <main className="buyerPage">
      <Link href={`/orders/${id}`} className="portalRowLink">
        Back
      </Link>
      <h1 className="buyerH2">
        Delivery, {order.title} <span className="orderNumber">#{order.id}</span>
      </h1>

      <table className="wbTable buyerList buyerFacts">
        <tbody>
          <tr>
            <th scope="row">Destination</th>
            <td>
              {own ? (
                <>
                  <span className="wbMono">{destinationName(own.settings)}</span> · {DELIVERY_KINDS.find((k) => k.value === own.settings.kind)?.label}
                </>
              ) : account ? (
                <>
                  <span className="wbMono">{destinationName(account.settings)}</span> · The account&apos;s
                </>
              ) : (
                "No delivery destination saved."
              )}
            </td>
          </tr>
          {own && (
            <tr>
              <th scope="row">Access details</th>
              <td>
                Saved {day(own.updatedAt.toISOString())}
                {own.updatedBy ? ` by ${own.updatedBy}` : ""}. Not shown again.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {own && manages && (
        <form action={removeOrderDeliveryAction} className="buyerPanelAction">
          <input type="hidden" name="order" value={id} />
          <button type="submit" className="formLinkBtn">
            Use the account&apos;s
          </button>
        </form>
      )}

      {!manages ? (
        <p className="wbEmpty">An owner or admin changes where an order is delivered.</p>
      ) : canSaveDelivery() ? (
        <>
          <h2 className="buyerH2">{own ? "Replace" : "This order's own"}</h2>
          <DeliveryForm saved={own?.settings ?? null} orderId={id} />
        </>
      ) : (
        <p className="wbEmpty">Delivery details can&apos;t be saved right now. Tell your Butter contact.</p>
      )}
    </main>
  );
}
