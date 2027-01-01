import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { installClockWithNativeFrames, openDropdown } from "./helpers";

// the save survives the reload within a test
test.use({ clearSave: false });

const SAVE_KEY = "solarpunkcity.save";

const apartment = { q: -6, r: 4 };
const site = { q: -6, r: 8 };
const pylons = [
  { q: -10, r: 0 },
  { q: -5, r: 0 },
];
const sportsField = { q: 10, r: 6 };
const tiles = [apartment, site, ...pylons, sportsField];

async function start(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
}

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

test("a saved city opens with its week, buildings and cables", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // the weekly tick runs only when the test says so
  await installClockWithNativeFrames(page);
  await start(page);
  await page.evaluate(
    ([a, s, p, field]) => {
      const hooks = window.__solarpunk!;
      hooks.addResources({ wood: 500, planks: 500 });
      hooks.addConstructionSite("AppartmentBuilding", a);
      hooks.finishConstruction();
      p.forEach((coords) => hooks.addPylon(coords));
      hooks.addSportsField(field);
      // the hooks above finish every site, so this one comes last
      hooks.addConstructionSite("AppartmentBuilding", s);
    },
    [apartment, site, pylons, sportsField] as const,
  );
  await expect.poll(() => report(page)).toMatchObject({ cables: 1 });
  const before = await report(page);
  expect(before.types).toEqual([
    "AppartmentBuilding",
    "AppartmentBuilding",
    "Pylon",
    "Pylon",
    "SportsField",
  ]);
  expect(before.sites).toEqual([false, true, false, false, false]);

  // the game runs on for a few weeks, then it is saved
  await page.clock.runFor(3000);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getHudState().week))
    .toBeGreaterThan(1);
  const { week, saved, population, resources, history } = await page.evaluate(
    () => {
      const hooks = window.__solarpunk!;
      return {
        saved: hooks.saveGame(),
        week: hooks.getHudState().week,
        population: hooks.getResidentIds().length,
        resources: hooks.getResources(),
        history: hooks.getStatistics().history,
      };
    },
  );
  expect(saved).toBe(true);
  expect(
    await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY),
  ).toContain('"version":3');

  await start(page);
  // the rules continue from the saved week
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getHudState().week))
    .toBe(week);
  await expect(await openDropdown(page, "date")).toContainText(
    `Week ${week} since founding`,
  );
  await expect.poll(() => report(page)).toEqual(before);

  // population and resources continue from the save (the clock is paused)
  await expect
    .poll(() =>
      page.evaluate(() => window.__solarpunk!.getResidentIds().length),
    )
    .toBe(population);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getResources()))
    .toEqual(resources);

  // the statistics keep their history: no second or changed point of week 0
  expect(history[0].week).toBe(0);
  await expect
    .poll(() =>
      page.evaluate(() => window.__solarpunk!.getStatistics().history),
    )
    .toEqual(history);
  expect(errors).toEqual([]);
});

test("a saved city with one board expansion opens with the larger board", async ({
  page,
}) => {
  await start(page);
  const grown = await page.evaluate(() => window.__solarpunk!.expandBoard());
  expect(await page.evaluate(() => window.__solarpunk!.saveGame())).toBe(true);
  await start(page);
  expect(
    await page.evaluate(() => window.__solarpunk!.getBoardBounds()),
  ).toEqual(grown);
  expect(grown.qMax).toBeGreaterThan(30);
});

const savedText = (page: Page) =>
  page.evaluate((k) => localStorage.getItem(k), SAVE_KEY);
const savedWeek = async (page: Page) => {
  const text = await savedText(page);
  return text === null ? undefined : (JSON.parse(text).week as number);
};
const hudWeek = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getHudState().week);

// puts a save into the storage before the game of the first document starts;
// planted from the page itself, the page that is left would save over it
const plantSave = (page: Page, text: string) =>
  page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("planted") === null) {
        sessionStorage.setItem("planted", "1");
        localStorage.setItem(key, value);
      }
    },
    [SAVE_KEY, text],
  );

// true if nothing covers the element and it lies inside the viewport
const isReachable = (element: Element) => {
  const rect = element.getBoundingClientRect();
  const top = document.elementFromPoint(
    rect.x + rect.width / 2,
    rect.y + rect.height / 2,
  );
  return (
    element.contains(top) &&
    rect.left >= 0 &&
    rect.right <= window.innerWidth &&
    rect.bottom <= window.innerHeight
  );
};

