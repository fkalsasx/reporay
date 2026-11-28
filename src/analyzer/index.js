import { performance } from 'node:perf_hooks';
import { scanWorkspace } from './scanner.js';
import { parseFile } from './parser.js';
import { resolveAllImports } from './resolver.js';
import { buildDependencyGraph } from './graph.js';
import { scoreArchitecture } from './scorer.js';

export async function analyzeDirectory(rootDir, options = {}) {
  const startedAt = performance.now();

  const workspace = await scanWorkspace(rootDir, options);
  const parsedFiles = workspace.files.map((file) => parseFile(file));
  const { edges, brokenImports, externals } = resolveAllImports(
    parsedFiles,
    workspace.aliases
  );
  const graph = buildDependencyGraph(parsedFiles, edges);
  const health = scoreArchitecture({
    nodes: graph.nodes,
    edges: graph.edges,
    cycles: graph.cycles,
    brokenImports,
  });

  // Language breakdown
  const languageCounts = new Map();
  let totalCodeLines = 0;
  let totalLines = 0;
  let totalComplexity = 0;
  let totalTodos = 0;

  for (const node of graph.nodes) {
    totalCodeLines += node.codeLines;
    totalLines += node.totalLines;
    totalComplexity += node.complexity;
    totalTodos += node.todos.length;

    if (!languageCounts.has(node.language)) {
      languageCounts.set(node.language, { language: node.language, files: 0, codeLines: 0 });
    }
    const bucket = languageCounts.get(node.language);
    bucket.files += 1;
    bucket.codeLines += node.codeLines;
  }

  const languages = [...languageCounts.values()].sort((a, b) => b.codeLines - a.codeLines);
  const durationMs = Number((performance.now() - startedAt).toFixed(1));

  return {
    meta: {
      tool: 'RepoRay',
      version: '1.0.0',
      analyzedAt: new Date().toISOString(),
      durationMs,
      rootDir: workspace.rootDir,
      projectName: workspace.projectName,
      skipped: workspace.skipped,
    },
    summary: {
      totalFiles: graph.nodes.length,
      totalEdges: graph.edges.length,
      totalCodeLines,
      totalLines,
      avgComplexity: Number((totalComplexity / Math.max(1, graph.nodes.length)).toFixed(1)),
      cycleCount: graph.cycles.length,
      orphanCount: health.orphans.length,
      brokenImportCount: brokenImports.length,
      externalDepCount: externals.length,
      todoCount: totalTodos,
      clusterCount: graph.clusters.length,
      healthScore: health.overallScore,
      healthGrade: health.grade,
    },
    health,
    languages,
    clusters: graph.clusters,
    cycles: graph.cycles,
    brokenImports,
    externals,
    nodes: graph.nodes,
    edges: graph.edges,
  };
}
