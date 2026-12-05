type CalendarEvent = {
  id: string;
  title: string;
  startsAt: string;
  timeZone: string;
  revision: number;
  status: string;
};

type Outcome =
  | { kind: "approval" | "written"; event: CalendarEvent }
  | { kind: "blocked"; reason: string };

export function createAddFlow(read: (id: string) => Promise<CalendarEvent>) {
  const calendar = new Map<string, CalendarEvent>();
  let pending: CalendarEvent | undefined;
  let busy = false;

  async function check(expected: CalendarEvent, approve: boolean): Promise<Outcome> {
    if (busy) return { kind: "blocked", reason: "Verification is already running." };
    if (approve && (!pending || pending.id !== expected.id || pending.revision !== expected.revision)) {
      return { kind: "blocked", reason: "Approval no longer matches the pending event." };
    }
    pending = undefined;
    busy = true;
    try {
      const fresh = await read(expected.id);
      if (!fresh || fresh.id !== expected.id || !Number.isSafeInteger(fresh.revision) ||
          !Number.isFinite(Date.parse(fresh.startsAt))) {
        return { kind: "blocked", reason: "The source response could not be verified." };
      }
      if (fresh.status !== "scheduled") {
        return { kind: "blocked", reason: fresh.status === "canceled" ? "The event was canceled." : "The event status could not be verified." };
      }
      const saved = calendar.get(fresh.id);
      if (saved?.revision === fresh.revision) return { kind: "written", event: saved };
      if (fresh.revision !== expected.revision || !approve) {
        pending = fresh;
        return { kind: "approval", event: fresh };
      }
      calendar.set(fresh.id, fresh);
      return { kind: "written", event: fresh };
    } catch {
      return { kind: "blocked", reason: "The fixture source could not be verified." };
    } finally {
      busy = false;
    }
  }

  return {
    review: (event: CalendarEvent) => check(event, false),
    approve: (event: CalendarEvent) => check(event, true),
    entries: () => [...calendar.values()],
  };
}
