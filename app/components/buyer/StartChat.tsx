"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import DataRows, { type DataRow } from "./DataRows";
import OrderCards, { type OpenOrder } from "./OrderCards";
import { askAction } from "../../actions/agent";
import { addToCartAction, removeFromCartAction } from "../../actions/cart";
import { sendOrderAction, type SendOrderResult } from "../../actions/orders";
import {
  ORDER_DEADLINES,
  ORDER_EXPIRIES,
  daysFrom,
  ORDER_HOURS,
  cleanDraft,
  emptyDraft,
  monthsFrom,
  stepAnswer,
  stepError,
  stepTyped,
  stepsFor,
  type OrderDraft,
} from "../../../lib/order-terms.mjs";
import { clock } from "../../../lib/sample-room-format";
import type { SearchResult } from "../../../lib/search";

/**
 * `asked` and `answered` mark the turns an order card wrote: the question a
 * step put, and the buyer's answer to it. Together they are the record of
 * the order as it was taken.
 */
type Turn = { role: "user" | "assistant"; text: string; datasets?: SearchResult[]; asked?: string; answered?: string };

/* Kept for the tab, so opening a sample and coming back does not lose the conversation. */
const STORE = "butter-get-started";
/* The order open in the chat: the card it is on and what is picked. */
const ORDER_STORE = "butter-wild-order";

const today = () => new Date().toISOString().slice(0, 10);

/**
 * The Get started chat. The conversation lives in the browser and is sent
 * whole with each question; the server decides who is asking from the
 * session, never from anything sent here.
 *
 * An order of either kind is placed here too, as cards the agent brings up one
 * step at a time (`OrderCards`). While a card is up the box below stops
 * being the chat: it takes the answer the cards do not have ("Something
 * else"), or is shut when the card has nothing to type, and its button
 * moves the order on. `startOrder` names a kind of order to open the chat
 * with, its first card already up, which is where New order leads.
 */
