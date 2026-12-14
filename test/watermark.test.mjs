/**
 * The stamp on a sample picture: it is drawn into the copy a buyer is sent,
 * across the whole picture, and it names them.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { fileStem, stampImage, stampSvg, stampText, stampedPdf } from "../lib/watermark.mjs";

const grey = (width, height) =>
  sharp({ create: { width, height, channels: 3, background: { r: 90, g: 90, b: 90 } } }).png().toBuffer();

test("names Butter and the viewer, and nothing an email cannot hold", () => {
  assert.equal(stampText("ana@acme.test"), "BUTTER  ana@acme.test");
  assert.equal(stampText('a"><script>@x.test'), 'BUTTER  a"><script>@x.test', "kept as letters; they are drawn as outlines, never as markup");
  assert.equal(stampText("ana@acme.test\n<svg>"), "BUTTER  ana@acme.test<svg>");
  assert.equal(stampText(""), "BUTTER");
});

test("draws the letters as outlines, with no text for a server's fonts to render", () => {
  const svg = stampSvg(1200, 800, "ana@acme.test");
  assert.doesNotMatch(svg, /<text|ana@acme|script/);
  assert.ok((svg.match(/<use /g) ?? []).length > 20, "repeated across the picture");
});

test("changes the picture in every quarter, and keeps its shape", async () => {
  const original = await grey(1200, 800);
  const stamped = await stampImage(original, "ana@acme.test");
  const meta = await sharp(stamped).metadata();
  assert.equal(meta.format, "jpeg");
  assert.deepEqual([meta.width, meta.height], [1200, 800]);

  const { data, info } = await sharp(stamped).greyscale().raw().toBuffer({ resolveWithObject: true });
  const marked = (x0, y0) => {
    let n = 0;
    for (let y = y0; y < y0 + 400; y += 1) for (let x = x0; x < x0 + 600; x += 1) if (Math.abs(data[y * info.width + x] - 90) > 12) n += 1;
    return n;
  };
  for (const [x, y] of [[0, 0], [600, 0], [0, 400], [600, 400]]) assert.ok(marked(x, y) > 500, `quarter at ${x},${y} carries the stamp`);
});

test("sends a smaller copy when asked, never a larger one", async () => {
  const original = await grey(3000, 1000);
  assert.equal((await sharp(await stampImage(original, "a@b.test", 800)).metadata()).width, 800);
  assert.equal((await sharp(await stampImage(original, "a@b.test")).metadata()).width, 2400);
  assert.equal((await sharp(await stampImage(await grey(500, 500), "a@b.test")).metadata()).width, 500);
});

test("refuses bytes that are not a picture", async () => {
  await assert.rejects(stampImage(Buffer.from("not an image"), "a@b.test"));
});

test("makes one PDF with a page for each stamped picture", async () => {
  const pages = [
    await stampImage(await grey(1000, 1400), "ana@acme.test", 700),
    await stampImage(await grey(1400, 900), "ana@acme.test", 700),
  ];
  const pdf = await stampedPdf(pages, "BTR-001 Chest X-rays");
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  const { PDFDocument } = await import("pdf-lib");
  const read = await PDFDocument.load(pdf);
  assert.equal(read.getPageCount(), 2);
  assert.equal(read.getTitle(), "BTR-001 Chest X-rays");
  const [tall, wide] = read.getPages().map((p) => p.getSize());
  assert.equal(Math.round(tall.width), 595);
  assert.ok(tall.height > tall.width && wide.height < wide.width, "each page keeps its picture's shape");
});

test("names a download with plain letters only", () => {
  assert.equal(fileStem("BTR-001", "Chest X-rays"), "BTR-001-Chest-X-rays");
  assert.equal(fileStem('re"port\r\n../x'), "re-port-x");
  assert.equal(fileStem("···"), "sample");
});
