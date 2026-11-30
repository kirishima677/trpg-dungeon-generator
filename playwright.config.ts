import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  reporter: "list",
  outputDir: "test-results",
  use: {
    baseURL: "http://127.0.0.1:4177",
    headless: true,
    viewport: { width: 1500, height: 1000 },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command:
        "npm run build && npm run preview -- --host 127.0.0.1 --port 4177 --strictPort",
      url: "http://127.0.0.1:4177",
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command:
        "npx vite build --config e2e/preview.vite.config.ts && npx vite preview --config e2e/preview.vite.config.ts --host 127.0.0.1 --port 4178 --strictPort",
      url: "http://127.0.0.1:4178/e2e/preview.html",
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});
