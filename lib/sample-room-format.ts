/** 75 → "1:15", 3725 → "1:02:05". */
export function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** How much there is to play: "48 min", "7.5 h". Nothing under a minute. */
export function playback(seconds: number): string {
  if (seconds < 60) return "";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 360) / 10} h`;
}

/** A download's size: "474 MB", "4.6 GB". */
export function fileSize(bytes: number): string {
  return bytes < 1e9 ? `${Math.max(1, Math.round(bytes / 1e6))} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
}

export function fileCount(files: number): string {
  return files === 1 ? "1 file" : `${files} files`;
}
