import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";
import type { HexCoordinates } from "../src/engine/board";

const tile = { q: -2, r: -2 };
// the three tiles around the corner east-southeast of the tile
const around = [tile, { q: -1, r: -2 }, { q: -2, r: -1 }];

// a point 70 % of the way from the middle of the tile to the corner
async function nearCorner(page: Page, tiles: HexCoordinates[]) {
  const [first, ...others] = await Promise.all(
    tiles.map((c) => tilePosition(page, c)),
  );
  const x = (first.x + others[0].x + others[1].x) / 3;
  const y = (first.y + others[0].y + others[1].y) / 3;
  return { x: first.x + 0.7 * (x - first.x), y: first.y + 0.7 * (y - first.y) };
}

async function prepare(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ concrete: 240 });
  });
  await selectBuilding(page, "Residential", "Residential tower");
}

const allBuilt = async (page: Page) => {
  for (const t of around) {
    await expect
      .poll(() => buildingAt(page, t), { timeout: 5_000 })
      .toBe("ResidentialTower");
  }
};

test.describe("residential tower before concrete", () => {
  test.use({ unlockAll: false });

  test("the menu locks it with the concrete plant as reason", async ({
    page,
  }) => {
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await expect(async () => {
      await openCategory(page, "Residential");
      await expect(
        page.getByTestId("build-lock-reason-ResidentialTower"),
      ).toContainText("concrete plant", { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
  });
});

test("a residential tower is built through the menu by mouse", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await prepare(page);
  await expect(page.getByTestId("details-home-demand")).toBeVisible();
  const { x, y } = await nearCorner(page, around);
  await expect(async () => {
    await page.mouse.move(x + 1, y, { steps: 2 });
    await page.mouse.move(x, y, { steps: 2 });
    await page.mouse.click(x, y);
    await allBuilt(page);
  }).toPass({ timeout: 60_000 });
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("a residential tower is built through the menu by touch", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await prepare(page);
    const { x, y } = await nearCorner(page, around);
    await expect(async () => {
      await page.waitForTimeout(500);
      await page.touchscreen.tap(x, y);
      await allBuilt(page);
    }).toPass({ timeout: 90_000 });
  });
});

test("the panel of a finished tower shows its 90 places and its electricity", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const center = { q: 0, r: -2 };
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.setCameraTarget(c);
    hooks.addResidentialTower(c, "down");
  }, center);
  const info = page.getByTestId("building-info");
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info).toContainText("Residential tower", { timeout: 5_000 });
    await expect(info.getByTestId("info-residents-count")).toHaveText(
      /^\d+ \/ 90$/,
      { timeout: 5_000 },
    );
    await expect(info.getByTestId("info-electricity")).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 120_000 });
});
