#!/usr/bin/env node
/**
 * Packs one recording's files into a single .tar in the bucket they are in,
 * for `sample_room_recordings`.
 *
 *   node scripts/pack-recording.mjs files.json emea/sample-room/<uuid>/<name>.tar <folder>
 *
 * files.json is [{ path, key, size }], all in one bucket. The storage service
 * copies the large files into place itself, so gigabytes never pass through
 * this machine. That is why it is a tar: a zip needs a checksum of every byte.
 */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
  UploadPartCommand,
  UploadPartCopyCommand,
} from "@aws-sdk/client-s3";
import { bucketFor, regionOfKey } from "../lib/storage-target.mjs";

const MIN_PART = 5 * 1024 * 1024; // the least a part may be, except the last
const COPY_PART = 256 * 1024 * 1024;

export function tarHeader(name, size) {
  if (Buffer.byteLength(name) > 100) throw new Error(`name too long: ${name}`);
  if (!Number.isSafeInteger(size) || size < 0 || size >= 8 ** 11) throw new Error(`bad size for ${name}: ${size}`);
  const h = Buffer.alloc(512);
  const octal = (value, at, width) => h.write(value.toString(8).padStart(width - 1, "0") + "\0", at, "latin1");
  h.write(name, 0);
  octal(0o644, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(size, 124, 12);
  octal(0, 136, 12);
  h.write("        ", 148, "latin1");
  h.write("0", 156, "latin1");
  h.write("ustar\0" + "00", 257, "latin1");
  h.write(h.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0") + "\0 ", 148, "latin1");
  return h;
}

/**
 * The upload, part by part: each is a list of bytes and file ranges to send,
 * or one range for the storage service to copy. Every part but the last is at
 * least MIN_PART, which is why the start of a large file may be sent.
 */
export function planParts(files, folder, { min = MIN_PART, copy = COPY_PART } = {}) {
  const parts = [];
  let pieces = [];
  let held = 0;
  const add = (piece, length) => {
    if (length > 0) pieces.push(piece);
    held += length;
  };
  const range = (key, start, end) => ({ key, start, end }); // end is not included
  for (const { path, key, size } of files) {
    add(tarHeader(`${folder}/${path}`, size), 512);
    if (size < 3 * min) {
      add(range(key, 0, size), size);
    } else {
      let at = Math.max(0, min - held);
      add(range(key, 0, at), at);
      parts.push({ send: pieces });
      pieces = [];
      held = 0;
      while (at < size) {
        const end = size - at < copy + min ? size : at + copy;
        parts.push({ copy: range(key, at, end) });
        at = end;
      }
    }
    const pad = (512 - (size % 512)) % 512;
    add(Buffer.alloc(pad), pad);
  }
  add(Buffer.alloc(1024), 1024);
  parts.push({ send: pieces });
  return parts;
}

async function main([listFile, target, folder]) {
  if (!listFile || !target?.endsWith(".tar") || !folder) throw new Error("usage: pack-recording.mjs files.json <key>.tar <folder>");
  const files = JSON.parse(await readFile(listFile, "utf8"));
  if (files.length === 0 || files.some((f) => regionOfKey(f.key) !== regionOfKey(target))) {
    throw new Error("the files and the tar must be in the same bucket");
  }
  const config = bucketFor(target, process.env);
  if (!config) throw new Error("storage is not configured");
  const s3 = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: Boolean(config.endpoint),
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  const Bucket = config.bucket;

  const taken = await s3.send(new HeadObjectCommand({ Bucket, Key: target })).then(
    () => true,
    (err) => {
      if (err.$metadata?.httpStatusCode === 404) return false;
      throw err;
    }
  );
  if (taken) throw new Error("there is already an object at that key");
  await Promise.all(
    files.map(async (f) => {
      const { ContentLength } = await s3.send(new HeadObjectCommand({ Bucket, Key: f.key }));
      if (ContentLength !== f.size) throw new Error(`${f.path} is ${ContentLength} bytes, not ${f.size}`);
    })
  );

  const bytes = async (piece) => {
    if (Buffer.isBuffer(piece)) return piece;
    const res = await s3.send(new GetObjectCommand({ Bucket, Key: piece.key, Range: `bytes=${piece.start}-${piece.end - 1}` }));
    return Buffer.from(await res.Body.transformToByteArray());
  };

  const parts = planParts(files, folder);
  const upload = { Bucket, Key: target };
  const { UploadId } = await s3.send(new CreateMultipartUploadCommand({ ...upload, ContentType: "application/x-tar" }));
  try {
    const done = new Array(parts.length);
    let next = 0;
    const work = async () => {
      while (next < parts.length) {
        const n = next++;
        const at = { ...upload, UploadId, PartNumber: n + 1 };
        const { send, copy } = parts[n];
        let ETag;
        if (copy) {
          const res = await s3.send(
            new UploadPartCopyCommand({
              ...at,
              CopySource: `${Bucket}/${encodeURI(copy.key)}`,
              CopySourceRange: `bytes=${copy.start}-${copy.end - 1}`,
            })
          );
          ETag = res.CopyPartResult.ETag;
        } else {
          ETag = (await s3.send(new UploadPartCommand({ ...at, Body: Buffer.concat(await Promise.all(send.map(bytes))) }))).ETag;
        }
        done[n] = { ETag, PartNumber: n + 1 };
      }
    };
    await Promise.all(Array.from({ length: 6 }, work));
    await s3.send(new CompleteMultipartUploadCommand({ ...upload, UploadId, MultipartUpload: { Parts: done } }));
  } catch (err) {
    await s3.send(new AbortMultipartUploadCommand({ ...upload, UploadId })).catch(() => {});
    throw err;
  }

  const want = files.reduce((a, f) => a + 512 + Math.ceil(f.size / 512) * 512, 1024);
  const { ContentLength } = await s3.send(new HeadObjectCommand({ Bucket, Key: target }));
  if (ContentLength !== want) throw new Error(`the tar is ${ContentLength} bytes, not ${want}`);
  console.log(JSON.stringify({ key: target, files: files.length, size: want }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main(process.argv.slice(2));
