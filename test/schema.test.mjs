/**
 * Schema integrity.
 *
 * The schema used to be applied by an `ensureSchema()` that every request
 * awaited. That put DDL on a buyer-facing page load, let two instances race
 * each other over the same backfill, and turned a statement the database
 * rejected into a 500 on the marketplace index instead of a failed deploy.
 * It is now `scripts/migrate.mjs`, run once as Railway's pre-deploy command.
 *
 * So these tests cover the two halves of that: the migrations apply cleanly
 * and repeatably, and the app no longer carries any DDL to run at all.
 *
 * Requires a throwaway Postgres in `DATABASE_URL`. Every test drops and
 * recreates the public schema, so the name has to look like a test database.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { after, beforeEach, test } from "node:test";
import postgres from "postgres";

const execFileAsync = promisify(execFile);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error(
    "DATABASE_URL is required. Point it at a throwaway Postgres — these tests drop the public schema."
  );
}

/* These tests are destructive, and `npm test` picks up whatever is already in
   the environment, which on a developer's machine is just as likely to be the
   dev database as a scratch one. A production URL has reached a shell this
   way before. Refuse anything that isn't named like a test database. */
const databaseName = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (!/test/i.test(databaseName)) {
  throw new Error(
    `Refusing to run: DATABASE_URL points at "${databaseName}", which is not named like a test ` +
      `database. These tests drop the public schema. Use a database with "test" in its name.`
  );
}

const sql = postgres(url, {
  max: 1,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require",
  onnotice: () => {},
});

/** Runs the real migration script, the way the deploy does. */
async function migrate() {
  return execFileAsync("node", [path.join(ROOT, "scripts", "migrate.mjs")], {
    env: { ...process.env, DATABASE_URL: url },
  });
}

/** The tables the seller app owns and this app only reads. */
async function createExternalTables() {
  const fixture = await readFile(path.join(ROOT, "test", "fixtures", "external-tables.sql"), "utf8");
  await sql.unsafe(fixture);
}

beforeEach(async () => {
  await sql.unsafe("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
});

/* Without this the pooled connection keeps the event loop alive and the
   runner hangs after the last assertion instead of exiting. */
after(async () => {
  await sql.end();
});

test("applies to an empty database", async () => {
  await migrate();

  const tables = (
    await sql`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' ORDER BY table_name
    `
  ).map((r) => r.table_name);

  assert.deepEqual(tables, [
    "buyer_cart_items",
    "buyer_cart_requests",
    "buyer_delivery_endpoints",
    "buyer_interest",
    "buyer_members",
    "buyer_nda_on_file",
    "buyer_nda_signatures",
    "buyer_order_delivery_endpoints",
    "buyer_order_work",
    "buyer_orders",
    "buyer_original_access",
    "buyer_payments",
    "buyer_sessions",
    "buyers",
    "jia_messages",
    "jia_prices",
    "jia_proposals",
    "sample_index",
    "sample_index_state",
    "sample_room_recordings",
    "schema_migrations",
  ]);
});

/**
 * The point of a migration step over the old boot-time DDL: each file is
 * applied once and recorded, so a second deploy is a no-op rather than a
 * re-run of every statement against the live database.
 */
test("applies each migration exactly once", async () => {
  await migrate();
  const first = await sql`SELECT name, applied_at FROM schema_migrations ORDER BY name`;

  const { stdout } = await migrate();
  const second = await sql`SELECT name, applied_at FROM schema_migrations ORDER BY name`;

  assert.match(stdout, /nothing to do/);
  assert.deepEqual(
    second.map((r) => r.applied_at.toISOString()),
    first.map((r) => r.applied_at.toISOString()),
    "a second run should not have re-applied anything"
  );

  const files = (await readdir(path.join(ROOT, "migrations"))).filter((f) => f.endsWith(".sql"));
  assert.equal(first.length, files.length, "every migration file should be recorded");
});

/**
 * Production already has these tables — they were created by the old
 * `ensureSchema()` long before `schema_migrations` existed. The first real
 * run of this script happens against that database, not an empty one.
 */
test("applies to a database that already has the tables", async () => {
  const dir = path.join(ROOT, "migrations");
  /* Up to 0005, which is as far as anything was ever applied without being
     recorded. 0006 renames a table and its columns, and no earlier file can
     be run again over that: Postgres resolves the old column name before it
     looks at IF NOT EXISTS. */
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql") && f < "0006").sort()) {
    await sql.unsafe(await readFile(path.join(dir, file), "utf8"));
  }

  await migrate();

  const [{ count }] = await sql`SELECT count(*)::int AS count FROM schema_migrations`;
  assert.ok(count > 0, "migrations should have been recorded against the existing schema");
});

/**
 * The regression guard for the outage itself. Nothing the app imports at
 * request time may carry DDL: if it does, it runs on somebody's page load
 * again, and the next schema mistake is a 500 rather than a red deploy.
 */
test("the app carries no DDL", async () => {
  const offenders = [];

  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!/\.tsx?$/.test(entry.name)) continue;

      const source = await readFile(full, "utf8");
      /* Comments discuss the DDL that used to be here, so they are stripped
         before looking. Only whole-line `//` is removed, to avoid cutting a
         line short at the `//` inside a URL. */
      const code = source
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");

      const match = code.match(/\b(CREATE|ALTER|DROP)\s+(TABLE|INDEX|CONSTRAINT|COLUMN|SCHEMA)\b/i);
      if (match) offenders.push(`${path.relative(ROOT, full)}: ${match[0]}`);
    }
  }

  await walk(path.join(ROOT, "lib"));
  await walk(path.join(ROOT, "app"));

  assert.deepEqual(
    offenders,
    [],
    "DDL belongs in migrations/, not in code the request path imports"
  );
});

/**
 * The migration succeeding is only half of it — the pages still have to be
 * able to read. These are the queries the app issues, written out rather than
 * imported because `lib/listings.ts` and `lib/buyer-auth.ts` pull in
 * `server-only`, which Next resolves through its bundler and plain Node
 * cannot load.
 */
