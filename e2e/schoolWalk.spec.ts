import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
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
async function openProfile(page: Page, id: number) {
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
        return (
          await page.evaluate(() => window.__solarpunk!.getSettlerMarker())
        ).id;
      },
      { timeout: 60_000, intervals: [300] },
    )
    .toBe(id);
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

test("pupils and teachers walk to the school and the profile shows the school status", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await open(page);
  await keepFed(page);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await placeApartment(page, { q: -1, r: 0 });
  await placeApartment(page, { q: -2, r: 1 });
  await finishConstruction(page);
  await page.evaluate((c) => window.__solarpunk?.addSchool(c), { q: 1, r: 0 });
  // a weekly tick between the calls can change the roster: set the ages
  // together with the population until the children are in place
  let child = 0;
  let teachers: number[] = [];
  await expect(async () => {
    const found = await page.evaluate(() => {
      window.__solarpunk!.setPopulation(5);
      const ids = window.__solarpunk!.getSettlers().map(({ id }) => id);
      ids.slice(2).forEach((id) => window.__solarpunk!.setResidentAge(id, 8));
      return ids;
    });
    expect(found.length).toBeGreaterThanOrEqual(5);
    [child] = found.slice(2);
    teachers = found.slice(0, 2);
  }).toPass({ timeout: 60_000 });

  // the child gets a place at the next weekly tick and walks to the school
  await expect
    .poll(
      () =>
        page.evaluate(
          (id) => window.__solarpunk!.getSettlerActivity(id),
          child,
        ),
      { timeout: 60_000 },
    )
    .toMatch(/^(Walking to school|Attending school)$/);
  // select the child on the way: at the school the figures overlap and a tap
  // can hit a teacher instead; the selection stays while the child walks on
  await openProfile(page, child);
  await advanceUntil(page, child, "Attending school");
  // the game runs in real time: the school year can advance the grade
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    /^Occupation: Pupil · Grade \d+$/,
  );
  await expect(page.getByTestId("settler-activity")).toHaveText(
    "Attending school",
  );
  await expect(page.getByTestId("settler-activity-icon")).toHaveText("school");

  // a teacher of the school
  const teacher = await expect
    .poll(
      () =>
        page.evaluate(
          (ids) =>
            ids.find((id) =>
              ["Walking to school", "Teaching"].includes(
                window.__solarpunk!.getSettlerActivity(id) ?? "",
              ),
            ) ?? null,
          teachers,
        ),
      { timeout: 60_000 },
    )
    .not.toBeNull()
    .then(() =>
      page.evaluate(
        (ids) =>
          ids.find((id) =>
            ["Walking to school", "Teaching"].includes(
              window.__solarpunk!.getSettlerActivity(id) ?? "",
            ),
          )!,
        teachers,
      ),
    );
  await advanceUntil(page, teacher, "Teaching");
  await openProfile(page, teacher);
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    "Occupation: Teacher",
  );
  await expect(page.getByTestId("settler-activity")).toHaveText("Teaching");
});

test("a child without a school in reach shows that no school is reachable", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page);
  await keepFed(page);
  let child = 0;
  await expect(async () => {
    child = await page.evaluate(() => {
      window.__solarpunk!.setPopulation(3);
      const [, , last] = window.__solarpunk!.getSettlers().map(({ id }) => id);
      window.__solarpunk!.setResidentAge(last, 8);
      return last;
    });
    expect(child).toBeGreaterThan(0);
  }).toPass({ timeout: 30_000 });
  await openProfile(page, child);
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    "Occupation: No reachable school",
  );
});
