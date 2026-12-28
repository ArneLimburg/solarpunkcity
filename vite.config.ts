import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
