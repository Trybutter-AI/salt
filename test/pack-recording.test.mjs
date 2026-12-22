/** The .tar of a full recording: planned in parts, it opens in the system's tar with every byte in place. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { planParts } from "../scripts/pack-recording.mjs";

test("small and large files come out as they went in", async () => {
  const min = 5000;
  const sizes = [13, 0, 512, 20_001, 15_000, 14_999, 61_440, 7];
  const bodies = new Map(sizes.map((size, n) => [`k${n}`, randomBytes(size)]));
  const files = sizes.map((size, n) => ({ path: `Dir${n % 2}/f${n}.bin`, key: `k${n}`, size }));
  const parts = planParts(files, "recording", { min, copy: 9000 });
  const read = (p) => (Buffer.isBuffer(p) ? p : bodies.get(p.key).subarray(p.start, p.end));
  const sent = parts.map((p) => Buffer.concat((p.send ?? [p.copy]).map(read)));
  assert.ok(parts.some((p) => p.copy));
  assert.ok(sent.slice(0, -1).every((b) => b.length >= min), "only the last part may be small");

  const dir = await mkdtemp(path.join(tmpdir(), "pack-"));
  try {
    await writeFile(path.join(dir, "a.tar"), Buffer.concat(sent));
    execFileSync("tar", ["-xf", "a.tar"], { cwd: dir });
    for (const f of files) assert.deepEqual(await readFile(path.join(dir, "recording", f.path)), bodies.get(f.key), f.path);
  } finally {
    await rm(dir, { recursive: true });
  }
});
