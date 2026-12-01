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

test("the Leisure category offers the club", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await openCategory(page, "Leisure");
  // the club is achieved (unlockAll) by the fixture
  await expect(
    page.getByRole("button", { name: "Club", exact: true }),
  ).toHaveAttribute("aria-disabled", "false");
});

test("a DJ plays, an adult with Dancing goes dancing and a resident of 17 does not", async ({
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
    for (const r of [5, 7, 9]) {
      hooks.addSolarField({ q: -4, r });
    }
    hooks.addClub({ q: 2, r: 0 });
    hooks.setPopulation(10);
  });
  await finishConstruction(page);
  await nextWeek(page);
  const ids = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map(({ id }) => id),
  );
  expect(ids.length).toBeGreaterThanOrEqual(8);
  // the first resident is 17, all others are adults
  const [teen, ...adults] = ids;
  await page.evaluate(
    ({ teenId, adultIds }) => {
      const hooks = window.__solarpunk!;
      hooks.setResidentAge(teenId, 17);
      hooks.setHobby(teenId, "Dancing");
      for (const id of adultIds) {
        hooks.setResidentAge(id, 20);
        hooks.setHobby(id, "Dancing");
      }
    },
    { teenId: teen, adultIds: adults },
  );
  await nextWeek(page);

  await expect(async () => {
    const dj = await page.evaluate(
      (list) =>
        list.some(
          (id) => window.__solarpunk!.getSettlerOccupation(id) === "DJ",
        ),
      ids,
    );
    if (!dj) {
      await nextWeek(page);
    }
    expect(dj).toBe(true);
  }).toPass({ timeout: 120_000 });

  await expect(async () => {
    const result = await page.evaluate(
      ({ teenId, adultIds }) => {
        const hooks = window.__solarpunk!;
        let teenDanced = false;
        const isDancing = () =>
          adultIds.some(
            (id) => hooks.getSettlerActivity(id) === "Dancing at the club",
          );
        let adultDanced = false;
        for (let i = 0; i < 160; i++) {
          teenDanced ||=
            hooks.getSettlerActivity(teenId) === "Dancing at the club";
          adultDanced ||= isDancing();
          hooks.advanceSettlers(0.25);
        }
        return { adultDanced, teenDanced };
      },
      { teenId: teen, adultIds: adults },
    );
    if (!result.adultDanced) {
      await nextWeek(page);
    }
    expect(result.adultDanced).toBe(true);
    expect(result.teenDanced).toBe(false);
  }).toPass({ timeout: 120_000 });
});
