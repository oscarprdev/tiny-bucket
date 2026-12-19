import { defineConfig, devices } from "@playwright/test";

import { E2E_PASSWORD, E2E_PROXY_KEY as PROXY_KEY } from "./e2e/env";

/*
 * End-to-end tests run the production build against an in-memory fake of the
 * my-r2-bucket proxy (e2e/fake-proxy.ts), so they need no R2 account.
 */

const isCI = Boolean(process.env.CI);
const PROXY_PORT = 8787;
const APP_PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  // Tests share one fake bucket, so they run one at a time.
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node e2e/fake-proxy.ts",
      url: `http://127.0.0.1:${PROXY_PORT}/healthz`,
      env: { PORT: String(PROXY_PORT), FAKE_PROXY_KEY: PROXY_KEY },
      reuseExistingServer: !isCI,
    },
    {
      command: `pnpm build && pnpm start --port ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}/login`,
      env: {
        R2_PROXY_URL: `http://127.0.0.1:${PROXY_PORT}`,
        R2_PROXY_API_KEY: PROXY_KEY,
        APP_PASSWORD: E2E_PASSWORD,
        SESSION_SECRET: "e2e-session-secret-that-is-long-enough",
        NEXT_TELEMETRY_DISABLED: "1",
      },
      timeout: 300_000,
      reuseExistingServer: !isCI,
    },
  ],
});