export default function StartChat({
  saved: savedAtLoad,
  canOrder,
  startOrder,
  fee,
}: {
  saved: string[];
  canOrder: boolean;
  startOrder: "" | "wild" | "shelf";
  /** Butter's fee on a market trade, which an order's bid is said with. */
  fee: { bps: number; minCents: number };
}) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [saved, setSaved] = useState(() => new Set(savedAtLoad));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [order, setOrder] = useState<OpenOrder | null>(null);
  const [orderError, setOrderError] = useState("");
  const [sending, setSending] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(STORE) ?? "[]");
      if (Array.isArray(kept) && kept.length > 0) setTurns(kept);
    } catch {
      /* Nothing kept, or not readable: start empty. */
    }

    let open: OpenOrder | null = null;
    try {
      const kept = JSON.parse(sessionStorage.getItem(ORDER_STORE) ?? "null");
      /* A step this version no longer has starts over at the first card, with the picks kept. */
      if (canOrder && kept) {
        const draft = cleanDraft(kept.draft);
        open = { step: stepsFor(draft.kind).some((s) => s.id === kept.step) ? kept.step : "scenes", draft };
      }
    } catch {
      /* No order kept. */
    }
    if (startOrder && canOrder) {
      /* New order: the first card, unless one of that kind is already part way through. */
      if (open?.draft.kind !== startOrder) open = { step: "scenes", draft: emptyDraft(startOrder) };
      /* The address is only a way in, so a reload does not start another. */
      router.replace("/start");
    }
    setOrder(open);
    setLoaded(true);
  }, [canOrder, startOrder, router]);

  useEffect(() => {
    if (!loaded) return;
    if (order) sessionStorage.setItem(ORDER_STORE, JSON.stringify(order));
    else sessionStorage.removeItem(ORDER_STORE);
    endRef.current?.scrollIntoView({ block: "end" });
  }, [order, loaded]);

  /* Each new card puts the cursor in the box, when that card can be typed for. */
  const typing = order ? stepTyped(order.step, order.draft) : null;
  const typingField = typing?.field;
  useEffect(() => {
    if (typingField) boxRef.current?.focus({ preventScroll: true });
  }, [typingField, order?.step]);

  useEffect(() => {
    if (turns.length === 0) return;
    sessionStorage.setItem(STORE, JSON.stringify(turns));
    endRef.current?.scrollIntoView({ block: "end" });
  }, [turns, pending]);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;

    const next: Turn[] = [...turns, { role: "user", text }];
    setTurns(next);
    setDraft("");
    setError("");
    setPending(true);
    const result = await askAction(next.map((t) => ({ role: t.role, text: t.text, refs: t.datasets?.map((d) => d.ref) }))).catch(() => ({
      error: "That did not go through. Try again.",
    }));
    setPending(false);

    if ("error" in result) {
      /* The question goes back in the box, so nothing typed is lost. */
      setTurns(turns);
      setDraft(text);
      setError(result.error);
      return;
    }
    setSaved(new Set(result.saved));
    setTurns([...next, { role: "assistant", text: result.text, datasets: result.datasets }]);
    if (result.order && canOrder) {
      setOrderError("");
      setOrder(result.order);
    }
  };

  /* ── The order cards ── */

  const changeOrder = (picked: OrderDraft) => {
    setOrderError("");
    setOrder((open) => open && { ...open, draft: picked });
  };

  /* Takes a card's answer: the question and the answer stay in the chat as turns, and the next card comes up. */
  const nextCard = () => {
    if (!order) return;
    const wrong = stepError(order.step, order.draft, today());
    if (wrong) return setOrderError(wrong);
    const steps = stepsFor(order.draft.kind);
    const at = steps.findIndex((s) => s.id === order.step);
    setTurns((before) => [
      ...before,
      { role: "assistant", text: steps[at].ask, asked: order.step },
      { role: "user", text: stepAnswer(order.step, order.draft, fee), answered: order.step },
    ]);
    setOrder({ ...order, step: steps[at + 1].id });
  };

  /* Back to the card before, taking its question and answer out of the chat if nothing was said since. */
  const lastCard = () => {
    if (!order) return;
    const steps = stepsFor(order.draft.kind);
    const before = steps[steps.findIndex((s) => s.id === order.step) - 1];
    if (!before) return;
    setOrderError("");
    setTurns((all) => (all.at(-1)?.answered === before.id ? all.slice(0, all.at(-2)?.asked === before.id ? -2 : -1) : all));
    setOrder({ ...order, step: before.id });
  };

  const sendOrder = async () => {
    if (!order || sending) return;
    setSending(true);
    setOrderError("");
    const result = await sendOrderAction(order.draft).catch((): SendOrderResult => ({ error: "That did not go through. Try again." }));
    setSending(false);

    if ("error" in result) {
      /* Refused: back on the card that needs fixing, if one does. */
      const refused = stepsFor(order.draft.kind).find((s) => stepError(s.id, order.draft, today()))?.id ?? order.step;
      setOrder({ ...order, step: refused });
      setOrderError(result.error);
      return;
    }
    /* The order has its own page from here; the chat keeps a line saying where it went. */
    setOrder(null);
    setTurns((before) => [...before, { role: "assistant", text: "Sent. It is under Orders, with your bid." }]);
    router.push(`/orders/${result.id}`);
  };

  /* Saves a dataset or takes it out, then says so here and in the sidebar's count. */
  const keep = async (ref: string, kept: boolean) => {
    const data = new FormData();
    data.set("ref", ref);
    await (kept ? addToCartAction : removeFromCartAction)(data);
    setSaved((before) => {
      const after = new Set(before);
      if (kept) after.add(ref);
      else after.delete(ref);
      return after;
    });
    router.refresh();
  };

  const rowsOf = (datasets: SearchResult[]): DataRow[] =>
    datasets.map((d) => {
      const kept = saved.has(d.ref);
      return {
        key: d.ref,
        name: d.title,
        href: d.files > 0 ? `/samples/${d.ref}` : undefined,
        detail: [d.ref, d.geography].filter(Boolean).join(" · "),
        note: d.samples.map((x) => (x.lengthSeconds === null ? x.title : `${x.title} ${clock(x.lengthSeconds)}`)).join(" · "),
        amount: d.onHand || "Not stated",
        format: d.format || "Not stated",
        action: (
          <form action={() => keep(d.ref, !kept)}>
            <button type="submit" className="formLinkBtn">
              {kept ? "Remove" : "Save"}
            </button>
          </form>
        ),
      };
    });

  /* What the box shows for the card that is up. A picked card's amount or day is the card's to show, not the box's. */
  const review = order?.step === "review";
  const typedValue = (() => {
    if (!order || !typing) return "";
    const value = order.draft[typing.field];
    if (typing.field === "hours") return ORDER_HOURS.includes(value) ? "" : value;
    if (typing.field === "dueOn") return ORDER_DEADLINES.some((d) => monthsFrom(today(), d.months) === value) ? "" : value;
    if (typing.field === "expiresOn") return ORDER_EXPIRIES.some((e) => daysFrom(today(), e.days) === value) ? "" : value;
    return value;
  })();
  const boxAsk = !order ? "Describe the data you need" : (typing?.ask ?? (review ? "" : "Pick from the cards"));

  const submit = (e: React.FormEvent) => {
    if (!order) return ask(e);
    e.preventDefault();
    if (review) sendOrder();
    else nextCard();
  };

  const clear = () => {
    sessionStorage.removeItem(STORE);
    setTurns([]);
    setOrder(null);
    setError("");
  };

  return (
    <main className="buyerPage buyerChat">
      {/* The sidebar names the page; this is for screen readers. */}
      <h1 className="wbSrOnly">Get started</h1>

      {(turns.length > 0 || order) && (
        <div className="buyerChatClear">
          <button type="button" className="formLinkBtn" onClick={clear}>
            Clear
          </button>
        </div>
      )}

      <div className="buyerChatTurns" aria-live="polite">
        {turns.map((turn, n) =>
          turn.role === "user" ? (
            <p key={n} className="buyerChatAsked">
              {turn.text}
            </p>
          ) : (
            <div key={n} className="buyerChatAnswered">
              <p>{turn.text}</p>
              {turn.datasets && turn.datasets.length > 0 && <DataRows rows={rowsOf(turn.datasets)} />}
            </div>
          )
        )}
        {pending && <p className="wbEmpty">Searching</p>}
        {order && !pending && (
          <OrderCards
            key={order.step}
            order={order}
            error={orderError}
            pending={sending}
            onChange={changeOrder}
            onBack={lastCard}
            onCancel={() => setOrder(null)}
            fee={fee}
          />
        )}
        {/* Stops short of the box held at the bottom, so the last line is not under it. */}
        <div ref={endRef} className="buyerChatEnd" />
      </div>

      {/* The chat box. While an order card is up it takes that card's typed answer instead, and is shut when there is none. */}
      <form onSubmit={submit} className="buyerChatBox" noValidate>
        <input
          ref={boxRef}
          type={typing?.kind === "date" ? "date" : "text"}
          inputMode={typing?.kind === "decimal" ? "decimal" : undefined}
          min={typing?.kind === "date" ? today() : undefined}
          value={order ? typedValue : draft}
          onChange={(e) => (order && typing ? changeOrder({ ...order.draft, [typing.field]: e.target.value }) : setDraft(e.target.value))}
          placeholder={boxAsk}
          aria-label={boxAsk || "Describe the data you need"}
          autoFocus={!startOrder}
          maxLength={typing?.max ?? 2000}
          autoComplete="off"
          disabled={Boolean(order) && !typing}
          className="formInput"
        />
        <button type="submit" className="buyerBtn" disabled={order ? sending || pending : pending || !draft.trim()}>
          {order && !review ? "Next" : "Send"}
        </button>
      </form>
      {error && (
        <p className="buyerNotice" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}
