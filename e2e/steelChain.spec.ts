import { test, expect } from "./fixtures";
import {
  buildingAt,
  buildingLabel,
  finishConstruction,
  grantWood,
  selectBuilding,
  expectStock,
  tilePosition,
} from "./helpers";

// with every resource unlocked the HUD wraps and covers the map at 800x600
test.use({ viewport: { width: 1280, height: 800 } });

test("a mine is built through the menu and the HUD shows ore", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => {
    window.__solarpunk?.unlockAll();
    // the mine costs 30 planks, a sawmill stores 20: two finished ones give room
    window.__solarpunk?.addConstructionSite("Sawmill", { q: -8, r: 0 });
    window.__solarpunk?.addConstructionSite("Sawmill", { q: -8, r: -2 });
    window.__solarpunk?.finishConstruction();
    window.__solarpunk?.addResources({ planks: 30 });
    // a mine needs a finished mine next to it behind the first mountain row
    window.__solarpunk?.addMine({ q: 12, r: -31 });
  });
  const coords = { q: 12, r: -32 };
  await page.evaluate(
    (tile) => window.__solarpunk!.setCameraTarget(tile),
    coords,
  );
  await expect
    .poll(async () => {
      const target = await page.evaluate(() =>
        window.__solarpunk!.getCameraTarget(),
      );
      return Math.hypot(
        target.x - Math.sqrt(3) * (coords.q + coords.r / 2),
        target.z - 1.5 * coords.r,
      );
    })
    .toBeLessThan(1);
  const built = async () => (await buildingAt(page, coords)) === "Mine";
  // a click can miss while the scene is still settling: select and click again
  await expect(async () => {
    if (await built()) return;
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Materials", buildingLabel("Mine"));
    const { x, y } = await tilePosition(page, coords);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect.poll(built, { timeout: 8000 }).toBe(true);
  }).toPass({ timeout: 90_000 });
  await finishConstruction(page);
  await expectStock(page, "ore", /\/ 200$/);
});

test("the details panel lists ore, hydrogen and steel", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await selectBuilding(page, "Materials", "Steelworks");
  const panel = page.getByTestId("building-details");
  await expect(
    panel.getByTestId("details-produces").getByTestId("detail-steel"),
  ).toBeVisible();
  const consumes = panel.getByTestId("details-consumes");
  await expect(consumes.getByTestId("detail-ore")).toBeVisible();
  await expect(consumes.getByTestId("detail-hydrogen")).toBeVisible();
  await selectBuilding(page, "Materials", buildingLabel("Mine"));
  await expect(panel.getByTestId("details-mine-site")).toHaveText(
    "Only in the mountains: in the first row behind the edge or next to a finished iron mine",
  );
  await selectBuilding(page, "Materials", "Quarry");
  await expect(panel.getByTestId("details-quarry-site")).toHaveText(
    "Only in the mountains: in the first row behind the edge or next to a finished quarry",
  );
  await selectBuilding(page, "Energy", "Electrolyzer");
  await expect(panel.getByTestId("details-surplus-only")).toBeVisible();
  await expect(
    panel.getByTestId("details-produces").getByTestId("detail-hydrogen"),
  ).toBeVisible();
});
