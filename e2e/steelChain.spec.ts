import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  selectBuilding,
  tilePosition,
} from "./helpers";

test("a mine is built through the menu and the HUD shows ore", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  const coords = { q: 1, r: 0 };
  const built = async () => (await buildingAt(page, coords)) === "Mine";
  // a click can miss while the scene is still settling: select and click again
  await expect(async () => {
    if (await built()) return;
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Production", "Mine");
    const { x, y } = await tilePosition(page, coords);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect.poll(built, { timeout: 8000 }).toBe(true);
  }).toPass({ timeout: 90_000 });
  await finishConstruction(page);
  await expect(page.getByTestId("status-ore")).toHaveText(/\d+ \/ 100$/);
});

test("the details panel lists ore, hydrogen and steel", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await selectBuilding(page, "Production", "Steelworks");
  const panel = page.getByTestId("building-details");
  await expect(
    panel.getByTestId("details-produces").getByTestId("detail-steel"),
  ).toBeVisible();
  const consumes = panel.getByTestId("details-consumes");
  await expect(consumes.getByTestId("detail-ore")).toBeVisible();
  await expect(consumes.getByTestId("detail-hydrogen")).toBeVisible();
  await selectBuilding(page, "Production", "Electrolyzer");
  await expect(panel.getByTestId("details-surplus-only")).toBeVisible();
  await expect(
    panel.getByTestId("details-produces").getByTestId("detail-hydrogen"),
  ).toBeVisible();
});
