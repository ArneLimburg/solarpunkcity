import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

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
      },
    }),
  ],
  base: "/solarpunkcity/",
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
