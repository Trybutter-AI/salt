import type { Metadata } from "next";
import Link from "next/link";
import DataRows, { type DataRow } from "../../components/buyer/DataRows";
import SendCartForm from "../../components/buyer/SendCartForm";
import { removeFromCartAction } from "../../actions/cart";
import { requireBuyer } from "../../../lib/buyer-portal";
import { listCart, listSentCarts, sameDatasets } from "../../../lib/cart";
import { listRoomDatasets } from "../../../lib/sample-room";
import { day } from "../../../lib/format";

export const metadata: Metadata = {
  title: "Sample room",
  robots: { index: false, follow: false },
};

/* Samples are saved and removed while the page is open, so nothing here is cached. */
export const dynamic = "force-dynamic";

const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");

/**
 * The buyer's own room: the samples they saved from the chat. Under it,
 * sending the saved samples to Butter, and what was sent before.
 */
export default async function SampleRoomPage() {
  const buyer = await requireBuyer("/samples");
  const [lines, sent, catalog] = await Promise.all([
    listCart(buyer),
    listSentCarts(buyer),
    listRoomDatasets(),
  ]);

  /* In the order they were saved. */
  const saved = lines.flatMap((line) =>
    catalog.filter((d) => d.ref === line.ref),
  );

  /* The room as it stands is what Butter was last asked for: nothing new to send. */
  const requested =
    sent.length > 0 &&
    sameDatasets(
      sent[0].datasets,
      lines.map((line) => line.ref),
    );

  const rows: DataRow[] = saved.map((d) => ({
    key: `sample-${d.ref}`,
    name: d.title,
    href: d.files > 0 ? `/samples/${d.ref}` : undefined,
    detail: join(d.ref, d.geography),
    amount: d.onHand || "Not stated",
    format: d.format || "Not stated",
    action: (
      <form action={removeFromCartAction}>
        <input type="hidden" name="ref" value={d.ref} />
        <button type="submit" className="formLinkBtn">
          Remove
        </button>
      </form>
    ),
  }));

  return (
    <main className="buyerPage">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Sample room</h1>

      {rows.length === 0 ? (
        <p className="wbEmpty">
          Nothing here yet. <Link href="/start">Get started</Link>
        </p>
      ) : (
        <DataRows rows={rows} />
      )}

      {saved.length > 0 && <SendCartForm requested={requested} />}

      {sent.length > 0 && (
        <>
          <h2 className="buyerH2">Requested</h2>
          <table className="wbTable buyerList">
            <thead>
              <tr>
                <th scope="col">Sent</th>
                <th scope="col">Samples</th>
              </tr>
            </thead>
            <tbody>
              {sent.map((request) => (
                <tr key={request.id}>
                  <td>{day(request.createdAt.toISOString())}</td>
                  <td className="wbMono">{request.datasets.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