test("leaves the app's own queries runnable", async () => {
  await migrate();
  await createExternalTables();

  const listings = await sql`
    SELECT
      id, title, category, summary,
      asking_price_cents AS "askingPriceCents",
      parameters, status,
      created_at AS "createdAt"
    FROM listings
    WHERE status = 'approved'
    ORDER BY created_at DESC
  `;
  assert.ok(Array.isArray(listings));

  const session = await buyerSession("nonexistent");
  assert.equal(session.length, 0);

  const provider = await sql`
    SELECT p.id AS "providerId", p.email
    FROM provider_sessions s
    JOIN providers p ON p.id = s.provider_id
    WHERE s.token_hash = ${"nonexistent"} AND s.expires_at > now()
    LIMIT 1
  `;
  assert.equal(provider.length, 0);
});

/**
 * The data index is built from the seller app's sample room tables and
 * retrieved from by the Get started chat. This runs `lib/sample-index.mjs`
 * itself: every dataset and sample gets an entry, a change in the sample
 * room rebuilds it, and who a dataset came from is never in it.
 */
test("indexes the whole sample room, without sources", async () => {
  const { syncIndex, retrieve } = await import("../lib/sample-index.mjs");
  await migrate();
  await createExternalTables();

  await sql`
    INSERT INTO sample_room_datasets (ref, title, field, source, description)
    VALUES ('KIT-01', 'Commercial kitchen prep', 'Food service', 'Hidden Supplier', 'Line cooks at work'),
           ('WH-01', 'Warehouse picking', 'Logistics', 'Other Supplier', ''),
           ('OLD-01', 'Kitchen, withdrawn', 'Food service', 'x', '')
  `;
  await sql`UPDATE sample_room_datasets SET removed_at = now() WHERE ref = 'OLD-01'`;
  await sql`
    INSERT INTO sample_room_items (dataset_id, title, source, category, kind, object_key, filename, content_type, uploaded_at)
    SELECT id, 'Tote packing', 'Hidden Supplier', 'x', 'video', 'sample-room/t.mp4', 't.mp4', 'video/mp4', now()
    FROM sample_room_datasets WHERE ref = 'WH-01'
  `;
  await sql`
    INSERT INTO sample_room_items (dataset_id, title, source, category, kind, object_key, filename, content_type)
    SELECT id, 'Never uploaded', 'x', 'x', 'video', 'sample-room/n.mp4', 'n.mp4', 'video/mp4'
    FROM sample_room_datasets WHERE ref = 'WH-01'
  `;

  assert.equal(await syncIndex(sql, { force: true }), true, "the first sync builds the index");
  assert.equal(await syncIndex(sql, { force: true }), false, "an unchanged sample room is not rebuilt");

  const entries = await sql`SELECT dataset_ref, kind, title, body FROM sample_index ORDER BY dataset_ref, kind`;
  assert.deepEqual(
    entries.map((e) => `${e.dataset_ref} ${e.kind} ${e.title}`),
    ["KIT-01 dataset Commercial kitchen prep", "WH-01 dataset Warehouse picking", "WH-01 sample Tote packing"],
    "one entry per live dataset and per uploaded sample, and nothing removed"
  );
  assert.ok(!entries.some((e) => /supplier/i.test(e.body)), "no entry carries a source");

  const refs = async (tsquery) => (await retrieve(sql, tsquery)).map((e) => e.datasetRef);
  assert.deepEqual(await refs("kitch:*"), ["KIT-01"], "a prefix finds the word");
  assert.deepEqual(await refs("tote:*"), ["WH-01"], "a dataset is found through its sample");
  assert.deepEqual(await refs("hidden:* | supplier:*"), [], "a source's name retrieves nothing");

  await sql`UPDATE sample_room_datasets SET description = 'Forklift loading' WHERE ref = 'WH-01'`;
  assert.equal(await syncIndex(sql, { force: true }), true, "an edit in the sample room rebuilds the index");
  assert.deepEqual(await refs("forklift:*"), ["WH-01"]);
});

/**
 * A buyer signing up has to survive the seller app's accounts existing
 * alongside, including the email-less ones that broke the old backfill.
 */
test("accepts a buyer signup alongside email-less provider accounts", async () => {
  await migrate();
  await createExternalTables();

  await sql`INSERT INTO providers (phone, provider_type) VALUES ('+15555550100', 'individual')`;
  await sql`INSERT INTO providers (apple_id, provider_type) VALUES ('apple-000', 'individual')`;

  const [interest] = await sql`
    INSERT INTO buyer_interest (name, email, use_case)
    VALUES ('Zoe', 'zoe@trybutter.ai', 'evaluating')
    RETURNING id
  `;
  await sql`
    INSERT INTO buyers (email, password_hash, name, interest_id)
    VALUES ('zoe@trybutter.ai', 'hash', 'Zoe', ${interest.id})
  `;

  /* Scoped to the address that signed up, because the migrations seed a
     buyer of their own (Memories.ai) and this test is about the signup. */
  const [{ count }] = await sql`
    SELECT count(*)::int AS count FROM buyers WHERE lower(email) = 'zoe@trybutter.ai'
  `;
  assert.equal(count, 1);
});

/**
 * The buyer the seller app seeds and this app gives a login to. Both halves
 * of the shared `buyers` row have to be there: the name the seller app
 * points assignments at, and the user id and password the portal signs in.
 */
