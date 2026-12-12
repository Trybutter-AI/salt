import type { Metadata } from "next";
import Link from "next/link";
import SendCartForm from "../../components/buyer/SendCartForm";
import { removeFromCartAction } from "../../actions/cart";
import { requireBuyer } from "../../../lib/buyer-portal";
import { listCart, listSentCarts } from "../../../lib/cart";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "Cart", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** The datasets an account picked in the sample room, and the carts it has sent to Butter. */
export default async function CartPage() {
  const buyer = await requireBuyer("/cart");
  const [lines, sent] = await Promise.all([listCart(buyer), listSentCarts(buyer)]);

  return (
    <main className="wbSection">
      <div className="wbHeader">
        <h1 className="wbH1">Cart</h1>
      </div>

      {lines.length === 0 ? (
        <p className="wbEmpty">
          Your cart is empty. <Link href="/samples">Open the sample room</Link>
        </p>
      ) : (
        <>
          <div className="wbPanel">
            <table className="wbTable">
              <thead>
                <tr>
                  <th scope="col">Ref</th>
                  <th scope="col">Dataset</th>
                  <th scope="col">Geography</th>
                  <th scope="col">Format</th>
                  <th scope="col" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.ref}>
                    <td className="wbMono">{line.ref}</td>
                    <td>
                      <Link href={`/samples/${line.ref}`} className="portalRowLink">
                        {line.title}
                      </Link>
                      <div className="portalRowMeta">{line.field}</div>
                    </td>
                    <td>{line.geography || "Not stated"}</td>
                    <td>{line.format || "Not stated"}</td>
                    <td className="buyerRowAction">
                      <form action={removeFromCartAction}>
                        <input type="hidden" name="ref" value={line.ref} />
                        <button type="submit" className="formLinkBtn">
                          Remove
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <SendCartForm />
        </>
      )}

      {sent.length > 0 && (
        <>
          <h2 className="buyerH2">Requested</h2>
          <div className="wbPanel">
            <table className="wbTable">
              <thead>
                <tr>
                  <th scope="col">Sent</th>
                  <th scope="col">By</th>
                  <th scope="col">Datasets</th>
                  <th scope="col">Note</th>
                </tr>
              </thead>
              <tbody>
                {sent.map((request) => (
                  <tr key={request.id}>
                    <td>{day(request.createdAt.toISOString())}</td>
                    <td>{request.sentBy}</td>
                    <td className="wbMono">{request.datasets.join(", ")}</td>
                    <td>{request.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
