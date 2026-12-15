-- A payment method a buyer account has saved with Stripe, and the invoice
-- Stripe raised for each amount charged to it.
--
-- The card or bank account itself stays with Stripe. What is kept here is
-- Stripe's name for the customer and for the method, and a few words to show
-- which one it is ("Visa ending 4242"). It belongs to the account, like its
-- delivery details: an owner or admin saves or removes it.
ALTER TABLE buyers
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS stripe_payment_method TEXT,
  ADD COLUMN IF NOT EXISTS payment_method_label TEXT,
  ADD COLUMN IF NOT EXISTS payment_method_saved_by BIGINT REFERENCES buyer_members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_method_saved_at TIMESTAMPTZ;

-- One Stripe invoice per row charged to the saved method. `invoice_url` is
-- Stripe's own page for it, where an invoice whose charge failed can be paid
-- by hand; `charge_error` is why the last charge did not go through.
ALTER TABLE buyer_payments
  ADD COLUMN IF NOT EXISTS stripe_invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS invoice_url TEXT,
  ADD COLUMN IF NOT EXISTS charge_error TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS buyer_payments_invoice_idx ON buyer_payments (stripe_invoice_id) WHERE stripe_invoice_id IS NOT NULL;