test("seeds the Memories.ai buyer with a user id it can sign in with", async () => {
  await migrate();

  const [buyer] = await sql`
    SELECT name, username, status, password_hash AS "passwordHash"
    FROM buyers WHERE lower(username) = 'memories_ai_admin'
  `;

  assert.equal(buyer.name, "Memories.ai");
  assert.equal(buyer.status, "approved", "a status other than approved cannot sign in");
  assert.match(buyer.passwordHash, /^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
});

/** An account signing in by user id has no address, so one can't be required. */
test("allows a buyer with a user id and no email", async () => {
  await migrate();

  await sql`
    INSERT INTO buyers (username, password_hash, name, status)
    VALUES ('lab_admin', 'scrypt$aa$bb', 'Some Lab', 'approved')
  `;

  const [row] = await sql`SELECT email FROM buyers WHERE username = 'lab_admin'`;
  assert.equal(row.email, null);
});

/** Two accounts may not differ only by the capitalisation of the user id. */
test("refuses a second account with the same user id", async () => {
  await migrate();

  await sql`
    INSERT INTO buyers (username, password_hash, name) VALUES ('dup', 'scrypt$aa$bb', 'First')
  `;
  await assert.rejects(
    sql`INSERT INTO buyers (username, password_hash, name) VALUES ('DUP', 'scrypt$aa$bb', 'Second')`,
    /duplicate key/
  );
});

/**
 * The buyer portal's own reads, against the seller app's tables.
 *
 * Written out rather than imported for the reason given above — `lib/footage.ts`
 * pulls in `server-only`. They mirror that file; if the two drift, this test
 * stops proving anything about the real query, so change both together.
 */
async function seedFootage() {
  await createExternalTables();

  const [buyer] = await sql`
    SELECT id FROM buyers WHERE lower(username) = 'memories_ai_admin'
  `;
  const [other] = await sql`
    INSERT INTO buyers (username, password_hash, name, status)
    VALUES ('other_lab', 'scrypt$aa$bb', 'Other Lab', 'approved')
    RETURNING id
  `;
  const [org] = await sql`INSERT INTO organizations (name) VALUES ('Crew') RETURNING id`;
  const [site] = await sql`
    INSERT INTO sites (org_id, site_code, description, site_category, city, country)
    VALUES (${org.id}, 'FS-014', 'Bay 2 packing line', 'S26', 'Nairobi', 'KE')
    RETURNING id
  `;
  const [mine] = await sql`
    INSERT INTO assignments (org_id, buyer_id, site_id, task, spec, duration_minutes)
    VALUES (${org.id}, ${buyer.id}, ${site.id}, 'Pack cartons', 'Two hands in frame', 12)
    RETURNING id
  `;
  /* One for another buyer and one for nobody: neither may ever show up. */
  const [theirs] = await sql`
    INSERT INTO assignments (org_id, buyer_id, task) VALUES (${org.id}, ${other.id}, 'Theirs')
    RETURNING id
  `;
  await sql`INSERT INTO assignments (org_id, task) VALUES (${org.id}, 'Self-initiated')`;

  const [episode] = await sql`
    INSERT INTO data_episodes (org_id, assignment_id, capture_id, recorded_at)
    VALUES (${org.id}, ${mine.id}, 'EP-7K2M', now())
    RETURNING id
  `;
  const [clean] = await sql`
    INSERT INTO data_files
      (org_id, episode_id, object_key, filename, size_bytes, content_type,
       duration_seconds, modalities, scan_status)
    VALUES (${org.id}, ${episode.id}, 'keys/video.mp4', 'video.mp4', 842000000,
            'video/mp4', 750, ARRAY['video'], 'clean')
    RETURNING id
  `;
  const [pending] = await sql`
    INSERT INTO data_files
      (org_id, episode_id, object_key, filename, size_bytes, content_type, scan_status)
    VALUES (${org.id}, ${episode.id}, 'keys/motion.csv', 'motion.csv', 3100000,
            'text/csv', 'pending')
    RETURNING id
  `;

  return { buyerId: buyer.id, otherBuyerId: other.id, mine: mine.id, theirs: theirs.id, clean: clean.id, pending: pending.id };
}

/** Mirrors `listBuyerAssignments`. */
function listAssignments(buyerId) {
  return sql`
    SELECT
      a.id, a.task, a.spec, a.status,
      a.duration_minutes AS "durationMinutes",
      a.video, a.sound, a.location,
      a.due_at AS "dueAt", a.created_at AS "createdAt",
      s.site_code AS "siteCode", s.description AS "siteDescription",
      s.site_category AS "siteCategory", s.address, s.city,
      s.state_or_province AS "stateOrProvince", s.country,
      s.business_legal_name AS "businessLegalName", s.headcount,
      totals.episodes, totals.files, totals."durationSeconds", totals."sizeBytes"
    FROM assignments a
    LEFT JOIN sites s ON s.id = a.site_id
    CROSS JOIN LATERAL (
      SELECT
        count(DISTINCT f.episode_id)::int AS episodes,
        count(f.id)::int AS files,
        COALESCE(sum(f.duration_seconds), 0)::int AS "durationSeconds",
        COALESCE(sum(f.size_bytes), 0) AS "sizeBytes"
      FROM data_files f
      LEFT JOIN data_episodes e ON e.id = f.episode_id
      WHERE COALESCE(e.assignment_id, f.assignment_id) = a.id
    ) totals
    WHERE a.buyer_id = ${buyerId}
    ORDER BY a.created_at DESC, a.id DESC
  `;
}

/** Mirrors `getBuyerFootageObject`. */
function footageObject(buyerId, fileId) {
  return sql`
    SELECT f.object_key AS "objectKey", f.filename, f.content_type AS "contentType"
    FROM data_files f
    LEFT JOIN data_episodes e ON e.id = f.episode_id
    JOIN assignments a ON a.id = COALESCE(e.assignment_id, f.assignment_id)
    WHERE f.id = ${fileId} AND a.buyer_id = ${buyerId} AND f.scan_status = 'clean'
    LIMIT 1
  `;
}

test("lists a buyer's assignments with their site and footage totals", async () => {
  await migrate();
  const seeded = await seedFootage();

  const rows = await listAssignments(seeded.buyerId);

  assert.equal(rows.length, 1, "only the assignment collecting for this buyer");
  const [row] = rows;
  assert.equal(row.task, "Pack cartons");
  assert.equal(row.siteCode, "FS-014");
  assert.equal(row.siteCategory, "S26");
  assert.equal(row.city, "Nairobi");
  assert.equal(row.episodes, 1);
  assert.equal(row.files, 2, "every file, whatever the sweep has said");
  assert.equal(row.durationSeconds, 750);
  assert.equal(Number(row.sizeBytes), 845100000);
});

/**
 * An assignment with nothing recorded yet still has to be listed — it is how
 * a buyer sees that work has been set up at all.
 */
test("lists an assignment with no footage against it", async () => {
  await migrate();
  const seeded = await seedFootage();

  await sql`
    INSERT INTO assignments (org_id, buyer_id, task)
    SELECT org_id, ${seeded.buyerId}, 'Nothing yet' FROM assignments WHERE id = ${seeded.mine}
  `;

  const rows = await listAssignments(seeded.buyerId);
  const empty = rows.find((r) => r.task === "Nothing yet");
  assert.ok(empty, "an assignment with no episodes should still appear");
  assert.equal(empty.episodes, 0);
  assert.equal(empty.files, 0);
  assert.equal(Number(empty.sizeBytes), 0);
});

test("hands out an object key only for a clean file on the buyer's own assignment", async () => {
  await migrate();
  const seeded = await seedFootage();

  const [ok] = await footageObject(seeded.buyerId, seeded.clean);
  assert.equal(ok.objectKey, "keys/video.mp4");

  assert.equal(
    (await footageObject(seeded.buyerId, seeded.pending)).length,
    0,
    "a file the malware sweep has not passed has no key to hand back"
  );
  assert.equal(
    (await footageObject(seeded.otherBuyerId, seeded.clean)).length,
    0,
    "another buyer's footage is not theirs to read"
  );
});

/**
 * The sample room's reads, against the seller app's two tables. Written out
 * for the same reason as the footage queries: `lib/sample-room.ts` pulls in
 * `server-only`. Change both together.
 */
async function seedRoom() {
  await createExternalTables();
  const dataset = (ref, title, field, position, removed = false) => sql`
    INSERT INTO sample_room_datasets (ref, title, field, source, geography, position, removed_at)
    VALUES (${ref}, ${title}, ${field}, 'Partner', 'India', ${position}, ${removed ? new Date() : null})
    RETURNING id
  `;
  const [xray] = await dataset("BTR-001", "Chest X-rays", "Health care", 1);
  const [audio] = await dataset("BTR-002", "Call audio", "Health care", 2);
  const [gone] = await dataset("BTR-003", "Withdrawn", "Health care", 3, true);
  await dataset("BTR-004", "Kitchen video", "Egocentric video", 0);

  const item = (datasetId, key, { kind = "image", length = null, uploaded = true, removed = false, position = 0 } = {}) => sql`
    INSERT INTO sample_room_items
      (dataset_id, title, source, category, kind, object_key, filename, content_type,
       position, length_seconds, uploaded_at, removed_at)
    VALUES (${datasetId}, ${key}, 'Partner', 'Health care', ${kind}, ${`sample-room/${key}`}, ${key},
            ${kind === "audio" ? "audio/wav" : "image/png"}, ${position}, ${length},
            ${uploaded ? new Date() : null}, ${removed ? new Date() : null})
    RETURNING id
  `;
  const [shown] = await item(xray.id, "b.png", { position: 2 });
  await item(xray.id, "a.png", { position: 1 });
  const [waiting] = await item(xray.id, "waiting.png", { uploaded: false });
  const [removed] = await item(xray.id, "removed.png", { removed: true });
  await item(audio.id, "one.wav", { kind: "audio", length: 90 });
  await item(audio.id, "two.wav", { kind: "audio", length: 150 });
  const [orphan] = await item(gone.id, "orphan.png");

  return { shown: shown.id, waiting: waiting.id, removed: removed.id, orphan: orphan.id };
}

/** Mirrors `listRoomDatasets`. */
function roomDatasets() {
  return sql`
    SELECT d.ref, d.title, d.field, d.on_hand AS "onHand", d.geography, d.format, d.description,
           count(i.id) AS files, COALESCE(sum(i.length_seconds), 0) AS "lengthSeconds"
    FROM sample_room_datasets d
    LEFT JOIN sample_room_items i
      ON i.dataset_id = d.id AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
    WHERE d.removed_at IS NULL
    GROUP BY d.id
    ORDER BY min(d.position) OVER (PARTITION BY d.field), d.field, d.position, d.id
  `;
}

/** Mirrors the file list in `getRoomDataset`. */
function roomItems(ref) {
  return sql`
    SELECT i.id, i.title, i.description, i.kind, i.length_seconds AS "lengthSeconds"
    FROM sample_room_items i
    JOIN sample_room_datasets d ON d.id = i.dataset_id
    WHERE d.ref = ${ref} AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
    ORDER BY i.position, i.id
  `;
}

/** Mirrors `getRoomObject`. */
function roomObject(id) {
  return sql`
    SELECT i.object_key AS "objectKey", i.content_type AS "contentType"
    FROM sample_room_items i
    JOIN sample_room_datasets d ON d.id = i.dataset_id AND d.removed_at IS NULL
    WHERE i.id = ${id} AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
  `;
}

test("lists the sample room by field, counting only files that arrived", async () => {
  await migrate();
  await seedRoom();

  const rows = await roomDatasets();

  assert.ok(!("source" in rows[0]), "who a dataset comes from is not read for a buyer");
  assert.deepEqual(
    rows.map((r) => r.ref),
    ["BTR-004", "BTR-001", "BTR-002"],
    "fields in the order of their first dataset, and no withdrawn dataset"
  );
  const xray = rows.find((r) => r.ref === "BTR-001");
  assert.equal(Number(xray.files), 2, "not the file still waiting, nor the removed one");
  const audio = rows.find((r) => r.ref === "BTR-002");
  assert.equal(Number(audio.lengthSeconds), 240);
  assert.equal(Number(rows[0].files), 0, "a dataset with no sample is still listed");

  assert.deepEqual(
    (await roomItems("BTR-001")).map((i) => i.title),
    ["a.png", "b.png"],
    "in the order Butter gave"
  );
});

test("hands out a sample's key only while it is in the room", async () => {
  await migrate();
  const seeded = await seedRoom();

  const [ok] = await roomObject(seeded.shown);
  assert.equal(ok.objectKey, "sample-room/b.png");
  assert.equal(ok.contentType, "image/png");

  assert.equal((await roomObject(seeded.waiting)).length, 0, "no file arrived");
  assert.equal((await roomObject(seeded.removed)).length, 0, "taken out of the room");
  assert.equal((await roomObject(seeded.orphan)).length, 0, "its dataset was withdrawn");
});

/**
 * The buyer app: invitations, the cart, SOWs and licenses, delivery details.
 * The queries mirror `lib/buyer-auth.ts`, `lib/cart.ts` and `lib/licenses.ts`.
 */

/** Mirrors `verifyBuyerSession`. */
function buyerSession(tokenHash) {
  return sql`
    SELECT m.id AS "memberId", m.email, m.name, m.buyer_id AS "buyerId", b.name AS company, m.role
    FROM buyer_sessions s
    JOIN buyer_members m ON m.id = s.member_id AND m.revoked_at IS NULL
    LEFT JOIN buyers b ON b.id = m.buyer_id
    WHERE s.token_hash = ${tokenHash} AND s.expires_at > now()
    LIMIT 1
  `;
}

async function invite(email, buyerId = null, role = "member") {
  const [row] = await sql`
    INSERT INTO buyer_members (email, buyer_id, role) VALUES (${email}, ${buyerId}, ${role}) RETURNING id
  `;
  return row.id;
}

async function openSession(memberId, tokenHash) {
  await sql`
    INSERT INTO buyer_sessions (member_id, token_hash, expires_at)
    VALUES (${memberId}, ${tokenHash}, now() + interval '1 day')
  `;
}

test("a session lasts only while its address is invited", async () => {
  await migrate();
  const [memories] = await sql`SELECT id FROM buyers WHERE lower(name) = 'memories.ai'`;
  const withCompany = await invite("ana@memories.test", memories.id);
  const prospect = await invite("sam@prospect.test");
  await openSession(withCompany, "hash-ana");
  await openSession(prospect, "hash-sam");

  const [ana] = await buyerSession("hash-ana");
  assert.equal(ana.email, "ana@memories.test");
  assert.equal(ana.company, "Memories.ai");

  const [sam] = await buyerSession("hash-sam");
  assert.equal(sam.buyerId, null, "invited with no company yet");

  await sql`UPDATE buyer_members SET revoked_at = now() WHERE id = ${prospect}`;
  assert.equal((await buyerSession("hash-sam")).length, 0, "taken off the list, the session stops at once");

  /* A session from the password days has no invite and opens nothing. */
  await sql`
    INSERT INTO buyer_sessions (buyer_id, token_hash, expires_at)
    VALUES (${memories.id}, 'hash-old', now() + interval '1 day')
  `;
  assert.equal((await buyerSession("hash-old")).length, 0);
});

test("refuses a second invite for the same address in another case", async () => {
  await migrate();
  await invite("ana@memories.test");
  await assert.rejects(invite("Ana@Memories.test"), /duplicate key/);
});

/* Mirrors `held` in lib/cart.ts: the account's rows, or the person's where there is no account. */
const held = (holder) =>
  holder.buyerId === null ? sql`c.buyer_id IS NULL AND c.member_id = ${holder.memberId}` : sql`c.buyer_id = ${holder.buyerId}`;

/* Mirrors `addToCart`: only a ref the catalog has, and once. */
const addToCart = (holder, ref) => sql`
  INSERT INTO buyer_cart_items (member_id, buyer_id, dataset_ref)
  SELECT ${holder.memberId}, ${holder.buyerId}, d.ref FROM sample_room_datasets d WHERE d.ref = ${ref} AND d.removed_at IS NULL
  ON CONFLICT DO NOTHING
`;

/* Mirrors `listCart`. */
const listCart = async (holder) =>
  (
    await sql`
      SELECT d.ref, d.title, d.field, d.geography, d.format, c.added_at AS "addedAt"
      FROM buyer_cart_items c
      JOIN sample_room_datasets d ON d.ref = c.dataset_ref AND d.removed_at IS NULL
      WHERE ${held(holder)}
      ORDER BY c.added_at, d.ref
    `
  ).map((l) => l.ref);

test("keeps one cart per account and lists only datasets still in the catalog", async () => {
  await migrate();
  await seedRoom();
  const [memories] = await sql`SELECT id FROM buyers WHERE lower(name) = 'memories.ai'`;
  const ana = { memberId: await invite("ana@memories.test", memories.id), buyerId: memories.id };
  const ben = { memberId: await invite("ben@memories.test", memories.id), buyerId: memories.id };
  const sam = { memberId: await invite("sam@prospect.test"), buyerId: null };
  const sue = { memberId: await invite("sue@prospect.test"), buyerId: null };

  await addToCart(ana, "BTR-001");
  await addToCart(ana, "BTR-001");
  await addToCart(ben, "BTR-001");
  await addToCart(ben, "BTR-002");
  await addToCart(ana, "BTR-003");
  await addToCart(ana, "NOPE-1");
  await addToCart(sam, "BTR-004");
  await addToCart(sue, "BTR-004");

  assert.deepEqual(await listCart(ana), ["BTR-001", "BTR-002"], "no withdrawn or unknown dataset, none twice");
  assert.deepEqual(await listCart(ben), await listCart(ana), "a colleague on the account sees the same cart");
  assert.deepEqual(await listCart(sam), ["BTR-004"], "someone with no account has a cart of their own");
  assert.deepEqual(await listCart(sue), ["BTR-004"], "and two such people may each hold the same dataset");

  /* Mirrors `removeFromCart`: a colleague removes a line another added. */
  await sql`DELETE FROM buyer_cart_items c WHERE ${held(ana)} AND c.dataset_ref = 'BTR-001'`;
  assert.deepEqual(await listCart(ben), ["BTR-002"]);

  await sql`UPDATE sample_room_datasets SET removed_at = now() WHERE ref = 'BTR-002'`;
  assert.deepEqual(await listCart(ana), [], "a dataset that left the catalog leaves the cart");
});

test("a cart someone filled before they had an account joins the account's", async () => {
  await migrate();
  await seedRoom();
  const [memories] = await sql`SELECT id FROM buyers WHERE lower(name) = 'memories.ai'`;
  const ana = { memberId: await invite("ana@memories.test", memories.id), buyerId: memories.id };
  const sam = { memberId: await invite("sam@memories.test"), buyerId: null };
  await addToCart(ana, "BTR-001");
  await addToCart(sam, "BTR-001");
  await addToCart(sam, "BTR-004");
  await sql`INSERT INTO buyer_cart_requests (member_id, buyer_id, dataset_refs) VALUES (${sam.memberId}, NULL, ${["BTR-002"]})`;

  /* Mirrors `adoptCart` in lib/buyer-members.ts, run when a person is put on an account. */
  await sql`UPDATE buyer_members SET buyer_id = ${memories.id} WHERE id = ${sam.memberId}`;
  await sql`
    UPDATE buyer_cart_items c SET buyer_id = ${memories.id}
    WHERE c.member_id = ${sam.memberId} AND c.buyer_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM buyer_cart_items held WHERE held.buyer_id = ${memories.id} AND held.dataset_ref = c.dataset_ref
      )
  `;
  await sql`DELETE FROM buyer_cart_items WHERE member_id = ${sam.memberId} AND buyer_id IS NULL`;
  await sql`UPDATE buyer_cart_requests SET buyer_id = ${memories.id} WHERE member_id = ${sam.memberId} AND buyer_id IS NULL`;

  assert.deepEqual(await listCart(ana), ["BTR-001", "BTR-004"], "their lines join, less the one already held");
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM buyer_cart_items`;
  assert.equal(count, 2, "nothing is left behind under the person");
  const sent = await sql`SELECT dataset_refs FROM buyer_cart_requests c WHERE ${held(ana)}`;
  assert.deepEqual(sent.map((r) => r.dataset_refs), [["BTR-002"]], "and the cart they sent is the account's too");
});

/**
 * 0006 and 0007 meet a database where people were "invites", everyone on an
 * account was equal and each had a cart of their own. This puts that
 * database together as 0005 left it and runs the two files over it.
 */
test("turns invites into members with an owner per account, and their carts into the account's", async () => {
  const dir = path.join(ROOT, "migrations");
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql") && f < "0006").sort()) {
    await sql.unsafe(await readFile(path.join(dir, file), "utf8"));
  }
  await seedRoom();
  const [memories] = await sql`SELECT id FROM buyers WHERE lower(name) = 'memories.ai'`;
  const old = async (email, buyerId = null) =>
    (await sql`INSERT INTO buyer_invites (email, buyer_id) VALUES (${email}, ${buyerId}) RETURNING id`)[0].id;
  const ana = await old("ana@memories.test", memories.id);
  const ben = await old("ben@memories.test", memories.id);
  const sam = await old("sam@prospect.test");
  await sql`INSERT INTO buyer_sessions (invite_id, token_hash, expires_at) VALUES (${ben}, 'hash-ben', now() + interval '1 day')`;
  await sql`
    INSERT INTO buyer_cart_items (invite_id, dataset_ref, added_at) VALUES
      (${ana}, 'BTR-001', now() - interval '2 days'),
      (${ben}, 'BTR-001', now() - interval '1 day'),
      (${ben}, 'BTR-002', now()),
      (${sam}, 'BTR-001', now())
  `;
  await sql`INSERT INTO buyer_cart_requests (invite_id, dataset_refs) VALUES (${ben}, ${["BTR-004"]}), (${sam}, ${["BTR-004"]})`;

  await migrate();

  const roles = await sql`SELECT email, role FROM buyer_members ORDER BY id`;
  assert.deepEqual(
    roles.map((r) => `${r.email} ${r.role}`),
    ["ana@memories.test owner", "ben@memories.test member", "sam@prospect.test member"],
    "the first person on an account owns it; nobody else changes"
  );

  const [session] = await buyerSession("hash-ben");
  assert.equal(session.email, "ben@memories.test", "a session from before still opens");

  const lines = await sql`SELECT member_id, buyer_id, dataset_ref FROM buyer_cart_items ORDER BY dataset_ref, member_id`;
  assert.deepEqual(
    lines.map((l) => [l.member_id, l.buyer_id, l.dataset_ref]),
    [
      [ana, memories.id, "BTR-001"],
      [sam, null, "BTR-001"],
      [ben, memories.id, "BTR-002"],
    ],
    "the account holds each dataset once, under whoever added it first"
  );
  const requests = await sql`SELECT member_id, buyer_id FROM buyer_cart_requests ORDER BY member_id`;
  assert.deepEqual(requests.map((r) => [r.member_id, r.buyer_id]), [[ben, memories.id], [sam, null]]);

  await assert.rejects(sql`UPDATE buyer_members SET role = 'boss' WHERE id = ${ana}`, /buyer_members_role_check/);
});

/** Mirrors `listColleagues`, `colleague` and the writes beside them in lib/buyer-members.ts. */
test("lists and changes only the people on the member's own account", async () => {
  await migrate();
  const [memories] = await sql`SELECT id FROM buyers WHERE lower(name) = 'memories.ai'`;
  const [other] = await sql`INSERT INTO buyers (name, password_hash, status) VALUES ('Other Lab', '', 'approved') RETURNING id`;
  await invite("zed@memories.test", memories.id);
  const admin = await invite("amy@memories.test", memories.id, "admin");
  await invite("owen@memories.test", memories.id, "owner");
  const gone = await invite("gone@memories.test", memories.id);
  await sql`UPDATE buyer_members SET revoked_at = now() WHERE id = ${gone}`;
  const outsider = await invite("eve@other.test", other.id, "owner");

  const people = await sql`
    SELECT id AS "memberId", email, name, role, last_login_at AS "lastLoginAt"
    FROM buyer_members
    WHERE buyer_id = ${memories.id} AND revoked_at IS NULL
    ORDER BY array_position(ARRAY['owner', 'admin', 'member'], role), lower(email)
  `;
  assert.deepEqual(
    people.map((p) => p.email),
    ["owen@memories.test", "amy@memories.test", "zed@memories.test"],
    "owners first, nobody removed, nobody from another account"
  );

  const find = (memberId, buyerId) => sql`
    SELECT role FROM buyer_members WHERE id = ${memberId} AND buyer_id = ${buyerId} AND revoked_at IS NULL
  `;
  assert.equal((await find(outsider, memories.id)).length, 0, "another account's member is not found");
  assert.equal((await find(gone, memories.id)).length, 0, "nor is one already removed");
  assert.equal((await find(admin, memories.id))[0].role, "admin");

  const changed = await sql`
    UPDATE buyer_members SET role = 'member' WHERE id = ${outsider} AND buyer_id = ${memories.id} RETURNING id
  `;
  assert.equal(changed.length, 0, "and a write names the account as well");
});

test("lists a buyer's open SOWs and licenses, and nothing passed down or archived", async () => {
  await migrate();
  await createExternalTables();
  const [memories] = await sql`SELECT id FROM buyers WHERE lower(name) = 'memories.ai'`;
  const [other] = await sql`
    INSERT INTO buyers (username, password_hash, name, status) VALUES ('other_lab', 'x', 'Other Lab', 'approved') RETURNING id
  `;
  const [org] = await sql`INSERT INTO organizations (name) VALUES ('Crew') RETURNING id`;
  const contract = (buyerId, title, extra = {}) => sql`
    INSERT INTO contracts ${sql({ buyer_id: buyerId, org_id: org.id, title, license: "assignment", ...extra })} RETURNING id
  `;
  const [open] = await contract(memories.id, "Kitchen work", {
    signed_on: "2026-11-01", total_hours: 120.5, agreement_url: "https://example.test/sow.pdf", rate_cents_per_hour: 500,
  });
  await contract(memories.id, "Passed down", { parent_contract_id: open.id });
  await contract(memories.id, "Finished", { archived_at: new Date() });
  await contract(other.id, "Theirs");

  /* Mirrors `listBuyerLicenses`. */
  const rows = await sql`
    SELECT c.id, c.title, c.license AS kind,
           to_char(c.signed_on, 'YYYY-MM-DD') AS "signedOn",
           to_char(c.ends_on, 'YYYY-MM-DD') AS "endsOn",
           c.total_hours AS "totalHours", c.agreement_url AS "agreementUrl",
           COALESCE(
             (SELECT array_agg(l.title ORDER BY l.title)
              FROM contract_listings cl JOIN listings l ON l.id = cl.listing_id
              WHERE cl.contract_id = c.id),
             '{}'
           ) AS listings
    FROM contracts c
    WHERE c.buyer_id = ${memories.id} AND c.archived_at IS NULL AND c.parent_contract_id IS NULL
    ORDER BY c.signed_on DESC NULLS LAST, c.id DESC
  `;

  assert.deepEqual(rows.map((r) => r.title), ["Kitchen work"]);
  assert.equal(rows[0].signedOn, "2026-11-01");
  assert.equal(Number(rows[0].totalHours), 120.5);
  assert.deepEqual(rows[0].listings, []);
  assert.ok(!("rate_cents_per_hour" in rows[0]), "what Butter pays the workspace is not the buyer's to see");
});

/**
 * No page may read what Butter pays a workspace, or a workspace's notes.
 */
test("the buyer app reads no seller-side money or notes", async () => {
  const source = await readFile(path.join(ROOT, "lib", "licenses.ts"), "utf8");
  const queries = source.slice(source.indexOf("export async function listBuyerLicenses"));
  assert.doesNotMatch(queries, /rate_cents_per_hour|c\.notes|org_id|wallet/);
});

/**
 * A request tells Butter what a buyer wants. It must not take the saved
 * samples out of their Sample room.
 */
test("sending a request leaves the Sample room as it is", async () => {
  const source = await readFile(path.join(ROOT, "lib", "cart.ts"), "utf8");
  const body = source.slice(source.indexOf("export async function sendCart"), source.indexOf("export async function listSentCarts"));
  assert.match(body, /INSERT INTO buyer_cart_requests/);
  assert.doesNotMatch(body, /DELETE/);
});

/**
 * With the room left as it is, a second press would file the same request
 * again. A sample already asked for is left out, and nothing is recorded
 * when none are left.
 */
test("asking twice for the same samples records one request", async () => {
  await migrate();
  await seedRoom();
  const [memories] = await sql`SELECT id FROM buyers WHERE lower(name) = 'memories.ai'`;
  const ana = { memberId: await invite("ana@memories.test", memories.id), buyerId: memories.id };
  await addToCart(ana, "BTR-001");
  await addToCart(ana, "BTR-004");

  /* Mirrors `requestedRefs` and `sendCart` in lib/cart.ts. */
  const asked = async () =>
    (await sql`SELECT DISTINCT unnest(c.dataset_refs) AS ref FROM buyer_cart_requests c WHERE ${held(ana)}`).map((r) => r.ref).sort();
  const send = async (only) => {
    const saved = (await listCart(ana)).filter((ref) => !only || ref === only);
    const before = await asked();
    const refs = saved.filter((ref) => !before.includes(ref));
    if (refs.length === 0) return;
    await sql`INSERT INTO buyer_cart_requests (member_id, buyer_id, dataset_refs) VALUES (${ana.memberId}, ${ana.buyerId}, ${refs})`;
  };

  await send("BTR-001");
  await send("BTR-001");
  assert.deepEqual(await asked(), ["BTR-001"], "one sample, asked for from its row");
  await send();
  await send();
  const rows = await sql`SELECT dataset_refs FROM buyer_cart_requests c WHERE ${held(ana)} ORDER BY c.id`;
  assert.deepEqual(rows.map((r) => r.dataset_refs), [["BTR-001"], ["BTR-004"]], "asking for all sends only what is new, once");

  const source = await readFile(path.join(ROOT, "lib", "cart.ts"), "utf8");
  const body = source.slice(source.indexOf("export async function sendCart"), source.indexOf("export async function listSentCarts"));
  assert.match(body, /saved\.filter\(\(ref\) => !before\.has\(ref\)\)/);
  assert.ok(body.indexOf("if (refs.length === 0) return true") < body.indexOf("INSERT INTO buyer_cart_requests"), "the check comes before the INSERT");
});

/**
 * A picture must never leave as it is stored: the media route sends pictures
 * only through the stamp, and a failure sends nothing.
 */
test("a sample picture is only ever sent stamped", async () => {
  const route = await readFile(path.join(ROOT, "app", "(buyer)", "samples", "media", "[id]", "route.ts"), "utf8");
  const guard = route.indexOf('if (file.kind !== "image")');
  assert.ok(guard > 0 && route.lastIndexOf("NextResponse.redirect(") > guard && route.indexOf("stampImage(") > guard, "past the original check, only audio and video reach the bucket link");
  assert.equal(route.split("NextResponse.redirect(").length, 3, "two redirects: audio and video, and an original for an account allowed it");
  const original = route.indexOf('searchParams.get("original") === "1"');
  const allowed = route.indexOf("if (!(await mayDownloadOriginals(buyer, file.datasetRef))) return gone();");
  assert.ok(original > 0 && allowed > original && allowed < route.indexOf("NextResponse.redirect("), "the original is refused before any link is made");
  const viewer = await readFile(path.join(ROOT, "app", "components", "sample-room", "RoomMedia.tsx"), "utf8");
  assert.doesNotMatch(viewer, /createPresignedDownloadUrl|amazonaws|storage/);
});

test("originals are off until Butter opens a dataset to an account", async () => {
  await migrate();
  const cols = await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'buyer_original_access'`;
  assert.deepEqual(cols.map((c) => c.column_name).sort(), ["buyer_id", "dataset_ref", "granted_at", "note"]);
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM buyer_original_access`;
  assert.equal(n, 0, "nobody has it by default");
  const zipRoute = await readFile(path.join(ROOT, "app", "(buyer)", "samples", "[ref]", "originals", "route.ts"), "utf8");
  assert.ok(zipRoute.indexOf("mayDownloadOriginals(buyer, found.dataset.ref)") < zipRoute.indexOf("zipStream("), "checked before a byte is read");
  const access = await readFile(path.join(ROOT, "lib", "original-access.ts"), "utf8");
  assert.match(access, /buyer\.buyerId === null/, "a person with no account never has it");
});

/** Mirrors `signedNda` and `signNda` in lib/nda.ts. */
test("an NDA is signed once per person per version, and kept", async () => {
  const { NDA_VERSION, ndaText } = await import("../lib/nda-text.mjs");
  await migrate();
  const ana = await invite("ana@prospect.test");
  const ben = await invite("ben@prospect.test");
  const signed = (memberId, version = NDA_VERSION) =>
    sql`SELECT agreement FROM buyer_nda_signatures WHERE member_id = ${memberId} AND version = ${version}`;
  const sign = (name) => sql`
    INSERT INTO buyer_nda_signatures (member_id, version, email, company, name, title, address, agreement)
    VALUES (${ana}, ${NDA_VERSION}, 'ana@prospect.test', 'Prospect', ${name}, 'CEO', '1 Road',
            ${ndaText({ company: "Prospect", name, title: "CEO", address: "1 Road", email: "ana@prospect.test", date: "18 Dec 2026" })})
    ON CONFLICT (member_id, version) DO NOTHING
  `;
  assert.equal((await signed(ana)).length, 0);
  await sign("Ana");
  await sign("Someone Else");
  const rows = await signed(ana);
  assert.equal(rows.length, 1);
  assert.match(rows[0].agreement, /Signed electronically by: Ana/, "the first signature stands");
  assert.equal((await signed(ben)).length, 0, "a colleague signs for themselves");
  assert.equal((await signed(ana, "later")).length, 0, "new wording is signed again");
  await assert.rejects(sql`DELETE FROM buyer_members WHERE id = ${ana}`, /foreign key/);
});

/** Mirrors `roomOpen` in lib/nda.ts. */
test("an NDA on file opens the room for that account and no other", async () => {
  await migrate();
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM buyer_nda_on_file`;
  assert.equal(n, 0, "nobody by default");
  const source = await readFile(path.join(ROOT, "lib", "nda.ts"), "utf8");
  assert.match(source, /buyerId === null\) return false;/, "a person with no account always signs");
  assert.match(source, /FROM buyer_nda_on_file WHERE buyer_id = \$\{buyerId\}/);
});

