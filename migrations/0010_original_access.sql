-- Which accounts may download a sample dataset's files as they are stored,
-- with no stamp. Off for everyone until Butter turns it on, one account and
-- one dataset at a time. A row here is the whole permission: delete it and
-- the account is back to stamped copies only.

CREATE TABLE IF NOT EXISTS buyer_original_access (
  buyer_id BIGINT NOT NULL REFERENCES buyers(id),
  dataset_ref TEXT NOT NULL,
  note TEXT,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (buyer_id, dataset_ref)
);
