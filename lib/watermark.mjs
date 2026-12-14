/**
 * Stamps a sample picture for the person looking at it.
 *
 * The original stays in the bucket, untouched, and never reaches a browser.
 * What a buyer is sent is a copy made for them: "BUTTER" and their own email
 * repeated across the whole picture on a slant, so a saved file, a crop or a
 * screenshot still says where it came from and whose account it was.
 *
 * The letters are drawn as outlines from a font kept in this repo, so the
 * stamp looks the same on a server that has no fonts installed.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import opentype from "opentype.js";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";

const FONT_FILE = path.join(process.cwd(), "lib", "fonts", "inter-700.woff");
let font;
function loadFont() {
  if (!font) {
    const bytes = readFileSync(FONT_FILE);
    font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }
  return font;
}

/** The widest a stamped copy is sent at. Enough to read a page of text. */
export const MAX_WIDTH = 2400;
/** A picture larger than this is refused rather than held in memory. */
export const MAX_BYTES = 60 * 1024 * 1024;

/** Only what an email can hold, and not so long it runs off the tile. */
export function stampText(email) {
  const clean = String(email).replace(/[^\x21-\x7e]/g, "").slice(0, 80);
  return clean ? `BUTTER  ${clean}` : "BUTTER";
}

/**
 * The stamp as an SVG the size of the picture: one line of text, repeated in
 * staggered rows, turned 30 degrees. White letters with a dark edge, so it
 * shows on an X-ray and on a white page alike.
 */
export function stampSvg(width, height, email) {
  const text = stampText(email);
  const size = Math.max(11, Math.round(Math.min(width, height * 1.6) / 34));
  const f = loadFont();
  const line = f.getPath(text, 0, 0, size);
  const d = line.toPathData(1);
  const box = line.getBoundingBox();
  const stepX = Math.ceil(box.x2 - box.x1 + size * 3);
  const stepY = Math.ceil(size * 5.2);

  /* Rows cover the picture's diagonal, so the turn leaves no bare corner. */
  const reach = Math.ceil(Math.hypot(width, height));
  const uses = [];
  let row = 0;
  for (let y = -reach; y <= reach; y += stepY, row += 1) {
    const shift = row % 2 === 0 ? 0 : stepX / 2;
    for (let x = -reach - shift; x <= reach; x += stepX) {
      uses.push(`<use href="#t" x="${Math.round(x)}" y="${Math.round(y)}"/>`);
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<defs><path id="t" d="${d}"/></defs>` +
    `<g transform="translate(${width / 2} ${height / 2}) rotate(-30)" fill="#fff" fill-opacity="0.2" stroke="#000" stroke-opacity="0.22" stroke-width="${Math.max(0.6, size / 28).toFixed(2)}" paint-order="stroke">` +
    uses.join("") +
    `</g></svg>`
  );
}

/**
 * A stamped JPEG of `original` for `email`, no wider than `maxWidth`.
 * Throws if the bytes are not a picture: the caller must then send nothing,
 * never the original.
 */
export async function stampImage(original, email, maxWidth = MAX_WIDTH) {
  const width = Math.min(MAX_WIDTH, Math.max(160, Math.round(maxWidth) || MAX_WIDTH));
  const base = sharp(original, { limitInputPixels: 120_000_000 })
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .flatten({ background: "#ffffff" });
  const { data, info } = await base.toBuffer({ resolveWithObject: true });
  return sharp(data)
    .composite([{ input: Buffer.from(stampSvg(info.width, info.height, email)), top: 0, left: 0 }])
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer();
}

/** The width pages of a PDF are stamped at: readable, and a file that downloads. */
export const PDF_WIDTH = 1400;

/**
 * One PDF of stamped pictures, a page each, in the order given. `pages` are
 * JPEGs from `stampImage`, so every page already carries the stamp.
 */
export async function stampedPdf(pages, title) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setAuthor("Butter");
  pdf.setProducer("Butter");
  pdf.setCreator("Butter");
  for (const jpeg of pages) {
    const image = await pdf.embedJpg(jpeg);
    /* A4's width in points, and whatever height the picture's shape gives. */
    const width = 595;
    const height = (image.height / image.width) * width;
    pdf.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
  }
  return Buffer.from(await pdf.save());
}

/** A file name from a title: letters, digits and dashes, nothing a header chokes on. */
export function fileStem(...parts) {
  const stem = parts
    .join(" ")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return stem || "sample";
}
