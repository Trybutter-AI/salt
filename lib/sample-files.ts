import "server-only";
import { createPresignedDownloadUrl } from "./storage";
import { MAX_BYTES } from "./watermark.mjs";

/**
 * The bytes of a sample's original file, read from the bucket by this server.
 * Only for a picture about to be stamped: the original is never passed on.
 */
export async function readOriginal(objectKey: string): Promise<Buffer> {
  const url = await createPresignedDownloadUrl(objectKey, 120);
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`sample original not read: ${res.status}`);
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new Error("sample original too large to stamp");
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error("sample original too large to stamp");
  return bytes;
}
