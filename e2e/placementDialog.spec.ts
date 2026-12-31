import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { GRID_RADIUS, getRiverCourse } from "../src/engine/board";
import { buildingAt, grantWood, selectBuilding, tilePosition } from "./helpers";

const river = getRiverCourse(GRID_RADIUS).find(({ r }) => r === 0)!;
// a free forest tile on the screen, away from the settlers' camp
const free = [-3, 3, -4, 4]
  .map((dq) => ({ q: river.q + dq, r: 0 }))
  .find(({ q }) => Math.abs(q) > 1)!;

async function setup(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await selectBuilding(page, "Supplies", "Organic homestead");
}

const dialog = (page: Page) => page.getByTestId("placement-dialog");

async function clickTile(page: Page, tile: { q: number; r: number }) {
  const { x, y } = await tilePosition(page, tile);
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.click(x, y);
}

// a click can miss while the map moves on a slow runner, so click again
async function openDialog(page: Page, open: () => Promise<void>) {
  await expect(async () => {
    if (!(await dialog(page).isVisible())) {
      await open();
    }
    await expect(dialog(page)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 60_000 });
}

test("a click on the river names the reason, OK keeps the selection", async ({
  page,
}) => {
  test.slow();
  await setup(page);
  await openDialog(page, () => clickTile(page, river));
  await expect(dialog(page)).toContainText("cannot be built here");
  await expect(page.getByTestId("placement-reason")).toHaveText(
    "The river is in the way.",
  );
  await expect(page.getByTestId("placement-ok")).toBeFocused();
  expect(await buildingAt(page, river)).toBe("River");
  await page.getByTestId("placement-ok").click();
  await expect(dialog(page)).toBeHidden();
  // the building is still selected: a free tile builds it
  await expect(async () => {
    if ((await buildingAt(page, free)) !== "OrganicHomestead") {
      await clickTile(page, free);
    }
    expect(await buildingAt(page, free)).toBe("OrganicHomestead");
  }).toPass({ timeout: 30_000 });
});

test("Escape closes only the dialog and keeps the selection", async ({
  page,
}) => {
  test.slow();
  await setup(page);
  await openDialog(page, () => clickTile(page, river));
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(async () => {
    if ((await buildingAt(page, free)) !== "OrganicHomestead") {
      await clickTile(page, free);
    }
    expect(await buildingAt(page, free)).toBe("OrganicHomestead");
  }).toPass({ timeout: 30_000 });
});

test("a double click on a free tile builds and opens no dialog", async ({
  page,
}) => {
  test.slow();
  await setup(page);
  await expect(async () => {
    if ((await buildingAt(page, free)) !== "OrganicHomestead") {
      const { x, y } = await tilePosition(page, free);
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.dblclick(x, y);
    }
    expect(await buildingAt(page, free)).toBe("OrganicHomestead");
  }).toPass({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await expect(dialog(page)).toBeHidden();
});

test.describe("phone", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 640 } });

  test("the second tap on the river opens a dialog that fits the screen", async ({
    page,
  }) => {
    test.slow();
    await setup(page);
    const tap = async () => {
      const { x, y } = await tilePosition(page, river);
      await page.touchscreen.tap(x, y);
    };
    // the first tap only moves the red ring there (tap again if it missed)
    await expect(async () => {
      if (!(await page.evaluate(() => window.__solarpunk!.isRingBlocked()))) {
        await tap();
      }
      expect(
        await page.evaluate(() => window.__solarpunk!.isRingBlocked()),
      ).toBe(true);
    }).toPass({ timeout: 30_000 });
    await expect(dialog(page)).toBeHidden();
    await openDialog(page, tap);
    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await page.getByTestId("placement-ok").click();
    await expect(dialog(page)).toBeHidden();
  });
});
