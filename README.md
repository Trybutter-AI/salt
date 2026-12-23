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

Signed out, the site is the public one: the curated cards on `/` and the
request form. Signed in, `/` goes to `/start`, and the sections sit down the
left (`app/(buyer)/layout.tsx`): Get started, the sample room, work orders,
SOWs and licenses, delivery and settings. Signed out, each goes to the sign-in form and back.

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
an owner. `/settings` lists the account and `/people/add` adds to it. A
colleague is added at the adder's own email domain and is not emailed; anyone
else is Butter's to add.

Butter changes members through `POST /api/admin/buyer-members` with
`ADMIN_TOKEN` as a bearer:

    { "add": "ana@acme.com", "company": "Acme Robotics", "role": "owner", "name": "Ana Diaz" }
    { "remove": "ana@acme.com" }
    { "save": { "company": "Acme Robotics", "field": "health" } }

`company` is a buyer as Butter App names it, and is left out for a prospect.
`role` is a member when left out. Sent again for someone already there, `add`
changes what it names. `save` puts datasets in the account's Sample room for
them: every dataset whose field contains the word. `email` in place of
`company` names the account by one of its members, or a person who has no
account yet, and `refs` in place of `field` is a list of datasets. Saving
twice changes nothing. `GET` lists every member and the carts buyers have
sent.

Google sign-in needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, with
`<site>/auth/google/callback` added to the client's redirect addresses. Codes
are emailed through Resend (`RESEND_API_KEY`) from the address the seller
app's email comes from, and are signed with `BUYER_SECRETS_KEY`; nothing
stores them. Google is left off the form when it is not set up.

### Get started

`/start` is the signed-in home: a chat. The buyer says what data they need,
and Claude searches the data index, shows the datasets that fit as rows under
its reply, each with a Save button and its samples one click in, and says
what the next step is: save, request, agree a SOW, set up delivery, pay.
Nothing public links to it and it is not in the sitemap.

The loop is `lib/agent.ts`, run inside the request on the Messages API
(`ANTHROPIC_API_KEY`, model `claude-opus-5-5`). Claude has two tools
for the data.
`search_data` is `searchIndex`. `show_datasets` names the results to draw,
and only a dataset a search in the same turn returned can be shown, so a
reply cannot carry one that does not exist. The prompt tells it to state
only what a search returned, never to quote a price, and never to name a
source; the last of those it could not do anyway, since sources are not read.
It is also told where the buyer stands (how many saved, whether a delivery
destination is set, payments due) so it can say what comes next.

`search_market` is a third: the open market by scene, country, region, rig and
price (`lib/market-search.mjs`), read live from the book the Market page shows.
The names it searches are the ones on the lines, so a country or scene an order
types in is found with nothing to add. The seller app has the same search as
`GET /api/v1/workspaces/{id}/market`. Someone with no company account, let in
for the sample room only, has neither this tool nor the Market page.

The conversation is kept in the browser tab and sent whole with each
question, as text; who is asking comes from the session. With no
`ANTHROPIC_API_KEY` the chat still answers, by searching for the buyer's own
words in the index and on the market, and showing what matched.

The data index is `sample_index`: one entry for every dataset in the sample
room and one for every sample file under it, each holding the passage Claude
is given and the search terms, with a GIN index on those. The sample room's
own tables (`sample_room_datasets`, `sample_room_items`, files under
`sample-room/` in the original bucket) belong to the seller app, where Butter
adds datasets through the operator route (`POST /api/admin/sample-room`), so
this app keeps its own copy of the words rather than index tables it does not
migrate. `lib/sample-index.mjs` compares the two before a search, at most
every thirty seconds, and rebuilds the index in one transaction when the
sample room has changed.

`searchIndex` in `lib/search.ts` retrieves entries for a query, gathers them
into datasets, ranks a dataset by its own entry and its samples' together,
and hands back the passages that matched; that is what Claude reads before it
answers. Any of the words can match and more matches rank higher. Retrieval
is by words (Postgres full-text, prefix terms), not by meaning: Claude closes
some of the gap by searching with synonyms. Meaning-based retrieval would
need an embeddings provider and pgvector, and `searchIndex` is the one
function to change for it.

Who a dataset comes from is not shown, not read, and never copied into the
index, so typing a source's name retrieves nothing. Nothing removed is
indexed, and no file whose upload never arrived.

