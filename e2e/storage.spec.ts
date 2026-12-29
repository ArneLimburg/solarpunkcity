import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  installClockWithNativeFrames,
  isUnderConstruction,
  openDropdown,
  selectBuilding,
  expectStock,
  tilePosition,
} from "./helpers";

const origin = { q: 0, r: 0 };

async function start(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
}

const wood = (page: Page) => page.getByTestId("status-wood");

async function hoverOrigin(page: Page) {
  const { x, y } = await tilePosition(page, origin);
  await page.mouse.move(x, y, { steps: 5 });
  return { x, y };
}

test("the details panel of the wood storage shows its storage and no cost", async ({
  page,
}) => {
  await start(page);
  await selectBuilding(page, "Materials", "Log yard");
  const panel = page.getByTestId("building-details");
  await expect(panel).toContainText("Log yard");
  await expect(panel).toContainText(
    "Stores up to 100 wood from clearing and forestry",
  );
  await expect(
    panel.getByTestId("details-storage").getByTestId("detail-wood"),
  ).toHaveText(/100$/);
  await expect(panel.getByTestId("details-cost")).toHaveCount(0);
});

test("a wood storage is placed on forest as a log yard and adds capacity", async ({
  page,
}) => {
  await start(page);
  await selectBuilding(page, "Materials", "Log yard");
  const { x, y } = await hoverOrigin(page);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk?.isRingBlocked()))
    .toBe(false);
  // on a slow runner the first click can get lost: click again until it builds
  await expect(async () => {
    await page.mouse.move(x, y, { steps: 2 });
    await page.mouse.click(x, y);
    expect(await buildingAt(page, origin)).toBe("WoodStorage");
  }).toPass({ timeout: 30_000 });
  // finished at once: bare gravel ground, no soil
  expect(await isUnderConstruction(page, origin)).toBe(false);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getTileMaterial(c), origin),
  ).toBe("gravel");
  await expect
    .poll(() =>
      page.evaluate((c) => window.__solarpunk?.getModelCount(c), origin),
    )
    .toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    origin,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(1000);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getTreeCount(c), origin),
  ).toBe(0);
  // the 3 cleared wood plus forestry fit now
  await expectStock(page, "wood", /\/ 100$/);
  await expect(wood(page)).not.toHaveClass(/error/);
});

for (const [name, size] of [
  ["on desktop", { width: 1280, height: 800 }],
  ["on a phone", { width: 360, height: 740 }],
] as const) {
  test(`a site without wood waits for it and the More dropdown names it ${name}`, async ({
    page,
  }) => {
    await waitingSite(page, size);
  });
}

async function waitingSite(
  page: Page,
  size: { width: number; height: number },
) {
  await page.setViewportSize(size);
  // no weekly tick runs by itself, so a slow runner cannot skip the waiting week
  await installClockWithNativeFrames(page);
  await page.clock.pauseAt(Date.now() + 1000);
  await start(page);
  await selectBuilding(page, "Supplies", "Organic homestead");
  // the camp gives no wood and there is no stock: the homestead is not blocked
  const { x, y } = await hoverOrigin(page);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk?.isRingBlocked()))
    .toBe(false);
  // click again until the site stands: a click can get lost while the ring is
  // still catching up with the pointer
  await expect
    .poll(
      async () => {
        if ((await buildingAt(page, origin)) !== "OrganicHomestead") {
          await page.mouse.move(x, y, { steps: 2 });
          await page.mouse.click(x, y);
        }
        return buildingAt(page, origin);
      },
      { timeout: 30_000, intervals: [300] },
    )
    .toBe("OrganicHomestead");
  await page.clock.runFor(1000);
  // forestry delivers 1 wood per week, a worker-week needs 1 wood: the site
  // waits every other week
  const panel = await openDropdown(page, "construction");
  await expect(panel.getByTestId("row-Construction sites")).toHaveText(
    /sites1 \(1 waiting: wood\)$/,
  );
  await expect(panel.getByTestId("row-Construction sites")).toHaveClass(
    /error/,
  );
  await expect(page.getByTestId("hud-construction-button")).toHaveClass(
    /error/,
  );
  // the longer text does not push the page wider than the screen
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("the ring is not red where the cleared wood does not fit", async ({
  page,
}) => {
  await start(page);
  await page.evaluate(() => window.__solarpunk?.addResources({ wood: 5 }));
  await selectBuilding(page, "Supplies", "Organic homestead");
  const { x, y } = await hoverOrigin(page);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk?.isRingBlocked()), {
      timeout: 30_000,
    })
    .toBe(false);
  // on a slow runner the click can get lost: click again until the site stands
  await expect(async () => {
    await page.mouse.move(x, y, { steps: 2 });
    if ((await buildingAt(page, origin)) !== "OrganicHomestead") {
      await page.mouse.click(x, y);
    }
    expect(await buildingAt(page, origin)).toBe("OrganicHomestead");
  }).toPass({ timeout: 30_000 });
});
