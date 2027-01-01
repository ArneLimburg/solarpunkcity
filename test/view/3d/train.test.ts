import { expect, test } from "vitest";
import {
  CAR_GAP,
  TRAIN_KINDS,
  chooseTrainKind,
  chooseWagons,
  composeCars,
  getCarGeometry,
  getCarLayout,
  getCarLength,
  getCarOffsets,
  getTrainCars,
  getTrainLength,
  getTrainTriangles,
} from "../../../src/view/3d/train";

test("a locomotive leads two wagons; a train is freight, passenger or mixed", () => {
  expect(getTrainCars("freight")).toEqual(["locomotive", "freight", "freight"]);
  expect(getTrainCars("passenger")).toEqual([
    "locomotive",
    "passenger",
    "passenger",
  ]);
  expect(getTrainCars("mixed")).toEqual(["locomotive", "freight", "passenger"]);
});

test("the wagons follow the cargo: both, passengers only, goods only", () => {
  // goods and passengers: one passenger and one freight wagon
  expect(getTrainCars(chooseTrainKind(true, true))).toEqual([
    "locomotive",
    "freight",
    "passenger",
  ]);
  // passengers without goods: two passenger wagons
  expect(getTrainCars(chooseTrainKind(false, true))).toEqual([
    "locomotive",
    "passenger",
    "passenger",
  ]);
  expect(chooseTrainKind(true, false)).toBe("freight");
  expect(chooseTrainKind(false, false)).toBe("freight");
});

test("the wagons have the same length and the cars lie one behind the other", () => {
  expect(getCarLength("freight")).toBe(getCarLength("passenger"));
  for (const kind of TRAIN_KINDS) {
    const offsets = getCarOffsets(kind);
    const [loco, first, second] = getTrainCars(kind);
    const length = getTrainLength(kind);
    // the front of the locomotive is the front of the train
    expect(offsets[0] + getCarLength(loco) / 2).toBeCloseTo(length / 2);
    expect(offsets[0] - offsets[1]).toBeCloseTo(
      (getCarLength(loco) + getCarLength(first)) / 2 + CAR_GAP,
    );
    expect(offsets[1] - offsets[2]).toBeCloseTo(
      (getCarLength(first) + getCarLength(second)) / 2 + CAR_GAP,
    );
    expect(offsets[2] - getCarLength(second) / 2).toBeCloseTo(-length / 2);
  }
});

test("every train stays within 1,000 triangles; only passenger cars and the cab have glass", () => {
  for (const kind of TRAIN_KINDS) {
    expect(getTrainTriangles(kind)).toBeGreaterThan(0);
    expect(getTrainTriangles(kind)).toBeLessThanOrEqual(1000);
  }
  expect(getCarGeometry("freight").glass.indices).toEqual([]);
  expect(getCarGeometry("passenger").glass.indices.length).toBeGreaterThan(0);
  expect(getCarGeometry("locomotive").glass.indices.length).toBeGreaterThan(0);
  // the geometry is built once
  expect(getCarGeometry("freight")).toBe(getCarGeometry("freight"));
  // the freight wagon is open: logs, no roof
  expect(getCarLayout("freight").some(({ shape }) => shape === "log")).toBe(
    true,
  );
  expect(getCarLayout("freight").some(({ color }) => color === "moss")).toBe(
    false,
  );
});

test("the freight wagon can be built without its load", () => {
  const empty = getCarLayout("freight", false);
  expect(empty.some(({ shape }) => shape === "log")).toBe(false);
  expect(empty.length).toBeLessThan(getCarLayout("freight").length);
  // sides and ends stay
  expect(empty.filter(({ color }) => color === "plank")).toHaveLength(4);
  expect(getCarLayout("passenger", false)).toEqual(getCarLayout("passenger"));
});

test("the wagons for what travels: a mixed train without load when nothing does", () => {
  expect(chooseWagons(false, false)).toEqual({ kind: "mixed", loaded: false });
  expect(chooseWagons(true, false)).toEqual({ kind: "freight", loaded: true });
  expect(chooseWagons(false, true)).toEqual({
    kind: "passenger",
    loaded: false,
  });
  expect(chooseWagons(true, true)).toEqual({ kind: "mixed", loaded: true });
});

test("an unloaded freight wagon composes to fewer triangles", () => {
  const load = composeCars([{ type: "freight", x: 0, z: 0, rotation: 0 }]);
  const empty = composeCars([
    { type: "freight", x: 0, z: 0, rotation: 0, loaded: false },
  ]);
  expect(empty.opaque.indices.length).toBeLessThan(load.opaque.indices.length);
});

test("composed cars are moved and turned to their place", () => {
  const car = getCarGeometry("freight").opaque;
  const [placed] = [
    composeCars([{ type: "freight", x: 5, z: 7, rotation: Math.PI / 2 }]),
  ];
  expect(placed.opaque.positions).toHaveLength(car.positions.length);
  // a quarter turn around Y: local X goes to -Z
  const x = car.positions[0];
  const y = car.positions[1];
  const z = car.positions[2];
  expect(placed.opaque.positions[0]).toBeCloseTo(5 + z);
  expect(placed.opaque.positions[1]).toBeCloseTo(y);
  expect(placed.opaque.positions[2]).toBeCloseTo(7 - x);
  expect(placed.glass.indices).toEqual([]);

  const two = composeCars([
    { type: "passenger", x: 0, z: 0, rotation: 0 },
    { type: "passenger", x: 1, z: 0, rotation: 0 },
  ]);
  const one = getCarGeometry("passenger").opaque;
  expect(two.opaque.indices).toHaveLength(one.indices.length * 2);
  // the second car's indices continue after the first car's vertices
  expect(Math.max(...two.opaque.indices)).toBe(
    (one.positions.length / 3) * 2 - 1,
  );
  expect(two.opaque.positions[one.positions.length]).toBeCloseTo(
    one.positions[0] + 1,
  );
});
