-- What a buyer offers to pay per delivered hour when they place a work order.
-- It is their bid, in cents, and may be left out. Butter's price stays in
-- `rate_cents_per_hour`; a bid never becomes the price by itself.

ALTER TABLE buyer_orders
  ADD COLUMN IF NOT EXISTS bid_cents_per_hour INTEGER CHECK (bid_cents_per_hour > 0);
