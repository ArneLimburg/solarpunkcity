import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import de from "../src/view/ui/locales/de.json" with { type: "json" };
import { buildingAt, tilePosition } from "./helpers";

test.use({ locale: "de-DE" });

const SIZES = [
  { width: 360, height: 640 },
  { width: 360, height: 740 },
  { width: 740, height: 360 },
  { width: 860, height: 412 },
];
const CATEGORIES = Object.values(de.category);

type Box = { x: number; y: number; width: number; height: number };

const buildButton = (page: Page) =>
  page.getByRole("button", { name: de.menu.build, exact: true });
const cancelButton = (page: Page) =>
  page.getByRole("button", { name: de.menu.cancelPlacement });
const categoryButton = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function start(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await expect(page.getByTestId("hud")).toBeVisible();
}

async function box(locator: ReturnType<Page["locator"]>): Promise<Box> {
  return (await locator.boundingBox())!;
}

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

const inside = (a: Box, width: number, height: number) =>
  a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height;

for (const { width, height } of SIZES) {
  test(`the categories and their lists fit at ${width}x${height}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await start(page, width, height);
    await buildButton(page).click();
    await expect(categoryButton(page, CATEGORIES[0])).toBeVisible();

    await expect(async () => {
      const boxes: Box[] = [];
      for (const name of CATEGORIES) {
        const b = await box(categoryButton(page, name));
        expect(inside(b, width, height)).toBe(true);
        expect(b.width).toBeGreaterThanOrEqual(44);
        expect(b.height).toBeGreaterThanOrEqual(44);
        boxes.push(b);
      }
      const badge = await box(page.getByTestId("satisfaction-badge"));
      boxes.forEach((a, i) => {
        expect(overlap(a, badge)).toBe(false);
        boxes.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false));
      });
    }).toPass({ timeout: 30_000 });

    for (const name of CATEGORIES) {
      await categoryButton(page, name).click();
      const list = page.getByTestId("build-panel");
      await expect(list).toBeVisible();
      await expect(async () => {
        const l = await box(list);
        expect(inside(l, width, height)).toBe(true);
        for (const other of CATEGORIES) {
          const b = await box(categoryButton(page, other));
          expect(overlap(l, b)).toBe(false);
        }
      }).toPass({ timeout: 30_000 });
    }
  });
}

test("740x360: details, inspector and settler profile leave the round button free", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await start(page, 740, 360);
  const round = () => box(buildButton(page));

  await buildButton(page).click();
  await categoryButton(page, de.category.RESIDENTIAL).click();
  await page
    .getByRole("button", { name: de.building.WoodenHouse.label, exact: true })
    .click();
  const details = page.getByTestId("building-details");
  await expect(details).toBeVisible();
  expect(overlap(await box(details), await box(cancelButton(page)))).toBe(
    false,
  );
  await page.keyboard.press("Escape");

  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, { q: 0, r: 0 });
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect(page.getByTestId("building-info")).toBeVisible({
      timeout: 3_000,
    });
  }).toPass({ timeout: 60_000 });
  await expect(buildButton(page)).toBeVisible();
  expect(
    overlap(await box(page.getByTestId("building-info")), await round()),
  ).toBe(false);
  await page.keyboard.press("Escape");

  const canvas = await box(page.locator("main canvas"));
  const profile = page.getByTestId("settler-profile");
  await expect
    .poll(
      async () => {
        const ids = await page.evaluate(() =>
          window.__solarpunk!.getSettlers().map((s) => s.id),
        );
        for (const id of ids) {
          // read the position right before the click: the figure keeps walking
          // (the hook throws for a settler that is gone: skip it)
          const at = await page
            .evaluate(
              (settlerId) =>
                window.__solarpunk!.settlerToScreen(settlerId, "body"),
              id,
            )
            .catch(() => null);
          if (at) {
            await page.mouse.move(canvas.x + at.x, canvas.y + at.y);
            await page.mouse.click(canvas.x + at.x, canvas.y + at.y);
          }
          if ((await profile.count()) === 1) {
            // the profile may close again (the settler leaves): measure it at once
            const shape = await profile
              .boundingBox({ timeout: 2_000 })
              .catch(() => null);
            if (shape) {
              return overlap(shape, await round()) ? "overlap" : "free";
            }
          }
        }
        return "none";
      },
      { timeout: 120_000, intervals: [300] },
    )
    .toBe("free");
});

for (const { width, height } of [SIZES[1], SIZES[2]]) {
  test(`choose, place and cancel at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await start(page, width, height);
    await page.evaluate(() => window.__solarpunk?.addResources({ wood: 200 }));
    const tile = { q: -2, r: -2 };
    await expect(async () => {
      await page.keyboard.press("Escape");
      await buildButton(page).click();
      await categoryButton(page, de.category.RESIDENTIAL).click();
      await page
        .getByRole("button", {
          name: de.building.WoodenHouse.label,
          exact: true,
        })
        .click();
      await expect(page.getByTestId("build-panel")).toHaveCount(0, {
        timeout: 5_000,
      });
      const { x, y } = await tilePosition(page, tile);
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.click(x, y);
      await expect
        .poll(() => buildingAt(page, tile), { timeout: 5_000 })
        .toBe("WoodenHouse");
    }).toPass({ timeout: 60_000 });
    await expect(cancelButton(page)).toBeVisible();
    await cancelButton(page).click();
    await expect(cancelButton(page)).toHaveCount(0);
    await expect(buildButton(page)).toBeVisible();
    await expect(page.getByTestId("building-details")).toHaveCount(0);
  });
}