`/samples/[ref]` is one dataset and its samples. `/samples/media/[id]` checks the session. A picture is never sent as it is
stored: the server reads the original, stamps a copy with "BUTTER" and the
buyer's email across the whole picture (`lib/watermark.mjs`), and sends the
copy, so a saved file or a crop still says whose account it came from. The
original stays in the bucket, untouched. `?download=1` sends the stamped copy
as a file, and `/samples/[ref]/pdf` is a dataset's pictures as one stamped
PDF, a page each. If a picture cannot be stamped, nothing is sent. Audio and
video are a redirect to a bucket link signed for an hour and carry no stamp
in the file; video has the buyer's email drawn over it on the page.

An account can be allowed a dataset's files as they are stored, with no
stamp (`buyer_original_access`, off for everyone by default). Its members
then see **Download originals** on that dataset, a zip of every file
(`/samples/[ref]/originals`), and **Original** on an enlarged picture.
Butter turns it on through `POST /api/admin/buyer-members` with
`{ "originals": { "company": "...", "refs": ["BTR-001"] } }`, and off again
with `"revoke": true`. What the room shows stays stamped either way.

A dataset with a row in `sample_room_recordings` also offers one full
recording, every file it came with, as a .tar (`/samples/[ref]/recording`), to
the same accounts. `scripts/pack-recording.mjs` makes the .tar in the bucket.

An account in `buyer_nda_on_file` signed an NDA with Butter elsewhere, so its
members open the sample room without signing there.

### Sample room

`/samples` is the buyer's own room: the datasets they kept with the Save
button in the chat or on a dataset's page. The list belongs to the account,
so everyone on it sees and sends the same one; someone with no account yet
has a list of their own. Samples are shown stamped with the viewer's address;
**Request** asks Butter for a clean copy. It sits on each row of the room and on
a sample's own page (where it also saves the sample), and a button under the
list asks for every saved sample at once. A request is a row in
`buyer_cart_requests` naming the samples, and leaves the room as it is. A
sample asked for once shows "Requested" and is not asked for again. Nothing is bought or priced there, and nothing is
emailed; Butter reads requests from the operator route. The tables are still
named for the cart this used to be. Footage collected for the buyer's company
is not listed here; `/samples/footage/[fileId]` is only the gate in front of
the bucket, described under Assignments.

### In the wild orders

`/orders` is where an account commissions in the wild data: footage recorded
for it by working people in real workplaces. The app calls these **In the
wild orders**; Butter App's side of the same thing is a work order.

An order is placed in the Get started chat, on cards the agent brings up one
step at a time (`ORDER_STEPS` in `lib/order-terms.mjs`, drawn by
`OrderCards`):

1. Scenes: a card for each kind of workplace, each with its own animation,
   and a card to type one the list does not have. Any number can be picked.
2. Where: broad regions, any number, none meaning anywhere. No countries.
3. Hardware rig: the rigs Butter fields (UMI, Stereo, Stereo with SLAM) or
   the buyer's own, which brings up a card to describe it.
4. Rights: Exclusive, Non-exclusive, or both. Exclusive alone is exclusive
   only. `licenses` keeps what was picked; `license` is the one type the
   order is filed under, the looser of them.
5. Hours: a few amounts as cards, or another.
6. Needed by: no deadline, one, three or six months, or another day.
7. Bid: what the account bids per delivered hour, typed in US$, before
   Butter's fee. No prices are offered. The chat says the bid back with what
   it comes to with the fee, and the review card lists the bid, the fee and
   what the buyer pays. The order's price (`rate_cents_per_hour`) is the bid
   and the fee on top: the most the account pays per delivered hour.
8. Tasks and notes, which can be left empty.

Cards are only picked, never typed in. While a card is up the chat box
stops being the chat: it takes the answer the cards do not have (another
scene, the buyer's own rig, another amount or day, the bid, the notes;
`stepTyped`), it is shut on a card with nothing to type, and its button is
**Next**. The last card reads the order back and the button is **Send**.
Each question and its answer stay in the chat as turns, the question on the
left and the answer on the right, so the conversation is the record of the
order as it was taken.

The steps and their choices are fixed; the agent only decides when they come
up. It has one tool for that (`lib/agent.ts`): `start_wild_order` brings up
the first card, with anything the buyer already said ticked. No turn reaches
the agent while an order is open. **New order** on `/orders` opens the chat
with the first card already up (`/start?order=new`). With no
`ANTHROPIC_API_KEY` the cards still come up, from New order or when a search
finds nothing.

Any member can place one. An owner's or admin's is committed as it is placed
and goes on the market at once; a member's waits as Quoted for one of them to
accept the price. It belongs to the account, so every member sees it.

