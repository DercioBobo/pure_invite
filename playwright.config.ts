import { defineConfig } from "@playwright/test";

// Uses the Chrome already installed on this machine (no browser download).
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  use: { baseURL: "http://localhost:3100", channel: "chrome", viewport: { width: 1400, height: 900 } },
  webServer: { command: "npm run build && npx next start -p 3100", url: "http://localhost:3100", timeout: 300_000, reuseExistingServer: true },
});
