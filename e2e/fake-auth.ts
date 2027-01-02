/**
 * In-memory stand-in for Auth Manager (https://tiny-auth-manager.vercel.app),
 * so end-to-end tests sign in without the real service. It answers the Better
 * Auth endpoints the app calls, with the same shapes and error codes, and
 * knows the owner's account, another member and the demo account.
 * Run with: node e2e/fake-auth.ts
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const PORT = Number(process.env.PORT ?? 8788);

/** Signs in with an email and password, and is told apart later by its bearer token. */
function account(id: string, name: string, email: string, password: string, token: string, role: string) {
  const user = { id, email, name, image: null, emailVerified: true };
  const session = {
    user,
    session: { id: `session-${id}`, expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
    app: { id: "app-e2e", slug: "tiny-bucket", name: "Tiny Bucket", role, permissions: [] },
  };
  return { user, session, email, password, token };
}

const accounts = [
  account(
    "user-e2e",
    "E2E Tester",
    process.env.FAKE_AUTH_EMAIL ?? "e2e@example.com",
    process.env.FAKE_AUTH_PASSWORD ?? "e2e password 1234",
    "e2e-session-token",
    "member",
  ),
  // Anyone can sign up, so there are members who own nothing.
  account(
    "user-other",
    "Someone Else",
    process.env.FAKE_AUTH_OTHER_EMAIL ?? "other@example.com",
    process.env.FAKE_AUTH_OTHER_PASSWORD ?? "other password 1234",
    "e2e-other-token",
    "member",
  ),
  // The shared demo account has the `demo` role, like the one `pnpm db:seed-demo` makes.
  account(
    "user-demo",
    "Demo",
    process.env.FAKE_AUTH_DEMO_EMAIL ?? "demo@example.com",
    process.env.FAKE_AUTH_DEMO_PASSWORD ?? "demo password 1234",
    "e2e-demo-token",
    "demo",
  ),
];

function send(response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk as Uint8Array));
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const accountOf = (request: IncomingMessage) =>
  accounts.find((candidate) => request.headers.authorization === `Bearer ${candidate.token}`);

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  const route = `${request.method} ${path}`;

  if (route === "GET /healthz") return send(response, 200, { ok: true });
  if (request.headers["x-app-id"] !== "tiny-bucket") {
    return send(response, 400, { code: "UNKNOWN_APP", message: "Send the x-app-id header." });
  }

  switch (route) {
    case "POST /api/auth/sign-in/email": {
      const body = await readJson(request);
      const found = accounts.find(
        (candidate) => candidate.email === body.email && candidate.password === body.password,
      );
      if (!found) {
        return send(response, 401, { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" });
      }
      return send(
        response,
        200,
        { redirect: false, token: found.token, user: found.user },
        { "set-auth-token": found.token },
      );
    }
    case "POST /api/auth/sign-up/email": {
      const body = await readJson(request);
      if (accounts.some((candidate) => candidate.email === body.email)) {
        return send(response, 422, { code: "USER_ALREADY_EXISTS", message: "User already exists" });
      }
      // Verification pending: no token until the emailed link is clicked.
      return send(response, 200, { token: null, user: { ...accounts[0].user, id: "user-new", email: body.email } });
    }
    case "GET /api/auth/get-session":
      // One fixed token stands for an outage, so a test can have one without affecting the others.
      if (request.headers.authorization === "Bearer e2e-outage") {
        return send(response, 503, { code: "UNAVAILABLE", message: "Auth Manager is down" });
      }
      return send(response, 200, accountOf(request)?.session ?? null);
    case "POST /api/auth/sign-out":
      return send(response, accountOf(request) ? 200 : 401, { success: Boolean(accountOf(request)) });
    default:
      return send(response, 404, { code: "NOT_FOUND", message: `No route for ${route}` });
  }
}

createServer((request, response) => {
  handle(request, response).catch((error: unknown) => {
    console.error(error);
    send(response, 500, { code: "INTERNAL", message: "fake auth manager failed" });
  });
}).listen(PORT, () => {
  console.warn(`fake auth manager listening on http://127.0.0.1:${PORT}`);
});
