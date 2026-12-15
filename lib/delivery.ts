import "server-only";
import { sql } from "./db";
import { seal, secretKey } from "./secret-box.mjs";

/**
 * Where a buyer company receives its data: a bucket of theirs, and the keys
 * that let Butter write to it.
 *
 * Two kinds, the two Butter's delivery service can write to: an S3 bucket
 * (Amazon's or any S3-compatible store) and an Azure Blob container. What
 * names the place is kept as it was typed and shown back. The keys are sealed
 * before they are stored and never leave the server again: the page says they
 * are saved and when, and replacing them means typing them again.
 *
 * An order can have a destination of its own (`buyer_order_delivery_endpoints`),
 * kept the same way; without one its footage goes where the account's does.
 *
 * Saving here does not start or change a delivery. Butter reads these with
 * `scripts/read-delivery.mjs` when it sets a delivery up (`--order <id>` for an order's own).
 */

export type DeliveryKind = "s3" | "azure_blob";

export const DELIVERY_KINDS: { value: DeliveryKind; label: string }[] = [
  { value: "s3", label: "Amazon S3 or compatible" },
  { value: "azure_blob", label: "Azure Blob Storage" },
];

export type DeliverySettings =
  | { kind: "s3"; bucket: string; prefix: string; region: string; endpoint: string }
  | { kind: "azure_blob"; account: string; container: string };

export type SavedDelivery = { settings: DeliverySettings; updatedAt: Date; updatedBy: string | null };

export type DeliveryErrors = Partial<Record<string, string>>;

export function canSaveDelivery(): boolean {
  return secretKey(process.env) !== null;
}

export async function getDelivery(buyerId: number): Promise<SavedDelivery | null> {
  if (!sql) return null;
  const [row] = await sql<{ kind: DeliveryKind; settings: Record<string, string>; updatedAt: Date; updatedBy: string | null }[]>`
    SELECT e.kind, e.settings, e.updated_at AS "updatedAt", i.email AS "updatedBy"
    FROM buyer_delivery_endpoints e
    LEFT JOIN buyer_members i ON i.id = e.updated_by
    WHERE e.buyer_id = ${buyerId}
  `;
  if (!row) return null;
  return { settings: { ...row.settings, kind: row.kind } as DeliverySettings, updatedAt: row.updatedAt, updatedBy: row.updatedBy };
}

const field = (form: FormData, name: string) => (form.get(name)?.toString() ?? "").trim();

