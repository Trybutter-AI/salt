/**
 * What the index lists: one card for each kind of place where businesses have
 * at least an hour of accepted footage, as of 4 December 2026, and footage
 * on hand to show on the card. A kind of place with no footage to show is
 * left off the index. Businesses
 * named for the same first scene share a card, with their accepted hours and
 * delivered episodes added up, so no two cards carry the same title. Names,
 * addresses and some countries are left off on purpose. Retake the figures
 * for each business below rather than raising one by hand.
 *
 * Cards marked `onRequest` are places and trades a buyer can ask to have
 * recorded. They name no business, carry no figures and stay out of the
 * totals.
 */

import type { SceneKey } from "./pixel-scenes";

const REQUEST_FORM = "/data-request";

export const SCENE_TYPES = [
  { id: "telecom", name: "Telecom and networks", art: "scan", siteType: "" },
  { id: "garment", name: "Apparel manufacturing", art: "fold", siteType: "Factory" },
  { id: "construction", name: "Construction", art: "dig", siteType: "Construction" },
  { id: "carpentry", name: "Woodwork", art: "turn", siteType: "" },
  { id: "metalwork", name: "Metalwork", art: "turn", siteType: "" },
  { id: "auto", name: "Auto and moto", art: "turn", siteType: "Auto shop" },
  { id: "electrical", name: "Electrical", art: "scan", siteType: "" },
  { id: "water", name: "Water production", art: "handoff", siteType: "" },
  { id: "food", name: "Food", art: "chop", siteType: "Restaurant or kitchen" },
  { id: "retail", name: "Retail", art: "grip", siteType: "Retail" },
  { id: "cleaning", name: "Cleaning", art: "sweep", siteType: "" },
  { id: "warehouse", name: "Logistics", art: "grip", siteType: "Warehouse" },
  { id: "school", name: "Vocational school", art: "handoff", siteType: "" },
] as const satisfies readonly { id: string; name: string; art: SceneKey; siteType: string }[];

export type SceneId = (typeof SCENE_TYPES)[number]["id"];

export const sceneType = (id: SceneId) => SCENE_TYPES.find((s) => s.id === id)!;

/* Every delivered recording so far came off the same head camera, which
   films with two lenses and records sound. A business with another rig
   gets its own value. */
const HEAD_CAMERA = { view: "Egocentric", lens: ["Binocular", "Head"], audio: true };

export type Business = {
  /** A recorded card's first scene, or an on-request card's own id. */
  id: string;
  /** The listing numbers of the businesses on this card; none for on request. */
  listings: string[];
  /** Left off where it isn't to be shown. Whatever is here reaches the browser. */
  country?: string;
  validHours: number;
  episodes: number;
  /** The first is what the card is named for. */
  scenes: SceneId[];
  tasks: string[];
  rig: typeof HEAD_CAMERA;
  onRequest?: boolean;
};

function business(n: number, validHours: number, episodes: number, scenes: SceneId[], tasks: string[]): Business {
  const id = `B${String(n).padStart(2, "0")}`;
  return { id, listings: [id], validHours, episodes, scenes, tasks, rig: HEAD_CAMERA };
}

/* Each business by itself, most hours first. The cards are made from these
   by `merged` below. */
