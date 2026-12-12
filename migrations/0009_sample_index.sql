-- The data index: one searchable entry for every dataset in the sample room
-- and one for every sample file under it, which the Get started chat
-- retrieves from.
--
-- The sample room's own tables belong to the seller app, so this app cannot
-- put a search column or an index on them. It keeps its own copy of the
-- words instead, with the index on that. The copy is rebuilt from the sample
-- room whenever the two differ (lib/sample-index.mjs); nothing is typed into
-- it by hand.
--
-- An entry holds only what a buyer is shown. Who a dataset comes from is
-- never copied here, so it can never be retrieved.

CREATE TABLE IF NOT EXISTS sample_index (
  id BIGSERIAL PRIMARY KEY,
  dataset_ref TEXT NOT NULL,
  -- The sample file this entry is for; null on the dataset's own entry.
  item_id BIGINT,
  kind TEXT NOT NULL CHECK (kind IN ('dataset', 'sample')),
  title TEXT NOT NULL,
  -- The passage handed to the model when this entry is retrieved.
  body TEXT NOT NULL,
  terms tsvector NOT NULL
);

CREATE INDEX IF NOT EXISTS sample_index_terms_idx ON sample_index USING gin (terms);
CREATE INDEX IF NOT EXISTS sample_index_dataset_idx ON sample_index (dataset_ref);

-- What the sample room looked like when the index was last built. One row.
CREATE TABLE IF NOT EXISTS sample_index_state (
  only_row BOOLEAN PRIMARY KEY DEFAULT true CHECK (only_row),
  fingerprint TEXT NOT NULL,
  entries INTEGER NOT NULL,
  built_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
