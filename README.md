# Milo

Static Next.js application to check which local LLMs fit on a user's hardware and estimate token generation speed.

**Live:** <https://milo-csb.pages.dev/>

## Scripts

- `npm run dev` — Start development server
- `npm run build` — Build static export (`out/`)
- `npm run typecheck` — Run TypeScript compiler check (`tsc --noEmit`)
- `npm test` — Run unit tests with Vitest
- `npm run check:data` — Validate `src/data/*.json` schemas, `sourceUrl`, and freshness (`--fail-on-stale` to fail on records older than 60 days)
- `npm run lint` — Run ESLint

## Automation

The catalog (`src/data/models.json` and the `dataCheckedDate` in `src/data/site.ts`) is refreshed weekly by the **Refresh model catalog** GitHub Actions workflow (`.github/workflows/refresh-models.yml`), which runs every Monday at 06:00 UTC. It skips the network refresh when the catalog is newer than 7 days, validates the result via `npm run check:data`, and commits any changes back.

Run it manually from the repository's **Actions** tab (select *Refresh model catalog* → *Run workflow*), or locally with `node scripts/refresh-models.mjs`.
