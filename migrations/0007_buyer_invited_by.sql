-- A buyer can now invite a colleague to their company's account from the
-- Settings page. This records who did, so Butter can tell an address it put
-- on the list from one a buyer added. Null means Butter invited them.

ALTER TABLE buyer_invites
  ADD COLUMN IF NOT EXISTS invited_by BIGINT REFERENCES buyer_invites(id) ON DELETE SET NULL;
