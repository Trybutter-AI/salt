-- An order is one of two kinds. In the wild: footage recorded for the buyer,
-- listed on the market under In the wild. Off the shelf: footage that is already
-- recorded, bought as it stands under a non-exclusive license.
-- Every order placed before this was in the wild.
ALTER TABLE buyer_orders ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'wild';

-- An off the shelf order is a bid that stands until a day the buyer picks,
-- and is off the market after it. An in the wild order has a deadline
-- instead (due_on) and no expiry.
ALTER TABLE buyer_orders ADD COLUMN IF NOT EXISTS expires_on DATE;
