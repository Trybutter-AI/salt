import { NextResponse, type NextRequest } from "next/server";
import { verifyBuyerSession } from "../../../../../lib/buyer-auth";
import { emailDomain } from "../../../../../lib/auth/kyb";
import { roomOpen } from "../../../../../lib/nda";
import { captureServerEvent } from "../../../../../lib/posthog-server";
import { mayDownloadOriginals } from "../../../../../lib/original-access";
import { readOriginal } from "../../../../../lib/sample-files";
import { getRoomObject } from "../../../../../lib/sample-room";
import { createPresignedDownloadUrl, isStorageConfigured } from "../../../../../lib/storage";
import { fileStem, stampImage } from "../../../../../lib/watermark.mjs";

/**
 * One sample's file, for a signed-in buyer. Anyone else gets a 404, the same
 * as for a sample that is not in the room, so the ids cannot be probed from
 * outside.
 *
 * A picture is never sent as it is stored. This server reads the original,
 * stamps a copy with "BUTTER" and the buyer's email across it, and sends the
 * copy; the original stays in the bucket. `?w=` asks for a narrower copy, for
 * a tile. `?download=1` sends it as a file to keep. If a picture cannot be
 * stamped nothing is sent. The one way a picture leaves unstamped is
 * `?original=1`, a download for an account Butter has opened that dataset's
 * originals to (`lib/original-access`).
 *
 * Audio and video are a redirect to a bucket link that runs out in an hour,
 * long enough to play a sample through: a player that seeks comes back to
 * this path and is checked again each time.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const LINK_SECONDS = 3600;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gone = () => new NextResponse(null, { status: 404, headers: NO_STORE });

  const buyer = await verifyBuyerSession();
  if (!buyer || !(await roomOpen(buyer.memberId, buyer.buyerId))) return gone();

  const { id } = await params;
  const file = /^\d{1,15}$/.test(id) ? await getRoomObject(Number(id)) : null;
  if (!file || !isStorageConfigured(file.objectKey)) return gone();

  /* The file as it is stored, to keep: only where Butter has opened this dataset's originals to the account. */
  if (req.nextUrl.searchParams.get("original") === "1") {
    if (!(await mayDownloadOriginals(buyer, file.datasetRef))) return gone();
    await captureServerEvent(`buyer:${buyer.email}`, "buyer_original_downloaded", {
      item_id: Number(id),
      dataset_ref: file.datasetRef,
      kind: file.kind,
      email_domain: emailDomain(buyer.email),
    });
    const original = await createPresignedDownloadUrl(file.objectKey, 300, {
      disposition: "attachment",
      filename: file.filename,
      contentType: file.contentType,
    });
    return NextResponse.redirect(original, { status: 302, headers: NO_STORE });
  }

  if (file.kind !== "image") {
    const url = await createPresignedDownloadUrl(file.objectKey, LINK_SECONDS, {
      disposition: "inline",
      contentType: file.contentType,
    });
    return NextResponse.redirect(url, { status: 302, headers: NO_STORE });
  }

  const width = Number(req.nextUrl.searchParams.get("w")) || undefined;
  const download = req.nextUrl.searchParams.get("download") === "1";
  let stamped: Buffer;
  try {
    stamped = await stampImage(await readOriginal(file.objectKey), buyer.email, width);
  } catch (err) {
    console.error("[sample room] picture not stamped", err);
    return gone();
  }
  if (download) {
    await captureServerEvent(`buyer:${buyer.email}`, "buyer_sample_downloaded", {
      item_id: Number(id),
      kind: "image",
      email_domain: emailDomain(buyer.email),
    });
  }
  return new NextResponse(new Uint8Array(stamped), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(stamped.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileStem(file.title)}.jpg"`,
      /* The copy is this buyer's alone: their browser may keep it a while, nothing shared may. */
      "Cache-Control": "private, max-age=900",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
