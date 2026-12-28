import { test, expect } from "./fixtures";
import { tilePosition } from "./helpers";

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

test("the panel of a separate sawmill says it is not connected until pylons connect it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((sawmill) => {
    window.__solarpunk!.setWeatherOverride({ sun: 1, wind: 1 });
    window.__solarpunk!.addSolarField({ q: 9, r: 0 });
    window.__solarpunk!.addResources({ wood: 100 });
    window.__solarpunk!.addConstructionSite("Sawmill", sawmill);
    window.__solarpunk!.finishConstruction();
  }, SAWMILL);
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.__solarpunk!.getPowerSignStats()))
          .centers,
      { timeout: 60_000 },
    )
    .toEqual([SAWMILL]);

  const reason = page.getByTestId("info-no-energy-reason");
  // tap the sawmill until its panel shows the reason
  await expect(async () => {
    const { x, y } = await tilePosition(page, SAWMILL);
    await page.mouse.click(x, y);
    await expect(reason).toContainText("Not connected to a power plant", {
      timeout: 2_000,
    });
  }).toPass({ timeout: 60_000 });

  await page.evaluate(() => {
    window.__solarpunk!.addPylon({ q: 4, r: 0 });
    window.__solarpunk!.addPylon({ q: 8, r: 0 });
  });
  await expect(reason).toHaveCount(0, { timeout: 60_000 });
});
