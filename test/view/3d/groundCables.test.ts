import { beforeEach, expect, test, vi } from "vitest";
import type { BuildingType } from "../../../src/engine/gameDefinitions";
import { TILE_TOP, hexToPixel } from "../../../src/engine/hexGeometry";

let board: typeof import("../../../src/engine/board");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let cables: typeof import("../../../src/view/3d/cables");
let pylon: typeof import("../../../src/view/3d/pylon");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  definitions = await import("../../../src/engine/gameDefinitions");
  cables = await import("../../../src/view/3d/cables");
  pylon = await import("../../../src/view/3d/pylon");
});

const at = (q: number, r: number) => ({ q, r });
const place = (type: BuildingType, tile = at(0, 0), work = 0) =>
  board.placeBuilding(tile, definitions.BuildingDefinition[type], work);
const clear = (type: "Forest" | "ClearedLand" | "River", tile = at(0, 0)) =>
  board.setBuilding(tile, definitions.BuildingDefinition[type]);

test("a pylon without neighbors has no ground cable", () => {
  place("Pylon");
  expect(cables.getGroundCables([at(0, 0)])).toEqual([]);
});

test("a building next to the pylon gets one cable towards it", () => {
  place("Pylon");
  place("WoodenHouse", at(1, 0));
  expect(cables.getGroundCables([at(0, 0)])).toEqual([
    { from: at(0, 0), to: at(1, 0) },
  ]);
});

test("neighbors on several sides get one cable each", () => {
  place("Pylon");
  place("WoodenHouse", at(1, 0));
  place("WoodenHouse", at(-1, 0));
  place("WoodenHouse", at(0, 1));
  expect(cables.getGroundCables([at(0, 0)])).toHaveLength(3);
});

test("a building with several touching tiles gets one cable to the first", () => {
  place("Pylon", at(2, -1));
  place("SportsField");
  expect(cables.getGroundCables([at(2, -1)])).toEqual([
    { from: at(2, -1), to: at(1, -1) },
  ]);
});

test("a track gets a cable", () => {
  place("Pylon");
  place("Track", at(0, 1));
  expect(cables.getGroundCables([at(0, 0)])).toHaveLength(1);
});

test.each(["Pylon", "Forest", "ClearedLand", "River"] as const)(
  "%s next to the pylon gets no cable",
  (type) => {
    place("Pylon");
    if (type === "Pylon") {
      place("Pylon", at(1, 0));
    } else {
      clear(type, at(1, 0));
    }
    expect(cables.getGroundCables([at(0, 0)])).toEqual([]);
  },
);

test("a construction site next to the pylon gets no cable", () => {
  place("Pylon");
  place("WoodenHouse", at(1, 0), 10);
  expect(cables.getGroundCables([at(0, 0)])).toEqual([]);
});

test("a ground cable runs from the cross arm into the ground towards the neighbor", () => {
  const cable = { from: at(0, 0), to: at(1, 0) };
  const [top, bottom] = cables.getGroundCablePoints(cable);
  const mast = hexToPixel(0, 0);
  const neighbor = hexToPixel(1, 0);
  expect(top).toEqual([mast.x, pylon.PYLON_ARM_Y, mast.z]);
  expect(bottom[1]).toBeLessThan(0);
  expect(bottom[1]).toBeGreaterThan(-TILE_TOP);
  const length = Math.hypot(bottom[0] - mast.x, bottom[2] - mast.z);
  expect(length).toBeCloseTo(cables.GROUND_CABLE_LENGTH);
  // towards the neighbor, inside the tile of the pylon
  expect(Math.sign(bottom[0] - mast.x)).toBe(Math.sign(neighbor.x - mast.x));
  expect(length).toBeLessThan(
    Math.hypot(neighbor.x - mast.x, neighbor.z - mast.z) / 2,
  );
  const geometry = cables.getCableGeometry(
    [cable],
    cables.getGroundCablePoints,
    cables.GROUND_CABLE_RADIUS,
  );
  expect(
    [...geometry.positions, ...geometry.normals].every(Number.isFinite),
  ).toBe(true);
});

test("the overhead cables keep their geometry", () => {
  const list = cables.getCables([at(0, 0), at(3, 0)]);
  const geometry = cables.getCableGeometry(list);
  expect(geometry.positions).toHaveLength((cables.CABLE_SEGMENTS + 1) * 4 * 3);
  expect(geometry.positions.every(Number.isFinite)).toBe(true);
});
