import { afterEach, describe, expect, test, vi } from "vitest";
import {
  checkAvailability,
  checkOldVersion,
  closeNotice,
  decideOldVersion,
  decideStart,
  getFolderPath,
  getFolderVersion,
  getSaveVersion,
  getScopes,
  isNoticeClosed,
  noticeKey,
  type CheckDeps,
} from "../../src/view/oldVersions";

const CURRENT = "/solarpunkcity/";
const FOLDER = "/solarpunkcity/v2/";
const save = (version: unknown) => JSON.stringify({ version });

test("folder paths and versions", () => {
  expect(getFolderPath(3)).toBe("/solarpunkcity/v3/");
  expect(getFolderVersion("/solarpunkcity/v12/")).toBe(12);
  expect(getFolderVersion("/solarpunkcity/v12/index.html")).toBe(12);
  expect(getFolderVersion("/solarpunkcity/")).toBeUndefined();
  expect(getFolderVersion("/solarpunkcity/vx/")).toBeUndefined();
});

test("the scopes of service worker registrations", () => {
  expect(
    getScopes([{ scope: "https://a/x/" }, { scope: "https://a/y/" }]),
  ).toEqual(["https://a/x/", "https://a/y/"]);
});

describe("the decision for an old version of the page", () => {
  const fetchManifest = async () => ({
    ok: false,
    status: 404,
    json: async () => ({}),
  });
  const origin = "https://a";

  test("a service worker scope of the folder redirects", async () => {
    expect(
      await checkOldVersion(2, {
        origin,
        fetchManifest,
        getRegistrations: async () => [{ scope: `${origin}${FOLDER}` }],
      }),
    ).toEqual({ action: "redirect", path: FOLDER });
  });

  test("without service workers the manifest decides", async () => {
    expect(
      await checkOldVersion(2, {
        origin,
        fetchManifest,
        getRegistrations: async () => {
          throw new Error("no service workers");
        },
      }),
    ).toEqual({ action: "run" });
  });
});

test("the version of a save text", () => {
  expect(getSaveVersion(save(2))).toBe(2);
  expect(getSaveVersion(save("2"))).toBeUndefined();
  expect(getSaveVersion("{ broken")).toBeUndefined();
  expect(getSaveVersion("null")).toBeUndefined();
});

describe("start in the current version", () => {
  test("no save runs", () => {
    expect(decideStart(CURRENT, undefined, 3)).toEqual({ action: "run" });
  });
  test("a save of the current version runs", () => {
    expect(decideStart(CURRENT, save(3), 3)).toEqual({ action: "run" });
  });
  test("a lower version is checked", () => {
    expect(decideStart(CURRENT, save(2), 3)).toEqual({
      action: "check",
      version: 2,
    });
  });
  test("a higher version, a broken save and no version run", () => {
    expect(decideStart(CURRENT, save(4), 3)).toEqual({ action: "run" });
    expect(decideStart(CURRENT, "{ broken", 3)).toEqual({ action: "run" });
    expect(decideStart(CURRENT, save(0), 3)).toEqual({ action: "run" });
  });
});

describe("start in the folder of an old version", () => {
  test("its own save runs", () => {
    expect(decideStart(FOLDER, save(2), 2)).toEqual({ action: "run" });
  });
  test("no save, another version or a broken save lead to the current version", () => {
    const root = { action: "redirect", path: CURRENT };
    expect(decideStart(FOLDER, undefined, 2)).toEqual(root);
    expect(decideStart(FOLDER, save(3), 2)).toEqual(root);
    expect(decideStart(FOLDER, save(1), 2)).toEqual(root);
    expect(decideStart(FOLDER, "{ broken", 2)).toEqual(root);
  });
});

test("the decision on the availability of the old version", () => {
  expect(decideOldVersion(2, "available")).toEqual({
    action: "redirect",
    path: FOLDER,
  });
  expect(decideOldVersion(2, "missing")).toEqual({ action: "run" });
  expect(decideOldVersion(2, "unknown")).toEqual({
    action: "offline",
    version: 2,
  });
});

describe("the check of the old version", () => {
  const origin = "https://example.org";
  function deps(
    fetchManifest: CheckDeps["fetchManifest"],
    scopes: string[] = [],
  ) {
    return { origin, scopes, fetchManifest };
  }
  const answer = (status: number, json: () => Promise<unknown>) =>
    vi.fn(async () => ({ ok: status >= 200 && status < 300, status, json }));

  test("a service worker with the scope of the folder is available", async () => {
    const fetchManifest = answer(404, async () => ({}));
    expect(
      await checkAvailability(
        2,
        deps(fetchManifest, [`${origin}/solarpunkcity/`, `${origin}${FOLDER}`]),
      ),
    ).toBe("available");
    expect(fetchManifest).not.toHaveBeenCalled();
  });

  test("a scope of the current version does not count", async () => {
    const fetchManifest = answer(404, async () => ({}));
    expect(
      await checkAvailability(
        2,
        deps(fetchManifest, [`${origin}/solarpunkcity/`]),
      ),
    ).toBe("missing");
    expect(fetchManifest).toHaveBeenCalledWith(`${FOLDER}manifest.webmanifest`);
  });

  test("valid JSON is available", async () => {
    expect(
      await checkAvailability(
        2,
        deps(answer(200, async () => ({ name: "x" }))),
      ),
    ).toBe("available");
  });

  test("an HTML answer (fallback page) is not deployed", async () => {
    const html = async () => {
      throw new SyntaxError("Unexpected token <");
    };
    expect(await checkAvailability(2, deps(answer(200, html)))).toBe("missing");
  });

  test("JSON that is no manifest is not deployed", async () => {
    expect(
      await checkAvailability(2, deps(answer(200, async () => null))),
    ).toBe("missing");
  });

  test("404 is not deployed", async () => {
    expect(
      await checkAvailability(2, deps(answer(404, async () => ({})))),
    ).toBe("missing");
  });

  test("a server error or no network cannot be checked", async () => {
    expect(
      await checkAvailability(2, deps(answer(503, async () => ({})))),
    ).toBe("unknown");
    const offline = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await checkAvailability(2, deps(offline))).toBe("unknown");
  });
});

describe("the notice of an old version", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("is closed for one version", () => {
    const items = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => items.set(key, value),
      },
    });
    expect(isNoticeClosed(2)).toBe(false);
    closeNotice(2);
    expect(items.has(noticeKey(2))).toBe(true);
    expect(isNoticeClosed(2)).toBe(true);
    expect(isNoticeClosed(3)).toBe(false);
  });

  test("a blocked storage keeps the notice", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("window", {
      localStorage: { getItem: blocked, setItem: blocked },
    });
    expect(isNoticeClosed(2)).toBe(false);
    expect(() => closeNotice(2)).not.toThrow();
  });
});
