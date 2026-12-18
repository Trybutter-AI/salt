/**
 * Jia: the checks on a message that arrives for it, and what it keeps.
 *
 * The store queries are the real ones (`lib/jia-store.mjs`), run against the
 * migrations and the seller app's tables as this app knows them. Requires a
 * throwaway Postgres in `DATABASE_URL`, like the schema test.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { after, before, test } from "node:test";
import postgres from "postgres";
import {
  addressOf,
  ownersFrom,
  phoneOf,
  provenSender,
  signedByResend,
  signedByTwilio,
  textOfHtml,
  threadOf,
  whatsappParts,
} from "../lib/jia-inbound.mjs";
import {
  closeProposal,
  keepInbound,
  keepProposal,
  keepReply,
  orderFromProposal,
  orderHolder,
  proposalSummary,
  readDesk,
  readThread,
  recordPrice,
  takeProposal,
} from "../lib/jia-store.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required. Point it at a throwaway Postgres.");
if (!/test/i.test(decodeURIComponent(new URL(url).pathname))) {
  throw new Error("Refusing to run: DATABASE_URL is not named like a test database, and this drops the public schema.");
}

const sql = postgres(url, { max: 1, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require", onnotice: () => {} });
after(() => sql.end());

/* ── A message is checked before it is read ── */

test("a Resend delivery is taken only with its signature, and only while fresh", () => {
  const key = Buffer.from("jia-test-secret");
  const secret = `whsec_${key.toString("base64")}`;
  const body = '{"type":"email.received"}';
  const now = 1_800_000_000_000;
  const timestamp = String(now / 1000);
  const signature = `v1,${createHmac("sha256", key).update(`msg_1.${timestamp}.${body}`).digest("base64")}`;
  const sent = { secret, id: "msg_1", timestamp, body, now };

  assert.equal(signedByResend({ ...sent, signature }), true);
  assert.equal(signedByResend({ ...sent, signature: `v1,other ${signature}` }), true);
  assert.equal(signedByResend({ ...sent, signature, body: body + " " }), false);
  assert.equal(signedByResend({ ...sent, signature, now: now + 301_000 }), false);
  assert.equal(signedByResend({ ...sent, signature: null }), false);
  assert.equal(signedByResend({ ...sent, signature, secret: "" }), false);
});

test("a Twilio delivery is taken only with its signature", () => {
  const authToken = "token";
  const address = "https://marketplace.test/api/jia/whatsapp";
  const params = { From: "whatsapp:+14155550100", Body: "hello", MessageSid: "SM1" };
  const signature = createHmac("sha1", authToken)
    .update(`${address}Bodyhello` + "Fromwhatsapp:+14155550100" + "MessageSidSM1")
    .digest("base64");

  assert.equal(signedByTwilio({ authToken, url: address, params, signature }), true);
  assert.equal(signedByTwilio({ authToken, url: address, params: { ...params, Body: "yes" }, signature }), false);
  assert.equal(signedByTwilio({ authToken, url: address + "?x=1", params, signature }), false);
  assert.equal(signedByTwilio({ authToken, url: address, params, signature: null }), false);
});

test("only the people listed are Jia's, by address or number", () => {
  const owners = ownersFrom(" Zoey <Zoey@Trybutter.ai>, +1 (415) 555-0100, whatsapp:+254700000001, not an owner ,");
  assert.deepEqual([...owners], ["zoey@trybutter.ai", "+14155550100", "+254700000001"]);
  assert.equal(owners.has(addressOf("Zoey T <zoey@trybutter.ai>")), true);
  assert.equal(owners.has(phoneOf("whatsapp:+14155550100")), true);
  assert.equal(addressOf("someone"), "");
  assert.equal(phoneOf("whatsapp:12345"), "");
  assert.equal(ownersFrom(undefined).size, 0);
});

test("an email that did not pass DMARC is nobody's", () => {
  assert.equal(provenSender({ spf: "pass", dkim: "pass", dmarc: "pass" }), true);
  assert.equal(provenSender({ spf: "pass", dkim: "pass", dmarc: "fail" }), false);
  assert.equal(provenSender({ dkim: "pass" }), false);
  assert.equal(provenSender(null), false);
});

test("a forward and the replies under it are one thread", () => {
  assert.equal(threadOf("Fwd: RE: Fw:  Pricing for  kitchen footage"), "pricing for kitchen footage");
  assert.equal(threadOf("Re: Pricing for kitchen footage"), "pricing for kitchen footage");
  assert.equal(threadOf(undefined), "");
});

test("an HTML email is read as its words, and a long answer is cut at line ends", () => {
  assert.equal(textOfHtml("<style>p{}</style><p>They said &quot;$3&quot; &amp; no more.</p><div>Second<br>line</div>"), 'They said "$3" & no more.\nSecond\nline');
  const parts = whatsappParts(["a".repeat(900), "b".repeat(900), "c".repeat(10)].join("\n"), 1500);
  assert.deepEqual(parts.map((p) => p.length), [900, 911]);
  assert.deepEqual(whatsappParts("short"), ["short"]);
});

