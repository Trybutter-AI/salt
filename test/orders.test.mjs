/**
 * Work orders: the check on what a buyer sends, where an order stands, and
 * the count of what has been recorded and delivered for it.
 *
 * The progress queries are the real ones (`lib/order-progress.mjs`), run
 * against the migrations and the seller app's tables as this app knows them.
 * Requires a throwaway Postgres in `DATABASE_URL`, like the schema test.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { after, test } from "node:test";
import postgres from "postgres";
import { readDeliveries, readProgress } from "../lib/order-progress.mjs";
import { deliveredPrice, matchedHours, matchedPrice, netOfFee, partyCode, readBook, readFee, withFee } from "../lib/market.mjs";
import {
  ORDER_STEPS,
  cleanDraft,
  costCents,
  daysFrom,
  draftFields,
  emptyDraft,
  timeframeOf,
  monthsFrom,
  hoursOf,
  orderStage,
  orderStatusName,
  readOrderForm,
  rightsAsked,
  stepAnswer,
  bidLines,
  feeName,
  stepError,
  stepTyped,
  stepsFor,
  unbilledHours,
} from "../lib/order-terms.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required. Point it at a throwaway Postgres.");
if (!/test/i.test(decodeURIComponent(new URL(url).pathname))) {
  throw new Error("Refusing to run: DATABASE_URL is not named like a test database, and this drops the public schema.");
}

const sql = postgres(url, { max: 1, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require", onnotice: () => {} });
after(() => sql.end());

const form = (fields) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) for (const v of [value].flat()) data.append(name, v);
  return data;
};
const asked = { scenes: ["food", "retail"], regions: "africa", rigs: "stereo", hours: "120", bid: "12", licenses: "exclusive" };

test("reads an order as it was picked, and names it", () => {
  const read = readOrderForm(form({ ...asked, dueOn: "2027-03-01", notes: "  Knife work  " }), "2026-12-14");
  assert.equal(read.ok, true);
  assert.deepEqual(read.order.scenes, ["food", "retail"]);
  assert.equal(read.order.hours, 120);
  assert.equal(read.order.dueOn, "2027-03-01");
  assert.equal(read.order.notes, "Knife work");
  assert.equal(read.order.title, "Food, Retail, 120 hours");
  assert.equal(read.order.bidCents, 1200);
});

test("an order needs a bid", () => {
  const { bid, ...unpriced } = asked;
  assert.deepEqual(readOrderForm(form(unpriced), "2026-12-14").errors, { bid: "Enter your bid per hour." });
  assert.equal(readOrderForm(form({ ...asked, bid: "0" }), "2026-12-14").ok, false);
});

test("refuses an order that says too little, field by field", () => {
  const read = readOrderForm(form({ scenes: "not-a-scene", rigs: "own", hours: "0", licenses: "assignment", dueOn: "2026-12-14" }), "2026-12-14");
  assert.equal(read.ok, false);
  assert.deepEqual(Object.keys(read.errors).sort(), ["bid", "dueOn", "hours", "licenses", "rigNote", "scenes"]);
});

test("takes a scene the list does not have, and a rig of the buyer's own once described", () => {
  const read = readOrderForm(form({ otherScene: "Bakeries", rigs: "own", rigNote: "Two wrist cameras, shipped", hours: "12.25", bid: "9.5", licenses: "full" }), "2026-12-14");
  assert.equal(read.ok, true);
  assert.equal(read.order.hours, 12.3);
  assert.equal(read.order.title, "Bakeries, 12.3 hours");
});

test("rights can be exclusive only, or non-exclusive as well, and the order is filed under the looser", () => {
  const only = readOrderForm(form(asked), "2026-12-14");
  assert.deepEqual([only.order.licenses, only.order.license], [["exclusive"], "exclusive"]);
  assert.equal(rightsAsked(only.order.licenses), "Exclusive only");

  const either = readOrderForm(form({ ...asked, licenses: ["full", "exclusive"] }), "2026-12-14");
  assert.deepEqual([either.order.licenses, either.order.license], [["full", "exclusive"], "full"]);
  assert.equal(rightsAsked(either.order.licenses), "Exclusive or non-exclusive");
});

test("the cards take an order one step at a time, each holding back only its own answer", () => {
  const today = "2026-12-14";
  const draft = emptyDraft();
  assert.deepEqual(ORDER_STEPS.map((s) => s.id), ["scenes", "regions", "rigs", "licenses", "hours", "due", "bid", "notes", "review"]);

  assert.equal(stepError("scenes", draft, today), "Pick a scene, or name one.");
  draft.otherScene = "Bakeries";
  assert.equal(stepError("scenes", draft, today), "");
  assert.equal(stepAnswer("scenes", draft), "Bakeries");

  /* Nowhere picked is anywhere. */
  assert.equal(stepError("regions", draft, today), "");
  assert.equal(stepAnswer("regions", draft), "Anywhere");

  draft.rigs = ["own"];
  assert.equal(stepError("rigs", draft, today), "Say what the rig is.");
  draft.rigs = ["umi", "stereo_slam"];
  assert.equal(stepError("rigs", draft, today), "");
  assert.equal(stepAnswer("rigs", draft), "UMI, Stereo with SLAM");

  assert.equal(stepError("licenses", draft, today), "Pick the rights.");
  draft.licenses = ["exclusive"];
  assert.equal(stepError("hours", draft, today), "Enter how many hours.");
  draft.hours = "40";
  assert.equal(stepAnswer("hours", draft), "40 hours");

  /* No deadline and no notes are answers too. */
  assert.equal(stepAnswer("due", draft), "No deadline");
  draft.dueOn = today;
  assert.equal(stepError("due", draft, today), "Pick a later day.");
  draft.dueOn = monthsFrom(today, 3);
  assert.equal(draft.dueOn, "2027-03-14");
  assert.equal(monthsFrom("2026-11-30", 3), "2027-02-28");
  assert.equal(stepError("due", draft, today), "");
  assert.equal(stepAnswer("due", draft), "By 14 Mar 2027");
  assert.equal(stepAnswer("notes", draft), "None");

  /* Every order carries a bid, and it is the buyer's own number. */
  assert.equal(stepError("bid", draft, today), "Enter your bid per hour.");
  draft.bid = "cheap";
  assert.equal(stepError("bid", draft, today), "Enter your bid per hour.");
  draft.bid = "$12.5";
  assert.equal(stepError("bid", draft, today), "");
  assert.equal(stepAnswer("bid", draft), "US$12.50 per hour");
  /* With the fee to hand, the chat says what the bid comes to. */
  assert.equal(stepAnswer("bid", draft, { bps: 2000, minCents: 0 }), "US$12.50 per hour, US$15 with Butter's 20% fee");
  assert.equal(stepError("review", draft, today), "");

  const read = readOrderForm(draftFields(draft), today);
  assert.equal(read.ok, true);
  assert.equal(read.order.title, "Bakeries, 40 hours");
  assert.equal(read.order.countries, "");
  assert.equal(read.order.bidCents, 1250);
});

