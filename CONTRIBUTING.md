# Contributing to RepoRay

Thanks for helping improve RepoRay.

## Development Setup

- Requires **Node.js 20+**. There are no external packages to install.
- Run `npm start` to launch the interactive studio against `examples/nebula-commerce`.
- Run `npm run self` to inspect RepoRay's own architecture.

## Project Layout

- `bin/reporay.js` — CLI commands (`serve`, `scan`, `report`) and CI quality gates.
- `src/analyzer/` — workspace scanner, multi-language parser, path resolver, Tarjan SCC / BFS graph engine, and 5-pillar scorer.
- `src/reporters/` — terminal and Markdown/Mermaid exporters.
- `src/server/` — loopback HTTP server and workspace-confined source preview API.
- `public/` — zero-build interactive canvas studio (Light & Dark themes).
- `test/` — native `node:test` suite.

## Before Opening a Pull Request

1. Keep runtime dependencies at **zero** (pure Node.js built-ins and vanilla browser APIs).
2. Add or update unit tests in `test/` for parser, resolver, graph, scorer, or HTTP boundary changes.
3. Run the test suite and strict self-scan gate:

```bash
npm test
node bin/reporay.js scan . --ignore examples --max-cycles 0 --min-health 80
```

4. For UI changes in `public/`, check both Light and Dark themes and narrow/wide viewports.
