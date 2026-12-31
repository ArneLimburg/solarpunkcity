import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  keepFed,
  seedRandom,
  selectBuilding,
  tilePosition,
} from "./helpers";

const center = { q: 1, r: 0 };
const info = (page: Page) => page.getByTestId("building-info");

// places the care center from the menu and waits until it stands
async function build(page: Page) {
  const { x, y } = await tilePosition(page, center);
  await selectBuilding(page, "Education & social", "Care center");
  await expect(async () => {
    await page.mouse.move(x, y, { steps: 5 });
    await expect
      .poll(() =>
        page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      )
      .toBe(1);
    await page.mouse.click(x, y);
    expect(await buildingAt(page, center)).toBe("CareCenter");
  }).toPass({ timeout: 60_000 });
  await page.keyboard.press("Escape");
  await finishConstruction(page);
}

// taps the care center until its panel is open; a settler walking over the
// tile takes the tap, so every attempt taps another spot of the tile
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
    await expect(info(page).getByTestId("info-care")).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 90_000, intervals: [500, 1_000] });
}

test("the care center is built from the menu and its panel shows both lines", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await grantWood(page);
  await build(page);
  await openPanel(page);
  await expect(info(page).getByTestId("info-care-residents")).toHaveText(
    /^\d+ of 50 residents$/,
  );
  await expect(info(page).getByTestId("info-care-workers")).toHaveText(
    /^\d+ of \d+ workers$/,
  );
});

test("residents without care are named in the panel and the profile, one worker looks after them", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await seedRandom(page, 2);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await grantWood(page);
  await build(page);
  const ids = await page.evaluate(() => window.__solarpunk!.getResidentIds());
  // all are retired and nobody is left to work in the care center
  await page.evaluate(
    (all) => all.forEach((id) => window.__solarpunk!.setResidentAge(id, 90)),
    ids,
  );
  // the one who needs care is without care
  const profile = page.getByTestId("settler-care");
  let needy = -1;
  await expect(async () => {
    for (const id of ids) {
      await page.evaluate((i) => window.__solarpunk!.selectSettler(i), id);
      if ((await profile.count()) > 0) {
        needy = id;
        return;
      }
    }
    throw new Error("nobody needs care yet");
  }).toPass({ timeout: 60_000 });
  await expect(profile).toHaveText("Needs care: without care");
  await openPanel(page);
  await expect(info(page).getByTestId("info-care-unserved")).toContainText(
    /without care/,
    { timeout: 30_000 },
  );
  await page.evaluate((id) => window.__solarpunk!.selectSettler(id), needy);
  // the others work again (one of them may live too far from the care
  // center) and a worker looks after them
  await page.evaluate(
    ({ all, skip }) =>
      all
        .filter((id) => id !== skip)
        .forEach((id) => window.__solarpunk!.setResidentAge(id, 30)),
    { all: ids, skip: needy },
  );
  await page.evaluate((id) => window.__solarpunk!.selectSettler(id), needy);
  await expect(profile).toHaveText("Needs care: looked after", {
    timeout: 30_000,
  });
});

test("the category name fits on a phone and the panel does not scroll sideways", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.getByRole("button", { name: /^Build/ }).click();
  const label = page
    .getByRole("button", { name: "Education & social", exact: true })
    .locator(".hud-fab-label");
  await expect(label).toBeVisible();
  const box = (await label.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await page.getByRole("button", { name: "Education & social" }).click();
  const list = page.locator(".hud-fab-list");
  await expect(list.getByRole("button", { name: "Care center" })).toBeVisible();
  expect(
    await list.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});
