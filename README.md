# Tiny Bucket

A calm web UI to upload, organize and view the files in your Cloudflare R2 bucket, so you don't have to use the R2 dashboard. It talks to your bucket through [my-r2-bucket](https://github.com/oscarprdev/my-r2-bucket), a small Go proxy, and never sees your R2 credentials.

- Browse folders with the path in the URL (`/files/photos/2026`)
- Upload by dropping files anywhere on the page or with the Upload button, with progress, Replace on name clashes and Retry on failures
- Create folders, rename, move and delete files and folders
- See changes made outside the app (R2 dashboard, other services) with Refresh, or by coming back to the tab
- Preview images, video, audio, PDFs and text files, and step through a folder with the arrow keys
- Download files and copy their public link when the proxy allows public access
- Sign in with the same account as the other apps, through [Auth Manager](https://github.com/oscarprdev/auth-manager)

Built with Next.js 16 (App Router, Cache Components, React Compiler), Tailwind CSS v4 and shadcn/ui on Base UI.

## Setup

1. Run the proxy (see its README). Add a key for this UI to its `API_KEYS`.
2. Configure this app:

   ```sh
   cp .env.example .env.local
   # R2_PROXY_URL      where the proxy listens, e.g. http://localhost:8080
   # R2_PROXY_API_KEY  the key you added to the proxy's API_KEYS
   # R2_PUBLIC_URL     where Cloudflare serves the bucket publicly, e.g. https://pub-abc123.r2.dev
   # AUTH_URL          Auth Manager, defaults to https://tiny-auth-manager.vercel.app
   # AUTH_APP_ID       this app's slug in Auth Manager, defaults to tiny-bucket
   # APP_URL           this app's public URL, a registered origin of the app in Auth Manager
   # SESSION_SECRET    32+ random characters: openssl rand -base64 32
   # OWNER_EMAIL       your verified Auth Manager email; empty means nobody opens the bucket
   ```

3. Install and start:

   ```sh
   pnpm install
   pnpm dev
   ```

   Open http://localhost:3000.

## Security

Accounts live in [Auth Manager](https://tiny-auth-manager.vercel.app), the Better Auth server shared by all the apps. The login page posts the email and password to it from a Server Action, keeps the bearer token it returns in a 30-day HttpOnly cookie on this domain, and every request asks Auth Manager whether that token is still valid. Sign out clears the cookie and then ends the session there too, so a slow or failing Auth Manager can't keep the browser signed in; admins can end any session from Auth Manager's dashboard. New accounts verify their email before they can sign in, and forgotten passwords go through Auth Manager's hosted page.

- **Sign-in:** after 5 wrong passwords from one client, that client waits 15 minutes, even if one of its sign-ins worked in between. After 25 wrong passwords from all clients, every sign-in is slowed down (250 ms, doubling up to 3 s), but nobody is refused because of others. One client also gets at most 10 demo sign-ins and 5 sign-ups per 15 minutes. Counts are kept in memory in each running instance, so Auth Manager's own rate limit is the real one.
- **Access checks:** `src/proxy.ts` sends signed-out visitors to `/login` and keeps the image optimizer behind the login. It always lets `/login` and `/signup` open: those pages ask Auth Manager themselves and send only signed-in visitors to `/files`, so an ended session can sign in again. The folder page, every Server Action and the `/api/files` route handlers check the session again. Anyone can sign up, so only the account whose verified email is `OWNER_EMAIL` opens the bucket; apart from the demo, every other account is refused, and without `OWNER_EMAIL` the owner is too. Proxy skips `/api` on purpose, because it would buffer upload bodies. When Auth Manager is down, hangs or rate limits, nobody is taken for signed out: pages say the sign-in can't be checked, `/api/files` answers 503, `/login` and `/signup` still show the form, and nothing opens.
- **Thumbnails:** the image optimizer fetches files without cookies, so thumbnails use a per-file token signed with `SESSION_SECRET` that only opens images and expires within a day. The owner's tokens stop working when `OWNER_EMAIL` changes, and `src/proxy.ts` verifies the token before the image cache can answer.
- **Inputs:** every file key and folder path is checked before it reaches the proxy. `.`, `..`, empty segments and control characters are rejected, and proxy redirects are never followed. Uploads sent by another site are refused.
- **Served files:** files are sent with `Content-Security-Policy: sandbox` (PDFs excepted, so they can render), `nosniff`, and only this app may frame them. HTML, SVG, XML and JavaScript files always download instead of opening. The browser checks with the server before it reuses a file, so a copy can't be opened after sign-out; thumbnails may stay in the browser for up to 12 hours.
- **Pages:** other sites can't frame the app, `Referrer-Policy: no-referrer` keeps paths and signed URLs out of Referer headers, and HSTS is sent in production.
- **Demo account:** it works inside its own `demo-bucket/` folder in your bucket and never sees anything outside it: every page, action and file route picks the workspace from the account's session, the demo's client puts every path inside that folder (and refuses `..` and the like), and thumbnail tokens are signed for one scope. It never gets public links. The demo is limited to 5 files, 1 folder and 2 MB in total, and each limit shows as a plain message where the action happened (upload tray, New folder, Move).
- **Logs:** sign-ins, sign-outs, refusals, uploads, file changes and problems reaching the bucket are written to the server log as one JSON line each (Vercel's built-in logs). They never hold a password, token, cookie, email or thumbnail URL. File paths appear only when the owner deletes, moves or renames something.
- **API key:** it stays on the server. The browser only talks to this app, which calls the proxy.

When you deploy it:

- Serve it over HTTPS.
- Don't put a shared CDN cache in front of `/_next/image`.
- If you run it behind a reverse proxy, make it set `X-Forwarded-For` so the per-client limit sees real IPs.

## How it works

```
Browser ──> Next.js (this app) ──> my-r2-bucket proxy ──> R2
                 └──> Auth Manager (sign in, sessions)
```

| Operation                           | Where                                                                                                                            |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| List a folder                       | Server Component in `src/app/files/[[...path]]/page.tsx`                                                                         |
| Upload                              | `PUT /api/files/[...key]`, streamed to the proxy as it arrives                                                                   |
| View and download                   | `GET /api/files/[...key]`, passes Range and ETag through                                                                         |
| Create folder, rename, move, delete | Server Actions in `src/app/files/actions.ts`                                                                                     |
| Sign in, sign up and out            | `src/app/login/`, `src/app/signup/`, Auth Manager client and session checks in `src/lib/auth/`, early redirect in `src/proxy.ts` |

```
src/proxy.ts              redirects signed-out visitors to /login
src/app/login/            login page and sign in, sign up and sign out actions
src/app/signup/           create an account (verified by email through Auth Manager)
src/app/files/            folder page, layout (top bar, upload queue), Server Actions
src/app/api/files/        file streaming and upload route handler
src/components/browser/   header, folder and file grids, item menus, dialogs
src/components/uploads/   upload queue, drop zone, progress tray
src/components/viewer/    file viewer and previews
src/components/ui/        shadcn/ui components (Base UI)
src/lib/auth/             Auth Manager client, session cookie and checks, thumbnail tokens, rate limit
src/lib/bucket/           server-only proxy client, error messages, shared path helpers
```

## Scripts

| Command          | What it does                                                                |
| ---------------- | --------------------------------------------------------------------------- |
| `pnpm dev`       | Start the dev server                                                        |
| `pnpm build`     | Production build (also type checks)                                         |
| `pnpm typecheck` | Generate route types and run TypeScript 7                                   |
| `pnpm lint`      | oxlint, including type-aware rules. Warnings fail it                        |
| `pnpm format`    | Format with oxfmt (`format:check` only checks)                              |
| `pnpm test`      | Unit tests with Vitest (`test:watch` to re-run on save)                     |
| `pnpm test:e2e`  | Playwright tests on a production build, against fake proxy and Auth Manager |

## Checks

- **Before each commit:** lefthook checks the formatting of staged files, runs oxlint and runs the unit tests. commitlint requires a [Conventional Commit](https://www.conventionalcommits.org) message. The hooks install with `pnpm install`.
- **On GitHub:** [CI](.github/workflows/ci.yml) runs format, lint, types, unit tests and the build, a `pnpm audit` that fails on known high-severity vulnerabilities in production dependencies, and the end-to-end tests, on every push to `main` and every pull request. Actions are pinned to commits, and Dependabot proposes updates weekly.
- **End-to-end tests** need no R2 account and no Auth Manager: `e2e/fake-proxy.ts` is an in-memory copy of the my-r2-bucket API and `e2e/fake-auth.ts` answers the Better Auth endpoints the app calls. To run them locally once, install Chromium with `pnpm exec playwright install chromium`.

## Deploying

The app runs at https://tiny-bucket.vercel.app, deployed from `main` by Vercel. Set `R2_PROXY_URL`, `R2_PROXY_API_KEY`, `R2_PUBLIC_URL`, `SESSION_SECRET` and `OWNER_EMAIL` in the project's environment variables (redeploy after changing one; without `OWNER_EMAIL` nobody opens the bucket); `AUTH_URL` and `AUTH_APP_ID` default to the deployed Auth Manager and `tiny-bucket`, and `APP_URL` is taken from Vercel's production URL. Set `DEMO_EMAIL` and `DEMO_PASSWORD` (the account from `pnpm db:seed-demo` in Auth Manager) to show a “Try demo” toast on the sign-in and sign-up pages. The demo needs no extra setup: it uses the same proxy and key, and its files live in the `demo-bucket/` folder of your bucket, which shows up in your own file list too. The app's origin must be registered in Auth Manager under **Apps**.
