import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  installClockWithNativeFrames,
  keepFed,
} from "./helpers";
import { HEX_SIZE } from "../src/engine/hexGeometry";
import { tileX, tileZ } from "../src/view/walking/walkers";
import { getWorkSpots } from "../src/view/walking/workSpots";

// the clock is paused: every week is one explicit tick
const nextWeek = (page: import("@playwright/test").Page) =>
  page.clock.runFor(1000);

const STADIUM = { q: 3, r: 0 };
const STAFF = ["Athlete", "Musician", "Stage crew"];

test("the staff of a stadium stand on the spots of the current event", async ({
  page,
}) => {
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
    // the stadium has 22 staff and works only when fully staffed: fill both
    // apartment buildings (2 x 15)
    hooks.setPopulation(30);
  }, STADIUM);
  await finishConstruction(page);
  await nextWeek(page);
  const ids = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map(({ id }) => id),
  );
  expect(ids.length).toBeGreaterThanOrEqual(26);
  await page.evaluate((list) => {
    for (const id of list) {
      window.__solarpunk!.setResidentAge(id, 20);
      // the stadium is needed only if a housed resident wants it
      window.__solarpunk!.setHobby(id, "Sports");
    }
  }, ids);
  await nextWeek(page);

  // the stadium is staffed: wait for the weeks in which its staff works there
  await expect(async () => {
    const working = await page.evaluate(
      ({ list, staff }) =>
        list.filter((id) =>
          staff.includes(window.__solarpunk!.getSettlerOccupation(id) ?? ""),
        ).length,
      { list: ids, staff: STAFF },
    );
    if (working < 4) {
      await nextWeek(page);
    }
    expect(working).toBeGreaterThanOrEqual(4);
  }).toPass({ timeout: 120_000 });

  // every worker of the stadium stands on the spot of their number in the
  // staff (by resident ID), with its heading, for the event of the week
  await expect(async () => {
    const state = await page.evaluate(
      ({ list, staff }) => {
        const hooks = window.__solarpunk!;
        hooks.advanceSettlers(60);
        const workers = hooks
          .getSettlers()
          .filter(({ id }) =>
            staff.includes(hooks.getSettlerOccupation(id) ?? ""),
          )
          .sort((a, b) => a.id - b.id)
          .map(({ id, x, z, heading }) => ({
            x,
            z,
            heading,
            occupation: hooks.getSettlerOccupation(id),
          }));
        return { workers, count: list.length, week: hooks.getHudState().week };
      },
      { list: ids, staff: STAFF },
    );
    const { workers } = state;
    if (workers.length < 4) {
      await nextWeek(page);
    }
    expect(workers.length).toBeGreaterThanOrEqual(4);
    const match = workers[0].occupation === "Athlete";
    const spots = getWorkSpots("Stadium", match ? 0 : 4)!;
    workers.forEach((worker, i) => {
      expect(worker.x).toBeCloseTo(tileX(STADIUM) + spots[i].x * HEX_SIZE, 6);
      expect(worker.z).toBeCloseTo(tileZ(STADIUM) + spots[i].z * HEX_SIZE, 6);
      // the heading may differ by whole turns
      expect(Math.sin(worker.heading - spots[i].heading)).toBeCloseTo(0, 6);
      expect(Math.cos(worker.heading - spots[i].heading)).toBeGreaterThan(0);
    });
  }).toPass({ timeout: 120_000 });
});
