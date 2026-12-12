-- The cart and the carts sent to Butter belong to the account.
--
-- They hung off the person, so two colleagues choosing datasets for the same
-- purchase each had a cart the other could not see, and a request one of
-- them sent was invisible to the rest. They now carry the account
-- (`buyer_id`), and `member_id` stays as who added the line or sent the
-- request. Someone with no account yet keeps a cart of their own, which
-- joins the account's when Butter puts them on one.

ALTER TABLE buyer_cart_items
  ADD COLUMN IF NOT EXISTS buyer_id BIGINT REFERENCES buyers(id) ON DELETE CASCADE;
ALTER TABLE buyer_cart_requests
  ADD COLUMN IF NOT EXISTS buyer_id BIGINT REFERENCES buyers(id) ON DELETE CASCADE;

UPDATE buyer_cart_items c SET buyer_id = m.buyer_id
FROM buyer_members m
WHERE m.id = c.member_id AND c.buyer_id IS NULL AND m.buyer_id IS NOT NULL;

UPDATE buyer_cart_requests r SET buyer_id = m.buyer_id
FROM buyer_members m
WHERE m.id = r.member_id AND r.buyer_id IS NULL AND m.buyer_id IS NOT NULL;

-- Two colleagues may each have added the same dataset. The account's cart
-- holds it once: the line added first stays.
DELETE FROM buyer_cart_items c
USING buyer_cart_items first
WHERE c.buyer_id = first.buyer_id AND c.dataset_ref = first.dataset_ref
  AND (first.added_at, first.member_id) < (c.added_at, c.member_id);

-- One line per dataset per account, or per person where there is no account.
ALTER TABLE buyer_cart_items DROP CONSTRAINT IF EXISTS buyer_cart_items_pkey;
CREATE UNIQUE INDEX IF NOT EXISTS buyer_cart_items_account_idx
  ON buyer_cart_items (buyer_id, dataset_ref) WHERE buyer_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS buyer_cart_items_person_idx
  ON buyer_cart_items (member_id, dataset_ref) WHERE buyer_id IS NULL;

CREATE INDEX IF NOT EXISTS buyer_cart_requests_buyer_idx
  ON buyer_cart_requests (buyer_id, created_at DESC);
