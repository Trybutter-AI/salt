-- What a company owes Butter for a delivery, and whether it has been paid.
--
-- Butter writes a row through the operator route: who owes, what for, and how
-- much. The buyer pays it on the Payment page through Stripe Checkout, and
-- Stripe's word that the money arrived is what marks it paid. Nothing here is
-- a price list: an amount exists only once Butter has put one on a row.
--
-- It belongs to the company, like its SOWs and delivery details, so everyone
-- invited from one company sees the same rows and any of them can pay.

CREATE TABLE IF NOT EXISTS buyer_payments (
  id BIGSERIAL PRIMARY KEY,
  buyer_id BIGINT NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'usd',
  status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'paid', 'void')),
  -- The Checkout session last opened for this row, so an older one can be
  -- closed when a new one is opened and the row cannot be paid twice.
  stripe_session_id TEXT,
  stripe_payment_intent TEXT,
  receipt_url TEXT,
  paid_by BIGINT REFERENCES buyer_invites(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS buyer_payments_buyer_idx ON buyer_payments (buyer_id, created_at DESC);
