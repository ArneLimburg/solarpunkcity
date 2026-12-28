import { expect, test } from "vitest";
import { TILE_TOP } from "../../../src/engine/hexGeometry";
import { pickTower } from "../../../src/view/3d/towerPick";
import { SKYSCRAPER_HEIGHT } from "../../../src/view/3d/skyscraper";

const tower = { x: 0, y: TILE_TOP, z: 0 };
const other = { x: 20, y: TILE_TOP, z: 0 };

test("a ray through the roof of the tower hits it", () => {
  const origin = { x: 0, y: SKYSCRAPER_HEIGHT + 5, z: 10 };
  const direction = { x: 0, y: -0.5, z: -1 };
  expect(pickTower(origin, direction, [other, tower])).toBe(1);
});

test("a ray beside the tower misses", () => {
  const origin = { x: 5, y: 10, z: 10 };
  expect(pickTower(origin, { x: 0, y: -0.5, z: -1 }, [tower])).toBe(-1);
});

test("a ray straight down parallel to the sides hits only inside the box", () => {
  const down = { x: 0, y: -1, z: 0 };
  expect(pickTower({ x: 0.1, y: 20, z: 0 }, down, [tower])).toBe(0);
  expect(pickTower({ x: 3, y: 20, z: 0 }, down, [tower])).toBe(-1);
  expect(pickTower({ x: 0, y: 20, z: 3 }, down, [tower])).toBe(-1);
});

test("the nearest tower wins", () => {
  const direction = { x: 1, y: 0, z: 0 };
  const origin = { x: -5, y: 3, z: 0 };
  expect(pickTower(origin, direction, [other, tower])).toBe(1);
  expect(
    pickTower({ x: 30, y: 3, z: 0 }, { x: -1, y: 0, z: 0 }, [tower, other]),
  ).toBe(1);
});

test("no towers, no hit", () => {
  expect(pickTower({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, [])).toBe(-1);
});