test("the chat box takes what the cards lack, and is shut on a card with nothing to type", () => {
  const draft = emptyDraft();
  assert.equal(stepTyped("scenes", draft).field, "otherScene");
  assert.equal(stepTyped("regions", draft), null);
  assert.equal(stepTyped("rigs", draft), null);
  assert.equal(stepTyped("rigs", { ...draft, rigs: ["own"] }).field, "rigNote");
  assert.equal(stepTyped("licenses", draft), null);
  assert.deepEqual([stepTyped("hours", draft).kind, stepTyped("due", draft).kind, stepTyped("notes", draft).field], ["decimal", "date", "notes"]);
  assert.equal(stepTyped("bid", draft).field, "bid");
  assert.equal(stepTyped("review", draft), null);
});

test("a draft from the browser or the agent keeps only choices that exist", () => {
  const draft = cleanDraft({ scenes: ["food", "casino"], rigs: "umi", licenses: ["assignment", "full"], otherScene: 7, hours: "12" });
  assert.deepEqual(draft, { ...emptyDraft(), scenes: ["food"], licenses: ["full"], hours: "12" });
  assert.deepEqual(cleanDraft(null), emptyDraft());
});

test("an accepted order is confirmed, then collecting, then delivering", () => {
  assert.equal(orderStage("requested", { linked: false, deliveredSeconds: 0 }), "requested");
  assert.equal(orderStage("accepted", { linked: false, deliveredSeconds: 0 }), "confirmed");
  assert.equal(orderStage("accepted", { linked: true, deliveredSeconds: 0 }), "collecting");
  assert.equal(orderStage("accepted", { linked: true, deliveredSeconds: 60 }), "delivering");
  assert.equal(orderStage("complete", { linked: true, deliveredSeconds: 60 }), "complete");
  assert.equal(orderStage("cancelled", { linked: true, deliveredSeconds: 60 }), "cancelled");
});

