# Calendar Edge Lab

![Browser replay showing stale discovery at 10:00 and a simulated calendar write at 13:00](docs/demo.png)

The request returned 200. The event time was still wrong.

[Run the live replay](https://calendar-edge-lab.ayodyo.workers.dev) · [Inspect the request trace](docs/request-trace.md)

Park Day moves from 10:00 to 13:00. The discovery endpoint still serves
the old revision from its application cache. Before writing to the simulated
calendar, the browser reads the event by ID, asks for approval at 13:00, and
checks that revision again after approval.

## Request path

```text
Client ── DNS lookup ──────────────► Resolver
Client ── TCP + TLS + HTTP/1.1 ───► Cloudflare edge ──► Worker
                                                       ├─ GET /api/events          → discovery cache → fixture on miss
                                                       └─ GET /api/events/park-day → fixture
```

The deployed trace matched each curl response to a Wrangler tail record
using `X-Request-ID`. The same replay produced these results.

| Request | HTTP status | Fixture revision | Application cache |
| --- | --- | --- | --- |
| Initial discovery | 200 | 1 | Miss |
| Discovery after the move | 200 | 1 | Hit |
| Read by ID after the move | 200 | 2 | Bypass |

```text
HTTP/1.1 200 OK
Cache-Control: no-store
X-Request-ID: f9b11650-f1b2-4398-85b6-1eee7ecf51a9
```

The [trace](docs/request-trace.md) includes the matching Worker log, DNS
answers, certificate verification and client timings. It covers a single
client on `workers.dev`. Local Wrangler requests use loopback HTTP.

## Where freshness matters

Discovery uses a 60-second TTL on a controllable fixture clock. The by-ID
handler takes a separate branch before the discovery cache lookup. Both
responses set `Cache-Control: no-store` for HTTP caches. The branch in the
handler is what bypasses the application cache.

Approval is bound to event ID and revision. A new revision requires new
approval, and cancellation or failed verification blocks the write. The
simulated calendar stores one entry per event ID for each replay. A real
calendar integration would need a conditional write to cover a source change
between the last read and the write.

The fixture and calendar are simulations. Local and deployed Workers use the
same isolate-local cache. A second request that lands in a different isolate
can miss the discovery cache.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run typecheck
npm test
npm run dev
```

Open <http://127.0.0.1:8787>, choose **Publisher moves the event**, and
select **Run replay**. Select **Approve 13:00** to trigger the final read and
simulated write. The other scenarios exercise cancellation, source failure
and cancellation after review. The browser displays times in
`America/Los_Angeles`.

With Wrangler running, capture a local trace using
`bash scripts/trace.sh 127.0.0.1`. The [trace guide](docs/request-trace.md)
also covers a deployed capture.

[MIT License](LICENSE)
