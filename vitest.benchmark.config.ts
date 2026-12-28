import { defineConfig } from "vitest/config";

// The population benchmark (docs/performance.md); `npm test` does not run it:
// npx vitest run --config vitest.benchmark.config.ts
export default defineConfig({
  test: {
    include: ["test/stats/populationBenchmark.test.ts"],
    setupFiles: ["test/setup.ts"],
    environment: "node",
    reporters: ["verbose"],
    disableConsoleIntercept: true,
  },
});
