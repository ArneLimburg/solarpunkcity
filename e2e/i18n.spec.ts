import { test, expect } from "./fixtures";
import {
  grantWood,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

test.use({ locale: "de-DE" });

test("the UI follows a German browser language", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("de");
  await selectBuilding(page, "Wohnen", "Holzhaus");
  await expect(
    page.getByRole("button", { name: "Platzierung abbrechen" }),
  ).toBeVisible();
});

test.describe("locked building types", () => {
  test.use({ unlockAll: false });

  test("building names and lock reasons are translated", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("./");
    await openCategory(page, "Wohnen");
    await expect(
      page.getByTestId("build-panel").getByRole("button", { name: "Holzhaus" }),
    ).toBeVisible();
    await expect(
      page.getByTestId("build-lock-reason-AppartmentBuilding"),
    ).toHaveText("Benötigt ein Sägewerk");
    const reasons = page.locator('[data-testid^="build-lock-reason-"]');
    await expect(reasons.first()).toBeVisible();
    await expect(reasons.filter({ hasText: "Kraftwerk" })).toHaveCount(0);
    await openCategory(page, "Baustoffe");
    await expect(page.getByTestId("build-lock-reason-Sawmill")).toHaveText(
      "Benötigt Energie",
    );
    await expect(reasons.filter({ hasText: "Kraftwerk" })).toHaveCount(0);
    await openCategory(page, "Versorgung");
    await expect(
      page.getByTestId("build-lock-reason-AgroIndustrial"),
    ).toHaveText("Benötigt ein Sägewerk und ein Betonwerk und Energie");
    await expect(reasons.filter({ hasText: "Kraftwerk" })).toHaveCount(0);
    await openCategory(page, "Sport & Natur");
    await expect(page.getByTestId("build-lock-reason-Stadium")).toHaveText(
      "Benötigt ein Sägewerk und ein Stahlwerk und ein Betonwerk und Energie und 3 Rockfans oder 36 Sportfans",
    );
    await expect(reasons.filter({ hasText: "Kraftwerk" })).toHaveCount(0);
  });
});

test("the building info and the status bar are translated", async ({
  page,
}) => {
  test.setTimeout(180_000); // software rendering makes every pointer move slow
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await selectBuilding(page, "Wohnen", "Holzhaus");
  const { x, y } = await tilePosition(page, { q: 0, r: 0 });
  await page.mouse.move(x, y, { steps: 5 });
  await expect
    .poll(
      () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      { timeout: 30_000 },
    )
    .toBe(1);
  await page.mouse.click(x, y);
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          window.__solarpunk?.getBuildingType({ q: 0, r: 0 }),
        ),
      { timeout: 30_000 },
    )
    .toBe("WoodenHouse");
  await page.keyboard.press("Escape");
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  // the building under construction shows its heading
  await expect(
    page.getByTestId("building-info").getByRole("heading", { name: "Bau" }),
  ).toBeVisible();
  // the dropdown of the status bar shows its heading
  await page.getByTestId("hud-workers-button").click();
  await expect(
    page.getByTestId("hud-workers").getByRole("heading", {
      name: "Letzte Woche",
    }),
  ).toBeVisible();
});

test("the weather and the activity of a settler are translated", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // no famine may send a settler away while the test waits
  await page.evaluate(() => {
    const feed = () => window.__solarpunk!.addResources({ food: 1000 });
    feed();
    window.setInterval(feed, 200);
  });
  const germanWeather: Record<string, string> = {
    Sunny: "Sonnig",
    Cloudy: "Bewölkt",
    Rainy: "Regnerisch",
    Windy: "Windig",
    Fog: "Nebel",
    Storm: "Sturm",
  };
  await page.getByTestId("hud-date-button").click();
  // the weather may change with a weekly tick between the two reads
  await expect(async () => {
    const type = await page.evaluate(
      () => window.__solarpunk!.getWeather().type,
    );
    await expect(page.getByTestId("row-Weather")).toContainText(
      germanWeather[type],
      { timeout: 1000 },
    );
  }).toPass({ timeout: 30_000 });
  await page.keyboard.press("Escape");

  // select the first settler: pointer events at its current position
  const select = (id: number) =>
    page.evaluate((settlerId) => {
      const canvas = document.querySelector<HTMLCanvasElement>("main canvas")!;
      const position = window.__solarpunk!.settlerToScreen(settlerId, "body");
      if (!position) return;
      const box = canvas.getBoundingClientRect();
      const x = box.x + position.x;
      const y = box.y + position.y;
      if (document.elementFromPoint(x, y) !== canvas) return;
      const init = {
        bubbles: true,
        clientX: x,
        clientY: y,
        button: 0,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
      };
      canvas.dispatchEvent(new PointerEvent("pointermove", init));
      canvas.dispatchEvent(
        new PointerEvent("pointerdown", { ...init, buttons: 1 }),
      );
      canvas.dispatchEvent(new PointerEvent("pointerup", init));
    }, id);
  const id = (await page.evaluate(() => window.__solarpunk!.getSettlers()))[0]
    .id;
  await expect(async () => {
    await select(id);
    await expect(page.getByTestId("settler-profile")).toBeVisible({
      timeout: 500,
    });
  }).toPass({ timeout: 120_000, intervals: [300] });
  await expect(page.getByTestId("settler-activity")).toHaveText(
    /^(Geht spazieren|Untätig|Gärtnert|Beobachtet einen Schmetterling|Geht nach Hause|Ist zu Hause)$/,
    { timeout: 60_000 },
  );
});
