-- The rights a buyer will take a work order on, now that they can pick more
-- than one: exclusive only, or non-exclusive as well. `license` stays as the
-- one legal type the order is filed under (the looser of what was picked).
--
-- Orders placed before this said one type, so that is what they asked for.

ALTER TABLE buyer_orders ADD COLUMN IF NOT EXISTS licenses TEXT[] NOT NULL DEFAULT '{}';

UPDATE buyer_orders SET licenses = ARRAY[license] WHERE licenses = '{}';
