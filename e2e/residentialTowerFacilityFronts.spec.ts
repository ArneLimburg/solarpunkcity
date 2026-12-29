import { test, expect } from "./fixtures";
import { finishConstruction, modelDrawCalls } from "./helpers";

// westernmost tile of the triangle, between the side panels
const center = { q: 0, r: -2 };

test("a residential tower shows the fronts of its finished facilities on two wings and removes one again", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.setWeatherOverride({ sun: 1, wind: 1 });
    hooks.addResources({ concrete: 600, steel: 120, planks: 200 });
    hooks.setCameraTarget(c);
    hooks.addResidentialTower(c, "down");
  }, center);
  const fronts = () =>
    page.evaluate((c) => window.__solarpunk?.getModelFronts(c), center);
  await expect.poll(fronts, { timeout: 60_000 }).toEqual([]);
  const plain = await modelDrawCalls(page, "ResidentialTower");

  // under construction the wings look as before
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.startExtension(c, "Club");
    hooks.startExtension(c, "Cinema");
  }, center);
  expect(await fronts()).toEqual([]);

  // finished: both fronts show up after the next weekly tick, each on the
  // wing of its own tile
  await finishConstruction(page);
  await expect.poll(fronts, { timeout: 30_000 }).toEqual([
    { facility: "Club", tile: 0 },
    { facility: "Cinema", tile: 1 },
  ]);
  // at most 3 additional draw calls per facility type
  const both = await modelDrawCalls(page, "ResidentialTower");
  expect(both).toBeGreaterThan(plain);
  expect(both).toBeLessThanOrEqual(plain + 6);

  // removed: the wing of the club is plain again, the cinema is unchanged
  await page.evaluate(
    (c) => window.__solarpunk?.removeExtension(c, "Club"),
    center,
  );
  await expect
    .poll(fronts, { timeout: 30_000 })
    .toEqual([{ facility: "Cinema", tile: 1 }]);
  const one = await modelDrawCalls(page, "ResidentialTower");
  expect(one).toBeLessThan(both);
  expect(one).toBeGreaterThan(plain);
  expect(errors).toEqual([]);
});