An order is one of two kinds (`buyer_orders.kind`). **In the wild** is footage
recorded for the buyer: the eight steps above. **Off the shelf** is footage
already recorded, bought as it stands: six steps (scenes, where, rig, hours,
bid, and the day the bid stands until), always non-exclusive, with no deadline
or tasks. `/orders/new?kind=shelf` starts one.

`/market` and `/orders` (Orders) open with the same switch, Off the shelf or In
the wild. Only Orders has New order, which starts an order of the kind on show.

Market shows the open book without names (`lib/market.mjs`). Off the shelf is
two-sided: workspaces' asks for footage they have recorded above buyers' bids
for it, with a Side column, and each line stands until the day it expires
(`buyer_orders.expires_on`, the seller app's `market_asks.expires_on`). A bid
and an ask that cross while both stand are a trade, which the Butter Market
service makes. In the wild lists buyers' open orders with their bid. A line
opens to its details. A workspace's offer to collect is not listed to buyers.

Orders lists the account's own orders in the same layout, with a status
(`orderStatusName`): off the shelf is Open, Delivered once it trades, or Closed
when its day passed unmet; in the wild is Open, Partly committed while some
hours are taken and the rest still on the market, or Committed, with a bar of
hours delivered. A line goes to the order's page, where its bid and expiry can
be changed while nothing is matched to it. The SOWs and licenses page is out
of the sidebar (`/licenses` still answers).
Asks are posted in Butter App (`market_asks`): work a workspace will collect, or
one of its listings, marked Recorded, which is sold as it stands under a
listing license and only to an order for a non-exclusive license. The Butter Market service
(`butter-market`) pairs an ask with a bid that covers it and sends the
workspace a SOW invite; when the workspace accepts, the work is linked to the
order by itself. A trade is at the ask: the workspace is paid what it asked, and the buyer
pays the ask with Butter's fee on top (20% of the ask, read from the seller
app's `market_settings`). Every price on the book is before the fee, a bid and an ask
alike, the same number the seller app shows a workspace; an opened line and an
order's page say what the buyer pays with the fee on top. A bid is the order's
price with the fee taken off (`netOfFee`), and a buyer may pay less than it bid. `bill` prices
delivered hours at what each match settled on. An order's page shows how many
of its hours are matched and at what price. An
order nothing is matched to can still be cancelled.

An order moves through six stages, drawn across the top of its page:

| Stage | What happened |
|---|---|
| Requested | The buyer sent it. |
| Quoted | It has a price (its bid, or one Butter put on it) that no owner or admin has accepted. |
| Confirmed | An owner or admin committed to the price. It is a bid on the market. |
| Collecting | Butter linked the work orders in Butter App that collect for it. |
| Delivering | The first batch landed. |
| Complete | Butter closed it. |

Only requested, quoted, accepted, complete and cancelled are stored. Whether
an accepted order is confirmed, collecting or delivering is read off the
footage each time. A buyer can cancel until a price is accepted; after that
it is Butter's to end.

Nothing here works out a price. Butter answers each order through
`POST /api/admin/buyer-orders` with `ADMIN_TOKEN` as a bearer:

    { "quote": { "order": 7, "rate_cents_per_hour": 1200, "note": "...", "agreement_url": "https://..." } }
    { "link": { "order": 7, "contract": 345 } }
    { "unlink": { "order": 7, "contract": 345 } }
    { "bill": { "order": 7 } }
    { "complete": 7 }
    { "cancel": 7 }

`quote` can be sent again until the buyer accepts. `link` names a work order
in the seller app (a `contracts` id) as collecting for the buyer's order, and
is refused before the buyer has accepted; a child order is counted with the
work order it was handed down from, so only that one is linked. `bill` asks
the buyer to pay for every delivered hour not yet billed, at the order's
price, never past the hours ordered; `hours` or `amount_cents` bill something
else, such as a deposit. `GET` lists every order with its progress, what has
been billed and the work linked to it. Nobody is emailed when an order is
placed or priced.

The order's page shows four figures under Delivery, counted by
`lib/order-progress.mjs` from the seller app's tables along contract →
assignment → recording: **Recorded** (uploaded), **Ready to send** (staged
in the seller app and in no finished batch), **Delivered** (in a batch that
finished), against the hours ordered, then a line for each day a delivery
landed and where deliveries go. A recording counts for its longest file, and
a delivered one for the length written down when it was sent. The page asks
for itself again every thirty seconds while it is on screen. Which workspace
collects, and what Butter pays it, are never read.

Linking does not start collection or a delivery: the assignments and the
batches are still made in the seller app, and the delivery service still does
not read the buyer's delivery details. The seller app can make the link
itself: a SOW invite sent there with `buyer_order` (its
`POST /api/admin/sow-invites`) is linked to the order when the workspace
accepts it, so `link` here is only for work that was not offered that way.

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

### Payment

Hidden unless `BUYER_PAYMENTS_OPEN` is `1`, which is for once Stripe is set
up and a payment has been taken end to end. While it is off the page is not
in the sidebar, `/payment` is a 404, an order's page shows no bills, and the
chat does not mention it. What follows is how it works once it is on.

A row can be for a work order (`bill`, above). It then also shows on that
order's page with its own Pay button, which comes back to the order.

`/payment` lists what the company owes Butter for delivery and what it has
paid. There is no price list: an amount exists once Butter puts one on the
page through `POST /api/admin/buyer-payments` with `ADMIN_TOKEN` as a bearer:

    { "request": { "company": "Acme Robotics", "description": "Delivery, first 40 hours", "amount_cents": 480000 } }
    { "void": 12 }

`GET` lists every row. Pay opens Stripe's own Checkout page, so no card
detail reaches this app. A row is marked paid only on Stripe's word: the
webhook at `/api/stripe/webhook` (signed with `STRIPE_WEBHOOK_SECRET`), or
the session read back from Stripe when the buyer returns. Opening Checkout
again for the same row closes the page opened before, so it cannot be paid
twice from two tabs. With no `STRIPE_SECRET_KEY` the page lists what is owed
and says payment cannot be taken.

### Settings

`/settings` is where a member changes the name they go by, and where the
account's people are listed with their roles. The rules for who may add,
remove or change whom are under Buyer accounts above; `/people/add` is the
form for adding a colleague, and `/people` comes here.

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

`/samples/footage/[fileId]` redirects to a bucket URL signed for fifteen
minutes rather than proxying the bytes: a recording runs to gigabytes, and a
proxy would hold a connection open for the length of the video and break
seeking. The signed URL never reaches the HTML, so what is in the markup is a
path that re-checks the session on every hit.

## Jia

Jia is the assistant Butter's own people loop into pricing conversations with
buyers and sellers. They forward an email thread to any address at
`JIA_EMAIL_DOMAIN` (`assistant.trybutter.ai`), or send it to Jia's WhatsApp
number. Jia answers only the person who wrote to it, never a buyer or seller.

- `POST /api/jia/email` is Resend's `email.received` webhook, checked against
  `RESEND_WEBHOOK_SECRET`. The sender must be on `JIA_OWNERS` and the email must
  have passed DMARC.
- `POST /api/jia/whatsapp` is Twilio's incoming-message webhook, checked
  against `TWILIO_AUTH_TOKEN`. The number must be on `JIA_OWNERS`.

Anyone not on the list gets no answer. Both routes answer the webhook at once
and do the reading after, since a thread takes longer than a webhook waits.

The reading is the agent service's (`butter-agent`, `POST /v1/jia`, a LangChain
agent). `lib/jia.ts` sends it the thread with the market's open lines, the
buyer accounts, the sample room's datasets and the prices recorded so far, and
carries out what it answers:

