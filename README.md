# RepoRay

[![Architecture Health](https://img.shields.io/badge/health-91%2F100%20(A)-15803d?style=flat)](#cli-usage)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-15803d?style=flat)](https://nodejs.org)
[![Dependencies](https://img.shields.io/badge/dependencies-0-141413?style=flat)](#quick-start)
[![License: MIT](https://img.shields.io/badge/license-MIT-575650?style=flat)](./LICENSE)

**Zero-dependency codebase architecture analyzer, interactive dependency graph & blast-radius simulator.**

Point RepoRay at any local JavaScript, TypeScript, Python, CSS, or HTML repository to instantly map module architecture, detect circular dependencies via Tarjan's SCC algorithm, simulate refactoring blast radius, enforce health gates in CI, and export GitHub-ready Mermaid architecture reports — with **zero external runtime dependencies**.

![RepoRay — Interactive Dependency Graph & Blast Radius Simulator](./docs/preview.png)

---

## Why RepoRay?

Refactoring a fast-growing or unfamiliar codebase usually involves guesswork:
- *"If I touch this shared utility, how many downstream modules break?"*
- *"Where are circular dependencies silently creeping into our services?"*
- *"Which files are unreferenced dead code vs. high-risk complexity bottlenecks?"*

RepoRay answers those questions in milliseconds from a single CLI command and an interactive local studio in your browser.

---

## Key Features

- **Blast Radius Simulator**: Click any module card on the canvas to illuminate every direct (`1-HOP`) and transitive (`2+`) dependent, complete with impact percentage, propagation depth, and one-click jump navigation.
- **Tarjan SCC Circular Dependency Detector**: Detects exact dependency loops (`A → B → C → A`) in `O(V + E)` time and isolates them directly on the dependency graph.
- **Architectural Drafting Canvas (Light & Dark Themes)**:
  - Tactile module cards connected by curved Bézier edges (reciprocal cycles bend cleanly apart)
  - 3 layouts: **Organic**, **Hierarchy**, and **Concentric**
  - 4 color lenses: **Cluster**, **Risk**, **Impact**, and **Stability**
  - Instant search (`/`), wireframe minimap, node dragging, and inline **Source Preview**
- **5-Pillar Architecture Health Score (`A+` to `F`)**: Scores Acyclicity, Modularity & Coupling (Robert C. Martin's Instability `I = Ce / (Ca + Ce)`), Complexity & Size, Hygiene & Dead Code, and Blast Radius Resilience.
- **CI Quality Gates**: Fail pull requests automatically with `--max-cycles 0` and `--min-health 80`.
- **One-Click `ARCHITECTURE.md` Export**: Generates a repository-ready Markdown document with a Shields.io health badge, Mermaid `flowchart LR` graph, hotspot table, and actionable recommendations.
- **Multi-Language & Zero Dependencies**: Parses JS, TS, JSX, TSX, MJS, CJS, Python, CSS, and HTML (plus `tsconfig.json` / `jsconfig.json` path aliases) using pure Node.js built-ins.

---

## Quick Start

Requires **Node.js 20+**. No `npm install` needed.

```bash
git clone https://github.com/fkalsasx/reporay.git
cd reporay

# 1. Launch the interactive studio with the built-in e-commerce demo repo
npm start

# 2. Or inspect RepoRay's own clean architecture
npm run self

# 3. Or point RepoRay at any local repository on your machine
node bin/reporay.js serve /path/to/your/project
```

Open **http://127.0.0.1:4173** in your browser.

---

## CLI Usage

```bash
# Launch interactive Web Studio (default port: 4173)
node bin/reporay.js serve [dir] --port 4173

# Print terminal architecture audit
node bin/reporay.js scan [dir]

# Output structured JSON
node bin/reporay.js scan [dir] --json

# Enforce CI quality gates (exits with code 1 on violation)
node bin/reporay.js scan . --ignore examples --max-cycles 0 --min-health 80

# Generate GitHub-ready ARCHITECTURE.md with Mermaid graph
node bin/reporay.js report . --ignore examples --out ARCHITECTURE.md
```

---

## Project Structure

```text
reporay/
├── bin/reporay.js              # CLI entrypoint (serve, scan, report, CI gates)
├── src/
│   ├── analyzer/
│   │   ├── scanner.js          # Workspace walker, .gitignore & tsconfig alias loader
│   │   ├── parser.js           # Comment- & template-safe multi-language parser
│   │   ├── resolver.js         # Relative, index, TS-ESM, alias & Python resolver
│   │   ├── graph.js            # Tarjan SCC cycle extractor, BFS blast radius, coupling
│   │   ├── scorer.js           # 5-pillar architecture health grading & hotspots
│   │   └── index.js            # End-to-end analysis pipeline
│   ├── reporters/
│   │   ├── terminal.js         # ANSI terminal report formatter
│   │   └── markdown.js         # Markdown + Mermaid diagram exporter
│   └── server/
│       └── server.js           # Localhost HTTP server & workspace-confined file API
├── public/                     # Zero-build interactive Canvas Studio (Light & Dark)
├── examples/nebula-commerce/   # Realistic multi-service demo repo with cycles & hotspots
├── docs/preview.png            # Studio interface preview
└── test/analyzer.test.js       # Native node:test unit & HTTP security test suite
```

---

## Testing

```bash
npm test
```

Covers multi-language import/complexity parsing, template-literal edge cases, Tarjan SCC cycle detection, BFS blast radius accuracy, self-architecture validation, Markdown/Mermaid generation, and API path-traversal protection (`403`).

---

## License

[MIT](./LICENSE)