/* ── What Jia keeps ── */

const proposed = {
  buyer: "Acme Robotics", kind: "wild", scenes: ["food"], regions: ["africa"], rigs: ["stereo"], hours: 500,
  bid_cents_per_hour: 250, exclusive: false, needed_by: "2027-03-01", good_until: null, tasks: "Prep and plating",
};

test("a proposed order is checked by the order form's own rules", () => {
  const read = orderFromProposal(proposed, "2026-12-15");
  assert.equal(read.ok, true);
  assert.deepEqual(
    { ...read.order, title: undefined },
    {
      title: undefined, scenes: ["food"], otherScene: "", regions: ["africa"], countries: "", rigs: ["stereo"], rigNote: "",
      hours: 500, bidCents: 250, dueOn: "2027-03-01", license: "full", licenses: ["full"], notes: "Prep and plating",
      kind: "wild", expiresOn: null,
    }
  );
  assert.equal(read.order.title, "Food, 500 hours");

  const shelf = orderFromProposal({ ...proposed, kind: "shelf", needed_by: null, good_until: "2026-12-31", exclusive: true }, "2026-12-15");
  assert.equal(shelf.ok, true);
  assert.deepEqual([shelf.order.kind, shelf.order.licenses, shelf.order.dueOn, shelf.order.expiresOn, shelf.order.notes], ["shelf", ["full"], null, "2026-12-31", ""]);

  assert.deepEqual(orderFromProposal({ ...proposed, rigs: [] }, "2026-12-15").errors, { rigs: "Pick a rig." });
  assert.deepEqual(orderFromProposal({ ...proposed, needed_by: "2026-12-15" }, "2026-12-15").errors, { dueOn: "Pick a later day." });
  assert.equal(proposalSummary("order", proposed), "in the wild order for Acme Robotics: 500 hours of food in africa, bid US$2.50 per hour, needed by 2027-03-01");
  assert.equal(
    proposalSummary("sample_room", { email: "dana@acme.test", company: "Acme Robotics", datasets: ["DS-01", "DS-02"] }),
    "let dana@acme.test into the sample room on Acme Robotics's account with DS-01, DS-02"
  );
});

const me = "zoey@trybutter.ai";
const inbound = (over = {}) => ({ channel: "email", sender: me, thread: "pricing", subject: "Fwd: Pricing", body: "They would pay $3.", externalId: "em_1", ...over });

