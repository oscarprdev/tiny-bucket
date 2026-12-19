import "server-only";

/*
 * Limits failed sign-ins so the password can't be brute-forced. Counts live in
 * memory, which fits a single self-hosted instance. Two limits apply:
 * - per client (IP), so one attacker is stopped quickly;
 * - across all clients, so spoofed or rotating IPs are stopped too. This one
 *   can briefly lock you out during an attack, which is the safer trade-off.
 */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES_PER_CLIENT = 5;
const MAX_FAILURES_TOTAL = 25;
const TOTAL_KEY = "*";

type Window = { failures: number; resetAt: number };

const windows = new Map<string, Window>();

function current(key: string, now: number): Window | undefined {
  const window = windows.get(key);
  if (window && window.resetAt <= now) {
    windows.delete(key);
    return undefined;
  }
  return window;
}

/** Milliseconds until this client may try again, or 0 if it may try now. */
export function loginRetryAfter(client: string, now = Date.now()): number {
  const perClient = current(client, now);
  const total = current(TOTAL_KEY, now);
  const waits = [
    perClient && perClient.failures >= MAX_FAILURES_PER_CLIENT ? perClient.resetAt - now : 0,
    total && total.failures >= MAX_FAILURES_TOTAL ? total.resetAt - now : 0,
  ];
  return Math.max(...waits);
}

export function recordFailedLogin(client: string, now = Date.now()): void {
  for (const key of [client, TOTAL_KEY]) {
    const window = current(key, now) ?? { failures: 0, resetAt: now + WINDOW_MS };
    window.failures += 1;
    windows.set(key, window);
  }
}

export function clearFailedLogins(client: string): void {
  windows.delete(client);
}
