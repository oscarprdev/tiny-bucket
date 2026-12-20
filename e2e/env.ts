/** Values shared by playwright.config.ts and the tests. */
export const E2E_PASSWORD = "e2e password 1234";
export const E2E_PROXY_KEY = "e2e-proxy-key";
export const E2E_PROXY_PORT = 8787;
/** The fake proxy, which tests can also call directly to act as another service. */
export const E2E_PROXY_URL = `http://127.0.0.1:${E2E_PROXY_PORT}`;
