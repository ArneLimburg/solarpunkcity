import { test, expect } from "./fixtures";
import {
  installClockWithNativeFrames,
  keepFed,
  seasonGroupTile,
} from "./helpers";

test("the season change spreads over four weeks, group by group", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  const tiles = [0, 1, 2, 3].map(seasonGroupTile);
  const season = (group: number) =>
    page.evaluate(
      (tile) => window.__solarpunk!.getForestSeason(tile),
      tiles[group],
    );
  const material = (group: number) =>
    page.evaluate(
      (tile) => window.__solarpunk!.getTileMaterial(tile),
      tiles[group],
    );
  const runWeeks = async (weeks: number) => {
    for (let week = 0; week < weeks; week++) {
      await page.clock.runFor(1000);
    }
  };

  // the game starts on 1 January: snow and bare crowns everywhere
  for (const group of [0, 1, 2, 3]) {
    await expect
      .poll(() => season(group))
      .toMatchObject({ group, deciduousVisible: false, snow: true });
    // the snow floor still counts as forest floor
    expect(await material(group)).toBe("forestFloor");
  }

  // week 9 is the first week of March: group 0 changes first
  await runWeeks(9);
  await expect
    .poll(() => season(0))
    .toMatchObject({ month: 2, deciduousVisible: false, snow: false });
  await expect
    .poll(() => season(3))
    .toMatchObject({ month: 1, deciduousVisible: false, snow: true });

  // from week 12 on all groups show March
  await runWeeks(3);
  for (const group of [0, 1, 2, 3]) {
    await expect
      .poll(() => season(group), { timeout: 20_000 })
      .toMatchObject({ month: 2, snow: false });
  }

  // in April and May the deciduous crowns are visible again on all tiles
  await runWeeks(5);
  for (const group of [0, 1, 2, 3]) {
    await expect
      .poll(() => season(group), { timeout: 20_000 })
      .toMatchObject({ deciduousVisible: true, snow: false });
  }
});
