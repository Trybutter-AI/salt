import type { NextRequest } from "next/server";
import { json, refusal } from "../../../../lib/admin-token";
import { setOriginalAccess } from "../../../../lib/original-access";
import { MemberError, addMember, listCartRequests, listMembers, removeMember, saveForBuyer } from "../../../../lib/buyer-members";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
 *   { "save": { "company": "Acme Robotics", "field": "health" } }
 *       puts every dataset whose field contains that word in the account's
 *       Sample room; `email` in place of `company` names the account, or the
 *       person where they have none, by one of its members, and
 *       `refs: ["HC-01"]` in place of `field` is those datasets.
 *       Answers { company, datasets }
 *   { "originals": { "company": "Acme Robotics", "refs": ["HC-01"], "revoke"?: true } }
 *       lets that account download those datasets' sample files as they are
 *       stored, with no stamp; `revoke` takes it away again.
 *       Answers { company, datasets }, every dataset now open to it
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
    if ("save" in body && body.save && typeof body.save === "object") {
      return json({ ok: true, ...(await saveForBuyer(body.save)) });
    }
    if ("originals" in body && body.originals && typeof body.originals === "object") {
      const done = await setOriginalAccess(body.originals);
      return "error" in done ? json(done, 400) : json({ ok: true, ...done });
    }
    if ("remove" in body) {
      return (await removeMember(body.remove)) ? json({ ok: true }) : json({ error: "That address is not a member." }, 404);
    }
  } catch (err) {
    if (err instanceof MemberError) return json({ error: err.message }, 400);
    throw err;
  }
  return json({ error: "Send add, remove, save or originals." }, 400);
}
