import { NextResponse, type NextRequest } from "next/server";
import { verifyBuyerSession } from "../../../../../lib/buyer-auth";
import { emailDomain } from "../../../../../lib/auth/kyb";
import { roomOpen } from "../../../../../lib/nda";
import { captureServerEvent } from "../../../../../lib/posthog-server";
import { readOriginal } from "../../../../../lib/sample-files";
import { getRoomDataset, listRoomPictures } from "../../../../../lib/sample-room";
import { isStorageConfigured } from "../../../../../lib/storage";
import { PDF_WIDTH, fileStem, stampImage, stampedPdf } from "../../../../../lib/watermark.mjs";

/**
 * A dataset's sample pictures as one PDF for the signed-in buyer to keep:
 * a page for each picture, in the order the room shows them, every page
 * stamped with "BUTTER" and the buyer's email. Made when asked for; nothing
 * is stored. Audio and video are not in it.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
/** How many originals are read and stamped at once. */
const AT_ONCE = 4;
/** A sample is a few dozen pages. More than this is not made in one request. */
const MAX_PAGES = 200;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ ref: string }> }) {
  const gone = () => new NextResponse(null, { status: 404, headers: NO_STORE });

  const buyer = await verifyBuyerSession();
  if (!buyer || !(await roomOpen(buyer.memberId, buyer.buyerId))) return gone();

  const { ref } = await params;
  const found = await getRoomDataset(ref);
  if (!found) return gone();
  const pictures = (await listRoomPictures(found.dataset.ref)).filter((p) => isStorageConfigured(p.objectKey));
  if (pictures.length === 0 || pictures.length > MAX_PAGES) return gone();

  const pages: Buffer[] = new Array(pictures.length);
  try {
    let next = 0;
    const worker = async () => {
      for (let i = next++; i < pictures.length; i = next++) {
        pages[i] = await stampImage(await readOriginal(pictures[i].objectKey), buyer.email, PDF_WIDTH);
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, pictures.length) }, worker));
  } catch (err) {
    /* One page that cannot be stamped stops the file: no page goes out unstamped. */
    console.error("[sample room] PDF not made", err);
    return gone();
  }

  const pdf = await stampedPdf(pages, `${found.dataset.ref} ${found.dataset.title}`);
  await captureServerEvent(`buyer:${buyer.email}`, "buyer_sample_downloaded", {
    dataset_ref: found.dataset.ref,
    kind: "pdf",
    pages: pages.length,
    email_domain: emailDomain(buyer.email),
  });
  return new NextResponse(new Uint8Array(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.length),
      "Content-Disposition": `attachment; filename="${fileStem(found.dataset.ref, found.dataset.title)}.pdf"`,
      ...NO_STORE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
