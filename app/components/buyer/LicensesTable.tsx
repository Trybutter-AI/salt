import { LICENSE_LABELS, type BuyerLicense } from "../../../lib/licenses";
import { day } from "../../../lib/format";

/** A company's open SOWs and licenses, one row each. */
export default function LicensesTable({ licenses }: { licenses: BuyerLicense[] }) {
  if (licenses.length === 0) return <p className="wbEmpty">No active SOWs or licenses.</p>;

  return (
    <table className="wbTable buyerList">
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
  );
}
