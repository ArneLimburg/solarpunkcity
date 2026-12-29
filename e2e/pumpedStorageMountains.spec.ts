import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  selectBuilding,
  tilePosition,
} from "./helpers";

// the middle of the three mountain rows behind the edge, left of the valley of the river
const center = { q: 12, r: -32 };

test("the pumped storage plant is built in the mountains through the menu and opens its panel", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => {
    window.__solarpunk?.unlockAll();
    window.__solarpunk?.addResources({
      planks: 200,
      concrete: 400,
      steel: 40,
    });
  });
  // the mountain tile is on the screen
  await page.evaluate(
    (tile) => window.__solarpunk!.setCameraTarget(tile),
    center,
  );
  await expect
    .poll(async () => {
      const target = await page.evaluate(() =>
        window.__solarpunk!.getCameraTarget(),
      );
      return Math.hypot(
        target.x - Math.sqrt(3) * (center.q + center.r / 2),
        target.z - 1.5 * center.r,
      );
    })
    .toBeLessThan(1);

  const built = async () =>
    (await buildingAt(page, center)) === "PumpedStorage";
  await expect(async () => {
    if (await built()) return;
    // clears the selection of the last try, which selecting again would toggle off
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Energy", "Pumped storage plant");
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect.poll(built, { timeout: 8000 }).toBe(true);
  }).toPass({ timeout: 90_000 });
  await finishConstruction(page);

  // tapping the finished plant opens its panel
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect(page.getByTestId("building-info")).toBeVisible({
      timeout: 3000,
    });
  }).toPass({ timeout: 60_000 });
});
