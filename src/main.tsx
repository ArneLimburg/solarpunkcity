import earcut from "earcut";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./view/ui/i18n";
import "./view/ui/index.css";
import { App } from "./view/ui/App";

window.earcut = earcut;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