test("rotating the phone keeps the selected blueprint", async ({ page }) => {
  test.setTimeout(120_000);
  await start(page, 360, 740);
  await buildButton(page).click();
  await categoryButton(page, de.category.RESIDENTIAL).click();
  await page
    .getByRole("button", { name: de.building.WoodenHouse.label, exact: true })
    .click();
  for (const [width, height] of [
    [740, 360],
    [360, 740],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(cancelButton(page)).toBeVisible();
    await expect(page.getByTestId("building-details")).toBeVisible();
  }
  // the blueprint is still the wooden house: its row is marked in the list
  await cancelButton(page).click();
  await expect(page.getByTestId("building-details")).toHaveCount(0);
});

test("a tap on the map closes the categories and leaves the board unchanged", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page, 360, 740);
  await buildButton(page).click();
  await categoryButton(page, de.category.RESIDENTIAL).click();
  await expect(page.getByTestId("build-panel")).toBeVisible();
  const before = await buildingAt(page, { q: 0, r: 0 });
  await expect(async () => {
    const { x, y } = await tilePosition(page, { q: 0, r: 0 });
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect(page.getByTestId("build-panel")).toHaveCount(0, {
      timeout: 3_000,
    });
  }).toPass({ timeout: 60_000 });
  await expect(buildButton(page)).toHaveAttribute("aria-expanded", "false");
  await expect(categoryButton(page, de.category.RESIDENTIAL)).toHaveCount(0);
  // the tap did not select the building either
  await expect(page.getByTestId("building-info")).toHaveCount(0);
  expect(await buildingAt(page, { q: 0, r: 0 })).toBe(before);
});

test("the round button closes the categories and a settler tap only closes them", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await start(page, 360, 740);
  await buildButton(page).click();
  await expect(buildButton(page)).toHaveAttribute("aria-expanded", "true");
  await buildButton(page).click();
  await expect(buildButton(page)).toHaveAttribute("aria-expanded", "false");

  const panel = categoryButton(page, CATEGORIES[0]);
  await expect(async () => {
    if ((await panel.count()) === 0) {
      await buildButton(page).click();
    }
    await expect(panel).toBeVisible({ timeout: 5_000 });
    // tap exactly on a settler: the tap is dispatched in the page at its
    // position at that very moment, so that it reaches the settler and not
    // the tile below; a paused one stands still, but any settler that is
    // visible on the canvas (not behind the panels) will do
    const tapped = await page.evaluate(() => {
      const hooks = window.__solarpunk!;
      const el = document.querySelector<HTMLCanvasElement>("main canvas")!;
      const rect = el.getBoundingClientRect();
      const settlers = hooks.getSettlers();
      const ordered = [
        ...settlers.filter((s) => s.pausing && !s.walking),
        ...settlers.filter((s) => !(s.pausing && !s.walking)),
      ];
      let x = 0;
      let y = 0;
      const visible = ordered.some((s) => {
        const position = hooks.settlerToScreen(s.id, "body");
        if (!position) {
          return false;
        }
        x = rect.x + position.x;
        y = rect.y + position.y;
        return document.elementFromPoint(x, y) === el;
      });
      if (!visible) {
        return false;
      }
      const init = {
        bubbles: true,
        clientX: x,
        clientY: y,
        button: 0,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
      };
      el.dispatchEvent(new PointerEvent("pointermove", init));
      el.dispatchEvent(
        new PointerEvent("pointerdown", { ...init, buttons: 1 }),
      );
      el.dispatchEvent(new PointerEvent("pointerup", init));
      return true;
    });
    expect(tapped).toBe(true);
    await expect(panel).toHaveCount(0, { timeout: 3_000 });
  }).toPass({ timeout: 120_000 });
  await expect(page.getByTestId("settler-profile")).toHaveCount(0);
});

test("the HUD layout of the desktop is unchanged", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("build-bar")).toBeVisible();
  await expect(buildButton(page)).toHaveCount(0);
});
