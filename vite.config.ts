import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// the deployment builds old versions into folders: BASE_PATH=/solarpunkcity/v2/
const base = process.env.BASE_PATH ?? "/solarpunkcity/";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // a new version waits until all windows are closed; nothing sends
      // SKIP_WAITING and nothing reloads the page, the game is not saved
      registerType: "prompt",
      injectRegister: "script-defer",
      manifest: false,
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,webmanifest}"],
        globIgnores: ["**/logo.png"],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        // the folders of the old versions (<base>v<n>/) have their own
        // service workers: no fallback to this page, and no deleting of
        // their caches (Workbox compares the scope with `includes`)
        navigateFallbackDenylist: [
          new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}v\\d+/`),
        ],
        cleanupOutdatedCaches: false,
      },
    }),
  ],
  base,
  test: {
    include: ["test/**/*.test.ts"],
    // run by vitest.benchmark.config.ts
    exclude: [
      ...configDefaults.exclude,
      "test/stats/populationBenchmark.test.ts",
    ],
    setupFiles: ["test/setup.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.d.ts"],
      reportsDirectory: "coverage",
      thresholds: { 100: true },
    },
  },
});
