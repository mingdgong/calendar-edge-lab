import fixtures from "../fixtures/park-day.json";
import { page } from "./page";
import browserScript from "../.wrangler/generated/demo.bundle.txt";

const timeline = new Map([
  ["initial", { now: 0, revision: 1 }],
  ["moved", { now: 1_000, revision: 2 }],
  ["canceled", { now: 2_000, revision: 3 }],
  ["unavailable", { now: 2_000, revision: null }],
  ["expired", { now: 60_000, revision: 2 }],
]);

type Event = (typeof fixtures)[number];
const discovery = new Map<string, { event: Event; storedAt: number }>();

function readSource(revision: number | null) {
  return fixtures.find(event => event.revision === revision);
}

export default {
  fetch(request: Request): Response {
    const started = performance.now();
    const requestId = crypto.randomUUID();
    const url = new URL(request.url);
    let route = "not-found";
    let revision: number | null = null;
    let appCache = "bypass";

    function respond(body: unknown, status = 200, type = "application/json") {
      const payload = type === "application/json" ? JSON.stringify(body) : String(body);
      console.log(JSON.stringify({
        requestId, route, revision, appCache, status,
        handlerElapsedMs: performance.now() - started,
      }));
      return new Response(payload, {
        status,
        headers: {
          "Content-Type": type + "; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Request-ID": requestId,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (request.method !== "GET") return respond({ error: "GET required" }, 405);
    if (url.pathname === "/") {
      route = "/";
      return respond(page, 200, "text/html");
    }
    if (url.pathname === "/demo.js") {
      route = "/demo.js";
      return respond(browserScript, 200, "text/javascript");
    }

    const isDiscovery = url.pathname === "/api/events";
    const isById = url.pathname === "/api/events/park-day";
    if (!isDiscovery && !isById) return respond({ error: "Not found" }, 404);
    route = isDiscovery ? "/api/events" : "/api/events/:id";
    const step = timeline.get(url.searchParams.get("step") ?? "initial");
    if (!step) return respond({ error: "Unknown simulation step" }, 400);

    // Return by ID before any operation on the discovery Map.
    if (isById) {
      const event = readSource(step.revision);
      if (!event) return respond({ error: "Fixture source unavailable" }, 503);
      revision = event.revision;
      return respond(event);
    }

    const replay = url.searchParams.get("replay") ?? "default";
    if (replay !== "default" && !/^[0-9a-f-]{36}$/.test(replay)) {
      return respond({ error: "Invalid replay ID" }, 400);
    }
    const cached = discovery.get(replay);
    if (cached && step.now >= cached.storedAt && step.now - cached.storedAt < 60_000) {
      appCache = "hit";
      revision = cached.event.revision;
      return respond([cached.event]);
    }
    appCache = "miss";
    const event = readSource(step.revision);
    if (!event) return respond({ error: "Fixture source unavailable" }, 503);
    if (discovery.size >= 128 && !discovery.has(replay)) {
      const oldest = discovery.keys().next().value;
      if (oldest !== undefined) discovery.delete(oldest);
    }
    discovery.set(replay, { event, storedAt: step.now });
    revision = event.revision;
    return respond([event]);
  },
};
