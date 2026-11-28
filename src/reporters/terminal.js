const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  magenta: '\x1b[35m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
};

function color(code, text, useColor) {
  return useColor ? `${code}${text}${ANSI.reset}` : String(text);
}

function scoreColor(score) {
  if (score >= 85) return ANSI.green;
  if (score >= 65) return ANSI.yellow;
  return ANSI.red;
}

function renderBar(score, width = 20, useColor = true) {
  const filled = Math.round((score / 100) * width);
  const empty = Math.max(0, width - filled);
  const bar = `${'#'.repeat(filled)}${'-'.repeat(empty)}`;
  return color(scoreColor(score), `[${bar}]`, useColor);
}

function padRight(str, len) {
  const s = String(str);
  return s.length >= len ? s.slice(0, len - 1) + '…' : s + ' '.repeat(len - s.length);
}

export function formatTerminalReport(report, options = {}) {
  const useColor = options.color !== false && process.stdout.isTTY !== false;
  const { meta, summary, health, cycles, brokenImports } = report;
  const lines = [];

  lines.push('');
  lines.push(
    color(ANSI.cyan + ANSI.bold, '  REPORAY', useColor) +
      color(ANSI.gray, ` v${meta.version} — Codebase X-Ray & Blast Radius Analyzer`, useColor)
  );
  lines.push(
    color(ANSI.gray, `  Target: ${meta.rootDir} (${meta.durationMs} ms)`, useColor)
  );
  lines.push(color(ANSI.gray, '  ' + '='.repeat(68), useColor));

  // Health headline
  const gradeTone = scoreColor(summary.healthScore);
  lines.push(
    `  Architecture Health : ${color(gradeTone + ANSI.bold, `${summary.healthScore}/100 (${summary.healthGrade})`, useColor)}`
  );
  lines.push(
    `  Topology            : ${summary.totalFiles} modules | ${summary.totalEdges} edges | ${summary.clusterCount} clusters | ${summary.totalCodeLines.toLocaleString()} LOC`
  );
  lines.push(
    `  Diagnostics         : ` +
      color(summary.cycleCount > 0 ? ANSI.red : ANSI.green, `${summary.cycleCount} cycles`, useColor) +
      ' | ' +
      color(summary.brokenImportCount > 0 ? ANSI.red : ANSI.green, `${summary.brokenImportCount} broken imports`, useColor) +
      ' | ' +
      color(summary.orphanCount > 0 ? ANSI.yellow : ANSI.green, `${summary.orphanCount} orphans`, useColor) +
      ` | ${summary.todoCount} TODOs`
  );
  lines.push('');

  // Pillars
  lines.push(color(ANSI.bold, '  HEALTH PILLARS', useColor));
  const pillarRows = [
    ['Acyclicity', health.pillars.acyclicity],
    ['Modularity', health.pillars.modularity],
    ['Complexity', health.pillars.complexity],
    ['Hygiene', health.pillars.hygiene],
    ['Resilience', health.pillars.resilience],
  ];
  for (const [label, val] of pillarRows) {
    lines.push(
      `  ${padRight(label, 14)} ${renderBar(val, 24, useColor)} ${String(val).padStart(3)}%`
    );
  }
  lines.push('');

  // Top hotspots
  lines.push(color(ANSI.bold, '  TOP RISK HOTSPOTS (Risk | Complexity | Blast Radius | Module)', useColor));
  for (const h of health.hotspots.slice(0, 8)) {
    const tone =
      h.riskLevel === 'critical'
        ? ANSI.red
        : h.riskLevel === 'warning'
        ? ANSI.yellow
        : ANSI.green;
    const cycleTag = h.inCycle ? color(ANSI.red, ' [CYCLE]', useColor) : '';
    lines.push(
      `  ${color(tone + ANSI.bold, String(h.riskScore).padStart(3), useColor)}/100` +
        `  cc:${String(h.complexity).padStart(3)}` +
        `  blast:${String(h.blastPercent.toFixed(0)).padStart(3)}% (${String(h.blastTotal).padStart(2)})` +
        `  ${h.id}${cycleTag}`
    );
  }
  lines.push('');

  // Circular dependencies
  if (cycles.length > 0) {
    lines.push(color(ANSI.red + ANSI.bold, `  CIRCULAR DEPENDENCIES (${cycles.length})`, useColor));
    for (const c of cycles.slice(0, 8)) {
      lines.push(`  • ${color(ANSI.red, c.path.join(' -> '), useColor)}`);
    }
    if (cycles.length > 8) {
      lines.push(color(ANSI.gray, `  ... and ${cycles.length - 8} more cycles`, useColor));
    }
    lines.push('');
  }

  // Broken imports
  if (brokenImports.length > 0) {
    lines.push(color(ANSI.red + ANSI.bold, `  BROKEN LOCAL IMPORTS (${brokenImports.length})`, useColor));
    for (const b of brokenImports.slice(0, 6)) {
      lines.push(`  • ${b.source}:${b.line} -> "${b.specifier}"`);
    }
    lines.push('');
  }

  // Recommendations
  lines.push(color(ANSI.bold, '  RECOMMENDATIONS', useColor));
  for (const rec of health.recommendations) {
    const badge =
      rec.severity === 'critical'
        ? color(ANSI.red + ANSI.bold, '[CRITICAL]', useColor)
        : rec.severity === 'warning'
        ? color(ANSI.yellow + ANSI.bold, '[WARNING] ', useColor)
        : color(ANSI.cyan + ANSI.bold, '[INFO]    ', useColor);
    lines.push(`  ${badge} ${rec.title}`);
    lines.push(color(ANSI.gray, `             ${rec.detail}`, useColor));
  }
  lines.push('');

  return lines.join('\n');
}
