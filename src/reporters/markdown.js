function sanitizeMermaidId(str) {
  return 'n_' + str.replace(/[^A-Za-z0-9]/g, '_');
}

function escapeMermaidLabel(str) {
  return str.replace(/"/g, "'");
}

function badgeColor(score) {
  if (score >= 90) return '10b981';
  if (score >= 75) return '22d3ee';
  if (score >= 60) return 'f59e0b';
  return 'f43f5e';
}

export function formatMarkdownReport(report) {
  const { meta, summary, health, clusters, cycles, brokenImports, nodes, edges } = report;
  const lines = [];

  const encodedGrade = encodeURIComponent(`${summary.healthScore}/100 (${summary.healthGrade})`);
  const badgeUrl = `https://img.shields.io/badge/Architecture_Health-${encodedGrade}-${badgeColor(summary.healthScore)}?style=for-the-badge`;

  lines.push(`# Architecture X-Ray — \`${meta.projectName}\``);
  lines.push('');
  lines.push(`![Architecture Health](${badgeUrl})`);
  lines.push('');
  lines.push(
    `> Generated automatically by **RepoRay v${meta.version}** on ${meta.analyzedAt} in **${meta.durationMs} ms**.`
  );
  lines.push('');

  // Overview table
  lines.push('## Summary Metrics');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('| --- | ---: |');
  lines.push(`| Health Score | **${summary.healthScore}/100 (${summary.healthGrade})** |`);
  lines.push(`| Source Modules | ${summary.totalFiles} |`);
  lines.push(`| Internal Dependencies | ${summary.totalEdges} |`);
  lines.push(`| Code Lines (LOC) | ${summary.totalCodeLines.toLocaleString()} |`);
  lines.push(`| Avg Cyclomatic Complexity | ${summary.avgComplexity} |`);
  lines.push(`| Circular Dependencies | ${summary.cycleCount} |`);
  lines.push(`| Orphan / Unreferenced Modules | ${summary.orphanCount} |`);
  lines.push(`| Broken Local Imports | ${summary.brokenImportCount} |`);
  lines.push(`| External Packages | ${summary.externalDepCount} |`);
  lines.push('');

  // Pillars
  lines.push('## Health Pillars');
  lines.push('');
  lines.push('| Pillar | Score |');
  lines.push('| --- | ---: |');
  lines.push(`| Acyclicity | ${health.pillars.acyclicity}% |`);
  lines.push(`| Modularity & Coupling | ${health.pillars.modularity}% |`);
  lines.push(`| Complexity & Size | ${health.pillars.complexity}% |`);
  lines.push(`| Hygiene & Dead Code | ${health.pillars.hygiene}% |`);
  lines.push(`| Blast Radius Resilience | ${health.pillars.resilience}% |`);
  lines.push('');

  // Mermaid dependency graph (capped to top 35 most connected nodes for crisp rendering)
  lines.push('## Dependency Graph');
  lines.push('');
  const rankedNodes = [...nodes]
    .sort((a, b) => b.fanIn + b.fanOut - (a.fanIn + a.fanOut) || b.riskScore - a.riskScore)
    .slice(0, 35);
  const includedIds = new Set(rankedNodes.map((n) => n.id));
  const includedEdges = edges.filter(
    (e) => includedIds.has(e.source) && includedIds.has(e.target)
  );

  lines.push('```mermaid');
  lines.push('flowchart LR');

  const byCluster = new Map();
  for (const node of rankedNodes) {
    if (!byCluster.has(node.cluster)) byCluster.set(node.cluster, []);
    byCluster.get(node.cluster).push(node);
  }

  let subIdx = 0;
  for (const [clusterName, members] of byCluster.entries()) {
    subIdx += 1;
    lines.push(`  subgraph sg_${subIdx}["${escapeMermaidLabel(clusterName)}"]`);
    for (const node of members) {
      const mId = sanitizeMermaidId(node.id);
      const tag = node.inCycle ? ' [CYCLE]' : '';
      lines.push(`    ${mId}["${escapeMermaidLabel(node.name)}${tag}"]`);
    }
    lines.push('  end');
  }

  for (const edge of includedEdges) {
    const src = sanitizeMermaidId(edge.source);
    const dst = sanitizeMermaidId(edge.target);
    const arrow = edge.inCycle ? '-. cycle .->' : '-->';
    lines.push(`  ${src} ${arrow} ${dst}`);
  }
  lines.push('```');
  lines.push('');

  // Clusters
  lines.push('## Module Clusters');
  lines.push('');
  lines.push('| Cluster | Files | Code Lines | Avg Complexity | Cyclic Files |');
  lines.push('| --- | ---: | ---: | ---: | ---: |');
  for (const c of clusters) {
    lines.push(
      `| \`${c.name}\` | ${c.fileCount} | ${c.codeLines.toLocaleString()} | ${c.avgComplexity} | ${c.cycleFiles} |`
    );
  }
  lines.push('');

  // Top hotspots
  lines.push('## Top Risk Hotspots');
  lines.push('');
  lines.push('| Module | Risk | Complexity | LOC | Fan-In | Fan-Out | Blast Radius |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const h of health.hotspots.slice(0, 10)) {
    lines.push(
      `| \`${h.id}\` | **${h.riskScore}** | ${h.complexity} | ${h.codeLines} | ${h.fanIn} | ${h.fanOut} | ${h.blastTotal} (${h.blastPercent}%) |`
    );
  }
  lines.push('');

  // Cycles
  if (cycles.length > 0) {
    lines.push('## Circular Dependencies');
    lines.push('');
    for (const c of cycles) {
      lines.push(`- **${c.id}** (length ${c.length}): \`${c.path.join(' -> ')}\``);
    }
    lines.push('');
  }

  if (brokenImports.length > 0) {
    lines.push('## Broken Local Imports');
    lines.push('');
    for (const b of brokenImports) {
      lines.push(`- \`${b.source}:${b.line}\` -> \`${b.specifier}\``);
    }
    lines.push('');
  }

  // Recommendations
  lines.push('## Recommendations');
  lines.push('');
  for (const rec of health.recommendations) {
    lines.push(`- **[${rec.severity.toUpperCase()}] ${rec.title}**: ${rec.detail}`);
  }
  lines.push('');

  return lines.join('\n');
}
