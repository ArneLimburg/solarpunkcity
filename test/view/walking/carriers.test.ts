import { expect, test } from "vitest";
import type { CarrierTrip } from "../../../src/engine/orders";
import {
  advanceWalker,
  clearTask,
  createWalker,
  getActivity,
  getOccupation,
  placeAtWork,
  planRoute,
  startCarry,
  startTask,
  tileX,
  tileZ,
  type Walker,
} from "../../../src/view/walking/walkers";

const SOURCE = { q: -4, r: 0 };
const DESTINATION = { q: -4, r: 3 };

function trip(overrides: Partial<CarrierTrip> = {}): CarrierTrip {
  return {
    key: "carry:1",
    material: "planks",
    kind: "site",
    source: [SOURCE],
    destination: [DESTINATION],
    bike: false,
    loaded: true,
    ...overrides,
  };
}

// a walker standing on the tile, without a route
function standing(tile = SOURCE): Walker {
  const walker = createWalker(1, 3);
  walker.rest = tile;
  walker.x = tileX(tile);
  walker.z = tileZ(tile);
  walker.path = [];
  walker.step = 0;
  return walker;
}

// advances in frames of 1/30 s and plans the routes that are asked for
function run(walker: Walker, seconds: number, until = () => false) {
  for (let i = 0; i < seconds * 30 && !until(); i++) {
    if (walker.needsRoute) {
      planRoute(walker);
    }
    advanceWalker(walker, 1 / 30);
  }
}

test("a carrier with goods walks to the destination, turns around and walks back to the source, again and again", () => {
  const walker = standing();
  startCarry(walker, trip());
  expect(walker.task).toBe("carry:1");
  expect(getOccupation(walker)).toBe("Carrier");
  expect(walker.carryLeg).toBe("out");
  expect(walker.destination).toEqual([DESTINATION]);
  expect(getActivity(walker)).toBe("Carries planks to the construction site");

  run(walker, 60, () => walker.carryLeg === "back");
  expect(walker.carryLeg).toBe("back");
  expect(walker.destination).toEqual([SOURCE]);
  expect(walker.needsRoute).toBe(true);
  expect(getActivity(walker)).toBe("Returns from a delivery");

  run(walker, 60, () => walker.carryLeg === "out");
  expect(walker.carryLeg).toBe("out");
  expect(getActivity(walker)).toBe("Carries planks to the construction site");
  // it never works: no workplace, no work spot
  expect(walker.working).toBe(false);
});

test("a carrier names its goods and receiver", () => {
  const walker = standing();
  for (const [material, kind, activity] of [
    ["wood", "woodStorage", "Carries wood to the wood storage"],
    ["wood", "sawmill", "Carries wood to the sawmill"],
    ["wood", "site", "Carries wood to the construction site"],
    ["planks", "site", "Carries planks to the construction site"],
    ["steel", "site", "Carries steel to the construction site"],
    ["concrete", "site", "Carries concrete to the construction site"],
    ["ore", "steelworks", "Carries ore to the steelworks"],
    ["stone", "concretePlant", "Carries stone to the concrete plant"],
    // a receiver that changed on the way (a finished site)
    ["planks", "woodStorage", "Returns from a delivery"],
  ] as const) {
    startCarry(walker, trip({ material, kind }));
    expect(getActivity(walker)).toBe(activity);
  }
});

test("a trip without goods starts with the way back to the source", () => {
  const walker = standing(DESTINATION);
  startCarry(walker, trip({ loaded: false }));
  expect(walker.carryLeg).toBe("back");
  expect(walker.destination).toEqual([SOURCE]);
  expect(getActivity(walker)).toBe("Returns from a delivery");
});

test("a resident who gets a trip finishes the way to the next corner first", () => {
  for (const loaded of [true, false]) {
    const walker = standing();
    startTask(walker, "-4,3", [DESTINATION]);
    planRoute(walker);
    run(walker, 0.5);
    const next = walker.path[walker.step];
    expect(walker.path.length).toBeGreaterThan(1);
    startCarry(walker, trip({ loaded }));
    expect(walker.carryLeg).toBe("corner");
    expect(walker.path).toEqual([next]);
    expect(walker.needsRoute).toBe(false);
    run(walker, 10, () => walker.needsRoute);
    expect(walker.x).toBe(next.x);
    expect(walker.z).toBe(next.z);
    expect(walker.carryLeg).toBe(loaded ? "out" : "back");
    expect(walker.needsRoute).toBe(true);
    expect(walker.destination).toEqual(loaded ? [DESTINATION] : [SOURCE]);
  }
});

test("a carrier on a cargo bike rides it, a settler with bike reach carrying on foot does not", () => {
  const rider = standing();
  startCarry(rider, trip({ bike: true }));
  planRoute(rider);
  expect(rider.cycling).toBe(true);
  expect(rider.path.length).toBeGreaterThan(0);

  const walking = standing();
  walking.bike = true;
  startCarry(walking, trip());
  planRoute(walking);
  expect(walking.cycling).toBe(false);

  // the others keep the bike of their reach
  const worker = standing();
  worker.bike = true;
  startTask(worker, "-4,3", [DESTINATION]);
  planRoute(worker);
  expect(worker.cycling).toBe(true);
});

test("a new figure of a carrier starts at the end that its first leg leaves", () => {
  const out = standing(DESTINATION);
  startCarry(out, trip());
  placeAtWork(out);
  expect(out.working).toBe(false);
  expect(out.needsRoute).toBe(true);
  expect(out.rest).toEqual(SOURCE);

  const back = standing(SOURCE);
  startCarry(back, trip({ loaded: false }));
  placeAtWork(back);
  expect(back.needsRoute).toBe(true);
  expect(back.rest).toEqual(DESTINATION);
});

test("a carrier without a route waits, and a new task or no task ends the trip", () => {
  const walker = standing();
  startCarry(walker, trip());
  // no route planned yet: nothing moves
  const { x, z } = walker;
  advanceWalker(walker, 1);
  expect([walker.x, walker.z]).toEqual([x, z]);

  startTask(walker, "-4,3", [DESTINATION]);
  expect(walker.carry).toBeUndefined();
  startCarry(walker, trip());
  clearTask(walker);
  expect(walker.carry).toBeUndefined();
  expect(walker.task).toBeUndefined();
});
