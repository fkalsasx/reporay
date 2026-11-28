function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

/**
 * Replaces comments and optionally string literals with spaces while preserving
 * exact newline positions so regex matches still report accurate line numbers.
 */
function stripJsComments(source, stripStrings = false) {
  let out = '';
  const len = source.length;
  let i = 0;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      out += '  ';
      i += 2;
      while (i < len && source[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        out += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < len) {
        out += '  ';
        i += 2;
      }
      continue;
    }

    // String / template literals
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      const shouldBlank = stripStrings || quote === '`';
      out += shouldBlank ? ' ' : quote;
      i += 1;
      while (i < len) {
        const c = source[i];
        if (c === '\\' && i + 1 < len) {
          out += shouldBlank ? (source[i + 1] === '\n' ? ' \n' : '  ') : c + source[i + 1];
          i += 2;
          continue;
        }
        if (c === quote) {
          out += shouldBlank ? ' ' : quote;
          i += 1;
          break;
        }
        out += shouldBlank ? (c === '\n' ? '\n' : ' ') : c;
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function stripPythonComments(source) {
  let out = '';
  const len = source.length;
  let i = 0;

  while (i < len) {
    const ch = source[i];

    // Triple quotes
    if (
      (ch === '"' && source[i + 1] === '"' && source[i + 2] === '"') ||
      (ch === "'" && source[i + 1] === "'" && source[i + 2] === "'")
    ) {
      const quote = ch;
      out += '   ';
      i += 3;
      while (
        i < len &&
        !(source[i] === quote && source[i + 1] === quote && source[i + 2] === quote)
      ) {
        out += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < len) {
        out += '   ';
        i += 3;
      }
      continue;
    }

    // Line comment
    if (ch === '#') {
      while (i < len && source[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }

    // Single/double string
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out += ' ';
      i += 1;
      while (i < len && source[i] !== '\n') {
        if (source[i] === '\\' && i + 1 < len) {
          out += '  ';
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          out += ' ';
          i += 1;
          break;
        }
        out += ' ';
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function extractTodos(source) {
  const todos = [];
  const lines = source.split(/\r?\n/);
  const todoRe = /\b(TODO|FIXME|HACK|XXX)\b[:\s-]*(.*)/i;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const commentIdx = Math.max(
      line.indexOf('//'),
      line.indexOf('/*'),
      line.indexOf('#')
    );
    if (commentIdx === -1) continue;
    const commentText = line.slice(commentIdx);
    const match = todoRe.exec(commentText);
    if (match) {
      todos.push({
        type: match[1].toUpperCase(),
        line: idx + 1,
        text: match[2].replace(/\*\/\s*$/, '').trim().slice(0, 120),
      });
    }
  }
  return todos;
}

function countLineBreakdown(source, language) {
  const lines = source.split(/\r?\n/);
  let blankLines = 0;
  let commentLines = 0;
  let inBlockComment = false;

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      blankLines += 1;
      continue;
    }

    if (language === 'python') {
      if (trimmed.startsWith('#')) {
        commentLines += 1;
      }
      continue;
    }

    if (language === 'html') {
      if (inBlockComment) {
        commentLines += 1;
        if (trimmed.includes('-->')) inBlockComment = false;
      } else if (trimmed.startsWith('<!--')) {
        commentLines += 1;
        if (!trimmed.includes('-->')) inBlockComment = true;
      }
      continue;
    }

    if (inBlockComment) {
      commentLines += 1;
      if (trimmed.includes('*/')) inBlockComment = false;
      continue;
    }

    if (trimmed.startsWith('//')) {
      commentLines += 1;
    } else if (trimmed.startsWith('/*')) {
      commentLines += 1;
      if (!trimmed.includes('*/')) inBlockComment = true;
    }
  }

  const totalLines = lines.length;
  const codeLines = Math.max(0, totalLines - blankLines - commentLines);
  return { totalLines, codeLines, commentLines, blankLines };
}

function parseJsLike(source) {
  const noComments = stripJsComments(source, false);
  const codeOnly = stripJsComments(source, true);
  const imports = [];
  const seen = new Set();

  const addImport = (specifier, kind, index) => {
    const clean = specifier.trim();
    if (!clean) return;
    const key = `${kind}:${clean}`;
    if (seen.has(key)) return;
    seen.add(key);
    imports.push({
      specifier: clean,
      kind,
      line: lineNumberAt(noComments, index),
    });
  };

  // Static ES imports & re-exports: import ... from 'x', export ... from 'x', import 'x'
  const esFromRe = /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"\n]+)['"]/g;
  let match;
  while ((match = esFromRe.exec(noComments)) !== null) {
    const full = match[0];
    // Prevent greedy cross-statement matches
    if (full.includes(';')) continue;
    const kind = full.startsWith('export') ? 'reexport' : 'static';
    addImport(match[1], kind, match.index);
  }

  // Dynamic import('x')
  const dynRe = /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
  while ((match = dynRe.exec(noComments)) !== null) {
    addImport(match[1], 'dynamic', match.index);
  }

  // CommonJS require('x')
  const reqRe = /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
  while ((match = reqRe.exec(noComments)) !== null) {
    addImport(match[1], 'require', match.index);
  }

  // Exported symbols
  const exports = [];
  const exportDeclRe =
    /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g;
  while ((match = exportDeclRe.exec(codeOnly)) !== null) {
    exports.push(match[1]);
  }
  if (/\bexport\s+default\b/.test(codeOnly) && !exports.includes('default')) {
    exports.push('default');
  }
  if (/\bmodule\.exports\b/.test(codeOnly) && exports.length === 0) {
    exports.push('module.exports');
  }

  // Functions count
  const fnMatches = codeOnly.match(
    /\b(?:function\s+[A-Za-z_$][\w$]*|function\s*\(|=>\s*\{|(?:async\s+)?[A-Za-z_$][\w$]*\s*\([^)]*\)\s*\{)/g
  );
  const functions = fnMatches ? fnMatches.length : 0;

  // Heuristic cyclomatic complexity
  const branchRe =
    /\b(?:if|else\s+if|for|while|case|catch)\b|&&|\|\||\?\?|\?(?!\.)/g;
  const branches = codeOnly.match(branchRe);
  const complexity = 1 + (branches ? branches.length : 0);

  // Max brace nesting depth
  let depth = 0;
  let maxNesting = 0;
  for (let i = 0; i < codeOnly.length; i += 1) {
    const c = codeOnly[i];
    if (c === '{') {
      depth += 1;
      if (depth > maxNesting) maxNesting = depth;
    } else if (c === '}') {
      depth = Math.max(0, depth - 1);
    }
  }

  return { imports, exports: [...new Set(exports)], functions, complexity, maxNesting };
}

function parsePython(source) {
  const codeOnly = stripPythonComments(source);
  const imports = [];
  const seen = new Set();
  const lines = source.split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const trimmed = lines[idx].replace(/#.*$/, '').trim();
    if (!trimmed) continue;

    // from .foo.bar import baz
    const fromMatch = /^from\s+(\.*[\w.]*)\s+import\s+(.+)$/.exec(trimmed);
    if (fromMatch) {
      const mod = fromMatch[1].trim();
      if (mod && !seen.has(mod)) {
        seen.add(mod);
        imports.push({ specifier: mod, kind: 'python', line: idx + 1 });
      }
      continue;
    }

    // import a, b as c
    const impMatch = /^import\s+(.+)$/.exec(trimmed);
    if (impMatch) {
      const parts = impMatch[1].split(',');
      for (const part of parts) {
        const mod = part.trim().split(/\s+as\s+/)[0].trim();
        if (mod && !seen.has(mod)) {
          seen.add(mod);
          imports.push({ specifier: mod, kind: 'python', line: idx + 1 });
        }
      }
    }
  }

  const exports = [];
  let match;
  const defRe = /^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/gm;
  while ((match = defRe.exec(codeOnly)) !== null) {
    if (!match[1].startsWith('_')) {
      exports.push(match[1]);
    }
  }

  const fnMatches = codeOnly.match(/\b(?:def|lambda)\b/g);
  const functions = fnMatches ? fnMatches.length : 0;

  const branchRe = /\b(?:if|elif|for|while|except|and|or)\b/g;
  const branches = codeOnly.match(branchRe);
  const complexity = 1 + (branches ? branches.length : 0);

  let maxNesting = 0;
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.match(/^(\s*)/)[1].replace(/\t/g, '    ').length;
    const level = Math.floor(indent / 4);
    if (level > maxNesting) maxNesting = level;
  }

  return { imports, exports: [...new Set(exports)], functions, complexity, maxNesting };
}

function parseCss(source) {
  const noComments = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const imports = [];
  const re = /@import\s+(?:url\()?['"]([^'"\n]+)['"]\)?/g;
  let match;
  while ((match = re.exec(noComments)) !== null) {
    imports.push({
      specifier: match[1].trim(),
      kind: 'css',
      line: lineNumberAt(noComments, match.index),
    });
  }
  const rules = (noComments.match(/\{/g) || []).length;
  return {
    imports,
    exports: [],
    functions: rules,
    complexity: Math.max(1, Math.round(rules / 12)),
    maxNesting: 1,
  };
}

function parseHtml(source) {
  const imports = [];
  const seen = new Set();

  const add = (spec, index) => {
    const clean = spec.trim();
    if (!clean || /^https?:\/\//i.test(clean) || clean.startsWith('data:')) return;
    if (seen.has(clean)) return;
    seen.add(clean);
    imports.push({
      specifier: clean,
      kind: 'html',
      line: lineNumberAt(source, index),
    });
  };

  let match;
  const scriptRe = /<script\b[^>]*\bsrc=["']([^"']+)["']/gi;
  while ((match = scriptRe.exec(source)) !== null) {
    add(match[1], match.index);
  }

  const linkRe = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi;
  while ((match = linkRe.exec(source)) !== null) {
    if (/stylesheet|modulepreload/i.test(match[0])) {
      add(match[1], match.index);
    }
  }

  return {
    imports,
    exports: [],
    functions: 0,
    complexity: 1,
    maxNesting: 2,
  };
}

export function parseFile(file) {
  const lineStats = countLineBreakdown(file.content, file.language);
  const todos = extractTodos(file.content);

  let parsed;
  if (file.language === 'python') {
    parsed = parsePython(file.content);
  } else if (file.language === 'css') {
    parsed = parseCss(file.content);
  } else if (file.language === 'html') {
    parsed = parseHtml(file.content);
  } else {
    parsed = parseJsLike(file.content);
  }

  return {
    id: file.id,
    name: file.name,
    ext: file.ext,
    language: file.language,
    bytes: file.bytes,
    ...lineStats,
    complexity: parsed.complexity,
    maxNesting: parsed.maxNesting,
    functions: parsed.functions,
    exports: parsed.exports,
    todos,
    rawImports: parsed.imports,
  };
}
