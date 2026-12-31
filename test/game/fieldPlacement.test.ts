import { beforeEach, expect, test, vi } from "vitest";
import { ring } from "../../src/view/3d/farms";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let extensions: typeof import("../../src/engine/extensions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  extensions = await import("../../src/engine/extensions");
});

const center = { q: 2, r: 5 };

// a finished farm, or a construction site of it
function farm(site = false, type: "Farm" | "AgroIndustrial" = "Farm") {
  const building = definitions.BuildingDefinition[type];
  board.placeBuilding(center, building, site ? building.cost.labor : undefined);
  return board.getPlacedBuilding(center)!;
}

// the tile of a field of the farm
function field(index: number, type: "Farm" | "AgroIndustrial" = "Farm") {
  const { dq, dr } = extensions.getFieldOffsets(type)[index];
  return { q: center.q + dq, r: center.r + dr };
}

test("the fields are the ring tiles in the order of the models", () => {
  for (const [type, distance] of [
    ["Farm", 1],
    ["AgroIndustrial", 2],
  ] as const) {
    const offsets = extensions.getFieldOffsets(type);
    expect(offsets).toHaveLength(extensions.getFieldCount(type));
    expect(offsets).toEqual(
      ring(distance).map(({ dq, dr }: { dq: number; dr: number }) => ({
        dq,
        dr,
      })),
    );
    offsets.forEach(({ dq, dr }, index) =>
      expect(extensions.getFieldIndex(type, dq, dr)).toBe(index),
    );
  }
  expect(extensions.getFieldOffsets("Well")).toEqual([]);
  expect(extensions.getFieldIndex("Farm", 0, 0)).toBeUndefined();
});

test("a free field of a finished farm has no obstacle", () => {
  game.unlockAll();
  const host = farm();
  expect(game.getPlacementObstacle("SolarField", field(3))).toBeUndefined();
  expect(game.canBuild("SolarField", field(3))).toBe(true);
  expect(game.getExtensionTarget("SolarField", field(3))).toEqual({
    host,
    extension: "FieldSolar",
    field: 3,
  });
});

test("the reasons why a tile does not work", () => {
  game.unlockAll();
  farm(true);
  expect(game.getPlacementObstacle("SolarField", field(0))).toEqual({
    kind: "extension",
    reason: "underConstruction",
  });
  expect(game.canBuild("SolarField", field(0))).toBe(false);
  board.clearTile(center);

  farm();
  expect(game.getPlacementObstacle("SolarField", center)).toEqual({
    kind: "extension",
    reason: "notField",
  });

  expect(game.buildExtension("SolarField", field(1))).toBe(true);
  expect(game.getPlacementObstacle("SolarField", field(1))).toEqual({
    kind: "extension",
    reason: "taken",
  });
  expect(game.getPlacementObstacle("SolarField", field(2))).toBeUndefined();
});

test("a finished field is taken", () => {
  game.unlockAll();
  const host = farm();
  host.fields = [4];
  expect(game.getPlacementObstacle("SolarField", field(4))).toEqual({
    kind: "extension",
    reason: "taken",
  });
});

test("without planks the order is locked", () => {
  farm();
  expect(game.getPlacementObstacle("SolarField", field(0))).toEqual({
    kind: "extension",
    reason: "locked",
  });
  expect(game.canBuild("SolarField", field(0))).toBe(false);
  expect(game.buildExtension("SolarField", field(0))).toBe(false);
});

test("the order leaves the farm standing and covers exactly this field", () => {
  game.unlockAll();
  const host = farm(false, "AgroIndustrial");
  const tile = field(7, "AgroIndustrial");
  game.build("SolarField", tile);
  expect(board.getPlacedBuilding(center)).toBe(host);
  expect(board.getPlacedBuilding(tile)).toBe(host);
  expect(
    board.getExtensionSites().map(({ host: h, tile: t }) => [h, t]),
  ).toEqual([[host, 7]]);
});

test("a type or tile that extends nothing is built as before", () => {
  game.unlockAll();
  expect(game.getExtensionTarget("Farm", center)).toBeUndefined();
  // a free tile has no building to extend
  expect(game.getExtensionTarget("SolarField", { q: 8, r: 8 })).toBeUndefined();
  // a building without fields takes no solar field as extension
  board.placeBuilding(center, definitions.BuildingDefinition.Well);
  expect(game.getExtensionTarget("SolarField", center)).toBeUndefined();
  expect(game.buildExtension("SolarField", center)).toBe(false);
});
