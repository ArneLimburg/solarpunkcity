import { test, expect } from "./fixtures";
import { finishConstruction, tilePosition } from "./helpers";

// center of the seven tiles, below the HUD and between the side panels
const center = { q: 0, r: -2 };
const tiles = [
  center,
  { q: 1, r: -2 },
  { q: -1, r: -2 },
  { q: 0, r: -1 },
  { q: 0, r: -3 },
  { q: 1, r: -3 },
  { q: -1, r: -1 },
];

test("a skyscraper shows its blueprint, then the model, and every tile opens its panel", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ concrete: 2500, steel: 800 });
    hooks.setCameraTarget(c);
    hooks.addConstructionSite("Skyscraper", c);
  }, center);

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
  expect(triangles).toBeLessThanOrEqual(4000);

  // tapping any of the seven tiles opens the same panel
  const info = page.getByTestId("building-info");
  for (const tile of tiles) {
    await expect(async () => {
      await page.keyboard.press("Escape");
      const { x, y } = await tilePosition(page, tile);
      await page.mouse.move(x, y);
      await page.mouse.click(x, y);
      await expect(info).toContainText("Skyscraper", { timeout: 5_000 });
      await expect(info.getByTestId("info-center")).toHaveText("0, -2");
    }).toPass({ timeout: 60_000 });
  }

  // tapping the top of the tower opens the same panel, not a tile behind it
  // zoomed out so that the 15 units high tower is in view, whatever the default
  await page.evaluate((c) => {
    window.__solarpunk!.setCameraTarget(c);
    window.__solarpunk!.setCameraRadius(45);
  }, center);
  await expect(async () => {
    await page.keyboard.press("Escape");
    const box = await page.locator("main canvas").boundingBox();
    const position = await page.evaluate(
      ([c, height]) =>
        window.__solarpunk?.heightToScreen(
          c as typeof center,
          height as number,
        ),
      [center, 14.5] as const,
    );
    if (!box || !position) {
      throw new Error("the top of the tower is not visible");
    }
    await page.mouse.move(box.x + position.x, box.y + position.y);
    await page.mouse.click(box.x + position.x, box.y + position.y);
    await expect(info).toContainText("Skyscraper", { timeout: 5_000 });
    await expect(info.getByTestId("info-center")).toHaveText("0, -2");
  }).toPass({ timeout: 60_000 });
  expect(errors).toEqual([]);
});
