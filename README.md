# Calendar Edge Lab

![Browser replay showing a stale 10:00 discovery, approval at 13:00, and a simulated calendar write](docs/demo.png)

The request returned 200. The event time was still wrong.

```text
Client ── DNS lookup ───────────────► Resolver
Client ── TCP + TLS + HTTPS ────────► Cloudflare edge ── route ──► Worker
                                                                   ├─ Discovery → app cache → fixture on miss
                                                                   └─ By ID ────────────────→ fixture
```

The diagram shows the deployed request path. Locally, curl and the browser
reach the Worker through Wrangler over loopback HTTP.

## Run the replay

[Open the live demo](https://calendar-edge-lab.ayodyo.workers.dev) or run it locally.

Use Node.js 24 and npm.

```sh
npm ci
npm run typecheck
npm test
npm run dev
```

Open <http://127.0.0.1:8787>, select **Publisher moves the event**, and click
**Run replay**. Discovery returns revision 1 at 10:00 even after the publisher
simulation moves Park Day to 13:00. The by-ID check finds revision 2 and asks
for approval. Click **Approve 13:00** to run a second check and write one
simulated entry. All times are displayed in America/Los_Angeles. The other
replays show cancellation, an unavailable fixture source, and cancellation
after review.

## Measured on localhost

```text
HTTP/1.1 200 OK
Cache-Control: no-store
X-Request-ID: c0fa8fc5-84c6-41ff-bce8-a5c14c403571
```

The Worker log with that ID records revision 2 and `appCache: "bypass"`.
The preceding discovery request also returned 200, with revision 1 and an
application cache hit. See the [measured request trace](docs/request-trace.md)
for the local and live log matches, timing fields and reproduction steps.
The live trace covers the included workers.dev route from one client.

## Cache for discovery, verify before action

`GET /api/events` uses an isolate-local cache keyed by replay ID, with a
60-second TTL on the fixture clock. Each simulation step selects a fixed clock
time and source state. Tests advance through source changes and expiry without
sleeping. `GET /api/events/park-day` reads the fixture directly. The handler
returns from that branch before any discovery cache lookup. Both paths emit
`Cache-Control: no-store` for HTTP caches.

The tab binds approval to the event ID and revision, then verifies the latest
fixture again before saving. A changed revision needs new approval. A canceled
or unverifiable event blocks the write. The simulated calendar uses one entry
per event ID for each replay. There is no calendar integration. A real calendar
service would need a server-side conditional write or equivalent concurrency
control to cover changes between verification and commit.

The same application cache runs in local and deployed Workers. Requests that
land in a fresh isolate can see a cache miss. This project makes no claim about
global cache behavior or production latency.

## Deploy and publish after target approval

For an approved Cloudflare account and its exact
`calendar-edge-lab.<account-subdomain>.workers.dev` target:

```sh
npx wrangler login
npx wrangler whoami
CLOUDFLARE_ACCOUNT_ID="$APPROVED_ACCOUNT_ID" npx wrangler deploy
CLOUDFLARE_ACCOUNT_ID="$APPROVED_ACCOUNT_ID" npx wrangler tail calendar-edge-lab --format json
# In another terminal
bash scripts/trace.sh "$APPROVED_DEMO_HOST"
```

For the approved GitHub owner and public repository target:

```sh
gh repo create "$APPROVED_GITHUB_OWNER/calendar-edge-lab" --public \
  --source=. --remote=origin --push \
  --description "A Cloudflare Worker lab that traces HTTP requests and shows why 200 OK does not guarantee fresh data."
gh repo edit "$APPROVED_GITHUB_OWNER/calendar-edge-lab" \
  --add-topic cloudflare-workers --add-topic typescript \
  --add-topic http-caching --add-topic observability
```

MIT is the suggested license for this small example. Choose a license before
publishing if you want to grant reuse rights.
