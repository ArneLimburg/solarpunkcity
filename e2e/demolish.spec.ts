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

// selects the house; the click is repeated until the inspector shows it
async function selectHouse(page: Page) {
  // with the clock standing still, an idle resident may stand on the house
  // for good and take every click: hide the figures (only the rendering, the
  // residents stay in the game) while the house is selected
  await page.evaluate(() => window.__solarpunk!.showSettlers(0));
  await expect
    .poll(
      () => page.evaluate(() => window.__solarpunk!.getSettlerStats().count),
      { timeout: 30_000 },
    )
    .toBe(0);
  try {
    await clickHouse(page);
  } finally {
    await page.evaluate(() => window.__solarpunk!.showSettlers(undefined));
  }
}

async function clickHouse(page: Page) {
  let attempt = 0;
  await expect(async () => {
    // a settler that was hit by an earlier click hides the info
    const close = page.getByRole("button", { name: "Close settler profile" });
    if ((await close.count()) > 0) {
      await close.click();
    }
    // a settler standing in front of the tile takes the click: aim elsewhere
    // leave a build mode that is still active: it would take the click
    await page.keyboard.press("Escape");
    await expect
      .poll(() => buildingAt(page, house), { timeout: 3_000 })
      .toBe("WoodenHouse");
    // a slow earlier click may have selected the house already; another click
    // on the same building would close the info again
    if ((await info(page).getByTestId("info-demolish").count()) > 0) {
      return;
    }
    if (attempt > 0) {
      // a failed attempt may have left a stale hover or selection state:
      // start over from another tile
      await click(page, origin);
    }
    const { x, y } = await tilePosition(page, house);
    const offsets = [0, 12, -12, 20, -20, 6];
    const dy = offsets[attempt++ % offsets.length];
    // a click on a forest tile closes the info and forgets the last center:
    // a click on the house that is already "open" in the app (but hidden by a
    // settler profile) would toggle it closed instead of opening it
    const empty = await tilePosition(page, storage);
    await page.mouse.move(empty.x, empty.y, { steps: 3 });
    await page.mouse.click(empty.x, empty.y);
    // hover first (the pointer handler selects on the tile it hovers)
    await page.mouse.move(x - 3, y + dy, { steps: 3 });
    await page.mouse.move(x, y + dy, { steps: 5 });
    await page.mouse.click(x, y + dy);
    await expect(info(page).getByTestId("info-demolish")).toBeVisible({
      timeout: 3_000,
    });
  }).toPass({ timeout: 90_000 });
}