test("a full recording is linked only after access is checked", async () => {
  await migrate();
  const rows = await sql`SELECT object_key, filename, files FROM sample_room_recordings`;
  assert.equal(rows.length, 6);
  assert.ok(rows.every((r) => r.files === 14 && r.object_key.startsWith("emea/sample-room/") && r.object_key.endsWith(`/${r.filename}`)));
  const route = await readFile(path.join(ROOT, "app", "(buyer)", "samples", "[ref]", "recording", "route.ts"), "utf8");
  const allowed = route.indexOf("if (!(await mayDownloadOriginals(buyer, ref))) return gone();");
  assert.ok(allowed > 0 && allowed < route.indexOf("createPresignedDownloadUrl(recording"));
});

/** Every way into the sample room checks the NDA before it reads anything. */
test("nothing in the sample room opens before the NDA is signed", async () => {
  const room = path.join(ROOT, "app", "(buyer)", "samples");
  for (const page of ["page.tsx", "[ref]/page.tsx"]) {
    const source = await readFile(path.join(room, page), "utf8");
    assert.match(source, /await requireRoom\(/, page);
    assert.doesNotMatch(source, /requireBuyer/, page);
  }
  for (const route of ["[ref]/originals/route.ts", "[ref]/recording/route.ts", "[ref]/pdf/route.ts", "media/[id]/route.ts"]) {
    const source = await readFile(path.join(room, route), "utf8");
    const guard = source.indexOf("!(await roomOpen(buyer.memberId, buyer.buyerId))) return gone();");
    assert.ok(guard > 0 && guard < source.indexOf("await params"), route);
  }
});
