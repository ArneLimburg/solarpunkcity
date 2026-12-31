import earcut from "earcut";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./view/ui/i18n";
import "./view/ui/index.css";
import { App } from "./view/ui/App";
import { restoreSave } from "./stats/savedGame";
import { readSave } from "./view/saveStorage";

window.earcut = earcut;

// the game opens with the saved city; an unreadable save stays in the storage
// and a new city starts
const saved = readSave();
if (saved.status === "found") {
  restoreSave(saved.text);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
