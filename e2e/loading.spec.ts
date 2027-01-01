import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { installClockWithNativeFrames } from "./helpers";

// the saves survive the reloads within a test; the tests open the game
// themselves, the loading screen is what they look at
test.use({ clearSave: false, unlockAll: false });

const SAVE_KEY = "solarpunkcity.save";

const apartment = { q: -6, r: 4 };
const site = { q: -6, r: 8 };
const pylons = [
  { q: -10, r: 0 },
  { q: -5, r: 0 },
];
const tiles = [apartment, site, ...pylons];

type Seen = {
  values: number[];
  texts: string[];
  // the dialog and the loading screen were in the page together
  overlap: boolean;
};

declare global {
  interface Window {
    __seen?: Seen;
    __releaseLoading?: () => void;
  }
}

// records what the loading screen shows from the first moment of a page, and
// with `hold` in the session storage keeps back the first pause of loading (the
// bar stands at 20 %) until `__releaseLoading` is called
const recordLoading = (page: Page) =>
  page.addInitScript(() => {
    const seen: Seen = { values: [], texts: [], overlap: false };
    window.__seen = seen;
    // the pause between two slices of loading is a message with this text
    const post = MessagePort.prototype.postMessage;
    const held: (() => void)[] = [];
    let holding = sessionStorage.getItem("hold") === "1";
    MessagePort.prototype.postMessage = function (...args: unknown[]) {
      if (holding && args[0] === "loading-pause") {
        held.push(() => post.apply(this, args as never));
        return;
      }
      post.apply(this, args as never);
    };
    window.__releaseLoading = () => {
      holding = false;
      held.splice(0).forEach((send) => send());
    };
    new MutationObserver(() => {
      const bar = document.querySelector('[data-testid="loading-bar"]');
      const text = document.querySelector('[data-testid="loading-text"]');
      if (bar) {
        seen.values.push(Number(bar.getAttribute("aria-valuenow")));
      }
      if (text && seen.texts.at(-1) !== text.textContent) {
        seen.texts.push(text.textContent ?? "");
      }
      if (bar && document.querySelector('[data-testid="save-dialog"]')) {
        seen.overlap = true;
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  });

const ready = (page: Page) =>
  page.waitForFunction(() => window.__solarpunk !== undefined);
const seenOf = (page: Page) => page.evaluate(() => window.__seen!);
const hold = (page: Page, value: boolean) =>
  page.evaluate((on) => sessionStorage.setItem("hold", on ? "1" : "0"), value);

// what the dev hooks report about the buildings
const report = (page: Page) =>
  page.evaluate((coordinates) => {
    const hooks = window.__solarpunk!;
    return {
      models: coordinates.map((c) => hooks.getModelCount(c)),
      types: coordinates.map((c) => hooks.getBuildingType(c)),
      sites: coordinates.map((c) => hooks.isUnderConstruction(c)),
      cables: hooks.getCableStats().cables,
    };
  }, tiles);

// plays a city with buildings, a construction site and cables for a few weeks
// and saves it; returns the week and what the map shows
async function saveCity(page: Page) {
  await installClockWithNativeFrames(page);
  await recordLoading(page);
  await page.goto("./");
  await ready(page);
  await page.evaluate(
    ([a, s, p]) => {
      const hooks = window.__solarpunk!;
      hooks.addResources({ wood: 500, planks: 500 });
      hooks.addConstructionSite("AppartmentBuilding", a);
      hooks.finishConstruction();
      p.forEach((coords) => hooks.addPylon(coords));
      hooks.addConstructionSite("AppartmentBuilding", s);
    },
    [apartment, site, pylons] as const,
  );
  await expect.poll(() => report(page)).toMatchObject({ cables: 1 });
  await page.clock.runFor(3000);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getHudState().week))
    .toBeGreaterThan(1);
  const before = await report(page);
  const week = await page.evaluate(
    () => window.__solarpunk!.getHudState().week,
  );
  expect(await page.evaluate(() => window.__solarpunk!.saveGame())).toBe(true);
  return { before, week };
}

const loadingScreen = (page: Page) => page.getByTestId("loading-screen");

test("index.html holds the loading screen before any script has run", async ({
  request,
}) => {
  const html = await (await request.get("./")).text();
  expect(html).toContain('id="root"');
  expect(html.indexOf("loading-screen-static")).toBeGreaterThan(
    html.indexOf('id="root"'),
  );
  expect(
    html.indexOf("Solar Punk City", html.indexOf("<body")),
  ).toBeGreaterThan(0);
  expect(html).toContain("#336b2e");
});

test("a saved city opens behind a loading screen whose bar rises", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { before } = await saveCity(page);

  await page.goto("./");
  await ready(page);
  await expect(loadingScreen(page)).toHaveCount(0);
  const seen = await seenOf(page);
  expect(seen.texts[0]).toBe("Loading your city …");
  // the bar never falls and passes at least one value between 0 and 100
  expect(seen.values.length).toBeGreaterThan(1);
  expect([...seen.values].sort((a, b) => a - b)).toEqual(seen.values);
  expect(
    seen.values.some((value) => value > 0 && value < 100),
    JSON.stringify(seen.values),
  ).toBe(true);
  // the city is complete when the screen is gone
  expect(await report(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test("the week does not advance while the loading screen is shown", async ({
  page,
}) => {
  const { week } = await saveCity(page);
  await hold(page, true);
  await page.goto("./");

  const screen = loadingScreen(page);
  await expect(screen).toBeVisible();
  const bar = page.getByTestId("loading-bar");
  await expect(bar).toHaveAttribute("role", "progressbar");
  await expect(bar).toHaveAttribute("aria-valuemin", "0");
  await expect(bar).toHaveAttribute("aria-valuemax", "100");
  await expect(bar).toHaveAttribute("aria-label", "Loading your city …");
  // the scene is set up, the buildings are not placed yet
  await expect(bar).toHaveAttribute("aria-valuenow", "20");
  expect(await page.evaluate(() => window.__solarpunk)).toBeUndefined();
  // three weeks would pass on the clock
  await page.clock.runFor(3000);
  await expect(screen).toBeVisible();

  await page.evaluate(() => window.__releaseLoading!());
  await ready(page);
  await expect(screen).toHaveCount(0);
  expect(
    await page.evaluate(() => window.__solarpunk!.getHudState().week),
  ).toBe(week);
  await hold(page, false);
});

test("a start without a save shows the loading screen and then the map", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await recordLoading(page);
  await page.goto("./");
  await ready(page);
  await expect(loadingScreen(page)).toHaveCount(0);
  const seen = await seenOf(page);
  expect(seen.texts[0]).toBe("Preparing the map …");
  expect(seen.values.at(-1)).toBeGreaterThanOrEqual(95);
  expect(
    await page.evaluate(() =>
      window.__solarpunk!.getBuildingType({ q: 0, r: 0 }),
    ),
  ).toBe("SettlersCamp");
});

test("an unreadable save opens its dialog after the loading screen", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await page.addInitScript(
    ([key]) => {
      if (sessionStorage.getItem("planted") === null) {
        sessionStorage.setItem("planted", "1");
        localStorage.setItem(key, "{broken");
      }
      window.addEventListener("beforeunload", (event) => {
        event.preventDefault();
        event.returnValue = "";
      });
    },
    [SAVE_KEY],
  );
  let prompts = 0;
  page.on("dialog", (prompt) => {
    prompts += 1;
    void prompt.dismiss();
  });
  await recordLoading(page);
  await page.goto("./");
  const dialog = page.getByTestId("save-dialog");
  await expect(dialog).toBeVisible();
  await expect(loadingScreen(page)).toHaveCount(0);
  expect((await seenOf(page)).overlap).toBe(false);
  await page.getByTestId("save-dialog-new").click();
  await expect.poll(() => prompts).toBe(1);
});

for (const locale of ["en-US", "de-DE"]) {
  test.describe(`the loading screen in ${locale}`, () => {
    test.use({ locale });
    for (const size of [
      { width: 360, height: 640 },
      { width: 640, height: 360 },
    ]) {
      test(`fits ${size.width} x ${size.height} without scrolling`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        await installClockWithNativeFrames(page);
        await recordLoading(page);
        await page.goto("./");
        await hold(page, true);
        await page.reload();
        await expect(loadingScreen(page)).toBeVisible();
        await expect(page.getByTestId("loading-text")).toHaveText(
          // the reload saved the city of the first load
          locale === "en-US"
            ? "Loading your city …"
            : "Deine Stadt wird geladen …",
        );
        const fits = await page.evaluate(() => {
          const inside = (element: Element) => {
            const rect = element.getBoundingClientRect();
            return (
              rect.left >= 0 &&
              rect.top >= 0 &&
              rect.right <= window.innerWidth &&
              rect.bottom <= window.innerHeight
            );
          };
          const screen = document.querySelector(
            '[data-testid="loading-screen"]',
          )!;
          return {
            noScroll:
              document.documentElement.scrollWidth <= window.innerWidth &&
              document.documentElement.scrollHeight <= window.innerHeight &&
              screen.scrollHeight <= screen.clientHeight &&
              screen.scrollWidth <= screen.clientWidth,
            children: Array.from(screen.children).map(inside),
          };
        });
        expect(fits).toEqual({ noScroll: true, children: [true, true, true] });
        await page.evaluate(() => window.__releaseLoading!());
        await hold(page, false);
      });
    }
  });
}
