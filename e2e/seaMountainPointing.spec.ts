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
// the last mountain row the camera can reach, where the foothills rise
const thirdRowMountainTile = { q: 5, r: -33 };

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

  // the scenery fills the lower half of the screen: no pixel shows the clear color of the scene
  // (Babylon default 0.2, 0.2, 0.3) or is transparent
  const shot = (await page.screenshot()).toString("base64");
  const holes = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    let count = 0;
    for (let row = 0.55; row < 0.99; row += 0.11) {
      for (let column = 0.05; column < 0.99; column += 0.1) {
        const [r, g, b, a] = context.getImageData(
          Math.floor(column * image.width),
          Math.floor(row * image.height),
          1,
          1,
        ).data;
        const clear = Math.hypot(r - 51, g - 51, b - 77) < 6;
        if (clear || a < 255) {
          count++;
        }
      }
    }
    return count;
  }, shot);
  expect(holes).toBe(0);
});

for (const [name, tile] of [
  ["sea", seaTile],
  ["mountain", mountainTile],
  ["third-row mountain", thirdRowMountainTile],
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
        // a slow shard may have let the glide of the camera drift: center the tile again
        await moveMapTo(page, tile);
        // a tap on a blocked tile opens the placement dialog, which would
        // swallow the taps of the next attempt
        const ok = page.getByTestId("placement-ok");
        if (await ok.isVisible()) {
          await ok.click();
        }
        const { x, y } = await tilePosition(page, tile);
        await page.waitForTimeout(500);
        await page.touchscreen.tap(x, y);
        await expect
          .poll(() => ring(page), { timeout: 5_000 })
          .toEqual({ tile, blocked: true });
      }).toPass({ timeout: 150_000 });
    });
  });
}
