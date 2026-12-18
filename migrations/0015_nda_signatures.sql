-- The mutual NDA each person signs before the sample room opens to them.
--
-- A row is the signed agreement: `agreement` holds the whole text they were
-- shown with their details filled in, so later wording never changes what was
-- signed. One per person per version. Rows are kept when someone is taken off
-- an account, and a member who signed cannot be deleted from under theirs.

CREATE TABLE IF NOT EXISTS buyer_nda_signatures (
  id BIGSERIAL PRIMARY KEY,
  member_id BIGINT NOT NULL REFERENCES buyer_members(id),
  buyer_id BIGINT REFERENCES buyers(id) ON DELETE SET NULL,
  version TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT NOT NULL,
  name TEXT NOT NULL,
  title TEXT NOT NULL,
  address TEXT NOT NULL,
  agreement TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (member_id, version)
);
