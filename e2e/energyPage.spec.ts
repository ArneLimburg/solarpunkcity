import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction } from "./helpers";

const view = (page: Page) => page.getByTestId("statistics-view");
const centers = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getHighlightStats().centers);

const SAWMILL = { q: 3, r: 0 };
const BATTERY = { q: -3, r: 4 };

// a sawmill without any generator and an empty battery storage
async function start(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(
    ([sawmill, battery]) => {
      window.__solarpunk!.addResources({ wood: 100 });
      window.__solarpunk!.addConstructionSite("Sawmill", sawmill);
      window.__solarpunk!.addBatteryStorage(battery);
    },
    [SAWMILL, BATTERY],
  );
  await finishConstruction(page);
  // the next weekly tick reports the sawmill without energy
  await page.getByTestId("satisfaction-badge").click();
  await expect(view(page).getByTestId("overview-energy")).toHaveAttribute(
    "data-status",
    "red",
    { timeout: 60_000 },
  );
}

test("the red energy tile names the cause and marks the buildings without energy", async ({
  page,
}) => {
  await start(page);
  await expect(view(page).getByTestId("cause-energy")).toContainText(
    "without energy",
  );
  await expect(view(page).getByTestId("cause-energy")).toContainText(
    "energy missing",
  );
  await expect(view(page).getByTestId("hint-action-energy")).toHaveAttribute(
    "data-action",
    "build",
  );
  await view(page).getByTestId("hint-extra-energy").click();
  await expect(view(page)).toHaveCount(0);
  await expect.poll(() => centers(page)).toEqual([SAWMILL]);
});

test("the energy page lists the generation per source", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => {
    window.__solarpunk!.setWeatherOverride({ sun: 1, wind: 1 });
    window.__solarpunk!.addSolarField({ q: 3, r: 0 });
    window.__solarpunk!.addWindTurbine({ q: -3, r: 4 });
    window.__solarpunk!.finishConstruction();
  });
  await page.getByTestId("satisfaction-badge").click();
  await view(page).getByTestId("detail-energy").click();
  const section = view(page).getByTestId("statistics-energy");
  // the next weekly tick reports the generation
  await expect(section.getByTestId("energy-solar")).toBeVisible({
    timeout: 60_000,
  });
  await expect(section.getByTestId("energy-wind")).toBeVisible();
});

test("the energy page lists the power networks and the buildings not connected", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // a network that is short of energy (no sun, no wind), a network with a
  // surplus and a separate sawmill without any connection
  await page.evaluate(() => {
    window.__solarpunk!.setWeatherOverride({ sun: 0.05, wind: 0 });
    window.__solarpunk!.addResources({ wood: 300 });
    window.__solarpunk!.addSolarField({ q: 9, r: 0 });
    window.__solarpunk!.addSolarField({ q: 3, r: 0 });
    window.__solarpunk!.addConstructionSite("Sawmill", { q: 3, r: 1 });
    window.__solarpunk!.addConstructionSite("Sawmill", { q: -6, r: 0 });
    window.__solarpunk!.finishConstruction();
  });
  await page.getByTestId("satisfaction-badge").click();
  await view(page).getByTestId("detail-energy").click();
  const section = view(page).getByTestId("statistics-energy");
  await expect(section.getByTestId("energy-networks")).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    section.getByTestId("energy-network-not-connected"),
  ).toContainText("Not connected");
  await expect(section.getByTestId("energy-network-0")).toContainText(
    "without energy",
  );
  await expect(section.getByTestId("energy-network-1")).toBeVisible();
});

test("the energy page shows generation, use, storages and marks the empty ones", async ({
  page,
}) => {
  await start(page);
  await view(page).getByTestId("detail-energy").click();
  await expect(view(page)).toHaveAttribute("data-page", "energy");
  const section = view(page).getByTestId("statistics-energy");
  await expect(section.getByTestId("energy-weather")).toContainText("sun");
  await expect(section.getByTestId("energy-used")).toBeVisible();
  await expect(section.getByTestId("energy-storages")).toContainText(
    "(1 storages)",
  );
  await expect(section.getByTestId("energy-withoutEnergy-value")).toHaveText(
    "1",
  );
  await section.getByTestId("show-emptyStorages").click();
  await expect(view(page)).toHaveCount(0);
  await expect.poll(() => centers(page)).toEqual([BATTERY]);

  // the buildings without energy
  await page.getByTestId("highlight-close").click();
  await page.getByTestId("satisfaction-badge").click();
  await view(page).getByTestId("detail-energy").click();
  await view(page).getByTestId("show-withoutEnergy").click();
  await expect.poll(() => centers(page)).toEqual([SAWMILL]);
});
