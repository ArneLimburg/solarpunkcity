import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  keepFed,
  tilePosition,
} from "./helpers";

// between the 320 px wide panels at the left and the right of the 800x600 viewport
const turbine = { q: -1, r: 0 };
const yard = { q: 1, r: 0 };

const info = (page: Page) => page.getByTestId("building-info");

// selects the building by a click on its tile, repeated until the panel shows it
async function select(page: Page, coords: { q: number; r: number }) {
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), coords);
    const { x, y } = await tilePosition(page, coords);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info(page)).toHaveAttribute(
      "data-center",
      `${coords.q},${coords.r}`,
      { timeout: 2_000 },
    );
  }).toPass({ timeout: 40_000 });
}

test("demolishing a building of concrete and steel fills the recycling yard", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await keepFed(page);
  await page.evaluate(
    ([turbineCoords, yardCoords]) => {
      const hooks = window.__solarpunk!;
      hooks.unlockAll();
      hooks.addResources({ steel: 40, concrete: 100 });
      hooks.addConstructionSite("LargeWindTurbine", turbineCoords);
      hooks.addRecyclingYard(yardCoords);
      hooks.showSettlers(0);
    },
    [turbine, yard] as const,
  );
  await finishConstruction(page);

  // without room the dialog would name the recycling yard; with it, it lists what is kept
  await select(page, turbine);
  await info(page).getByTestId("info-demolish").click();
  const dialog = page.getByTestId("demolish-dialog");
  await expect(dialog.getByTestId("demolish-recovered")).toContainText(
    "161 rubble, 36 scrap",
  );
  await expect(dialog.getByTestId("demolish-yard")).toHaveCount(0);
  await dialog.getByTestId("demolish-confirm").click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getResources().scrap))
    .toBe(36);

  await select(page, yard);
  const panel = info(page).getByTestId("info-yard");
  await expect(panel.getByTestId("info-yard-scrap")).toHaveText(
    "scrap 36 / 300",
  );
  await expect(panel.getByTestId("info-yard-rubble")).toContainText("/ 2,500");
  await expect(panel.getByTestId("info-yard-stone")).toContainText("/ 100");
  await expect(panel.getByTestId("info-yard-crushed")).toContainText(
    "Crushed last week",
  );
});
