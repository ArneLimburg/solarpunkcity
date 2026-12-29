import { test, expect } from "./fixtures";
import { GRID_RADIUS, getRiverCourse } from "../src/engine/board";

type Tile = { q: number; r: number };

test("tracks show a curve, a branch, a station and a rail bridge in one mesh", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const river = getRiverCourse(GRID_RADIUS).find(({ r }) => r === 0)!;
  const x = river.q - 5;
  const end: Tile = { q: x, r: 0 };
  const bend: Tile = { q: x + 1, r: 0 };
  const south: Tile = { q: x + 1, r: 1 };
  const east: Tile = { q: x + 2, r: 0 };
  const bank: Tile = { q: river.q - 1, r: 0 };
  const shapeOf = (tile: Tile) =>
    page.evaluate((c) => window.__solarpunk!.getTrackShape(c), tile);
  const add = (tiles: Tile[]) =>
    page.evaluate(
      (list) => list.forEach((c) => window.__solarpunk!.addTrack(c)),
      tiles,
    );

  // a curve: the middle tile connects to the west (bit 3) and the south east (bit 5)
  await add([end, bend, south]);
  expect(await shapeOf(bend)).toMatchObject({ mask: 8 | 32, bridge: false });
  // the end of the line has a station
  expect(await shapeOf(end)).toMatchObject({ mask: 1, station: true });

  // a branch: a third neighbor changes the shape of the middle tile at once
  await add([east]);
  expect(await shapeOf(bend)).toMatchObject({ mask: 1 | 8 | 32 });
  await page.evaluate((c) => window.__solarpunk!.demolishBuilding(c), east);
  expect(await shapeOf(bend)).toMatchObject({ mask: 8 | 32 });
  expect(await shapeOf(east)).toBeUndefined();

  // a rail bridge on the river tile, connected to the track on its bank
  await add([bank, river]);
  expect(await shapeOf(river)).toMatchObject({
    mask: 8,
    bridge: true,
    station: false,
  });
  expect(await shapeOf(bank)).toMatchObject({ mask: 1 });

  // one mesh for all tracks, every shape built once, within the budget
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getTrackStats()))
    .toMatchObject({ tiles: 5, meshes: 1 });
  const stats = await page.evaluate(() => window.__solarpunk!.getTrackStats());
  // the cache also holds the shapes of the intermediate states, so a shape
  // that was built before is not built again
  expect(stats.shapes).toBeGreaterThan(0);
  await add([east]);
  await page.evaluate((c) => window.__solarpunk!.demolishBuilding(c), east);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getTrackStats()))
    .toMatchObject({ tiles: 5, shapes: stats.shapes });
  expect(stats.maxTriangles).toBeGreaterThan(0);
  expect(stats.maxTriangles).toBeLessThanOrEqual(1000);
  expect(errors).toEqual([]);
});
