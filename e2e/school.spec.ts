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
const info = (page: Page) => page.getByTestId("building-info");

async function open(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
}

async function click(page: Page, coords: Tile) {
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
}

// places a building from the menu and waits until it stands
async function place(
  page: Page,
  category: string,
  type: string,
  label: string,
  coords: Tile,
  footprint = 1,
) {
  await selectBuilding(page, category, label);
  const { x, y } = await tilePosition(page, coords);
  // slow runners drop or delay a hover or click: repeat until the site exists
  await expect(async () => {
    await page.mouse.move(x, y, { steps: 5 });
    await expect
      .poll(
        () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
        { timeout: 10_000 },
      )
      .toBe(footprint);
    await page.mouse.click(x, y);
    expect(await buildingAt(page, coords)).toBe(type);
  }).toPass({ timeout: 60_000 });
  await page.keyboard.press("Escape");
}

// waits for the next weekly tick
async function nextWeek(page: Page) {
  const date = page.getByTestId("hud-date-button");
  const before = await date.textContent();
  await expect.poll(() => date.textContent()).not.toBe(before);
}

test.describe("unlock rule", () => {
  // the fixture unlocks everything by default; the lock is tested here
  test.use({ unlockAll: false });

  test("the Education category offers the school once planks are achieved", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await open(page);
    await grantWood(page);
    await page
      .getByRole("button", { name: "Education & social", exact: true })
      .click();
    await expect(page.getByTestId("build-lock-reason-School")).toHaveText(
      "Needs a sawmill",
    );
    // achieving planks unlocks the school
    await page.evaluate(() => {
      window.__solarpunk?.addResources({ planks: 12 });
      window.__solarpunk?.unlockAll();
    });
    await expect(page.getByTestId("build-lock-reason-School")).toHaveCount(0);
    await place(page, "Education & social", "School", "School", {
      q: -2,
      r: -2,
    });
  });
});

