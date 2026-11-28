import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeDirectory } from '../analyzer/index.js';
import { formatMarkdownReport } from '../reporters/markdown.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPORAY_ROOT = path.resolve(__dirname, '../..');
const PUBLIC_DIR = path.join(REPORAY_ROOT, 'public');
const DEMO_DIR = path.join(REPORAY_ROOT, 'examples', 'nebula-commerce');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res, statusCode, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function isPathInside(parentDir, targetPath) {
  const rel = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

async function directoryExists(dirPath) {
  try {
    const stat = await fs.stat(dirPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

export async function createAppServer(options = {}) {
  const defaultTarget = path.resolve(options.targetDir || process.cwd());
  const port = options.port ?? 4173;
  const host = options.host || '127.0.0.1';

  const presets = [];
  const seenPaths = new Set();

  async function registerPreset(id, label, description, dirPath) {
    const abs = path.resolve(dirPath);
    if (seenPaths.has(abs)) return;
    if (await directoryExists(abs)) {
      seenPaths.add(abs);
      presets.push({ id, label, description, path: abs });
    }
  }

  await registerPreset(
    'target',
    path.basename(defaultTarget),
    'Active CLI workspace',
    defaultTarget
  );
  await registerPreset(
    'nebula-demo',
    'nebula-commerce (Demo)',
    'Sample e-commerce microservices with intentional cycles, hotspots & dead code',
    DEMO_DIR
  );
  await registerPreset(
    'reporay-self',
    'reporay (Self X-Ray)',
    'RepoRay analyzing its own clean modular architecture',
    REPORAY_ROOT
  );

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${host}:${port}`);
      const pathname = reqUrl.pathname;

      // API: list available presets
      if (pathname === '/api/presets' && req.method === 'GET') {
        return sendJson(res, 200, {
          defaultPath: defaultTarget,
          presets,
        });
      }

      // API: analyze target directory
      if (pathname === '/api/analyze' && req.method === 'GET') {
        const requestedPath = reqUrl.searchParams.get('path') || defaultTarget;
        const absTarget = path.resolve(requestedPath);

        if (!(await directoryExists(absTarget))) {
          return sendJson(res, 404, {
            error: `Directory not found: ${absTarget}`,
          });
        }

        const analyzeOpts = absTarget === REPORAY_ROOT ? { ignore: ['examples'] } : {};
        const report = await analyzeDirectory(absTarget, analyzeOpts);
        return sendJson(res, 200, report);
      }

      // API: generate GitHub-ready ARCHITECTURE.md
      if (pathname === '/api/report' && req.method === 'GET') {
        const requestedPath = reqUrl.searchParams.get('path') || defaultTarget;
        const absTarget = path.resolve(requestedPath);

        if (!(await directoryExists(absTarget))) {
          return sendJson(res, 404, {
            error: `Directory not found: ${absTarget}`,
          });
        }

        const analyzeOpts = absTarget === REPORAY_ROOT ? { ignore: ['examples'] } : {};
        const report = await analyzeDirectory(absTarget, analyzeOpts);
        const markdown = formatMarkdownReport(report);
        return sendJson(res, 200, {
          projectName: report.meta.projectName,
          markdown,
        });
      }

      // API: read source code of a file inside the analyzed workspace
      if (pathname === '/api/file' && req.method === 'GET') {
        const requestedRoot = reqUrl.searchParams.get('root') || defaultTarget;
        const relFile = reqUrl.searchParams.get('file') || '';

        const absRoot = path.resolve(requestedRoot);
        const absFile = path.resolve(absRoot, relFile);

        if (!relFile || !isPathInside(absRoot, absFile)) {
          return sendJson(res, 403, { error: 'Access denied: file outside workspace root.' });
        }

        try {
          const stat = await fs.stat(absFile);
          if (!stat.isFile() || stat.size > 512 * 1024) {
            return sendJson(res, 400, { error: 'File is not readable or exceeds preview limit.' });
          }
          const content = await fs.readFile(absFile, 'utf8');
          return sendJson(res, 200, {
            file: relFile,
            lines: content.split(/\r?\n/).length,
            content,
          });
        } catch {
          return sendJson(res, 404, { error: 'Source file not found.' });
        }
      }

      // Static files from public/
      const cleanPath = pathname === '/' ? '/index.html' : pathname;
      const staticPath = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
      if (
        staticPath !== PUBLIC_DIR &&
        !isPathInside(PUBLIC_DIR, staticPath)
      ) {
        return sendText(res, 403, 'Forbidden');
      }

      try {
        const data = await fs.readFile(staticPath);
        const ext = path.extname(staticPath).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': mime,
          'Cache-Control': 'no-cache',
        });
        res.end(data);
      } catch {
        sendText(res, 404, 'Not Found');
      }
    } catch (err) {
      sendJson(res, 500, {
        error: err?.message || 'Internal server error',
      });
    }
  });

  return {
    server,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          const addr = server.address();
          const actualPort = typeof addr === 'object' && addr ? addr.port : port;
          resolve({ host, port: actualPort, url: `http://${host}:${actualPort}` });
        });
      }),
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
