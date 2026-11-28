import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFile } from '../src/analyzer/parser.js';
import { findStronglyConnectedComponents, buildDependencyGraph } from '../src/analyzer/graph.js';
import { analyzeDirectory } from '../src/analyzer/index.js';
import { formatMarkdownReport } from '../src/reporters/markdown.js';
import { formatTerminalReport } from '../src/reporters/terminal.js';
import { createAppServer } from '../src/server/server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPORAY_ROOT = path.resolve(__dirname, '..');
const DEMO_DIR = path.join(REPORAY_ROOT, 'examples', 'nebula-commerce');

test('parser strips comments and extracts JS/TS imports, complexity, and TODOs', () => {
  const source = `
    // import fake from './ignored.js';
    /* require('./also-ignored.js') */
    const embeddedSnippet = \`import ghost from './inside-template.js';\`;
    import { alpha } from './alpha.js';
    import fs from 'node:fs';
    const lazy = () => import('./lazy.js');

    // TODO: simplify branching
    export function evaluate(x, y) {
      if (x > 0 && y > 0) {
        return x > y ? x : y;
      }
      return 0;
    }
  `;

  const parsed = parseFile({
    id: 'src/sample.js',
    name: 'sample.js',
    ext: '.js',
    language: 'javascript',
    bytes: Buffer.byteLength(source),
    content: source,
  });

  const specs = parsed.rawImports.map((i) => i.specifier);
  assert.deepEqual(specs, ['./alpha.js', 'node:fs', './lazy.js']);
  assert.equal(parsed.exports.includes('evaluate'), true);
  assert.ok(parsed.complexity >= 4, `Expected complexity >= 4, got ${parsed.complexity}`);
  assert.equal(parsed.todos.length, 1);
  assert.equal(parsed.todos[0].type, 'TODO');
});

test('parser supports Python imports and functions', () => {
  const source = `
import os, json as j
from .utils import helper
# from .commented import nope

def run_job(items):
    for item in items:
        if item:
            return helper(item)
    return None
`;
  const parsed = parseFile({
    id: 'pkg/worker.py',
    name: 'worker.py',
    ext: '.py',
    language: 'python',
    bytes: Buffer.byteLength(source),
    content: source,
  });

  const specs = parsed.rawImports.map((i) => i.specifier);
  assert.deepEqual(specs, ['os', 'json', '.utils']);
  assert.deepEqual(parsed.exports, ['run_job']);
  assert.ok(parsed.complexity >= 3);
});

test('Tarjan SCC & graph engine detect cycles and compute accurate Blast Radius', () => {
  const files = ['core.js', 'a.js', 'b.js', 'c.js', 'leaf.js'].map((id) => ({
    id,
    name: id,
    ext: '.js',
    language: 'javascript',
    bytes: 100,
    totalLines: 20,
    codeLines: 15,
    commentLines: 2,
    blankLines: 3,
    complexity: 3,
    maxNesting: 2,
    functions: 1,
    exports: ['x'],
    todos: [],
    externalDeps: [],
    imports: [],
  }));

  // a -> b -> c -> a (3-node cycle); a -> core; leaf -> a
  const edges = [
    { source: 'a.js', target: 'b.js', kind: 'static', line: 1, specifier: './b.js' },
    { source: 'b.js', target: 'c.js', kind: 'static', line: 1, specifier: './c.js' },
    { source: 'c.js', target: 'a.js', kind: 'static', line: 1, specifier: './a.js' },
    { source: 'a.js', target: 'core.js', kind: 'static', line: 2, specifier: './core.js' },
    { source: 'leaf.js', target: 'a.js', kind: 'static', line: 1, specifier: './a.js' },
  ];

  const outgoing = new Map([
    ['core.js', []],
    ['a.js', ['b.js', 'core.js']],
    ['b.js', ['c.js']],
    ['c.js', ['a.js']],
    ['leaf.js', ['a.js']],
  ]);

  const sccs = findStronglyConnectedComponents(
    files.map((f) => f.id),
    outgoing
  );
  const nonTrivial = sccs.filter((c) => c.length > 1);
  assert.equal(nonTrivial.length, 1);
  assert.equal(nonTrivial[0].length, 3);

  const graph = buildDependencyGraph(files, edges);
  assert.equal(graph.cycles.length, 1);
  assert.equal(graph.cycles[0].length, 3);

  const core = graph.nodes.find((n) => n.id === 'core.js');
  // Direct dependent: a.js; transitive dependents: c.js, b.js, leaf.js -> 4/4 = 100%
  assert.equal(core.blastRadius.directCount, 1);
  assert.equal(core.blastRadius.totalCount, 4);
  assert.equal(core.blastRadius.percentage, 100);
});

