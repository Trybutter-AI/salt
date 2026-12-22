import "server-only";
import { sql } from "./db";

/**
 * The sample room: a catalog of datasets Butter can supply, each with a few
 * sample files, open to a signed-in buyer whose account is approved.
 *
 * The seller app owns both tables and the files. Butter adds datasets and
 * uploads samples through that app's operator route; this app reads and
 * nothing more. The samples belong to no workspace and no one buyer, so every
 * approved account sees the same room.
 *
 * Who a dataset comes from is on the seller app's row and is not read here:
 * Butter does not name its sources to buyers for now.
 *
 * Every query here leaves out a dataset or file that was removed, and a file
 * whose upload never arrived, so a page that forgets cannot show one.
 */

export type RoomItemKind = "video" | "audio" | "image";

/** One row of the catalog: a dataset, and what its sample holds. */
export type RoomDataset = {
  ref: string;
  title: string;
  /** The heading it is listed under, such as "Health care". */
  field: string;
  onHand: string;
  geography: string;
  format: string;
  description: string;
  files: number;
  lengthSeconds: number;
};

export type RoomItem = {
  id: number;
  title: string;
  description: string;
  kind: RoomItemKind;
  /** Stated by Butter when the file was added, for audio and video. */
  lengthSeconds: number | null;
};

const REF_RE = /^[A-Z0-9][A-Z0-9-]{1,23}$/;

type DatasetRow = Omit<RoomDataset, "files" | "lengthSeconds"> & { files: string; lengthSeconds: string };

/** The catalog in the order Butter gave: by field, then position. */
export async function listRoomDatasets(): Promise<RoomDataset[]> {
  if (!sql) return [];
  const rows = await sql<DatasetRow[]>`
    SELECT d.ref, d.title, d.field, d.on_hand AS "onHand", d.geography, d.format, d.description,
           count(i.id) AS files, COALESCE(sum(i.length_seconds), 0) AS "lengthSeconds"
    FROM sample_room_datasets d
    LEFT JOIN sample_room_items i
      ON i.dataset_id = d.id AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
    WHERE d.removed_at IS NULL
    GROUP BY d.id
    ORDER BY min(d.position) OVER (PARTITION BY d.field), d.field, d.position, d.id
  `;
  return rows.map((r) => ({ ...r, files: Number(r.files), lengthSeconds: Number(r.lengthSeconds) }));
}

/** One dataset and its sample files, or null if the catalog has no such ref. */
export async function getRoomDataset(
  rawRef: string
): Promise<{ dataset: RoomDataset; items: RoomItem[] } | null> {
  const ref = rawRef.trim().toUpperCase();
  if (!sql || !REF_RE.test(ref)) return null;
  const dataset = (await listRoomDatasets()).find((d) => d.ref === ref);
  if (!dataset) return null;
  const rows = await sql<(Omit<RoomItem, "id"> & { id: string })[]>`
    SELECT i.id, i.title, i.description, i.kind, i.length_seconds AS "lengthSeconds"
    FROM sample_room_items i
    JOIN sample_room_datasets d ON d.id = i.dataset_id
    WHERE d.ref = ${ref} AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
    ORDER BY i.position, i.id
  `;
  return { dataset, items: rows.map((r) => ({ ...r, id: Number(r.id) })) };
}

export type RoomObject = { objectKey: string; contentType: string; kind: RoomItemKind; title: string; filename: string; datasetRef: string };

/** Where one sample's file is kept, or null if it is not in the room. */
export async function getRoomObject(id: number): Promise<RoomObject | null> {
  if (!sql || !Number.isInteger(id) || id <= 0) return null;
  const [row] = await sql<RoomObject[]>`
    SELECT i.object_key AS "objectKey", i.content_type AS "contentType", i.kind, i.title, i.filename, d.ref AS "datasetRef"
    FROM sample_room_items i
    JOIN sample_room_datasets d ON d.id = i.dataset_id AND d.removed_at IS NULL
    WHERE i.id = ${id} AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
  `;
  return row ?? null;
}

/** A dataset's pictures in the order they are shown, for its PDF. */
export async function listRoomPictures(rawRef: string): Promise<{ title: string; objectKey: string }[]> {
  const ref = rawRef.trim().toUpperCase();
  if (!sql || !REF_RE.test(ref)) return [];
  return sql<{ title: string; objectKey: string }[]>`
    SELECT i.title, i.object_key AS "objectKey"
    FROM sample_room_items i
    JOIN sample_room_datasets d ON d.id = i.dataset_id AND d.removed_at IS NULL
    WHERE d.ref = ${ref} AND i.kind = 'image' AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
    ORDER BY i.position, i.id
  `;
}

export type FullRecording = { objectKey: string; filename: string; files: number; sizeBytes: number };

/** The .tar of everything one of a dataset's recordings came with, or null where there is none. */
export async function getFullRecording(rawRef: string): Promise<FullRecording | null> {
  const ref = rawRef.trim().toUpperCase();
  if (!sql || !REF_RE.test(ref)) return null;
  const [row] = await sql<(Omit<FullRecording, "sizeBytes"> & { sizeBytes: string })[]>`
    SELECT object_key AS "objectKey", filename, files, size_bytes AS "sizeBytes"
    FROM sample_room_recordings WHERE dataset_ref = ${ref}
  `;
  return row ? { ...row, sizeBytes: Number(row.sizeBytes) } : null;
}

/** Every file of a dataset in the order shown, for the download of its originals. */
export async function listRoomFiles(rawRef: string): Promise<{ filename: string; objectKey: string; sizeBytes: number | null }[]> {
  const ref = rawRef.trim().toUpperCase();
  if (!sql || !REF_RE.test(ref)) return [];
  const rows = await sql<{ filename: string; objectKey: string; sizeBytes: string | null }[]>`
    SELECT i.filename, i.object_key AS "objectKey", i.size_bytes AS "sizeBytes"
    FROM sample_room_items i
    JOIN sample_room_datasets d ON d.id = i.dataset_id AND d.removed_at IS NULL
    WHERE d.ref = ${ref} AND i.removed_at IS NULL AND i.uploaded_at IS NOT NULL
    ORDER BY i.position, i.id
  `;
  return rows.map((r) => ({ ...r, sizeBytes: r.sizeBytes === null ? null : Number(r.sizeBytes) }));
}
