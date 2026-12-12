import type postgres from "postgres";

export type IndexEntry = {
  datasetRef: string;
  itemId: string | null;
  kind: "dataset" | "sample";
  title: string;
  body: string;
  rank: number;
};

export function syncIndex(sql: postgres.Sql, options?: { force?: boolean }): Promise<boolean>;
export function retrieve(sql: postgres.Sql, tsquery: string, limit?: number): Promise<IndexEntry[]>;
