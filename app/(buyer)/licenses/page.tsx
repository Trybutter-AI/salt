import type { Metadata } from "next";
import { requireBuyer } from "../../../lib/buyer-portal";
import { LICENSE_LABELS, listBuyerLicenses } from "../../../lib/licenses";
import { day } from "../../../lib/format";

export const metadata: Metadata = { title: "SOWs and licenses", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Every open SOW and license the buyer's company holds with Butter. */
export default async function LicensesPage() {
  const buyer = await requireBuyer("/licenses");
  const licenses = buyer.buyerId === null ? [] : await listBuyerLicenses(buyer.buyerId);

  return (
    <main className="wbSection">
      <div className="wbHeader">
        <h1 className="wbH1">SOWs and licenses</h1>
      </div>

      {licenses.length === 0 ? (
        <p className="wbEmpty">No active SOWs or licenses.</p>
      ) : (
        <div className="wbPanel">
          <table className="wbTable">
            <thead>
              <tr>
                <th scope="col">Agreement</th>
                <th scope="col">Type</th>
                <th scope="col">Signed</th>
                <th scope="col">Ends</th>
                <th scope="col" className="buyerHours">Hours</th>
                <th scope="col">Document</th>
              </tr>
            </thead>
            <tbody>
              {licenses.map((license) => (
                <tr key={license.id}>
                  <td>
                    {license.title || LICENSE_LABELS[license.kind]}
                    {license.listings.length > 0 && <div className="portalRowMeta">{license.listings.join(", ")}</div>}
                  </td>
                  <td>{LICENSE_LABELS[license.kind]}</td>
                  <td>{day(license.signedOn) ?? "Not signed"}</td>
                  <td>{day(license.endsOn) ?? "No end date"}</td>
                  <td className="wbNum buyerHours">{license.totalHours ?? ""}</td>
                  <td>
                    {license.agreementUrl ? (
                      <a href={license.agreementUrl} target="_blank" rel="noopener noreferrer" className="portalRowLink">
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
        </div>
      )}
    </main>
  );
}
