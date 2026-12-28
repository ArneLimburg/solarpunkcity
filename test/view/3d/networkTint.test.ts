import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../../src/engine/board");
let power: typeof import("../../../src/engine/powerNetwork");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let tint: typeof import("../../../src/view/3d/networkTint");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  power = await import("../../../src/engine/powerNetwork");
  definitions = await import("../../../src/engine/gameDefinitions");
  tint = await import("../../../src/view/3d/networkTint");
});

const place = (
  type: import("../../../src/engine/gameDefinitions").BuildingType,
  q: number,
  r: number,
) => board.placeBuilding({ q, r }, definitions.BuildingDefinition[type]);

test("every tile of a network has the color of its network", () => {
  place("WoodenHouse", 0, 0);
  place("Sawmill", 1, 0);
  place("Supermarket", 6, 0);
  const tiles = tint.getNetworkTints(power.getPowerNetworks().networks);
  const colorAt = (q: number, r: number) =>
    tiles.find((tile) => tile.q === q && tile.r === r)?.color;
  expect(colorAt(0, 0)).toBe(colorAt(1, 0));
  expect(colorAt(6, 0)).not.toBe(colorAt(0, 0));
  expect(colorAt(3, 0)).toBeUndefined();
});

test("a large building tints all its tiles, with more networks than colors the colors repeat", () => {
  place("LargeSchool", 0, 0);
  const count = tint.NETWORK_COLORS.length + 1;
  for (let i = 1; i <= count; i++) {
    place("Supermarket", 3 * i + 4, 0);
  }
  const tiles = tint.getNetworkTints(power.getPowerNetworks().networks);
  expect(tiles.filter(({ color }) => color === 0)).toHaveLength(7 + 1);
  expect(new Set(tiles.map(({ color }) => color)).size).toBe(
    tint.NETWORK_COLORS.length,
  );
  expect(Math.max(...tiles.map(({ color }) => color))).toBe(
    tint.NETWORK_COLORS.length - 1,
  );
});
