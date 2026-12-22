import { NextResponse, type NextRequest } from "next/server";
import { verifyBuyerSession } from "../../../../../lib/buyer-auth";
import { emailDomain } from "../../../../../lib/auth/kyb";
import { mayDownloadOriginals } from "../../../../../lib/original-access";
import { roomOpen } from "../../../../../lib/nda";
import { captureServerEvent } from "../../../../../lib/posthog-server";
import { getFullRecording } from "../../../../../lib/sample-room";
import { createPresignedDownloadUrl, isStorageConfigured } from "../../../../../lib/storage";

/**
 * One full recording as one .tar: both cameras, sound, sensors and
 * calibration. Only for an account Butter has opened the dataset's originals
 * to; anyone else gets the same 404 as for a dataset that is not there.
 *
 * The tar is already in the bucket and runs to several gigabytes, so the
 * browser reads it from there and can pick up a download that stopped. The
 * link lasts long enough for that, and this path makes a new one each time.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const LINK_SECONDS = 6 * 3600;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ ref: string }> }) {
  const gone = () => new NextResponse(null, { status: 404, headers: NO_STORE });

  const buyer = await verifyBuyerSession();
  if (!buyer || !(await roomOpen(buyer.memberId, buyer.buyerId))) return gone();

  const { ref } = await params;
  if (!(await mayDownloadOriginals(buyer, ref))) return gone();
  const recording = await getFullRecording(ref);
  if (!recording || !isStorageConfigured(recording.objectKey)) return gone();

  await captureServerEvent(`buyer:${buyer.email}`, "buyer_original_downloaded", {
    dataset_ref: ref.trim().toUpperCase(),
    kind: "recording",
    files: recording.files,
    email_domain: emailDomain(buyer.email),
  });
  const url = await createPresignedDownloadUrl(recording.objectKey, LINK_SECONDS, {
    disposition: "attachment",
    filename: recording.filename,
    contentType: "application/x-tar",
  });
  return NextResponse.redirect(url, { status: 302, headers: NO_STORE });
}
