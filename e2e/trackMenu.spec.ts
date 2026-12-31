import { test, expect } from "./fixtures";
import {
  buildingAt,
  isUnderConstruction,
  selectBuilding,
  tilePosition,
} from "./helpers";

// the river runs at q = 4 in row 0: both tiles are on land west of it; they lie
// in the upper half of the screen (the camera looks at a tile further south),
// because on a phone the info panel of the chosen track covers the lower half
const first = { q: 1, r: -1 };
const second = { q: 2, r: -1 };

test("on a phone the track is chosen in the menu and built tile by tile", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => {
    window.__solarpunk!.unlockAll();
    window.__solarpunk!.addResources({ steel: 20, planks: 20, wood: 20 });
  });
  await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), {
    q: 1,
    r: 2,
  });
  // a click can miss while the scene is still settling: select and click again
  await expect(async () => {
    await page.keyboard.press("Escape");
    for (const tile of [first, second]) {
      if ((await buildingAt(page, tile)) === "Track") continue;
      // the phone menu closes after each build: choose the track again
      await selectBuilding(page, "Mobility", "Track");
      const { x, y } = await tilePosition(page, tile);
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.click(x, y);
    }
    await expect
      .poll(() => buildingAt(page, second), { timeout: 5000 })
      .toBe("Track");
    expect(await buildingAt(page, first)).toBe("Track");
  }).toPass({ timeout: 60_000 });
  expect(await isUnderConstruction(page, first)).toBe(true);
  expect(await isUnderConstruction(page, second)).toBe(true);
  expect(errors).toEqual([]);
});
