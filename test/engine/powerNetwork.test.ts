import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let power: typeof import("../../src/engine/powerNetwork");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  power = await import("../../src/engine/powerNetwork");
  definitions = await import("../../src/engine/gameDefinitions");
});

const def = (type: import("../../src/engine/gameDefinitions").BuildingType) =>
  definitions.BuildingDefinition[type];
const at = (q: number, r: number): HexCoordinates => ({ q, r });
const place = (
  type: import("../../src/engine/gameDefinitions").BuildingType,
  tile: HexCoordinates,
) => board.placeBuilding(tile, def(type));
const clear = (
  type: "Forest" | "ClearedLand" | "River",
  tile: HexCoordinates,
) => board.setBuilding(tile, def(type));

test("touching buildings share a network, a lone building has its own", () => {
  place("WoodenHouse", at(0, 0));
  place("Sawmill", at(1, 0));
  place("Supermarket", at(5, 0));
  expect(power.inSameNetwork(at(0, 0), at(1, 0))).toBe(true);
  expect(power.inSameNetwork(at(0, 0), at(5, 0))).toBe(false);
  expect(power.getPowerNetwork(at(5, 0))).toHaveLength(1);
  expect(power.getPowerNetworks().networks).toHaveLength(2);
});

test("forest, cleared land, river and no building have no network", () => {
  clear("ClearedLand", at(2, 0));
  clear("River", at(3, 0));
  expect(power.getPowerNetwork(at(2, 0))).toBeUndefined();
  expect(power.getPowerNetwork(at(3, 0))).toBeUndefined();
  expect(power.getPowerNetwork(at(4, 0))).toBeUndefined();
  clear("Forest", at(4, 0));
  expect(power.getPowerNetwork(at(4, 0))).toBeUndefined();
  expect(power.inSameNetwork(at(4, 0), at(2, 0))).toBe(false);
});

test.each(["Forest", "ClearedLand", "River"] as const)(
  "one tile of %s separates two buildings",
  (ground) => {
    place("WoodenHouse", at(0, 0));
    place("WoodenHouse", at(2, 0));
    clear(ground, at(1, 0));
    expect(power.inSameNetwork(at(0, 0), at(2, 0))).toBe(false);
  },
);

test("a bridge between two buildings connects them", () => {
  place("WoodenHouse", at(0, 0));
  place("WoodenHouse", at(2, 0));
  clear("River", at(1, 0));
  expect(power.inSameNetwork(at(0, 0), at(2, 0))).toBe(false);
  place("Bridge", at(1, 0));
  expect(power.inSameNetwork(at(0, 0), at(2, 0))).toBe(true);
});

test("the settlers' camp conducts", () => {
  place("SettlersCamp", at(0, 0));
  place("WoodenHouse", at(1, 0));
  expect(power.inSameNetwork(at(0, 0), at(1, 0))).toBe(true);
});

test("a construction site does not conduct until it is finished", () => {
  place("WoodenHouse", at(0, 0));
  board.placeBuilding(at(1, 0), def("WoodenHouse"), 10);
  place("WoodenHouse", at(2, 0));
  expect(power.getPowerNetwork(at(1, 0))).toBeUndefined();
  expect(power.inSameNetwork(at(0, 0), at(2, 0))).toBe(false);
  board.workOnSite(board.getPlacedBuilding(at(1, 0))!, 10);
  board.completeSites();
  expect(power.inSameNetwork(at(0, 0), at(2, 0))).toBe(true);
});

test.each([
  ["Farm", 1],
  ["AgroIndustrial", 2],
] as const)(
  "a building with %s tiles connects over every tile of its edge",
  (type, radius) => {
    place(type, at(0, 0));
    const ring = board
      .getFootprint(at(0, 0), radius + 1)
      .filter((tile) => Math.max(...hexDistances(tile)) === radius + 1);
    expect(ring).toHaveLength(6 * (radius + 1));
    for (const tile of ring) {
      place("WoodenHouse", tile);
      expect(power.inSameNetwork(at(0, 0), tile), `${tile.q},${tile.r}`).toBe(
        true,
      );
      clear("Forest", tile);
    }
    // two tiles away from the edge nothing is connected
    place("WoodenHouse", at(radius + 2, 0));
    expect(power.inSameNetwork(at(0, 0), at(radius + 2, 0))).toBe(false);
  },
);

