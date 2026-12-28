import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingLabel,
  categoryLabel,
  grantWood,
  selectBuilding,
  tilePosition,
} from "./helpers";
import type { HexCoordinates } from "../src/engine/board";

// a tile in the water of the sea and a tile of the first mountain row behind the edge
const seaTile = { q: -30, r: 60 };
const mountainTile = { q: 5, r: -31 };

async function setup(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await selectBuilding(
    page,
    categoryLabel("RESIDENTIAL"),
    buildingLabel("WoodenHouse"),
  );
}

// moves the map so that the tile is in the middle of the screen
async function moveMapTo(page: Page, tile: HexCoordinates) {
  await page.evaluate((t) => window.__solarpunk!.setCameraTarget(t), tile);
  // the camera target reaches the tile (the limits let it)
  const center = { x: Math.sqrt(3) * (tile.q + tile.r / 2), z: 1.5 * tile.r };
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

test("the map can be moved over the sea and the target stays there", async ({
  page,
}) => {
  await setup(page);
  await moveMapTo(page, seaTile);
  // beyond the sea edge row (z = 45), the camera is not pushed back onto the board
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.__solarpunk!.getCameraTarget())).z,
    )
    .toBeGreaterThan(80);
  await page.waitForTimeout(500);
  const target = await page.evaluate(() =>
    window.__solarpunk!.getCameraTarget(),
  );
  expect(target.z).toBeGreaterThan(80);
  expect(target.z).toBeLessThanOrEqual(100);
});

for (const [name, tile] of [
  ["sea", seaTile],
  ["mountain", mountainTile],
] as const) {
  test(`the ring is red over a ${name} tile by mouse`, async ({ page }) => {
    await setup(page);
    await moveMapTo(page, tile);
    await expect(async () => {
      const { x, y } = await tilePosition(page, tile);
      await page.mouse.move(x + 1, y, { steps: 2 });
      await page.mouse.move(x, y, { steps: 2 });
      await expect
        .poll(() => ring(page), { timeout: 5_000 })
        .toEqual({ tile, blocked: true });
    }).toPass({ timeout: 90_000 });
  });

  test.describe(`touch on a ${name} tile`, () => {
    test.use({ hasTouch: true });

    test(`the ring is red over a ${name} tile by touch`, async ({ page }) => {
      await setup(page);
      await moveMapTo(page, tile);
      await expect(async () => {
        const { x, y } = await tilePosition(page, tile);
        await page.waitForTimeout(500);
        await page.touchscreen.tap(x, y);
        await expect
          .poll(() => ring(page), { timeout: 5_000 })
          .toEqual({ tile, blocked: true });
      }).toPass({ timeout: 90_000 });
    });
  });
}
