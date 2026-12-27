import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { keepFed, seedRandom } from "./helpers";

const profile = (page: Page) => page.getByTestId("settler-profile");
const name = (page: Page) => page.getByTestId("settler-name");
const marker = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlerMarker());
const getSettlers = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlers());

async function start(page: Page) {
  await seedRandom(page, 2);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
  // slow runners tick many weeks meanwhile: no famine may send anybody away
  await keepFed(page);
}

// clicks the settler where it is until the profile shows them
async function select(page: Page, id: number) {
  await expect
    .poll(
      async () => {
        // the tap is dispatched in the page at the position of the figure at
        // that very moment: a slow runner cannot aim at a stale position
        const tapped = await page
          .evaluate((i) => {
            const position = window.__solarpunk!.settlerToScreen(i, "body");
            const el =
              document.querySelector<HTMLCanvasElement>("main canvas")!;
            const rect = el.getBoundingClientRect();
            if (!position) {
              return false;
            }
            const x = rect.x + position.x;
            const y = rect.y + position.y;
            if (document.elementFromPoint(x, y) !== el) {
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
          }, id)
          .catch(() => false);
        if (!tapped) {
          // the open profile (or another panel) may cover the figure: close
          // the profile and aim again in the next round
          const close = page.getByRole("button", {
            name: "Close settler profile",
          });
          if ((await close.count()) > 0) {
            await close.click();
          }
        }
        return (await marker(page)).id === id;
      },
      { timeout: 120_000, intervals: [300] },
    )
    .toBe(true);
}

test("the profile links parents and children and switches to them", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await start(page);
  await page.evaluate(() => window.__solarpunk!.addResidents(1));
  await expect
    .poll(async () => (await getSettlers(page)).length, { timeout: 60_000 })
    .toBe(3);
  const [mother, father, child] = (await getSettlers(page)).map((s) => s.id);
  await page.evaluate(
    ([m, f, c]) => {
      window.__solarpunk!.setResidentAge(m, 30);
      window.__solarpunk!.setResidentAge(f, 32);
      window.__solarpunk!.setResidentAge(c, 5);
      window.__solarpunk!.setParents(c, [m, f]);
    },
    [mother, father, child],
  );

  // the names of the three, read from their profiles
  const names = new Map<number, string>();
  for (const id of [mother, father, child]) {
    await select(page, id);
    names.set(id, (await name(page).textContent())!);
  }

  // the child lists both parents, no children; a slow runner may have moved
  // the selection meanwhile, so select the child again until the row shows
  const links = page.getByTestId("settler-family-link");
  await expect(async () => {
    if ((await marker(page)).id !== child || (await name(page).count()) === 0) {
      await select(page, child);
    }
    await expect(page.getByTestId("settler-parents")).toContainText(
      "Parents:",
      { timeout: 2_000 },
    );
  }).toPass({ timeout: 90_000 });
  await expect(page.getByTestId("settler-children")).toHaveCount(0);
  await expect(links).toHaveText([names.get(mother)!, names.get(father)!]);

  // a click on a parent switches the profile and the live camera; a slow
  // runner (the live preview renders as well) needs seconds per evaluation, so
  // the marker polls get more than the default 5 s
  await links.nth(1).click();
  await expect(name(page)).toHaveText(names.get(father)!);
  await expect
    .poll(async () => (await marker(page)).id, { timeout: 60_000 })
    .toBe(father);
  await expect(page.getByTestId("settler-parents")).toHaveCount(0);
  await expect(page.getByTestId("settler-children")).toContainText(
    names.get(child)!,
  );
  await expect
    .poll(
      async () => {
        const target = (
          await page.evaluate(() => window.__solarpunk!.getPreviewStats())
        ).target;
        const settler = (await getSettlers(page)).find((s) => s.id === father);
        return (
          target !== undefined &&
          settler !== undefined &&
          Math.hypot(target.x - settler.x, target.z - settler.z)
        );
      },
      { timeout: 60_000 },
    )
    .toBeLessThan(1.5);

  // and back to the child
  await page.getByTestId("settler-family-link").click();
  await expect(name(page)).toHaveText(names.get(child)!);
  await expect
    .poll(async () => (await marker(page)).id, { timeout: 60_000 })
    .toBe(child);

  // the mother lists the child as well; the first parent link switches to her
  // (a click on her figure may miss: she can walk behind the profile)
  await links.first().click();
  await expect(name(page)).toHaveText(names.get(mother)!);
  await expect
    .poll(async () => (await marker(page)).id, { timeout: 60_000 })
    .toBe(mother);
  await expect(page.getByTestId("settler-children")).toContainText(
    names.get(child)!,
  );
});

test("a resident without relatives has no family row and the profile fits a phone", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await start(page);
  const [first] = await getSettlers(page);
  await select(page, first.id);
  await expect(profile(page)).toBeVisible();
  await expect(page.getByTestId("settler-family")).toHaveCount(0);
  const box = (await profile(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  expect(box.y + box.height).toBeLessThanOrEqual(812);
});
