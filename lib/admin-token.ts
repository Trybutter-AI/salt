import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** ADMIN_TOKEN as a bearer, compared in constant time. With none set the operator routes are off. */
export function refusal(req: NextRequest): NextResponse | null {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return json({ error: "Endpoint disabled. Set ADMIN_TOKEN to enable." }, 503);
  const given = Buffer.from(req.headers.get("authorization")?.match(/^bearer\s+(.+)$/i)?.[1] ?? "", "utf8");
  const expected = Buffer.from(token, "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected) ? null : json({ error: "Unauthorized." }, 401);
}
