import earcut from "earcut";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./view/ui/i18n";
import "./view/ui/index.css";
import { App } from "./view/ui/App";
import { ErrorBoundary } from "./view/ui/ErrorPage";
import { OldVersionDialog } from "./view/ui/SaveDialog";
import { SAVE_VERSION, restoreSave } from "./stats/savedGame";
import {
  checkOldVersion,
  decideStart,
  getFolderVersion,
  isNoticeClosed,
} from "./view/oldVersions";
import { claimOwnership, readSave } from "./view/saveStorage";

window.earcut = earcut;

const root = createRoot(document.getElementById("root")!);

const check = (version: number) =>
  checkOldVersion(version, {
    origin: window.location.origin,
    getRegistrations: () => navigator.serviceWorker.getRegistrations(),
    fetchManifest: (url) => fetch(url, { cache: "no-store" }),
  });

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
      <ErrorBoundary>
        <App
          savedCity={result?.status === "restored"}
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
      </ErrorBoundary>
    </StrictMode>,
  );
}

// a save of a lower version: its folder, the dialog for an unreadable save, or
// the dialog that asks to connect once (no game runs behind it)
async function showOldVersion(version: number) {
  const decision = await check(version);
  if (decision.action === "run") {
    start(true);
  } else if (!replacePage(decision)) {
    root.render(
      <StrictMode>
        <OldVersionDialog
          onRetry={async () => replacePage(await check(version))}
        />
      </StrictMode>,
    );
  }
}

// leaves the page if the decision is a redirect
function replacePage(decision: { action: string; path?: string }) {
  if (decision.action !== "redirect") return false;
  window.location.replace(decision.path!);
  return true;
}

start();
