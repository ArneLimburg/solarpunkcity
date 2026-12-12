import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  selectBuilding,
  tilePosition,
} from "./helpers";

test("the rooftop rotor of an apartment building stands still on the site and turns when finished", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  // between the 320 px wide panels at the left and the right of the viewport
  const tile = { q: -1, r: 0 };
  await expect(async () => {
    // clears the selection of the last try, which selecting again would toggle off
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Residential", "Apartment building");
    const { x, y } = await tilePosition(page, tile);
    await page.mouse.move(x, y, { steps: 5 });
    // the click only builds once the ring has followed the pointer
    await expect
      .poll(
        () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
        { timeout: 15_000 },
      )
      .toBe(1);
    await page.mouse.click(x, y);
    await expect
      .poll(() => buildingAt(page, tile), { timeout: 8000 })
      .toBe("AppartmentBuilding");
  }).toPass({ timeout: 90_000 });
  const matrix = () =>
    page.evaluate((c) => window.__solarpunk?.getRotorMatrix(c), tile);
  // under construction the rotor stands still: it has no turning rotor
  await page.waitForTimeout(300);
  expect(await matrix()).toBeUndefined();
  await finishConstruction(page);
  await expect.poll(matrix, { timeout: 30_000 }).toHaveLength(16);
  const before = await matrix();
  // the rotor turns between two frames (frames are slow in CI)
  await expect
    .poll(async () => (await matrix())?.join(), { timeout: 30_000 })
    .not.toBe(before?.join());
  expect(errors).toEqual([]);
});