test("the school inspector shows teachers, places, grades and waiting children", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await open(page);
  await keepFed(page);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await place(page, "Residential", "AppartmentBuilding", "Apartment building", {
    q: -1,
    r: 0,
  });
  await place(page, "Residential", "AppartmentBuilding", "Apartment building", {
    q: -2,
    r: 1,
  });
  await place(page, "Residential", "AppartmentBuilding", "Apartment building", {
    q: 0,
    r: 1,
  });
  await finishConstruction(page);
  const school = { q: 1, r: 0 };
  await page.evaluate((c) => window.__solarpunk?.addSchool(c), school);
  // 40 children (more than the 35 places of one class) and two adults
  // repeated until the roster has grown: a slow runner may tick weeks in between
  await expect(async () => {
    await page.evaluate(() => window.__solarpunk?.setPopulation(42));
    await expect
      .poll(
        () => page.evaluate(() => window.__solarpunk!.getSettlers().length),
        { timeout: 5_000 },
      )
      .toBeGreaterThanOrEqual(42);
  }).toPass({ timeout: 60_000 });
  // births may have added residents already; all but the two adults go to school
  const { schoolChildren, teacherIds } = await page.evaluate(() => {
    const ids = window.__solarpunk!.getSettlers().map(({ id }) => id);
    const children = ids.slice(2);
    const teachers = ids.slice(0, 2);
    // the two teachers must be of working age, whatever age the roster gave them
    teachers.forEach((id) => window.__solarpunk!.setResidentAge(id, 30));
    children.forEach((id) => window.__solarpunk!.setResidentAge(id, 8));
    return { schoolChildren: children, teacherIds: teachers };
  });
  // a settler walking over the school tile takes the tap, so tap again
  // (a tap that selected a settler is closed first, a settler may also have
  // moved over the tile between the position lookup and the tap)
  // a figure standing on the tile catches taps at its centre, so every attempt
  // taps another spot of the tile
  const spots = [
    [0, 0],
    [-12, 0],
    [12, 0],
    [0, -10],
    [0, 10],
  ];
  let attempt = 0;
  await expect(async () => {
    await page.keyboard.press("Escape");
    const [dx, dy] = spots[attempt++ % spots.length];
    const center = await tilePosition(page, school);
    const x = center.x + dx;
    const y = center.y + dy;
    await page.mouse.move(x, y, { steps: 5 });
    // the tap only hits the school once the hover has reached its tile
    await expect
      .poll(() => page.evaluate(() => window.__solarpunk?.getRingTile()), {
        timeout: 2_000,
      })
      .toEqual(school);
    await page.mouse.click(x, y);
    await expect(info(page).getByTestId("info-school")).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 150_000, intervals: [500, 1_000] });
  // staffing and enrollment follow the weekly ticks, so wait for them
  // the teachers must stay adults (re-applied in case a week reset them)
  await expect(async () => {
    // a teacher who left on a slow runner is replaced by one of the spare
    // children (40 children for 35 places)
    await page.evaluate((ids) => {
      const solar = window.__solarpunk!;
      const read = () => solar.getSettlers().map(({ id }) => id);
      // residents who left on a slow runner are made up again
      if (read().length < 42) solar.setPopulation(42);
      const alive = read();
      const teachers = ids.filter((id) => alive.includes(id));
      const spare = alive.filter((id) => !ids.includes(id));
      while (teachers.length < ids.length && spare.length > 0) {
        teachers.push(spare.pop()!);
      }
      teachers.forEach((id) => solar.setResidentAge(id, 30));
      // everybody else stays a school child
      alive
        .filter((id) => !teachers.includes(id))
        .forEach((id) => solar.setResidentAge(id, 8));
    }, teacherIds);
    await expect(info(page).getByTestId("info-school-teachers")).toHaveText(
      "Teachers 2 / 2",
      { timeout: 5_000 },
    );
    // enrollment follows the ages that were just applied (a week may have
    // changed them), so the places are part of the same retried block
    await expect(info(page).getByTestId("info-school-places")).toHaveText(
      "Places 35 / 35",
      { timeout: 5_000 },
    );
  }).toPass({ timeout: 120_000, intervals: [500, 1_000] });
  // two teachers make one class, which is full: 35 children are overcrowded
  await expect(info(page).getByTestId("info-school-classes")).toHaveText(
    "1 class · Ø 35 children",
    { timeout: 30_000 },
  );
  await expect(info(page).getByTestId("info-school-overcrowded")).toBeVisible();
  await expect(info(page).getByTestId("info-school-grade-1")).toHaveText(
    "Grade 1 · 35",
    { timeout: 30_000 },
  );
  // residents may leave or die in between: count the children that are still there
  await expect
    .poll(
      async () => {
        // the original children, and everybody but the two teachers (residents
        // who left were made up again by the loop above)
        // newborns get school age too, so that they count as waiting children
        await page.evaluate((teachers) => {
          const solar = window.__solarpunk!;
          const alive = solar.getSettlers().map(({ id }) => id);
          if (teachers.every((id) => alive.includes(id))) {
            alive
              .filter((id) => !teachers.includes(id))
              .forEach((id) => solar.setResidentAge(id, 8));
          }
        }, teacherIds);
        const counts = () =>
          page.evaluate((ids) => {
            const alive = window.__solarpunk!.getSettlers();
            return [
              alive.filter(({ id }) => ids.includes(id)).length,
              alive.length - 2,
            ];
          }, schoolChildren);
        // a weekly tick may run between the reads: accept the count from
        // before or after the text
        const before = await counts();
        const text = await info(page)
          .getByTestId("info-school-waiting")
          .textContent();
        const after = await counts();
        // the text shows the roster of the last weekly tick, so on a slow
        // runner it may lie between the counts read before and after it
        const counts4 = [...before, ...after];
        const waiting = Number(/^Waiting (\d+)$/.exec(text ?? "")?.[1]);
        return (
          Number.isInteger(waiting) &&
          waiting + 35 >= Math.min(...counts4) - 2 &&
          waiting + 35 <= Math.max(...counts4) + 2
        );
      },
      { timeout: 45_000 },
    )
    .toBe(true);
  // the list holds the 35 enrolled students, six per page
  await expect(info(page).getByTestId("info-resident-page")).toHaveText(
    "1 / 6",
  );
});