/** What was typed, checked: the settings and the secret apart, or what is wrong with each field. */
export function readDeliveryForm(
  form: FormData
): { ok: true; settings: DeliverySettings; secret: Record<string, string> } | { ok: false; errors: DeliveryErrors } {
  const errors: DeliveryErrors = {};
  const kind = field(form, "kind");

  if (kind === "s3") {
    const bucket = field(form, "bucket");
    const prefix = field(form, "prefix").replace(/^\/+/, "");
    const region = field(form, "region");
    const endpoint = field(form, "endpoint");
    const accessKeyId = field(form, "accessKeyId");
    const secretAccessKey = field(form, "secretAccessKey");

    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) errors.bucket = "Enter the bucket's name, without s3://.";
    if (prefix.length > 500 || /[\s?#]/.test(prefix)) errors.prefix = "A folder path, without spaces.";
    if (!/^[a-z0-9-]{2,40}$/.test(region)) errors.region = "Enter the region, such as us-east-1.";
    if (endpoint) {
      let https = false;
      try {
        const url = new URL(endpoint);
        https = url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
      } catch {}
      if (!https || endpoint.length > 300) errors.endpoint = "An https address, or leave it empty for Amazon.";
    }
    if (!/^\S{8,200}$/.test(accessKeyId)) errors.accessKeyId = "Enter the access key ID.";
    if (!/^\S{8,400}$/.test(secretAccessKey)) errors.secretAccessKey = "Enter the secret access key.";

    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return { ok: true, settings: { kind, bucket, prefix, region, endpoint }, secret: { accessKeyId, secretAccessKey } };
  }

  if (kind === "azure_blob") {
    const account = field(form, "account").toLowerCase();
    const container = field(form, "container").toLowerCase();
    /* Pasted from the portal it often arrives with its leading question mark. */
    const sasToken = field(form, "sasToken").replace(/^\?/, "");

    if (!/^[a-z0-9]{3,24}$/.test(account)) errors.account = "Enter the storage account's name.";
    if (!/^[a-z0-9](?:[a-z0-9]|-(?!-)){1,61}[a-z0-9]$/.test(container)) errors.container = "Enter the container's name.";
    if (!/^\S{20,2000}$/.test(sasToken) || !/(^|&)sig=/.test(sasToken)) errors.sasToken = "Paste the whole SAS token.";

    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return { ok: true, settings: { kind, account, container }, secret: { sasToken } };
  }

  return { ok: false, errors: { kind: "Choose where the data goes." } };
}

/** Saves a company's delivery details, replacing any it had. */
export async function saveDelivery(
  buyerId: number,
  memberId: number,
  settings: DeliverySettings,
  secret: Record<string, string>
): Promise<void> {
  const key = secretKey(process.env);
  if (!sql || !key) throw new Error("Delivery details cannot be saved: no database or no BUYER_SECRETS_KEY.");
  const { kind, ...shown } = settings;
  await sql`
    INSERT INTO buyer_delivery_endpoints (buyer_id, kind, settings, secret_sealed, updated_by)
    VALUES (${buyerId}, ${kind}, ${sql.json(shown)}, ${seal(secret, key)}, ${memberId})
    ON CONFLICT (buyer_id) DO UPDATE SET
      kind = EXCLUDED.kind, settings = EXCLUDED.settings, secret_sealed = EXCLUDED.secret_sealed,
      updated_by = EXCLUDED.updated_by, updated_at = now()
  `;
}

export async function removeDelivery(buyerId: number): Promise<void> {
  if (!sql) return;
  await sql`DELETE FROM buyer_delivery_endpoints WHERE buyer_id = ${buyerId}`;
}

/** One line that names a destination: "bucket/folder", or "account/container". */
export function destinationName(settings: DeliverySettings): string {
  return settings.kind === "s3" ? [settings.bucket, settings.prefix].filter(Boolean).join("/") : `${settings.account}/${settings.container}`;
}

/** The destination an order has of its own, or null when it uses the account's. The caller has checked the order is the account's. */
export async function getOrderDelivery(orderId: number): Promise<SavedDelivery | null> {
  if (!sql) return null;
  const [row] = await sql<{ kind: DeliveryKind; settings: Record<string, string>; updatedAt: Date; updatedBy: string | null }[]>`
    SELECT e.kind, e.settings, e.updated_at AS "updatedAt", i.email AS "updatedBy"
    FROM buyer_order_delivery_endpoints e
    LEFT JOIN buyer_members i ON i.id = e.updated_by
    WHERE e.order_id = ${orderId}
  `;
  if (!row) return null;
  return { settings: { ...row.settings, kind: row.kind } as DeliverySettings, updatedAt: row.updatedAt, updatedBy: row.updatedBy };
}

/** Gives one of the account's orders a destination of its own, replacing any it had. False when the order is not the account's. */
export async function saveOrderDelivery(
  buyerId: number,
  orderId: number,
  memberId: number,
  settings: DeliverySettings,
  secret: Record<string, string>
): Promise<boolean> {
  const key = secretKey(process.env);
  if (!sql || !key) throw new Error("Delivery details cannot be saved: no database or no BUYER_SECRETS_KEY.");
  const { kind, ...shown } = settings;
  const rows = await sql`
    INSERT INTO buyer_order_delivery_endpoints (order_id, kind, settings, secret_sealed, updated_by)
    SELECT o.id, ${kind}, ${sql.json(shown)}, ${seal(secret, key)}, ${memberId}
    FROM buyer_orders o WHERE o.id = ${orderId} AND o.buyer_id = ${buyerId}
    ON CONFLICT (order_id) DO UPDATE SET
      kind = EXCLUDED.kind, settings = EXCLUDED.settings, secret_sealed = EXCLUDED.secret_sealed,
      updated_by = EXCLUDED.updated_by, updated_at = now()
    RETURNING order_id
  `;
  return rows.length > 0;
}

/** Puts an order back on the account's destination. */
export async function removeOrderDelivery(buyerId: number, orderId: number): Promise<void> {
  if (!sql) return;
  await sql`
    DELETE FROM buyer_order_delivery_endpoints e USING buyer_orders o
    WHERE e.order_id = o.id AND o.id = ${orderId} AND o.buyer_id = ${buyerId}
  `;
}