const RECORDED: Business[] = [
  business(1, 88.3, 216, ["garment"], ["Sewing", "Heat pressing", "Packaging", "Ironing", "Bundling", "Bartacking", "Trimming"]),
  business(2, 52.6, 135, ["telecom", "warehouse"], ["Fibre splicing", "Drop cable preparation", "Fibre cutting", "Van loading"]),
  business(3, 31.9, 81, ["telecom"], ["Router unit installation", "Fibre splicing"]),
  business(4, 28.3, 74, ["water", "food", "auto"], ["Water production", "Meal preparation", "Vehicle painting"]),
  business(5, 26.4, 76, ["water"], ["Water production"]),
  business(6, 19.4, 49, ["telecom"], ["Splice closures", "Fibre splicing"]),
  business(7, 19.3, 49, ["carpentry"], ["Carpentry", "Sofa making", "Wood planing"]),
  business(8, 17.1, 70, ["carpentry", "construction", "cleaning"], ["Carpentry", "Masonry", "Painting", "Floor cleaning", "Window cleaning", "Gardening", "Soil mixing"]),
  business(9, 14.7, 77, ["retail"], ["Shop routine"]),
  business(10, 13.2, 19, ["food"], ["Food preparation", "Rice cooking"]),
  business(11, 11.4, 32, ["telecom"], ["Drop cable splicing"]),
  business(12, 11.3, 55, ["telecom"], ["Router installation", "Network unit installation", "Device retrieval"]),
  business(13, 11.0, 42, ["water"], ["Water production"]),
  business(14, 10.0, 20, ["telecom", "cleaning"], ["Fibre splicing", "Office cleaning"]),
  business(15, 9.4, 22, ["construction"], ["Formwork", "Steel fixing"]),
  business(16, 9.2, 19, ["metalwork"], ["Welding", "Metal fabrication"]),
  business(17, 7.3, 18, ["metalwork", "construction"], ["Railing fabrication", "Electrical wiring"]),
  business(18, 7.0, 15, ["auto"], ["Engine repair", "Car sanding and painting"]),
  business(19, 5.8, 22, ["auto"], ["Motorbike repair", "Vehicle repair"]),
  business(20, 5.2, 12, ["food"], ["Meat preparation"]),
  business(21, 4.7, 11, ["telecom"], ["Drop cable installation"]),
  business(22, 4.3, 12, ["construction"], ["Interior fitting"]),
  business(23, 3.7, 18, ["food", "cleaning", "telecom"], ["Cooking", "Cleaning", "Cable delivery", "Motorbike repair", "Hair braiding", "Laundry"]),
  business(24, 3.5, 10, ["auto"], ["Engine repair", "Motorcycle mechanics"]),
  business(25, 3.4, 19, ["telecom"], ["Fibre cable pulling"]),
  business(26, 3.1, 35, ["retail"], ["Shop attendance"]),
  business(27, 2.5, 6, ["garment"], ["Tailoring"]),
  business(28, 2.3, 6, ["auto"], ["Car washing"]),
  business(29, 1.5, 7, ["construction"], ["Painting"]),
];

const unique = <T,>(values: T[]) => [...new Set(values)];

/** Businesses named for the same first scene, as one card. Order is kept. */
function merged(all: Business[]): Business[] {
  const cards = new Map<SceneId, Business>();
  for (const b of all) {
    const card = cards.get(b.scenes[0]);
    if (!card) {
      cards.set(b.scenes[0], { ...b, id: b.scenes[0] });
      continue;
    }
    card.listings = [...card.listings, ...b.listings];
    card.validHours = Math.round((card.validHours + b.validHours) * 10) / 10;
    card.episodes += b.episodes;
    card.scenes = unique([...card.scenes, ...b.scenes]);
    card.tasks = unique([...card.tasks, ...b.tasks]);
  }
  return [...cards.values()].sort((x, y) => y.validHours - x.validHours);
}

const RECORDED_CARDS = merged(RECORDED);

/**
 * Cards whose picture is footage: six silent seconds from the recordings of a
 * business on that card (for a place on request, sample footage of the work
 * that can be asked for), in public/card-footage/<file>.mp4 with <file>.jpg
 * to show first, and the task the clip shows. A card not listed here keeps
 * its drawn scene. Only footage still held, with no face in it and nothing
 * that names the place, goes here.
 */
const FOOTAGE: Partial<Record<string, { file: string; task: string }>> = {
  telecom: { file: "telecom", task: "Fibre splicing" },
  water: { file: "water", task: "Water production" },
  carpentry: { file: "carpentry", task: "Carpentry" },
  food: { file: "food", task: "Cooking" },
  retail: { file: "fruit-stall", task: "Selling fruit" },
  construction: { file: "construction", task: "Interior fitting" },
  R04: { file: "school", task: "Assembly" },
  R05: { file: "cleaning", task: "Housekeeping" },
};