// the cube coordinates of a tile relative to the origin
function hexDistances({ q, r }: HexCoordinates): number[] {
  return [Math.abs(q), Math.abs(r), Math.abs(q + r)];
}

test("pylons at distance 5 are connected, at distance 6 not", () => {
  place("Pylon", at(0, 0));
  place("Pylon", at(5, 0));
  place("Pylon", at(-6, 0));
  expect(power.inSameNetwork(at(0, 0), at(5, 0))).toBe(true);
  expect(power.inSameNetwork(at(0, 0), at(-6, 0))).toBe(false);
});

test("pylons connect over a forest and buildings connect through them", () => {
  place("WoodenHouse", at(0, 0));
  place("Pylon", at(1, 0));
  place("Pylon", at(6, 0));
  place("Sawmill", at(7, 0));
  expect(power.inSameNetwork(at(0, 0), at(7, 0))).toBe(true);
});

test("a pylon construction site does not connect", () => {
  place("Pylon", at(0, 0));
  board.placeBuilding(at(3, 0), def("Pylon"), 4);
  place("Pylon", at(6, 0));
  expect(power.inSameNetwork(at(0, 0), at(6, 0))).toBe(false);
});

test("a chain of pylons connects two areas and demolishing the middle one splits them", () => {
  place("WoodenHouse", at(-10, 0));
  place("Pylon", at(-9, 0));
  place("Pylon", at(-4, 0));
  place("Pylon", at(1, 0));
  place("Pylon", at(6, 0));
  place("Sawmill", at(7, 0));
  expect(power.inSameNetwork(at(-10, 0), at(7, 0))).toBe(true);
  expect(power.getPowerNetworks().networks).toHaveLength(1);
  clear("ClearedLand", at(1, 0));
  expect(power.inSameNetwork(at(-10, 0), at(7, 0))).toBe(false);
  expect(power.inSameNetwork(at(-10, 0), at(-4, 0))).toBe(true);
  expect(power.inSameNetwork(at(6, 0), at(7, 0))).toBe(true);
});

test("a triangle connects over its second and third tile", () => {
  // a test building of size 3: a supermarket on three tiles
  (definitions.BuildingDefinition.Supermarket as { size: number }).size = 3;
  board.placeBuilding(at(0, 0), def("Supermarket"), 0, 0, 1, "up");
  // the tiles are (0,0), (1,0) and (1,-1); each house touches only one of them
  for (const neighbor of [at(2, 0), at(2, -2)]) {
    place("WoodenHouse", neighbor);
    expect(power.inSameNetwork(at(0, 0), neighbor)).toBe(true);
    clear("Forest", neighbor);
  }
});

test("the preview counts pylon construction sites, other sites still do not conduct", () => {
  place("Pylon", at(0, 0));
  board.placeBuilding(at(3, 0), def("Pylon"), 4);
  place("Pylon", at(6, 0));
  board.placeBuilding(at(0, 1), def("WoodenHouse"), 10);
  const { networks, networkOf } = power.getPreviewNetworks();
  const placed = (q: number, r: number) => board.getPlacedBuilding(at(q, r))!;
  // the site joins the two finished pylons
  expect(networkOf.get(placed(0, 0))).toBe(networkOf.get(placed(6, 0)));
  expect(networkOf.get(placed(3, 0))).toBe(networkOf.get(placed(0, 0)));
  // the site of a house does not conduct
  expect(networkOf.has(placed(0, 1))).toBe(false);
  expect(networks).toHaveLength(1);
  // the real networks do not change
  expect(power.inSameNetwork(at(0, 0), at(6, 0))).toBe(false);
});

test("the preview networks are cached per board version", () => {
  place("WoodenHouse", at(0, 0));
  const first = power.getPreviewNetworks();
  expect(power.getPreviewNetworks()).toBe(first);
  place("WoodenHouse", at(1, 0));
  expect(power.getPreviewNetworks()).not.toBe(first);
});

test("the networks are cached per board version", () => {
  place("WoodenHouse", at(0, 0));
  const first = power.getPowerNetworks();
  expect(power.getPowerNetworks()).toBe(first);
  place("WoodenHouse", at(1, 0));
  expect(power.getPowerNetworks()).not.toBe(first);
});
