import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// the saves stay in the browser across the redirects of these tests
// (and the pages do not always start the game, so nothing waits for its hooks)
test.use({ clearSave: false, unlockAll: false });

const SAVE_KEY = "solarpunkcity.save";
// a save of a lower version than the current one
const LOWER_SAVE = JSON.stringify({
  version: 1,
  week: 5,
  population: 3,
  savedAt: 0,
  game: {},
});

// the folder of the old version does not exist on the dev server. Coverage is
// read from the document that is open when a test ends, so the request of a
// redirect is answered with "no content": the navigation does not commit, the
// page that asked stays and keeps its coverage
async function holdFolder(page: Page, version: number) {
  await page.route(`**/solarpunkcity/v${version}/`, (route) =>
    route.fulfill({ status: 204 }),
  );
}

async function putSave(page: Page, text: string) {
  await page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem(key, value);
      }
    },
    [SAVE_KEY, text],
  );
}

const savedText = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);

test("a save of a lower version leads to the folder of its version", async ({
  page,
}) => {
  await holdFolder(page, 1);
  await page.route("**/solarpunkcity/v1/manifest.webmanifest", (route) =>
    route.fulfill({ contentType: "application/json", body: "{}" }),
  );
  await putSave(page, LOWER_SAVE);
  const request = page.waitForRequest("**/solarpunkcity/v1/");
  await page.goto("./");
  await request;
  expect(await savedText(page)).toBe(LOWER_SAVE);
});

test("a folder that is not deployed gets the dialog of the unreadable save", async ({
  page,
}) => {
  // the fallback page of the dev server is no JSON
  await putSave(page, LOWER_SAVE);
  await page.goto("./");
  await expect(page.getByTestId("save-dialog")).toBeVisible();
  expect(await savedText(page)).toBe(LOWER_SAVE);
});

const MANIFEST = "**/solarpunkcity/v1/manifest.webmanifest";

// coverage is read from the last document of a test: the part that ends in a
// redirect is a test of its own, the part that stays on the page another
async function goOffline(page: Page) {
  await page.setViewportSize({ width: 360, height: 640 });
  await holdFolder(page, 1);
  await page.route(MANIFEST, (route) => route.abort("internetdisconnected"));
  await putSave(page, LOWER_SAVE);
  await page.goto("./");
}

test("offline, the dialog asks to try again and stays while the check fails", async ({
  page,
}) => {
  await goOffline(page);
  const dialog = page.getByTestId("old-version-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("old-version-text")).toHaveText(
    "Your city needs an older version of the game. Connect to the internet once to load it.",
  );
  // no game runs behind the dialog and the save stays
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(await savedText(page)).toBe(LOWER_SAVE);
  // fits the phone without scrolling sideways and with the button in view
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const retry = page.getByTestId("old-version-retry");
  const box = (await retry.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(box.y + box.height).toBeLessThanOrEqual(640);

  // still offline: the dialog stays
  await retry.click();
  await expect(dialog).toBeVisible();
  expect(await savedText(page)).toBe(LOWER_SAVE);
});

test("offline, the dialog leads to the folder once the check works", async ({
  page,
}) => {
  await goOffline(page);
  await expect(page.getByTestId("old-version-dialog")).toBeVisible();
  await page.unroute(MANIFEST);
  await page.route(MANIFEST, (route) =>
    route.fulfill({ contentType: "application/json", body: "{}" }),
  );
  const request = page.waitForRequest("**/solarpunkcity/v1/");
  await page.getByTestId("old-version-retry").click();
  await request;
  expect(await savedText(page)).toBe(LOWER_SAVE);
});

test("the notice of an old version can be closed", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  expect(await page.evaluate(() => window.__solarpunk!.saveGame())).toBe(true);
  const version = JSON.parse((await savedText(page))!).version as number;
  await page.goto(`v${version}/`);
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.getByTestId("old-version-notice-close").click();
  await expect(page.getByTestId("old-version-notice")).toHaveCount(0);
});

test("an old version runs its own city with a notice that stays closed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  expect(await page.evaluate(() => window.__solarpunk!.saveGame())).toBe(true);
  const version = JSON.parse((await savedText(page))!).version as number;

  await page.goto(`v${version}/`);
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const notice = page.getByTestId("old-version-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(
    "This city runs in an older version of the game. New buildings and fixes come with a new city.",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByTestId("old-version-notice-close").click();
  await expect(notice).toHaveCount(0);

  await page.reload();
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("old-version-notice")).toHaveCount(0);
});

test("an old version without a save leads back to the current version", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const version = await page.evaluate(() => {
    window.__solarpunk!.saveGame();
    return JSON.parse(localStorage.getItem("solarpunkcity.save")!)
      .version as number;
  });
  // no save of the running city (weekly, hidden page, unload) may come back
  // before the navigation
  await page.evaluate((key) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name !== key) setItem.call(this, name, value);
    };
    localStorage.removeItem(key);
  }, SAVE_KEY);
  await page.goto(`v${version}/`);
  await page.waitForURL((url) => url.pathname === "/solarpunkcity/");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("old-version-notice")).toHaveCount(0);
});

test("an old version without a save asks for the current version", async ({
  page,
}) => {
  // answered with "no content": the page that asked stays and keeps its coverage
  await page.route("**/solarpunkcity/", (route) =>
    route.fulfill({ status: 204 }),
  );
  const request = page.waitForRequest("**/solarpunkcity/");
  // the redirect starts while the page loads, so its load event never comes
  await page.goto("v1/", { waitUntil: "commit" });
  await request;
  await expect(page.locator("canvas")).toHaveCount(0);
});
