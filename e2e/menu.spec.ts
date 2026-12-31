import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import de from "../src/view/ui/locales/de.json" with { type: "json" };
import {
  buildingAt,
  grantWood,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

const origin = { q: 0, r: 0 };

async function setup(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
}

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const buildButton = (page: Page) =>
  page.getByRole("button", { name: /^Build/ });
const cancelButton = (page: Page) =>
  page.getByRole("button", { name: /Cancel placement$/ });

async function clickOrigin(page: Page) {
  const { x, y } = await tilePosition(page, origin);
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.click(x, y);
  // wait longer than Babylon's double click detection
  await page.waitForTimeout(500);
}

test("marks only the selected building and its open category", async ({
  page,
}) => {
  await setup(page);
  await selectBuilding(page, "Supplies", "Organic homestead");
  // selecting closes the list
  await expect(page.getByTestId("build-panel")).toHaveCount(0);
  await expect(button(page, "Supplies")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await openCategory(page, "Supplies");
  await expect(button(page, "Organic homestead")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(button(page, "Farm")).toHaveAttribute("aria-pressed", "false");
  await expect(button(page, "Industrial farm")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(button(page, "Supplies")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(button(page, "Residential")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

test("a category shows its buildings with the material cost, one at a time", async ({
  page,
}) => {
  await setup(page);
  await openCategory(page, "Residential");
  await expect(button(page, "Apartment building")).toBeVisible();
  await expect(button(page, "Farm")).toHaveCount(0);
  await expect(page.getByTestId("build-cost-AppartmentBuilding")).toHaveText(
    /6$/,
  );
  await expect(
    page.getByTestId("build-cost-AppartmentBuilding"),
  ).not.toHaveClass(/error/);
  await expect(button(page, "Wooden house")).toBeVisible();
  await expect(page.getByTestId("build-cost-WoodenHouse")).toHaveText(/10$/);
  await openCategory(page, "Materials");
  await expect(button(page, "Sawmill")).toBeVisible();
  await expect(page.getByTestId("build-cost-Sawmill")).toHaveText(/15$/);
  await expect(button(page, "Apartment building")).toHaveCount(0);
  await expect(button(page, "Residential")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

test("a category button toggles its list on Enter and Space", async ({
  page,
}) => {
  await setup(page);
  const farms = button(page, "Supplies");
  await farms.focus();
  await page.keyboard.press("Enter");
  await expect(farms).toHaveAttribute("aria-expanded", "true");
  await expect(button(page, "Farm")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(farms).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("build-panel")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(button(page, "Residential")).toBeFocused();
});

test("desktop: the bar shows a button per category and Cancel placement", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  const bar = page.getByTestId("build-bar");
  await expect(bar).toBeVisible();
  await expect(page.locator(".hud-build")).toHaveCount(0);
  await expect(bar.getByRole("button")).toHaveText([
    "Supplies",
    "Residential",
    "Materials",
    "Energy",
    "Culture",
    "Sports & nature",
    "Education & social",
    "Mobility",
  ]);
  await expect(cancelButton(page)).toHaveCount(0);
  await selectBuilding(page, "Residential", "Wooden house");
  await expect(page.getByTestId("build-panel")).toHaveCount(0);
  await expect(page.getByTestId("building-details")).toBeVisible();
  await expect(cancelButton(page)).toBeVisible();
  await cancelButton(page).click();
  await expect(cancelButton(page)).toHaveCount(0);
  await expect(page.getByTestId("building-details")).toHaveCount(0);
  const box = (await bar.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  expect(box.y + box.height).toBeGreaterThan(800 - 24);
});

test("Escape clears the blueprint and closes the list", async ({ page }) => {
  await setup(page);
  await selectBuilding(page, "Supplies", "Organic homestead");
  await openCategory(page, "Supplies");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("build-panel")).toHaveCount(0);
  await expect(cancelButton(page)).toHaveCount(0);
  await clickOrigin(page);
  expect(await buildingAt(page, origin)).toBe("SettlersCamp");
});

test.describe("locked building types", () => {
  test.use({ unlockAll: false });

  for (const [name, viewport] of [
    ["desktop", { width: 1280, height: 720 }],
    ["phone", { width: 390, height: 700 }],
  ] as const) {
    test(`the lock reason of the topmost locked row is not clipped on ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await setup(page);
      await openCategory(page, "Residential");
      const panel = page.getByTestId("build-panel");
      const reason = page.getByTestId("build-lock-reason-AppartmentBuilding");
      await expect(reason).toBeVisible();
      await expect(async () => {
        const list = await panel.boundingBox();
        const box = await reason.boundingBox();
        expect(list).not.toBeNull();
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(list!.x);
        expect(box!.y).toBeGreaterThanOrEqual(list!.y);
        expect(box!.x + box!.width).toBeLessThanOrEqual(list!.x + list!.width);
        expect(box!.y + box!.height).toBeLessThanOrEqual(
          list!.y + list!.height,
        );
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
      }).toPass();
    });
  }

  test("the first rows of Materials are unlocked and all locked rows are below them", async ({
    page,
  }) => {
    await setup(page);
    await openCategory(page, "Materials");
    const locked = await page
      .getByTestId("build-panel")
      .locator(".building-row")
      .evaluateAll((rows) => rows.map((row) => row.dataset.locked === "true"));
    expect(locked.slice(0, 2)).toEqual([false, false]);
    expect(locked.length).toBeGreaterThan(2);
    expect(locked).toEqual([...locked].sort((a, b) => +a - +b));
    expect(locked.at(-1)).toBe(true);
  });

  for (const [name, viewport] of [
    ["desktop", { width: 1280, height: 720 }],
    ["phone", { width: 390, height: 700 }],
  ] as const) {
    test(`a building unlocked while the list is open keeps its row until it is reopened on ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await setup(page);
      await openCategory(page, "Energy");
      const rows = page.getByTestId("build-panel").locator(".building-row");
      const pylon = button(page, "Pylon");
      await expect(pylon).toHaveAttribute("data-locked", "true");
      const before = await rows.evaluateAll((list) =>
        list.map((row) => row.getAttribute("aria-label")),
      );
      expect(before.indexOf("Pylon")).toBeGreaterThan(1);

      // a power plant unlocks the pylon
      await page.evaluate(() => {
        window.__solarpunk?.addSolarField({ q: 5, r: 5 });
        window.__solarpunk?.finishConstruction();
      });
      await page.getByRole("button", { name: "OK" }).click();
      await expect(pylon).toHaveAttribute("data-locked", "false");
      // the lock is gone at once, the order stays
      await expect(
        rows.evaluateAll((list) =>
          list.map((row) => row.getAttribute("aria-label")),
        ),
      ).resolves.toEqual(before);

      // closing and reopening moves it up among the unlocked ones
      await button(page, "Energy").click();
      await expect(page.getByTestId("build-panel")).toHaveCount(0);
      await openCategory(page, "Energy");
      await expect(async () => {
        const state = await rows.evaluateAll((list) =>
          list.map((row) => [
            row.getAttribute("aria-label"),
            (row as HTMLElement).dataset.locked,
          ]),
        );
        const index = state.findIndex(([label]) => label === "Pylon");
        expect(state[index]![1]).toBe("false");
        expect(state.slice(0, index + 1).every(([, l]) => l === "false")).toBe(
          true,
        );
        expect(index).toBeLessThan(before.indexOf("Pylon"));
      }).toPass();
    });
  }

  test("the stadium names the missing audience", async ({ page }) => {
    await setup(page);
    await openCategory(page, "Sports & nature");
    await expect(page.getByTestId("build-lock-reason-Stadium")).toHaveText(
      "Needs a sawmill and a steelworks and a concrete plant and energy and 3 rock fans or 36 sports fans",
    );
  });

  test("the apartment building needs a sawmill, which needs energy", async ({
    page,
  }) => {
    await setup(page);
    await openCategory(page, "Residential");
    const apartment = button(page, "Apartment building");
    await expect(apartment).toHaveAttribute("aria-disabled", "true");
    await expect(
      page.getByTestId("build-lock-AppartmentBuilding"),
    ).toBeVisible();
    await expect(page.getByTestId("build-cost-AppartmentBuilding")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("build-lock-reason-AppartmentBuilding"),
    ).toHaveText("Needs a sawmill");
    // a locked entry cannot be selected
    // (Playwright waits for aria-disabled buttons to be enabled, so force it)
    await apartment.click({ force: true });
    await expect(apartment).toHaveAttribute("aria-pressed", "false");
    await expect(cancelButton(page)).toHaveCount(0);
    await expect(button(page, "Wooden house")).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await openCategory(page, "Materials");
    await expect(page.getByTestId("build-lock-reason-Sawmill")).toHaveText(
      "Needs energy",
    );
    const powerPlantReasons = page
      .locator('[data-testid^="build-lock-reason-"]')
      .filter({ hasText: /power plant/i });
    await expect(powerPlantReasons).toHaveCount(0);
    await openCategory(page, "Supplies");
    await expect(powerPlantReasons).toHaveCount(0);
    await expect(page.getByTestId("build-lock-reason-Farm")).toHaveText(
      "Needs a sawmill",
    );
    await expect(
      page.getByTestId("build-lock-reason-AgroIndustrial"),
    ).toHaveText("Needs a sawmill and a concrete plant and energy");
    await expect(button(page, "Organic homestead")).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );

    // a power plant unlocks the sawmill, the sawmill the apartment building
    await page.evaluate(() => {
      window.__solarpunk?.addSolarField({ q: 5, r: 5 });
      window.__solarpunk?.finishConstruction();
    });
    // each achievement is announced in a dialog
    await page.getByRole("button", { name: "OK" }).click();
    await selectBuilding(page, "Materials", "Sawmill");
    await clickOrigin(page);
    expect(await buildingAt(page, origin)).toBe("Sawmill");
    await page.evaluate(() => window.__solarpunk?.finishConstruction());
    await page.getByRole("button", { name: "OK" }).click();
    await openCategory(page, "Residential");
    await expect(apartment).not.toHaveAttribute("aria-disabled", "true");
    await apartment.click();
    // selecting closes the list
    await expect(cancelButton(page)).toHaveCount(1);
    await clickOrigin(page);
    expect(await buildingAt(page, origin)).toBe("AppartmentBuilding");
  });
});

test.describe("building cards", () => {
  test.use({ locale: "de-DE", unlockAll: false });

  for (const [width, height] of [
    [360, 740],
    [740, 360],
    [1280, 800],
  ] as const) {
    test(`the rows are cards at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await setup(page);
      for (const category of [de.category.ENERGY, de.category.RESIDENTIAL]) {
        if (width < 600 || height < 500) {
          const build = page.getByRole("button", {
            name: de.menu.build,
            exact: true,
          });
          if ((await build.getAttribute("aria-expanded")) !== "true") {
            await build.click();
          }
        }
        const categoryButton = button(page, category);
        if ((await categoryButton.getAttribute("aria-expanded")) !== "true") {
          await categoryButton.click();
        }
        const panel = page.getByTestId("build-panel");
        const rows = panel.locator(".building-row");
        await expect(rows.first()).toBeVisible();
        await expect(async () => {
          const list = (await panel.boundingBox())!;
          expect(list.x).toBeGreaterThanOrEqual(0);
          expect(list.y).toBeGreaterThanOrEqual(0);
          expect(list.x + list.width).toBeLessThanOrEqual(width);
          expect(list.y + list.height).toBeLessThanOrEqual(height);
          expect(
            await panel.evaluate((el) => el.scrollWidth <= el.clientWidth),
          ).toBe(true);
          const count = await rows.count();
          const lefts: number[] = [];
          const rights: number[] = [];
          for (let i = 0; i < count; i++) {
            const row = rows.nth(i);
            const r = (await row.boundingBox())!;
            expect(r.height).toBeGreaterThanOrEqual(48);
            const radius = await row.evaluate((el) => {
              const s = getComputedStyle(el);
              return [
                s.borderTopLeftRadius,
                s.borderTopRightRadius,
                s.borderBottomLeftRadius,
                s.borderBottomRightRadius,
              ];
            });
            expect(radius).toEqual(["12px", "12px", "12px", "12px"]);
            const parts = [
              row.locator("img"),
              row.locator(".hud-row-name"),
              row.locator("[data-testid^=build-lock-reason-]"),
              row.locator(
                "[data-testid^=build-cost-], [data-testid^=build-lock-]:not([data-testid^=build-lock-reason-])",
              ),
            ];
            for (const part of parts) {
              if ((await part.count()) === 0) continue;
              const b = (await part.first().boundingBox())!;
              expect(b.x).toBeGreaterThanOrEqual(r.x - 1);
              expect(b.y).toBeGreaterThanOrEqual(r.y - 1);
              expect(b.x + b.width).toBeLessThanOrEqual(r.x + r.width + 1);
              expect(b.y + b.height).toBeLessThanOrEqual(r.y + r.height + 1);
            }
            lefts.push((await parts[0].boundingBox())!.x);
            const end = (await parts[3].first().boundingBox())!;
            rights.push(end.x + end.width);
          }
          expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThanOrEqual(
            1,
          );
          expect(Math.max(...rights) - Math.min(...rights)).toBeLessThanOrEqual(
            1,
          );
        }).toPass();
      }
    });
  }

  test("locked and buildable rows differ, the selected row is green", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(page);
    await button(page, de.category.RESIDENTIAL).click();
    const background = (name: string) =>
      button(page, name).evaluate((el) => getComputedStyle(el).backgroundColor);
    const locked = await background(de.building.AppartmentBuilding.label);
    const buildable = await background(de.building.WoodenHouse.label);
    expect(locked).not.toBe(buildable);
    await button(page, de.building.WoodenHouse.label).click();
    await button(page, de.category.RESIDENTIAL).click();
    expect(await background(de.building.WoodenHouse.label)).toBe(
      "rgb(165, 214, 167)",
    );
  });
});

test("all menu icons load and the farm types differ", async ({ page }) => {
  await setup(page);
  await openCategory(page, "Supplies");
  const images = page.getByTestId("build-panel").locator("img");
  await expect(images).toHaveCount(7);
  await expect
    .poll(() =>
      images.evaluateAll((imgs) =>
        imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0),
      ),
    )
    .toBe(true);
  const sources = await images.evaluateAll((imgs) =>
    imgs.map((img) => img.getAttribute("src")),
  );
  // the farms differ from each other; the homestead and farm icons are distinct
  expect(new Set(sources).size).toBe(7);
});

test("clicking the bar and its list builds nothing", async ({ page }) => {
  await setup(page);
  await selectBuilding(page, "Supplies", "Organic homestead");
  await openCategory(page, "Supplies");
  const bar = (await page.getByTestId("build-bar").boundingBox())!;
  // the padding at the left edge of the bar, beside the first button
  await page.mouse.click(bar.x + 3, bar.y + bar.height / 2);
  const list = (await page.getByTestId("build-panel").boundingBox())!;
  // inset beyond the rounded corner, which does not take pointer events
  await page.mouse.click(list.x + list.width - 8, list.y + list.height - 8);
  await expect(cancelButton(page)).toBeVisible();
  expect(await buildingAt(page, origin)).toBe("SettlersCamp");
});

test("mobile: the round Build button opens the categories and closes them on selection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page);
  await expect(page.getByTestId("build-bar")).toHaveCount(0);
  await expect(buildButton(page)).toHaveAttribute("aria-expanded", "false");
  await expect(buildButton(page)).toHaveText(/^constructionBuild$/);
  const round = (await buildButton(page).boundingBox())!;
  expect(round.width).toBe(64);
  expect(round.height).toBe(64);
  expect(375 - (round.x + round.width)).toBe(12);
  expect(812 - (round.y + round.height)).toBe(12);
  await expect(buildButton(page)).toHaveCSS(
    "background-color",
    "rgb(46, 125, 50)",
  );
  await expect(buildButton(page)).toHaveCSS("color", "rgb(255, 255, 255)");
  await buildButton(page).click();
  await expect(buildButton(page)).toHaveAttribute("aria-expanded", "true");
  await expect(buildButton(page)).toHaveText(/^closeBuild$/);
  await button(page, "Residential").click();
  await expect(button(page, "Residential")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await button(page, "Supplies").click();
  await expect(button(page, "Residential")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(button(page, "Wooden house")).toHaveCount(0);
  // a tap on the marked category closes the list
  await button(page, "Supplies").click();
  await expect(page.getByTestId("build-panel")).toHaveCount(0);
  await button(page, "Residential").click();
  const box = (await page.getByTestId("build-panel").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  expect(box.y + box.height).toBeLessThanOrEqual(812);
  await button(page, "Wooden house").click();
  await expect(page.getByTestId("build-panel")).toHaveCount(0);
  await expect(buildButton(page)).toHaveCount(0);
  await expect(cancelButton(page)).toHaveText(/^closeCancel$/);
  await expect(cancelButton(page)).toHaveCSS(
    "background-color",
    "rgb(198, 40, 40)",
  );
  await expect(page.getByTestId("building-details")).toBeVisible();
  await cancelButton(page).click();
  await expect(buildButton(page)).toHaveText(/^constructionBuild$/);
  await expect(page.getByTestId("building-details")).toHaveCount(0);
});

test("mobile: places from the closed menu after hiding the details", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page);
  await selectBuilding(page, "Supplies", "Organic homestead");
  await expect(cancelButton(page)).toBeVisible();
  await button(page, "Hide building details").click();
  await clickOrigin(page);
  expect(await buildingAt(page, origin)).toBe("OrganicHomestead");
  await page.keyboard.press("Escape");
  await expect(cancelButton(page)).toHaveCount(0);
});
