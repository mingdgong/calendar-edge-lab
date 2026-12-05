import { createAddFlow } from "./approval";

function mount() {
  const run = document.querySelector<HTMLButtonElement>("#run")!;
  const approve = document.querySelector<HTMLButtonElement>("#approve")!;
  const scenario = document.querySelector<HTMLSelectElement>("#scenario")!;
  const log = document.querySelector("#log")!;
  let confirm: (() => Promise<void>) | undefined;

  function append(message: string) {
    const item = document.createElement("li");
    item.textContent = message;
    log.append(item);
  }

  const time = new Intl.DateTimeFormat("en-GB", {
    timeStyle: "short", timeZone: "America/Los_Angeles",
  });
  const display = (event: { startsAt: string; revision: number }) =>
    `Park Day at ${time.format(new Date(event.startsAt))} (revision ${event.revision})`;

  run.onclick = async () => {
    run.disabled = true;
    approve.hidden = true;
    log.replaceChildren();
    const replay = crypto.randomUUID();
    const selected = scenario.value;
    let step = "initial";
    async function get(path: string) {
      const response = await fetch(`${path}?replay=${replay}&step=${step}`);
      append(`GET ${path} → ${response.status}. Request ID ${response.headers.get("X-Request-ID")}.`);
      if (!response.ok) throw new Error("Request failed");
      return response.json();
    }
    const flow = createAddFlow(id => get("/api/events/" + encodeURIComponent(id)));

    function show(result: Awaited<ReturnType<typeof flow.review>>) {
      if (result.kind === "blocked") {
        append("Add blocked. " + result.reason);
      } else if (result.kind === "written") {
        append("Simulated calendar write: " + display(result.event) + ".");
      } else {
        const accepted = result.event;
        append("Fresh approval required for " + display(accepted) + ".");
        approve.textContent = "Approve " + time.format(new Date(accepted.startsAt));
        approve.hidden = false;
        confirm = async () => {
          if (selected === "after" && step === "moved") {
            step = "canceled";
            append("Publisher simulation canceled Park Day after review.");
          }
          show(await flow.approve(accepted));
        };
      }
    }

    try {
      const [initial] = await get("/api/events");
      append("Discovered " + display(initial) + ".");
      step = selected === "after" ? "moved" : selected;
      append({
        moved: "Publisher simulation moved Park Day to 13:00.",
        canceled: "Publisher simulation canceled Park Day.",
        unavailable: "The fixture source simulation became unavailable.",
      }[step] ?? "");
      const [cached] = await get("/api/events");
      if (cached.revision !== initial.revision) {
        append("Discovery cache was cold. Run the replay again.");
        return;
      }
      append("Discovery still returned " + display(cached) + ".");
      show(await flow.review(cached));
    } catch {
      append("Replay interrupted. Run it again to start a new simulation.");
    } finally {
      run.disabled = false;
    }
  };

  approve.onclick = async () => {
    approve.hidden = true;
    run.disabled = true;
    try {
      await confirm?.();
    } finally {
      run.disabled = false;
    }
  };
}

mount();