export function cardFootage(b: Business): { video: string; poster: string; task: string } | null {
  const footage = FOOTAGE[b.id];
  if (!footage) return null;
  const { file, task } = footage;
  return { video: `/card-footage/${file}.mp4`, poster: `/card-footage/${file}.jpg`, task };
}

/**
 * What a card is titled. A place on request is named with its country where
 * a recorded card already has the scene's name.
 */
export function cardTitle(b: Business): string {
  const name = sceneType(b.scenes[0]).name;
  return b.onRequest && b.country ? `${name}, ${b.country}` : name;
}

function request(id: string, scene: SceneId, tasks: string[], country?: string): Business {
  return { id, listings: [], country, validHours: 0, episodes: 0, scenes: [scene], tasks, rig: HEAD_CAMERA, onRequest: true };
}

const ON_REQUEST: Business[] = [
  request("R04", "school", [
    "Assembly",
    "Elder care",
    "Barbering",
    "Electrical work",
    "Plumbing",
    "Welding",
    "Carpentry",
    "Tailoring",
    "Cooking",
    "Hairdressing",
    "Auto mechanics",
  ]),
  request("R05", "cleaning", ["Furniture polishing", "Bathroom cleaning"]),
  request("R01", "construction", ["Masonry", "Formwork", "Painting"], "Brazil"),
  request("R02", "auto", ["Engine repair", "Motorbike repair"], "Nigeria"),
  request("R03", "electrical", ["Wiring installation", "Panel repair"], "Nigeria"),
];

/* A card is listed only while there is footage of it to show, recorded or on
   request. The businesses behind an unlisted card still count in the totals.
   The places on request sit in the second row, where they are seen. */
const listed = (cards: Business[]) => cards.filter((card) => card.id in FOOTAGE);
const LISTED = listed(RECORDED_CARDS);

export const BUSINESSES: Business[] = [...LISTED.slice(0, 3), ...listed(ON_REQUEST), ...LISTED.slice(3)];

/** The scene types that have a card, which are the ones worth filtering by. */
export const LISTED_SCENES = SCENE_TYPES.filter((s) => BUSINESSES.some((b) => b.scenes.includes(s.id)));

/* What the cameras can record, not what has been uploaded: 64 cameras at
   2.5 hours a day over 20 days is 3,200 hours. */
const MONTHLY_CAPACITY = "3,000+";

export const TOTALS = [
  { value: MONTHLY_CAPACITY, label: "Hours a month capacity" },
  { value: String(RECORDED.length), label: "Businesses recording" },
];

const inWords = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * The sentence the request form opens with, written the way a buyer would
 * write it. A recorded card keeps its listing numbers, which are the only
 * thing that tells businesses doing the same work apart. A card with many
 * tasks is asked about by its scene, to keep the sentence short.
 */
export function askAboutLine(b: Business): string {
  const tasks = inWords.format(b.tasks.map((task) => task.toLowerCase()));
  if (!b.onRequest) {
    const what = b.tasks.length > 4 ? `${sceneType(b.scenes[0]).name.toLowerCase()} footage` : `footage of ${tasks}`;
    const which = `${b.listings.length > 1 ? "listings" : "listing"} ${b.listings.join(", ")}`;
    return `I'm interested in your ${what} (${which}).`;
  }
  const where = b.country ? ` in ${b.country}` : "";
  return `I'd like footage of ${tasks}, recorded on request${where}.`;
}

/** The request form, with what this card knows filled in. */
export function askAboutHref(b: Business): string {
  const scenes = b.scenes.map(sceneType);
  const query = new URLSearchParams({ about: askAboutLine(b) });
  for (const s of scenes) if (s.siteType) query.append("site", s.siteType);
  const other = scenes.flatMap((s) => (s.siteType ? [] : [s.name])).join(", ");
  if (other) query.set("other", other);
  return `${REQUEST_FORM}?${query}`;
}
