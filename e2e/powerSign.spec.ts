import { test, expect } from "./fixtures";

const SAWMILL = { q: 3, r: 0 };

test("a separate sawmill gets a sign that disappears once pylons connect it", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const signs = () =>
    page.evaluate(() => window.__solarpunk!.getPowerSignStats());
  expect(await signs()).toMatchObject({ centers: [], meshes: 0 });

  // a solar field far from the sawmill: energy is achieved, but the sawmill is
  // not connected to it
  await page.evaluate((sawmill) => {
    window.__solarpunk!.setWeatherOverride({ sun: 1, wind: 1 });
    window.__solarpunk!.addSolarField({ q: 9, r: 0 });
    window.__solarpunk!.addResources({ wood: 100 });
    window.__solarpunk!.addConstructionSite("Sawmill", sawmill);
    window.__solarpunk!.finishConstruction();
  }, SAWMILL);
  await expect
    .poll(async () => (await signs()).centers, { timeout: 60_000 })
    .toEqual([SAWMILL]);
  // all signs together are one draw call
  expect((await signs()).meshes).toBe(1);

  // two pylons connect the sawmill to the solar field
  await page.evaluate(() => {
    window.__solarpunk!.addPylon({ q: 4, r: 0 });
    window.__solarpunk!.addPylon({ q: 8, r: 0 });
  });
  await expect
    .poll(async () => (await signs()).centers, { timeout: 60_000 })
    .toEqual([]);
  expect((await signs()).meshes).toBe(0);
  expect(errors).toEqual([]);
});
