import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import localRules from "./eslint-rules/no-case-collision.js";

const PURE_MODULE_MESSAGE =
  "pure modules must not depend on rendering or React (see eslint.config.js)";

export default defineConfig([
  globalIgnores([
    "dist",
    "coverage",
    "test-results",
    "playwright-report",
    "blob-report",
  ]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs["recommended-latest"],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: { local: localRules },
    rules: { "local/no-case-collision": "error" },
  },
  {
    // pure modules (lowercase file names) must not depend on rendering or React
    files: [
      "src/engine/**/*.ts",
      "src/population/**/*.ts",
      "src/game/**/*.ts",
      "src/stats/**/*.ts",
      "src/view/walking/**/*.ts",
      "src/view/3d/*.ts",
      "src/view/ui/*.ts",
      "src/view/*.ts",
    ],
    ignores: [
      "src/view/**/[A-Z]*.ts",
      "src/view/3d/sceneSetup.ts",
      "src/view/3d/placeBuilding.ts",
      "src/view/devHooks.ts",
      "src/view/ui/i18n.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@babylonjs/*", "react", "react-*"],
              message: PURE_MODULE_MESSAGE,
            },
            {
              regex: "(^|/)[A-Z][^/]*$",
              caseSensitive: true,
              message: PURE_MODULE_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  // layer order: engine <- population <- game <- stats <- view
  // (a rule replaces the options of the pure-module rule, so its patterns are repeated)
  ...[
    ["engine", ["population", "game", "stats", "view"]],
    ["population", ["game", "stats", "view"]],
    ["game", ["stats", "view"]],
    ["stats", ["view"]],
  ].map(([layer, forbidden]) => ({
    files: [`src/${layer}/**/*.{ts,tsx}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@babylonjs/*", "react", "react-*"],
              message: PURE_MODULE_MESSAGE,
            },
            {
              regex: "(^|/)[A-Z][^/]*$",
              caseSensitive: true,
              message: PURE_MODULE_MESSAGE,
            },
            {
              regex: `(^|/)(${forbidden.join("|")})(/|$)`,
              message: `${layer}/ must not import ${forbidden.join("/, ")}/: layer order is engine <- population <- game <- stats <- view`,
            },
          ],
        },
      ],
    },
  })),
]);
