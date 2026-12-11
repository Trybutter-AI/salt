import { NextResponse, type NextRequest } from "next/server";
import { verifyBuyerSession } from "../../../../lib/buyer-auth";
import { getRoomObject } from "../../../../lib/sample-room";
import { createPresignedDownloadUrl, isStorageConfigured } from "../../../../lib/storage";

/**
 * One sample's file, for a signed-in buyer: a redirect to a bucket link that
 * runs out. Anyone else gets a 404, the same as for a sample that is not in
 * the room, so the ids cannot be probed from outside.
 *
 * The link lasts an hour, long enough to watch a sample through: a player
 * that seeks comes back to this path and is checked again each time.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const LINK_SECONDS = 3600;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gone = () => new NextResponse(null, { status: 404, headers: NO_STORE });

  const buyer = await verifyBuyerSession();
  if (!buyer || buyer.status !== "approved") return gone();

  const { id } = await params;
  const file = /^\d{1,15}$/.test(id) ? await getRoomObject(Number(id)) : null;
  if (!file || !isStorageConfigured(file.objectKey)) return gone();

  const url = await createPresignedDownloadUrl(file.objectKey, LINK_SECONDS, {
    disposition: "inline",
    contentType: file.contentType,
  });
  return NextResponse.redirect(url, { status: 302, headers: NO_STORE });
}
