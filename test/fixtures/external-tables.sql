-- Tables this app reads but does not own.
--
-- `providers`, `provider_sessions`, `listings`, and the footage tables below
-- (`organizations`, `sites`, `assignments`, `data_episodes`, `data_files`,
-- `asset_consents`) are created and migrated by the seller app against the
-- same database. This file is not their definition — it is the subset of
-- their shape this app actually depends on, so the tests have something to
-- read and the dependency is written down somewhere rather than being
-- implicit.
--
-- `providers.email` is nullable on purpose: the seller app signs collectors
-- in by phone number alone, and Apple withholds the address often enough that
-- those accounts are real too. Assuming otherwise is what took the index down.

CREATE TABLE IF NOT EXISTS providers (
  id BIGSERIAL PRIMARY KEY,
  email TEXT,
  phone TEXT,
  apple_id TEXT,
  provider_type TEXT NOT NULL CHECK (provider_type IN ('individual', 'expert')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provider_sessions (
  id BIGSERIAL PRIMARY KEY,
  provider_id BIGINT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS listings (
  id BIGSERIAL PRIMARY KEY,
  provider_id BIGINT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  summary TEXT NOT NULL,
  asking_price_cents INTEGER NOT NULL,
  parameters JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (
    status IN ('pending_review', 'approved', 'rejected')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Footage, as the buyer portal reads it ──
--
-- The chain is buyer → assignment → episode → file. An assignment names the
-- work and the site it was done at and points at the buyer it collects for;
-- an episode is one recording session answering that assignment; a file is
-- one of the several the session produced (video, motion, pose, manifest).
--
-- `assignments.buyer_id` is the whole link, and it is nullable in the seller
-- app: null means the workspace recorded it on its own account to list
-- later, so it belongs to no buyer and the portal must never show it.

CREATE TABLE IF NOT EXISTS organizations (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sites (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  site_code TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  site_category TEXT,
  venue_type TEXT,
  address TEXT,
  city TEXT,
  state_or_province TEXT,
  country TEXT,
  business_legal_name TEXT,
  headcount INTEGER,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assignments (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  buyer_id BIGINT REFERENCES buyers(id) ON DELETE SET NULL,
  site_id BIGINT REFERENCES sites(id) ON DELETE SET NULL,
  task TEXT NOT NULL,
  spec TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 0,
  video BOOLEAN NOT NULL DEFAULT true,
  sound BOOLEAN NOT NULL DEFAULT false,
  location TEXT,
  due_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ,
  -- The work order the assignment was written from. No foreign key here only
  -- because `contracts` is further down this file; the seller app has one.
  contract_id BIGINT
);

CREATE TABLE IF NOT EXISTS data_episodes (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  assignment_id BIGINT REFERENCES assignments(id) ON DELETE SET NULL,
  capture_id TEXT NOT NULL,
  recorded_at TIMESTAMPTZ,
  -- Set when the workspace has checked the recording and staged it to send.
  ready_for_delivery_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, capture_id)
);

-- `scan_status` is the malware sweep's verdict. A file is `pending` until
-- something has looked at it, and the portal hands out bytes for 'clean'
-- and nothing else.
CREATE TABLE IF NOT EXISTS data_files (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT REFERENCES organizations(id) ON DELETE CASCADE,
  episode_id BIGINT REFERENCES data_episodes(id) ON DELETE SET NULL,
  assignment_id BIGINT REFERENCES assignments(id) ON DELETE SET NULL,
  object_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  content_type TEXT,
  duration_seconds INTEGER,
  modalities TEXT[] NOT NULL DEFAULT '{}',
  recorded_at TIMESTAMPTZ,
  scan_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    scan_status IN ('pending', 'clean', 'infected', 'skipped', 'failed')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS asset_consents (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  asset_id BIGINT NOT NULL UNIQUE REFERENCES data_files(id) ON DELETE CASCADE,
  episode_id BIGINT REFERENCES data_episodes(id) ON DELETE CASCADE,
  regime TEXT NOT NULL DEFAULT 'review',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'awaiting_signatures', 'complete', 'blocked')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The sample room. Butter fills both through the seller app's operator route;
-- this app reads them for signed-in buyers. A file counts once `uploaded_at`
-- is set, and `removed_at` takes a dataset or a file out.
CREATE TABLE IF NOT EXISTS sample_room_datasets (
  id BIGSERIAL PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  field TEXT NOT NULL,
  source TEXT NOT NULL,
  on_hand TEXT NOT NULL DEFAULT '',
  geography TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  removed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sample_room_items (
  id BIGSERIAL PRIMARY KEY,
  dataset_id BIGINT REFERENCES sample_room_datasets(id),
  title TEXT NOT NULL,
  source TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('video', 'audio', 'image')),
  object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes BIGINT,
  position INTEGER NOT NULL DEFAULT 0,
  length_seconds INTEGER,
  uploaded_at TIMESTAMPTZ,
  removed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A buyer's SOWs and licenses: one row for each pairing of a buyer with a
-- workspace that sells to it. Open until `archived_at` is set. A row with
-- `parent_contract_id` is an order a workspace passed down to another, and is
-- never shown to the buyer. `rate_cents_per_hour` is what Butter pays the
-- workspace, written down here so a test can prove no query reads it.
CREATE TABLE IF NOT EXISTS contracts (
  id BIGSERIAL PRIMARY KEY,
  buyer_id BIGINT NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT,
  license TEXT NOT NULL DEFAULT 'full' CHECK (license IN ('listing', 'full', 'exclusive', 'assignment')),
  agreement_url TEXT,
  signed_on DATE,
  ends_on DATE,
  total_hours NUMERIC(10,1),
  notes TEXT,
  rate_cents_per_hour INTEGER,
  parent_contract_id BIGINT REFERENCES contracts(id) ON DELETE CASCADE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contract_listings (
  contract_id BIGINT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  listing_id BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  PRIMARY KEY (contract_id, listing_id)
);

-- Deliveries, as a work order's progress reads them. A `buyer_deliveries` row
-- is one batch sent to a buyer's store, `done` once all of it has landed, and
-- `buyer_delivery_episodes` is the recordings it carried, each with the
-- length it had when it went, which outlives the files.
CREATE TABLE IF NOT EXISTS buyer_deliveries (
  id BIGSERIAL PRIMARY KEY,
  partner TEXT NOT NULL,
  date_folder TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('checking', 'sent', 'done', 'failed', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS buyer_delivery_episodes (
  delivery_id BIGINT NOT NULL REFERENCES buyer_deliveries(id) ON DELETE CASCADE,
  episode_id BIGINT NOT NULL REFERENCES data_episodes(id) ON DELETE CASCADE,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  assignment_id BIGINT REFERENCES assignments(id) ON DELETE SET NULL,
  duration_seconds INTEGER,
  PRIMARY KEY (delivery_id, episode_id)
);

-- The market, in the seller app: a workspace's ask, the SOW invite a match
-- sends it, and the match itself (written by the Butter Market service).
CREATE TABLE IF NOT EXISTS sow_invites (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL,
  buyer_order_id BIGINT,
  contract_id BIGINT,
  status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE IF NOT EXISTS market_settings (
  fee_bps INTEGER NOT NULL DEFAULT 2000,
  min_fee_cents_per_hour INTEGER NOT NULL DEFAULT 0
);
INSERT INTO market_settings DEFAULT VALUES;
CREATE TABLE IF NOT EXISTS market_asks (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL,
  listing_id BIGINT,
  scenes TEXT[] NOT NULL,
  region TEXT NOT NULL,
  rigs TEXT[] NOT NULL,
  hours NUMERIC(10, 1) NOT NULL,
  ask_cents_per_hour INTEGER NOT NULL,
  timeframe TEXT NOT NULL DEFAULT 'months',
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE TABLE IF NOT EXISTS market_matches (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL,
  ask_id BIGINT NOT NULL,
  invite_id BIGINT NOT NULL UNIQUE,
  hours NUMERIC(10, 1) NOT NULL,
  bid_cents_per_hour INTEGER NOT NULL,
  ask_cents_per_hour INTEGER NOT NULL,
  buyer_cents_per_hour INTEGER
);
