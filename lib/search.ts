import "server-only";
import { sql } from "./db";
import { retrieve, syncIndex, type IndexEntry } from "./sample-index.mjs";
import type { RoomDataset, RoomItemKind } from "./sample-room";

/**
 * Retrieval from the data index, for the Get started chat.
 *
 * The index (`sample_index`, built by `lib/sample-index.mjs`) has an entry
 * for every dataset Butter can supply and every sample file under each. A
 * query retrieves the entries that match, and they are gathered here into
 * datasets: a dataset ranks by its own entry and its samples' together, and
 * carries the passages that were found, which is what the model reads.
 *
 * What is indexed is what a buyer is shown. Who a dataset comes from is not
 * in the index, so typing a source's name finds nothing.
 *
 * If the index moves somewhere else, such as a vector store, `searchIndex`
 * is the one function to change: the chat only knows its result.
 */

export type SearchSample = { id: number; title: string; kind: RoomItemKind; lengthSeconds: number | null };

export type SearchResult = RoomDataset & {
  /** The dataset's samples that the words were found in, a few at most. */
  samples: SearchSample[];
  /** The index entries that matched, as written for a model to read. */
  passages: string[];
};

const MAX_WORDS = 12;

/* Words that say nothing about the data. Left in, they would use up the
   word limit, and as prefixes "i" or "of" would match half the index. */
const FILLER = new Set(
  "a an and are for from have looking need needs of our some that the their them these this want wants we with data dataset datasets footage recording recordings people person someone".split(" ")
);
const SAMPLES_SHOWN = 3;
const MAX_DATASETS = 20;

/** The words of a query, as Postgres prefix terms, so "kitch" finds "kitchen". */
export function searchTerms(query: string): string[] {
  const words = (query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length > 2 && !FILLER.has(word));
  return [...new Set(words)].slice(0, MAX_WORDS).map((word) => `${word}:*`);
}

type DatasetRow = Omit<RoomDataset, "files" | "lengthSeconds"> & { files: string; lengthSeconds: string };

/**
 * Datasets for a query, best match first. Any of the words can match, and an
 * entry matching more of them ranks higher, so a long description of what
 * someone needs still lands on the closest data. An empty query is not a
 * search and returns nothing.
 */
export async function searchIndex(query: string): Promise<SearchResult[]> {
  const terms = searchTerms(query);
  if (!sql || terms.length === 0) return [];

  await syncIndex(sql);
  const entries = await retrieve(sql, terms.join(" | "));
  if (entries.length === 0) return [];

  /* A dataset's score is its entries' ranks together, so data that matches in
     its description and in three samples outranks data that matches once. */
  const byDataset = new Map<string, { score: number; entries: IndexEntry[] }>();
  for (const entry of entries) {
    const group = byDataset.get(entry.datasetRef) ?? { score: 0, entries: [] };
    group.score += Number(entry.rank);
    group.entries.push(entry);
    byDataset.set(entry.datasetRef, group);
  }
  const ranked = [...byDataset].sort((a, b) => b[1].score - a[1].score).slice(0, MAX_DATASETS);
  const refs = ranked.map(([ref]) => ref);

  /* Read the rows themselves from the sample room, so what is shown is as it
     stands now, and a dataset removed since the index was built is dropped. */
  const [rows, items] = await Promise.all([
    sql<DatasetRow[]>`
      SELECT d.ref, d.title, d.field, d.on_hand AS "onHand", d.geography, d.format, d.description,
             count(i.id) AS files, COALESCE(sum(i.length_seconds), 0) AS "lengthSeconds"
      FROM sample_room_datasets d
      LEFT JOIN sample_room_items i
        ON i.dataset_id = d.id AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
      WHERE d.removed_at IS NULL AND d.ref IN ${sql(refs)}
      GROUP BY d.id
    `,
    sql<(Omit<SearchSample, "id"> & { id: string })[]>`
      SELECT i.id, i.title, i.kind, i.length_seconds AS "lengthSeconds"
      FROM sample_room_items i
      WHERE i.id IN ${sql(entries.flatMap((e) => (e.itemId === null ? [] : [e.itemId])).concat("0"))}
        AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
    `,
  ]);
  const rowByRef = new Map(rows.map((r) => [r.ref, r]));
  const itemById = new Map(items.map((i) => [String(i.id), { ...i, id: Number(i.id) }]));

  return ranked.flatMap(([ref, group]) => {
    const row = rowByRef.get(ref);
    if (!row) return [];
    return [
      {
        ...row,
        files: Number(row.files),
        lengthSeconds: Number(row.lengthSeconds),
        samples: group.entries.flatMap((e) => itemById.get(String(e.itemId)) ?? []).slice(0, SAMPLES_SHOWN),
        passages: group.entries.map((e) => e.body),
      },
    ];
  });
}
