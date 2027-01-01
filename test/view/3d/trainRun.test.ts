import { expect, test, vi } from "vitest";
import {
  MAX_TRAINS,
  chooseTrains,
  getCarPlacements,
  getGoodsStations,
  type ShownCandidate,
} from "../../../src/view/3d/trainRun";
import { getTrainLength } from "../../../src/view/3d/train";

const trips = vi.hoisted(() => [] as unknown[]);
vi.mock("../../../src/engine/orders", () => ({ getTrips: () => trips }));

// the points of the body of a train from the rear to the front
const line = (length: number, steps = 10) =>
  Array.from({ length: steps + 1 }, (_, i) => ({
    x: (length * i) / steps,
    z: 0,
  }));

test("the cars follow the body, the locomotive leads", () => {
  const length = getTrainLength("freight");
  const cars = getCarPlacements("freight", line(length), false);
  expect(cars.map(({ type }) => type)).toEqual([
    "locomotive",
    "freight",
    "freight",
  ]);
  expect(cars[0].x).toBeGreaterThan(cars[1].x);
  expect(cars[1].x).toBeGreaterThan(cars[2].x);
  // the locomotive is at the front, the last wagon at the rear
  expect(cars[0].x).toBeGreaterThan(length / 2);
  expect(cars[2].x).toBeLessThan(length / 2);
  expect(cars.every(({ rotation }) => Math.abs(rotation) < 1e-9)).toBe(true);
  expect(cars.every(({ loaded }) => loaded === false)).toBe(true);
  expect(getCarPlacements("freight", line(length))[0].loaded).toBe(true);
});

test("the cars take a curve one after the other", () => {
  const length = getTrainLength("passenger");
  // a quarter circle: every point has its own direction
  const bend = Array.from({ length: 13 }, (_, i) => {
    const angle = ((i / 12) * Math.PI) / 2;
    const radius = length / (Math.PI / 2);
    return { x: radius * Math.sin(angle), z: radius * (1 - Math.cos(angle)) };
  });
  const cars = getCarPlacements("passenger", bend);
  expect(new Set(cars.map(({ rotation }) => rotation.toFixed(3))).size).toBe(3);
  // the train goes on to the south east: the angle turns negative
  expect(cars[0].rotation).toBeLessThan(cars[2].rotation);
});

test("a repeated point does not break the body", () => {
  const length = getTrainLength("mixed");
  const points = [{ x: 0, z: 0 }, ...line(length)];
  expect(
    getCarPlacements("mixed", points).every(({ x }) => Number.isFinite(x)),
  ).toBe(true);
});

const candidate = (id: string, x: number): ShownCandidate => ({
  id,
  x,
  z: 0,
});

test("at most 20 trains are drawn, the ones nearest to the camera", () => {
  expect(MAX_TRAINS).toBe(20);
  const many = Array.from({ length: 25 }, (_, i) => candidate(`t${i}`, 25 - i));
  const chosen = chooseTrains(many, { x: 0, z: 0 });
  expect(chosen).toHaveLength(20);
  // t24 is the nearest (x = 1), t5 the twentieth (x = 20)
  expect(chosen[0]).toBe("t24");
  expect(chosen).toContain("t5");
  expect(chosen).not.toContain("t4");
  // a smaller limit
  expect(chooseTrains(many, { x: 0, z: 0 }, 3)).toEqual(["t24", "t23", "t22"]);
  // fewer trains than the limit are all drawn
  expect(chooseTrains(many.slice(0, 2), { x: 0, z: 0 })).toHaveLength(2);
});

test("the goods stations are the start stations of the deliveries by freight train", () => {
  const from = { q: 1, r: 0 };
  trips.push({ train: from, trainEnd: { q: 7, r: 0 } }, { amount: 1 });
  expect(getGoodsStations()).toEqual([from]);
});
