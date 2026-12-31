import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { installClockWithNativeFrames, openDropdown } from "./helpers";

// the save survives the reload within a test
test.use({ clearSave: false });

const SAVE_KEY = "solarpunkcity.save";

const apartment = { q: -6, r: 4 };
const site = { q: -6, r: 8 };
const pylons = [
  { q: -10, r: 0 },
  { q: -5, r: 0 },
];
const sportsField = { q: 10, r: 6 };
const tiles = [apartment, site, ...pylons, sportsField];

async function start(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
}

// what the dev hooks report about the buildings
const report = (page: Page) =>
  page.evaluate((coordinates) => {
    const hooks = window.__solarpunk!;
    return {
      models: coordinates.map((c) => hooks.getModelCount(c)),
      types: coordinates.map((c) => hooks.getBuildingType(c)),
      sites: coordinates.map((c) => hooks.isUnderConstruction(c)),
      cables: hooks.getCableStats().cables,
    };
  }, tiles);

test("a saved city opens with its week, buildings and cables", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // the weekly tick runs only when the test says so
  await installClockWithNativeFrames(page);
  await start(page);
  await page.evaluate(
    ([a, s, p, field]) => {
      const hooks = window.__solarpunk!;
      hooks.addResources({ wood: 500, planks: 500 });
      hooks.addConstructionSite("AppartmentBuilding", a);
      hooks.finishConstruction();
      p.forEach((coords) => hooks.addPylon(coords));
      hooks.addSportsField(field);
      // the hooks above finish every site, so this one comes last
      hooks.addConstructionSite("AppartmentBuilding", s);
    },
    [apartment, site, pylons, sportsField] as const,
  );
  await expect.poll(() => report(page)).toMatchObject({ cables: 1 });
  const before = await report(page);
  expect(before.types).toEqual([
    "AppartmentBuilding",
    "AppartmentBuilding",
    "Pylon",
    "Pylon",
    "SportsField",
  ]);
  expect(before.sites).toEqual([false, true, false, false, false]);

  // the game runs on for a few weeks, then it is saved
  await page.clock.runFor(3000);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getHudState().week))
    .toBeGreaterThan(1);
  const { week, saved, population, resources, history } = await page.evaluate(
    () => {
      const hooks = window.__solarpunk!;
      return {
        saved: hooks.saveGame(),
        week: hooks.getHudState().week,
        population: hooks.getResidentIds().length,
        resources: hooks.getResources(),
        history: hooks.getStatistics().history,
      };
    },
  );
  expect(saved).toBe(true);
  expect(
    await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY),
  ).toContain('"version":2');

  await start(page);
  // the rules continue from the saved week
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getHudState().week))
    .toBe(week);
  await expect(await openDropdown(page, "date")).toContainText(
    `Week ${week} since founding`,
  );
  await expect.poll(() => report(page)).toEqual(before);

  // population and resources continue from the save (the clock is paused)
  await expect
    .poll(() =>
      page.evaluate(() => window.__solarpunk!.getResidentIds().length),
    )
    .toBe(population);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getResources()))
    .toEqual(resources);

  // the statistics keep their history: no second or changed point of week 0
  expect(history[0].week).toBe(0);
  await expect
    .poll(() =>
      page.evaluate(() => window.__solarpunk!.getStatistics().history),
    )
    .toEqual(history);
  expect(errors).toEqual([]);
});

test("a saved city with one board expansion opens with the larger board", async ({
  page,
}) => {
  await start(page);
  const grown = await page.evaluate(() => window.__solarpunk!.expandBoard());
  expect(await page.evaluate(() => window.__solarpunk!.saveGame())).toBe(true);
  await start(page);
  expect(
    await page.evaluate(() => window.__solarpunk!.getBoardBounds()),
  ).toEqual(grown);
  expect(grown.qMax).toBeGreaterThan(30);
});

test("a broken text under the key opens a new city", async ({ page }) => {
  await start(page);
  await page.evaluate((k) => localStorage.setItem(k, "{broken"), SAVE_KEY);
  await start(page);
  expect(
    await page.evaluate(() => window.__solarpunk!.getBoardBounds()),
  ).toEqual({ qMin: -30, qMax: 30, sMin: -30, sMax: 30 });
  expect(
    await page.evaluate(() =>
      window.__solarpunk!.getBuildingType({ q: 0, r: 0 }),
    ),
  ).toBe("SettlersCamp");
  // the unreadable save stays in the storage
  expect(await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY)).toBe(
    "{broken",
  );
});
