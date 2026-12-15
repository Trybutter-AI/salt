-- An order is one of two kinds. In the wild: footage recorded for the buyer,
-- shown on the market as a bounty. Off the shelf: footage that is already
-- recorded, bought as it stands under a non-exclusive license.
-- Every order placed before this was in the wild.
ALTER TABLE buyer_orders ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'wild';
