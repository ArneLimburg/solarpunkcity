import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { installClockWithNativeFrames, keepFed, tilePosition } from "./helpers";

type Coords = { q: number; r: number };

const sawmill: Coords = { q: 1, r: 0 };
const apartment: Coords = { q: -1, r: 0 };
const mine: Coords = { q: 12, r: -31 };

// the mine sits behind the mountains: the small default viewport hides its tile
// from the pointer, the spec of the mine in the mountains uses this one as well
test.use({ viewport: { width: 1280, height: 800 } });

const info = (page: Page) => page.getByTestId("building-info");
const place = (page: Page) => info(page).getByTestId("info-staffing-place");
const neighbors = (page: Page) =>
  info(page).getByTestId("info-staffing-neighbors");

async function start(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
}

// a finished sawmill and a finished mine (the mine sits behind the mountains)
async function addSawmillAndMine(page: Page) {
  await page.evaluate(
    ([sawmillTile, mineTile]) => {
      const solar = window.__solarpunk!;
      solar.addResources({ wood: 100 });
      solar.addConstructionSite("Sawmill", sawmillTile);
      solar.finishConstruction();
      solar.addResources({ planks: 30 });
      solar.addMine(mineTile);
    },
    [sawmill, mine],
  );
}

// moves the camera to the tile and taps it until its panel is open; a settler
// walking over the tile takes the tap, so every attempt taps another spot
async function openPanel(page: Page, coords: Coords) {
  const spots = [
    [0, 0],
    [-12, 0],
    [12, 0],
    [0, -10],
    [0, 10],
    [-6, 6],
    [6, -6],
    [6, 6],
    [-6, -6],
  ];
  let attempt = 0;
  await page.keyboard.press("Escape");
  await expect(async () => {
    await page.keyboard.press("Escape");
    // every attempt centers the camera again, in case it was moved meanwhile
    await page.evaluate((c) => window.__solarpunk?.setCameraTarget(c), coords);
    // the screen position is only right once the camera has arrived
    const center3d = {
      x: Math.sqrt(3) * (coords.q + coords.r / 2),
      z: 1.5 * coords.r,
    };
    await expect
      .poll(
        async () => {
          const target = await page.evaluate(() =>
            window.__solarpunk?.getCameraTarget(),
          );
          return target
            ? Math.hypot(target.x - center3d.x, target.z - center3d.z)
            : Infinity;
        },
        { timeout: 5_000 },
      )
      .toBeLessThan(0.5);
    const [dx, dy] = spots[attempt++ % spots.length];
    const center = await tilePosition(page, coords);
    await page.mouse.move(center.x + dx, center.y + dy, { steps: 5 });
    await expect
      .poll(() => page.evaluate(() => window.__solarpunk?.getRingTile()), {
        timeout: 2_000,
      })
      .toEqual(coords);
    await page.mouse.click(center.x + dx, center.y + dy);
    await expect(info(page)).toBeVisible({ timeout: 2_000 });
    await expect(info(page)).toHaveAttribute(
      "data-center",
      `${coords.q},${coords.r}`,
    );
  }).toPass({ timeout: 90_000, intervals: [500, 1_000] });
}

test("up in the panel of the mine changes its place and neighbors at once", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await start(page);
  await addSawmillAndMine(page);
  await openPanel(page, mine);
  await expect(page.getByTestId("info-staffing")).toContainText(
    "Workers first",
  );
  await expect(place(page)).toHaveText("Place 3 of 3");
  await expect(neighbors(page)).toHaveText("after Construction sites");
  await expect(info(page).getByTestId("info-staffing")).toContainText(
    "Applies to all buildings of this type",
  );
  await info(page).getByRole("button", { name: "Up", exact: true }).click();
  await expect(place(page)).toHaveText("Place 2 of 3");
  await expect(neighbors(page)).toHaveText(
    "after Sawmill, before Construction sites",
  );
});

test("a type at the top cannot move up", async ({ page }) => {
  test.setTimeout(180_000);
  await start(page);
  await addSawmillAndMine(page);
  await openPanel(page, mine);
  await info(page)
    .getByRole("button", { name: "To the top", exact: true })
    .click();
  await expect(place(page)).toHaveText("Place 1 of 3");
  await expect(neighbors(page)).toHaveText("before Sawmill");
  await expect(
    info(page).getByRole("button", { name: "To the top", exact: true }),
  ).toBeDisabled();
  await expect(
    info(page).getByRole("button", { name: "Up", exact: true }),
  ).toBeDisabled();
  await expect(
    info(page).getByRole("button", { name: "Down", exact: true }),
  ).toBeEnabled();
});

