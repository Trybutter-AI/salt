import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { MemberError, addMember, listCartRequests, listMembers, removeMember } from "../../../../lib/buyer-members";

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

/** Every member of every buyer account, and the carts buyers have sent. */
export async function GET(req: NextRequest) {
  const refused = refusal(req);
  if (refused) return refused;
  try {
    const [members, cartRequests] = await Promise.all([listMembers(), listCartRequests()]);
    return json({ members, cartRequests });
  } catch (err) {
    if (err instanceof MemberError) return json({ error: err.message }, 500);
    throw err;
  }
}

/**
 * Butter's own changes to who is a member. One of:
 *
 *   { "add": "ana@acme.com", "company"?: "Acme Robotics", "role"?: "owner", "name"?: "Ana Diaz", "note"?: "met at CoRL" }
 *       `company` is a buyer as Butter App names it; leave it out for a prospect.
 *       `role` is owner, admin or member, and a member when left out.
 *       Sent again for someone already there, it changes what is given.
 *   { "remove": "ana@acme.com" }   removes the member and ends their sessions
 */
export async function POST(req: NextRequest) {
  const refused = refusal(req);
  if (refused) return refused;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Send a JSON object." }, 400);

  try {
    if ("add" in body) {
      return json({
        ok: true,
        ...(await addMember({ email: body.add, company: body.company, name: body.name, note: body.note, role: body.role })),
      });
    }
    if ("remove" in body) {
      return (await removeMember(body.remove)) ? json({ ok: true }) : json({ error: "That address is not a member." }, 404);
    }
  } catch (err) {
    if (err instanceof MemberError) return json({ error: err.message }, 400);
    throw err;
  }
  return json({ error: "Send add or remove." }, 400);
}
