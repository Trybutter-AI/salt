-- Accounts whose company signed an NDA with Butter outside the marketplace.
-- Everyone on such an account opens the sample room without signing there. It
-- is kept apart from `buyer_nda_signatures`, which holds only what a person
-- signed here. Delete the row and the account signs like any other.

CREATE TABLE IF NOT EXISTS buyer_nda_on_file (
  buyer_id BIGINT PRIMARY KEY REFERENCES buyers(id),
  note TEXT NOT NULL,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO buyer_nda_on_file (buyer_id, note)
SELECT id, 'NDA already signed with Butter, per Jia, 2026-12-21' FROM buyers WHERE name = 'Simovian Intelligence'
ON CONFLICT DO NOTHING;