before(async () => {
  await sql.unsafe("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await promisify(execFile)("node", [path.join(ROOT, "scripts", "migrate.mjs")], { env: { ...process.env, DATABASE_URL: url } });
  await sql.unsafe(await readFile(path.join(ROOT, "test", "fixtures", "external-tables.sql"), "utf8"));
});

test("a message delivered twice is kept once, and a thread reads back in order", async () => {
  const first = await keepInbound(sql, inbound());
  assert.equal(typeof first, "number");
  assert.equal(await keepInbound(sql, inbound()), null);
  await keepReply(sql, { channel: "email", sender: me, thread: "pricing", subject: "Fwd: Pricing", body: "Recorded." });
  await keepInbound(sql, inbound({ body: "yes", externalId: "em_2" }));
  /* Another person's thread of the same name, and WhatsApp with no id, stay apart. */
  await keepInbound(sql, inbound({ sender: "sam@trybutter.ai", externalId: "em_3" }));
  await keepInbound(sql, inbound({ channel: "whatsapp", thread: "", externalId: null }));
  await keepInbound(sql, inbound({ channel: "whatsapp", thread: "", externalId: null }));

  const thread = await readThread(sql, { channel: "email", sender: me, thread: "pricing" });
  assert.deepEqual(thread.map((t) => [t.role, t.text]), [["owner", "They would pay $3."], ["jia", "Recorded."], ["owner", "yes"]]);
  assert.match(thread[0].at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/);
});

test("the desk shows accounts, the market, the price book, datasets and what is waiting", async () => {
  const [{ id: message }] = await sql`SELECT id FROM jia_messages WHERE external_id = 'em_1'`;
  const [{ id: acme }] = await sql`INSERT INTO buyers (username, password_hash, name, status) VALUES ('acme', 'x', 'Acme Robotics', 'approved') RETURNING id`;
  await sql`INSERT INTO buyers (username, password_hash, name, status) VALUES ('empty', 'x', 'Empty Co', 'approved')`;
  await sql`INSERT INTO buyer_members (email, buyer_id, role) VALUES ('later@acme.test', ${acme}, 'member'), ('dana@acme.test', ${acme}, 'owner')`;
  await sql`INSERT INTO buyer_members (email, buyer_id, role, revoked_at) VALUES ('gone@acme.test', ${acme}, 'owner', now())`;
  await sql`
    INSERT INTO buyer_orders (buyer_id, title, scenes, regions, rigs, hours, license, status, rate_cents_per_hour, kind)
    VALUES (${acme}, 'Kitchens', '{food}', '{africa}', '{stereo}', 100, 'full', 'accepted', 360, 'wild')
  `;
  await sql`
    INSERT INTO sample_room_datasets (ref, title, field, source, format, position)
    VALUES ('DS-01', 'Kitchen prep', 'Food service', 'Hidden source', 'Stereo video', 1), ('DS-02', 'Gone', 'Food service', 'x', '', 2)
  `;
  await sql`UPDATE sample_room_datasets SET removed_at = now() WHERE ref = 'DS-02'`;

  assert.equal(await recordPrice(sql, Number(message), { party: "Acme Robotics", side: "bid", kind: "wild", scenes: ["food"], regions: [], rigs: [], hours: 500, cents_per_hour: 300, note: "firm", contact: "dana@acme.test" }), null);
  assert.equal(await recordPrice(sql, Number(message), { party: "Mama Njeri", side: "ask", kind: "shelf", cents_per_hour: 150, hours: null }), null);
  assert.equal(await recordPrice(sql, Number(message), { party: "", side: "bid", kind: "wild", cents_per_hour: 300 }), "a price with nobody's name on it");
  assert.equal(await recordPrice(sql, Number(message), { party: "Acme", side: "bid", kind: "wild", cents_per_hour: 0 }), "a price that is not an amount");

  const proposal = await keepProposal(sql, { sender: me, messageId: Number(message), kind: "order", payload: proposed });
  await keepProposal(sql, { sender: "sam@trybutter.ai", messageId: Number(message), kind: "order", payload: proposed });

  const desk = await readDesk(sql, me);
  assert.match(desk.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(desk.fee_bps, 2000);
  /* The fixture's own buyer, Memories.ai, is on the list too, with nobody on it. */
  assert.deepEqual(desk.buyers.filter((b) => b.name !== "Memories.ai"), [
    { name: "Acme Robotics", members: 2, emails: ["later@acme.test", "dana@acme.test"] },
    { name: "Empty Co", members: 0, emails: [] },
  ]);
  /* The order's price is the bid and the fee; the book shows the bid. */
  assert.deepEqual(desk.book, [{ side: "bid", kind: "wild", scenes: ["food"], regions: ["africa"], rigs: ["stereo"], hours: 100, cents_per_hour: 300, until: null }]);
  assert.deepEqual(desk.recorded.map((r) => [r.party, r.side, r.kind, r.hours, r.cents_per_hour]), [
    ["Mama Njeri", "ask", "shelf", null, 150],
    ["Acme Robotics", "bid", "wild", 500, 300],
  ]);
  /* A dataset's source is never among what Jia is shown. */
  assert.deepEqual(desk.datasets, [{ ref: "DS-01", title: "Kitchen prep", field: "Food service", geography: "", format: "Stereo video", description: "" }]);
  assert.deepEqual(desk.proposals, [{ id: proposal, kind: "order", summary: proposalSummary("order", proposed) }]);
  assert.equal(desk.scenes.some((s) => s.id === "food"), true);
});

test("a proposal is taken once, by the person it was made to, and not by the message that made it", async () => {
  const [{ id: made }] = await sql`SELECT id FROM jia_messages WHERE external_id = 'em_1'`;
  const [{ id: later }] = await sql`SELECT id FROM jia_messages WHERE external_id = 'em_2'`;
  const [{ id }] = await sql`SELECT id FROM jia_proposals WHERE sender = ${me}`;
  const take = { sender: me, id: Number(id), beforeMessage: Number(later), as: "done" };

  assert.equal(await takeProposal(sql, { ...take, beforeMessage: Number(made) }), null);
  assert.equal(await takeProposal(sql, { ...take, sender: "sam@trybutter.ai" }), null);
  const taken = await takeProposal(sql, take);
  assert.deepEqual([taken.kind, taken.payload.buyer, taken.payload.bid_cents_per_hour], ["order", "Acme Robotics", 250]);
  assert.equal(await takeProposal(sql, take), null);

  /* The order belongs to the account's owner, not whoever was added first. */
  const holder = await orderHolder(sql, "acme robotics");
  const [{ id: dana }] = await sql`SELECT id FROM buyer_members WHERE email = 'dana@acme.test'`;
  assert.deepEqual([holder.name, holder.memberId], ["Acme Robotics", Number(dana)]);
  assert.equal(await orderHolder(sql, "Empty Co"), null);

  await closeProposal(sql, taken.id, { failed: true, outcome: "Not placed: Pick a rig." });
  const [row] = await sql`SELECT status, outcome, order_id FROM jia_proposals WHERE id = ${taken.id}`;
  assert.deepEqual([row.status, row.outcome, row.order_id], ["failed", "Not placed: Pick a rig.", null]);
  assert.deepEqual((await readDesk(sql, me)).proposals, []);
});