test('analyzes nebula-commerce demo workspace with cycles, orphans, Python, and blast radius', async () => {
  const report = await analyzeDirectory(DEMO_DIR);

  assert.ok(report.summary.totalFiles >= 14);
  assert.ok(report.summary.cycleCount >= 2, `Expected >= 2 cycles, got ${report.summary.cycleCount}`);
  assert.ok(
    report.health.orphans.some((o) => o.id.includes('deprecated-tax-calc.js')),
    'Expected deprecated-tax-calc.js to be flagged as orphan'
  );
  assert.ok(
    report.edges.some(
      (e) => e.source === 'analytics/forecast.py' && e.target === 'analytics/metrics.py'
    ),
    'Expected Python relative import edge between forecast.py and metrics.py'
  );

  const logger = report.nodes.find((n) => n.id === 'src/core/logger.js');
  assert.ok(logger, 'Expected src/core/logger.js node');
  assert.ok(logger.blastRadius.percentage >= 50, 'Logger should have high blast radius');

  const md = formatMarkdownReport(report);
  assert.ok(md.includes('```mermaid'));
  assert.ok(md.includes('flowchart LR'));

  const term = formatTerminalReport(report, { color: false });
  assert.ok(term.includes('REPORAY'));
  assert.ok(term.includes('CIRCULAR DEPENDENCIES'));
});

test('RepoRay self-scan passes strict cycle-free architecture health bar', async () => {
  const report = await analyzeDirectory(REPORAY_ROOT, { ignore: ['examples'] });
  assert.equal(report.summary.cycleCount, 0, 'RepoRay itself must have 0 circular dependencies');
  assert.equal(report.summary.brokenImportCount, 0, 'RepoRay itself must have 0 broken imports');
  assert.ok(
    report.summary.healthScore >= 85,
    `Expected RepoRay self health >= 85, got ${report.summary.healthScore}`
  );
});

test('HTTP server serves API endpoints and blocks path traversal', async () => {
  const app = await createAppServer({ targetDir: DEMO_DIR, port: 0 });
  const { url } = await app.listen();

  try {
    const presetsRes = await fetch(`${url}/api/presets`);
    assert.equal(presetsRes.status, 200);
    const presetsData = await presetsRes.json();
    assert.ok(presetsData.presets.length >= 2);

    const analyzeRes = await fetch(`${url}/api/analyze`);
    assert.equal(analyzeRes.status, 200);
    const analyzeData = await analyzeRes.json();
    assert.equal(analyzeData.meta.projectName, 'nebula-commerce');

    const reportRes = await fetch(`${url}/api/report`);
    assert.equal(reportRes.status, 200);
    const reportData = await reportRes.json();
    assert.ok(reportData.markdown.includes('```mermaid'));

    const validFileRes = await fetch(
      `${url}/api/file?root=${encodeURIComponent(DEMO_DIR)}&file=src/core/config.js`
    );
    assert.equal(validFileRes.status, 200);
    const validFile = await validFileRes.json();
    assert.ok(validFile.content.includes('CONFIG'));

    // Security check: path traversal must return 403
    const traversalRes = await fetch(
      `${url}/api/file?root=${encodeURIComponent(DEMO_DIR)}&file=../../package.json`
    );
    assert.equal(traversalRes.status, 403);
  } finally {
    await app.close();
  }
});
