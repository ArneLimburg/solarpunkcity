import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  installClockWithNativeFrames,
  selectBuilding,
} from "./helpers";
import { tilePosition } from "./helpers";

const sawmill = { q: 0, r: -3 };
const house = { q: 3, r: -3 };

const info = (page: Page) => page.getByTestId("building-info");

async function click(page: Page, coords: { q: number; r: number }) {
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
}

async function place(
  page: Page,
  category: string,
  type: string,
  label: string,
  coords: { q: number; r: number },
) {
  await selectBuilding(page, category, label);
  const { x, y } = await tilePosition(page, coords);
  // slow runners drop or delay a hover or click: repeat until the site exists
  await expect(async () => {
    await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
    await page.mouse.move(x, y, { steps: 5 });
    await expect
      .poll(
        () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0);
    await page.mouse.click(x, y);
    expect(
      await page.evaluate(
        (c) => window.__solarpunk?.getBuildingType(c),
        coords,
      ),
    ).toBe(type);
  }).toPass({ timeout: 60_000 });
  await page.keyboard.press("Escape");
}

// the layout settles after images and fonts have loaded; the extensions section
// of a house (the five ground-floor facilities) may scroll, so `ignoreExtensions`
// leaves its height out; `ignoreStaffing` does the same for the "Workers first"
// section, which the inspector adds below the facts and which may scroll
async function fitsWithoutScrolling(
  panel: Locator,
  ignoreExtensions = false,
  ignoreStaffing = false,
) {
  await expect
    .poll(
      async () =>
        panel.evaluate(
          (el, [ignoreExt, ignoreStaff]) => {
            const height = (testId: string, ignore: boolean) =>
              ignore
                ? (el.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
                    ?.offsetHeight ?? 0)
                : 0;
            return (
              el.scrollHeight -
              el.clientHeight -
              height("info-extensions", ignoreExt) -
              height("info-staffing", ignoreStaff)
            );
          },
          [ignoreExtensions, ignoreStaffing],
        ),
      {
        timeout: 30_000,
      },
    )
    .toBeLessThanOrEqual(0);
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]) {
  test(`panels share a header and fit without scrolling at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(viewport);
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await grantWood(page);
    await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));

    // build details of the apartment
    await selectBuilding(page, "Residential", "Apartment building");
    const details = page.getByTestId("building-details");
    await expect(details.getByTestId("panel-header")).toHaveCount(1);
    await fitsWithoutScrolling(details);
    if (viewport.width >= 600) {
      expect((await details.boundingBox())!.width).toBe(320);
    }
    // clicks inside the panel stay out of the map and dismiss the details
    await details.click();
    await expect(details).toHaveCount(0);
    await page.keyboard.press("Escape");

    // the apartment site
    await place(
      page,
      "Residential",
      "AppartmentBuilding",
      "Apartment building",
      house,
    );
    await click(page, house);
    await expect(info(page).getByTestId("info-progress")).toBeVisible();
    await expect(info(page).getByTestId("panel-header")).toHaveCount(1);
    await fitsWithoutScrolling(info(page), false, true);
    await page.getByRole("button", { name: "Close building info" }).click();
    await expect(info(page)).toHaveCount(0);

    // the working sawmill
    await place(page, "Materials", "Sawmill", "Sawmill", sawmill);
    await finishConstruction(page);
    await expect(async () => {
      if ((await info(page).count()) === 0) {
        await click(page, sawmill);
      }
      await expect(info(page).getByTestId("info-last-week")).toBeVisible({
        timeout: 5_000,
      });
    }).toPass({ timeout: 90_000 });
    await expect(info(page).getByTestId("panel-header")).toHaveCount(1);
    await fitsWithoutScrolling(info(page), false, true);
  });
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]) {
  test(`the resident list of a full apartment building is paged at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await installClockWithNativeFrames(page); // no week changes the residents
    await page.setViewportSize(viewport);
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await grantWood(page);
    await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
    await place(
      page,
      "Residential",
      "AppartmentBuilding",
      "Apartment building",
      house,
    );
    await finishConstruction(page);
    // the camp takes two of the 17 residents, the apartment building 15
    await page.evaluate(() => window.__solarpunk?.addResidents(15));
    const count = info(page).getByTestId("info-residents-count");
    // a figure standing on the tile takes the tap (its profile opens instead of the
    // building info): repeat at other points of the tile until the panel is there
    const offsets = [
      [0, 0],
      [-14, 0],
      [14, 0],
      [0, -10],
      [0, 10],
    ];
    let attempt = 0;
    await expect(async () => {
      const [dx, dy] = offsets[attempt++ % offsets.length];
      // a settler profile left open by an earlier tap may cover the tile
      await page.keyboard.press("Escape");
      const { x, y } = await tilePosition(page, house);
      await page.mouse.move(x + dx, y + dy, { steps: 5 });
      await page.mouse.click(x + dx, y + dy);
      await expect(count).toHaveText("15 / 15", { timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
    await fitsWithoutScrolling(info(page), true);
    if (viewport.width < 600) {
      // the neighborhood section of a home needs the room: no image on phones
      await expect(info(page).getByTestId("info-neighborhood")).toBeVisible();
      await expect(detailImage(info(page))).toBeHidden();
    }

    const links = info(page).getByTestId("info-resident-list").locator("a");
    const pageLabel = info(page).getByTestId("info-resident-page");
    const next = info(page).getByTestId("info-resident-next");
    const previous = info(page).getByTestId("info-resident-prev");
    const before = (await info(page).boundingBox())!;
    const names: string[] = [];
    for (const [number, rows] of [
      [1, 6],
      [2, 6],
      [3, 3],
    ]) {
      await expect(pageLabel).toHaveText(`${number} / 3`);
      await expect(links).toHaveCount(rows);
      // resident names are not unique, the test ids (resident IDs) are
      names.push(
        ...(await links.evaluateAll((els) =>
          els.map((el) => el.getAttribute("data-testid") ?? ""),
        )),
      );
      const box = (await info(page).boundingBox())!;
      expect(box.width).toBe(before.width);
      expect(box.height).toBe(before.height);
      await fitsWithoutScrolling(info(page), true);
      if (number < 3) await next.click();
    }
    // every resident is reachable
    expect(new Set(names).size).toBe(names.length);
    expect(names).toHaveLength(15);
    await expect(next).toBeDisabled();
    await previous.click();
    await expect(pageLabel).toHaveText("2 / 3");
  });
}

const detailImage = (panel: Locator) => panel.getByTestId("detail-image");

async function expectLoaded(image: Locator) {
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
}

test("detail images appear in the build details and the inspector", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);

  await selectBuilding(page, "Supplies", "Organic homestead");
  const details = page.getByTestId("building-details");
  await expect(detailImage(details)).toHaveAttribute(
    "src",
    /details\/organic-homestead\.png$/,
  );
  await expect(detailImage(details)).toHaveAttribute(
    "alt",
    "Organic homestead",
  );
  await expectLoaded(detailImage(details));
  const box = (await detailImage(details).boundingBox())!;
  expect(box.width).toBe(320);
  expect(box.height).toBe(200);
  await page.keyboard.press("Escape");

  // the settlers' camp in the inspector
  await click(page, { q: 0, r: 0 });
  await expect(info(page)).toContainText("Settlers' camp");
  await expect(detailImage(info(page))).toHaveAttribute(
    "src",
    /details\/settlers-camp\.png$/,
  );
  await expectLoaded(detailImage(info(page)));
  await page.getByRole("button", { name: "Close building info" }).click();

  // the woodcutter has no image
  await selectBuilding(page, "Materials", "Woodcutter's hut");
  await expect(details).toContainText("Woodcutter's hut");
  await expect(detailImage(details)).toHaveCount(0);
});

test("the inspector of a full apartment building with image fits at 375x812", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await installClockWithNativeFrames(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
  await place(
    page,
    "Residential",
    "AppartmentBuilding",
    "Apartment building",
    house,
  );
  await finishConstruction(page);
  await page.evaluate(() => window.__solarpunk?.addResidents(15));
  // a figure on the tile takes the tap: repeat at other points of the tile
  const offsets = [
    [0, 0],
    [-14, 0],
    [14, 0],
    [0, -10],
    [0, 10],
  ];
  let attempt = 0;
  await expect(async () => {
    const [dx, dy] = offsets[attempt++ % offsets.length];
    // a settler profile left open by an earlier tap may cover the tile
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, house);
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.click(x + dx, y + dy);
    await expect(info(page).getByTestId("info-residents-count")).toHaveText(
      "15 / 15",
      { timeout: 3_000 },
    );
  }).toPass({ timeout: 60_000 });
  const image = detailImage(info(page));
  await expect(image).toHaveCount(1);
  // the neighborhood section of a home needs the room: no image on phones
  await expect(info(page).getByTestId("info-neighborhood")).toBeVisible();
  await expect(image).toBeHidden();
  await fitsWithoutScrolling(info(page), true);
});

test("the inspector keeps its size across two weekly ticks", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
  await place(page, "Materials", "Sawmill", "Sawmill", sawmill);
  await finishConstruction(page);
  await click(page, sawmill);
  await expect(info(page).getByTestId("info-last-week")).toBeVisible({
    timeout: 30_000,
  });
  const before = (await info(page).boundingBox())!;
  // the date moves on by one week with each tick
  const date = page.getByTestId("hud-date-button");
  const start = await date.textContent();
  await expect(date).not.toHaveText(start!, { timeout: 30_000 });
  const second = await date.textContent();
  await expect(date).not.toHaveText(second!, { timeout: 30_000 });
  const after = (await info(page).boundingBox())!;
  expect(after.width).toBe(before.width);
  expect(after.height).toBe(before.height);
});
