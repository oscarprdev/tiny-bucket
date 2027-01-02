import "server-only";

/*
 * Limits sign-ins and sign-ups so passwords can't be brute-forced:
 * - per client (IP), so one attacker is stopped quickly;
 * - across all clients, every sign-in waits longer once many have failed, so
 *   spoofed or rotating IPs are slowed too. Nobody is refused because of others.
 * An attempt is counted before Auth Manager is asked, so parallel guesses count.
 * Counts live in memory, per process: Auth Manager's rate limit is the real one.
 */

const WINDOW_MS = 15 * 60 * 1000;
/** Per client in each window: failed sign-ins, and every demo sign-in or sign-up. */
const MAX_PER_CLIENT = { sign_in: 5, demo_sign_in: 10, sign_up: 5 };
/** Failed sign-ins across all clients before each further one waits. */
const FREE_FAILURES_TOTAL = 25;
const FIRST_DELAY_MS = 250;
const MAX_DELAY_MS = 3000;

type Window = { count: number; resetAt: number };

/** Kept in the order the windows were opened, which is the order they expire. */
const clients = new Map<string, Window>();
let total: Window | undefined;

export type Attempt =
  | { ok: false; retryAfterMs: number }
  /** Wait `delayMs` first. `refund` takes the attempt back when it wasn't a wrong password. */
  | { ok: true; delayMs: number; refund: () => void };

export function reserveAttempt(kind: keyof typeof MAX_PER_CLIENT, client: string, now = Date.now()): Attempt {
  forgetExpired(now);
  const key = `${kind}:${client}`;
  const own = clients.get(key) ?? { count: 0, resetAt: now + WINDOW_MS };
  if (own.count >= MAX_PER_CLIENT[kind]) return { ok: false, retryAfterMs: own.resetAt - now };
  own.count += 1;
  clients.set(key, own);

  // Only sign-ins guess at an existing password.
  const shared = kind === "sign_in" ? (total ??= { count: 0, resetAt: now + WINDOW_MS }) : undefined;
  const excess = shared ? shared.count - FREE_FAILURES_TOTAL : -1;
  if (shared) shared.count += 1;

  let refunded = false;
  return {
    ok: true,
    delayMs: excess < 0 ? 0 : Math.min(FIRST_DELAY_MS * 2 ** excess, MAX_DELAY_MS),
    // It changes the windows it was counted in, never newer ones.
    refund() {
      if (refunded) return;
      refunded = true;
      own.count -= 1;
      if (own.count === 0 && clients.get(key) === own) clients.delete(key);
      if (!shared) return;
      shared.count -= 1;
      if (shared.count === 0 && total === shared) total = undefined;
    },
  };
}

/** How many clients are being counted, so tests can see expired ones go. */
export function trackedClients(): number {
  return clients.size;
}

function forgetExpired(now: number): void {
  if (total && total.resetAt <= now) total = undefined;
  for (const [key, window] of clients) {
    if (window.resetAt > now) break;
    clients.delete(key);
  }
}
