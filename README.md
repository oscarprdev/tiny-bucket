# Tiny Bucket

A calm web UI to upload, organize and view the files in your Cloudflare R2 bucket, so you don't have to use the R2 dashboard. It talks to your bucket through [my-r2-bucket](https://github.com/oscarprdev/my-r2-bucket), a small Go proxy, and never sees your R2 credentials.

- Browse folders with the path in the URL (`/files/photos/2026`)
- Upload by dropping files anywhere on the page or with the Upload button, with progress, Replace on name clashes and Retry on failures
- Create folders, rename, move and delete files and folders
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
   # APP_PASSWORD      the password you sign in with
   # SESSION_SECRET    32+ random characters: openssl rand -base64 32
   ```

3. Install and start:

   ```sh
   pnpm install
   pnpm dev
   ```

   Open http://localhost:3000.

## Security

Tiny Bucket is for one person: a single password (`APP_PASSWORD`) unlocks everything. Signing in sets a 30-day HttpOnly cookie signed with `SESSION_SECRET`. Changing either variable signs out every browser.

- `src/proxy.ts` sends signed-out visitors to `/login` and keeps the image optimizer behind the login.
- The folder page, every Server Action and the `/api/files` route handlers check the session again. Proxy skips `/api` on purpose, because it would buffer upload bodies.
- Image thumbnails use a per-file signed token that expires within two days, because the image optimizer fetches files without cookies.
- Failed sign-ins wait a moment before answering. There is no lockout, so use a long password, and serve the app over HTTPS when it isn't on localhost.

The API key stays on the server: the browser only talks to this app, which calls the proxy. Files are streamed through `/api/files/...` with `Content-Security-Policy: sandbox` so uploaded HTML or SVG can't run scripts.

## How it works

```
Browser ──> Next.js (this app) ──> my-r2-bucket proxy ──> R2
```

| Operation | Where |
| --- | --- |
| List a folder | Server Component in `src/app/files/[[...path]]/page.tsx` |
| Upload | `PUT /api/files/[...key]`, streamed to the proxy as it arrives |
| View and download | `GET /api/files/[...key]`, passes Range and ETag through |
| Create folder, rename, move, delete | Server Actions in `src/app/files/actions.ts` |
| Sign in and out | `src/app/login/`, sessions in `src/lib/auth/`, early redirect in `src/proxy.ts` |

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

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the dev server |
| `pnpm build` | Production build (also type checks) |
| `pnpm typecheck` | Generate route types and run TypeScript |
| `pnpm lint` | ESLint |

TypeScript 7 runs `tsc`. TypeScript 6 is installed alongside it as `typescript` because typescript-eslint still needs its API, as the Next.js docs recommend.
