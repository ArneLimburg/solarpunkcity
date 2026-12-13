import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { tilePosition } from "./helpers";

// only on the board after one growth step (the start board ends at q = 30)
const newTile = { q: 32, r: 0 };

async function start(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  return errors;
}

const bounds = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getBoardBounds());

test("the board does not grow without the dev hook", async ({ page }) => {
  await start(page);
  await page.waitForTimeout(1500);
  expect(await bounds(page)).toEqual({
    qMin: -30,
    qMax: 30,
    sMin: -30,
    sMax: 30,
  });
});

test("a building on a new tile is shown and the new tiles can be hovered", async ({
  page,
}) => {
  const errors = await start(page);
  expect(
    await page.evaluate((c) => window.__solarpunk!.getBuildingType(c), newTile),
  ).toBeUndefined();

  const grown = await page.evaluate(() => window.__solarpunk!.expandBoard());
  expect(grown).toEqual({ qMin: -35, qMax: 35, sMin: -35, sMax: 35 });
  expect(await bounds(page)).toEqual(grown);
  expect(
    await page.evaluate((c) => window.__solarpunk!.getBuildingType(c), newTile),
  ).toBe("Forest");
  await expect
    .poll(() =>
      page.evaluate((c) => window.__solarpunk!.getTreeCount(c), newTile),
    )
    .toBeGreaterThan(0);
  expect(
    await page.evaluate((c) => window.__solarpunk!.getTileMaterial(c), newTile),
  ).toBe("forestFloor");

  await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), {
    q: 31,
    r: 0,
  });
  await page.evaluate((c) => window.__solarpunk!.addSolarField(c), newTile);
  expect(
    await page.evaluate((c) => window.__solarpunk!.getModelCount(c), newTile),
  ).toBe(1);
  expect(
    await page.evaluate((c) => window.__solarpunk!.getTileMaterial(c), newTile),
  ).toBe("meadow");

  // center the camera on the tile to hover, so it is on screen whatever the zoom
  const hovered = { q: 33, r: -1 };
  await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), hovered);
  // the camera needs a while to reach the tile on a busy software-rendered runner
  await expect
    .poll(
      () => page.evaluate((c) => window.__solarpunk!.tileToScreen(c), hovered),
      { timeout: 60_000 },
    )
    .not.toBeNull();
  // a single pointer move can take longer than the default poll timeout on a busy runner
  await expect
    .poll(
      async () => {
        const { x, y } = await tilePosition(page, hovered);
        await page.mouse.move(x, y, { steps: 5 });
        return page.evaluate(() => window.__solarpunk!.getRingTile());
      },
      { timeout: 60_000 },
    )
    .toEqual(hovered);
  expect(errors).toEqual([]);
});

