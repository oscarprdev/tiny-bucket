import { defineConfig, devices } from "@playwright/test";

import {
  E2E_AUTH_PORT,
  E2E_AUTH_URL,
  E2E_DEMO_PROXY_KEY,
  E2E_DEMO_PROXY_PORT,
  E2E_DEMO_PROXY_URL,
  E2E_DEMO_USER,
  E2E_PROXY_KEY as PROXY_KEY,
  E2E_PROXY_PORT as PROXY_PORT,
  E2E_PROXY_URL,
  E2E_USER,
} from "./e2e/env";

/*
 * End-to-end tests run the production build against in-memory fakes of the
 * my-r2-bucket proxy (e2e/fake-proxy.ts, one for the owner and one for the demo-bucket) and of Auth Manager (e2e/fake-auth.ts),
 * so they need no R2 account and no real sign-in service.
 */

const isCI = Boolean(process.env.CI);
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
      url: `${E2E_PROXY_URL}/healthz`,
      env: { PORT: String(PROXY_PORT), FAKE_PROXY_KEY: PROXY_KEY },
      reuseExistingServer: !isCI,
    },
    {
      // The demo-bucket: a second proxy, so the demo account never shares a bucket with the first.
      command: "node e2e/fake-proxy.ts",
      url: `${E2E_DEMO_PROXY_URL}/healthz`,
      env: { PORT: String(E2E_DEMO_PROXY_PORT), FAKE_PROXY_KEY: E2E_DEMO_PROXY_KEY },
      reuseExistingServer: !isCI,
    },
    {
      command: "node e2e/fake-auth.ts",
      url: `${E2E_AUTH_URL}/healthz`,
      env: {
        PORT: String(E2E_AUTH_PORT),
        FAKE_AUTH_EMAIL: E2E_USER.email,
        FAKE_AUTH_PASSWORD: E2E_USER.password,
        FAKE_AUTH_DEMO_EMAIL: E2E_DEMO_USER.email,
        FAKE_AUTH_DEMO_PASSWORD: E2E_DEMO_USER.password,
      },
      reuseExistingServer: !isCI,
    },
    {
      command: `pnpm build && pnpm start --port ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}/login`,
      env: {
        R2_PROXY_URL: E2E_PROXY_URL,
        R2_PROXY_API_KEY: PROXY_KEY,
        AUTH_URL: E2E_AUTH_URL,
        AUTH_APP_ID: "tiny-bucket",
        APP_URL: `http://localhost:${APP_PORT}`,
        DEMO_EMAIL: E2E_DEMO_USER.email,
        DEMO_PASSWORD: E2E_DEMO_USER.password,
        DEMO_PROXY_URL: E2E_DEMO_PROXY_URL,
        DEMO_PROXY_API_KEY: E2E_DEMO_PROXY_KEY,
        SESSION_SECRET: "e2e-session-secret-that-is-long-enough",
        NEXT_TELEMETRY_DISABLED: "1",
      },
      timeout: 300_000,
      reuseExistingServer: !isCI,
    },
  ],
});