test("a save of another version shows the dialog and the button starts a new city", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  const other = JSON.stringify({
    version: 999,
    week: 42,
    population: 7,
    savedAt: 0,
    game: {},
  });
  await plantSave(page, other);
  await start(page);
  const dialog = page.getByTestId("save-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("save-dialog-week")).toContainText("42");
  await expect(page.getByTestId("save-dialog-population")).toContainText("7");
  // Escape does not close it: the only way on is the button (a click first,
  // because the browser fires "cancel" only after a user activation)
  await page.getByTestId("save-dialog-population").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  // the weeks do not run while the dialog is open
  await page.clock.runFor(5000);
  expect(await hudWeek(page)).toBe(0);
  // the old save stays, even when the page is hidden
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await savedText(page)).toBe(other);

  await page.getByTestId("save-dialog-new").click();
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(dialog).toHaveCount(0);
  expect(await savedText(page)).toBeNull();
  expect(await hudWeek(page)).toBe(0);
});

test("the new city button removes the save and asks for a reload", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  const other = JSON.stringify({ version: 999, week: 42, population: 7 });
  await plantSave(page, other);
  // the page vetoes the reload, so that it (and its coverage) stays alive
  await page.addInitScript(() => {
    window.addEventListener("beforeunload", (event) => {
      event.preventDefault();
      event.returnValue = "";
    });
  });
  let prompts = 0;
  page.on("dialog", (dialog) => {
    prompts += 1;
    void dialog.dismiss();
  });
  await start(page);
  await expect(page.getByTestId("save-dialog")).toBeVisible();
  // a click is the user activation that the prompt needs
  await page.getByTestId("save-dialog-new").click();
  await expect.poll(() => prompts).toBe(1);
  expect(await savedText(page)).toBeNull();
  // the veto ended the reload; hiding the page does not write the old city
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await savedText(page)).toBeNull();
});

test("the game saves after 10 weeks and a reload keeps the week", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await start(page);
  expect(await savedText(page)).toBeNull();
  await page.clock.runFor(11000);
  await expect.poll(() => hudWeek(page)).toBeGreaterThanOrEqual(10);
  await expect.poll(() => savedWeek(page)).toBeGreaterThanOrEqual(10);
  const week = (await savedWeek(page))!;
  await start(page);
  await expect.poll(() => hudWeek(page)).toBeGreaterThanOrEqual(week);
});

test("a building placed directly before a reload is still there", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await start(page);
  await page.evaluate((coords) => {
    const hooks = window.__solarpunk!;
    hooks.addResources({ wood: 500, planks: 500 });
    hooks.addConstructionSite("AppartmentBuilding", coords);
  }, apartment);
  expect(await savedText(page)).toBeNull();
  // the reload hides the page, which saves the city
  await start(page);
  expect(
    await page.evaluate(
      (coords) => window.__solarpunk!.getBuildingType(coords),
      apartment,
    ),
  ).toBe("AppartmentBuilding");
});

test("hiding the page saves the city, showing it does not", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await start(page);
  const setVisibility = (state: string) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await setVisibility("visible");
  expect(await savedText(page)).toBeNull();
  await setVisibility("hidden");
  expect(await savedText(page)).not.toBeNull();
});

test("the dialog fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await installClockWithNativeFrames(page);
  await plantSave(
    page,
    JSON.stringify({ version: 999, week: 123456, population: 98765 }),
  );
  await start(page);
  const button = page.getByTestId("save-dialog-new");
  await expect(button).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(await button.evaluate(isReachable)).toBe(true);
});

test("when saving fails the notice appears once and the weeks go on", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException(
        "The quota has been exceeded.",
        "QuotaExceededError",
      );
    };
  });
  await installClockWithNativeFrames(page);
  await start(page);
  const notice = page.getByTestId("save-notice");
  await expect(notice).toHaveCount(0);
  await page.clock.runFor(11000);
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Your city could not be saved.");
  await expect(page.getByTestId("save-notice-reason")).toContainText("quota");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const close = page.getByTestId("save-notice-close");
  expect(await close.evaluate(isReachable)).toBe(true);
  await close.click();
  await expect(notice).toHaveCount(0);
  // the game keeps trying, the notice does not come back
  const week = await hudWeek(page);
  await page.clock.runFor(11000);
  await expect.poll(() => hudWeek(page)).toBeGreaterThan(week + 5);
  await expect(notice).toHaveCount(0);
});

