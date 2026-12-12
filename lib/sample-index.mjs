/**
 * The data index: building it from the sample room, and retrieving from it.
 *
 * `sample_index` holds one entry for every dataset and one for every sample
 * file, each with the passage a model is given and the search terms the
 * index is built on. The sample room's tables belong to the seller app,
 * which changes them without telling this one, so before a search the index
 * is compared with the sample room and rebuilt if they differ. At the size
 * of a catalog a rebuild is one statement and a few milliseconds.
 *
 * Only what a buyer is shown is indexed. Who a dataset comes from is not
 * read here, so no query can retrieve it. Nothing removed is indexed, and no
 * file whose upload never arrived.
 *
 * Plain JavaScript taking the database client as an argument, with nothing
 * server-only, so `test/schema.test.mjs` runs this file itself rather than a
 * copy of its queries.
 */

/** Any constant: two requests rebuilding at once queue instead of racing. */
const LOCK_KEY = 827344511;

/** How long one process trusts its last comparison before making another. */
const CHECK_EVERY_MS = 30_000;
let checkedAt = 0;

/**
 * A digest of everything the index is built from. It changes when a dataset
 * or sample is added, edited, removed, or finishes uploading.
 */
async function fingerprint(sql) {
  const [row] = await sql`
    SELECT md5(
      COALESCE((
        SELECT string_agg(md5(concat_ws('|', d.id, d.ref, d.title, d.field, d.on_hand, d.geography, d.format, d.description)), '' ORDER BY d.id)
        FROM sample_room_datasets d WHERE d.removed_at IS NULL
      ), '') ||
      COALESCE((
        SELECT string_agg(md5(concat_ws('|', i.id, i.dataset_id, i.title, i.description, i.kind, i.length_seconds)), '' ORDER BY i.id)
        FROM sample_room_items i WHERE i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
      ), '')
    ) AS digest
  `;
  return row.digest;
}

/**
 * Rebuilds the index if the sample room has changed since it was built.
 * Whether it rebuilt. `force` skips the wait between comparisons.
 */
export async function syncIndex(sql, { force = false } = {}) {
  if (!force && Date.now() - checkedAt < CHECK_EVERY_MS) return false;

  const now = await fingerprint(sql);
  const [state] = await sql`SELECT fingerprint FROM sample_index_state`;
  checkedAt = Date.now();
  if (state?.fingerprint === now) return false;

  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${LOCK_KEY})`;
    await tx`DELETE FROM sample_index`;

    /* A dataset's own entry: everything Butter states about it. */
    await tx`
      INSERT INTO sample_index (dataset_ref, item_id, kind, title, body, terms)
      SELECT d.ref, NULL, 'dataset', d.title,
             concat_ws(E'\n',
               d.ref || ': ' || d.title,
               'Field: ' || d.field,
               NULLIF('On hand: ' || d.on_hand, 'On hand: '),
               NULLIF('Geography: ' || d.geography, 'Geography: '),
               NULLIF('Format: ' || d.format, 'Format: '),
               NULLIF(d.description, '')),
             setweight(to_tsvector('english', d.ref || ' ' || d.title), 'A') ||
             setweight(to_tsvector('english', d.field || ' ' || d.geography || ' ' || d.format), 'B') ||
             setweight(to_tsvector('english', d.description), 'C')
      FROM sample_room_datasets d
      WHERE d.removed_at IS NULL
    `;

    /* One entry for each sample file, filed under its dataset. */
    await tx`
      INSERT INTO sample_index (dataset_ref, item_id, kind, title, body, terms)
      SELECT d.ref, i.id, 'sample', i.title,
             concat_ws(E'\n', 'Sample ' || i.kind || ' in ' || d.ref || ': ' || i.title, NULLIF(i.description, '')),
             setweight(to_tsvector('english', i.title), 'B') ||
             setweight(to_tsvector('english', i.description), 'C')
      FROM sample_room_items i
      JOIN sample_room_datasets d ON d.id = i.dataset_id AND d.removed_at IS NULL
      WHERE i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
    `;

    await tx`
      INSERT INTO sample_index_state (fingerprint, entries)
      VALUES (${now}, (SELECT count(*) FROM sample_index))
      ON CONFLICT (only_row) DO UPDATE
        SET fingerprint = EXCLUDED.fingerprint, entries = EXCLUDED.entries, built_at = now()
    `;
  });
  return true;
}

/**
 * The entries a query finds, best first, as
 * `{ datasetRef, itemId, kind, title, body, rank }`. `tsquery` is Postgres
 * search terms, such as `kitch:* & video:*`.
 */
export async function retrieve(sql, tsquery, limit = 60) {
  return sql`
    SELECT x.dataset_ref AS "datasetRef", x.item_id AS "itemId", x.kind, x.title, x.body,
           ts_rank(x.terms, q) AS rank
    FROM sample_index x, to_tsquery('english', ${tsquery}) AS q
    WHERE x.terms @@ q
    ORDER BY rank DESC, x.id
    LIMIT ${limit}
  `;
}
