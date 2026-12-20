# Tiny Bucket

A calm web UI to upload, organize and view the files in your Cloudflare R2 bucket, so you don't have to use the R2 dashboard. It talks to your bucket through [my-r2-bucket](https://github.com/oscarprdev/my-r2-bucket), a small Go proxy, and never sees your R2 credentials.

- Browse folders with the path in the URL (`/files/photos/2026`)
- Upload by dropping files anywhere on the page or with the Upload button, with progress, Replace on name clashes and Retry on failures
- Create folders, rename, move and delete files and folders
- See changes made outside the app (R2 dashboard, other services) with Refresh, or by coming back to the tab
- Preview images, video, audio, PDFs and text files, and step through a folder with the arrow keys
- Download files and copy their public link when the proxy allows public access

Built with Next.js 16 (App Router, Cache Components, React Compiler), Tailwind CSS v4 and shadcn/ui on Base UI.

## Setup

1. Run the proxy (see its README). Add a key for this UI to its `API_KEYS`.
2. Configure this app:

   ```sh
   cp .env.example .env.local
   # R2_PROXY_URL      where the proxy listens, e.g. http://localhost:8080
   # R2_PROXY_API_KEY  the key you added to the proxy's API_KEYS
   # APP_PASSWORD      the password you sign in with, 12+ characters
   # SESSION_SECRET    32+ random characters: openssl rand -base64 32
   ```

3. Install and start:

   ```sh
   pnpm install
   pnpm dev
   ```

   Open http://localhost:3000.

## Security

Tiny Bucket is for one person: a single password (`APP_PASSWORD`, 12+ characters) unlocks everything. Signing in sets a 7-day HttpOnly cookie signed with `SESSION_SECRET`. Sessions can't be revoked one by one: changing either variable signs out every browser.

- **Sign-in:** after 5 wrong passwords from one client, or 25 from all clients, sign-in pauses for 15 minutes. Counts are kept in memory, so this assumes a single running instance.
- **Access checks:** `src/proxy.ts` sends signed-out visitors to `/login` and keeps the image optimizer behind the login. The folder page, every Server Action and the `/api/files` route handlers check the session again. Proxy skips `/api` on purpose, because it would buffer upload bodies.
- **Thumbnails:** the image optimizer fetches files without cookies, so thumbnails use a per-file signed token that expires within two days.
- **Inputs:** every file key and folder path is checked before it reaches the proxy. `.`, `..`, empty segments and control characters are rejected, and proxy redirects are never followed.
- **Served files:** files are sent with `Content-Security-Policy: sandbox` (PDFs excepted, so they can render), `nosniff`, and only this app may frame them. HTML, SVG, XML and JavaScript files always download instead of opening.
- **Pages:** other sites can't frame the app, `Referrer-Policy: no-referrer` keeps paths and signed URLs out of Referer headers, and HSTS is sent in production.
- **API key:** it stays on the server. The browser only talks to this app, which calls the proxy.

When you deploy it:

- Serve it over HTTPS.
- Don't put a shared CDN cache in front of `/_next/image`.
- If you run it behind a reverse proxy, make it set `X-Forwarded-For` so the per-client limit sees real IPs.

## How it works

```
Browser ──> Next.js (this app) ──> my-r2-bucket proxy ──> R2
```

| Operation                           | Where                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------- |
| List a folder                       | Server Component in `src/app/files/[[...path]]/page.tsx`                        |
| Upload                              | `PUT /api/files/[...key]`, streamed to the proxy as it arrives                  |
| View and download                   | `GET /api/files/[...key]`, passes Range and ETag through                        |
| Create folder, rename, move, delete | Server Actions in `src/app/files/actions.ts`                                    |
| Sign in and out                     | `src/app/login/`, sessions in `src/lib/auth/`, early redirect in `src/proxy.ts` |

```
src/proxy.ts              redirects signed-out visitors to /login
src/app/login/            login page and sign in/out actions
src/app/files/            folder page, layout (top bar, upload queue), Server Actions
src/app/api/files/        file streaming and upload route handler
src/components/browser/   header, folder and file grids, item menus, dialogs
src/components/uploads/   upload queue, drop zone, progress tray
src/components/viewer/    file viewer and previews
src/components/ui/        shadcn/ui components (Base UI)
src/lib/auth/             signed session and thumbnail tokens, session checks
src/lib/bucket/           server-only proxy client, error messages, shared path helpers
```

## Scripts

| Command          | What it does                                                 |
| ---------------- | ------------------------------------------------------------ |
| `pnpm dev`       | Start the dev server                                         |
| `pnpm build`     | Production build (also type checks)                          |
| `pnpm typecheck` | Generate route types and run TypeScript 7                    |
| `pnpm lint`      | oxlint, including type-aware rules. Warnings fail it         |
| `pnpm format`    | Format with oxfmt (`format:check` only checks)               |
| `pnpm test`      | Unit tests with Vitest (`test:watch` to re-run on save)      |
| `pnpm test:e2e`  | Playwright tests on a production build, against a fake proxy |

## Checks

- **Before each commit:** lefthook checks the formatting of staged files, runs oxlint and runs the unit tests. commitlint requires a [Conventional Commit](https://www.conventionalcommits.org) message. The hooks install with `pnpm install`.
- **On GitHub:** [CI](.github/workflows/ci.yml) runs format, lint, types, unit tests and the build, plus the end-to-end tests, on every push to `main` and every pull request.
- **End-to-end tests** need no R2 account: `e2e/fake-proxy.ts` is an in-memory copy of the my-r2-bucket API. To run them locally once, install Chromium with `pnpm exec playwright install chromium`.
