import type { AppSession } from "./manager";

type Env = Record<string, string | undefined>;

/** The role Auth Manager gives the demo account in this app (see `pnpm db:seed-demo` there). */
export const DEMO_ROLE = "demo";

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

/**
 * Whether a session belongs to the demo account: by its role in Auth Manager,
 * or by being the configured demo email. Either one is enough, so changing one
 * side by mistake doesn't open the owner's bucket to it.
 */
export function isDemoSession(session: AppSession, env: Env = process.env): boolean {
  if (session.app?.role === DEMO_ROLE) return true;
  const demo = demoCredentials(env);
  return demo !== null && session.user.email.trim().toLowerCase() === demo.email;
}
