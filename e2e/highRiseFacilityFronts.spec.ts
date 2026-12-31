import { test, expect } from "./fixtures";
import { finishConstruction, modelDrawCalls } from "./helpers";

// center of the seven tiles, between the side panels
const center = { q: 0, r: -2 };

test("a high-rise shows the fronts of its finished facilities on their wings and removes them again", async ({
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
    hooks.addConstructionSite("HighRise", c);
  }, center);
  await finishConstruction(page);
  const facilities = () =>
    page.evaluate(
      (c) =>
        window.__solarpunk
          ?.getModelFronts(c)
          ?.map(({ facility, tile }) => `${facility}@${tile}`),
      center,
    );
  await expect.poll(facilities, { timeout: 60_000 }).toEqual([]);
  const plain = await modelDrawCalls(page, "HighRise");

  // under construction the wings look as before
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.startExtension(c, "Club");
    hooks.startExtension(c, "Cinema");
  }, center);
  expect(await facilities()).toEqual([]);

  // finished: both fronts show up after the next weekly tick, each on the
  // wing of its own tile (the first free wing, in order of ordering)
  await finishConstruction(page);
  await expect
    .poll(facilities, { timeout: 30_000 })
    .toEqual(["Club@0", "Cinema@1"]);
  // at most 3 additional draw calls per facility type
  const both = await modelDrawCalls(page, "HighRise");
  expect(both).toBeGreaterThan(plain);
  expect(both).toBeLessThanOrEqual(plain + 6);

  // removed: the wing of the club is plain again, the cinema is unchanged
  await page.evaluate(
    (c) => window.__solarpunk?.removeExtension(c, "Club"),
    center,
  );
  await expect.poll(facilities, { timeout: 30_000 }).toEqual(["Cinema@1"]);
  const one = await modelDrawCalls(page, "HighRise");
  expect(one).toBeLessThan(both);
  expect(one).toBeGreaterThan(plain);
  expect(errors).toEqual([]);
});
