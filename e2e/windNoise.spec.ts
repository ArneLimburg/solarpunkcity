import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  keepFed,
  tilePosition,
} from "./helpers";

test("a large wind turbine next to an inhabited home shows the noise penalty", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  // the settlers' camp at the origin is the home of the first residents
  await page.evaluate(() => {
    window.__solarpunk?.unlockAll();
    window.__solarpunk?.addResources({ steel: 400, concrete: 800 });
    window.__solarpunk?.addConstructionSite("LargeWindTurbine", {
      q: 2,
      r: 0,
    });
  });
  await finishConstruction(page);
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          window.__solarpunk?.getBuildingType({ q: 2, r: 0 }),
        ),
      { timeout: 30_000 },
    )
    .toBe("LargeWindTurbine");

  // the satisfaction page lists the factor with the points it costs
  await page.getByTestId("satisfaction-badge").click();
  const view = page.getByTestId("statistics-view");
  await view.getByTestId("detail-satisfaction").click();
  const factor = view.getByTestId("satisfaction-factor-windNoise");
  await expect(factor).toContainText("Wind turbine noise at home");
  await expect(factor).toContainText(/\d+ affected/);
  await expect(factor.getByTestId("satisfaction-contribution")).toHaveText(
    /^−\d+$/,
  );
  await page.getByTestId("statistics-close").click();

  // the building info of the home names the penalty
  await expect(async () => {
    const { x, y } = await tilePosition(page, { q: 0, r: 0 });
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect(page.getByTestId("info-wind-noise")).toContainText(
      "−20 satisfaction points",
      { timeout: 5000 },
    );
  }).toPass({ timeout: 90_000 });
});

test("a staffed workplace next to a large wind turbine shows the noise at work", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  // the settlers' camp at the origin gathers wood with spare labor, but only
  // while there is room for wood: add storage far away so that it stays staffed
  await grantWood(page);
  await page.evaluate(() => {
    window.__solarpunk?.unlockAll();
    window.__solarpunk?.addResources({ steel: 400, concrete: 800 });
    window.__solarpunk?.addConstructionSite("LargeWindTurbine", {
      q: 2,
      r: 0,
    });
  });
  await finishConstruction(page);
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          window.__solarpunk?.getBuildingType({ q: 2, r: 0 }),
        ),
      { timeout: 30_000 },
    )
    .toBe("LargeWindTurbine");

  // the building info of the workplace says that the turbine disturbs the workers
  await expect(async () => {
    const { x, y } = await tilePosition(page, { q: 0, r: 0 });
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect(page.getByTestId("info-work-noise")).toContainText(
      "disturbs the workers",
      { timeout: 5000 },
    );
  }).toPass({ timeout: 90_000 });
  await page.keyboard.press("Escape");

  // the satisfaction page lists the factor with the workers and the points
  await page.getByTestId("satisfaction-badge").click();
  const view = page.getByTestId("statistics-view");
  await view.getByTestId("detail-satisfaction").click();
  const factor = view.getByTestId("satisfaction-factor-workNoise");
  await expect(factor).toContainText("Wind turbine noise at work");
  await expect(factor).toContainText(/\d+ workers affected/);
  await expect(factor.getByTestId("satisfaction-contribution")).toHaveText(
    /^−\d+$/,
  );
});
