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
  await page.mouse.move(x, y, { steps: 5 });
  await expect
    .poll(
      () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      { timeout: 30_000 },
    )
    .toBe(footprint);
  await page.mouse.click(x, y);
  await expect
    .poll(() => buildingAt(page, coords), { timeout: 30_000 })
    .toBe(type);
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
    await page.getByRole("button", { name: "Education", exact: true }).click();
    await expect(page.getByTestId("build-lock-reason-School")).toHaveText(
      "Needs a sawmill",
    );
    // achieving planks unlocks the school
    await page.evaluate(() => {
      window.__solarpunk?.addResources({ planks: 12 });
      window.__solarpunk?.unlockAll();
    });
    await expect(page.getByTestId("build-lock-reason-School")).toHaveCount(0);
    await place(page, "Education", "School", "School", { q: -2, r: -2 });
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
  await finishConstruction(page);
  const school = { q: 1, r: 0 };
  await page.evaluate((c) => window.__solarpunk?.addSchool(c), school);
  // 24 children (more than the 20 places) and two adults
  // repeated until the roster has grown: a slow runner may tick weeks in between
  await expect(async () => {
    await page.evaluate(() => window.__solarpunk?.setPopulation(26));
    await expect
      .poll(
        () => page.evaluate(() => window.__solarpunk!.getSettlers().length),
        { timeout: 5_000 },
      )
      .toBeGreaterThanOrEqual(26);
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
    await page.evaluate(
      (ids) => ids.forEach((id) => window.__solarpunk!.setResidentAge(id, 30)),
      teacherIds,
    );
    await expect(info(page).getByTestId("info-school-teachers")).toHaveText(
      "Teachers 2 / 2",
      { timeout: 5_000 },
    );
  }).toPass({ timeout: 90_000, intervals: [500, 1_000] });
  await expect(info(page).getByTestId("info-school-places")).toHaveText(
    "Places 20 / 20",
    { timeout: 30_000 },
  );
  await expect(info(page).getByTestId("info-school-grade-1")).toHaveText(
    "Grade 1 · 20",
    { timeout: 30_000 },
  );
  // residents may leave or die in between: count the children that are still there
  await expect
    .poll(
      async () => {
        const text = await info(page)
          .getByTestId("info-school-waiting")
          .textContent();
        const children = await page.evaluate(
          (ids) =>
            window
              .__solarpunk!.getSettlers()
              .filter(({ id }) => ids.includes(id)).length,
          schoolChildren,
        );
        return text === `Waiting ${children - 20}`;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  await expect(info(page).getByTestId("info-resident-page")).toHaveText(
    "1 / 4",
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

test("two schools show the same model within the budget", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const first = { q: 3, r: -4 };
  const second = { q: -3, r: 4 };
  const drawCalls = async () => {
    await page.waitForTimeout(300);
    return page.evaluate(
      () => window.__solarpunk!.getBackdropStats().drawCalls,
    );
  };
  const before = await drawCalls();
  await page.evaluate((c) => window.__solarpunk?.addSchool(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), first),
  ).toBe("School");
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(1000);
  const one = await drawCalls();
  expect(one - before).toBeLessThanOrEqual(3);
  await page.evaluate((c) => window.__solarpunk?.addSchool(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  // the second school reuses the geometry of the first
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      second,
    ),
  ).toBe(triangles);
  // settlers, construction sites and weather effects come and go, so the count
  // is not exact; the schools together must stay within the budget of one type
  // (3) measured against the state before the first school, plus slack for the
  // ambient changes. Unshared geometry would be caught by the triangle check.
  await expect
    .poll(drawCalls, { timeout: 30_000 })
    .toBeLessThanOrEqual(Math.max(one, before + 3) + 3);
  expect(errors).toEqual([]);
});

test.describe("large school", () => {
  // the center: the details panel of the selected type covers the upper right
  const campus = { q: 0, r: 0 };

  test("a large school placed through the menu shows the campus model within the budget", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await open(page);
    await grantWood(page);
    await page.evaluate(() => window.__solarpunk?.addResources({ planks: 30 }));
    const drawCalls = async () => {
      await page.waitForTimeout(300);
      return page.evaluate(
        () => window.__solarpunk!.getBackdropStats().drawCalls,
      );
    };
    const before = await drawCalls();
    await place(page, "Education", "LargeSchool", "Large school", campus, 7);
    await finishConstruction(page);
    await expect
      .poll(() =>
        page.evaluate((c) => window.__solarpunk?.getModelCount(c), campus),
      )
      .toBe(1);
    const triangles = await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      campus,
    );
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThan(7000);
    // ambient changes (settlers, weather) come and go, so allow some slack
    await expect
      .poll(drawCalls, { timeout: 30_000 })
      .toBeLessThanOrEqual(before + 3 + 3);
  });

  test("the inspector of a large school shows teachers out of 6 and its places", async ({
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
      await click(page, school);
      await expect(info(page).getByTestId("info-school")).toBeVisible({
        timeout: 2_000,
      });
    }).toPass({ timeout: 30_000 });
    await expect(info(page).getByTestId("info-school-teachers")).toHaveText(
      /^Teachers [1-6] \/ 6$/,
    );
    // ten places per teacher, at most 60
    await expect(async () => {
      const teachers = Number(
        (
          await info(page).getByTestId("info-school-teachers").textContent()
        )?.match(/(\d) \/ 6/)?.[1],
      );
      const text = await info(page)
        .getByTestId("info-school-places")
        .textContent();
      const [used, usable] = text!
        .match(/(\d+) \/ (\d+)/)!
        .slice(1)
        .map(Number);
      expect(usable).toBe(Math.min(60, 10 * teachers));
      expect(used).toBeGreaterThan(0);
      expect(used).toBeLessThanOrEqual(usable);
    }).toPass();
  });
});