// builds a finished wooden house on a tile (the clock stands still)
async function buildHouse(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await selectBuilding(page, "Residential", "Wooden house");
  const { x, y } = await tilePosition(page, house);
  // the click is repeated until the site stands (the pointer may miss the tile)
  await expect(async () => {
    await page.mouse.move(x - 3, y, { steps: 3 });
    await page.mouse.move(x, y, { steps: 5 });
    await expect
      .poll(
        () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
        { timeout: 5_000 },
      )
      .toBe(1);
    await page.mouse.click(x, y);
    await expect
      .poll(() => buildingAt(page, house), { timeout: 3_000 })
      .toBe("WoodenHouse");
  }).toPass({ timeout: 90_000 });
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
  await selectHouse(page);
  const button = info(page).getByTestId("info-demolish");
  await expect(button).toBeEnabled();
  await expect(button).toContainText("Demolish");
  // the tooltip shows the preview
  await expect(button.locator(".tooltip")).toHaveText("Recover 5 wood");

  // the settlers' camp is full, so a new resident moves into the house
  await page.evaluate(() => window.__solarpunk!.addResidents(1));
  // the panel reads the occupants when the tile is selected
  await click(page, origin);
  await selectHouse(page);
  await expect(info(page).getByTestId("info-resident-list")).toBeVisible();
  // the occupants of the house
  const occupantIds = await info(page)
    .getByTestId("info-resident-list")
    .locator("a")
    .evaluateAll((links) =>
      links.map((link) =>
        (link.getAttribute("data-testid") ?? "").replace("info-resident-", ""),
      ),
    );
  expect(occupantIds.length).toBeGreaterThan(0);

  const before = await woodStock(page);
  await button.click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText("Demolish Wooden house?");
  await expect(dialog(page).getByTestId("demolish-recovered")).toHaveText(
    "Recover 5 wood",
  );
  await expect(dialog(page).getByTestId("demolish-movers")).toHaveText(
    `${occupantIds.length} resident${occupantIds.length === 1 ? "" : "s"} must move`,
  );
  await dialog(page).getByTestId("demolish-confirm").click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(info(page)).toHaveCount(0);
  await expect.poll(() => buildingAt(page, house)).toBe("ClearedLand");
  expect(await woodStock(page)).toBe(before + 5);

  // the occupant is unhoused now: free a place in the camp and let a week pass
  await click(page, origin);
  const campFirst = await info(page)
    .getByTestId("info-resident-list")
    .locator("a")
    .first()
    .getAttribute("data-testid");
  await page.evaluate(
    (id) => {
      window.__solarpunk!.expireResident(id);
      window.__solarpunk!.addResources({ food: 1000 });
    },
    Number(campFirst!.replace("info-resident-", "")),
  );
  await page.clock.runFor(1000);
  // the panel reads the occupants when the tile is selected
  await click(page, storage);
  await click(page, origin);
  const resident = info(page).getByTestId(`info-resident-${occupantIds[0]}`);
  await expect(async () => {
    const next = info(page).getByTestId("info-resident-next");
    if (!(await resident.isVisible()) && (await next.isEnabled())) {
      await next.click();
    }
    await expect(resident).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await resident.click();
  await expect(page.getByTestId("settler-home")).toContainText(
    /Settlers' camp|Unhoused/,
  );
  await expect(page.getByTestId("settler-home")).not.toContainText(
    "Wooden house",
  );
});

test("cancelling changes nothing and the dialog works with the keyboard", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await installClockWithNativeFrames(page);
  await buildHouse(page);
  await selectHouse(page);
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
  // the clock stands still, so no settler or tick disturbs the selection
  await installClockWithNativeFrames(page);
  await buildHouse(page);
  await selectHouse(page);
  await info(page).getByTestId("info-demolish").click();
  await expect(dialog(page).getByTestId("demolish-recovered")).toHaveText(
    "Recover 5 wood",
  );
  await expect(dialog(page).getByTestId("demolish-lost")).toHaveCount(0);
  await expect(dialog(page).getByTestId("demolish-confirm")).toBeEnabled();

  // the stock fills up to the capacity at the next tick, nothing fits any more
  await page.evaluate(() => window.__solarpunk!.addResources({ wood: 1000 }));
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(dialog(page).getByTestId("demolish-changed")).toBeVisible({
      timeout: 1_000,
    });
  }).toPass({ timeout: 30_000 });
  await expect(dialog(page).getByTestId("demolish-confirm")).toBeDisabled();
  await expect(dialog(page).getByTestId("demolish-recovered")).toHaveText(
    "Nothing to recover",
  );
  await expect(dialog(page).getByTestId("demolish-lost")).toHaveText(
    "Lost for lack of storage: 5 wood",
  );

  // after a moment the new numbers count
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(dialog(page).getByTestId("demolish-confirm")).toBeEnabled({
      timeout: 1_000,
    });
  }).toPass({ timeout: 30_000 });
  await expect(dialog(page).getByTestId("demolish-changed")).toHaveCount(0);
  await dialog(page).getByTestId("demolish-confirm").click();
  await expect.poll(() => buildingAt(page, house)).toBe("ClearedLand");
});

test("a wood storage with too much stock is removed and the wood is lost", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((coords) => {
    window.__solarpunk!.addWoodStorage(coords);
    window.__solarpunk!.addResources({ wood: 1000 });
  }, storage);
  await click(page, storage);
  const button = info(page).getByTestId("info-demolish");
  await expect(button).toBeEnabled();
  await button.click();
  await expect(dialog(page).getByTestId("demolish-lost")).toHaveText(
    /^Lost for lack of storage: \d+ wood$/,
  );
  await expect(dialog(page).getByTestId("demolish-confirm")).toBeEnabled();
  await dialog(page).getByTestId("demolish-confirm").click();
  await expect.poll(() => buildingAt(page, storage)).toBe("ClearedLand");
});

test("a construction site is demolished through the panel and its blueprint goes", async ({
  page,
}) => {
  test.setTimeout(180_000);
  // the clock stands still, so no week finishes the site meanwhile
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((coords) => {
    window.__solarpunk!.addConstructionSite("WoodenHouse", coords);
    window.__solarpunk!.showSettlers(0);
  }, storage);
  const blueprint = () =>
    page.evaluate(
      (c) => window.__solarpunk!.getSiteFill(c) !== undefined,
      storage,
    );
  await expect.poll(blueprint, { timeout: 60_000 }).toBe(true);
  await expect(async () => {
    await click(page, origin);
    await click(page, storage);
    await expect(info(page).getByTestId("info-demolish")).toBeVisible({
      timeout: 3_000,
    });
  }).toPass({ timeout: 60_000 });

  // cancel changes nothing
  await info(page).getByTestId("info-demolish").click();
  await expect(dialog(page).getByTestId("demolish-work")).toHaveText(
    "The work done so far is lost.",
  );
  await dialog(page).getByTestId("demolish-cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await buildingAt(page, storage)).toBe("WoodenHouse");
  expect(await blueprint()).toBe(true);

  await info(page).getByTestId("info-demolish").click();
  await dialog(page).getByTestId("demolish-confirm").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(info(page)).toHaveCount(0);
  await expect.poll(() => buildingAt(page, storage)).toBe("ClearedLand");
  await expect.poll(blueprint).toBe(false);
});
