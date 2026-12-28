import { test, expect } from "./fixtures";
import { finishConstruction, grantWood, modelDrawCalls } from "./helpers";

test("an apartment building shows the front of its ground-floor facility, loses it on removal and keeps its rotor turning", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  const house = { q: -4, r: 3 };
  const other = { q: -6, r: 3 };
  await page.evaluate(
    ([a, b]) => {
      const hooks = window.__solarpunk!;
      hooks.unlockAll();
      hooks.setWeatherOverride({ sun: 1, wind: 1 });
      hooks.addResources({ planks: 200, steel: 20 });
      hooks.addConstructionSite("AppartmentBuilding", a);
      hooks.addConstructionSite("AppartmentBuilding", b);
    },
    [house, other],
  );
  await finishConstruction(page);
  const facility = (coords: { q: number; r: number }) =>
    page.evaluate((c) => window.__solarpunk?.getModelFacility(c), coords);
  const rotor = (coords: { q: number; r: number }) =>
    page.evaluate((c) => window.__solarpunk?.getRotorMatrix(c), coords);
  await expect.poll(() => rotor(house)).toHaveLength(16);
  expect(await facility(house)).toBeUndefined();
  expect(await facility(other)).toBeUndefined();

  // under construction the house looks as before
  await page.evaluate(
    (c) => window.__solarpunk?.startExtension(c, "Club"),
    house,
  );
  expect(await facility(house)).toBeUndefined();

  // finished: the front shows up after the next weekly tick
  await finishConstruction(page);
  await expect.poll(() => facility(house), { timeout: 30_000 }).toBe("Club");
  expect(await facility(other)).toBeUndefined();
  // opaque, glass and glow, plus the plain house with its tower: at most 3
  // draw calls for the variant, whatever the number of houses
  expect(await modelDrawCalls(page, "AppartmentBuilding")).toBeLessThanOrEqual(
    4,
  );
  // the rotor keeps turning
  await page.evaluate((c) => window.__solarpunk?.setCameraTarget(c), house);
  const before = (await rotor(house))?.join();
  await expect
    .poll(async () => (await rotor(house))?.join(), { timeout: 30_000 })
    .not.toBe(before);

  // removed: the front disappears
  await page.evaluate(
    (c) => window.__solarpunk?.removeExtension(c, "Club"),
    house,
  );
  await expect.poll(() => facility(house), { timeout: 30_000 }).toBeUndefined();
  expect(errors).toEqual([]);
});
