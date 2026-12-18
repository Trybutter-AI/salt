import Link from "next/link";

/**
 * The one list every buyer page uses: a ruled table with a name, a line of
 * detail, an amount, a format and one action. The chat's results, the sample
 * room's samples and its footage are all drawn with it, so a dataset looks
 * the same wherever it turns up.
 */
export type DataRow = {
  key: string;
  name: string;
  /** Where the name leads. Left out, the name is plain text. */
  href?: string;
  /** Opens in a new tab: a file rather than a page. */
  file?: boolean;
  detail: string;
  /** A second line under the detail, such as the samples a search matched. */
  note?: string;
  amount: string;
  format: string;
  action?: React.ReactNode;
  /** A second control, in a column of its own before the first. Each cell holds one. */
  before?: React.ReactNode;
};

export default function DataRows({ rows }: { rows: DataRow[] }) {
  const two = rows.some((row) => row.before !== undefined);
  return (
    <table className="wbTable buyerList">
      <thead>
        <tr>
          <th scope="col">Data</th>
          <th scope="col">Detail</th>
          <th scope="col">OTS quantity</th>
          <th scope="col">Format</th>
          {two && <th scope="col" />}
          <th scope="col" />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <td>
              {!row.href ? (
                row.name
              ) : row.file ? (
                <a href={row.href} target="_blank" rel="noopener noreferrer" className="portalRowLink">
                  {row.name}
                </a>
              ) : (
                <Link href={row.href} className="portalRowLink">
                  {row.name}
                </Link>
              )}
            </td>
            <td>
              {row.detail}
              {row.note && <div className="portalRowMeta">{row.note}</div>}
            </td>
            <td className="wbMono">{row.amount}</td>
            <td className="wbMono">{row.format}</td>
            {two && <td className="buyerRowAction">{row.before}</td>}
            <td className="buyerRowAction">{row.action}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
