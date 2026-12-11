/**
 * Sealing a buyer's access details before they are stored.
 *
 * AES-256-GCM under a key from `BUYER_SECRETS_KEY`, which lives in the
 * service's settings and never in the database, so a copy of the table is not
 * a set of working credentials. The sealed text carries its own version, so
 * the key can be changed later and old rows told apart.
 *
 * Plain JavaScript with nothing server-only, so the test runs this file itself.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";

/**
 * The key, or null when none is set or it is not 32 bytes of base64.
 * @param {Record<string, string | undefined>} env
 * @returns {Buffer | null}
 */
export function secretKey(env) {
  const raw = env.BUYER_SECRETS_KEY;
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  return key.length === 32 ? key : null;
}

/** @param {unknown} value @param {Buffer} key @returns {string} */
export function seal(value, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [VERSION, iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
}

/**
 * What was sealed, or a throw if the text was changed or the key is wrong.
 * @param {string} sealed @param {Buffer} key @returns {unknown}
 */
export function open(sealed, key) {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || !body) throw new Error("Not a sealed value.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8"));
}
