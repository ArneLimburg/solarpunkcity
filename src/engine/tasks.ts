import type { HexCoordinates } from "./board";

// Work that the weekly simulation staffed: `workers` places at a workplace
// (key: center of the placed building, tiles: its footprint).
export type WorkSlot = {
  key: string;
  tiles: HexCoordinates[];
  workers: number;
};

// Maps every child with a school place to the school (workplace key by
// resident ID). `places` are the enrollments of the rules (school key by
// resident ID); a school without a slot (not staffed) has no pupils here.
// The assignment follows the places, so it is stable while a place stays.
export function assignPupils(
  places: Map<number, string>,
  slots: WorkSlot[],
): Map<number, string> {
  const schools = new Set(slots.map(({ key }) => key));
  return new Map([...places].filter(([, key]) => schools.has(key)));
}

// an adult for the assignment of workplaces; `home` is the key of the home
// tile, missing for an adult without a home
export type Worker = { id: number; age: number; home?: string };

// the share of the workers who may change to a closer place in a week
export const CHANGE_SHARE = 0.1;

// a way that is longer than the reach counts the same
const UNREACHABLE = 1e9;

// Assigns the staffed places of the work slots to adults (workplace key by
// resident ID); every place gets one adult, nobody gets two.
// - A worker keeps the previous workplace as long as it has a place for them.
// - Open places go to the free adults with the shortest way (`distance` from
//   the home to the slot, in steps), ties to the older one; adults without a
//   home come last.
// - Then up to CHANGE_SHARE of the workers (at least one), those with the
//   longest way first, change to a free place that is closer.
export function assignWorkplaces(
  previous: Map<number, string>,
  workers: Worker[],
  slots: WorkSlot[],
  distance: (home: string, slot: WorkSlot) => number,
): Map<number, string> {
  const free = new Map(slots.map(({ key, workers }) => [key, workers]));
  const slotOf = new Map(slots.map((slot) => [slot.key, slot]));
  const tasks = new Map<number, string>();
  let open: Worker[] = [];
  for (const worker of workers) {
    const key = previous.get(worker.id);
    if (key !== undefined && (free.get(key) ?? 0) > 0) {
      free.set(key, free.get(key)! - 1);
      tasks.set(worker.id, key);
    } else {
      open.push(worker);
    }
  }
  // the way is measured once per home and slot, not per worker
  const ways = new Map<string, number>();
  const wayTo = (worker: Worker, slot: WorkSlot) => {
    if (worker.home === undefined) {
      return Infinity;
    }
    const key = `${worker.home}|${slot.key}`;
    let way = ways.get(key);
    if (way === undefined) {
      way = Math.min(distance(worker.home, slot), UNREACHABLE);
      ways.set(key, way);
    }
    return way;
  };
  for (const slot of slots) {
    const places = free.get(slot.key)!;
    if (places === 0 || open.length === 0) {
      continue;
    }
    const ranked = open
      .map((worker) => ({ worker, way: wayTo(worker, slot) }))
      .sort(
        (a, b) =>
          a.way - b.way ||
          b.worker.age - a.worker.age ||
          a.worker.id - b.worker.id,
      )
      .slice(0, places);
    const chosen = new Set(ranked.map(({ worker }) => worker.id));
    for (const { worker } of ranked) {
      tasks.set(worker.id, slot.key);
    }
    free.set(slot.key, places - ranked.length);
    open = open.filter(({ id }) => !chosen.has(id));
  }
  // the weekly change to a closer free place
  const vacant = slots.filter(({ key }) => free.get(key)! > 0);
  if (vacant.length > 0) {
    const working = workers
      .filter(({ id, home }) => tasks.has(id) && home !== undefined)
      .map((worker) => ({
        worker,
        way: wayTo(worker, slotOf.get(tasks.get(worker.id)!)!),
      }))
      .sort((a, b) => b.way - a.way || a.worker.id - b.worker.id);
    const limit = Math.max(1, Math.floor(working.length * CHANGE_SHARE));
    for (const { worker, way } of working.slice(0, limit)) {
      let best: WorkSlot | undefined;
      let bestWay = way;
      for (const slot of vacant) {
        const candidate = wayTo(worker, slot);
        if (free.get(slot.key)! > 0 && candidate < bestWay) {
          best = slot;
          bestWay = candidate;
        }
      }
      if (best) {
        free.set(best.key, free.get(best.key)! - 1);
        const oldKey = tasks.get(worker.id)!;
        free.set(oldKey, free.get(oldKey)! + 1);
        tasks.set(worker.id, best.key);
      }
    }
  }
  return tasks;
}

// Chooses the task of every resident (workplace key by resident ID). A
// resident keeps the previous task as long as that workplace still has a free
// place; the other places go to the residents without a task, in the order of
// `residentIds`. At most as many residents work as the slots have places.
export function assignTasks(
  previous: Map<number, string>,
  residentIds: number[],
  slots: WorkSlot[],
): Map<number, string> {
  const free = new Map(slots.map(({ key, workers }) => [key, workers]));
  const tasks = new Map<number, string>();
  for (const id of residentIds) {
    const key = previous.get(id);
    if (key !== undefined && (free.get(key) ?? 0) > 0) {
      free.set(key, free.get(key)! - 1);
      tasks.set(id, key);
    }
  }
  const open = residentIds.filter((id) => !tasks.has(id));
  for (const [key, places] of free) {
    for (let i = 0; i < places && open.length > 0; i++) {
      tasks.set(open.shift()!, key);
    }
  }
  return tasks;
}
