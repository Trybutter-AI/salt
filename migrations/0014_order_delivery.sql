-- Where one order's footage is delivered, when that is not where the
-- account's goes (buyer_delivery_endpoints). Same shape, same sealing: the
-- place is kept as typed, the keys are sealed and never sent to a browser.
-- An order with no row here uses the account's destination.
CREATE TABLE IF NOT EXISTS buyer_order_delivery_endpoints (
  order_id BIGINT PRIMARY KEY REFERENCES buyer_orders(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('s3', 'azure_blob')),
  settings JSONB NOT NULL,
  secret_sealed TEXT NOT NULL,
  updated_by BIGINT REFERENCES buyer_members(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
