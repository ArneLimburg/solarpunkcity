import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  selectBuilding,
  tilePosition,
} from "./helpers";

test("a battery storage is built through the menu and the HUD shows its stored energy", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => {
    window.__solarpunk?.unlockAll();
    window.__solarpunk?.addResources({ planks: 20 });
  });
  const coords = { q: 1, r: 0 };
  const built = async () =>
    (await buildingAt(page, coords)) === "BatteryStorage";
  // a click can miss while the scene is still settling: select and click again
  await expect(async () => {
    if (await built()) return;
    // clears the selection of the last try, which selecting again would toggle off
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Energy", "Battery storage");
    // the details of the selected type list its storage figures
    const { x, y } = await tilePosition(page, coords);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect.poll(built, { timeout: 8000 }).toBe(true);
  }).toPass({ timeout: 90_000 });
  await finishConstruction(page);
  // the next weekly tick reports the storage
  await expect(page.getByTestId("status-stored-energy")).toHaveText(
    /\d+ \/ 40$/,
    { timeout: 30_000 },
  );
  await page.getByTestId("hud-energy-button").click();
  await expect(
    page.getByTestId("hud-energy").getByTestId("row-Stored energy"),
  ).toContainText("/ 40");
});

test("the details panel of a battery storage shows its figures", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // a tile clear of the HUD and of the panels at the sides of the 800x600 viewport
  const coords = { q: -2, r: 1 };
  await page.evaluate((c) => window.__solarpunk?.addBatteryStorage(c), coords);
  const { x, y } = await tilePosition(page, coords);
  await expect(async () => {
    // a tap on the selected building toggles it off, so start without selection
    await page.keyboard.press("Escape");
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect(
      page.getByTestId("building-info").getByTestId("info-energy-storage"),
    ).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByTestId("info-storage-charge")).toContainText("/ 40");
  await expect(page.getByTestId("info-storage-limits")).toContainText("40");
  await expect(page.getByTestId("info-storage-efficiency")).toContainText(
    "90 %",
  );
});
