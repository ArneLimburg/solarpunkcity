import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  installClockWithNativeFrames,
  keepFed,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

type Tile = { q: number; r: number };

async function open(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
}

test("the menu offers the playground under Leisure and builds it on a forest tile", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await openCategory(page, "Leisure");
  await expect(page.getByTestId("build-cost-Playground")).toHaveText(/4$/);
  await selectBuilding(page, "Leisure", "Playground");
  const tile = { q: -2, r: -2 };
  const { x, y } = await tilePosition(page, tile);
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.click(x, y);
  await expect.poll(() => buildingAt(page, tile)).toBe("Playground");
  await finishConstruction(page);
  expect(errors).toEqual([]);
});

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

// moves the walk of the settlers forward until the settler shows the activity
async function advanceUntil(page: Page, id: number, activity: string) {
  await expect
    .poll(
      () =>
        page.evaluate(
          ([settler, wanted]) => {
            // small steps, so that a short state is not stepped over
            const hooks = window.__solarpunk!;
            for (let i = 0; i < 40; i++) {
              if (hooks.getSettlerActivity(settler as number) === wanted) {
                return true;
              }
              hooks.advanceSettlers(0.25);
            }
            return hooks.getSettlerActivity(settler as number) === wanted;
          },
          [id, activity] as const,
        ),
      { timeout: 60_000 },
    )
    .toBe(true);
}

// the clock is paused: every week is one explicit tick
const nextWeek = (page: Page) => page.clock.runFor(1000);

test("a child walks to the playground and plays there until it is removed", async ({
  page,
}) => {
  test.setTimeout(240_000);
  // no week passes on its own and the figures only move when the test advances
  // them
  await installClockWithNativeFrames(page);
  await open(page);
  await keepFed(page);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await placeApartment(page, { q: -1, r: 0 });
  await placeApartment(page, { q: -2, r: 1 });
  await finishConstruction(page);
  const playground = { q: 1, r: 0 };
  await page.evaluate((c) => window.__solarpunk?.addPlayground(c), playground);
  await page.evaluate(() => window.__solarpunk!.setPopulation(5));
  await nextWeek(page);
  const ids = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map(({ id }) => id),
  );
  expect(ids.length).toBeGreaterThanOrEqual(5);
  const [child] = ids.slice(2);
  // a child of 8 without a school: free time
  await page.evaluate((id) => window.__solarpunk!.setResidentAge(id, 8), child);

  // the weekly tick assigns the playground to the child
  await nextWeek(page);
  await expect
    .poll(
      async () => {
        const assigned = await page.evaluate(
          (id) =>
            window
              .__solarpunk!.getLeisureAssignments()
              .find(([i]) => i === id)?.[1],
          child,
        );
        if (assigned === undefined) {
          await nextWeek(page);
        }
        return assigned;
      },
      { timeout: 30000 },
    )
    .toEqual(playground);
  await advanceUntil(page, child, "Going to the playground");
  await advanceUntil(page, child, "Playing at the playground");
  expect(
    await page.evaluate(
      (id) => window.__solarpunk!.getSettlerActivity(id),
      child,
    ),
  ).toBe("Playing at the playground");

  // removing the playground ends the visit
  await expect
    .poll(
      async () => {
        await page.evaluate(
          (c) => window.__solarpunk!.demolishBuilding(c),
          playground,
        );
        return buildingAt(page, playground);
      },
      { timeout: 30_000 },
    )
    .not.toBe("Playground");
  await expect
    .poll(
      () =>
        page.evaluate((id) => {
          // the figures only move when advanced: let them notice the removal
          window.__solarpunk!.advanceSettlers(0.25);
          return window.__solarpunk!.getSettlerActivity(id);
        }, child),
      { timeout: 60_000 },
    )
    .not.toMatch(/playground$/);
});
