function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function gradeFromScore(score) {
  if (score >= 95) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 85) return 'A-';
  if (score >= 80) return 'B+';
  if (score >= 74) return 'B';
  if (score >= 65) return 'C';
  if (score >= 52) return 'D';
  return 'F';
}

function computeFileRiskScore(node, brokenCount) {
  // Weighted 0-100 risk score measuring refactoring danger
  const complexityRisk = clamp((node.complexity / 45) * 32, 0, 32);
  const sizeRisk = clamp((node.codeLines / 450) * 18, 0, 18);
  const blastRisk = clamp((node.blastRadius.percentage / 65) * 24, 0, 24);
  const couplingRisk = clamp(((node.fanOut - 4) / 10) * 10, 0, 10);
  const cycleRisk = node.inCycle ? 14 : 0;
  const brokenRisk = Math.min(10, brokenCount * 5);
  const todoRisk = Math.min(6, node.todos.length * 1.5);

  return Math.round(
    clamp(
      complexityRisk + sizeRisk + blastRisk + couplingRisk + cycleRisk + brokenRisk + todoRisk,
      0,
      100
    )
  );
}

export function scoreArchitecture({ nodes, edges, cycles, brokenImports }) {
  const totalFiles = Math.max(1, nodes.length);
  const brokenByFile = new Map();
  for (const item of brokenImports) {
    brokenByFile.set(item.source, (brokenByFile.get(item.source) || 0) + 1);
  }

  for (const node of nodes) {
    const broken = brokenByFile.get(node.id) || 0;
    node.brokenImportCount = broken;
    node.riskScore = computeFileRiskScore(node, broken);
    node.riskLevel =
      node.riskScore >= 65 ? 'critical' : node.riskScore >= 38 ? 'warning' : 'healthy';
  }

  // 1. Acyclicity (0-100)
  const cyclicNodeRatio = nodes.filter((n) => n.inCycle).length / totalFiles;
  const acyclicityScore = Math.round(
    clamp(100 - cycles.length * 14 - cyclicNodeRatio * 40, 0, 100)
  );

  // 2. Modularity & Coupling (0-100)
  const avgFanOut =
    nodes.reduce((sum, n) => sum + n.fanOut, 0) / totalFiles;
  const godFiles = nodes.filter((n) => n.fanOut >= 10 || n.fanIn >= 12);
  const modularityScore = Math.round(
    clamp(100 - Math.max(0, avgFanOut - 3.5) * 9 - godFiles.length * 8, 0, 100)
  );

  // 3. Complexity & Size (0-100)
  const highComplexity = nodes.filter((n) => n.complexity >= 30);
  const oversized = nodes.filter((n) => n.codeLines >= 450);
  const complexityScore = Math.round(
    clamp(
      100 -
        (highComplexity.length / totalFiles) * 75 -
        (oversized.length / totalFiles) * 45,
      0,
      100
    )
  );

  // 4. Hygiene & Dead Code (0-100)
  const orphans = nodes.filter((n) => n.isOrphan);
  const totalTodos = nodes.reduce((sum, n) => sum + n.todos.length, 0);
  const hygieneScore = Math.round(
    clamp(
      100 -
        brokenImports.length * 10 -
        (orphans.length / totalFiles) * 50 -
        Math.min(20, totalTodos * 1.5),
      0,
      100
    )
  );

  // 5. Blast Radius Resilience (0-100)
  const criticalBottlenecks = nodes.filter(
    (n) => n.blastRadius.percentage >= 50 && n.complexity >= 20
  );
  const maxBlast = nodes.reduce((m, n) => Math.max(m, n.blastRadius.percentage), 0);
  const resilienceScore = Math.round(
    clamp(
      100 - criticalBottlenecks.length * 14 - Math.max(0, maxBlast - 55) * 0.5,
      0,
      100
    )
  );

  const overallScore = Math.round(
    acyclicityScore * 0.28 +
      modularityScore * 0.22 +
      complexityScore * 0.2 +
      hygieneScore * 0.16 +
      resilienceScore * 0.14
  );

  const grade = gradeFromScore(overallScore);

  const hotspots = [...nodes]
    .sort((a, b) => b.riskScore - a.riskScore || b.blastRadius.totalCount - a.blastRadius.totalCount)
    .slice(0, 15)
    .map((n) => ({
      id: n.id,
      cluster: n.cluster,
      riskScore: n.riskScore,
      riskLevel: n.riskLevel,
      complexity: n.complexity,
      codeLines: n.codeLines,
      fanIn: n.fanIn,
      fanOut: n.fanOut,
      blastTotal: n.blastRadius.totalCount,
      blastPercent: n.blastRadius.percentage,
      inCycle: n.inCycle,
    }));

  const recommendations = [];

  if (cycles.length > 0) {
    recommendations.push({
      severity: 'critical',
      category: 'Circular Dependencies',
      title: `Break ${cycles.length} circular dependency ${cycles.length === 1 ? 'cycle' : 'cycles'}`,
      detail: `Shortest cycle: ${cycles[0].path.join(' -> ')}. Extract shared types/contracts into an interface module or invert one dependency via callbacks/DI.`,
      files: cycles[0].nodes,
    });
  }

  if (brokenImports.length > 0) {
    recommendations.push({
      severity: 'critical',
      category: 'Broken Imports',
      title: `Fix ${brokenImports.length} unresolved local ${brokenImports.length === 1 ? 'import' : 'imports'}`,
      detail: `${brokenImports[0].source}:${brokenImports[0].line} imports "${brokenImports[0].specifier}" which does not match any module in the workspace.`,
      files: [...new Set(brokenImports.map((b) => b.source))].slice(0, 5),
    });
  }

  if (criticalBottlenecks.length > 0) {
    const top = [...criticalBottlenecks].sort(
      (a, b) => b.blastRadius.percentage - a.blastRadius.percentage
    )[0];
    recommendations.push({
      severity: 'warning',
      category: 'Blast Radius Bottleneck',
      title: `De-risk high-impact module "${top.id}"`,
      detail: `Changing ${top.id} impacts ${top.blastRadius.totalCount} modules (${top.blastRadius.percentage}% of the codebase) while carrying cyclomatic complexity ${top.complexity}. Split pure utilities from stateful logic and add unit tests.`,
      files: criticalBottlenecks.slice(0, 4).map((n) => n.id),
    });
  }

  if (orphans.length > 0) {
    recommendations.push({
      severity: 'warning',
      category: 'Dead / Orphan Modules',
      title: `Review ${orphans.length} unreferenced ${orphans.length === 1 ? 'module' : 'modules'}`,
      detail: `Modules like ${orphans.slice(0, 3).map((o) => o.id).join(', ')} have zero incoming imports. Delete unused code or document them as standalone entry points.`,
      files: orphans.slice(0, 6).map((o) => o.id),
    });
  }

  if (highComplexity.length > 0) {
    const hardest = [...highComplexity].sort((a, b) => b.complexity - a.complexity)[0];
    recommendations.push({
      severity: 'info',
      category: 'Complexity Hotspots',
      title: `Refactor ${highComplexity.length} high-complexity ${highComplexity.length === 1 ? 'file' : 'files'}`,
      detail: `"${hardest.id}" has cyclomatic complexity ${hardest.complexity} across ${hardest.codeLines} LOC. Extract cohesive helper functions to keep branches shallow.`,
      files: highComplexity.slice(0, 5).map((n) => n.id),
    });
  }

  if (recommendations.length === 0) {
    recommendations.push({
      severity: 'info',
      category: 'Clean Architecture',
      title: 'Architecture passes all structural checks',
      detail: `Zero dependency cycles, zero broken imports, and balanced coupling across ${nodes.length} modules and ${edges.length} edges.`,
      files: [],
    });
  }

  return {
    overallScore,
    grade,
    pillars: {
      acyclicity: acyclicityScore,
      modularity: modularityScore,
      complexity: complexityScore,
      hygiene: hygieneScore,
      resilience: resilienceScore,
    },
    hotspots,
    orphans: orphans.map((o) => ({
      id: o.id,
      cluster: o.cluster,
      codeLines: o.codeLines,
      language: o.language,
    })),
    recommendations,
  };
}
