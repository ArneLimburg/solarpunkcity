import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  installClockWithNativeFrames,
  selectBuilding,
  tilePosition,
} from "./helpers";

const origin = { q: 0, r: 0 };
// between the 320 px wide panels at the left and the right of the 800x600 viewport
const house = { q: -1, r: 0 };
const storage = { q: -2, r: -2 };

const info = (page: Page) => page.getByTestId("building-info");
const dialog = (page: Page) => page.getByTestId("demolish-dialog");
const woodStock = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getResources().wood);

async function click(page: Page, coords: { q: number; r: number }) {
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
}

// builds a finished wooden house on a tile (the clock stands still)
async function buildHouse(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await selectBuilding(page, "Residential", "Wooden house");
  const { x, y } = await tilePosition(page, house);
  await page.mouse.move(x, y, { steps: 5 });
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk?.getRingTiles().length))
    .toBe(1);
  await page.mouse.click(x, y);
  await expect.poll(() => buildingAt(page, house)).toBe("WoodenHouse");
  await page.keyboard.press("Escape");
  await finishConstruction(page);
}

test("demolishing a wooden house shows the preview and clears the land", async ({
  page,
}) => {
  test.setTimeout(180_000);
  // no week is calculated, so the stock only changes by the demolition
  await installClockWithNativeFrames(page);
  await buildHouse(page);
  await click(page, house);
  const button = info(page).getByTestId("info-demolish");
  await expect(button).toBeEnabled();
  await expect(button).toContainText("Demolish");
  // the tooltip shows the preview
  await expect(button.locator(".tooltip")).toHaveText("Recover 5 wood");

  const before = await woodStock(page);
  await button.click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText("Demolish Wooden house?");
  await expect(dialog(page).getByTestId("demolish-recovered")).toHaveText(
    "Recover 5 wood",
  );
  await expect(dialog(page).getByTestId("demolish-movers")).toContainText(
    /resident/,
  );
  await dialog(page).getByTestId("demolish-confirm").click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(info(page)).toHaveCount(0);
  await expect.poll(() => buildingAt(page, house)).toBe("ClearedLand");
  expect(await woodStock(page)).toBe(before + 5);

  // the residents keep a home or are unhoused
  await click(page, origin);
  await info(page)
    .getByTestId("info-resident-list")
    .locator("a")
    .first()
    .click();
  await expect(page.getByTestId("settler-home")).toContainText(
    /Settlers' camp|Wooden house|Unhoused/,
  );
});

test("cancelling changes nothing and the dialog works with the keyboard", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await installClockWithNativeFrames(page);
  await buildHouse(page);
  await click(page, house);
  const before = await woodStock(page);

  // Enter on the focused button opens the dialog, Cancel is focused first
  await info(page).getByTestId("info-demolish").focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByTestId("demolish-cancel")).toBeFocused();

  // a click in the dialog does not select the tile below it
  await dialog(page).getByTestId("demolish-recovered").click();
  await expect(dialog(page)).toBeVisible();

  await dialog(page).getByTestId("demolish-cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(info(page).getByTestId("info-center")).toHaveText("-1, 0");
  expect(await buildingAt(page, house)).toBe("WoodenHouse");
  expect(await woodStock(page)).toBe(before);

  // Escape also cancels and leaves the inspector open
  await info(page).getByTestId("info-demolish").focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(info(page)).toBeVisible();
  expect(await buildingAt(page, house)).toBe("WoodenHouse");

  // Tab reaches the confirm button, Enter demolishes
  await info(page).getByTestId("info-demolish").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(dialog(page).getByTestId("demolish-confirm")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => buildingAt(page, house)).toBe("ClearedLand");
  expect(await woodStock(page)).toBe(before + 5);
});

test("the numbers of the dialog follow the game and ask again", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await buildHouse(page);
  await click(page, house);
  await info(page).getByTestId("info-demolish").click();
  await expect(dialog(page).getByTestId("demolish-recovered")).toHaveText(
    "Recover 5 wood",
  );
  await expect(dialog(page).getByTestId("demolish-lost")).toHaveCount(0);
  await expect(dialog(page).getByTestId("demolish-confirm")).toBeEnabled();

  // the stock fills up to the capacity at the next tick, nothing fits any more
  await page.evaluate(() => window.__solarpunk!.addResources({ wood: 1000 }));
  await expect(dialog(page).getByTestId("demolish-changed")).toBeVisible({
    timeout: 30_000,
  });
  await expect(dialog(page).getByTestId("demolish-confirm")).toBeDisabled();
  await expect(dialog(page).getByTestId("demolish-recovered")).toHaveText(
    "Nothing to recover",
  );
  await expect(dialog(page).getByTestId("demolish-lost")).toHaveText(
    "Lost for lack of storage: 5 wood",
  );

  // after a moment the new numbers count
  await expect(dialog(page).getByTestId("demolish-confirm")).toBeEnabled({
    timeout: 30_000,
  });
  await expect(dialog(page).getByTestId("demolish-changed")).toHaveCount(0);
  await dialog(page).getByTestId("demolish-confirm").click();
  await expect.poll(() => buildingAt(page, house)).toBe("ClearedLand");
});

test("a wood storage that cannot be removed shows a disabled button with the reason", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((coords) => {
    window.__solarpunk!.addWoodStorage(coords);
    window.__solarpunk!.addResources({ wood: 50 });
  }, storage);
  await click(page, storage);
  const button = info(page).getByTestId("info-demolish");
  await expect(button).toBeDisabled();
  await expect(info(page).getByTestId("info-demolish-reason")).toHaveText(
    /^Free \d+ wood of storage first$/,
  );
  expect(await buildingAt(page, storage)).toBe("WoodStorage");
});
