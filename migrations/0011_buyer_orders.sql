-- Work orders a buyer commissions from the buyer app.
--
-- A buyer says what they want recorded: which scenes, where, on what rig,
-- how many hours, by when, and on what rights. Butter answers with a price
-- per delivered hour, an owner or admin of the account accepts it, and the
-- order is then collected, delivered and paid for. One row is the whole
-- order; `status` is only what a person decided (asked, priced, accepted,
-- finished, called off). How far collection has got is read from the footage
-- itself and never stored here.
--
-- It belongs to the account, like the cart and the delivery details, so
-- every member sees the same orders. `member_id` is who placed it.

CREATE TABLE IF NOT EXISTS buyer_orders (
  id BIGSERIAL PRIMARY KEY,
  buyer_id BIGINT NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
  member_id BIGINT REFERENCES buyer_members(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  -- Scene ids from lib/order-terms.mjs, Butter's own names for kinds of place.
  scenes TEXT[] NOT NULL DEFAULT '{}',
  other_scene TEXT NOT NULL DEFAULT '',
  regions TEXT[] NOT NULL DEFAULT '{}',
  countries TEXT NOT NULL DEFAULT '',
  rigs TEXT[] NOT NULL DEFAULT '{}',
  rig_note TEXT NOT NULL DEFAULT '',
  hours NUMERIC(10, 1) NOT NULL CHECK (hours > 0),
  due_on DATE,
  -- The seller app's legal types, less the listing license, which is not commissioned work.
  license TEXT NOT NULL CHECK (license IN ('full', 'exclusive', 'assignment')),
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'requested' CHECK (
    status IN ('requested', 'quoted', 'accepted', 'complete', 'cancelled')
  ),
  -- Butter's price, per delivered hour. Nothing here works one out.
  rate_cents_per_hour INTEGER CHECK (rate_cents_per_hour > 0),
  currency TEXT NOT NULL DEFAULT 'usd',
  quote_note TEXT NOT NULL DEFAULT '',
  agreement_url TEXT,
  quoted_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  accepted_by BIGINT REFERENCES buyer_members(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status IN ('requested', 'cancelled') OR rate_cents_per_hour IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS buyer_orders_buyer_idx ON buyer_orders (buyer_id, created_at DESC);

-- The seller app's work orders that collect for a buyer's order. `contracts`
-- belongs to the seller app, so this holds its id with no foreign key; a
-- contract that has gone simply stops counting. One contract collects for
-- one order.
CREATE TABLE IF NOT EXISTS buyer_order_work (
  order_id BIGINT NOT NULL REFERENCES buyer_orders(id) ON DELETE CASCADE,
  contract_id BIGINT NOT NULL UNIQUE,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, contract_id)
);

-- A payment can be for an order, and for a number of its delivered hours, so
-- the order can say how many hours have been billed.
ALTER TABLE buyer_payments
  ADD COLUMN IF NOT EXISTS order_id BIGINT REFERENCES buyer_orders(id) ON DELETE SET NULL;
ALTER TABLE buyer_payments
  ADD COLUMN IF NOT EXISTS hours NUMERIC(10, 1) CHECK (hours > 0);

CREATE INDEX IF NOT EXISTS buyer_payments_order_idx ON buyer_payments (order_id) WHERE order_id IS NOT NULL;
