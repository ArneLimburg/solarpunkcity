import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { getArea } from "../src/engine/areas";
import { isOnBoard, type HexCoordinates } from "../src/engine/board";
import {
  buildingAt,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

const LABEL = "Offshore wind turbine";

// a sea tile in a column of the start board and a coast tile of that column,
// at most 10 tiles from it, where a pylon can stand
function seaAndCoast(): { sea: HexCoordinates; coast: HexCoordinates } {
  for (let q = -15; q <= 15; q++) {
    const coast = { q, r: 30 };
    const sea = { q, r: 40 };
    if (
      q !== 0 &&
      isOnBoard(coast) &&
      getArea(sea) === "sea" &&
      getArea(coast) !== "sea"
    ) {
      return { sea, coast };
    }
  }
  throw new Error("no sea tile found");
}

async function start(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
}

async function focus(page: Page, tile: HexCoordinates) {
  await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), tile);
  await expect
    .poll(async () => {
      const target = await page.evaluate(() =>
        window.__solarpunk!.getCameraTarget(),
      );
      const x = Math.sqrt(3) * (tile.q + tile.r / 2);
      return Math.hypot(target.x - x, target.z - 1.5 * tile.r);
    })
    .toBeLessThan(1);
}

test.describe("locked", () => {
  test.use({ unlockAll: false });

  test("the menu names the missing producers", async ({ page }) => {
    await start(page);
    await expect(async () => {
      await openCategory(page, "Energy");
      await expect(
        page.getByRole("button", { name: LABEL, exact: true }),
      ).toBeVisible({ timeout: 2000 });
      const reason = page.getByTestId("build-lock-reason-OffshoreWindTurbine");
      await expect(reason).toContainText("steelworks", { timeout: 2000 });
      await expect(reason).toContainText("concrete plant", { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
  });
});

async function placeThroughMenu(
  page: Page,
  sea: HexCoordinates,
  act: (x: number, y: number) => Promise<void>,
) {
  await page.evaluate(() => {
    window.__solarpunk!.unlockAll();
    window.__solarpunk!.addResources({ steel: 400, concrete: 400 });
  });
  await focus(page, sea);
  await expect(async () => {
    if ((await buildingAt(page, sea)) === "OffshoreWindTurbine") return;
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Energy", LABEL);
    const { x, y } = await tilePosition(page, sea);
    await act(x, y);
    await expect
      .poll(() => buildingAt(page, sea), { timeout: 8000 })
      .toBe("OffshoreWindTurbine");
  }).toPass({ timeout: 90_000 });
}

test("the offshore wind turbine is built at sea through the menu by mouse", async ({
  page,
}) => {
  await start(page);
  const { sea } = seaAndCoast();
  await placeThroughMenu(page, sea, async (x, y) => {
    // a short wait: if the ring does not follow, the retry of
    // placeThroughMenu selects the building and hovers again
    await expect(async () => {
      await page.mouse.move(x + 2, y, { steps: 5 });
      await page.mouse.move(x, y, { steps: 5 });
      // the sea is off the board, so the footprint list stays empty there
      expect(
        await page.evaluate(() => window.__solarpunk?.getRingTile()),
      ).toEqual(sea);
      // each attempt takes seconds when the machine is busy
    }).toPass({ timeout: 20_000 });
    await page.mouse.click(x, y);
  });
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("the offshore wind turbine is built at sea through the menu by touch", async ({
    page,
  }) => {
    await start(page);
    const { sea } = seaAndCoast();
    await placeThroughMenu(page, sea, async (x, y) => {
      // the first tap moves the ring, the second builds
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(500);
      await page.touchscreen.tap(x, y);
    });
  });
});

test("the panel hints at the missing pylon until one connects the turbine, also on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await start(page);
  const { sea, coast } = seaAndCoast();
  await page.evaluate(
    (c) => window.__solarpunk!.addOffshoreWindTurbine(c),
    sea,
  );
  await focus(page, sea);
  const panel = page.getByTestId("building-info");
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, sea);
    await page.mouse.move(x + 2, y, { steps: 5 });
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect(panel).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
  await expect(panel.getByTestId("info-offshore-output")).toBeVisible();
  await expect(panel.getByTestId("info-offshore-wind")).toBeVisible();
  await expect(panel.getByTestId("info-offshore-hint")).toContainText(
    "pylon at the coast is missing",
  );
  const fits = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  expect(await fits()).toBe(true);
  const box = await panel.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);

  await page.evaluate((c) => window.__solarpunk!.addPylon(c), coast);
  await expect(panel.getByTestId("info-offshore-connected")).toBeVisible();
  await expect(panel.getByTestId("info-offshore-hint")).toHaveCount(0);
  expect(await fits()).toBe(true);
});
