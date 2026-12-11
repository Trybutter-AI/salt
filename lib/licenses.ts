import "server-only";
import { sql } from "./db";

/**
 * A buyer company's open SOWs and licenses.
 *
 * The seller app owns `contracts`, one row for each pairing of a buyer with a
 * workspace that sells to it, and this app reads the buyer's half: what the
 * agreement is, when it was signed, when it ends, how many hours it asks for,
 * and the agreement document. A contract is open until it is archived.
 *
 * Left out on purpose: which workspace is on the other side, what Butter pays
 * that workspace, the workspace's notes, and orders a workspace passes down
 * to another (`parent_contract_id`), which are the same hours counted again.
 */

export type LicenseKind = "listing" | "full" | "exclusive" | "assignment";

/** The seller app's names for the legal types, in `lib/buyer-terms.ts` there. */
export const LICENSE_LABELS: Record<LicenseKind, string> = {
  listing: "Listing license",
  full: "Non-exclusive license",
  exclusive: "Exclusive license",
  assignment: "Copyright assignment",
};

export type BuyerLicense = {
  id: number;
  title: string | null;
  kind: LicenseKind;
  signedOn: string | null;
  endsOn: string | null;
  totalHours: number | null;
  agreementUrl: string | null;
  /** The listings a listing license covers. */
  listings: string[];
};

type Row = Omit<BuyerLicense, "id" | "totalHours" | "agreementUrl"> & {
  id: string;
  totalHours: string | null;
  agreementUrl: string | null;
};

/** Only an https link is ever handed to a page: this text was typed in by a person. */
function safeLink(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export async function listBuyerLicenses(buyerId: number): Promise<BuyerLicense[]> {
  if (!sql) return [];
  const rows = await sql<Row[]>`
    SELECT c.id, c.title, c.license AS kind,
           to_char(c.signed_on, 'YYYY-MM-DD') AS "signedOn",
           to_char(c.ends_on, 'YYYY-MM-DD') AS "endsOn",
           c.total_hours AS "totalHours", c.agreement_url AS "agreementUrl",
           COALESCE(
             (SELECT array_agg(l.title ORDER BY l.title)
              FROM contract_listings cl JOIN listings l ON l.id = cl.listing_id
              WHERE cl.contract_id = c.id),
             '{}'
           ) AS listings
    FROM contracts c
    WHERE c.buyer_id = ${buyerId} AND c.archived_at IS NULL AND c.parent_contract_id IS NULL
    ORDER BY c.signed_on DESC NULLS LAST, c.id DESC
  `;
  return rows.map((r) => ({
    ...r,
    id: Number(r.id),
    totalHours: r.totalHours === null ? null : Number(r.totalHours),
    agreementUrl: safeLink(r.agreementUrl),
  }));
}
