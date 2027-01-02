/*
 * Client for Auth Manager (https://tiny-auth-manager.vercel.app), the Better
 * Auth server shared by all the apps. Tiny Bucket lives on another domain, so
 * instead of Auth Manager's cookies it keeps the bearer token returned in the
 * `set-auth-token` header and sends it back as `Authorization: Bearer`.
 *
 * No dependency on Next.js request APIs, so Server Actions, route handlers
 * and unit tests can all use it.
 */

/** The session as Auth Manager returns it, with the user's role in this app. */
export type AppSession = {
  user: { id: string; email: string; name: string; image?: string | null; emailVerified: boolean };
  session: { id: string; expiresAt: string };
  app: { id: string; slug: string; name: string; role: string; permissions: string[] } | null;
};

export type AuthErrorCode =
  | "invalid_credentials"
  | "email_not_verified"
  | "user_exists"
  | "weak_password"
  | "banned"
  | "rate_limited"
  | "unavailable";

export type AuthResult<T> = { ok: true; data: T } | { ok: false; code: AuthErrorCode; error: string };

/** What the app needs from an auth server. Auth Manager is the only provider today. */
export interface AuthProvider {
  signIn(credentials: { email: string; password: string }): Promise<AuthResult<{ token: string; userId?: string }>>;
  /** `token` is null while the email still has to be verified. */
  signUp(details: { name: string; email: string; password: string }): Promise<AuthResult<{ token: string | null }>>;
  /** False when the server didn't confirm that the session ended. */
  signOut(token: string): Promise<boolean>;
  /** Null when the token isn't signed in. Throws `AuthUnavailableError` when that can't be checked. */
  getSession(token: string): Promise<AppSession | null>;
  /** Auth Manager's hosted page for forgotten passwords. */
  forgotPasswordUrl(): string;
}

export type AuthManagerConfig = {
  /** Auth Manager's URL, no trailing slash. */
  baseUrl: string;
  /** This app's slug in Auth Manager, sent as `x-app-id`. */
  appId: string;
  /** This app's public URL: where verification links come back to. */
  appUrl: string;
  fetch?: typeof fetch;
};

/** Plain wording for each failure, safe to show on the form. */
export const AUTH_MESSAGES: Record<AuthErrorCode, string> = {
  invalid_credentials: "That email or password isn't right.",
  email_not_verified: "Verify your email. We sent you a new link.",
  user_exists: "This email already has an account. Sign in instead.",
  weak_password: "Use a password of at least 8 characters.",
  banned: "This account can't sign in.",
  rate_limited: "Too many attempts. Try again in a minute.",
  unavailable: "Sign-in is unavailable. Try again in a moment.",
};

export const MIN_PASSWORD_LENGTH = 8;

/** Pages and forms wait for these requests, so a hung Auth Manager must not hold them for ever. */
const REQUEST_TIMEOUT_MS = 10_000;

/** Auth Manager couldn't say whether a session is valid. That is not the same as being signed out. */
export class AuthUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super("Auth Manager can't check the session", options);
    this.name = "AuthUnavailableError";
  }
}

/** Maps Better Auth's status and error code to one of ours. */
export function authErrorCode(status: number, code: string | undefined): AuthErrorCode {
  if (status === 429) return "rate_limited";
  switch (code) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "INVALID_EMAIL":
    case "INVALID_PASSWORD":
    case "USER_NOT_FOUND":
      return "invalid_credentials";
    case "EMAIL_NOT_VERIFIED":
      return "email_not_verified";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "user_exists";
    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_TOO_LONG":
      return "weak_password";
    case "BANNED_USER":
      return "banned";
    default:
      return status === 401 || status === 403 ? "invalid_credentials" : "unavailable";
  }
}

export class AuthManager implements AuthProvider {
  private readonly fetch: typeof fetch;

  constructor(private readonly config: AuthManagerConfig) {
    this.fetch = config.fetch ?? globalThis.fetch;
  }

  async signIn(credentials: {
    email: string;
    password: string;
  }): Promise<AuthResult<{ token: string; userId?: string }>> {
    const response = await this.post("/sign-in/email", credentials);
    if (!response.ok) return failure(response.status, await errorCodeOf(response));
    const token = response.headers.get("set-auth-token");
    if (!token) return failure(response.status, undefined);
    return { ok: true, data: { token, userId: await userIdOf(response) } };
  }

  async signUp(details: {
    name: string;
    email: string;
    password: string;
  }): Promise<AuthResult<{ token: string | null }>> {
    const response = await this.post("/sign-up/email", {
      ...details,
      // The verification link brings the user back to this app's login page.
      callbackURL: `${this.config.appUrl}/login?verified=1`,
    });
    if (!response.ok) return failure(response.status, await errorCodeOf(response));
    return { ok: true, data: { token: response.headers.get("set-auth-token") } };
  }

  async signOut(token: string): Promise<boolean> {
    const response = await this.post("/sign-out", {}, token);
    // 401: the token is already dead.
    return response.ok || response.status === 401;
  }

  async getSession(token: string): Promise<AppSession | null> {
    const response = await this.fetch(`${this.config.baseUrl}/api/auth/get-session`, {
      headers: this.headers(token),
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch(unavailable);
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new AuthUnavailableError();
    // The timeout also covers a body that stops halfway.
    const body = (await response.json().catch(unavailable)) as AppSession | null;
    return body?.user ? body : null;
  }

  forgotPasswordUrl(): string {
    return `${this.config.baseUrl}/forgot-password`;
  }

  private async post(path: string, body: unknown, token?: string): Promise<Response> {
    try {
      return await this.fetch(`${this.config.baseUrl}/api/auth${path}`, {
        method: "POST",
        headers: { ...this.headers(token), "content-type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      return new Response(null, { status: 503 });
    }
  }

  private headers(token?: string): Record<string, string> {
    return {
      "x-app-id": this.config.appId,
      // Better Auth checks the Origin of sign-in requests against the registered apps.
      origin: this.config.appUrl,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    };
  }
}

function unavailable(cause: unknown): never {
  throw new AuthUnavailableError({ cause });
}

function failure<T>(status: number, code: string | undefined): AuthResult<T> {
  const ours = authErrorCode(status, code);
  return { ok: false, code: ours, error: AUTH_MESSAGES[ours] };
}

/** Only used to say who signed in, so a body without it is fine. */
async function userIdOf(response: Response): Promise<string | undefined> {
  const body = (await response.json().catch(() => null)) as { user?: { id?: unknown } } | null;
  return typeof body?.user?.id === "string" ? body.user.id : undefined;
}

async function errorCodeOf(response: Response): Promise<string | undefined> {
  const body = (await response.json().catch(() => null)) as { code?: string } | null;
  return body?.code;
}

export const DEFAULT_AUTH_URL = "https://tiny-auth-manager.vercel.app";
export const DEFAULT_APP_ID = "tiny-bucket";

type Env = Record<string, string | undefined>;

/** This app's public URL, from APP_URL or what Vercel knows about the deployment. */
export function appUrl(env: Env = process.env): string {
  if (env.APP_URL) return env.APP_URL.replace(/\/$/, "");
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

export function createAuthManager(env: Env = process.env): AuthProvider {
  return new AuthManager({
    baseUrl: (env.AUTH_URL ?? DEFAULT_AUTH_URL).replace(/\/$/, ""),
    appId: env.AUTH_APP_ID ?? DEFAULT_APP_ID,
    appUrl: appUrl(env),
  });
}
