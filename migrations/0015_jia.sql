-- Jia, the assistant Butter's own people loop into pricing conversations
-- (lib/jia.ts). Someone at Butter forwards a thread with a buyer or seller to
-- Jia by email or WhatsApp; Jia records each price named in it and proposes
-- orders and sample rooms, which that person confirms.

-- Every message to Jia and every answer it gave, so a thread can be read back.
-- `sender` is the person at Butter: an email address or a phone number.
CREATE TABLE IF NOT EXISTS jia_messages (
  id BIGSERIAL PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  sender TEXT NOT NULL,
  thread TEXT NOT NULL DEFAULT '',
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  -- The provider's id for a message received, so one delivered twice is answered once.
  external_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS jia_messages_external_idx
  ON jia_messages (channel, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS jia_messages_thread_idx ON jia_messages (channel, sender, thread, id);

-- The price book: what a buyer said it would pay (bid) or a seller said it
-- would take (ask), for footage already recorded (shelf) or still to be
-- recorded (wild). A party is named as it was in the conversation and need
-- not have an account.
CREATE TABLE IF NOT EXISTS jia_prices (
  id BIGSERIAL PRIMARY KEY,
  message_id BIGINT REFERENCES jia_messages(id) ON DELETE SET NULL,
  party TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  side TEXT NOT NULL CHECK (side IN ('bid', 'ask')),
  kind TEXT NOT NULL CHECK (kind IN ('wild', 'shelf')),
  scenes TEXT[] NOT NULL DEFAULT '{}',
  regions TEXT[] NOT NULL DEFAULT '{}',
  rigs TEXT[] NOT NULL DEFAULT '{}',
  hours NUMERIC(10, 1) CHECK (hours > 0),
  cents_per_hour INTEGER NOT NULL CHECK (cents_per_hour > 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS jia_prices_created_idx ON jia_prices (created_at DESC);

-- What Jia proposed and is waiting on: an order to place for a buyer, or a
-- sample room to prepare. Nothing is done until the person who wrote to Jia
-- says yes; `outcome` then says what happened.
CREATE TABLE IF NOT EXISTS jia_proposals (
  id BIGSERIAL PRIMARY KEY,
  sender TEXT NOT NULL,
  message_id BIGINT REFERENCES jia_messages(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('order', 'sample_room')),
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'dropped', 'failed')),
  outcome TEXT NOT NULL DEFAULT '',
  order_id BIGINT REFERENCES buyer_orders(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS jia_proposals_open_idx ON jia_proposals (sender, id) WHERE status = 'open';
