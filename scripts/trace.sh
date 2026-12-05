#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 ]]; then
  echo "Usage: scripts/trace.sh <127.0.0.1 or approved demo-only hostname>" >&2
  exit 2
fi

HOST=$1
if [[ "$HOST" == 127.0.0.1 ]]; then
  context="local Wrangler HTTP over loopback"
  base="http://127.0.0.1:8787"
elif [[ "$HOST" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$ && "$HOST" == *[a-zA-Z]*.* && "$HOST" != *..* ]]; then
  context="live HTTPS from one client and resolver"
  base="https://$HOST"
else
  echo "Use a bare demo hostname, without a scheme, port, or path." >&2
  exit 2
fi

umask 077
out=$(mktemp -d "./trace-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
echo "Evidence directory $out"
tls_tool=${OPENSSL_BIN:-openssl}
{
  date -u '+captured_utc=%Y-%m-%dT%H:%M:%SZ'
  echo "context=$context"
  echo "host=$HOST"
  curl --version | sed -n '1p'
  dig -v 2>&1
  "$tls_tool" version
  node --version
  node -p '"Wrangler " + require("./node_modules/wrangler/package.json").version'
} > "$out/context.txt"

if [[ "$HOST" == 127.0.0.1 ]]; then
  echo "DNS not measured (literal loopback address)." > "$out/dns.txt"
  echo "TLS not measured (local HTTP)." > "$out/tls.txt"
else
  for record in A AAAA CNAME; do
    echo "=== $record ==="
    dig -r +time=4 +tries=1 +noall +comments +answer +stats "$HOST" "$record"
  done > "$out/dns.txt"

  tls_help=$("$tls_tool" s_client -help 2>&1 || true)
  if [[ "$tls_help" == *-verify_hostname* && "$tls_help" == *-verify_return_error* ]]; then
    # Bound the separate probe and retain only certificate and handshake evidence.
    raw=$(mktemp)
    trap 'rm -f "$raw"' EXIT
    tls_status=0
    perl -e 'alarm 15; exec @ARGV or die $!' "$tls_tool" s_client \
      -connect "$HOST:443" -servername "$HOST" -verify_hostname "$HOST" \
      -verify_return_error </dev/null > "$raw" 2>&1 || tls_status=$?
    {
      echo "Separate TLS probe (independent of curl); s_client exit=$tls_status"
      awk '/^New, |^ *Protocol *:|^subject=|^issuer=|^Verification:|^Verified peername:|^Verify return code:|verify error:|^Verification error:/' "$raw"
      awk '/BEGIN CERTIFICATE/{capture=1} capture{print} /END CERTIFICATE/{exit}' "$raw" |
        "$tls_tool" x509 -noout -subject -issuer -enddate -ext subjectAltName 2>/dev/null || true
    } > "$out/tls.txt"
  else
    echo "Separate TLS probe not measured. Set OPENSSL_BIN to an OpenSSL binary supporting both verification flags." > "$out/tls.txt"
  fi
fi

replay=$(node -p 'crypto.randomUUID()')
probe() {
  local label=$1 path=$2 step=$3
  local metrics="$out/$label.timing.txt"
  # -q skips curlrc. The allowlist excludes Set-Cookie and unrelated headers.
  curl -q --http1.1 --noproxy '*' --silent --show-error --max-time 15 \
    --dump-header - --output /dev/null \
    --write-out '%{stderr}status=%{http_code}\nremote_ip=%{remote_ip}\nhttp_version=%{http_version}\ntime_namelookup=%{time_namelookup}\ntime_connect=%{time_connect}\ntime_appconnect=%{time_appconnect}\ntime_starttransfer=%{time_starttransfer}\ntime_total=%{time_total}\n' \
    "$base$path?step=$step&replay=$replay" 2> "$metrics" |
    tr -d '\r' | awk '{
      name=tolower($0)
      if (name ~ /^http\// || name ~ /^(content-type|cache-control|x-request-id|cf-ray|cf-cache-status|server):/) print
    }' > "$out/$label.headers.txt"
  awk -F= '
    { m[$1]=$2 }
    END {
      if (m["status"] == 200) {
        printf "tcp_approx_seconds=%.6f\n", m["time_connect"]-m["time_namelookup"]
        if (m["time_appconnect"] > 0)
          printf "tls_approx_seconds=%.6f\n", m["time_appconnect"]-m["time_connect"]
        else print "tls_approx_seconds=not measured"
      }
    }
  ' "$metrics" > "$out/$label.phases.txt"
}

probe initial /api/events initial
probe stale /api/events moved
probe by-id /api/events/park-day moved
echo "Match each X-Request-ID to a Worker log. CF-Ray is a separate Cloudflare identifier."
