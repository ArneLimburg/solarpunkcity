import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { seedRandom } from "./helpers";

const profile = (page: Page) => page.getByTestId("settler-profile");
const getSettlers = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlers());
const appearance = async (page: Page, id: number) =>
  (await getSettlers(page)).find((settler) => settler.id === id)?.appearance;
const selectedId = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlerMarker().id);

async function start(page: Page) {
  await seedRandom(page, 2);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
  // the polls are long: without food the newest residents would leave
  await page.evaluate(() => {
    const feed = () => window.__solarpunk!.addResources({ food: 1000 });
    feed();
    window.setInterval(feed, 200);
  });
}

// the figure is set to the age and shows it with the next weekly tick
async function setAge(page: Page, id: number, age: number, scale: number) {
  await page.evaluate(
    ([i, a]) => window.__solarpunk!.setResidentAge(i, a),
    [id, age],
  );
  await expect
    .poll(async () => (await appearance(page, id))?.scale, {
      timeout: 60_000,
    })
    .toBe(scale);
}

// clicks the figure where it is now until the marker is on it
async function clickUntilSelected(page: Page, id: number) {
  await expect
    .poll(
      async () => {
        const box = (await page.locator("main canvas").boundingBox())!;
        const position = await page.evaluate(
          (i) => window.__solarpunk!.settlerToScreen(i, "body"),
          id,
        );
        if (position) {
          await page.mouse.click(box.x + position.x, box.y + position.y);
        }
        return selectedId(page);
      },
      { timeout: 120_000, intervals: [300] },
    )
    .toBe(id);
}

test("a child is smaller, can be selected and grows up on the 18th birthday without losing the selection", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const [child, adult] = await getSettlers(page);
  await setAge(page, adult.id, 30, 1);
  await setAge(page, child.id, 8, 0.65);
  expect((await appearance(page, adult.id))?.scale).toBeGreaterThan(
    (await appearance(page, child.id))!.scale,
  );
  expect((await appearance(page, child.id))?.hair).toBeUndefined();

  await clickUntilSelected(page, child.id);
  await expect(profile(page)).toBeVisible();
  const marker = await page.evaluate(() =>
    window.__solarpunk!.getSettlerMarker(),
  );
  expect(marker).toEqual({ id: child.id, visible: true });

  await setAge(page, child.id, 18, 1);
  expect(await selectedId(page)).toBe(child.id);
  expect(
    await page.evaluate(() => window.__solarpunk!.getSettlerMarker().visible),
  ).toBe(true);
  await expect(profile(page)).toBeVisible();
});

test("a retiree wears the hair cap of the variant that the ID gives, also after reopening the profile", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const [, retiree] = await getSettlers(page);
  await setAge(page, retiree.id, 70, 1);
  const variant = retiree.id % 2 === 0 ? "silver" : "white";
  await expect
    .poll(async () => (await appearance(page, retiree.id))?.hair, {
      timeout: 60_000,
    })
    .toBe(variant);

  await clickUntilSelected(page, retiree.id);
  await expect(profile(page)).toBeVisible();
  await page.getByRole("button", { name: "Close settler profile" }).click();
  await expect(profile(page)).toHaveCount(0);
  await clickUntilSelected(page, retiree.id);
  await expect(profile(page)).toBeVisible();
  expect((await appearance(page, retiree.id))?.hair).toBe(variant);
});