test("a school without children shows that nobody needs it and keeps its size", async ({
  page,
}) => {
  await open(page);
  const school = { q: 3, r: -4 };
  await page.evaluate((c) => window.__solarpunk?.addSchool(c), school);
  await click(page, school);
  await expect(info(page).getByTestId("info-status")).toHaveText(
    "No school-age children nearby",
  );
  const box = await info(page).boundingBox();
  await nextWeek(page);
  await nextWeek(page);
  await expect(info(page).getByTestId("info-status")).toBeVisible();
  expect(await info(page).boundingBox()).toEqual(box);
});

test.describe("large school", () => {
  test("the inspector of a large school shows teachers out of 20 and its places", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await open(page);
    await keepFed(page);
    await grantWood(page);
    await page.evaluate(() => window.__solarpunk?.unlockAll());
    await place(
      page,
      "Residential",
      "AppartmentBuilding",
      "Apartment building",
      { q: -1, r: 0 },
    );
    await place(
      page,
      "Residential",
      "AppartmentBuilding",
      "Apartment building",
      { q: -2, r: 1 },
    );
    await finishConstruction(page);
    const school = { q: 3, r: 0 };
    await page.evaluate((c) => window.__solarpunk?.addLargeSchool(c), school);
    // a weekly tick between the calls can change the population again, so
    // set it and the ages together until the roster is complete
    await expect(async () => {
      const count = await page.evaluate(() => {
        window.__solarpunk!.setPopulation(26);
        const ids = window.__solarpunk!.getSettlers().map(({ id }) => id);
        ids.slice(2).forEach((id) => window.__solarpunk!.setResidentAge(id, 8));
        return ids.length;
      });
      expect(count).toBeGreaterThanOrEqual(26);
    }).toPass({ timeout: 30_000 });
    // a figure or the population update can swallow a single click, so click
    // again until the inspector shows the school
    await expect(async () => {
      // re-read the tile position and let the hover settle before the tap
      const base = await tilePosition(page, school);
      // new figures start in class on the school: tap the point of the tile
      // that is farthest from every figure, a figure would open its profile
      const { x, y } = await page.evaluate(
        ({ base, school }) => {
          const hooks = window.__solarpunk!;
          const center = hooks.tileToScreen(school)!;
          const canvas = document.querySelector("main canvas")!;
          const box = canvas.getBoundingClientRect();
          const neighbors = [
            [1, 0],
            [1, -1],
            [0, -1],
            [-1, 0],
            [-1, 1],
            [0, 1],
          ].map(([dq, dr]) =>
            hooks.tileToScreen({ q: school.q + dq, r: school.r + dr }),
          );
          const candidates = [
            { x: base.x - box.x, y: base.y - box.y },
            ...[0.2, 0.3].flatMap((t) =>
              neighbors.flatMap((n) =>
                n
                  ? [
                      {
                        x: center.x + t * (n.x - center.x),
                        y: center.y + t * (n.y - center.y),
                      },
                    ]
                  : [],
              ),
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
          const best = candidates.reduce((a, p) =>
            clearance(p) > clearance(a) ? p : a,
          );
          return { x: box.x + best.x, y: box.y + best.y };
        },
        { base, school },
      );
      await page.mouse.move(x, y, { steps: 5 });
      await expect
        .poll(() => page.evaluate(() => window.__solarpunk?.getRingTile()), {
          timeout: 2_000,
        })
        .toBeTruthy();
      await page.mouse.click(x, y);
      await expect(info(page).getByTestId("info-school")).toBeVisible({
        timeout: 3_000,
      });
    }).toPass({ timeout: 60_000 });
    await expect(info(page).getByTestId("info-school-teachers")).toHaveText(
      /^Teachers \d+ \/ 20$/,
      { timeout: 30_000 },
    );
    // 35 places per class (two teachers), at most 350
    await expect(async () => {
      const teachers = Number(
        (
          await info(page).getByTestId("info-school-teachers").textContent()
        )?.match(/(\d+) \/ 20/)?.[1],
      );
      const text = await info(page)
        .getByTestId("info-school-places")
        .textContent();
      const [used, usable] = text!
        .match(/(\d+) \/ (\d+)/)!
        .slice(1)
        .map(Number);
      expect(usable).toBe(35 * Math.floor(teachers / 2));
      expect(used).toBeGreaterThan(0);
      expect(used).toBeLessThanOrEqual(usable);
    }).toPass();
  });
});
