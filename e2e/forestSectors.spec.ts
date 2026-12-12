import { test, expect } from "./fixtures";

test("far forest sectors show canopies, the sectors around the camp show trees", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);

  // sets the distance on every attempt, so that a camera moved in the meantime cannot
  // keep a level; the sectors are read in one snapshot
  const sectors = async (radius: number) => {
    await page.evaluate((r) => window.__solarpunk!.setCameraRadius(r), radius);
    return page.evaluate(() => window.__solarpunk!.getForestSectors());
  };

  // full zoom distance: every sector farther than 60 units shows canopies and no trees
  await expect
    .poll(async () => {
      const list = await sectors(90);
      const far = list.filter((s) => (s.distance ?? 0) >= 60);
      return {
        any: far.length > 0,
        onlyCanopies: far.every((s) => s.canopies && !s.trees),
      };
    })
    .toEqual({ any: true, onlyCanopies: true });

  // start view: the sectors around the camp show trees and no canopies
  await expect
    .poll(async () => {
      const list = await sectors(30);
      const near = list.filter((s) => (s.distance ?? Infinity) < 55);
      return {
        any: near.length > 0,
        onlyTrees: near.every((s) => s.trees && !s.canopies),
      };
    })
    .toEqual({ any: true, onlyTrees: true });
  expect(errors).toEqual([]);
});
