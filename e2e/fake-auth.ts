/**
 * In-memory stand-in for Auth Manager (https://tiny-auth-manager.vercel.app),
 * so end-to-end tests sign in without the real service. It answers the Better
 * Auth endpoints the app calls, with the same shapes and error codes, and
 * knows one account. Run with: node e2e/fake-auth.ts
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const PORT = Number(process.env.PORT ?? 8788);
const EMAIL = process.env.FAKE_AUTH_EMAIL ?? "e2e@example.com";
const PASSWORD = process.env.FAKE_AUTH_PASSWORD ?? "e2e password 1234";
const TOKEN = "e2e-session-token";

const user = { id: "user-e2e", email: EMAIL, name: "E2E Tester", image: null, emailVerified: true };
const session = {
  user,
  session: { id: "session-e2e", expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
  app: { id: "app-e2e", slug: "tiny-bucket", name: "Tiny Bucket", role: "member", permissions: [] },
};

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

const signedIn = (request: IncomingMessage) => request.headers.authorization === `Bearer ${TOKEN}`;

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
      if (body.email !== EMAIL || body.password !== PASSWORD) {
        return send(response, 401, { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" });
      }
      return send(response, 200, { redirect: false, token: TOKEN, user }, { "set-auth-token": TOKEN });
    }
    case "POST /api/auth/sign-up/email": {
      const body = await readJson(request);
      if (body.email === EMAIL) {
        return send(response, 422, { code: "USER_ALREADY_EXISTS", message: "User already exists" });
      }
      // Verification pending: no token until the emailed link is clicked.
      return send(response, 200, { token: null, user: { ...user, id: "user-new", email: body.email } });
    }
    case "GET /api/auth/get-session":
      return send(response, 200, signedIn(request) ? session : null);
    case "POST /api/auth/sign-out":
      return send(response, signedIn(request) ? 200 : 401, { success: signedIn(request) });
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
