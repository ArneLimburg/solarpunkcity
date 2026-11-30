import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import localRules from "./eslint-rules/no-case-collision.js";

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
    files: ["src/*.ts"],
    ignores: [
      "src/[A-Z]*.ts",
      "src/sceneSetup.ts",
      "src/placeBuilding.ts",
      "src/devHooks.ts",
      "src/i18n.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@babylonjs/*", "react", "react-*"],
              message:
                "pure modules must not depend on rendering or React (see eslint.config.js)",
            },
            {
              regex: "^\\./[A-Z]",
              caseSensitive: true,
              message:
                "pure modules must not depend on rendering or React (see eslint.config.js)",
            },
          ],
        },
      ],
    },
  },
]);
