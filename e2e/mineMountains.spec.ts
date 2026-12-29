import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  buildingLabel,
  finishConstruction,
  grantWood,
  selectBuilding,
  tilePosition,
} from "./helpers";
import type { HexCoordinates } from "../src/engine/board";

// the first mountain row behind the edge, left of the valley of the river
const mountainTile = { q: 12, r: -31 };
// the edge row of the land
const edgeTile = { q: 12, r: -30 };

test.use({ viewport: { width: 1280, height: 800 } });

async function setup(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => {
    window.__solarpunk?.unlockAll();
    window.__solarpunk?.addResources({ planks: 100 });
  });
  await page.evaluate(
    (tile) => window.__solarpunk!.setCameraTarget(tile),
    mountainTile,
  );
  const center = {
    x: Math.sqrt(3) * (mountainTile.q + mountainTile.r / 2),
    z: 1.5 * mountainTile.r,
  };
  await expect
    .poll(async () => {
      const target = await page.evaluate(() =>
        window.__solarpunk!.getCameraTarget(),
      );
      return Math.hypot(target.x - center.x, target.z - center.z);
    })
    .toBeLessThan(1);
}

const ring = (page: Page) =>
  page.evaluate(() => ({
    tile: window.__solarpunk!.getRingTile(),
    blocked: window.__solarpunk!.isRingBlocked(),
  }));

async function openPanel(page: Page, tile: HexCoordinates, tap: boolean) {
  await finishConstruction(page);
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, tile);
    if (tap) {
      await page.waitForTimeout(500);
      await page.touchscreen.tap(x, y);
    } else {
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.click(x, y);
    }
    await expect(page.getByTestId("building-info")).toBeVisible({
      timeout: 3000,
    });
  }).toPass({ timeout: 60_000 });
}

test("an iron mine is built in the mountains by mouse and opens its panel", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await setup(page);
  const built = async () => (await buildingAt(page, mountainTile)) === "Mine";
  await expect(async () => {
    if (await built()) return;
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Production", buildingLabel("Mine"));
    const { x, y } = await tilePosition(page, mountainTile);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect.poll(built, { timeout: 8000 }).toBe(true);
  }).toPass({ timeout: 90_000 });
  await openPanel(page, mountainTile, false);
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("an iron mine is built in the mountains by touch and opens its panel", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setup(page);
    await selectBuilding(page, "Production", buildingLabel("Mine"));
    await expect(async () => {
      if ((await buildingAt(page, mountainTile)) === "Mine") return;
      const { x, y } = await tilePosition(page, mountainTile);
      await page.waitForTimeout(500);
      await page.touchscreen.tap(x, y);
      await expect
        .poll(() => buildingAt(page, mountainTile), { timeout: 5000 })
        .toBe("Mine");
    }).toPass({ timeout: 90_000 });
    await openPanel(page, mountainTile, true);
  });
});

test("the ring is red for an iron mine on the edge row of the land", async ({
  page,
}) => {
  await setup(page);
  await selectBuilding(page, "Production", buildingLabel("Mine"));
  await expect(async () => {
    const { x, y } = await tilePosition(page, edgeTile);
    await page.mouse.move(x + 1, y, { steps: 2 });
    await page.mouse.move(x, y, { steps: 2 });
    await expect
      .poll(() => ring(page), { timeout: 5_000 })
      .toEqual({ tile: edgeTile, blocked: true });
  }).toPass({ timeout: 90_000 });
});
