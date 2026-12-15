"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import DataRows, { type DataRow } from "./DataRows";
import OrderCards, { type OpenOrder } from "./OrderCards";
import { askAction } from "../../actions/agent";
import { addToCartAction, removeFromCartAction } from "../../actions/cart";
import { sendOrderAction, type SendOrderResult } from "../../actions/orders";
import { ORDER_STEPS, cleanDraft, emptyDraft, stepAnswer, stepError, type OrderDraft } from "../../../lib/order-terms.mjs";
import { clock } from "../../../lib/sample-room-format";
import type { SearchResult } from "../../../lib/search";

/** `answered` marks a turn that an order card wrote: the buyer's answer to that step. */
type Turn = { role: "user" | "assistant"; text: string; datasets?: SearchResult[]; answered?: string };

/* Kept for the tab, so opening a sample and coming back does not lose the conversation. */
const STORE = "butter-get-started";
/* The in the wild order open in the chat: the card it is on and what is picked. */
const ORDER_STORE = "butter-wild-order";

const today = () => new Date().toISOString().slice(0, 10);

/**
 * The Get started chat. The conversation lives in the browser and is sent
 * whole with each question; the server decides who is asking from the
 * session, never from anything sent here.
 *
 * An in the wild order is placed here too, as cards the agent brings up one
 * step at a time (`OrderCards`). `startOrder` opens the chat with the first
 * card already up, which is where New order leads.
 */
export default function StartChat({ saved: savedAtLoad, canOrder, startOrder }: { saved: string[]; canOrder: boolean; startOrder: boolean }) {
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
      if (canOrder && kept) open = { step: ORDER_STEPS.some((s) => s.id === kept.step) ? kept.step : "scenes", draft: cleanDraft(kept.draft) };
    } catch {
      /* No order kept. */
    }
    if (startOrder && canOrder) {
      /* New order: the first card, unless one is already part way through. */
      open ??= { step: "scenes", draft: emptyDraft() };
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
    const result = await askAction(
      next.map((t) => ({ role: t.role, text: t.text, refs: t.datasets?.map((d) => d.ref) })),
      order
    ).catch(() => ({ error: "That did not go through. Try again." }));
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

  /* Takes a card's answer: it is said in the chat as the buyer's turn, and the next card comes up. */
  const nextCard = () => {
    if (!order) return;
    const wrong = stepError(order.step, order.draft, today());
    if (wrong) return setOrderError(wrong);
    const at = ORDER_STEPS.findIndex((s) => s.id === order.step);
    setTurns((before) => [...before, { role: "user", text: stepAnswer(order.step, order.draft), answered: order.step }]);
    setOrder({ ...order, step: ORDER_STEPS[at + 1].id });
  };

  /* Back to the card before, taking its answer out of the chat if nothing was said since. */
  const lastCard = () => {
    if (!order) return;
    const before = ORDER_STEPS[ORDER_STEPS.findIndex((s) => s.id === order.step) - 1];
    if (!before) return;
    setOrderError("");
    setTurns((all) => (all.at(-1)?.answered === before.id ? all.slice(0, -1) : all));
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
      const refused = ORDER_STEPS.find((s) => stepError(s.id, order.draft, today()))?.id ?? order.step;
      setOrder({ ...order, step: refused });
      setOrderError(result.error);
      return;
    }
    /* The order has its own page from here; the chat keeps a line saying where it went. */
    setOrder(null);
    setTurns((before) => [...before, { role: "assistant", text: "Sent. It is under In the wild orders, where Butter answers with a price per delivered hour." }]);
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
            onNext={nextCard}
            onBack={lastCard}
            onSend={sendOrder}
            onCancel={() => setOrder(null)}
          />
        )}
        {/* Stops short of the box held at the bottom, so the last line is not under it. */}
        <div ref={endRef} className="buyerChatEnd" />
      </div>

      <form onSubmit={ask} className="buyerChatBox">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Describe the data you need"
          aria-label="Describe the data you need"
          autoFocus={!startOrder}
          maxLength={2000}
          autoComplete="off"
          className="formInput"
        />
        <button type="submit" className="buyerBtn" disabled={pending || !draft.trim()}>
          Send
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
