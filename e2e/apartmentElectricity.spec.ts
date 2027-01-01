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

// taps the tile; dy aims above or below its center
async function click(page: Page, coords: { q: number; r: number }, dy = 0) {
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y + dy);
  await page.mouse.click(x, y + dy);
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
        // next to the apartment building: energy only reaches its network
        hooks.addSolarField({ q: -2, r: 0 });
        hooks.addWindTurbine({ q: -2, r: 1 });
        hooks.finishConstruction();
      }
      hooks.setPopulation(count as number);
    },
    [population, withEnergy] as const,
  );
  await page.clock.runFor(1000); // one weekly tick
  // the card opens on a tap and shows the electricity once the week is reported
  let attempt = 0;
  await expect(async () => {
    // a settler that took an earlier tap shows its profile instead of the card
    const close = page.getByRole("button", { name: "Close settler profile" });
    if ((await close.count()) > 0) {
      await close.click();
    }
    // a tap on the selected building would close the card again; a settler
    // standing in front of the tile takes the tap, so the aim changes
    if ((await info(page).count()) === 0) {
      await click(page, house, [0, 12, -12, 20, -20, 6][attempt++ % 6]);
    }
    await expect(info(page).getByTestId("info-electricity")).toBeVisible({
      timeout: 5000,
    });
  }).toPass({ timeout: 120_000 });
}

// the exact value of an energy chip (data-value), in kWh
async function chip(page: Page, name: string) {
  const value = await info(page)
    .getByTestId(`info-energy-${name}`)
    .getAttribute("data-value");
  return Math.round(parseFloat(value!) * 1000);
}

// residents may die or leave during the weekly tick, so the demand is checked
// against the occupants of the reported week (40 kWh + 23 kWh each), not 15
function occupantsOf(demand: number) {
  return (demand - 40) / 23;
}

test("a full apartment building shows its electricity supply", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await setup(page, 15, true);
  const section = info(page).getByTestId("info-electricity");
  await expect(section).toContainText("Electricity (last week)");
  const demand = await chip(page, "demand");
  expect(Number.isInteger(occupantsOf(demand))).toBe(true);
  expect(occupantsOf(demand)).toBeGreaterThan(5);
  expect(occupantsOf(demand)).toBeLessThanOrEqual(15);
  await expect(section.getByTestId("info-energy-rooftop")).toHaveText(
    /50 kWh$/,
  );
  expect(await chip(page, "grid")).toBe(demand - 50);
  // the text is the demand in kWh, a whole number
  await expect(section.getByTestId("info-energy-demand")).toHaveText(
    new RegExp(`${demand.toLocaleString("en")} kWh$`),
  );
  await expect(section.getByTestId("info-energy-missing")).toHaveCount(0);
  await expect(info(page).getByTestId("info-power-shortage")).toHaveCount(0);
});

test("an apartment building without energy reports a power shortage", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await setup(page, 15, false);
  const section = info(page).getByTestId("info-electricity");
  await expect(section.getByTestId("info-energy-grid")).toHaveText(/0 kWh$/);
  await expect(section.getByTestId("info-energy-missing")).toBeVisible();
  const demand = await chip(page, "demand");
  expect(Number.isInteger(occupantsOf(demand))).toBe(true);
  expect(occupantsOf(demand)).toBeGreaterThan(5);
  expect(await chip(page, "missing")).toBe(demand - 50);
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
  await expect(section.getByTestId("info-energy-demand")).toHaveText(/40 kWh$/);
  await expect(section.getByTestId("info-energy-rooftop")).toHaveText(
    /40 kWh$/,
  );
  await expect(section.getByTestId("info-energy-grid")).toHaveText(/0 kWh$/);
  await expect(info(page).getByTestId("info-power-shortage")).toHaveCount(0);
});
