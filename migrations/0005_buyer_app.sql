-- The buyer app: who may sign in, what they put in their cart, and where
-- their deliveries go.
--
-- Sign-in is by invitation. Butter keeps a list of work emails, and an
-- address on it signs in by proving it owns that address, through Google or a
-- code sent to it. There are no passwords any more: `buyers.password_hash`
-- and `buyers.username` stay where they are and nothing reads them.
--
-- A person is an invite; a company is a `buyers` row, shared with the seller
-- app. An invite may point at a company. What belongs to the person (the
-- cart) hangs off the invite, and what belongs to the company (its SOWs and
-- licenses, its delivery details) hangs off the buyer, so everyone invited
-- from one company sees the same ones. An invite with no company can look at
-- samples and has nothing else yet.

CREATE TABLE IF NOT EXISTS buyer_invites (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT,
  buyer_id BIGINT REFERENCES buyers(id) ON DELETE SET NULL,
  note TEXT,
  invited_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Set to take an address off the list. Every page load checks it, so
  -- access ends at once and the row stays as the record of who was invited.
  revoked_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS buyer_invites_email_idx ON buyer_invites (lower(email));

-- A session belongs to the invited person. Sessions from the password days
-- have no invite and stop matching; nothing is deleted here.
ALTER TABLE buyer_sessions
  ADD COLUMN IF NOT EXISTS invite_id BIGINT REFERENCES buyer_invites(id) ON DELETE CASCADE;
ALTER TABLE buyer_sessions ALTER COLUMN buyer_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS buyer_sessions_invite_id_idx ON buyer_sessions (invite_id);

-- The sample room's datasets belong to the seller app, so a cart line holds
-- the dataset's ref rather than a foreign key into a table this app does not
-- migrate. A ref that has left the catalog simply stops being listed.
CREATE TABLE IF NOT EXISTS buyer_cart_items (
  invite_id BIGINT NOT NULL REFERENCES buyer_invites(id) ON DELETE CASCADE,
  dataset_ref TEXT NOT NULL,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (invite_id, dataset_ref)
);

-- A cart sent to Butter: which datasets, and anything the buyer wrote.
CREATE TABLE IF NOT EXISTS buyer_cart_requests (
  id BIGSERIAL PRIMARY KEY,
  invite_id BIGINT NOT NULL REFERENCES buyer_invites(id) ON DELETE CASCADE,
  dataset_refs TEXT[] NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS buyer_cart_requests_invite_idx
  ON buyer_cart_requests (invite_id, created_at DESC);

-- Where a company receives its data. One per company. `settings` is what is
-- safe to show back (bucket, region, container); the keys are in
-- `secret_sealed`, encrypted with a key this database never holds, and are
-- never sent to a browser.
CREATE TABLE IF NOT EXISTS buyer_delivery_endpoints (
  buyer_id BIGINT PRIMARY KEY REFERENCES buyers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('s3', 'azure_blob')),
  settings JSONB NOT NULL,
  secret_sealed TEXT NOT NULL,
  updated_by BIGINT REFERENCES buyer_invites(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
