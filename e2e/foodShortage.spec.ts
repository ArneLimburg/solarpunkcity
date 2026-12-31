import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  installClockWithNativeFrames,
  seedRandom,
} from "./helpers";

const view = (page: Page) => page.getByTestId("statistics-view");
const badge = (page: Page) => page.getByTestId("satisfaction-badge");

// more farms than the settlers can staff; the people eat more than they grow
const FARMS = [
  { q: 3, r: 0 },
  { q: 5, r: 0 },
  { q: 7, r: 0 },
  { q: -3, r: 4 },
  { q: -5, r: 4 },
  { q: -7, r: 4 },
];

async function start(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await installClockWithNativeFrames(page);
  await page.clock.pauseAt(Date.now() + 1000);
  await seedRandom(page, 2);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
}

// farms of the last tick without workers, in placement order
const farmsWithoutWorkers = (page: Page) =>
  page.evaluate(() =>
    window
      .__solarpunk!.getFoodProducers()
      .filter((farm) => farm.status === "no-workers")
      .map((farm) => farm.center),
  );

test("the food tile and the food page explain a shortage and mark the farms", async ({
  page,
}) => {
  await start(page);
  await page.evaluate((spots) => {
    window.__solarpunk!.addResources({ wood: 200, food: 30 });
    for (const spot of spots) {
      window.__solarpunk!.addConstructionSite("Farm", spot);
    }
  }, FARMS);
  await finishConstruction(page);
  // only the adults work, but everybody eats: few workers, many mouths
  await expect(async () => {
    await page.clock.runFor(1000);
    const count = await page.evaluate(() => {
      window.__solarpunk!.setPopulation(60);
      const ids = window.__solarpunk!.getSettlers().map(({ id }) => id);
      ids.slice(2).forEach((id) => window.__solarpunk!.setResidentAge(id, 8));
      return ids.length;
    });
    expect(count).toBeGreaterThanOrEqual(60);
  }).toPass({ timeout: 30_000 });
  await expect(async () => {
    await page.clock.runFor(1000);
    expect((await farmsWithoutWorkers(page)).length).toBeGreaterThan(0);
    await badge(page).click();
    await expect(view(page).getByTestId("hint-action-food")).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 30_000 });

  const cause = view(page).getByTestId("cause-food");
  await expect(cause).toContainText(
    /^Lasts \d+ more weeks? · \d+ farms? without/,
  );
  await view(page).getByTestId("detail-food").click();
  await expect(view(page).getByTestId("food-cause")).toContainText("Lasts");
  await view(page).getByTestId("food-cause-action").click();
  await expect(page.getByTestId("highlight-reason")).toHaveText(
    "Farms without workers",
  );
  // the order of the lists differs (placement order or by efficiency)
  const byPosition = (
    a: { q: number; r: number },
    b: { q: number; r: number },
  ) => a.q - b.q || a.r - b.r;
  await expect
    .poll(async () =>
      (
        await page.evaluate(
          () => window.__solarpunk!.getHighlightStats().centers,
        )
      ).sort(byPosition),
    )
    .toEqual((await farmsWithoutWorkers(page)).sort(byPosition));
});

test("the food page names the resource the farms lack and marks those farms", async ({
  page,
}) => {
  await start(page);
  await page.evaluate(() => {
    window.__solarpunk!.addResources({ wood: 200, food: 30 });
    // energy is achieved, but the farm is not connected to the solar field
    window.__solarpunk!.setWeatherOverride({ sun: 1, wind: 1 });
    window.__solarpunk!.addSolarField({ q: 9, r: 0 });
    window.__solarpunk!.addResources({ planks: 100, concrete: 100 });
    window.__solarpunk!.addConstructionSite("AgroIndustrial", { q: -5, r: 0 });
  });
  await finishConstruction(page);
  // the children eat, the agro-industrial farm lacks energy
  await expect(async () => {
    await page.clock.runFor(1000);
    await page.evaluate(() => {
      window.__solarpunk!.setPopulation(60);
      const ids = window.__solarpunk!.getSettlers().map(({ id }) => id);
      ids.slice(2).forEach((id) => window.__solarpunk!.setResidentAge(id, 8));
    });
    await page.clock.runFor(1000);
    const farms = await page.evaluate(() =>
      window.__solarpunk!.getFoodProducers(),
    );
    expect(
      farms.filter((farm) => farm.status === "missing-resources").length,
    ).toBeGreaterThan(0);
    await badge(page).click();
    await expect(view(page).getByTestId("hint-action-food")).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 30_000 });
  await view(page).getByTestId("detail-food").click();
  await view(page).getByTestId("food-cause-action").click();
  await expect(page.getByTestId("highlight-reason")).toContainText(
    /^Farms without \w+$/,
  );
  await expect
    .poll(async () =>
      page.evaluate(() => window.__solarpunk!.getHighlightStats().centers),
    )
    .toEqual([{ q: -5, r: 0 }]);
});
