import { test, expect } from "./fixtures";
import { finishConstruction, grantWood, keepFed } from "./helpers";

const highRise = { q: 2, r: -1 };
// the wing with the tile index 5 is the tile south-east of the center
const wing = { q: highRise.q, r: highRise.r + 1 };

test("barrier boards stand in front of the wing of a facility under construction until it is cancelled", async ({
  page,
}) => {
  test.slow();
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await keepFed(page);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ planks: 200, concrete: 200, steel: 50 });
    hooks.addConstructionSite("HighRise", c);
    hooks.showSettlers(0);
  }, highRise);
  await finishConstruction(page);
  const barriers = () => page.evaluate(() => window.__solarpunk!.getBarriers());
  expect(await barriers()).toEqual([]);

  const ordered = await page.evaluate(
    (c) => window.__solarpunk!.startExtension(c, "Supermarket", 5),
    highRise,
  );
  expect(ordered).toBe(true);
  await expect.poll(async () => (await barriers()).length).toBe(1);
  const [boards] = await barriers();
  expect(boards).toMatchObject({
    host: "2,-1",
    extension: "Supermarket",
    tile: 5,
  });
  // they stand on the tile of the wing
  const tile = {
    x: Math.sqrt(3) * (wing.q + wing.r / 2),
    z: 1.5 * wing.r,
  };
  expect(Math.hypot(boards.x - tile.x, boards.z - tile.z)).toBeLessThan(1);

  const cancelled = await page.evaluate(
    (c) => window.__solarpunk!.cancelExtension(c, "Supermarket"),
    highRise,
  );
  expect(cancelled).toBe(true);
  await expect.poll(async () => (await barriers()).length).toBe(0);
});
