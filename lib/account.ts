import "server-only";
import { sql } from "./db";

/**
 * What a member changes about themself: the name they go by. Who else is on
 * the account, and with what role, is the People page (`lib/buyer-members`).
 */

/** Sets the member's own name. An empty name falls back to the address. */
export async function renameSelf(memberId: number, rawName: string): Promise<void> {
  if (!sql) return;
  const name = rawName.trim().slice(0, 200) || null;
  await sql`UPDATE buyer_members SET name = ${name} WHERE id = ${memberId}`;
}

/** The name as stored, which is null when the header is showing the address. */
export async function storedName(memberId: number): Promise<string> {
  if (!sql) return "";
  const [row] = await sql<{ name: string | null }[]>`SELECT name FROM buyer_members WHERE id = ${memberId}`;
  return row?.name ?? "";
}
