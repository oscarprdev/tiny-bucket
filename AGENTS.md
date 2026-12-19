<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# tiny-bucket

Next.js UI for a Cloudflare R2 bucket. All bucket access goes through the my-r2-bucket Go proxy (https://github.com/oscarprdev/my-r2-bucket) via `src/lib/bucket/client.ts`.

## Rules

- Never start the dev server or test features yourself. Verify with `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`. The user tests features manually, and the end-to-end tests (`pnpm test:e2e`) run on GitHub Actions.
- Lint is oxlint (`.oxlintrc.json`) and formatting is oxfmt (`.oxfmtrc.json`). Turn a rule off only with a reason next to it.
- Unit tests are Vitest, next to the code as `*.test.ts`. Add or update them when you change the main features: paths, the move folder search, auth tokens, the rate limit, the bucket client, the file route and the file actions.
- Git hooks (lefthook) block commits unless formatting, lint and unit tests pass. Never skip them with `--no-verify`.
- The proxy API key is server-only. Bucket calls happen in Server Components, Server Actions or route handlers, never in client code.
- Server Actions are public endpoints: check the session (`isSignedIn` from `src/lib/auth/session.ts`), validate every argument, and return `ActionResult` instead of throwing.
- Every page, Server Action and route handler that touches the bucket checks the session itself. `src/proxy.ts` is only an early redirect and skips `/api` so uploads aren't buffered.
- UI: shadcn/ui on Base UI (`src/components/ui`), Hugeicons, Tailwind defaults. Separate with spacing and fills, not borders. Keep buttons few and wording short and plain. The `tiny-bucket-ui` skill has the palette, components and wording rules.
- Abstract swappable implementations with the Strategy pattern: common interface, one class per provider, constructor injection.
- Commit by work unit with Conventional Commit messages.
