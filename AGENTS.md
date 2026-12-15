<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## App Weaver starter

This repository starts from the App Weaver starter, which already provides:

- Neon Auth: `src/lib/auth/server.ts` (`getNeonAuth`, `getServerSession`), `src/lib/auth/client.ts` (`authClient`), the `/api/auth/[...path]` handler, and an `/auth` page whose form (`src/components/auth-form.tsx`) supports email/password and Continue with Google.
- `src/proxy.ts`: completes Google sign-in (`neon_auth_session_verifier`) and guards the paths in `protectedPrefixes`.
- Neon Postgres: `getSql()` in `src/lib/db.ts` reads `DATABASE_URL` on the server only.
- Update notice: `src/components/update-notice.tsx` in the root layout polls `/api/version`.
- Vercel Web Analytics: `<Analytics />` from `@vercel/analytics/next` in the root layout counts visitors for the app's Analytics tab in App Weaver.
- Favicon `src/app/icon.svg` and `viewport.themeColor` in `src/app/layout.tsx`.

Keep these working and build on them. Change the placeholder page, metadata, icon, theme color and styles to fit the app.
