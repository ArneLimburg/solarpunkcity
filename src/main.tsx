import earcut from "earcut";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./view/ui/i18n";
import "./view/ui/index.css";
import { App } from "./view/ui/App";
import { restoreSave } from "./stats/savedGame";
import { claimOwnership, readSave } from "./view/saveStorage";

window.earcut = earcut;

// the window opened last owns the save
claimOwnership();

// the game opens with the saved city; an unreadable save stays in the storage
// until the player starts a new city (the dialog of `App`)
const saved = readSave();
const result = saved.status === "found" ? restoreSave(saved.text) : undefined;
const unreadable = result?.status === "unreadable" ? result : undefined;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App
      unreadableSave={
        unreadable && {
          week: unreadable.week,
          population: unreadable.population,
        }
      }
    />
  </StrictMode>,
);
