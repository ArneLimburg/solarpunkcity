import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  buildingLabel,
  categoryLabel,
  grantWood,
  selectBuilding,
  tilePosition,
} from "./helpers";
import type { HexCoordinates } from "../src/engine/board";

const tile = { q: -2, r: -2 };
// the three tiles around corner 0 (east-southeast) and corner 5 (east-northeast) of the tile
const cornerA = [tile, { q: -1, r: -2 }, { q: -2, r: -1 }];
const cornerB = [tile, { q: -1, r: -3 }, { q: -1, r: -2 }];

const keys = (tiles: HexCoordinates[]) =>
  tiles.map(({ q, r }) => `${q},${r}`).sort();

async function setup(page: Page, size: number) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(
    (s) => window.__solarpunk?.setBuildingSize("WoodenHouse", s),
    size,
  );
  await selectBuilding(
    page,
    categoryLabel("RESIDENTIAL"),
    buildingLabel("WoodenHouse"),
  );
}

// a retried click on a tile that is already built opens the placement dialog,
// which would swallow the pointer of the next attempt
async function closePlacementDialog(page: Page) {
  const ok = page.getByTestId("placement-ok");
  if (await ok.isVisible()) {
    await ok.click();
  }
}

// a point of the screen 70 % of the way from the middle of the tile to the
// middle of the three tiles around a corner (that is the corner)
async function nearCorner(page: Page, around: HexCoordinates[]) {
  const [first, ...others] = await Promise.all(
    around.map((c) => tilePosition(page, c)),
  );
  const x = (first.x + others[0].x + others[1].x) / 3;
  const y = (first.y + others[0].y + others[1].y) / 3;
  return { x: first.x + 0.7 * (x - first.x), y: first.y + 0.7 * (y - first.y) };
}

const ringKeys = async (page: Page) =>
  keys((await page.evaluate(() => window.__solarpunk?.getRingTiles())) ?? []);

const hovering = async (page: Page, around: HexCoordinates[]) => {
  const { x, y } = await nearCorner(page, around);
  await expect(async () => {
    await page.mouse.move(x + 1, y, { steps: 2 });
    await page.mouse.move(x, y, { steps: 2 });
    await expect
      .poll(() => ringKeys(page), { timeout: 5_000 })
      .toEqual(keys(around));
  }).toPass({ timeout: 90_000 });
};

test("hovering near two corners of a tile shows two different footprints", async ({
  page,
}) => {
  await setup(page, 3);
  await hovering(page, cornerA);
  expect(
    await page.evaluate(() => window.__solarpunk?.getRingOrientation()),
  ).toBe("down");
  await hovering(page, cornerB);
  expect(
    await page.evaluate(() => window.__solarpunk?.getRingOrientation()),
  ).toBe("up");
  expect(await page.evaluate(() => window.__solarpunk?.isRingBlocked())).toBe(
    false,
  );
});

test("a click builds on the three tiles near the pointer", async ({ page }) => {
  await setup(page, 3);
  await hovering(page, cornerA);
  const { x, y } = await nearCorner(page, cornerA);
  await expect(async () => {
    await page.mouse.click(x, y);
    for (const t of cornerA) {
      await expect
        .poll(() => buildingAt(page, t), { timeout: 3_000 })
        .toBe("WoodenHouse");
    }
  }).toPass({ timeout: 60_000 });
  expect(await buildingAt(page, { q: -1, r: -3 })).toBe("Forest");
});

test("a one-tile and a seven-tile type are still placed by mouse", async ({
  page,
}) => {
  await setup(page, 1);
  const { x, y } = await tilePosition(page, tile);
  await expect(async () => {
    await closePlacementDialog(page);
    await page.mouse.move(x, y, { steps: 3 });
    await page.mouse.click(x, y);
    await expect
      .poll(() => buildingAt(page, tile), { timeout: 3_000 })
      .toBe("WoodenHouse");
  }).toPass({ timeout: 60_000 });
  await page.evaluate(() =>
    window.__solarpunk?.setBuildingSize("WoodenHouse", 7),
  );
  // the middle of the map is never covered by the panels at the edges
  const far = await tilePosition(page, { q: 0, r: 0 });
  await expect(async () => {
    await closePlacementDialog(page);
    await page.mouse.move(far.x + 1, far.y, { steps: 2 });
    await page.mouse.move(far.x, far.y, { steps: 2 });
    await expect
      .poll(
        () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
        { timeout: 3_000 },
      )
      .toBe(7);
  }).toPass({ timeout: 60_000 });
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("two taps near one corner build, taps near different corners do not", async ({
    page,
  }) => {
    await setup(page, 3);
    const a = await nearCorner(page, cornerA);
    const b = await nearCorner(page, cornerB);
    await page.touchscreen.tap(a.x, a.y);
    await expect.poll(() => ringKeys(page)).toEqual(keys(cornerA));
    // another corner of the same tile moves the outline without building
    // (a tap can get lost on a busy runner, so tap again until it moves)
    await expect(async () => {
      if ((await ringKeys(page)).join() !== keys(cornerB).join()) {
        await page.waitForTimeout(500);
        await page.touchscreen.tap(b.x, b.y);
      }
      await expect
        .poll(() => ringKeys(page), { timeout: 5_000 })
        .toEqual(keys(cornerB));
    }).toPass({ timeout: 90_000 });
    await page.waitForTimeout(500);
    for (const t of [...cornerA, ...cornerB]) {
      expect(await buildingAt(page, t)).toBe("Forest");
    }
    // the second tap near the same corner builds
    await expect(async () => {
      await page.waitForTimeout(500);
      await page.touchscreen.tap(b.x, b.y);
      for (const t of cornerB) {
        await expect
          .poll(() => buildingAt(page, t), { timeout: 5_000 })
          .toBe("WoodenHouse");
      }
    }).toPass({ timeout: 90_000 });
    expect(await buildingAt(page, { q: -2, r: -1 })).toBe("Forest");
  });

  test("two taps on a tile build a seven-tile type on its seven tiles", async ({
    page,
  }) => {
    await setup(page, 7);
    const middle = { q: 0, r: 0 };
    const seven = [
      middle,
      { q: 1, r: 0 },
      { q: -1, r: 0 },
      { q: 0, r: 1 },
      { q: 0, r: -1 },
      { q: 1, r: -1 },
      { q: -1, r: 1 },
    ];
    const { x, y } = await tilePosition(page, middle);
    await expect(async () => {
      await page.waitForTimeout(500);
      await page.touchscreen.tap(x, y);
      for (const t of seven) {
        await expect
          .poll(() => buildingAt(page, t), { timeout: 5_000 })
          .toBe("WoodenHouse");
      }
    }).toPass({ timeout: 90_000 });
  });
});
