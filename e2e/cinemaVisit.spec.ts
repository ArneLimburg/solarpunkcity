import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  installClockWithNativeFrames,
  keepFed,
  openCategory,
} from "./helpers";

// the clock is paused: every week is one explicit tick
const nextWeek = (page: import("@playwright/test").Page) =>
  page.clock.runFor(1000);

test("the Leisure category offers the cinema", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await openCategory(page, "Leisure");
  // the cinema costs planks and needs energy, both achieved (unlockAll) by the fixture
  await expect(
    page.getByRole("button", { name: "Cinema", exact: true }),
  ).toHaveAttribute("aria-disabled", "false");
});

test("a projectionist shows a film and a resident with the hobby watches it", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await grantWood(page);
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.addConstructionSite("AppartmentBuilding", { q: -1, r: 0 });
    hooks.addConstructionSite("AppartmentBuilding", { q: -2, r: 1 });
    hooks.setWeatherOverride({ sun: 1, wind: 1 });
    hooks.addSolarField({ q: 0, r: 3 });
    hooks.addCinema({ q: 2, r: 0 });
    hooks.setPopulation(8);
  });
  await finishConstruction(page);
  await nextWeek(page);
  const ids = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map(({ id }) => id),
  );
  expect(ids.length).toBeGreaterThanOrEqual(8);
  await page.evaluate((list) => {
    for (const id of list) {
      window.__solarpunk!.setResidentAge(id, 20);
      window.__solarpunk!.setHobby(id, "Cinema");
    }
  }, ids);
  await nextWeek(page);

  await expect(async () => {
    const projectionist = await page.evaluate(
      (list) =>
        list.some(
          (id) =>
            window.__solarpunk!.getSettlerOccupation(id) === "Projectionist",
        ),
      ids,
    );
    if (!projectionist) {
      await nextWeek(page);
    }
    expect(projectionist).toBe(true);
  }).toPass({ timeout: 120_000 });

  await expect(async () => {
    const watching = await page.evaluate((list) => {
      const hooks = window.__solarpunk!;
      for (let i = 0; i < 160; i++) {
        if (
          list.some((id) => hooks.getSettlerActivity(id) === "Watching a film")
        ) {
          return true;
        }
        hooks.advanceSettlers(0.25);
      }
      return list.some(
        (id) => hooks.getSettlerActivity(id) === "Watching a film",
      );
    }, ids);
    if (!watching) {
      await nextWeek(page);
    }
    expect(watching).toBe(true);
  }).toPass({ timeout: 120_000 });
});