test("a broken text under the key opens a new city behind a dialog", async ({
  page,
}) => {
  await plantSave(page, "{broken");
  await start(page);
  await expect(page.getByTestId("save-dialog")).toBeVisible();
  // the cancel event is refused (dispatched directly, so that the test does
  // not depend on the browser firing it; this test does not reload, so its
  // coverage is kept)
  expect(
    await page.getByTestId("save-dialog").evaluate((element) => {
      const event = new Event("cancel", { cancelable: true });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    }),
  ).toBe(true);
  await expect(page.getByTestId("save-dialog-week")).toHaveCount(0);
  expect(
    await page.evaluate(() => window.__solarpunk!.getBoardBounds()),
  ).toEqual({ qMin: -30, qMax: 30, sMin: -30, sMax: 30 });
  expect(
    await page.evaluate(() =>
      window.__solarpunk!.getBuildingType({ q: 0, r: 0 }),
    ),
  ).toBe("SettlersCamp");
  // the unreadable save stays in the storage
  expect(await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY)).toBe(
    "{broken",
  );
});

const residents = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getResidentIds().length);

test("a new city needs a confirmation and starts in week 0", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await installClockWithNativeFrames(page);
  await page.addInitScript(() => {
    window.addEventListener("beforeunload", (event) => {
      event.preventDefault();
      event.returnValue = "";
    });
  });
  let prompts = 0;
  page.on("dialog", (prompt) => {
    prompts += 1;
    void prompt.dismiss();
  });
  await start(page);
  await page.clock.runFor(3000);
  await expect.poll(() => hudWeek(page)).toBeGreaterThan(1);
  const week = await hudWeek(page);
  await page.getByTestId("satisfaction-badge").click();
  await page.getByTestId("new-city").click();
  const dialog = page.getByTestId("new-city-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("new-city-dialog-text")).toContainText(
    "will be deleted for good",
  );
  await expect(page.getByTestId("new-city-dialog-cancel")).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(
    await page.getByTestId("new-city-dialog-confirm").evaluate(isReachable),
  ).toBe(true);
  expect(
    await page.getByTestId("new-city-dialog-cancel").evaluate(isReachable),
  ).toBe(true);
  // Escape cancels, as does the button; nothing changes
  await page.getByTestId("new-city-dialog-text").click();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("new-city").click();
  await page.getByTestId("new-city-dialog-cancel").click();
  await expect(dialog).toHaveCount(0);
  expect(await hudWeek(page)).toBeGreaterThanOrEqual(week);

  // the confirmation removes the save and reloads (vetoed here, so that the
  // coverage of this page is not lost with the reload)
  await page.getByTestId("new-city").click();
  await page.getByTestId("new-city-dialog-confirm").click();
  await expect.poll(() => prompts).toBe(1);
  expect(await savedText(page)).toBeNull();
});

test("a confirmed new city starts in week 0 after the reload", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await start(page);
  await page.clock.runFor(3000);
  await expect.poll(() => hudWeek(page)).toBeGreaterThan(1);
  await page.getByTestId("satisfaction-badge").click();
  await page.getByTestId("new-city").click();
  await page.getByTestId("new-city-dialog-confirm").click();
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect.poll(() => hudWeek(page)).toBe(0);
  expect(await residents(page)).toBe(2);
  await start(page);
  expect(await hudWeek(page)).toBe(0);
  expect(await residents(page)).toBe(2);
});

test("an older window stops and takes the city back with a button", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await installClockWithNativeFrames(page);
  // the page vetoes the reload, so that its coverage is not lost
  await page.addInitScript(() => {
    window.addEventListener("beforeunload", (event) => {
      event.preventDefault();
      event.returnValue = "";
    });
  });
  let prompts = 0;
  page.on("dialog", (prompt) => {
    prompts += 1;
    void prompt.dismiss();
  });
  await start(page);
  const second = await context.newPage();
  await second.goto("./");
  await second.waitForFunction(() => window.__solarpunk !== undefined);
  const dialog = page.getByTestId("other-window-dialog");
  await expect(dialog).toBeVisible();
  // two running games slow each other down; the rest needs only this page
  await second.close();
  await page.bringToFront();
  await expect(dialog).toContainText("Your city is open in another window.");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const button = page.getByTestId("other-window-continue");
  expect(await button.evaluate(isReachable)).toBe(true);
  // Escape does not close it; the weeks stop and the old window does not save
  await dialog.click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.clock.runFor(3000);
  expect(await hudWeek(page)).toBe(0);
  // (closing the other window saved its city)
  const theirs = await savedText(page);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await savedText(page)).toBe(theirs);

  await button.click();
  await expect.poll(() => prompts).toBe(1);
});

