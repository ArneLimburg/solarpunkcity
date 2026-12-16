import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { seedRandom } from "./helpers";

const getSettlers = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlers());
const selectedId = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlerMarker().id);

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

test("the profile names nature watching playing in the forest for a child and nature watching for an adult", async ({
  page,
}) => {
  test.setTimeout(240_000);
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
  const [{ id }] = await getSettlers(page);
  await page.evaluate((i) => {
    window.__solarpunk!.setHobby(i, "Nature watching");
    window.__solarpunk!.setResidentAge(i, 8);
  }, id);

  await clickUntilSelected(page, id);
  const hobby = page.getByTestId("settler-hobby");
  await expect(hobby).toHaveText("Hobby: Playing in the forest", {
    timeout: 60_000,
  });

  await page.evaluate((i) => window.__solarpunk!.setResidentAge(i, 30), id);
  await expect(hobby).toHaveText("Hobby: Nature watching", {
    timeout: 60_000,
  });
});
