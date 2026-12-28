import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  installClockWithNativeFrames,
  keepFed,
} from "./helpers";
import { tileZ } from "../src/view/walking/walkers";
import { FIELD } from "../src/view/3d/stadiumModel";

// the clock is paused: every week is one explicit tick
const nextWeek = (page: import("@playwright/test").Page) =>
  page.clock.runFor(1000);

const STADIUM = { q: 3, r: 0 };

for (const fan of [
  { hobby: "Sports", activity: "Watching a match", stands: true },
  { hobby: "Rock music", activity: "Listening to a concert", stands: false },
] as const) {
  test(`${fan.hobby} fans of the stadium are ${
    fan.stands ? "in the stands" : "on the field"
  }`, async ({ page }) => {
    test.setTimeout(240_000);
    await installClockWithNativeFrames(page);
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await keepFed(page);
    await grantWood(page);
    await page.evaluate((stadium) => {
      const hooks = window.__solarpunk!;
      hooks.addConstructionSite("AppartmentBuilding", { q: -1, r: 0 });
      hooks.addConstructionSite("AppartmentBuilding", { q: -2, r: 1 });
      hooks.setWeatherOverride({ sun: 1, wind: 1 });
      // next to the stadium: energy only reaches its own power network
      for (const r of [0, -1, -2]) {
        hooks.addSolarField({ q: 6, r });
      }
      hooks.addStadium(stadium);
      // the stadium has 22 staff: fill both apartment buildings (2 x 15) so
      // that settlers are left over as fans
      hooks.setPopulation(30);
    }, STADIUM);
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

    // wait for fans that watch the event of the week, then check where they
    // stand: in the stands (outside the field) or on the field
    await expect(async () => {
      const positions = await page.evaluate(
        ({ list, activity }) => {
          const hooks = window.__solarpunk!;
          const watching = () =>
            hooks
              .getSettlers()
              .filter(
                ({ id }) =>
                  list.includes(id) &&
                  hooks.getSettlerActivity(id) === activity,
              )
              .map(({ z }) => z);
          for (let i = 0; i < 160 && watching().length === 0; i++) {
            hooks.advanceSettlers(0.25);
          }
          return watching();
        },
        { list: ids, activity: fan.activity },
      );
      if (positions.length === 0) {
        await nextWeek(page);
      }
      expect(positions.length).toBeGreaterThan(0);
      for (const z of positions) {
        const outside = Math.abs(z - tileZ(STADIUM)) > FIELD.depth / 2;
        expect(outside).toBe(fan.stands);
      }
    }).toPass({ timeout: 120_000 });
  });
}
