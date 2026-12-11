import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { InviteError, inviteBuyer, listCartRequests, listInvites, revokeBuyer } from "../../../../lib/buyer-invites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** ADMIN_TOKEN as a bearer, compared in constant time. With none set the route is off. */
function refusal(req: NextRequest): NextResponse | null {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return json({ error: "Endpoint disabled. Set ADMIN_TOKEN to enable." }, 503);
  const given = Buffer.from(req.headers.get("authorization")?.match(/^bearer\s+(.+)$/i)?.[1] ?? "", "utf8");
  const expected = Buffer.from(token, "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected) ? null : json({ error: "Unauthorized." }, 401);
}

/** Who is invited to the buyer app, and the carts buyers have sent. */
export async function GET(req: NextRequest) {
  const refused = refusal(req);
  if (refused) return refused;
  try {
    const [invites, cartRequests] = await Promise.all([listInvites(), listCartRequests()]);
    return json({ invites, cartRequests });
  } catch (err) {
    if (err instanceof InviteError) return json({ error: err.message }, 500);
    throw err;
  }
}

/**
 * Butter's own changes to the invite list. One of:
 *
 *   { "invite": "ana@acme.com", "company"?: "Acme Robotics", "name"?: "Ana Diaz", "note"?: "met at CoRL" }
 *       `company` is a buyer as Butter App names it; leave it out for a prospect
 *   { "revoke": "ana@acme.com" }   takes the address off and ends its sessions
 */
export async function POST(req: NextRequest) {
  const refused = refusal(req);
  if (refused) return refused;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Send a JSON object." }, 400);

  try {
    if ("invite" in body) {
      return json({ ok: true, ...(await inviteBuyer({ email: body.invite, company: body.company, name: body.name, note: body.note })) });
    }
    if ("revoke" in body) {
      return (await revokeBuyer(body.revoke)) ? json({ ok: true }) : json({ error: "That address is not invited." }, 404);
    }
  } catch (err) {
    if (err instanceof InviteError) return json({ error: err.message }, 400);
    throw err;
  }
  return json({ error: "Send invite or revoke." }, 400);
}
