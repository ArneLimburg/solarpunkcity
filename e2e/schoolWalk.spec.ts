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

async function open(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
}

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

// taps the settler until its profile is open
async function openProfile(page: Page, wanted: number | number[]) {
  const candidates = Array.isArray(wanted) ? wanted : [wanted];
  const canvas = (await page.locator("canvas").first().boundingBox())!;
  // figures at the school can overlap: vary the part and the spot per try
  const offsets = [
    [0, 0],
    [0, -3],
    [0, 3],
    [-2, 0],
    [2, 0],
  ];
  let attempt = 0;
  await expect
    .poll(
      async () => {
        const part = attempt % 2 === 0 ? "body" : "head";
        const [dx, dy] = offsets[attempt % offsets.length];
        attempt += 1;
        // figures that stand on top of each other keep catching the tap of
        // the same one: let them walk a little so that they move apart
        if (attempt > offsets.length && attempt % offsets.length === 1) {
          await page.evaluate(() => window.__solarpunk!.advanceSettlers(2));
          await page.keyboard.press("Escape");
        }
        // several candidates: every try taps the next one
        const id = candidates[(attempt - 1) % candidates.length];
        const position = await page.evaluate(
          ([settler, p]) =>
            window.__solarpunk!.settlerToScreen(
              settler as number,
              p as "body" | "head",
            ),
          [id, part] as const,
        );
        if (position) {
          const x = canvas.x + position.x + dx;
          const y = canvas.y + position.y + dy;
          await page.mouse.move(x, y);
          await page.mouse.click(x, y);
        }
        const { id: selected } = await page.evaluate(() =>
          window.__solarpunk!.getSettlerMarker(),
        );
        return selected !== undefined && candidates.includes(selected);
      },
      { timeout: 60_000, intervals: [300] },
    )
    .toBe(true);
  return (await page.evaluate(() => window.__solarpunk!.getSettlerMarker()))
    .id!;
}

// taps the tile at the point that is farthest from every figure: outside the
// build mode a tap on a figure (e.g. the teacher who stands on the school)
// opens the settler profile instead of the tile
async function tapFreeSpot(page: Page, coords: Tile) {
  const box = (await page.locator("main canvas").boundingBox())!;
  const spot = await page.evaluate(({ q, r }) => {
    const hooks = window.__solarpunk!;
    const center = hooks.tileToScreen({ q, r })!;
    // points on the way to the neighbor centers stay inside the tile
    const neighbors = [
      [1, 0],
      [1, -1],
      [0, -1],
      [-1, 0],
      [-1, 1],
      [0, 1],
    ].map(([dq, dr]) => hooks.tileToScreen({ q: q + dq, r: r + dr })!);
    const candidates = [
      center,
      ...[0.2, 0.3].flatMap((t) =>
        neighbors.map((n) => ({
          x: center.x + t * (n.x - center.x),
          y: center.y + t * (n.y - center.y),
        })),
      ),
    ];
    const figures = hooks
      .getSettlers()
      .flatMap(({ id }) => [
        hooks.settlerToScreen(id, "body"),
        hooks.settlerToScreen(id, "head"),
      ])
      .filter((p) => p !== null);
    const clearance = (p: { x: number; y: number }) =>
      Math.min(
        Infinity,
        ...figures.map((f) => Math.hypot(f.x - p.x, f.y - p.y)),
      );
    return candidates.reduce((best, p) =>
      clearance(p) > clearance(best) ? p : best,
    );
  }, coords);
  await page.mouse.move(box.x + spot.x, box.y + spot.y);
  await page.mouse.click(box.x + spot.x, box.y + spot.y);
}

// moves the walk of the settlers forward until the settler shows the activity
async function advanceUntil(page: Page, id: number, activity: string) {
  await expect
    .poll(
      () =>
        page.evaluate(
          ([settler, wanted]) => {
            window.__solarpunk!.advanceSettlers(10);
            return (
              window.__solarpunk!.getSettlerActivity(settler as number) ===
              wanted
            );
          },
          [id, activity] as const,
        ),
      { timeout: 60_000 },
    )
    .toBe(true);
}

// the clock is paused: every week is one explicit tick
const nextWeek = (page: Page) => page.clock.runFor(1000);

