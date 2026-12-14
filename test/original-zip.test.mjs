/** The zip of a dataset's originals: every file, byte for byte, under safe names. */
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { entryName, zipStream } from "../lib/original-zip.mjs";

const bytes = async (web) => Buffer.from(await new Response(web).arrayBuffer());

test("names entries without folders, and never twice the same", () => {
  const taken = new Set();
  assert.equal(entryName("../../etc/passwd", taken), "passwd");
  assert.equal(entryName("scan.png", taken), "scan.png");
  assert.equal(entryName("Scan.png", taken), "Scan-2.png");
  assert.equal(entryName("", taken), "file");
});

test("holds every file as it was, opened one at a time", async () => {
  const opened = [];
  const files = [{ filename: "a.bin" }, { filename: "b.bin" }, { filename: "a.bin" }];
  const zip = await bytes(
    zipStream(files, "BTR-001-Chest", (f) => {
      opened.push(f.filename);
      return Readable.from([Buffer.from(`body of ${f.filename} ${opened.length}`)]);
    })
  );
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const text = zip.toString("latin1");
  for (const want of ["BTR-001-Chest/a.bin", "BTR-001-Chest/b.bin", "BTR-001-Chest/a-2.bin", "body of a.bin 1", "body of b.bin 2", "body of a.bin 3"]) {
    assert.ok(text.includes(want), want);
  }
  assert.deepEqual(opened, ["a.bin", "b.bin", "a.bin"]);
});

test("fails the download when a file cannot be read", async () => {
  await assert.rejects(bytes(zipStream([{ filename: "a.bin" }], "x", () => Promise.reject(new Error("gone")))));
});