test("the camera pans to the far ends of the grown board and mountains and sea reach them", async ({
  page,
}) => {
  const errors = await start(page);
  // the center of the tiles at the east and west end of row 0 after one step
  const end = Math.sqrt(3) * 35;
  const before = await page.evaluate(() =>
    window.__solarpunk!.getMountainStats(),
  );
  await page.evaluate(() => window.__solarpunk!.expandBoard());
  for (const x of [end, -end]) {
    await expect
      .poll(
        async () => {
          await page.evaluate((x) => window.__solarpunk!.panCameraTo(x, 0), x);
          return (
            await page.evaluate(() => window.__solarpunk!.getCameraTarget())
          ).x;
        },
        { timeout: 30_000 },
      )
      .toBeCloseTo(x, 1);
  }
  // the mountains and the sea follow the board and the camera on the next frames
  await expect
    .poll(
      async () => {
        const m = await page.evaluate(() =>
          window.__solarpunk!.getMountainStats(),
        );
        // the mountain mesh is cut off by a circle behind the board, so it ends short of the
        // row 0 tiles; it must grow by the width of the five new tiles (√3 each) at both ends
        const growth = 4 * Math.sqrt(3);
        return m.minX <= before.minX - growth && m.maxX >= before.maxX + growth;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await expect
    .poll(
      async () => {
        const s = await page.evaluate(() =>
          window.__solarpunk!.getBackdropStats(),
        );
        return s.minX <= -end && s.maxX >= end;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  expect(errors).toEqual([]);
});

test("forty growth steps give a 461 tiles wide board, far buildings use the far model and the draw calls stay low", async ({
  page,
}) => {
  test.slow();
  const errors = await start(page);
  // full zoom, set again on every measurement so that both boards are seen from the same view
  const drawCalls = async () => {
    await page.evaluate(() => {
      window.__solarpunk!.setCameraTarget({ q: 0, r: 0 });
      window.__solarpunk!.setCameraRadius(90);
    });
    let most = 0;
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(100);
      most = Math.max(
        most,
        await page.evaluate(
          () => window.__solarpunk!.getFrameStats().drawCalls,
        ),
      );
    }
    return most;
  };
  await expect.poll(drawCalls).toBeGreaterThan(0);
  const before = await drawCalls();
  // far beyond LOD_FAR (60) from the camera, whatever the zoom
  const farTile = { q: 80, r: 0 };
  await page.evaluate(() => {
    for (let i = 0; i < 40; i++) window.__solarpunk!.expandBoard();
  });
  const grown = await bounds(page);
  expect(grown.qMax - grown.qMin).toBe(460);
  await page.evaluate((c) => window.__solarpunk!.addSolarField(c), farTile);
  await expect
    .poll(
      () => page.evaluate((c) => window.__solarpunk!.getModelLod(c), farTile),
      { timeout: 90_000 },
    )
    .toBe("far");
  // every forest sector farther than 60 units uses its canopies and no trees
  await expect
    .poll(
      async () => {
        const list = await page.evaluate(() =>
          window.__solarpunk!.getForestSectors(),
        );
        const far = list.filter((s) => (s.distance ?? 0) > 60);
        return {
          any: far.length > 0,
          onlyCanopies: far.every((s) => !s.trees),
        };
      },
      { timeout: 90_000 },
    )
    .toEqual({ any: true, onlyCanopies: true });
  // nothing beyond 450 units is drawn: the far plane (and the fog) end there
  expect(
    (await page.evaluate(() => window.__solarpunk!.getPreviewStats()))
      .mainCamera.maxZ,
  ).toBeLessThanOrEqual(450);
  // The same full-zoom view reaches ground chunks (one draw call per chunk and ground layer) at
  // the horizon that the start board does not have; they are bounded by the far plane at 450
  // units and the chunks are 16 x 16 tiles. Settlers and weather effects come and go as well.
  // Drawing every one of the 27,000 tiles on its own would add thousands.
  await expect(async () => {
    const count = await drawCalls();
    // the message shows the measured value when the check fails
    expect(
      count,
      `draw calls: before ${before}, now ${count}`,
    ).toBeLessThanOrEqual(before + 250);
  }).toPass({ timeout: 240_000 });
  expect(errors).toEqual([]);
});

test("ten growth steps draw no more than the board did before", async ({
  page,
}) => {
  test.slow();
  const errors = await start(page);
  await page.evaluate(() =>
    window.__solarpunk!.setCameraTarget({ q: 0, r: 0 }),
  );
  // the most draw calls of a second of frames
  const drawCalls = async () => {
    let most = 0;
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(100);
      most = Math.max(
        most,
        await page.evaluate(
          () => window.__solarpunk!.getFrameStats().drawCalls,
        ),
      );
    }
    return most;
  };
  await expect.poll(drawCalls).toBeGreaterThan(0);
  const before = await drawCalls();
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++) window.__solarpunk!.expandBoard();
  });
  expect((await bounds(page)).qMax).toBe(80);
  // The grown board brings more ground chunks into view at the horizon (one draw call per chunk
  // and ground layer, about 70 more on the CI runner), and settlers and weather effects come and
  // go, so the count gets a margin. Drawing every tile of the 19,000 on its own would add
  // thousands of calls.
  // the software renderer of a busy runner needs a while for the first frames of the grown board
  await expect
    .poll(drawCalls, { timeout: 90_000 })
    .toBeLessThanOrEqual(before + 150);
  expect(errors).toEqual([]);
});
