import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, grantWood, selectBuilding } from "./helpers";
import { tilePosition } from "./helpers";

const sawmill = { q: 0, r: -3 };
const house = { q: 3, r: -3 };

const info = (page: Page) => page.getByTestId("building-info");

async function click(page: Page, coords: { q: number; r: number }) {
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
}

async function place(
  page: Page,
  category: string,
  type: string,
  label: string,
  coords: { q: number; r: number },
) {
  await selectBuilding(page, category, label);
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y, { steps: 5 });
  await expect
    .poll(
      () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      {
        timeout: 30_000,
      },
    )
    .toBeGreaterThan(0);
  await page.mouse.click(x, y);
  await expect
    .poll(
      () =>
        page.evaluate((c) => window.__solarpunk?.getBuildingType(c), coords),
      { timeout: 30_000 },
    )
    .toBe(type);
  await page.keyboard.press("Escape");
}

async function fitsWithoutScrolling(panel: Locator) {
  const { scroll, client } = await panel.evaluate((el) => ({
    scroll: el.scrollHeight,
    client: el.clientHeight,
  }));
  expect(scroll).toBeLessThanOrEqual(client);
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]) {
  test(`panels share a header and fit without scrolling at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(viewport);
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await grantWood(page);
    await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));

    // build details of the apartment
    await selectBuilding(page, "Residential", "Apartment building");
    const details = page.getByTestId("building-details");
    await expect(details.getByTestId("panel-header")).toHaveCount(1);
    await fitsWithoutScrolling(details);
    if (viewport.width >= 600) {
      expect((await details.boundingBox())!.width).toBe(320);
    }
    // clicks inside the panel stay out of the map and dismiss the details
    await details.click();
    await expect(details).toHaveCount(0);
    await page.keyboard.press("Escape");

    // the apartment site
    await place(
      page,
      "Residential",
      "AppartmentBuilding",
      "Apartment building",
      house,
    );
    await click(page, house);
    await expect(info(page).getByTestId("info-progress")).toBeVisible();
    await expect(info(page).getByTestId("panel-header")).toHaveCount(1);
    await fitsWithoutScrolling(info(page));
    await page.getByRole("button", { name: "Close building info" }).click();
    await expect(info(page)).toHaveCount(0);

    // the working sawmill
    await place(page, "Production", "Sawmill", "Sawmill", sawmill);
    await finishConstruction(page);
    await click(page, sawmill);
    await expect(info(page).getByTestId("info-last-week")).toBeVisible({
      timeout: 30_000,
    });
    await expect(info(page).getByTestId("panel-header")).toHaveCount(1);
    await fitsWithoutScrolling(info(page));
  });
}

test("the inspector keeps its size across two weekly ticks", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
  await place(page, "Production", "Sawmill", "Sawmill", sawmill);
  await finishConstruction(page);
  await click(page, sawmill);
  await expect(info(page).getByTestId("info-last-week")).toBeVisible({
    timeout: 30_000,
  });
  const before = (await info(page).boundingBox())!;
  // the date moves on by one week with each tick
  const date = page.getByTestId("hud-date-button");
  const start = await date.textContent();
  await expect(date).not.toHaveText(start!, { timeout: 30_000 });
  const second = await date.textContent();
  await expect(date).not.toHaveText(second!, { timeout: 30_000 });
  const after = (await info(page).boundingBox())!;
  expect(after.width).toBe(before.width);
  expect(after.height).toBe(before.height);
});
