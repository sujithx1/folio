import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests. They use the Chrome already installed on the machine (no browser download)
 * and expect both dev servers running: `bun run dev` here and in backend.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: false,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5180",
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure",
  },
});
