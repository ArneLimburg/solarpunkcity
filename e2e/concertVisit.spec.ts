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

test("the Leisure category offers the open-air stage and the concert hall", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await openCategory(page, "Leisure");
  // both are achieved (unlockAll) by the fixture
  for (const name of ["Open-air stage", "Concert hall"]) {
    await expect(
      page.getByRole("button", { name, exact: true }),
    ).toHaveAttribute("aria-disabled", "false");
  }
});

for (const venue of [
  {
    name: "open-air stage",
    add: "addOpenAirStage",
    hobby: "Rock music",
  },
  {
    name: "concert hall",
    add: "addConcertHall",
    hobby: "Classical music",
  },
] as const) {
  test(`musicians play in the ${venue.name} and a resident with the hobby listens`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await installClockWithNativeFrames(page);
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await keepFed(page);
    await grantWood(page);
    await page.evaluate((add) => {
      const hooks = window.__solarpunk!;
      hooks.addConstructionSite("AppartmentBuilding", { q: -1, r: 0 });
      hooks.addConstructionSite("AppartmentBuilding", { q: -2, r: 1 });
      hooks.setWeatherOverride({ sun: 1, wind: 1 });
      for (const r of [5, 7, 9]) {
        hooks.addSolarField({ q: -4, r });
      }
      hooks[add]({ q: 2, r: 0 });
      hooks.setPopulation(10);
    }, venue.add);
    await finishConstruction(page);
    await nextWeek(page);
    const ids = await page.evaluate(() =>
      window.__solarpunk!.getSettlers().map(({ id }) => id),
    );
    expect(ids.length).toBeGreaterThanOrEqual(8);
    await page.evaluate(
      ({ list, hobby }) => {
        for (const id of list) {
          window.__solarpunk!.setResidentAge(id, 20);
          window.__solarpunk!.setHobby(id, hobby);
        }
      },
      { list: ids, hobby: venue.hobby },
    );
    await nextWeek(page);

    await expect(async () => {
      const musician = await page.evaluate(
        (list) =>
          list.some(
            (id) => window.__solarpunk!.getSettlerOccupation(id) === "Musician",
          ),
        ids,
      );
      if (!musician) {
        await nextWeek(page);
      }
      expect(musician).toBe(true);
    }).toPass({ timeout: 120_000 });

    await expect(async () => {
      const listening = await page.evaluate((list) => {
        const hooks = window.__solarpunk!;
        const isListening = () =>
          list.some(
            (id) => hooks.getSettlerActivity(id) === "Listening to a concert",
          );
        for (let i = 0; i < 160; i++) {
          if (isListening()) {
            return true;
          }
          hooks.advanceSettlers(0.25);
        }
        return isListening();
      }, ids);
      if (!listening) {
        await nextWeek(page);
      }
      expect(listening).toBe(true);
    }).toPass({ timeout: 120_000 });
  });
}
