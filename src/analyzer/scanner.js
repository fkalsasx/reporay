import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'coverage',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.venv',
  'venv',
  'env',
  'vendor',
  'target',
  '.idea',
  '.vscode',
  '.cache',
  '.turbo',
  'tmp',
]);

export const EXTENSION_TO_LANGUAGE = new Map([
  ['.js', 'javascript'],
  ['.mjs', 'javascript'],
  ['.cjs', 'javascript'],
  ['.jsx', 'jsx'],
  ['.ts', 'typescript'],
  ['.mts', 'typescript'],
  ['.cts', 'typescript'],
  ['.tsx', 'tsx'],
  ['.py', 'python'],
  ['.css', 'css'],
  ['.scss', 'css'],
  ['.less', 'css'],
  ['.html', 'html'],
  ['.htm', 'html'],
]);

export function toPosixPath(p) {
  return p.split(path.sep).join('/');
}

async function loadGitignoreRules(rootDir) {
  const ignorePath = path.join(rootDir, '.gitignore');
  try {
    const raw = await fs.readFile(ignorePath, 'utf8');
    const patterns = [];
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || line.startsWith('!')) continue;
      patterns.push(line.replace(/\/$/, ''));
    }
    return patterns;
  } catch {
    return [];
  }
}

function matchesGitignore(relPosix, name, patterns) {
  for (const pat of patterns) {
    if (!pat.includes('*') && !pat.includes('/')) {
      if (name === pat || relPosix === pat || relPosix.startsWith(`${pat}/`)) {
        return true;
      }
    } else if (!pat.includes('*') && pat.includes('/')) {
      const clean = pat.replace(/^\//, '');
      if (relPosix === clean || relPosix.startsWith(`${clean}/`)) {
        return true;
      }
    } else {
      const regexStr =
        '^' +
        pat
          .replace(/[.+^${}()|[\]\\]/g, '\\$&')
          .replace(/\*\*/g, '.*')
          .replace(/\*/g, '[^/]*') +
        '$';
      const re = new RegExp(regexStr);
      if (re.test(relPosix) || re.test(name)) {
        return true;
      }
    }
  }
  return false;
}

export async function loadPathAliases(rootDir) {
  for (const filename of ['tsconfig.json', 'jsconfig.json']) {
    const full = path.join(rootDir, filename);
    try {
      const raw = await fs.readFile(full, 'utf8');
      const stripped = raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/,\s*([}\]])/g, '$1');
      const parsed = JSON.parse(stripped);
      const paths = parsed?.compilerOptions?.paths;
      const baseUrl = parsed?.compilerOptions?.baseUrl || '.';
      if (paths && typeof paths === 'object') {
        const aliases = [];
        for (const [aliasPattern, targets] of Object.entries(paths)) {
          if (!Array.isArray(targets) || targets.length === 0) continue;
          const prefix = aliasPattern.replace(/\*$/, '');
          const targetPrefix = toPosixPath(
            path.join(baseUrl, String(targets[0]).replace(/\*$/, ''))
          ).replace(/^\.\//, '');
          aliases.push({ prefix, targetPrefix });
        }
        return aliases;
      }
    } catch {
      // Ignore missing or malformed config
    }
  }
  return [];
}

export async function scanWorkspace(rootDir, options = {}) {
  const absRoot = path.resolve(rootDir);
  const maxFiles = options.maxFiles ?? 1500;
  const maxFileBytes = options.maxFileBytes ?? 512 * 1024;
  const extraIgnore = new Set(options.ignore || []);
  const gitignorePatterns =
    options.respectGitignore === false ? [] : await loadGitignoreRules(absRoot);

  const files = [];
  const skipped = { tooLarge: 0, ignored: 0, limitReached: false };

  async function walk(currentDir) {
    if (files.length >= maxFiles) {
      skipped.limitReached = true;
      return;
    }

    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (files.length >= maxFiles) {
        skipped.limitReached = true;
        return;
      }

      const fullPath = path.join(currentDir, entry.name);
      const relPosix = toPosixPath(path.relative(absRoot, fullPath));

      if (entry.isDirectory()) {
        if (
          DEFAULT_IGNORE_DIRS.has(entry.name) ||
          extraIgnore.has(entry.name) ||
          extraIgnore.has(relPosix) ||
          matchesGitignore(relPosix, entry.name, gitignorePatterns)
        ) {
          skipped.ignored += 1;
          continue;
        }
        await walk(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;

      if (
        extraIgnore.has(entry.name) ||
        extraIgnore.has(relPosix) ||
        matchesGitignore(relPosix, entry.name, gitignorePatterns)
      ) {
        skipped.ignored += 1;
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      const language = EXTENSION_TO_LANGUAGE.get(ext);
      if (!language) continue;

      try {
        const stat = await fs.stat(fullPath);
        if (stat.size > maxFileBytes) {
          skipped.tooLarge += 1;
          continue;
        }
        const content = await fs.readFile(fullPath, 'utf8');
        files.push({
          id: relPosix,
          absPath: fullPath,
          name: entry.name,
          ext,
          language,
          bytes: stat.size,
          mtimeMs: stat.mtimeMs,
          content,
        });
      } catch {
        // Ignore unreadable files
      }
    }
  }

  await walk(absRoot);
  const aliases = await loadPathAliases(absRoot);

  return {
    rootDir: absRoot,
    projectName: path.basename(absRoot),
    files,
    aliases,
    skipped,
  };
}
