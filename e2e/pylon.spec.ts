import { expect, test } from "./fixtures";

test("pylons within reach are joined by one cable, beyond it by none", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const cables = () =>
    page.evaluate(() => window.__solarpunk!.getCableStats().cables);
  expect(await cables()).toBe(0);

  // distance 5: one cable
  await page.evaluate(() => {
    window.__solarpunk!.addPylon({ q: -10, r: 0 });
    window.__solarpunk!.addPylon({ q: -5, r: 0 });
  });
  await expect.poll(cables).toBe(1);
  expect(
    await page.evaluate(() => window.__solarpunk!.getCableStats().meshes),
  ).toBe(1);
  expect(
    await page.evaluate(() =>
      window.__solarpunk!.getBuildingType({ q: -10, r: 0 }),
    ),
  ).toBe("Pylon");

  // distance 6 from a third pylon in another place: no cable to it
  await page.evaluate(() => {
    window.__solarpunk!.addPylon({ q: -8, r: -12 });
    window.__solarpunk!.addPylon({ q: -2, r: -12 });
  });
  await expect.poll(cables).toBe(1);
  expect(errors).toEqual([]);
});

test("a building next to a pylon gets a ground cable", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const ground = () =>
    page.evaluate(() => window.__solarpunk!.getCableStats().groundCables);
  await page.evaluate(() => window.__solarpunk!.addPylon({ q: 6, r: 6 }));
  await expect.poll(ground).toBe(0);
  await page.evaluate(() => window.__solarpunk!.addTrack({ q: 7, r: 6 }));
  await expect.poll(ground).toBe(1);
  expect(
    await page.evaluate(() => window.__solarpunk!.getCableStats().meshes),
  ).toBe(1);
  expect(errors).toEqual([]);
});
