-- A buyer is an account; the people on it are its members, each with a role.
--
-- 0005 called a person an "invite" and gave everyone on an account the same
-- reach: any of them could replace the keys Butter delivers with, and only
-- Butter could add or remove a colleague. The seller app has had the other
-- shape from the start, a workspace and its members with owner, admin and
-- member, so this app takes the same one: `buyers` is the account,
-- `buyer_members` the people on it.
--
-- Each rename is guarded, so the file can be run again over its own result.

DO $$
BEGIN
  IF to_regclass('buyer_members') IS NULL THEN
    ALTER TABLE buyer_invites RENAME TO buyer_members;
    ALTER SEQUENCE IF EXISTS buyer_invites_id_seq RENAME TO buyer_members_id_seq;
    ALTER INDEX IF EXISTS buyer_invites_pkey RENAME TO buyer_members_pkey;
    ALTER INDEX IF EXISTS buyer_invites_email_idx RENAME TO buyer_members_email_idx;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'buyer_sessions' AND column_name = 'member_id'
  ) THEN
    ALTER TABLE buyer_sessions RENAME COLUMN invite_id TO member_id;
    ALTER INDEX IF EXISTS buyer_sessions_invite_id_idx RENAME TO buyer_sessions_member_id_idx;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'buyer_cart_items' AND column_name = 'member_id'
  ) THEN
    ALTER TABLE buyer_cart_items RENAME COLUMN invite_id TO member_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'buyer_cart_requests' AND column_name = 'member_id'
  ) THEN
    ALTER TABLE buyer_cart_requests RENAME COLUMN invite_id TO member_id;
    ALTER INDEX IF EXISTS buyer_cart_requests_invite_idx RENAME TO buyer_cart_requests_member_idx;
  END IF;
END $$;

-- What a member may do on the account. An owner changes roles and removes
-- anyone; an admin adds and removes members; both change the delivery
-- details. A member reads. The rules themselves are in `lib/buyer-roles.mjs`.
-- Someone Butter added with no account yet has nothing a role would govern.
ALTER TABLE buyer_members ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'member';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'buyer_members_role_check') THEN
    ALTER TABLE buyer_members
      ADD CONSTRAINT buyer_members_role_check CHECK (role IN ('owner', 'admin', 'member'));
  END IF;
END $$;

-- The member who added this one, when it was a colleague and not Butter.
ALTER TABLE buyer_members
  ADD COLUMN IF NOT EXISTS added_by BIGINT REFERENCES buyer_members(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS buyer_members_buyer_idx ON buyer_members (buyer_id);

-- An account with people on it and no owner could never add anyone. The
-- first person Butter put on each such account becomes its owner; Butter can
-- name another through the operator route.
UPDATE buyer_members m SET role = 'owner'
WHERE m.id IN (
    SELECT DISTINCT ON (buyer_id) id FROM buyer_members
    WHERE buyer_id IS NOT NULL AND revoked_at IS NULL
    ORDER BY buyer_id, invited_at, id
  )
  AND NOT EXISTS (
    SELECT 1 FROM buyer_members o
    WHERE o.buyer_id = m.buyer_id AND o.role = 'owner' AND o.revoked_at IS NULL
  );
