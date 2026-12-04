/**
 * What a buyer can ask for on /data-request, and the check on what they send.
 *
 * A copy of the seller app's lib/data-request-fields.ts, which checks the
 * request again when it arrives. Change the two together: an option added only
 * here is refused there.
 */
import { z } from "zod";

export const MODALITIES = [
  "Teleoperation",
  "Egocentric",
  "Handheld gripper (UMI)",
  "Motion capture",
  "Third-person video",
  "Not sure",
] as const;

/* Head and wrist cameras are worn together, so they are one answer. Any
   other rig is named by the buyer. */
export const RIGS = ["No requirement", "Head and wrist cameras", "Specific rig"] as const;

export const AUDIO = ["Yes", "No"] as const;

/* Broad kinds only. The buyer can say more in their own words. */
export const SENSORS = ["RGB video", "Depth", "IMU", "Pose tracking", "Tactile and force", "Joint states"] as const;

export const SITE_TYPES = [
  "Home",
  "Restaurant or kitchen",
  "Warehouse",
  "Factory",
  "Construction",
  "Auto shop",
  "Retail",
  "Office",
  "Hotel",
  "Farm",
  "Healthcare",
  "Data studio",
  "Outdoors",
] as const;

export const UNITS = ["hours", "episodes"] as const;
export type Unit = (typeof UNITS)[number];

export const TIMELINES = ["As soon as possible", "Within 3 months", "Later", "Just exploring"] as const;

/** Teleoperation is counted in demonstrations; footage of people, in hours. */
export function suggestedUnit(modalities: readonly string[]): Unit {
  return modalities.length === 1 && modalities[0] === "Teleoperation" ? "episodes" : "hours";
}

/** What a count of episodes comes to in hours, once an average length is given. */
export function episodeHours(episodes: number, averageSeconds: number): number {
  return Math.round(((episodes * averageSeconds) / 3600) * 10) / 10;
}

const line = (max: number) => z.string().trim().max(max).default("");
const picks = <T extends readonly [string, ...string[]]>(options: T) =>
  z
    .array(z.enum(options))
    .max(options.length)
    .default([])
    .transform((chosen) => [...new Set(chosen)]);

export const dataRequestSchema = z.object({
  name: z.string().trim().min(1, "Add your name.").max(120),
  email: z.string().trim().toLowerCase().max(200).pipe(z.email("Check your email address.")),
  brief: z.string().trim().min(1, "Describe the data you need.").max(4000),
  modalities: picks(MODALITIES).refine((m) => m.length > 0, "Choose at least one data type."),
  audio: z.enum(AUDIO).or(z.literal("")).default(""),
  rig: z.enum(RIGS).default("No requirement"),
  /** Only asked for a specific rig. */
  rigName: line(160),
  sensors: picks(SENSORS),
  siteTypes: picks(SITE_TYPES),
  otherSite: line(160),
  unit: z.enum(UNITS, "Choose hours or episodes."),
  quantity: z.coerce
    .number("Enter how many you need.")
    .int("Use a whole number.")
    .min(1, "Enter how many you need.")
    .max(100_000_000, "That number is too large."),
  /** Only asked when counting episodes. */
  episodeSeconds: z.coerce.number().int().min(0).max(86_400).default(0),
  timeline: z.enum(TIMELINES).or(z.literal("")).default(""),
});

export type DataRequest = z.output<typeof dataRequestSchema>;

/** The request as label and value pairs, empty answers left out. */
export function summarize(r: DataRequest): { step: number; label: string; value: string }[] {
  const list = (chosen: readonly string[], other = "") => [...chosen, other].filter(Boolean).join(", ");
  const amount = r.quantity ? `${r.quantity.toLocaleString("en-US")} ${r.unit}` : "";
  const length =
    r.unit === "episodes" && r.episodeSeconds
      ? ` of about ${r.episodeSeconds} seconds (${episodeHours(r.quantity, r.episodeSeconds).toLocaleString("en-US")} hours)`
      : "";
  return [
    { step: 0, label: "Name", value: r.name },
    { step: 0, label: "Email", value: r.email },
    { step: 1, label: "Request", value: r.brief },
    { step: 2, label: "Data type", value: list(r.modalities) },
    { step: 2, label: "Audio", value: r.audio },
    { step: 2, label: "Hardware rig", value: (r.rig === "Specific rig" && r.rigName) || r.rig },
    { step: 2, label: "Sensor data", value: list(r.sensors) },
    { step: 2, label: "Site type", value: list(r.siteTypes, r.otherSite) },
    { step: 3, label: "Volume", value: amount + length },
    { step: 3, label: "Timeline", value: r.timeline },
  ].filter((row) => row.value);
}

type Query = Record<string, string | string[] | undefined>;

/**
 * What the marketplace's "Ask about this" puts in the address: a line for the
 * description, site types the form has a chip for, and any other scene. Only
 * fills the form in; the buyer sees it all before sending.
 */
export function startFrom(query: Query) {
  const all = (key: string) => [query[key] ?? []].flat();
  const about = all("about")[0]?.trim().slice(0, 300);
  if (!about) return undefined;
  return {
    brief: `${about}\n`,
    siteTypes: SITE_TYPES.filter((type) => all("site").includes(type)) as string[],
    otherSite: all("other")[0]?.slice(0, 160) ?? "",
  };
}
