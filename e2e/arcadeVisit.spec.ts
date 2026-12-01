import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  installClockWithNativeFrames,
  keepFed,
  selectBuilding,
  tilePosition,
} from "./helpers";

type Tile = { q: number; r: number };

// places an apartment building from the menu and waits until it stands
async function placeApartment(page: Page, coords: Tile) {
  await selectBuilding(page, "Residential", "Apartment building");
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y, { steps: 5 });
  await expect
    .poll(
      () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      { timeout: 30_000 },
    )
    .toBe(1);
  await page.mouse.click(x, y);
  await expect
    .poll(() => buildingAt(page, coords), { timeout: 30_000 })
    .toBe("AppartmentBuilding");
  await page.keyboard.press("Escape");
}

// the clock is paused: every week is one explicit tick
const nextWeek = (page: Page) => page.clock.runFor(1000);

test("a resident with the hobby walks to the retro arcade and plays there", async ({
  page,
}) => {
  test.setTimeout(240_000);
  // no week passes on its own and the figures only move when the test advances
  // them
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await grantWood(page);
  await placeApartment(page, { q: -1, r: 0 });
  await placeApartment(page, { q: -2, r: 1 });
  await finishConstruction(page);
  const arcade = { q: 1, r: 0 };
  await page.evaluate((c) => window.__solarpunk?.addRetroArcade(c), arcade);
  await page.evaluate(() => window.__solarpunk!.setPopulation(5));
  await nextWeek(page);
  const ids = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map(({ id }) => id),
  );
  expect(ids.length).toBeGreaterThanOrEqual(5);
  // young adults with the hobby: the arcade has room for four of them
  await page.evaluate((list) => {
    for (const id of list) {
      window.__solarpunk!.setResidentAge(id, 20);
      window.__solarpunk!.setHobby(id, "Arcade gaming");
    }
  }, ids);
  await nextWeek(page);

  // every leisure decision is a draw (25 % at this age): decide again until
  // somebody goes, the cooldown of a decline runs down with the figures
  // (small steps, so that the short "Going to the arcade" state is not stepped
  // over)
  let visitor = -1;
  await expect(async () => {
    visitor = await page.evaluate((list) => {
      const hooks = window.__solarpunk!;
      for (let i = 0; i < 124; i++) {
        const found = list.findIndex(
          (id) => hooks.getSettlerActivity(id) === "Going to the arcade",
        );
        if (found >= 0) {
          return found;
        }
        hooks.advanceSettlers(0.25);
      }
      return list.findIndex(
        (id) => hooks.getSettlerActivity(id) === "Going to the arcade",
      );
    }, ids);
    if (visitor < 0) {
      await nextWeek(page);
    }
    expect(visitor).toBeGreaterThanOrEqual(0);
  }).toPass({ timeout: 120_000 });

  await expect
    .poll(
      () =>
        page.evaluate((id) => {
          // small steps, so that a short state is not stepped over
          const hooks = window.__solarpunk!;
          for (let i = 0; i < 40; i++) {
            if (hooks.getSettlerActivity(id) === "Playing arcade games") {
              return true;
            }
            hooks.advanceSettlers(0.25);
          }
          return hooks.getSettlerActivity(id) === "Playing arcade games";
        }, ids[visitor]),
      { timeout: 60_000 },
    )
    .toBe(true);
});
