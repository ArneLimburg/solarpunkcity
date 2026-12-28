import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, tilePosition } from "./helpers";

type Orientation = "up" | "down";

// westernmost tile of the triangle, below the HUD and between the side panels
const center = { q: 0, r: -2 };
const tilesOf = (orientation: Orientation) => [
  center,
  { q: 1, r: -2 },
  orientation === "down" ? { q: 0, r: -1 } : { q: 1, r: -3 },
];

const info = (page: Page) => page.getByTestId("building-info");

for (const orientation of ["down", "up"] as const) {
  test(`a residential tower (${orientation}) shows its blueprint, then the model, and every tile opens its panel`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await page.evaluate(
      ([c, o]) => {
        const hooks = window.__solarpunk!;
        hooks.unlockAll();
        hooks.addResources({ concrete: 600 });
        hooks.setCameraTarget(c);
        hooks.addConstructionSite("ResidentialTower", c, o);
      },
      [center, orientation] as const,
    );

    // the site shows the blueprint and no finished model
    await expect
      .poll(
        () => page.evaluate((c) => window.__solarpunk?.getSiteFill(c), center),
        { timeout: 30_000 },
      )
      .toBeDefined();
    expect(
      await page.evaluate((c) => window.__solarpunk?.getModelCount(c), center),
    ).toBe(0);

    // the finished model replaces the blueprint
    await finishConstruction(page);
    await expect
      .poll(() =>
        page.evaluate((c) => window.__solarpunk?.getSiteFill(c), center),
      )
      .toBeUndefined();
    await expect
      .poll(() =>
        page.evaluate((c) => window.__solarpunk?.getModelCount(c), center),
      )
      .toBe(1);
    const triangles = await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      center,
    );
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(1800);

    // tapping any of the three tiles opens the same panel
    for (const tile of tilesOf(orientation)) {
      await expect(async () => {
        await page.keyboard.press("Escape");
        const { x, y } = await tilePosition(page, tile);
        await page.mouse.move(x, y);
        await page.mouse.click(x, y);
        await expect(info(page)).toContainText("Residential tower", {
          timeout: 5_000,
        });
        await expect(info(page).getByTestId("info-center")).toHaveText("0, -2");
      }).toPass({ timeout: 60_000 });
    }
    expect(errors).toEqual([]);
  });
}

test("more residential towers in both orientations add no draw calls", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const maxDrawCalls = async () => {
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
  await page.evaluate((c) => {
    window.__solarpunk!.setCameraTarget(c);
    window.__solarpunk!.addResidentialTower(c, "down");
  }, center);
  await expect
    .poll(() =>
      page.evaluate((c) => window.__solarpunk?.getModelCount(c), center),
    )
    .toBe(1);
  await expect.poll(maxDrawCalls).toBeGreaterThan(0);
  const withOne = await maxDrawCalls();
  await page.evaluate(() => {
    window.__solarpunk!.addResidentialTower({ q: -3, r: 1 }, "up");
    window.__solarpunk!.addResidentialTower({ q: 3, r: 0 }, "down");
  });
  await expect
    .poll(() =>
      page.evaluate(() => window.__solarpunk?.getModelCount({ q: -3, r: 1 })),
    )
    .toBe(1);
  // transient draw calls (settlers, trails, weather) may exceed the first sample once
  await expect
    .poll(maxDrawCalls, { timeout: 30_000 })
    .toBeLessThanOrEqual(withOne);
  expect(errors).toEqual([]);
});