test("pupils and teachers walk to the school and the profile shows the school status", async ({
  page,
}) => {
  test.setTimeout(240_000);
  // no week passes on its own and the figures only move when the test advances
  // them: nobody loses the place, and the selection does not depend on a tap
  // on a moving or overlapping figure
  await installClockWithNativeFrames(page);
  await open(page);
  await keepFed(page);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await placeApartment(page, { q: -1, r: 0 });
  await placeApartment(page, { q: -2, r: 1 });
  await finishConstruction(page);
  await page.evaluate((c) => window.__solarpunk?.addSchool(c), { q: 1, r: 0 });
  await page.evaluate(() => window.__solarpunk!.setPopulation(5));
  await nextWeek(page);
  // new figures start where their residents are this week: let them settle at
  // their homes before they become pupils, so that they walk to the school
  await nextWeek(page);
  const ids = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map(({ id }) => id),
  );
  expect(ids.length).toBeGreaterThanOrEqual(5);
  const [child] = ids.slice(2);
  await page.evaluate((children) => {
    children.forEach((id) => window.__solarpunk!.setResidentAge(id, 8));
  }, ids.slice(2));

  // the weekly tick staffs the school and gives the children their places
  await nextWeek(page);
  // the figures take their jobs on the next frames: wait for a teacher
  // (the clock is faked: advance it a little on every attempt, short of a week)
  await expect
    .poll(
      async () => {
        await page.clock.runFor(50);
        return page.evaluate(
          (adults) =>
            adults.find(
              (id) =>
                window.__solarpunk!.getSettlerActivity(id) ===
                "Walking to school",
            ) !== undefined,
          ids.slice(0, 2),
        );
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  const teacher = await page.evaluate(
    (adults) =>
      adults.find(
        (id) =>
          window.__solarpunk!.getSettlerActivity(id) === "Walking to school",
      ),
    ids.slice(0, 2),
  );
  expect(teacher).toBeDefined();
  // the parent link leads from the child to the teacher later on
  await page.evaluate(
    ([c, t]) => window.__solarpunk!.setParents(c, [t]),
    [child, teacher!],
  );
  await nextWeek(page);
  await expect
    .poll(
      () =>
        page.evaluate(
          (id) => window.__solarpunk!.getSettlerActivity(id),
          child,
        ),
      { timeout: 60_000 },
    )
    .toBe("Walking to school");

  // the school lists its pupils
  const pupil = page.getByTestId(`info-resident-${child}`);
  const closeProfile = page.getByLabel("Close settler profile");
  let taps = 0;
  await expect(async () => {
    if (taps > 0) {
      // a tap that still hit a figure opened its profile; Babylon takes a
      // second tap within its double tap delay (fake time) as a double tap
      if (await closeProfile.isVisible()) await closeProfile.click();
      await page.clock.runFor(400);
    }
    taps += 1;
    await tapFreeSpot(page, { q: 1, r: 0 });
    await expect(pupil).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await pupil.click();
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    /^Occupation: Pupil · Grade \d+$/,
  );
  await expect(page.getByTestId("settler-activity")).toHaveText(
    "Walking to school",
  );
  await advanceUntil(page, child, "Attending school");
  // the profile refreshes on a (faked) interval of 200 ms
  await page.clock.runFor(200);
  await expect(page.getByTestId("settler-activity")).toHaveText(
    "Attending school",
  );
  await expect(page.getByTestId("settler-activity-icon")).toHaveText("school");

  // the teacher of the school
  // the roster may give the child a baby of its own from before the age change
  await page
    .getByTestId("settler-parents")
    .getByTestId("settler-family-link")
    .click();
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    "Occupation: Teacher",
  );
  await advanceUntil(page, teacher!, "Teaching");
  await page.clock.runFor(200);
  await expect(page.getByTestId("settler-activity")).toHaveText("Teaching");
});

test("a child without a school in reach shows that no school is reachable", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // no week passes on its own and the figures stand still: the tap cannot hit
  // a neighbor that walks over the child
  await installClockWithNativeFrames(page);
  await open(page);
  await keepFed(page);
  await page.evaluate(() => window.__solarpunk!.setPopulation(3));
  await nextWeek(page);
  const ids = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map(({ id }) => id),
  );
  expect(ids.length).toBeGreaterThanOrEqual(3);
  // overlapping figures at home catch each other's taps: whoever can be
  // selected becomes the child
  const child = await openProfile(page, ids.slice(0, 3));
  await page.evaluate((id) => window.__solarpunk!.setResidentAge(id, 8), child);
  await nextWeek(page);
  // the profile refreshes on a (faked) interval of 200 ms
  await page.clock.runFor(200);
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    "Occupation: No reachable school",
  );
});