test("the reset button appears after a move and asks before it resets", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await start(page);
  await addSawmillAndMine(page);
  await openPanel(page, mine);
  await expect(place(page)).toHaveText("Place 3 of 3");
  await expect(info(page).getByTestId("staffing-reset")).toHaveCount(0);

  await info(page)
    .getByRole("button", { name: "To the top", exact: true })
    .click();
  await expect(place(page)).toHaveText("Place 1 of 3");
  const reset = info(page).getByRole("button", {
    name: "Reset the whole order",
  });
  await expect(reset).toBeVisible();

  // cancel keeps the order
  await reset.click();
  const dialog = page.getByTestId("staffing-reset-dialog");
  await expect(dialog).toContainText("Reset the order of all building types?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(place(page)).toHaveText("Place 1 of 3");
  await expect(reset).toBeVisible();

  // Escape closes the dialog like cancel
  await reset.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(place(page)).toHaveText("Place 1 of 3");

  // Down moves the type back one place
  await info(page).getByRole("button", { name: "Down", exact: true }).click();
  await expect(place(page)).toHaveText("Place 2 of 3");
  await info(page)
    .getByRole("button", { name: "To the top", exact: true })
    .click();
  await expect(place(page)).toHaveText("Place 1 of 3");

  // confirming restores the start order and hides the button
  await reset.click();
  await dialog.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(place(page)).toHaveText("Place 3 of 3");
  await expect(neighbors(page)).toHaveText("after Construction sites");
  await expect(reset).toHaveCount(0);
});

test("a construction site shows the place of all sites, an apartment building no section", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await installClockWithNativeFrames(page);
  await start(page);
  await page.evaluate(
    ([siteTile, apartmentTile]) => {
      const solar = window.__solarpunk!;
      solar.addResources({ wood: 100, planks: 20 });
      solar.addConstructionSite("AppartmentBuilding", apartmentTile);
      solar.finishConstruction();
      solar.addConstructionSite("Sawmill", siteTile);
    },
    [sawmill, apartment],
  );
  await openPanel(page, sawmill);
  await expect(info(page).getByTestId("info-progress")).toBeVisible();
  await expect(place(page)).toHaveText(/^Place \d+ of \d+$/);
  await expect(info(page).getByTestId("info-staffing")).toContainText(
    "Applies to all construction sites",
  );
  await openPanel(page, apartment);
  await expect(info(page)).toContainText("Apartment building");
  await expect(info(page).getByTestId("info-staffing")).toHaveCount(0);
});

test("a well and a hydrogen power plant show a fixed place", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await installClockWithNativeFrames(page);
  await start(page);
  await page.evaluate(
    ([wellTile, plantTile]) => {
      const solar = window.__solarpunk!;
      solar.addWell(wellTile);
      solar.addHydrogenPowerPlant(plantTile);
    },
    [sawmill, apartment],
  );
  const fixed = info(page).getByTestId("info-staffing-fixed");
  await openPanel(page, sawmill);
  await expect(fixed).toHaveText(
    "Gets workers before the first building that needs water",
  );
  await expect(info(page).getByTestId("staffing-up")).toHaveCount(0);
  await openPanel(page, apartment);
  await expect(fixed).toHaveText("Always gets workers first");
});

test("on a phone in portrait the section fits and the buttons are 44 px high", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await installClockWithNativeFrames(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await page.evaluate((siteTile) => {
    const solar = window.__solarpunk!;
    solar.addResources({ wood: 100 });
    solar.addConstructionSite("Sawmill", siteTile);
    solar.finishConstruction();
  }, sawmill);
  await openPanel(page, sawmill);
  await expect(place(page)).toBeVisible();
  const section = info(page).getByTestId("info-staffing");
  for (const name of ["To the top", "Up", "Down"]) {
    const box = (await info(page)
      .getByRole("button", { name, exact: true })
      .boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  const overflow = await section.evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const panel = (await info(page).boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(390);
  const panelOverflow = await info(page).evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  expect(panelOverflow).toBeLessThanOrEqual(0);
});
