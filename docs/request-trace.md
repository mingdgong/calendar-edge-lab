# Request trace

## Local measurement · 2026-12-05 17:32:01 UTC

Three fresh curl processes called the local Wrangler Worker over HTTP/1.1 at
`127.0.0.1:8787`. Tools were curl 8.7.1, DiG 9.10.6, LibreSSL 3.3.6, Node
24.15.0 and Wrangler 4.159.0. A single synthetic replay ID grouped the
three requests. Response IDs below were copied from curl headers and matched to
the JSON lines emitted by the Worker.

| Request | Status | Revision | App cache | X-Request-ID |
| --- | --- | --- | --- | --- |
| Discover at initial step | 200 | 1 | miss | `59b5a99f-14b4-4770-afd2-cfb4ee0e68e7` |
| Discover at moved step | 200 | 1 | hit | `905f0c06-243d-44d2-801b-beada0d69601` |
| Read Park Day by ID at moved step | 200 | 2 | bypass | `c0fa8fc5-84c6-41ff-bce8-a5c14c403571` |

The by-ID curl response and its matched Worker log:

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Cache-Control: no-store
X-Request-ID: c0fa8fc5-84c6-41ff-bce8-a5c14c403571
```

```json
{"requestId":"c0fa8fc5-84c6-41ff-bce8-a5c14c403571","route":"/api/events/:id","revision":2,"appCache":"bypass","status":200,"handlerElapsedMs":1}
```

| By-ID curl metric | Seconds |
| --- | ---: |
| `time_namelookup` | 0.000057 |
| `time_connect` | 0.000229 |
| `time_appconnect` | 0.000000 |
| `time_starttransfer` | 0.002692 |
| `time_total` | 0.002774 |
| Approximate TCP (`connect − namelookup`) | 0.000172 |

The literal address bypassed DNS, so the lookup milestone is curl bookkeeping.
TLS, Cloudflare routing and CDN cache behavior were unmeasured. The headers
contained neither CF-Ray nor CF-Cache-Status. These are single-client loopback
observations. The Worker timer covers handler code through serialization and
can read zero at the runtime's timer resolution.

## Repeat the measurement

Run `npm run dev` in one terminal and `bash scripts/trace.sh 127.0.0.1` in
another. The script saves tool versions, UTC time, context, allowlisted response
headers and timings in a Git-ignored `trace-*` directory. Match the
`X-Request-ID` header against Wrangler console output. Record CF-Ray
separately when present. Review captures for identifying details before sharing.

After deploying to an approved demo-only hostname, start
`npx wrangler tail calendar-edge-lab --format json` in the approved account
or open Workers Logs. Run `bash scripts/trace.sh "$APPROVED_DEMO_HOST"` and
retain a matching Worker record. A workers.dev measurement exercises the
workers.dev route. Evidence for a custom domain requires a separately approved
custom-domain hostname and an actual capture.

| Probe | What it establishes | Limits |
| --- | --- | --- |
| `dig` for A, AAAA and CNAME | Answers, responding resolver and query time from this client | A proxied name can return Cloudflare edge addresses without a visible CNAME or origin address. Query time is for the responding resolver and can include caching. |
| Verified `openssl s_client` | A separate TLS connection with SNI, hostname and chain verification. The report includes negotiated TLS, certificate subject and alternative names, issuer, expiry, and verification result when available. | It establishes what that probe negotiated. curl opens a different connection. If either verification flag is unavailable, point `OPENSSL_BIN` at a compatible binary or mark the probe unmeasured. |
| Fresh curl per request | Status, immediate remote IP, HTTP version, selected headers and client timings. The script uses HTTP/1.1, a timeout, direct connections, no redirects and normal verification. | For direct success, TCP ≈ connect − lookup and TLS ≈ appconnect − connect. Time to first byte is a client-observed milestone that includes network and server effects. |
| Worker log matched by request ID | The Worker handled that request and reported its fixture revision, cache decision and handler time. | CF-Ray is Cloudflare's identifier. CF-Cache-Status describes Cloudflare caching. The Worker log records the separate application cache decision. |

The live and local builds use the same in-memory, per-isolate discovery cache.
A new isolate or an evicted replay key can give a cold discovery on the second
request. A trace from a single location gives no global cache evidence.

References: [Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/),
[Cloudflare Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/),
[curl manual](https://curl.se/docs/manpage.html).
