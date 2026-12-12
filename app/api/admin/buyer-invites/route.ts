import type { NextRequest } from "next/server";
import { json, refusal } from "../../../../lib/admin-token";
import { InviteError, inviteBuyer, listCartRequests, listInvites, revokeBuyer, saveForBuyer } from "../../../../lib/buyer-invites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
 *   { "save": { "company": "Acme Robotics", "field": "health" } }
 *       puts every dataset whose field contains that word in the Sample room of
 *       each person invited at the company; `email` in place of `company` is
 *       one person, `refs: ["HC-01"]` in place of `field` is those datasets.
 *       Answers { people, datasets }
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
    if ("save" in body && body.save && typeof body.save === "object") {
      return json({ ok: true, ...(await saveForBuyer(body.save)) });
    }
    if ("revoke" in body) {
      return (await revokeBuyer(body.revoke)) ? json({ ok: true }) : json({ error: "That address is not invited." }, 404);
    }
  } catch (err) {
    if (err instanceof InviteError) return json({ error: err.message }, 400);
    throw err;
  }
  return json({ error: "Send invite, revoke or save." }, 400);
}
