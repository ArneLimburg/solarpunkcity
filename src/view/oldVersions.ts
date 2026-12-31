// Old versions of the game (pure): a city saved with a lower SAVE_VERSION `n`
// goes on in the old version deployed under /solarpunkcity/v<n>/. The
// deployment uses this file to recognize versions that can run in a folder.

export const ROOT_PATH = "/solarpunkcity/";

// the folder of an old version
export function getFolderPath(version: number): string {
  return `${ROOT_PATH}v${version}/`;
}

// the version whose folder the page runs in; undefined in the current version
export function getFolderVersion(pathname: string): number | undefined {
  const match = /^\/solarpunkcity\/v(\d+)\//.exec(pathname);
  return match ? Number(match[1]) : undefined;
}

// the version in the header of a save text; undefined if the text is no save
export function getSaveVersion(text: string): number | undefined {
  try {
    const { version } = JSON.parse(text);
    return Number.isInteger(version) ? version : undefined;
  } catch {
    return undefined;
  }
}

export type StartDecision =
  // start the game (an unreadable save gets the dialog of the game)
  | { action: "run" }
  // replace the page
  | { action: "redirect"; path: string }
  // a lower version: find out whether its folder is available
  | { action: "check"; version: number };

// What the page does at the start. `saveText` is undefined without a save.
export function decideStart(
  pathname: string,
  saveText: string | undefined,
  saveVersion: number,
): StartDecision {
  const version = saveText === undefined ? undefined : getSaveVersion(saveText);
  if (getFolderVersion(pathname) !== undefined) {
    // an old version runs only its own city
    return version === saveVersion
      ? { action: "run" }
      : { action: "redirect", path: ROOT_PATH };
  }
  return version !== undefined && version >= 1 && version < saveVersion
    ? { action: "check", version }
    : { action: "run" };
}

export type Availability = "available" | "missing" | "unknown";

export type OldVersionDecision =
  | { action: "redirect"; path: string }
  | { action: "run" }
  // not checkable: the dialog asks to connect once
  | { action: "offline"; version: number };

// what the page does once it knows whether the old version is deployed
export function decideOldVersion(
  version: number,
  availability: Availability,
): OldVersionDecision {
  if (availability === "available") {
    return { action: "redirect", path: getFolderPath(version) };
  }
  return availability === "missing"
    ? { action: "run" }
    : { action: "offline", version };
}

// the scopes of service worker registrations
export function getScopes(registrations: readonly { scope: string }[]) {
  return registrations.map(({ scope }) => scope);
}

export type CheckDeps = {
  // the origin of the page, e.g. https://example.org
  origin: string;
  // the scopes of the service worker registrations
  scopes: string[];
  fetchManifest: (url: string) => Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<unknown>;
  }>;
};

// A service worker registration with exactly the scope of the folder means
// available (works offline). Otherwise the manifest of the folder: valid JSON
// is available, 404 or no JSON (the fallback page of a server) is not
// deployed, a network or server error cannot be checked.
export async function checkAvailability(
  version: number,
  { origin, scopes, fetchManifest }: CheckDeps,
): Promise<Availability> {
  const folder = getFolderPath(version);
  if (scopes.includes(`${origin}${folder}`)) return "available";
  try {
    const response = await fetchManifest(`${folder}manifest.webmanifest`);
    if (response.status === 404) return "missing";
    if (!response.ok) return "unknown";
    try {
      const manifest = await response.json();
      return typeof manifest === "object" && manifest !== null
        ? "available"
        : "missing";
    } catch {
      return "missing";
    }
  } catch {
    return "unknown";
  }
}

export type OldVersionEnv = Omit<CheckDeps, "scopes"> & {
  getRegistrations: () => Promise<readonly { scope: string }[]>;
};

// whether the folder of an old version is deployed (service worker scope or
// manifest of the folder)
export async function checkOldVersion(
  version: number,
  { getRegistrations, ...deps }: OldVersionEnv,
): Promise<OldVersionDecision> {
  let scopes: string[] = [];
  try {
    scopes = getScopes(await getRegistrations());
  } catch {
    // no service workers: the manifest of the folder decides
  }
  return decideOldVersion(
    version,
    await checkAvailability(version, { ...deps, scopes }),
  );
}

// the notice of an old version, closed for good (per version)
export const noticeKey = (version: number) =>
  `solarpunkcity.oldVersionNotice.v${version}`;

export function isNoticeClosed(version: number): boolean {
  try {
    return window.localStorage.getItem(noticeKey(version)) !== null;
  } catch {
    return false;
  }
}

export function closeNotice(version: number): void {
  try {
    window.localStorage.setItem(noticeKey(version), "1");
  } catch {
    // the notice comes back after a reload
  }
}