test("bills only delivered hours not billed yet, and never past what was ordered", () => {
  assert.equal(hoursOf(5400), 1.5);
  assert.equal(costCents(1.5, 1200), 1800);
  assert.equal(unbilledHours({ orderedHours: 100, deliveredSeconds: 36 * 3600, billedHours: 10 }), 26);
  assert.equal(unbilledHours({ orderedHours: 20, deliveredSeconds: 36 * 3600, billedHours: 0 }), 20);
  assert.equal(unbilledHours({ orderedHours: 20, deliveredSeconds: 3600, billedHours: 5 }), 0);
});

test("counts what was recorded, staged and delivered under the work linked to an order", async () => {
  await sql.unsafe("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await promisify(execFile)("node", [path.join(ROOT, "scripts", "migrate.mjs")], { env: { ...process.env, DATABASE_URL: url } });
  await sql.unsafe(await readFile(path.join(ROOT, "test", "fixtures", "external-tables.sql"), "utf8"));

  const [{ id: buyer }] = await sql`INSERT INTO buyers (username, password_hash, name, status) VALUES ('acme', 'x', 'Acme Robotics', 'approved') RETURNING id`;
  const [{ id: other }] = await sql`INSERT INTO buyers (username, password_hash, name, status) VALUES ('other', 'x', 'Other Lab', 'approved') RETURNING id`;
  const [{ id: org }] = await sql`INSERT INTO organizations (name) VALUES ('Seller') RETURNING id`;
  const [{ id: below }] = await sql`INSERT INTO organizations (name) VALUES ('Seller below') RETURNING id`;

  const order = async (buyerId) =>
    (await sql`
      INSERT INTO buyer_orders (buyer_id, title, scenes, rigs, hours, license, status, rate_cents_per_hour)
      VALUES (${buyerId}, 'Kitchens', '{food}', '{head}', 10, 'full', 'accepted', 1200) RETURNING id
    `)[0].id;
  const mine = Number(await order(buyer));
  const unlinked = Number(await order(buyer));
  const theirs = Number(await order(other));

  const contract = async (orgId, buyerId, parent = null) =>
    (await sql`INSERT INTO contracts (buyer_id, org_id, parent_contract_id) VALUES (${buyerId}, ${orgId}, ${parent}) RETURNING id`)[0].id;
  const top = await contract(org, buyer);
  const child = await contract(below, buyer, top);
  const elsewhere = await contract(org, other);
  await sql`INSERT INTO buyer_order_work (order_id, contract_id) VALUES (${mine}, ${top}), (${theirs}, ${elsewhere})`;

  let n = 0;
  /** A recording of `seconds` under a contract; `state` is recorded, staged or delivered. */
  const recording = async (orgId, contractId, seconds, state, batchStatus = "done") => {
    const [{ id: assignment }] = await sql`INSERT INTO assignments (org_id, task, contract_id) VALUES (${orgId}, 'Prep', ${contractId}) RETURNING id`;
    const [{ id: episode }] = await sql`
      INSERT INTO data_episodes (org_id, assignment_id, capture_id, ready_for_delivery_at)
      VALUES (${orgId}, ${assignment}, ${`c${++n}`}, ${state === "recorded" ? null : new Date()}) RETURNING id
    `;
    /* Two lenses of one recording: it is as long as one of them, not both. */
    for (const name of ["Camera0.mp4", "Camera1.mp4"]) {
      await sql`INSERT INTO data_files (org_id, episode_id, object_key, filename, size_bytes, duration_seconds) VALUES (${orgId}, ${episode}, ${`k${n}${name}`}, ${name}, 1, ${seconds})`;
    }
    if (state !== "delivered") return episode;
    const [{ id: delivery }] = await sql`
      INSERT INTO buyer_deliveries (partner, date_folder, status, finished_at) VALUES ('acme', '20261210', ${batchStatus}, '2026-12-10T08:00:00Z') RETURNING id
    `;
    await sql`INSERT INTO buyer_delivery_episodes (delivery_id, episode_id, org_id, assignment_id, duration_seconds) VALUES (${delivery}, ${episode}, ${orgId}, ${assignment}, ${seconds})`;
    return episode;
  };

  await recording(org, top, 3600, "recorded");
  await recording(org, top, 1800, "staged");
  const gone = await recording(org, top, 7200, "delivered");
  await recording(below, child, 3600, "delivered");
  await recording(org, top, 900, "delivered", "failed");
  await recording(org, elsewhere, 36000, "delivered");
  /* Delivered under a copyright assignment: the files are deleted and the batch remembers the length. */
  await sql`DELETE FROM data_files WHERE episode_id = ${gone}`;

  const rows = await readProgress(sql, [mine, unlinked]);
  assert.equal(rows.length, 1, "an order with no work linked has no row");
  const [p] = rows;
  assert.equal(p.orderId, mine);
  assert.equal(p.recordings, 5);
  assert.equal(p.recordedSeconds, 3600 + 1800 + 7200 + 3600 + 900);
  assert.equal(p.stagedSeconds, 1800 + 900, "staged, and one whose batch failed and is still to go");
  assert.equal(p.deliveredSeconds, 7200 + 3600, "finished batches only, the workspace below included, and nobody else's order");

  assert.deepEqual(await readDeliveries(sql, mine), [{ day: "2026-12-10", recordings: 2, seconds: 10800 }]);
  assert.deepEqual(await readDeliveries(sql, unlinked), []);

  /* Billing price. Linked by hand, the footage is at the order's own price. */
  assert.equal(await deliveredPrice(sql, mine, 1200), 1200);
  assert.equal(await deliveredPrice(sql, unlinked, 1200), 1200, "nothing delivered");
  /* Matched on the market, each workspace's hours are at its ask and the fee:
     three hours at $9.00 and one at $6.00 come to $8.25 an hour. */
  const second = await contract(org, buyer);
  await sql`INSERT INTO buyer_order_work (order_id, contract_id) VALUES (${mine}, ${second})`;
  await recording(org, second, 3600, "delivered");
  for (const [work, ask, pays] of [[top, 750, 900], [second, 500, 600]]) {
    const [{ id: invite }] = await sql`INSERT INTO sow_invites (org_id, buyer_order_id, contract_id, status) VALUES (${org}, ${mine}, ${work}, 'accepted') RETURNING id`;
    await sql`
      INSERT INTO market_matches (order_id, ask_id, invite_id, hours, bid_cents_per_hour, ask_cents_per_hour, buyer_cents_per_hour)
      VALUES (${mine}, 1, ${invite}, 5, 1200, ${ask}, ${pays})
    `;
  }
  assert.equal(await deliveredPrice(sql, mine, 1200), 825);
  assert.deepEqual([...(await matchedPrice(sql, [mine]))], [[mine, 750]]);
});

test("a bid that expires today stands for the whole day, whatever zone the database is in", async () => {
  const [{ id: buyer }] = await sql`
    INSERT INTO buyers (username, password_hash, name) VALUES ('book-day', 'x', 'Book Day') RETURNING id
  `;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  /* A zone whose calendar day differs from the app's right now: ahead of it late in the day, behind it early. */
  const zone = now.getUTCHours() >= 12 ? "Pacific/Kiritimati" : "Etc/GMT+12";
  await sql.begin(async (tx) => {
    await tx.unsafe(`SET LOCAL TIME ZONE '${zone}'`);
    const [{ differs }] = await tx`SELECT current_date <> (now() AT TIME ZONE 'UTC')::date AS differs`;
    assert.equal(differs, true);
    const bid = async (expiresOn) =>
      Number(
        (
          await tx`
            INSERT INTO buyer_orders (buyer_id, title, scenes, regions, rigs, hours, license, status, rate_cents_per_hour, kind, expires_on)
            VALUES (${buyer}, 'Bid', ${["food"]}, ${["africa"]}, ${["head"]}, 10, 'assignment', 'accepted', 700, 'shelf', ${expiresOn})
            RETURNING id
          `
        )[0].id
      );
    const stands = await bid(today);
    const over = await bid(yesterday);
    const book = await readBook(tx, Number(buyer));
    const ours = book.bids.filter((b) => [stands, over].includes(b.id));
    assert.deepEqual(ours.map((b) => [b.id, b.expiresOn]), [[stands, today]]);
  });
});

test("the book lists committed bids and open asks without names, less the hours matched", async () => {
  await sql`TRUNCATE market_matches, market_asks, sow_invites RESTART IDENTITY`;
  const [{ id: buyer }] = await sql`
    INSERT INTO buyers (username, password_hash, name) VALUES ('book-a', 'x', 'Book A') RETURNING id
  `;
  const [{ id: rival }] = await sql`
    INSERT INTO buyers (username, password_hash, name) VALUES ('book-b', 'x', 'Book B') RETURNING id
  `;
  const bid = async (who, cents, status) =>
    Number(
      (
        await sql`
          INSERT INTO buyer_orders (buyer_id, title, scenes, other_scene, regions, rigs, hours, license, status, rate_cents_per_hour)
          VALUES (${who}, 'Bid', ${["food"]}, 'Bakeries', ${["africa"]}, ${["head"]}, 120, 'assignment', ${status}, ${cents})
          RETURNING id
        `
      )[0].id
    );
  const mine = await bid(buyer, 900, "accepted");
  const theirs = await bid(rival, 1200, "accepted");
  const waiting = await bid(buyer, 2000, "quoted");
  const [{ id: ask }] = await sql`
    INSERT INTO market_asks (org_id, scenes, region, rigs, hours, ask_cents_per_hour, timeframe)
    VALUES (41, ${["food", "retail"]}, 'africa', ${["head"]}, 80, 500, 'week') RETURNING id
  `;
  await sql`
    INSERT INTO market_asks (org_id, scenes, region, rigs, hours, ask_cents_per_hour, status)
    VALUES (41, ${["food"]}, 'africa', ${["head"]}, 80, 300, 'closed')
  `;

  /* Every price in the book is before Butter's 20%; what a buyer pays at it rides along. */
  const fee = await readFee(sql);
  assert.deepEqual(fee, { bps: 2000, minCents: 0 });
  assert.deepEqual([300, 500, 1000].map((ask) => withFee(ask, fee)), [360, 600, 1200]);

  let book = await readBook(sql, Number(buyer));
  const ours = book.bids.filter((b) => [mine, theirs, waiting].includes(b.id));
  /* An order keeps the most its account pays, fee included: 1200 is a bid of 1000, 900 one of 750. */
  assert.deepEqual(ours.map((b) => [b.id, b.centsPerHour, b.payCentsPerHour, b.hours, b.mine]), [
    [theirs, 1000, 1200, 120, false],
    [mine, 750, 900, 120, true],
  ]);
  assert.deepEqual(book.asks, [
    {
      id: Number(ask), scenes: ["food", "retail"], otherScene: "", regions: ["africa"], rigs: ["head"], hours: 80,
      centsPerHour: 500, payCentsPerHour: 600, mine: false, recorded: false, timeframe: "< 1 wk", party: partyCode("seller", 41), expiresOn: null,
    },
  ]);
  /* Who posted a line is a code and no more; a bid's time frame is what its deadline allows. */
  assert.match(book.asks[0].party, /^Seller [0-9A-F]{4}$/);
  assert.deepEqual(ours.map((b) => [b.party, b.timeframe]), [
    [partyCode("buyer", rival), "Open"],
    [partyCode("buyer", buyer), "Open"],
  ]);
  assert.notEqual(partyCode("buyer", rival), partyCode("buyer", buyer));
  assert.deepEqual(
    ["2026-12-15", "2026-12-25", "2027-01-20", "2027-06-01", null].map((due) => timeframeOf(due, "2026-12-15")),
    ["ASAP", "< 1 wk", "< 1 mo", "< 3 mo", "Open"],
  );

  /* The service matched 50 hours of the ask to our bid; the invite is unanswered. */
  const [{ id: invite }] = await sql`INSERT INTO sow_invites (org_id, buyer_order_id) VALUES (41, ${mine}) RETURNING id`;
  await sql`
    INSERT INTO market_matches (order_id, ask_id, invite_id, hours, bid_cents_per_hour, ask_cents_per_hour)
    VALUES (${mine}, ${ask}, ${invite}, 50, 900, 500)
  `;
  book = await readBook(sql, Number(buyer));
  assert.equal(book.bids.find((b) => b.id === mine).hours, 70);
  assert.equal(book.asks[0].hours, 30);
  assert.deepEqual([...(await matchedHours(sql, [mine, theirs]))], [[mine, 50]]);

  /* Declined, the hours are back on the book. */
  await sql`UPDATE sow_invites SET status = 'declined' WHERE id = ${invite}`;
  book = await readBook(sql, Number(buyer));
  assert.equal(book.bids.find((b) => b.id === mine).hours, 120);
  assert.equal((await matchedHours(sql, [mine])).size, 0);
});

test("an off the shelf order is asked less, and is always non-exclusive with no deadline", () => {
  assert.deepEqual(stepsFor("shelf").map((s) => s.id), ["scenes", "regions", "rigs", "hours", "bid", "expires", "review"]);
  assert.deepEqual(stepsFor("wild").map((s) => s.id), ORDER_STEPS.map((s) => s.id));
  assert.equal(emptyDraft("shelf").kind, "shelf");
  assert.equal(emptyDraft().kind, "wild");
  assert.equal(cleanDraft({ kind: "nonsense" }).kind, "wild");

  /* What an in the wild order would carry is dropped: rights, deadline, notes, the buyer's own rig. */
  const draft = { ...emptyDraft("shelf"), scenes: ["food"], rigs: ["stereo", "own"], rigNote: "Ours", hours: "40", bid: "8", dueOn: "2027-03-01", notes: "Knife work", licenses: ["exclusive"], expiresOn: "2026-12-15" };
  const read = readOrderForm(draftFields(draft), "2026-12-15");
  assert.equal(read.ok, true);
  assert.deepEqual(
    [read.order.kind, read.order.licenses, read.order.license, read.order.dueOn, read.order.notes, read.order.rigs, read.order.rigNote, read.order.expiresOn],
    ["shelf", ["full"], "full", null, "", ["stereo"], "", "2026-12-15"],
  );
  /* It needs no rights picked, where an in the wild order does. It does need a day to stand until: today, a day order, is the soonest. */
  const bare = { ...emptyDraft("shelf"), scenes: ["food"], rigs: ["umi"], hours: "40", bid: "8" };
  assert.equal(stepError("expires", bare, "2026-12-15"), "Pick when it expires.");
  assert.equal(stepError("expires", { ...bare, expiresOn: "2026-12-14" }, "2026-12-15"), "Pick today or a later day.");
  assert.equal(stepError("review", { ...bare, expiresOn: "2026-12-15" }, "2026-12-15"), "");
  assert.equal(stepAnswer("expires", { ...bare, expiresOn: "2026-12-22" }), "Until 22 Dec 2026");
  assert.equal(daysFrom("2026-12-28", 7), "2027-01-04");
  assert.equal(readOrderForm(form(asked), "2026-12-15").order.expiresOn, null);
  assert.equal(readOrderForm(form(asked), "2026-12-15").order.kind, "wild");
});

test("says where an order stands on the Orders list", () => {
  const at = (order) => orderStatusName({ kind: "wild", status: "accepted", hours: 100, matched: 0, expiresOn: null, ...order }, "2026-12-15");
  /* In the wild: open, then partly committed while some hours are still on the market, then committed. */
  assert.deepEqual([0, 40, 100, 130].map((matched) => at({ matched })), ["Open", "Partly committed", "Committed", "Committed"]);
  /* Off the shelf: open until its day passes, delivered once it trades, closed when nothing met it. */
  const shelf = (order) => at({ kind: "shelf", ...order });
  assert.equal(shelf({ expiresOn: "2026-12-15" }), "Open");
  assert.equal(shelf({ expiresOn: "2026-12-14" }), "Closed");
  assert.equal(shelf({ expiresOn: "2026-12-14", matched: 100 }), "Delivered");
  /* A member's order nobody has accepted is not on the market yet. */
  assert.equal(at({ status: "quoted" }), "Waiting");
  assert.equal(at({ status: "complete" }), "Complete");
});

test("a bid is before the fee: the fee goes on top, and comes off again to the same bid", () => {
  const fee = { bps: 2000, minCents: 0 };
  assert.equal(feeName(fee), "20%");
  assert.equal(feeName({ bps: 1250, minCents: 0 }), "12.5%");
  assert.deepEqual(bidLines("3", fee), [
    ["Your bid", "US$3 per hour"],
    ["Butter fee (20%)", "US$0.60 per hour"],
    ["You pay", "US$3.60 per hour"],
  ]);
  assert.deepEqual(bidLines("cheap", fee), []);
  /* What the order keeps is the bid with the fee; the market shows the bid. */
  assert.equal(netOfFee(300, fee), 250);
  for (const f of [fee, { bps: 1250, minCents: 0 }, { bps: 2000, minCents: 25 }]) {
    for (let bid = 1; bid <= 2500; bid += 1) assert.equal(netOfFee(withFee(bid, f), f), bid);
  }
});