test("the window that continues owns the save again after the reload", async ({
  page,
  context,
}) => {
  await installClockWithNativeFrames(page);
  await start(page);
  const second = await context.newPage();
  await second.goto("./");
  await second.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("other-window-dialog")).toBeVisible();
  await second.close();
  await page.bringToFront();
  await page.getByTestId("other-window-continue").click();
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("other-window-dialog")).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem("solarpunkcity.owner")),
  ).not.toBeNull();
});

test("a window that lost the ownership does not save at the next save week", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await start(page);
  // a storage event of the own page does not exist, so the check before the
  // save has to notice the new owner
  await page.evaluate(() =>
    localStorage.setItem("solarpunkcity.owner", "someone-else"),
  );
  await page.clock.runFor(11000);
  await expect(page.getByTestId("other-window-dialog")).toBeVisible();
  expect(await savedText(page)).toBeNull();
});

async function openStatistics(page: Page) {
  await page.getByTestId("satisfaction-badge").click();
  await expect(page.getByTestId("export-city")).toBeVisible();
}

test("Export city downloads the city and its text opens the same city", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await start(page);
  await page.evaluate(
    ([a]) => {
      const hooks = window.__solarpunk!;
      hooks.addResources({ wood: 500, planks: 500 });
      hooks.addConstructionSite("AppartmentBuilding", a);
      hooks.finishConstruction();
    },
    [apartment] as const,
  );
  await page.clock.runFor(3000);
  await expect.poll(() => hudWeek(page)).toBeGreaterThan(1);
  await openStatistics(page);
  const before = await report(page);
  const downloading = page.waitForEvent("download");
  await page.getByTestId("export-city").click();
  const download = await downloading;
  const match = /^solarpunkcity-week-(\d+)\.txt$/.exec(
    download.suggestedFilename(),
  );
  expect(match).not.toBeNull();
  const { readFileSync } = await import("node:fs");
  const text = readFileSync((await download.path())!, "utf8");
  expect(JSON.parse(text).week).toBe(Number(match![1]));
  // exporting stores nothing
  expect(await savedText(page)).toBeNull();

  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [SAVE_KEY, text],
  );
  await start(page);
  await expect
    .poll(() => hudWeek(page))
    .toBeGreaterThanOrEqual(Number(match![1]));
  await expect.poll(() => report(page)).toEqual(before);
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("Export city shares one file and downloads nothing", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const shared: { name: string; type: string }[][] = [];
      (window as unknown as { shared: typeof shared }).shared = shared;
      navigator.canShare = () => true;
      navigator.share = (data) => {
        shared.push(
          (data?.files ?? []).map((f) => ({ name: f.name, type: f.type })),
        );
        return Promise.resolve();
      };
      const matchMedia = window.matchMedia.bind(window);
      window.matchMedia = (query: string) =>
        query === "(pointer: coarse)"
          ? ({ ...matchMedia(query), matches: true } as MediaQueryList)
          : matchMedia(query);
    });
    let downloads = 0;
    page.on("download", () => (downloads += 1));
    await installClockWithNativeFrames(page);
    await start(page);
    await openStatistics(page);
    await page.getByTestId("export-city").click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { shared: unknown[] }).shared,
        ),
      )
      .toEqual([[{ name: "solarpunkcity-week-0.txt", type: "text/plain" }]]);
    expect(downloads).toBe(0);
  });
});

test("a failing export shows a notice with the reason that can be closed", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const stringify = JSON.stringify;
    JSON.stringify = (value: unknown, ...rest: never[]) => {
      if (
        (window as unknown as { breakSave?: boolean }).breakSave &&
        value &&
        typeof value === "object" &&
        "savedAt" in value
      ) {
        throw new Error("cannot write the city");
      }
      return stringify(value, ...rest);
    };
  });
  await installClockWithNativeFrames(page);
  await start(page);
  await openStatistics(page);
  await page.evaluate(() => {
    (window as unknown as { breakSave: boolean }).breakSave = true;
  });
  await page.getByTestId("export-city").click();
  const notice = page.getByTestId("export-notice");
  await expect(notice).toContainText("Your city could not be exported.");
  await expect(page.getByTestId("export-notice-reason")).toContainText(
    "cannot write the city",
  );
  await page.getByTestId("export-notice-close").click();
  await expect(notice).toHaveCount(0);
});

for (const [locale, label] of [
  ["en-US", "Export city"],
  ["de-DE", "Stadt exportieren"],
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test("both buttons fit a phone screen", async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 640 });
      await installClockWithNativeFrames(page);
      await start(page);
      await openStatistics(page);
      await expect(page.getByTestId("export-city")).toHaveText(label);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      for (const id of ["export-city", "new-city"]) {
        expect(await page.getByTestId(id).evaluate(isReachable)).toBe(true);
      }
    });
  });
}
