# butter-marketplace

## Data request form

`/data-request` is the form on trybutter.ai/data-request, and "Ask about this"
on a card opens it filled in. The browser posts it to the seller app's
`POST /api/data-requests` on `NEXT_PUBLIC_APP_URL`, so requests from both sites
are checked, limited, stored and emailed in one place. Nothing here writes them.
The seller app accepts that post only from its `NEXT_PUBLIC_MARKETPLACE_URL`.

`lib/data-request-fields.ts` is a copy of the seller app's file of the same
name. Change the two together.

## Buyer app

A signed-in buyer gets five sections under one row of tabs
(`app/(buyer)/layout.tsx`): the sample room, the cart, SOWs and licenses,
delivery, and people. Signed out, each goes to the sign-in form and back.

### Buyer accounts

A buyer is an account: a `buyers` row, shared with the seller app. The
people on it are its members (`buyer_members`), a work email each with a
role. Nobody signs up. Butter adds the first members, an account's owners and
admins add their colleagues, and a member signs in by proving they own their
address: Google, or a six digit code emailed to it. There
are no passwords. `/signup` is a request for access and creates nothing a
person can sign in with.

The form answers the same way for an address that is not a member and sends
it nothing, so it cannot be used to find out who is one. Removing a member
ends their sessions at once, because every page load checks again.

The cart, SOWs, licenses, delivery details and assignments belong to the
account, so every member of it sees the same ones. Butter may add someone
with no account yet, a prospect: they see the sample room and a cart of their
own, which joins the account's when they are put on one.

A member is an owner, an admin or a member, the same three a workspace has in
the seller app. `lib/buyer-roles.mjs` holds the rules:

| | Owner | Admin | Member |
|---|---|---|---|
| Sample room, cart, SOWs and licenses | yes | yes | yes |
| See delivery details and who is on the account | yes | yes | yes |
| Change delivery details | yes | yes | no |
| Add a colleague | any role | as a member | no |
| Remove a colleague | anyone | members | no |
| Change a role | yes | no | no |

Nobody removes themself or changes their own role, so an account always keeps
an owner. `/people` lists the account and `/people/add` adds to it. A
colleague is added at the adder's own email domain and is not emailed; anyone
else is Butter's to add.

Butter changes members through `POST /api/admin/buyer-members` with
`ADMIN_TOKEN` as a bearer:

    { "add": "ana@acme.com", "company": "Acme Robotics", "role": "owner", "name": "Ana Diaz" }
    { "remove": "ana@acme.com" }

`company` is a buyer as Butter App names it, and is left out for a prospect.
`role` is a member when left out. Sent again for someone already there, `add`
changes what it names. `GET` lists every member and the carts buyers have
sent.

Google sign-in needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, with
`<site>/auth/google/callback` added to the client's redirect addresses. Codes
are emailed through Resend (`RESEND_API_KEY`) from the address the seller
app's email comes from, and are signed with `BUYER_SECRETS_KEY`; nothing
stores them. Google is left off the form when it is not set up.

### Sample room and cart

`/samples` is a catalog of datasets Butter can supply, each with a few
sample files. Nothing public links to it and it is not in the sitemap: a
buyer is given the address, and signed in it is the first tab. Who a dataset
comes from is not shown, and is not read from the database. The seller app owns `sample_room_datasets`, `sample_room_items`
and the files, which sit under `sample-room/` in the original bucket. Butter
adds datasets and uploads samples through that app's operator route
(`POST /api/admin/sample-room`); this app reads. `lib/sample-room.ts` holds
every query, and each one leaves out anything removed and any file whose upload
never arrived.

`/samples/media/[id]` checks the session and redirects to a bucket link
signed for an hour. The buyer's email is drawn over pictures and video, so a
screenshot says whose account it came from.

A dataset can be added to the cart from its page. `/cart` lists what was
picked and sends it to Butter with a note: that records the request
(`buyer_cart_requests`) and empties the cart. Nothing is bought or priced
here, and nothing is emailed; Butter reads requests from the operator route.

### SOWs and licenses

`/licenses` lists the company's open rows in the seller app's `contracts`
table: what the agreement is, its legal type, when it was signed and ends, the
hours it asks for, and the agreement document. `lib/licenses.ts` leaves out
which workspace is on the other side, what Butter pays that workspace, the
workspace's notes, and orders a workspace passed down to another.

### Delivery

