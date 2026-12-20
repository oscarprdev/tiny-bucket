type Env = Record<string, string | undefined>;

export type DemoCredentials = { email: string; password: string };

/**
 * The shared demo account, when this deployment has one. It's a normal Auth
 * Manager user with a limited role (see `pnpm db:seed-demo` there), so these
 * stay on the server and the page only learns that a demo exists.
 */
export function demoCredentials(env: Env = process.env): DemoCredentials | null {
  const email = env.DEMO_EMAIL?.trim();
  const password = env.DEMO_PASSWORD;
  return email && password ? { email: email.toLowerCase(), password } : null;
}