- Every price somebody named is written to the price book, `jia_prices`: a
  buyer's bid or a seller's ask, off the shelf or in the wild.
- An order a buyer asked for and agreed is kept as a proposal
  (`jia_proposals`). When the person answers yes in a later message, it is
  placed on the buyer's account the way an owner places one, so it is on the
  Market in both apps. A buyer with no account, or nobody on it, stays a
  recorded price.
- A sample room is proposed the same way. On yes, the buyer's address is let
  in and the datasets are put in their room.

`jia_messages` keeps every message and answer. The settings are under "Jia" in
`.env.example`.

## Database

This app owns `buyer_interest`, `buyer_members`, `buyer_sessions`,
`buyer_cart_items`, `buyer_cart_requests`, `buyer_delivery_endpoints`,
`buyer_payments`, `buyer_orders`, `buyer_order_work`, `sample_index`,
`sample_index_state`, `jia_messages`, `jia_prices` and `jia_proposals`, and
shares `buyers` with the seller app.
It also reads `providers`, `provider_sessions`, `listings`, the sample room's
`sample_room_datasets` and `sample_room_items`, `contracts` and
`contract_listings`, and the footage
tables (`organizations`, `sites`, `assignments`, `data_episodes`,
`data_files`, `asset_consents`, `buyer_deliveries`,
`buyer_delivery_episodes`), which belong to the seller app and share the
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
