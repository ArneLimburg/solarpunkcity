import earcut from "earcut";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./view/ui/i18n";
import "./view/ui/index.css";
import { App } from "./view/ui/App";
import { OldVersionDialog } from "./view/ui/SaveDialog";
import { SAVE_VERSION, restoreSave } from "./stats/savedGame";
import {
  checkAvailability,
  decideOldVersion,
  decideStart,
  getFolderVersion,
  isNoticeClosed,
} from "./view/oldVersions";
import { claimOwnership, readSave } from "./view/saveStorage";

window.earcut = earcut;

const root = createRoot(document.getElementById("root")!);

// whether the folder of an old version is deployed (service worker scope or
// manifest of the folder)
async function checkOldVersion(version: number) {
  let scopes: string[] = [];
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    scopes = registrations.map(({ scope }) => scope);
  } catch {
    // no service workers: the manifest of the folder decides
  }
  return decideOldVersion(
    version,
    await checkAvailability(version, {
      origin: window.location.origin,
      scopes,
      fetchManifest: (url) => fetch(url, { cache: "no-store" }),
    }),
  );
}

// `checked`: the folder of the old version is not deployed, the unreadable
// save gets its dialog
function start(checked = false) {
  const saved = readSave();
  const text = saved.status === "found" ? saved.text : undefined;
  const folderVersion = getFolderVersion(window.location.pathname);
  const decision = decideStart(window.location.pathname, text, SAVE_VERSION);
  if (decision.action === "redirect") {
    window.location.replace(decision.path);
    return;
  }
  if (decision.action === "check" && !checked) {
    void showOldVersion(decision.version);
    return;
  }
  // the window opened last owns the save
  claimOwnership();

  // the game opens with the saved city; an unreadable save stays in the
  // storage until the player starts a new city (the dialog of `App`)
  const result = text === undefined ? undefined : restoreSave(text);
  const unreadable = result?.status === "unreadable" ? result : undefined;
  root.render(
    <StrictMode>
      <App
        unreadableSave={
          unreadable && {
            week: unreadable.week,
            population: unreadable.population,
          }
        }
        oldVersion={
          folderVersion !== undefined && !isNoticeClosed(folderVersion)
            ? folderVersion
            : undefined
        }
      />
    </StrictMode>,
  );
}

// a save of a lower version: its folder, the dialog for an unreadable save, or
// the dialog that asks to connect once (no game runs behind it)
async function showOldVersion(version: number) {
  const decision = await checkOldVersion(version);
  if (decision.action === "redirect") {
    window.location.replace(decision.path);
  } else if (decision.action === "run") {
    start(true);
  } else {
    root.render(
      <StrictMode>
        <OldVersionDialog
          onRetry={async () => {
            const again = await checkOldVersion(version);
            if (again.action === "redirect") {
              window.location.replace(again.path);
            }
          }}
        />
      </StrictMode>,
    );
  }
}

start();
