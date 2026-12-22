import { Readable } from "node:stream";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import { NextResponse, type NextRequest } from "next/server";
import { verifyBuyerSession } from "../../../../../lib/buyer-auth";
import { emailDomain } from "../../../../../lib/auth/kyb";
import { mayDownloadOriginals } from "../../../../../lib/original-access";
import { zipStream } from "../../../../../lib/original-zip.mjs";
import { roomOpen } from "../../../../../lib/nda";
import { captureServerEvent } from "../../../../../lib/posthog-server";
import { getRoomDataset, listRoomFiles } from "../../../../../lib/sample-room";
import { createPresignedDownloadUrl, isStorageConfigured } from "../../../../../lib/storage";
import { fileStem } from "../../../../../lib/watermark.mjs";

/**
 * A dataset's sample files as they are stored, with no stamp, in one zip.
 * Only for an account Butter has opened that dataset's originals to; anyone
 * else gets the same 404 as for a dataset that is not there.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 900;

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ ref: string }> }) {
  const gone = () => new NextResponse(null, { status: 404, headers: NO_STORE });

  const buyer = await verifyBuyerSession();
  if (!buyer || !(await roomOpen(buyer.memberId, buyer.buyerId))) return gone();

  const { ref } = await params;
  const found = await getRoomDataset(ref);
  if (!found || !(await mayDownloadOriginals(buyer, found.dataset.ref))) return gone();
  const files = (await listRoomFiles(found.dataset.ref)).filter((f) => isStorageConfigured(f.objectKey));
  if (files.length === 0) return gone();

  const stem = fileStem(found.dataset.ref, found.dataset.title);
  const body = zipStream(files, stem, async (file: { objectKey: string }) => {
    const res = await fetch(await createPresignedDownloadUrl(file.objectKey, 900), { cache: "no-store" });
    if (!res.ok || !res.body) throw new Error(`sample original not read: ${res.status}`);
    return Readable.fromWeb(res.body as unknown as NodeWebStream);
  });

  await captureServerEvent(`buyer:${buyer.email}`, "buyer_original_downloaded", {
    dataset_ref: found.dataset.ref,
    kind: "zip",
    files: files.length,
    email_domain: emailDomain(buyer.email),
  });
  return new NextResponse(body as unknown as ReadableStream, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${stem}.zip"`,
      ...NO_STORE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
