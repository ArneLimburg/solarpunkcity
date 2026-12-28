import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, keepFed, tilePosition } from "./helpers";

const info = (page: Page) => page.getByTestId("building-info");
const home = { q: -3, r: 0 };
// 10 to 12 steps from the home: only by bike; on the home's bank of the river
// (the river runs at q = 4 in this row)
const school = { q: 3, r: 0 };

// children who live far from the only school and have bike reach go there by
// bike; the building info and the satisfaction details name them
test("the school info and the satisfaction details show the students who come by bike", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await page.evaluate((spot) => {
    const solar = window.__solarpunk!;
    solar.addResources({ wood: 100 });
    solar.addConstructionSite("Sawmill", { q: -7, r: 0 });
    solar.finishConstruction();
    solar.addResources({ planks: 20 });
    solar.addConstructionSite("AppartmentBuilding", spot);
  }, home);
  await finishConstruction(page);
  await page.evaluate(() => {
    const solar = window.__solarpunk!;
    solar.setWeatherOverride({ sun: 1, wind: 0 });
    for (let i = 0; i < 4; i++) solar.addSolarField({ q: 0, r: 1 + i });
    solar.addBikeWorkshop({ q: -4, r: 1 });
    solar.addSchool({ q: 3, r: 0 });
  });
  // a roster with adults for the workshop and the teachers; everybody else
  // is a child of 12 (the ages are set again until the tick has seen them)
  await expect(async () => {
    await page.evaluate(() => {
      const solar = window.__solarpunk!;
      if (solar.getSettlers().length < 15) solar.setPopulation(15);
      solar
        .getSettlers()
        .forEach(({ id }, i) => solar.setResidentAge(id, i < 8 ? 30 : 12));
    });
    // close the info of a previous attempt first
    await page.keyboard.press("Escape");
    await expect(info(page)).toHaveCount(0);
    const center = await tilePosition(page, school);
    await page.mouse.move(center.x, center.y + 10, { steps: 5 });
    await page.mouse.click(center.x, center.y + 10);
    await expect(info(page).getByTestId("info-school-bike")).toHaveText(
      /^\d+ of them by bike$/,
      { timeout: 4_000 },
    );
  }).toPass({ timeout: 150_000, intervals: [1_000] });

  await page.keyboard.press("Escape");
  const view = page.getByTestId("statistics-view");
  await expect(async () => {
    await page.evaluate(() => {
      const solar = window.__solarpunk!;
      solar
        .getSettlers()
        .forEach(({ id }, i) => solar.setResidentAge(id, i < 8 ? 30 : 12));
    });
    if ((await view.count()) === 0) {
      await page.getByTestId("satisfaction-badge").click();
    }
    if ((await view.getAttribute("data-page")) !== "satisfaction") {
      await view.getByTestId("detail-satisfaction").click();
    }
    await expect(view.getByTestId("satisfaction-factor-school")).toContainText(
      "with a long way to school by bike",
      { timeout: 4_000 },
    );
  }).toPass({ timeout: 90_000, intervals: [1_000] });
});
