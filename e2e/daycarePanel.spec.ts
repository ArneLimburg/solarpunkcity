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

const center = { q: 1, r: 0 };
const info = (page: Page) => page.getByTestId("building-info");

// places the daycare from the menu and waits until it stands
async function build(page: Page) {
  const { x, y } = await tilePosition(page, center);
  await selectBuilding(page, "Education & social", "Daycare");
  await expect(async () => {
    await page.mouse.move(x, y, { steps: 5 });
    await expect
      .poll(() =>
        page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      )
      .toBe(1);
    await page.mouse.click(x, y);
    expect(await buildingAt(page, center)).toBe("Daycare");
  }).toPass({ timeout: 60_000 });
  await page.keyboard.press("Escape");
  await finishConstruction(page);
}

// taps the daycare until its panel is open; a settler walking over the tile
// takes the tap, so every attempt taps another spot of the tile
async function openPanel(page: Page) {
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
    const tile = await tilePosition(page, center);
    await page.mouse.move(tile.x + dx, tile.y + dy, { steps: 5 });
    await expect
      .poll(() => page.evaluate(() => window.__solarpunk?.getRingTile()), {
        timeout: 2_000,
      })
      .toEqual(center);
    await page.mouse.click(tile.x + dx, tile.y + dy);
    await expect(info(page).getByTestId("info-daycare")).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 90_000, intervals: [500, 1_000] });
}

test("the daycare is built from the menu and its panel shows both lines", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await grantWood(page);
  await build(page);
  await openPanel(page);
  await expect(info(page).getByTestId("info-daycare-children")).toHaveText(
    /^\d+ of 80 children$/,
  );
  await expect(info(page).getByTestId("info-daycare-workers")).toHaveText(
    /^\d+ of \d+ workers$/,
  );
});

test("a child is looked after, then the workers are missing, and a parent stays at home", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await grantWood(page);
  await build(page);
  const [child, parent] = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map(({ id }) => id),
  );
  await page.evaluate(
    ([c, p]) => {
      const hooks = window.__solarpunk!;
      hooks.setParents(c, [p]);
      hooks.setResidentAge(c, 3);
      hooks.setResidentAge(p, 30);
    },
    [child, parent],
  );

  // a worker looks after the child
  await page.evaluate((i) => window.__solarpunk!.selectSettler(i), child);
  await expect(page.getByTestId("settler-daycare")).toHaveText(
    "Care: Daycare",
    {
      timeout: 60_000,
    },
  );

  // nobody is left to work: the child has no care
  await page.evaluate((p) => window.__solarpunk!.setResidentAge(p, 70), parent);
  await openPanel(page);
  await expect(info(page).getByTestId("info-daycare-unserved")).toBeVisible({
    timeout: 60_000,
  });

  // from 100 residents on the parent of a child under 1 stays at home (the new
  // residents work in the daycare, so only a baby is certain to need a parent)
  await page.evaluate(() => window.__solarpunk!.setPopulation(100));
  // set the situation up again on every attempt: a weekly tick may change it
  // (the settler is selected again as well, the profile may have been closed)
  await expect(async () => {
    await page.evaluate(
      ([c, p]) => {
        const hooks = window.__solarpunk!;
        hooks.setResidentAge(p, 30);
        hooks.setResidentAge(c, 0);
        hooks.setParents(c, [p]);
        hooks.selectSettler(p);
      },
      [child, parent],
    );
    await expect(page.getByTestId("settler-parent-at-home")).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 120_000, intervals: [1_000, 2_000] });
});

test("the daycare is in the menu on a phone and the list does not scroll sideways", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.getByRole("button", { name: /^Build/ }).click();
  await page.getByRole("button", { name: "Education & social" }).click();
  const list = page.locator(".hud-fab-list");
  await expect(list.getByRole("button", { name: "Daycare" })).toBeVisible();
  expect(
    await list.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});
