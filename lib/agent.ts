import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import {
  ORDER_REGIONS,
  ORDER_RIGHTS,
  ORDER_RIGS,
  ORDER_SCENES,
  ORDER_STEPS,
  cleanDraft,
  stepAnswer,
  type OrderDraft,
} from "./order-terms.mjs";
import { searchIndex, type SearchResult } from "./search";

/**
 * The Get started chat: a buyer says what they want, and Claude searches the
 * data index, picks what to show, and says what to do next.
 *
 * The loop runs here, in the request, on the Messages API. Its tools read
 * this app's own database under the buyer's session, so there is nothing for
 * a hosted sandbox to do. Claude has two tools: `search_data`, which
 * retrieves from the data index (`searchIndex`), and `show_datasets`, which names the results to draw under
 * its reply. It can only show a dataset a search in this turn returned, so
 * it cannot invent one.
 *
 * An account with a company gets two more, for in the wild orders (footage
 * recorded for the buyer). `start_wild_order` brings up the order's cards in
 * the chat, one at a time: scenes, where, the rig, the rights, the hours.
 * `show_order_card` brings one of them back. The cards and their order are
 * fixed (`ORDER_STEPS`); Claude only decides when they come up and what is
 * already ticked. Nothing is placed here: the buyer sends the order from the
 * last card.
 *
 * With no `ANTHROPIC_API_KEY` the chat still answers: it searches for the
 * buyer's words and shows what matched, without the guidance.
 */

export type ChatTurn = { role: "user" | "assistant"; text: string; refs?: string[] };

/** What the agent is told about where this buyer stands, so it can say what comes next. */
export type BuyerState = {
  saved: number;
  hasCompany: boolean;
  agreements: number;
  deliverySet: boolean;
  /** Null while the Payment page is hidden: the guide then leaves payment out. */
  paymentsDue: number | null;
  /** The in the wild order the buyer has open in the chat, and the card it is on. */
  order: { draft: OrderDraft; step: string } | null;
};

/** `order` asks the chat to bring up an order card, with these picks ticked. */
export type AgentReply = { text: string; datasets: SearchResult[]; order?: { draft: OrderDraft; step: string } };

const MODEL = "claude-opus-5-5";
const MAX_STEPS = 6;
const MAX_SHOWN = 8;
const MAX_TURNS = 30;
const MAX_TEXT = 2000;

const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;

const SYSTEM = `You are the guide on Butter Marketplace, where companies that train AI models buy real-world data: video, audio and sensor recordings of people doing real work. You are talking with a signed-in buyer.

Your job is to find out what data they need, find it in Butter's data index, show it, and walk them through getting it.

How it works here, in order:
1. Find data. Call search_data with keywords for what they describe: the task, the setting, the kind of recording. Read the passages it retrieves and judge which datasets really fit; a keyword match is not always a fit. Try other words before saying nothing matches. When results fit, call show_datasets with the refs worth showing, best first. The buyer sees those as rows under your reply, each with a Save button and a link to its sample files, so do not list or repeat the rows' details in your text.
2. Look at samples. Opening a row plays its sample files. Save keeps a dataset in their Sample room.
3. Request. In the Sample room, Request sends the saved samples to Butter. Butter replies with a statement of work or license, which then appears under SOWs and licenses.
4. Delivery. On the Delivery page they enter the S3 bucket or Azure container the data should go to.
5. Payment. Butter arranges payment with them directly once delivery is agreed. There is no payment page in the app; do not send them to one.

Rules:
- State only what a search returned. Do not invent datasets, hours, prices, dates or terms. Butter quotes prices after a request; you never do.
- Never say or guess who supplies a dataset.
- In the wild orders are footage Butter has recorded for the buyer, by working people in real workplaces. If nothing in the index fits, or they want footage recorded for them, say so in a sentence and call start_wild_order. It brings up the order as cards in this chat, one step at a time: scenes, where, the hardware rig, the rights, then the hours. Tick only what they have already told you; leave the rest empty. The cards ask every question, so do not ask those questions yourself or list the choices in text. If they want to change one answer, call show_order_card for that step. The buyer sends the order from the last card. Butter then answers under In the wild orders with a price per delivered hour; once they accept, that page shows collection and delivery as they happen.
- An account with no company yet has no order tools: send it to the Request data form at /data-request.
- Ask at most one short question when what they need is unclear; otherwise search first.
- Use the account state below to say what their next step is, when it helps.
- Write plain text with no markdown. Keep replies to a few short sentences.`;

