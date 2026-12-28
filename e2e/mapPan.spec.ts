import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { tilePosition } from "./helpers";

test.use({ hasTouch: true });

const ORIGIN = { q: 0, r: 0 };

async function start(page: Page, radius: number) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // set the target first, wait until it has rendered, then the radius
  await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), ORIGIN);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getCameraTarget()))
    .toEqual(expect.objectContaining({ x: expect.closeTo(0, 3) }));
  await page.evaluate((r) => window.__solarpunk!.setCameraRadius(r), radius);
  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__solarpunk!.getPreviewStats().mainCamera.radius,
        ),
      { timeout: 10000 },
    )
    .toBeCloseTo(radius, 3);
}

const camera = (page: Page) =>
  page.evaluate(() => {
    const { alpha, beta, radius } =
      window.__solarpunk!.getPreviewStats().mainCamera;
    return { alpha, beta, radius };
  });

async function canvasCenter(page: Page) {
  const box = (await page.locator("main canvas").boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const ZOOMS = [10, 30, 90];
const DRAGS = [
  { name: "sideways", dx: 100, dy: 0 },
  { name: "vertical", dx: 0, dy: 100 },
];

for (const radius of ZOOMS) {
  for (const drag of DRAGS) {
    test(`the left button drags the map ${drag.name} by the pixels dragged at radius ${radius}`, async ({
      page,
    }) => {
      await start(page, radius);
      const before = await camera(page);
      const from = await canvasCenter(page);
      const tileBefore = await tilePosition(page, ORIGIN);
      // the tile top at the middle of the canvas is the ground point under the pointer
      expect(
        Math.hypot(tileBefore.x - from.x, tileBefore.y - from.y),
      ).toBeLessThan(3);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + drag.dx, from.y + drag.dy, { steps: 10 });
      // measured before the release, so a glide does not count
      // under load the camera follows the pointer a few frames late
      await expect(async () => {
        const tileAfter = await tilePosition(page, ORIGIN);
        expect(tileAfter.x - tileBefore.x).toBeCloseTo(drag.dx, -1);
        expect(tileAfter.y - tileBefore.y).toBeCloseTo(drag.dy, -1);
      }).toPass({ timeout: 10_000 });
      await page.mouse.up();
      const after = await camera(page);
      expect(after.alpha).toBeCloseTo(before.alpha, 6);
      expect(after.beta).toBeCloseTo(before.beta, 6);
      expect(after.radius).toBeCloseTo(before.radius, 6);
    });
  }
}

test("one finger drags the map and keeps it under the finger", async ({
  page,
}) => {
  await start(page, 30);
  const before = await camera(page);
  const from = await canvasCenter(page);
  const tileBefore = await tilePosition(page, ORIGIN);
  const cdp = await page.context().newCDPSession(page);
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    x: number,
    y: number,
  ) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
    });
  await touch("touchStart", from.x, from.y);
  // the browser holds back small first moves of a finger (touch slop): start with a large one
  await touch("touchMove", from.x + 40, from.y + 40);
  await expect
    .poll(async () => (await tilePosition(page, ORIGIN)).x - tileBefore.x)
    .toBeGreaterThan(0);
  const tileStart = await tilePosition(page, ORIGIN);
  for (let i = 1; i <= 10; i++) {
    await touch("touchMove", from.x + 40 + i * 10, from.y + 40 + i * 10);
  }
  // the last move arrives with the next frame; the finger is still down, so no glide
  await expect
    .poll(async () => {
      const tile = await tilePosition(page, ORIGIN);
      return [tile.x - tileStart.x, tile.y - tileStart.y];
    })
    .toEqual([expect.closeTo(100, -1), expect.closeTo(100, -1)]);
  await touch("touchEnd", 0, 0);
  const after = await camera(page);
  expect(after.alpha).toBeCloseTo(before.alpha, 6);
  expect(after.beta).toBeCloseTo(before.beta, 6);
  expect(after.radius).toBeCloseTo(before.radius, 6);
});

test("the right button rotates and tilts the camera and does not move the target", async ({
  page,
}) => {
  await start(page, 30);
  const before = await camera(page);
  const target = await page.evaluate(() =>
    window.__solarpunk!.getCameraTarget(),
  );
  const from = await canvasCenter(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(from.x + 100, from.y + 40, { steps: 10 });
  await page.mouse.up({ button: "right" });
  await expect
    .poll(async () => (await camera(page)).alpha)
    .not.toBeCloseTo(before.alpha, 2);
  await expect
    .poll(async () => (await camera(page)).beta)
    .not.toBeCloseTo(before.beta, 2);
  const moved = await page.evaluate(() =>
    window.__solarpunk!.getCameraTarget(),
  );
  expect(moved.x).toBeCloseTo(target.x, 3);
  expect(moved.z).toBeCloseTo(target.z, 3);
});
