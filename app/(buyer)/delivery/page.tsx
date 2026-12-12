import type { Metadata } from "next";
import DeliveryForm from "../../components/buyer/DeliveryForm";
import { removeDeliveryAction } from "../../actions/delivery";
import { requireBuyer } from "../../../lib/buyer-portal";
import { canManage } from "../../../lib/buyer-roles.mjs";
import { DELIVERY_KINDS, canSaveDelivery, getDelivery } from "../../../lib/delivery";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "Delivery", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Where the buyer's account receives its data, and the keys Butter writes
 * there with. Every member sees where; owners and admins change it.
 */
export default async function DeliveryPage() {
  const buyer = await requireBuyer("/delivery");
  const saved = buyer.buyerId === null ? null : await getDelivery(buyer.buyerId);
  const manages = canManage(buyer.role);

  const shown: [string, string][] = !saved
    ? []
    : saved.settings.kind === "s3"
      ? [
          ["Bucket", saved.settings.bucket],
          ["Region", saved.settings.region],
          ["Folder", saved.settings.prefix],
          ["Endpoint", saved.settings.endpoint],
        ]
      : [
          ["Storage account", saved.settings.account],
          ["Container", saved.settings.container],
        ];

  return (
    <main className="buyerPage">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Delivery</h1>

      {buyer.buyerId === null ? (
        <p className="wbEmpty">Delivery opens with your first SOW or license.</p>
      ) : (
        <>
          {saved && (
            <>
              <table className="wbTable buyerList buyerFacts">
                <tbody>
                  <tr>
                    <th scope="row">Destination</th>
                    <td>{DELIVERY_KINDS.find((k) => k.value === saved.settings.kind)?.label}</td>
                  </tr>
                  {shown
                    .filter(([, value]) => value)
                    .map(([label, value]) => (
                      <tr key={label}>
                        <th scope="row">{label}</th>
                        <td className="wbMono">{value}</td>
                      </tr>
                    ))}
                  <tr>
                    <th scope="row">Access details</th>
                    <td>
                      Saved {day(saved.updatedAt.toISOString())}
                      {saved.updatedBy ? ` by ${saved.updatedBy}` : ""}. Not shown again.
                    </td>
                  </tr>
                </tbody>
              </table>
              {manages && (
                <form action={removeDeliveryAction} className="buyerPanelAction">
                  <button type="submit" className="formLinkBtn">
                    Delete
                  </button>
                </form>
              )}
            </>
          )}

          {!manages ? (
            !saved && <p className="wbEmpty">No delivery details saved. An owner or admin adds them.</p>
          ) : canSaveDelivery() ? (
            <>
              {saved && <h2 className="buyerH2">Replace</h2>}
              <DeliveryForm saved={saved?.settings ?? null} />
            </>
          ) : (
            <p className="wbEmpty">Delivery details can&apos;t be saved right now. Tell your Butter contact.</p>
          )}
        </>
      )}
    </main>
  );
}
