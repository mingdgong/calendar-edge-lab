import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { createAddFlow } from "../src/approval.ts";

let worker;
let origin;
let output = "";

before(async () => {
  worker = spawn(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "dev", "--local",
    "--ip", "127.0.0.1", "--port", "0", "--inspector-port", "0",
  ], { env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_LOG_PATH: ".wrangler", NO_COLOR: "1" } });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(output)), 30_000);
    for (const stream of [worker.stdout, worker.stderr]) {
      stream.on("data", chunk => {
        output += chunk;
        const ready = output.match(/Ready on (http:\/\/127\.0\.0\.1:\d+)/);
        if (ready) {
          clearTimeout(timeout);
          origin = ready[1];
          resolve();
        }
      });
    }
    worker.once("error", error => { clearTimeout(timeout); reject(error); });
    worker.once("exit", code => {
      clearTimeout(timeout);
      reject(new Error(`Wrangler exited (${code})\n${output}`));
    });
  });
});

after(async () => {
  if (worker && worker.exitCode === null && worker.signalCode === null) {
    const exited = once(worker, "exit");
    worker.kill();
    await exited;
  }
});

function replay() {
  let step = "initial";
  const id = randomUUID();
  async function get(path) {
    return fetch(`${origin}${path}?step=${step}&replay=${id}`);
  }
  return {
    setStep: value => { step = value; },
    get,
    discover: async () => {
      const response = await get("/api/events");
      assert.equal(response.status, 200);
      return (await response.json())[0];
    },
    flow: createAddFlow(async id => {
      const response = await get("/api/events/" + id);
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      return response.json();
    }),
  };
}

test("serves the demo and JavaScript", async () => {
  const page = await fetch(origin);
  assert.match(await page.text(), /The request returned 200/);
  const module = await fetch(origin + "/demo.js");
  assert.match(module.headers.get("content-type"), /text\/javascript/);
  const script = new Function("document", await module.text());
  assert.doesNotThrow(() => script({ querySelector: () => ({}) }));
});

test("unchanged event is written only after approval, once", async () => {
  const run = replay();
  const initial = await run.discover();
  const review = await run.flow.review(initial);
  assert.equal(review.kind, "approval");
  assert.equal(run.flow.entries().length, 0);
  assert.equal((await run.flow.approve(review.event)).kind, "written");
  assert.equal((await run.flow.approve(review.event)).kind, "blocked");
  assert.equal((await run.flow.review(initial)).kind, "written");
  assert.deepEqual(run.flow.entries(), [initial]);
});

test("discovery stays stale while by-ID bypasses the cache and returns 13:00", async () => {
  const run = replay();
  const initial = await run.discover();
  assert.match(initial.startsAt, /T10:00:00-07:00$/);
  run.setStep("moved");
  assert.deepEqual(await run.discover(), initial);
  const response = await run.get("/api/events/park-day");
  assert.equal(response.status, 200);
  const moved = await response.json();
  assert.equal(moved.id, initial.id);
  assert.equal(moved.revision, 2);
  assert.match(moved.startsAt, /T13:00:00-07:00$/);
  const review = await run.flow.review(initial);
  assert.deepEqual(review, { kind: "approval", event: moved });
  assert.equal((await run.flow.approve(initial)).kind, "blocked");
  assert.equal((await run.flow.approve(review.event)).kind, "written");
  assert.deepEqual(run.flow.entries(), [moved]);
  run.setStep("expired");
  assert.equal((await run.discover()).revision, 2);
});

for (const [step, status, reason] of [
  ["canceled", 200, /canceled/], ["unavailable", 503, /verified/],
]) {
  test(`blocks add when fixture is ${step}`, async () => {
    const run = replay();
    const initial = await run.discover();
    run.setStep(step);
    assert.deepEqual(await run.discover(), initial);
    assert.equal((await run.get("/api/events/park-day")).status, status);
    const result = await run.flow.review(initial);
    assert.equal(result.kind, "blocked");
    assert.match(result.reason, reason);
    assert.deepEqual(run.flow.entries(), []);
  });
}

test("a move after review invalidates approval and requires a new one", async () => {
  const run = replay();
  const review = await run.flow.review(await run.discover());
  run.setStep("moved");
  const changed = await run.flow.approve(review.event);
  assert.equal(changed.kind, "approval");
  assert.equal(changed.event.revision, 2);
  assert.deepEqual(run.flow.entries(), []);
  assert.equal((await run.flow.approve(changed.event)).kind, "written");
});

test("cancellation or failed verification after review blocks the write", async () => {
  for (const step of ["canceled", "unavailable"]) {
    const run = replay();
    const initial = await run.discover();
    run.setStep("moved");
    const review = await run.flow.review(initial);
    run.setStep(step);
    assert.equal((await run.flow.approve(review.event)).kind, "blocked");
    assert.deepEqual(run.flow.entries(), []);
  }
});
