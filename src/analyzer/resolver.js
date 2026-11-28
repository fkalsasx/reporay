import path from 'node:path';

const RESOLVE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.mts',
  '.cts',
  '.py',
  '.css',
  '.scss',
  '.html',
];

function normalizePosix(p) {
  return path.posix.normalize(p).replace(/^\.\//, '');
}

function tryExactOrWithExt(candidate, fileSet) {
  const norm = normalizePosix(candidate);
  if (fileSet.has(norm)) return norm;

  // TypeScript ESM imports often use .js extension pointing to .ts/.tsx
  if (norm.endsWith('.js') || norm.endsWith('.mjs')) {
    const stem = norm.replace(/\.(?:m?js)$/, '');
    for (const ext of ['.ts', '.tsx', '.mts', '.jsx']) {
      if (fileSet.has(`${stem}${ext}`)) return `${stem}${ext}`;
    }
  }

  for (const ext of RESOLVE_EXTENSIONS) {
    if (fileSet.has(`${norm}${ext}`)) return `${norm}${ext}`;
  }

  for (const ext of ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py']) {
    const idx = `${norm}/index${ext}`;
    if (fileSet.has(idx)) return idx;
  }

  if (fileSet.has(`${norm}/__init__.py`)) {
    return `${norm}/__init__.py`;
  }

  return null;
}

function resolvePythonImport(fromFileId, specifier, fileSet) {
  const fromDir = path.posix.dirname(fromFileId);

  // Relative python import: .utils, ..models.user, .
  if (specifier.startsWith('.')) {
    const dotMatch = /^(\.+)(.*)$/.exec(specifier);
    const dotCount = dotMatch[1].length;
    const remainder = dotMatch[2].replace(/\./g, '/');

    let base = fromDir === '.' ? '' : fromDir;
    for (let i = 1; i < dotCount; i += 1) {
      base = path.posix.dirname(base);
      if (base === '.') base = '';
    }

    const target = remainder ? (base ? `${base}/${remainder}` : remainder) : base;
    if (!target) return { type: 'external', target: specifier };

    const resolved = tryExactOrWithExt(target, fileSet);
    if (resolved) return { type: 'internal', target: resolved };
    return { type: 'unresolved', target: specifier };
  }

  // Absolute dotted import that may point inside workspace
  const asPath = specifier.replace(/\./g, '/');
  const direct = tryExactOrWithExt(asPath, fileSet);
  if (direct) return { type: 'internal', target: direct };

  // Also check under src/ for standard Python src-layout repos
  const underSrc = tryExactOrWithExt(`src/${asPath}`, fileSet);
  if (underSrc) return { type: 'internal', target: underSrc };

  // Check relative to current package directory
  if (fromDir !== '.') {
    const sibling = tryExactOrWithExt(`${fromDir}/${asPath}`, fileSet);
    if (sibling) return { type: 'internal', target: sibling };
  }

  return { type: 'external', target: specifier.split('.')[0] };
}

function extractPackageName(specifier) {
  if (specifier.startsWith('node:')) return specifier;
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split('/')[0];
}

export function resolveAllImports(parsedFiles, aliases = []) {
  const fileSet = new Set(parsedFiles.map((f) => f.id));
  const edges = [];
  const brokenImports = [];
  const externalUsage = new Map();

  for (const file of parsedFiles) {
    const fromDir = path.posix.dirname(file.id);
    const resolvedInternal = [];
    const externalDeps = new Set();

    for (const imp of file.rawImports) {
      const spec = imp.specifier.split('?')[0].split('#')[0];
      if (!spec) continue;

      if (imp.kind === 'python') {
        const res = resolvePythonImport(file.id, spec, fileSet);
        if (res.type === 'internal') {
          resolvedInternal.push({ target: res.target, kind: imp.kind, line: imp.line, specifier: spec });
        } else if (res.type === 'unresolved') {
          brokenImports.push({ source: file.id, specifier: spec, line: imp.line, kind: imp.kind });
        } else {
          externalDeps.add(res.target);
        }
        continue;
      }

      // Check tsconfig/jsconfig path aliases
      let aliasTarget = null;
      for (const alias of aliases) {
        if (spec.startsWith(alias.prefix)) {
          const rest = spec.slice(alias.prefix.length);
          const candidate = `${alias.targetPrefix}${rest}`;
          aliasTarget = tryExactOrWithExt(candidate, fileSet);
          if (aliasTarget) break;
        }
      }
      if (aliasTarget) {
        resolvedInternal.push({ target: aliasTarget, kind: imp.kind, line: imp.line, specifier: spec });
        continue;
      }

      // Relative or root-relative local imports
      if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/')) {
        let resolved = null;
        if (spec.startsWith('/')) {
          const trimmed = spec.slice(1);
          resolved =
            tryExactOrWithExt(trimmed, fileSet) ||
            tryExactOrWithExt(path.posix.join(fromDir, trimmed), fileSet) ||
            tryExactOrWithExt(`public/${trimmed}`, fileSet);
        } else {
          const joined = path.posix.join(fromDir, spec);
          resolved = tryExactOrWithExt(joined, fileSet);
        }

        if (resolved) {
          resolvedInternal.push({ target: resolved, kind: imp.kind, line: imp.line, specifier: spec });
        } else {
          // Ignore non-code static assets like .svg/.png/.json if referenced in HTML/CSS/JS
          if (!/\.(?:json|svg|png|jpe?g|gif|webp|ico|woff2?|ttf|eot|mp4|webm|wasm)$/i.test(spec)) {
            brokenImports.push({ source: file.id, specifier: spec, line: imp.line, kind: imp.kind });
          }
        }
        continue;
      }

      // HTML bare relative paths like src="app.js" or href="styles.css"
      if (imp.kind === 'html' || imp.kind === 'css') {
        const joined = path.posix.join(fromDir, spec);
        const resolved = tryExactOrWithExt(joined, fileSet) || tryExactOrWithExt(spec, fileSet);
        if (resolved) {
          resolvedInternal.push({ target: resolved, kind: imp.kind, line: imp.line, specifier: spec });
          continue;
        }
      }

      // External package
      const pkgName = extractPackageName(spec);
      externalDeps.add(pkgName);
    }

    // Deduplicate outgoing edges per (source, target)
    const uniqueTargets = new Map();
    for (const item of resolvedInternal) {
      if (!uniqueTargets.has(item.target)) {
        uniqueTargets.set(item.target, item);
        edges.push({
          source: file.id,
          target: item.target,
          kind: item.kind,
          line: item.line,
          specifier: item.specifier,
        });
      }
    }

    file.imports = [...uniqueTargets.values()];
    file.externalDeps = [...externalDeps].sort();

    for (const pkg of externalDeps) {
      if (!externalUsage.has(pkg)) {
        externalUsage.set(pkg, new Set());
      }
      externalUsage.get(pkg).add(file.id);
    }
  }

  const externals = [...externalUsage.entries()]
    .map(([name, usedBy]) => ({
      name,
      isBuiltin: name.startsWith('node:'),
      count: usedBy.size,
      usedBy: [...usedBy].sort(),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return { edges, brokenImports, externals };
}
