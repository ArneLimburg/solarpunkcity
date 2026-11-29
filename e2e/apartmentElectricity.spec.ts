import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  installClockWithNativeFrames,
  selectBuilding,
  tilePosition,
} from "./helpers";

// between the 320 px wide panels at the left and the right of the 800x600 viewport
const house = { q: -1, r: 0 };

const info = (page: Page) => page.getByTestId("building-info");

async function click(page: Page, coords: { q: number; r: number }) {
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
}

// builds the apartment building, fixes the weather (wind 1), sets the
// population and calculates exactly one week
async function setup(page: Page, population: number, withEnergy: boolean) {
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
  await selectBuilding(page, "Residential", "Apartment building");
  const { x, y } = await tilePosition(page, house);
  await page.mouse.move(x, y, { steps: 5 });
  await expect
    .poll(
      () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      { timeout: 30_000 },
    )
    .toBe(1);
  await page.mouse.click(x, y);
  await expect
    .poll(
      () => page.evaluate((c) => window.__solarpunk?.getBuildingType(c), house),
      { timeout: 30_000 },
    )
    .toBe("AppartmentBuilding");
  await page.keyboard.press("Escape");
  await finishConstruction(page);
  await page.evaluate(
    ([count, energy]) => {
      const hooks = window.__solarpunk!;
      hooks.setWeatherOverride({ sun: 1, wind: 1 });
      if (energy) {
        hooks.addSolarField({ q: 3, r: -4 });
        hooks.addWindTurbine({ q: 5, r: -4 });
        hooks.finishConstruction();
      }
      hooks.setPopulation(count as number);
    },
    [population, withEnergy] as const,
  );
  await page.clock.runFor(1000); // one weekly tick
  await click(page, house);
}

test("a full apartment building shows its electricity supply", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await setup(page, 15, true);
  const section = info(page).getByTestId("info-electricity");
  await expect(section).toContainText("Electricity (last week)");
  await expect(section.getByTestId("info-energy-demand")).toHaveText(
    /Demand\s*\S*\s*0\.385/,
  );
  await expect(section.getByTestId("info-energy-rooftop")).toHaveText(
    /0\.050$/,
  );
  await expect(section.getByTestId("info-energy-grid")).toHaveText(/0\.335$/);
  await expect(section.getByTestId("info-energy-missing")).toHaveCount(0);
  await expect(info(page).getByTestId("info-power-shortage")).toHaveCount(0);
});

test("an apartment building without energy reports a power shortage", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await setup(page, 15, false);
  const section = info(page).getByTestId("info-electricity");
  await expect(section.getByTestId("info-energy-grid")).toHaveText(/0\.000$/);
  await expect(section.getByTestId("info-energy-missing")).toHaveText(
    /0\.335$/,
  );
  await expect(info(page).getByTestId("info-power-shortage")).toHaveText(
    /Power shortage/,
  );
});

test("an empty apartment building is covered by its rooftop", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await setup(page, 0, true);
  const section = info(page).getByTestId("info-electricity");
  await expect(section.getByTestId("info-energy-demand")).toHaveText(/0\.040$/);
  await expect(section.getByTestId("info-energy-rooftop")).toHaveText(
    /0\.040$/,
  );
  await expect(section.getByTestId("info-energy-grid")).toHaveText(/0\.000$/);
  await expect(info(page).getByTestId("info-power-shortage")).toHaveCount(0);
});