`/delivery` is where a company says where its data goes: an S3 bucket
(Amazon's or compatible) or an Azure Blob container, the two kinds Butter's
delivery service writes to, and the keys to write there. The keys are sealed
with `BUYER_SECRETS_KEY` (AES-256-GCM, `lib/secret-box.mjs`) before they are
stored and are never sent back to a browser. With no key set the page says
details cannot be saved.

Saving does not start or change a delivery: the delivery service does not read
this table. Whoever sets a delivery up reads the details with

    node scripts/read-delivery.mjs "Acme Robotics"

### Assignments

Switched off for now: the tab is gone and `/portal` addresses go to the
sample room (`next.config.ts`), because the page reads a `sites` column the
live database does not have. The pages and queries are kept as they were.

`/portal` lists every assignment collecting for the company, the site each is
recorded at, and the footage that has landed so far.

`assignments.buyer_id` is the whole link, and the chain from there is one step
at a time — buyer → assignment → episode (one recording session) → file (the
video, its motion and pose logs, the manifest). `lib/footage.ts` holds every
query, and puts `a.buyer_id = ...` in each one, so a page that forgets cannot
leak. An assignment with a null `buyer_id` was recorded on the workspace's own
account to list later and belongs to no buyer.

Two rules sit in front of the bucket, both in `getBuyerFootageObject`:

- the file has to hang off an assignment collecting for this buyer, and
- the seller app's malware sweep has to have passed it (`scan_status` is
  `clean`). Anything else is reported as missing, so a file still being
  checked and another buyer's recording look the same from outside.

`/portal/footage/[fileId]` redirects to a bucket URL signed for fifteen
minutes rather than proxying the bytes: a recording runs to gigabytes, and a
proxy would hold a connection open for the length of the video and break
seeking. The signed URL never reaches the HTML, so what is in the markup is a
path that re-checks the session on every hit.

## Database

This app owns `buyer_interest`, `buyer_members`, `buyer_sessions`,
`buyer_cart_items`, `buyer_cart_requests` and `buyer_delivery_endpoints`, and
shares `buyers` with the seller app.
It also reads `providers`, `provider_sessions`, `listings`, the sample room's
`sample_room_datasets` and `sample_room_items`, `contracts` and
`contract_listings`, and the footage
tables (`organizations`, `sites`, `assignments`, `data_episodes`,
`data_files`, `asset_consents`), which belong to the seller app and share the
same Postgres; that app creates and migrates them, and nothing here writes to
them. `test/fixtures/external-tables.sql` writes down the subset this app
depends on, so the dependency is recorded rather than implicit.

`buyers` is the one table both apps hold columns in. A buyer is one company to
each of them, so there is one row per company. The seller app adds `name`,
`code` and `next_kit_number` and points assignments and contracts at the row.
The login columns this app once added (`password_hash`, `username`) are still
there and nothing reads them.

Schema changes go in `migrations/` as numbered `.sql` files. `npm run migrate`
applies the ones that have not run yet, recording each in `schema_migrations`
and holding an advisory lock so two instances deploying together queue instead
of racing. Railway runs it as the pre-deploy command (`railway.json`), so a
migration that fails fails the deploy and the running version keeps serving.

Nothing creates or alters anything at request time, and a test enforces that.
It used to: an `ensureSchema()` ran on every render of the index, which is how
a `NOT NULL` violation became a public 500 rather than a red deploy.

## Tests

`npm test` applies the migrations to a throwaway database, checks the app's
queries still run against the result, and checks no DDL has crept back into
the request path.

It needs a real Postgres, and it drops the public schema between cases, so it
refuses any `DATABASE_URL` whose database is not named like a test one:

```sh
createdb salt_test
DATABASE_URL=postgresql://localhost:5432/salt_test npm test
```

CI runs the same thing against a throwaway Postgres on every pull request,
along with `tsc --noEmit` and a production build.

The portal's queries are written out in the test rather than imported —
`lib/footage.ts` pulls in `server-only`, which Next resolves through its
bundler and plain Node cannot load. They mirror that file, so change both
together or the test stops proving anything about the real query.

## Footage storage

The five `S3_*` variables in `.env.example` are read access to the bucket the
seller app uploads to. A read-only key is enough; nothing here writes. Left
blank, the portal still lists everything that was collected and the players
and download links say footage can't be opened — which is what local
development looks like.

Footage recorded in Europe, Africa and the Middle East is kept in a second,
EU bucket, read with the five `S3_EU_*` variables. A file whose key starts with
`emea/` is read from there and every other file from the original bucket, the
seller app's rule (`lib/storage-target.mjs`). With `S3_EU_*` blank, only those
files say they can't be opened.
