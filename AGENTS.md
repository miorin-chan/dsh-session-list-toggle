# Agent Guidelines

Bundle-specific rules for `@miorin/dsh-session-list-toggle`, supplementing the enclosing workspace `AGENTS.md`,
`AGENTS.local.md`, `plugins/AGENTS.md`, and `.agents/skills/`.

## Documentation and locales

- Read [DESIGN.md](DESIGN.md) before changing product behavior, and index implementation notes
  and verification records in [docs/README.md](docs/README.md).
- Screenshots are defined in `scripts/shots.mts`; refresh them with `npx @miorin/dsh-plugin-shots --write`.

## Build, check, and format

- On checkout, first run `pnpm --dir ../../packages/dsh-client-preferences install --frozen-lockfile`
  to build the linked package, then `pnpm install --frozen-lockfile` here.
  Run `npm test`, `npm run check`, and `npm pack --dry-run --json` to verify.
