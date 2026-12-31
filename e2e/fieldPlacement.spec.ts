import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { getFieldOffsets } from "../src/engine/extensions";
import {
  buildingAt,
  buildingLabel,
  categoryLabel,
  finishConstruction,
  grantWood,
  keepFed,
  selectBuilding,
  tilePosition,
} from "./helpers";

const farm = { q: 2, r: -1 };
const field = (index: number) => {
  const { dq, dr } = getFieldOffsets("Farm")[index];
  return { q: farm.q + dq, r: farm.r + dr };
};

const dialog = (page: Page) => page.getByTestId("placement-dialog");
const orders = (page: Page) =>
  page.evaluate((c) => window.__solarpunk!.getFieldOrders(c), farm);

// a finished farm and the solar field selected in the build menu
async function setUp(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await keepFed(page);
  // planks are only held (and delivered to sites) with a finished sawmill
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addConstructionSite("Sawmill", { q: -7, r: 0 });
  });
  await finishConstruction(page);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.addResources({ planks: 60, steel: 10 });
    hooks.addConstructionSite("Farm", c);
    hooks.showSettlers(0);
  }, farm);
  await finishConstruction(page);
  await selectBuilding(
    page,
    categoryLabel("ENERGY"),
    buildingLabel("SolarField"),
  );
}

async function click(page: Page, tile: { q: number; r: number }) {
  const { x, y } = await tilePosition(page, tile);
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.click(x, y);
}

test("a click on an outer field orders its panels, the farm stays and the solar field stays selected", async ({
  page,
}) => {
  test.slow();
  await setUp(page);
  for (const [index, expected] of [
    [2, [2]],
    [4, [2, 4]],
  ] as const) {
    await expect(async () => {
      if (!(await orders(page)).includes(index)) {
        await click(page, field(index));
      }
      expect(await orders(page)).toEqual(expected);
    }).toPass({ timeout: 30_000 });
    expect(await buildingAt(page, farm)).toBe("Farm");
    expect(await buildingAt(page, field(index))).toBe("Farm");
  }
  await expect(dialog(page)).toBeHidden();
});

test("a click on the center of the farm names the reason and orders nothing", async ({
  page,
}) => {
  test.slow();
  await setUp(page);
  await expect(async () => {
    if (!(await dialog(page).isVisible())) {
      await click(page, farm);
    }
    await expect(dialog(page)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByTestId("placement-reason")).toContainText(
    "not a field",
  );
  expect(await orders(page)).toEqual([]);
  expect(await buildingAt(page, farm)).toBe("Farm");
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 640 } });

  test("the first tap shows the ring, the second orders", async ({ page }) => {
    test.slow();
    await setUp(page);
    const target = field(3);
    const tap = async () => {
      const { x, y } = await tilePosition(page, target);
      await page.touchscreen.tap(x, y);
    };
    await expect(async () => {
      const ring = await page.evaluate(() => window.__solarpunk!.getRingTile());
      if (ring?.q !== target.q || ring?.r !== target.r) {
        await tap();
      }
      expect(
        await page.evaluate(() => window.__solarpunk!.getRingTile()),
      ).toEqual(target);
    }).toPass({ timeout: 30_000 });
    expect(await page.evaluate(() => window.__solarpunk!.isRingBlocked())).toBe(
      false,
    );
    expect(await orders(page)).toEqual([]);
    await tap();
    await expect.poll(() => orders(page)).toEqual([3]);
    expect(await buildingAt(page, farm)).toBe("Farm");
  });
});

test("the panel shows the fields and offers cancel and remove in a mixed state", async ({
  page,
}) => {
  test.slow();
  await setUp(page);
  // one field finished, one under construction
  await page.evaluate((c) => {
    window.__solarpunk!.startExtension(c, "FieldSolar", 0);
  }, farm);
  await finishConstruction(page);
  await page.evaluate((c) => {
    window.__solarpunk!.startExtension(c, "FieldSolar", 1);
  }, farm);
  await page.keyboard.press("Escape");
  const info = page.getByTestId("building-info");
  await expect(async () => {
    await click(page, farm);
    await expect(info).toHaveAttribute("data-center", `${farm.q},${farm.r}`, {
      timeout: 1_000,
    });
  }).toPass({ timeout: 30_000 });
  const entry = info.getByTestId("extension-FieldSolar");
  await expect(entry.getByTestId("extension-fields")).toHaveText(
    "1 of 6 fields, 1 under construction",
  );
  await expect(entry.getByTestId("extension-start")).toBeVisible();
  await expect(entry.getByTestId("extension-cancel")).toBeVisible();
  await expect(entry.getByTestId("extension-remove")).toBeVisible();
});
