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

test("the Leisure category offers the stadium", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await openCategory(page, "Leisure");
  // the stadium is achieved (unlockAll) by the fixture
  await expect(
    page.getByRole("button", { name: "Stadium", exact: true }),
  ).toHaveAttribute("aria-disabled", "false");
});

for (const fan of [
  {
    hobby: "Sports",
    staff: "Athlete",
    activity: "Watching a match",
  },
  {
    hobby: "Rock music",
    staff: "Musician",
    activity: "Listening to a concert",
  },
] as const) {
  test(`the ${fan.staff.toLowerCase()}s play in the stadium and a ${fan.hobby} fan shows "${fan.activity}"`, async ({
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
      hooks.addStadium({ q: 3, r: 0 });
      // the stadium has 22 staff: fill both apartment buildings (2 x 15) so
      // that settlers are left over as fans
      hooks.setPopulation(30);
    });
    await finishConstruction(page);
    await nextWeek(page);
    const ids = await page.evaluate(() =>
      window.__solarpunk!.getSettlers().map(({ id }) => id),
    );
    expect(ids.length).toBeGreaterThanOrEqual(26);
    await page.evaluate(
      ({ list, hobby }) => {
        for (const id of list) {
          window.__solarpunk!.setResidentAge(id, 20);
          window.__solarpunk!.setHobby(id, hobby);
        }
      },
      { list: ids, hobby: fan.hobby },
    );
    await nextWeek(page);

    // the staff of the event of the week works in the stadium
    await expect(async () => {
      const working = await page.evaluate(
        ({ list, staff }) =>
          list.some(
            (id) => window.__solarpunk!.getSettlerOccupation(id) === staff,
          ),
        { list: ids, staff: fan.staff },
      );
      if (!working) {
        await nextWeek(page);
      }
      expect(working).toBe(true);
    }).toPass({ timeout: 120_000 });

    // the fans of the event of the week visit the stadium
    await expect(async () => {
      const watching = await page.evaluate(
        ({ list, activity }) => {
          const hooks = window.__solarpunk!;
          const isWatching = () =>
            list.some((id) => hooks.getSettlerActivity(id) === activity);
          for (let i = 0; i < 160; i++) {
            if (isWatching()) {
              return true;
            }
            hooks.advanceSettlers(0.25);
          }
          return isWatching();
        },
        { list: ids, activity: fan.activity },
      );
      if (!watching) {
        await nextWeek(page);
      }
      expect(watching).toBe(true);
    }).toPass({ timeout: 120_000 });
  });
}
