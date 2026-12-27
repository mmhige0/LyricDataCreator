# Repository Guidelines

## Project Structure & Module Organization
- Next.js 16 App Router lives in `app/` (`layout.tsx`, `page.tsx`) with global styles in `app/globals.css`.
- Reusable view logic sits in `components/` (shared UI in `components/ui/`), custom hooks in `hooks/`, helpers in `lib/`, and shared types in `types/`.
- Static assets belong in `public/`.
- Production static build output lives in `out/` after `npm run build`; treat it as generated (Cloudflare Workers Static Assets).

## Build, Test, and Development Commands
- `npm run dev` — start the local dev server at `http://localhost:3000`.
- `npm run lint` / `npm run type-check` — ESLint (Next config) and TypeScript strict checks.
- `npm run test` — runs lint, type-check, unit tests, then `next build` to ensure the app still builds.
- `npm run build` — stages an empty local catalog if necessary, then runs `next build` for static export.
- `npm run preview` — build then run `wrangler dev` for a pre-deploy check including Worker APIs.
- Worker secrets are configured through Cloudflare or local `.dev.vars`; never commit secrets or real chart data.

## Coding Style & Naming Conventions
- TypeScript with strict mode; prefer named functional components. Indent with 2 spaces, single quotes, and trailing commas where sensible.
- Use Tailwind classes for styling; compose conditionals with `clsx`/`tailwind-merge`. Keep component styles co-located with the component.
- Components: `PascalCase` filenames (e.g., `LyricsEditCard.tsx`); hooks: `useSomething`; utility modules: `camelCase`; types/interfaces: suffix with `Props`, `State`, or domain-specific names.
- Use the `@/*` path alias for absolute imports from the repo root.

## Testing Guidelines
- Unit tests run via Vitest (`npm run unit`), and `npm run test` is the guardrail (lint + types + unit + build).
- When adding non-trivial logic (e.g., parsing, timing calculations), include targeted tests or lightweight validation scripts and wire them into `npm run test` if possible.

## Collaboration Guidelines
- When the user asks a question or requests an explanation/design proposal, answer first and do not modify files unless they explicitly ask for implementation or changes.
- If the user's intent is ambiguous, clarify whether they want code changes before editing.

## Commit & Pull Request Guidelines
- Name new branches using conventional prefixes such as `feat/`, `fix/`, `docs/`, or `chore/` followed by a short kebab-case description (e.g., `feat/pop-newlines`).
- Write concise, imperative commit messages in `type: Title` format (e.g., `feat: Add timing export controls`); group related changes.
- For PRs, include: summary of behavior change, linked issue/feature, and manual test notes.
- For UI changes, attach screenshots or clips to the PR description or discussion so reviewers can see them. Do not commit review-only screenshots or recordings to the repository. Commit images or videos only when they are actual application assets or test fixtures needed by the project.
- Ensure `npm run test` passes before requesting review; mention any skipped checks or follow-ups explicitly.
- Always run the app verification and lint checks before committing.

## Security & Configuration Tips
- The app targets Cloudflare Workers (root path); asset URLs assume deployment at the domain root.
- Avoid committing generated build artifacts or large datasets; keep secrets out of config and favor environment variables when adding new integrations.

## useEffect Usage Guidelines
- Use `useEffect` only when truly necessary; consider better alternatives first.
- Appropriate uses: direct DOM manipulation, integrating external libraries (charts, animations), timers/intervals, browser APIs (localStorage, WebSocket, etc.).
- Avoid `useEffect` for: data transformation (prefer `useMemo` or inline calculations), event handlers (update state directly), derived state from props/state (calculate during render), API fetching (prefer TanStack Query, SWR, etc.).
- When using `useEffect`: ensure dependency arrays are complete and correct; implement cleanup for subscriptions/timers/event listeners; watch for infinite loops (especially with object/array deps); ensure effects run only as often as necessary.
