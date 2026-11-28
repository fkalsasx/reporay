#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { analyzeDirectory } from '../src/analyzer/index.js';
import { formatTerminalReport } from '../src/reporters/terminal.js';
import { formatMarkdownReport } from '../src/reporters/markdown.js';
import { createAppServer } from '../src/server/server.js';

function printHelp() {
  console.log(`
RepoRay — Zero-Dependency Codebase X-Ray & Blast Radius Analyzer

Usage:
  reporay serve [dir] [--port 4173]           Launch interactive Web UI
  reporay scan  [dir] [options]               Run CLI architecture audit
  reporay report [dir] [--out ARCHITECTURE.md] Generate Markdown + Mermaid report

Scan Options:
  --json                 Output raw JSON report
  --ignore <dir>         Comma-separated folders or files to exclude
  --max-cycles <n>       Exit with code 1 if circular dependencies exceed <n>
  --min-health <score>   Exit with code 1 if health score falls below <score>
  --no-color             Disable ANSI color output
  -h, --help             Show this help message

Examples:
  reporay serve .
  reporay scan ./examples/nebula-commerce
  reporay scan . --max-cycles 0 --min-health 80
  reporay report . --out ARCHITECTURE.md
`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let command = 'serve';
  const positionals = [];
  const flags = {};

  if (args.length > 0 && !args[0].startsWith('-')) {
    const maybeCmd = args[0];
    if (['serve', 'scan', 'report', 'help'].includes(maybeCmd)) {
      command = maybeCmd;
      args.shift();
    }
  }

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '-h' || token === '--help') {
      flags.help = true;
    } else if (token === '--json') {
      flags.json = true;
    } else if (token === '--no-color') {
      flags.noColor = true;
    } else if (token === '--port' && args[i + 1]) {
      flags.port = Number(args[++i]);
    } else if (token === '--out' && args[i + 1]) {
      flags.out = args[++i];
    } else if (token === '--ignore' && args[i + 1]) {
      const items = args[++i].split(',').map((s) => s.trim()).filter(Boolean);
      flags.ignore = [...(flags.ignore || []), ...items];
    } else if (token === '--max-cycles' && args[i + 1]) {
      flags.maxCycles = Number(args[++i]);
    } else if (token === '--min-health' && args[i + 1]) {
      flags.minHealth = Number(args[++i]);
    } else if (!token.startsWith('-')) {
      positionals.push(token);
    }
  }

  return {
    command,
    targetDir: path.resolve(positionals[0] || process.cwd()),
    flags,
  };
}

async function main() {
  const { command, targetDir, flags } = parseArgs(process.argv);

  if (flags.help || command === 'help') {
    printHelp();
    process.exit(0);
  }

  if (command === 'scan') {
    const report = await analyzeDirectory(targetDir, { ignore: flags.ignore });
    if (flags.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatTerminalReport(report, { color: !flags.noColor }));
    }

    let failed = false;
    if (
      typeof flags.maxCycles === 'number' &&
      !Number.isNaN(flags.maxCycles) &&
      report.summary.cycleCount > flags.maxCycles
    ) {
      console.error(
        `CI Gate Failed: found ${report.summary.cycleCount} circular dependencies (max allowed: ${flags.maxCycles}).`
      );
      failed = true;
    }

    if (
      typeof flags.minHealth === 'number' &&
      !Number.isNaN(flags.minHealth) &&
      report.summary.healthScore < flags.minHealth
    ) {
      console.error(
        `CI Gate Failed: health score ${report.summary.healthScore} is below minimum ${flags.minHealth}.`
      );
      failed = true;
    }

    process.exit(failed ? 1 : 0);
  }

  if (command === 'report') {
    const report = await analyzeDirectory(targetDir, { ignore: flags.ignore });
    const md = formatMarkdownReport(report);
    if (flags.out) {
      const outPath = path.resolve(flags.out);
      await fs.writeFile(outPath, md, 'utf8');
      console.log(`Wrote architecture report to ${outPath}`);
    } else {
      console.log(md);
    }
    process.exit(0);
  }

  if (command === 'serve') {
    const port = Number.isFinite(flags.port) ? flags.port : 4173;
    const app = await createAppServer({ targetDir, port });
    const info = await app.listen();
    console.log('');
    console.log(`  RepoRay X-Ray Studio running at ${info.url}`);
    console.log(`  Analyzing workspace: ${targetDir}`);
    console.log('  Press Ctrl+C to stop.');
    console.log('');
  }
}

main().catch((err) => {
  console.error(`RepoRay error: ${err?.message || err}`);
  process.exit(1);
});
