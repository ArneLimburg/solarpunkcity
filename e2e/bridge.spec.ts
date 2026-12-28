import { test, expect } from "./fixtures";
import { GRID_RADIUS, getRiverCourse } from "../src/engine/board";
import {
  installClockWithNativeFrames,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

test.describe("bridge before planks", () => {
  test.use({ unlockAll: false });

  test("the menu shows the sawmill as lock reason", async ({ page }) => {
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await expect(async () => {
      await openCategory(page, "Mobility");
      await expect(
        page.getByRole("button", { name: "Bridge", exact: true }),
      ).toBeVisible({ timeout: 2000 });
      await expect(page.getByTestId("build-lock-reason-Bridge")).toContainText(
        "sawmill",
        { timeout: 2000 },
      );
    }).toPass({ timeout: 30_000 });
  });
});

test("a bridge is placed on a valid river tile and not on land", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const river = getRiverCourse(GRID_RADIUS).find(({ r }) => r === 0)!;
  const land = { q: river.q - 3, r: 0 };
  await page.evaluate(() => window.__solarpunk?.addResources({ planks: 8 }));
  await selectBuilding(page, "Mobility", "Bridge");
  const details = page.getByTestId("details-bridge-site");
  await expect(details).toBeVisible();
  await page.getByRole("button", { name: "Hide building details" }).click();

  const hover = async (tile: { q: number; r: number }) => {
    await expect(async () => {
      const { x, y } = await tilePosition(page, tile);
      await page.mouse.move(x, y, { steps: 5 });
      expect(
        await page.evaluate(() => window.__solarpunk?.getRingTile()),
      ).toEqual(tile);
    }).toPass({ timeout: 40_000 });
  };
  await hover(land);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk?.isRingBlocked()))
    .toBe(true);
  await hover(river);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk?.isRingBlocked()))
    .toBe(false);

  await expect(async () => {
    const { x, y } = await tilePosition(page, river);
    await page.mouse.click(x, y);
    expect(
      await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), river),
    ).toBe("Bridge");
  }).toPass({ timeout: 40_000 });
});

test("a settler crosses the river over a finished bridge", async ({ page }) => {
  test.setTimeout(240_000);
  // no week is calculated: the settlers only walk where this test sends them
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const river = getRiverCourse(GRID_RADIUS).find(({ r }) => r === 0)!;
  const across = { q: river.q + 2, r: 0 };
  // the workplace is on the far bank
  await page.evaluate((c) => window.__solarpunk!.addWoodStorage(c), across);

  const crossed = () =>
    page.evaluate(
      (riverQ) =>
        window.__solarpunk!.getSettlers().some(({ tile }) => tile.q > riverQ),
      river.q,
    );
  const send = () =>
    page.evaluate((c) => {
      window.__solarpunk!.sendSettlers(c);
      window.__solarpunk!.advanceSettlers(30);
    }, across);

  // without a bridge nobody gets across
  await send();
  await send();
  expect(await crossed()).toBe(false);

  await page.evaluate((c) => window.__solarpunk!.addBridge(c), river);
  await expect(async () => {
    await send();
    expect(await crossed()).toBe(true);
  }).toPass({ timeout: 150_000, intervals: [100] });
});

test("a bridge shows its model on a river tile", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const tile = getRiverCourse(GRID_RADIUS).find(({ r }) => r === 0)!;
  await page.evaluate((c) => window.__solarpunk?.addBridge(c), tile);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), tile),
  ).toBe("Bridge");
  expect(
    await page.evaluate((c) => window.__solarpunk?.getTileMaterial(c), tile),
  ).toBe("water");
  await expect
    .poll(() =>
      page.evaluate((c) => window.__solarpunk?.getModelCount(c), tile),
    )
    .toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    tile,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(1000);
  expect(errors).toEqual([]);
});