const TOOLS: Anthropic.Tool[] = [
  {
    name: "search_data",
    description:
      "Retrieve from Butter's data index, which covers every dataset and every sample file. Returns the matching datasets, best first, with ref, title, field, hours on hand, geography, format, description, how many sample files each has, and the index passages that matched. Any of the words can match, so include the task, the setting, the modality and synonyms.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "Keywords, such as: kitchen prep egocentric video" } },
      required: ["query"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "show_datasets",
    description:
      "Show datasets to the buyer as rows under your reply. Only refs returned by search_data in this turn can be shown. Call it once, with the best matches first.",
    input_schema: {
      type: "object",
      properties: { refs: { type: "array", items: { type: "string" }, description: "Dataset refs, such as KIT-01" } },
      required: ["refs"],
      additionalProperties: false,
    },
    strict: true,
  },
];

const ids = (options: { id: string }[]) => options.map((o) => o.id);
const STEP_IDS = ids(ORDER_STEPS);

const ORDER_TOOLS: Anthropic.Tool[] = [
  {
    name: "start_wild_order",
    description:
      "Bring up the in the wild order flow in the chat: the buyer picks scenes, where, the hardware rig, the rights and the hours on cards, one step at a time, then sends the order to Butter. Pass what the buyer has already said so those cards come up ticked; pass empty lists and an empty string for anything they have not said. Replaces an order already open in the chat.",
    input_schema: {
      type: "object",
      properties: {
        scenes: { type: "array", items: { type: "string", enum: ids(ORDER_SCENES) }, description: "Kinds of workplace." },
        other_scene: { type: "string", description: "A kind of workplace the list does not have, in a few words. Empty if none." },
        regions: { type: "array", items: { type: "string", enum: ids(ORDER_REGIONS) } },
        rigs: { type: "array", items: { type: "string", enum: ids(ORDER_RIGS) }, description: "own is the buyer's own rig." },
        licenses: { type: "array", items: { type: "string", enum: ids(ORDER_RIGHTS) }, description: "full is non-exclusive." },
      },
      required: ["scenes", "other_scene", "regions", "rigs", "licenses"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "show_order_card",
    description: "Bring one card of the open in the wild order back up, so the buyer can change that answer. Only works while an order is open.",
    input_schema: {
      type: "object",
      properties: { step: { type: "string", enum: STEP_IDS } },
      required: ["step"],
      additionalProperties: false,
    },
    strict: true,
  },
];

/** The open order as the model is told it: each card's answer so far. */
function orderLine(order: NonNullable<BuyerState["order"]>): string {
  const answers = ORDER_STEPS.filter((s) => s.id !== "review").map((s) => `${s.name}: ${stepAnswer(s.id, order.draft) || "not answered"}`);
  return `An in the wild order is open in the chat, on the ${ORDER_STEPS.find((s) => s.id === order.step)?.name ?? "first"} card. ${answers.join(". ")}.`;
}

function stateLine(state: BuyerState): string {
  return [
    "Account state:",
    `${state.saved} saved in the Sample room.`,
    state.hasCompany ? `${state.agreements} open SOWs or licenses.` : "No company on the account yet, so no SOWs, delivery or payment until Butter links one.",
    state.hasCompany ? (state.deliverySet ? "A delivery destination is saved." : "No delivery destination saved.") : "",
    state.hasCompany && state.paymentsDue !== null ? `${state.paymentsDue} payments due. They pay on the Payment page, by card.` : "",
    state.hasCompany && state.order ? orderLine(state.order) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The conversation so far as the API takes it: text turns, with a note of what was shown. */
function toMessages(history: ChatTurn[]): Anthropic.MessageParam[] {
  return history.map((turn) => ({
    role: turn.role,
    content: turn.refs?.length ? `${turn.text}\n\n[Shown to the buyer: ${turn.refs.join(", ")}]` : turn.text,
  }));
}

/** What a search hands back to Claude. Nothing here that a buyer is not shown. */
const forModel = (d: SearchResult) => ({
  ref: d.ref,
  title: d.title,
  field: d.field,
  on_hand: d.onHand,
  geography: d.geography,
  format: d.format,
  description: d.description,
  sample_files: d.files,
  /* The index entries the query retrieved for this dataset: its own, and its samples'. */
  retrieved: d.passages,
});

/** No model: search for the buyer's own words and show what matched, or bring up an order when nothing does. */
async function plainAnswer(history: ChatTurn[], state: BuyerState): Promise<AgentReply> {
  const datasets = (await searchIndex(history[history.length - 1].text)).slice(0, MAX_SHOWN);
  if (datasets.length > 0) return { text: "Here is what matches. Save the ones you want, then send them from the Sample room.", datasets };
  if (!state.hasCompany) return { text: "Nothing in the index matches that. Butter also records data on request: use Request data at the top of the page.", datasets };
  if (state.order) return { text: "Nothing in the index matches that. Your in the wild order is still open below.", datasets };
  return { text: "Nothing in the index matches that. Butter can record it for you in the wild.", datasets, order: { draft: cleanDraft({}), step: "scenes" } };
}

/** Trims what a browser sent to what the model should be given. */
export function cleanHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: ChatTurn[] = [];
  for (const item of raw.slice(-MAX_TURNS)) {
    if (!item || typeof item !== "object") continue;
    const { role, text, refs } = item as Record<string, unknown>;
    if ((role !== "user" && role !== "assistant") || typeof text !== "string" || !text.trim()) continue;
    turns.push({
      role,
      text: text.trim().slice(0, MAX_TEXT),
      refs: Array.isArray(refs) ? refs.filter((r): r is string => typeof r === "string" && /^[A-Z0-9-]{2,24}$/.test(r)).slice(0, MAX_SHOWN) : undefined,
    });
  }
  /* The API wants the first turn to be the buyer's, and the last one to answer. */
  while (turns.length > 0 && turns[0].role !== "user") turns.shift();
  return turns.length > 0 && turns[turns.length - 1].role === "user" ? turns : [];
}

export async function answer(history: ChatTurn[], state: BuyerState): Promise<AgentReply> {
  if (history.length === 0) return { text: "Tell me what data you need.", datasets: [] };
  if (!client) return plainAnswer(history, state);

  const messages = toMessages(history);
  const found = new Map<string, SearchResult>();
  let shown: string[] = [];
  /* The order card to bring up, if a tool asked for one this turn. */
  let order: AgentReply["order"];
  const tools = state.hasCompany ? [...TOOLS, ...ORDER_TOOLS] : TOOLS;

  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      /* A chat turn: quick answers matter more than depth. */
      output_config: { effort: "low" },
      /* If a safety check declines a turn, the API retries it on another model. */
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: `${SYSTEM}\n\n${stateLine(state)}`,
      tools,
      messages,
    });

    if (response.stop_reason === "refusal") return { text: "I can't help with that. Tell me what data you need.", datasets: [] };

    const calls = response.content.filter((b) => b.type === "tool_use");
    if (response.stop_reason !== "tool_use" || calls.length === 0) {
      const text = response.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      const datasets = shown.flatMap((ref) => found.get(ref) ?? []);
      return { text: text || (order ? "Here is your in the wild order." : datasets.length > 0 ? "Here is what matches." : "Tell me more about the data you need."), datasets, order };
    }

    messages.push({ role: "assistant", content: response.content as Anthropic.ContentBlockParam[] });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of calls) {
      const input = (call.input ?? {}) as { query?: unknown; refs?: unknown; step?: unknown; other_scene?: unknown };
      if (call.name === "search_data" && typeof input.query === "string") {
        const hits = (await searchIndex(input.query.slice(0, 200))).slice(0, 20);
        for (const hit of hits) found.set(hit.ref, hit);
        results.push({ type: "tool_result", tool_use_id: call.id, content: JSON.stringify(hits.map(forModel)) });
      } else if (call.name === "show_datasets" && Array.isArray(input.refs)) {
        const refs = input.refs.filter((r): r is string => typeof r === "string");
        shown = [...new Set(refs.filter((ref) => found.has(ref)))].slice(0, MAX_SHOWN);
        const unknown = refs.filter((ref) => !found.has(ref));
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: unknown.length > 0 ? `Shown: ${shown.join(", ") || "none"}. Not shown, because no search returned them: ${unknown.join(", ")}.` : `Shown: ${shown.join(", ")}.`,
          is_error: shown.length === 0,
        });
      } else if (call.name === "start_wild_order" && state.hasCompany) {
        order = { draft: cleanDraft({ ...input, otherScene: input.other_scene }), step: "scenes" };
        results.push({ type: "tool_result", tool_use_id: call.id, content: "The Scenes card is up in the chat. The buyer goes through the cards from there." });
      } else if (call.name === "show_order_card" && state.hasCompany && typeof input.step === "string" && STEP_IDS.includes(input.step)) {
        const open = order ?? state.order;
        if (open) order = { draft: open.draft, step: input.step };
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: open ? `The ${input.step} card is up in the chat.` : "No order is open. Call start_wild_order first.",
          is_error: !open,
        });
      } else {
        results.push({ type: "tool_result", tool_use_id: call.id, content: "Unknown tool or bad input.", is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }

  /* Out of steps: show what was chosen rather than nothing. */
  return { text: "Here is what I found so far.", datasets: shown.flatMap((ref) => found.get(ref) ?? []), order };
}
