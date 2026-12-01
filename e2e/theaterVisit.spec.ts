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

test("the Leisure category offers the theater", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await openCategory(page, "Leisure");
  // the theater costs planks, which are achieved (unlockAll) by the fixture
  await expect(
    page.getByRole("button", { name: "Theater", exact: true }),
  ).toHaveAttribute("aria-disabled", "false");
});

test("actors rehearse in a staffed theater and a resident with the hobby watches a play", async ({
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
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.addConstructionSite("AppartmentBuilding", { q: -1, r: 0 });
    hooks.addConstructionSite("AppartmentBuilding", { q: -2, r: 1 });
    hooks.addTheater({ q: 2, r: 0 });
    hooks.setPopulation(8);
  });
  await finishConstruction(page);
  await nextWeek(page);
  const ids = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map(({ id }) => id),
  );
  expect(ids.length).toBeGreaterThanOrEqual(8);
  // adults with the hobby: the theater has six spots and two actors
  await page.evaluate((list) => {
    for (const id of list) {
      window.__solarpunk!.setResidentAge(id, 20);
      window.__solarpunk!.setHobby(id, "Theater");
    }
  }, ids);
  await nextWeek(page);

  // an actor goes to work in the theater
  await expect(async () => {
    const actor = await page.evaluate(
      (list) =>
        list.some(
          (id) => window.__solarpunk!.getSettlerOccupation(id) === "Actor",
        ),
      ids,
    );
    if (!actor) {
      await nextWeek(page);
    }
    expect(actor).toBe(true);
  }).toPass({ timeout: 120_000 });

  // somebody watches a play (small steps, so that no short state is stepped
  // over)
  await expect(async () => {
    const watching = await page.evaluate((list) => {
      const hooks = window.__solarpunk!;
      for (let i = 0; i < 160; i++) {
        if (
          list.some((id) => hooks.getSettlerActivity(id) === "Watching a play")
        ) {
          return true;
        }
        hooks.advanceSettlers(0.25);
      }
      return list.some(
        (id) => hooks.getSettlerActivity(id) === "Watching a play",
      );
    }, ids);
    if (!watching) {
      await nextWeek(page);
    }
    expect(watching).toBe(true);
  }).toPass({ timeout: 120_000 });
});
