/**
 * A dataset's original files as one zip, written as it is read: each file is
 * opened only when the zip reaches it, so a dataset of several hundred
 * megabytes is never held in memory. The files are already compressed
 * (pictures, sound, video), so they are stored as they are.
 */
import { Readable } from "node:stream";
import yazl from "yazl";

/** A name safe inside a zip: no folders, no control characters. */
export function entryName(filename, taken) {
  const base = (String(filename).split(/[\\/]/).pop() ?? "").replace(/[\\/\x00-\x1f]+/g, "_").replace(/^\.+/, "").slice(0, 180) || "file";
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) {
    const dot = base.lastIndexOf(".");
    name = dot > 0 ? `${base.slice(0, dot)}-${n}${base.slice(dot)}` : `${base}-${n}`;
  }
  taken.add(name.toLowerCase());
  return name;
}

/**
 * `files` are { filename }, `open(file)` answers a Node readable of its bytes.
 * Answers a web stream of the zip. A file that cannot be opened ends the zip
 * in an error, so a download is whole or it fails.
 */
export function zipStream(files, folder, open) {
  const zip = new yazl.ZipFile();
  const taken = new Set();
  for (const file of files) {
    zip.addReadStreamLazy(`${folder}/${entryName(file.filename, taken)}`, { compress: false }, (cb) => {
      Promise.resolve()
        .then(() => open(file))
        .then((stream) => cb(null, stream), (err) => zip.outputStream.destroy(err));
    });
  }
  zip.end();
  return Readable.toWeb(zip.outputStream);
}
