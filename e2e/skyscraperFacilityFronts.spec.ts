import { test, expect } from "./fixtures";
import { finishConstruction } from "./helpers";

// center of the seven tiles, between the side panels
const center = { q: 0, r: -2 };

test("a skyscraper shows the front of a finished facility on its wing and removes it again", async ({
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
    hooks.addResources({ concrete: 2000, steel: 400, planks: 400 });
    hooks.setCameraTarget(c);
    hooks.addConstructionSite("Skyscraper", c);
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

  // under construction the wing looks as before
  await page.evaluate(
    (c) => window.__solarpunk?.startExtension(c, "Club"),
    center,
  );
  expect(await facilities()).toEqual([]);

  // finished: the front shows up after the next weekly tick
  await finishConstruction(page);
  await expect.poll(facilities, { timeout: 30_000 }).toEqual(["Club@0"]);

  // removed: the wing is plain again
  await page.evaluate(
    (c) => window.__solarpunk?.removeExtension(c, "Club"),
    center,
  );
  await expect.poll(facilities, { timeout: 30_000 }).toEqual([]);
  expect(errors).toEqual([]);
});
