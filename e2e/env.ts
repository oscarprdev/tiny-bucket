/** Values shared by playwright.config.ts and the tests. */
export const E2E_USER = { email: "e2e@example.com", password: "e2e password 1234" };
export const E2E_PROXY_KEY = "e2e-proxy-key";
export const E2E_PROXY_PORT = 8787;
/** The fake proxy, which tests can also call directly to act as another service. */
export const E2E_PROXY_URL = `http://127.0.0.1:${E2E_PROXY_PORT}`;
export const E2E_AUTH_PORT = 8788;
/** The fake Auth Manager (e2e/fake-auth.ts) the app signs users in against. */
export const E2E_AUTH_URL = `http://127.0.0.1:${E2E_AUTH_PORT}`;
/** The shared demo account: the `demo` role, its own bucket and small limits. */
export const E2E_DEMO_USER = { email: "demo@example.com", password: "demo password 1234" };
export const E2E_DEMO_PROXY_KEY = "e2e-demo-proxy-key";
export const E2E_DEMO_PROXY_PORT = 8789;
/** A second fake proxy that stands in for the demo-bucket. */
export const E2E_DEMO_PROXY_URL = `http://127.0.0.1:${E2E_DEMO_PROXY_PORT}`;
