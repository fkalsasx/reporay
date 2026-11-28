import { DependencyGraphCanvas, getClusterColor } from './graph-canvas.js';

const state = {
  report: null,
  currentPath: '',
  presets: [],
  selectedNodeId: null,
  activeView: 'graph',
  activeCluster: null,
  activeCycle: null,
  markdownCache: '',
};

const els = {
  presetSelect: document.getElementById('presetSelect'),
  pathInput: document.getElementById('pathInput'),
  scanBtn: document.getElementById('scanBtn'),
  healthPill: document.getElementById('healthPill'),
  healthGrade: document.getElementById('healthGrade'),
  healthScoreText: document.getElementById('healthScoreText'),
  diagBadge: document.getElementById('diagBadge'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  themeIconSun: document.getElementById('themeIconSun'),
  themeIconMoon: document.getElementById('themeIconMoon'),
  toast: document.getElementById('toast'),
  loadingOverlay: document.getElementById('loadingOverlay'),

  nodeSearch: document.getElementById('nodeSearch'),
  searchKbd: document.getElementById('searchKbd'),
  clearSearchBtn: document.getElementById('clearSearchBtn'),
  searchResults: document.getElementById('searchResults'),
  kpiFiles: document.getElementById('kpiFiles'),
  kpiEdges: document.getElementById('kpiEdges'),
  kpiCycles: document.getElementById('kpiCycles'),
  kpiLoc: document.getElementById('kpiLoc'),
  clusterList: document.getElementById('clusterList'),
  clearClusterBtn: document.getElementById('clearClusterBtn'),
  scanSpeedText: document.getElementById('scanSpeedText'),

  graphCanvas: document.getElementById('graphCanvas'),
  graphTooltip: document.getElementById('graphTooltip'),
  focusBanner: document.getElementById('focusBanner'),
  focusBannerText: document.getElementById('focusBannerText'),
  clearFocusBtn: document.getElementById('clearFocusBtn'),

  inspectorEmpty: document.getElementById('inspectorEmpty'),
  inspectorDetail: document.getElementById('inspectorDetail'),
  heroRing: document.getElementById('heroRing'),
  heroGrade: document.getElementById('heroGrade'),
  heroProjectName: document.getElementById('heroProjectName'),
  heroSubtitle: document.getElementById('heroSubtitle'),
  quickHotspots: document.getElementById('quickHotspots'),
  quickCycles: document.getElementById('quickCycles'),

  detailBadges: document.getElementById('detailBadges'),
  detailFileName: document.getElementById('detailFileName'),
  detailFilePath: document.getElementById('detailFilePath'),
  blastCount: document.getElementById('blastCount'),
  blastPct: document.getElementById('blastPct'),
  blastMeterFill: document.getElementById('blastMeterFill'),
  blastDirect: document.getElementById('blastDirect'),
  blastTransitive: document.getElementById('blastTransitive'),
  blastDepth: document.getElementById('blastDepth'),
  blastChips: document.getElementById('blastChips'),
  detailRiskBadge: document.getElementById('detailRiskBadge'),
  detailRiskScore: document.getElementById('detailRiskScore'),
  mFanIn: document.getElementById('mFanIn'),
  mFanOut: document.getElementById('mFanOut'),
  mInstability: document.getElementById('mInstability'),
  mComplexity: document.getElementById('mComplexity'),
  mLoc: document.getElementById('mLoc'),
  mFunctions: document.getElementById('mFunctions'),
  importsCount: document.getElementById('importsCount'),
  dependentsCount: document.getElementById('dependentsCount'),
  externalsCount: document.getElementById('externalsCount'),
  detailImports: document.getElementById('detailImports'),
  detailDependents: document.getElementById('detailDependents'),
  detailExternals: document.getElementById('detailExternals'),
  detailTodosWrap: document.getElementById('detailTodosWrap'),
  detailTodos: document.getElementById('detailTodos'),
  sourceViewer: document.getElementById('sourceViewer'),

  dashScoreDial: document.getElementById('dashScoreDial'),
  dashGrade: document.getElementById('dashGrade'),
  dashScoreSub: document.getElementById('dashScoreSub'),
  pillarBars: document.getElementById('pillarBars'),
  recommendationsList: document.getElementById('recommendationsList'),
  languageBreakdown: document.getElementById('languageBreakdown'),
  externalDepList: document.getElementById('externalDepList'),
  hotspotsTableBody: document.getElementById('hotspotsTableBody'),

  cyclesContainer: document.getElementById('cyclesContainer'),
  orphansContainer: document.getElementById('orphansContainer'),
  brokenContainer: document.getElementById('brokenContainer'),

  markdownPreview: document.getElementById('markdownPreview'),
  copyMdBtn: document.getElementById('copyMdBtn'),
  downloadMdBtn: document.getElementById('downloadMdBtn'),
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function scoreToneVar(score) {
  if (score >= 85) return 'var(--ok)';
  if (score >= 65) return 'var(--warn)';
  return 'var(--danger)';
}

function riskTagClass(riskLevel) {
  if (riskLevel === 'critical') return 'tag-danger';
  if (riskLevel === 'warning') return 'tag-warn';
  return 'tag-ok';
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('reporay-theme', theme);
  } catch {
    // ignore storage errors
  }
  const isDark = theme === 'dark';
  els.themeIconSun.classList.toggle('hidden', !isDark);
  els.themeIconMoon.classList.toggle('hidden', isDark);
}

let toastTimer = null;
function showToast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle('error', isError);
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2800);
}

const graph = new DependencyGraphCanvas(els.graphCanvas, {
  onSelectNode(node) {
    state.activeCycle = null;
    if (!node) {
      clearSelection();
      return;
    }
    openNodeInspector(node.id);
  },
  onHoverNode(node, sx, sy) {
    if (!node) {
      els.graphTooltip.classList.add('hidden');
      return;
    }
    const tt = els.graphTooltip;
    tt.innerHTML = `
      <div class="tt-path">${escapeHtml(node.id)}</div>
      <div class="tt-grid">
        <span>Risk <strong>${node.riskScore}/100</strong></span>
        <span>Blast <strong>${node.blastRadius.totalCount} (${node.blastRadius.percentage}%)</strong></span>
        <span>Complexity <strong>${node.complexity}</strong></span>
        <span>LOC <strong>${node.codeLines}</strong></span>
        <span>Fan-In/Out <strong>${node.fanIn} / ${node.fanOut}</strong></span>
        <span>Cluster <strong>${escapeHtml(node.cluster)}</strong></span>
      </div>
    `;
    const left = Math.min(els.graphCanvas.clientWidth - 260, sx + 16);
    const top = Math.min(els.graphCanvas.clientHeight - 120, sy + 16);
    tt.style.left = `${Math.max(12, left)}px`;
    tt.style.top = `${Math.max(12, top)}px`;
    tt.classList.remove('hidden');
  },
});

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view-pane').forEach((pane) => {
    pane.classList.toggle('active', pane.id === `view-${viewName}`);
  });
  if (viewName === 'graph') {
    requestAnimationFrame(() => graph.resize());
  }
  if (viewName === 'report' && !state.markdownCache) {
    loadMarkdownReport();
  }
}

function updateFocusBanner() {
  if (state.activeCycle) {
    els.focusBannerText.textContent = `Cycle (${state.activeCycle.length} hops): ${state.activeCycle.path.join(' → ')}`;
    els.focusBanner.classList.remove('hidden');
  } else if (state.selectedNodeId) {
    const node = state.report?.nodes.find((n) => n.id === state.selectedNodeId);
    if (node) {
      els.focusBannerText.textContent = `Blast Radius · ${node.id} affects ${node.blastRadius.totalCount} modules (${node.blastRadius.percentage}%)`;
      els.focusBanner.classList.remove('hidden');
    }
  } else if (state.activeCluster) {
    els.focusBannerText.textContent = `Cluster · ${state.activeCluster}`;
    els.focusBanner.classList.remove('hidden');
  } else {
    els.focusBanner.classList.add('hidden');
  }
}

function clearSelection() {
  state.selectedNodeId = null;
  state.activeCycle = null;
  state.activeCluster = null;
  graph.selectNode(null);
  graph.setActiveCluster(null);
  els.clearClusterBtn.classList.add('hidden');
  document.querySelectorAll('.cluster-item').forEach((el) => el.classList.remove('active'));
  els.inspectorDetail.classList.add('hidden');
  els.inspectorEmpty.classList.remove('hidden');
  updateFocusBanner();
}

function focusNodeOnGraph(nodeId) {
  switchView('graph');
  graph.selectNode(nodeId, true);
  openNodeInspector(nodeId);
}

function focusCycleOnGraph(cycle) {
  switchView('graph');
  state.selectedNodeId = null;
  state.activeCycle = cycle;
  els.inspectorDetail.classList.add('hidden');
  els.inspectorEmpty.classList.remove('hidden');
  graph.focusCycle(cycle);
  updateFocusBanner();
}

async function openNodeInspector(nodeId) {
  const node = state.report?.nodes.find((n) => n.id === nodeId);
  if (!node) return;

  state.selectedNodeId = nodeId;
  state.activeCycle = null;
  els.inspectorEmpty.classList.add('hidden');
  els.inspectorDetail.classList.remove('hidden');
  updateFocusBanner();

  const tags = [
    `<span class="tag">${escapeHtml(node.cluster)}</span>`,
    `<span class="tag">${escapeHtml(node.language)}</span>`,
  ];
  if (node.inCycle) tags.push('<span class="tag tag-danger">Cycle</span>');
  if (node.isOrphan) tags.push('<span class="tag tag-warn">Orphan</span>');
  if (node.isEntryPoint) tags.push('<span class="tag tag-ok">Entry</span>');
  els.detailBadges.innerHTML = tags.join('');

  els.detailFileName.textContent = node.name;
  els.detailFilePath.textContent = node.id;

  const br = node.blastRadius;
  const transitive = Math.max(0, br.totalCount - br.directCount);
  els.blastCount.textContent = br.totalCount;
  els.blastPct.textContent = `${br.percentage}%`;
  els.blastMeterFill.style.width = `${Math.min(100, br.percentage)}%`;
  els.blastMeterFill.style.background =
    br.percentage >= 45 ? 'var(--danger)' : br.percentage >= 20 ? 'var(--warn)' : 'var(--ok)';
  els.blastDirect.textContent = br.directCount;
  els.blastTransitive.textContent = transitive;
  els.blastDepth.textContent = br.maxDepth;

  const riskColor =
    node.riskLevel === 'critical'
      ? 'var(--danger)'
      : node.riskLevel === 'warning'
      ? 'var(--warn)'
      : 'var(--ok)';
  els.detailRiskScore.textContent = node.riskScore;
  els.detailRiskScore.style.color = riskColor;

  if (br.impacted.length === 0) {
    els.blastChips.innerHTML = '<span class="muted small">Zero downstream dependents — safe leaf module.</span>';
  } else {
    els.blastChips.innerHTML = br.impacted
      .slice(0, 24)
      .map(
        (item) =>
          `<button class="impact-chip ${item.depth > 1 ? 'depth-2' : ''}" data-jump="${escapeHtml(item.id)}">${escapeHtml(item.id.split('/').pop())}<small>d${item.depth}</small></button>`
      )
      .join('');
  }

  els.mFanIn.textContent = node.fanIn;
  els.mFanOut.textContent = node.fanOut;
  els.mInstability.textContent = node.instability.toFixed(2);
  els.mComplexity.textContent = node.complexity;
  els.mLoc.textContent = node.codeLines;
  els.mFunctions.textContent = node.functions;

  els.importsCount.textContent = node.imports.length;
  els.detailImports.innerHTML =
    node.imports.length === 0
      ? '<span class="muted small">No internal imports.</span>'
      : node.imports
          .map(
            (imp) =>
              `<button class="row-btn" data-jump="${escapeHtml(imp.target)}"><span class="row-path">${escapeHtml(imp.target)}</span><span class="tag">L${imp.line}</span></button>`
          )
          .join('');

  els.dependentsCount.textContent = node.dependents.length;
  els.detailDependents.innerHTML =
    node.dependents.length === 0
      ? '<span class="muted small">No internal dependents.</span>'
      : node.dependents
          .map(
            (dep) =>
              `<button class="row-btn" data-jump="${escapeHtml(dep)}"><span class="row-path">${escapeHtml(dep)}</span><span class="tag tag-warn">1-hop</span></button>`
          )
          .join('');

  els.externalsCount.textContent = node.externalDeps.length;
  els.detailExternals.innerHTML =
    node.externalDeps.length === 0
      ? '<span class="muted small">None</span>'
      : node.externalDeps.map((pkg) => `<span class="tag">${escapeHtml(pkg)}</span>`).join('');

  if (node.todos.length > 0) {
    els.detailTodosWrap.classList.remove('hidden');
    els.detailTodos.innerHTML = node.todos
      .map(
        (t) =>
          `<div class="todo-item"><strong>${escapeHtml(t.type)}</strong> (L${t.line}) — ${escapeHtml(t.text || 'Note')}</div>`
      )
      .join('');
  } else {
    els.detailTodosWrap.classList.add('hidden');
  }

  els.sourceViewer.innerHTML = '<div style="padding:10px" class="muted">Loading source…</div>';
  try {
    const res = await fetch(
      `/api/file?root=${encodeURIComponent(state.report.meta.rootDir)}&file=${encodeURIComponent(node.id)}`
    );
    if (!res.ok) throw new Error('Unable to read source');
    const data = await res.json();
    const importLines = new Set(node.imports.map((i) => i.line));
    const todoLines = new Set(node.todos.map((t) => t.line));
    const lines = data.content.split(/\r?\n/);

    els.sourceViewer.innerHTML = lines
      .slice(0, 260)
      .map((line, i) => {
        const ln = i + 1;
        const cls = todoLines.has(ln)
          ? 'code-line highlight-todo'
          : importLines.has(ln)
          ? 'code-line highlight-import'
          : 'code-line';
        return `<div class="${cls}"><span class="line-no">${ln}</span><span class="line-code">${escapeHtml(line)}</span></div>`;
      })
      .join('');
  } catch {
    els.sourceViewer.innerHTML = '<div style="padding:10px" class="muted">Source preview unavailable.</div>';
  }
}

function renderReport(report) {
  state.report = report;
  state.markdownCache = '';
  const { meta, summary, health, clusters, cycles, brokenImports, languages, externals } = report;

  const tone = scoreToneVar(summary.healthScore);
  els.healthGrade.textContent = summary.healthGrade;
  els.healthScoreText.textContent = `${summary.healthScore}/100`;
  els.healthPill.querySelector('.status-dot').style.background = tone;

  const issueCount = summary.cycleCount + summary.brokenImportCount;
  if (issueCount > 0) {
    els.diagBadge.textContent = issueCount;
    els.diagBadge.classList.remove('hidden');
  } else {
    els.diagBadge.classList.add('hidden');
  }

  els.kpiFiles.textContent = summary.totalFiles;
  els.kpiEdges.textContent = summary.totalEdges;
  els.kpiCycles.textContent = summary.cycleCount;
  els.kpiCycles.style.color = summary.cycleCount > 0 ? 'var(--danger)' : 'var(--ok)';
  els.kpiLoc.textContent =
    summary.totalCodeLines >= 1000
      ? `${(summary.totalCodeLines / 1000).toFixed(1)}k`
      : summary.totalCodeLines;
  els.scanSpeedText.textContent = `${meta.projectName} · scanned in ${meta.durationMs}ms`;

  els.clusterList.innerHTML = clusters
    .map((c) => {
      const col = getClusterColor(c.name, clusters);
      const cyc = c.cycleFiles > 0 ? ` · <span style="color:var(--danger)">${c.cycleFiles}c</span>` : '';
      return `
        <button class="cluster-item" data-cluster="${escapeHtml(c.name)}">
          <span class="cluster-left">
            <span class="cluster-swatch" style="background:${col}"></span>
            <span class="cluster-name">${escapeHtml(c.name)}</span>
          </span>
          <span class="cluster-meta">${c.fileCount}${cyc}</span>
        </button>
      `;
    })
    .join('');

  els.heroRing.style.borderColor = tone;
  els.heroGrade.textContent = summary.healthGrade;
  els.heroGrade.style.color = tone;
  els.heroProjectName.textContent = meta.projectName;
  els.heroSubtitle.textContent = `${summary.totalFiles} modules, ${summary.totalEdges} edges, ${summary.totalCodeLines.toLocaleString()} LOC.`;

  els.quickHotspots.innerHTML = health.hotspots
    .slice(0, 6)
    .map(
      (h) => `
      <button class="row-btn" data-jump="${escapeHtml(h.id)}">
        <span class="row-path">${escapeHtml(h.id)}</span>
        <span class="tag ${riskTagClass(h.riskLevel)}">${h.riskScore} · ${h.blastPercent}%</span>
      </button>
    `
    )
    .join('');

  if (cycles.length === 0) {
    els.quickCycles.innerHTML = '<span class="muted small">Zero circular dependencies detected.</span>';
  } else {
    els.quickCycles.innerHTML = cycles
      .slice(0, 4)
      .map(
        (c, idx) => `
        <button class="row-btn" data-cycle-idx="${idx}">
          <span class="row-path">${escapeHtml(c.path.map((p) => p.split('/').pop()).join(' → '))}</span>
          <span class="tag tag-danger">${c.length}</span>
        </button>
      `
      )
      .join('');
  }

  // Health View
  els.dashScoreDial.style.borderColor = tone;
  els.dashGrade.textContent = summary.healthGrade;
  els.dashGrade.style.color = tone;
  els.dashScoreSub.textContent = `${summary.healthScore} / 100`;

  const pillars = [
    ['Acyclicity (Cycle-Free)', health.pillars.acyclicity],
    ['Modularity & Coupling', health.pillars.modularity],
    ['Complexity & Size', health.pillars.complexity],
    ['Hygiene & Dead Code', health.pillars.hygiene],
    ['Blast Radius Resilience', health.pillars.resilience],
  ];
  els.pillarBars.innerHTML = pillars
    .map(([label, val]) => {
      const col = scoreToneVar(val);
      return `
        <div class="pillar-row">
          <div class="pillar-meta">
            <span>${label}</span>
            <strong style="color:${col}">${val}%</strong>
          </div>
          <div class="pillar-track">
            <div class="pillar-fill" style="width:${val}%;background:${col}"></div>
          </div>
        </div>
      `;
    })
    .join('');

  els.recommendationsList.innerHTML = health.recommendations
    .map(
      (rec) => `
      <div class="rec-item ${escapeHtml(rec.severity)}">
        <div class="rec-title">${escapeHtml(rec.title)}</div>
        <div class="rec-detail">${escapeHtml(rec.detail)}</div>
      </div>
    `
    )
    .join('');

  const totalLoc = Math.max(1, summary.totalCodeLines);
  els.languageBreakdown.innerHTML = languages
    .map((l) => {
      const pct = Math.round((l.codeLines / totalLoc) * 100);
      return `
        <div class="pillar-row">
          <div class="pillar-meta">
            <span>${escapeHtml(l.language)} · ${l.files} files</span>
            <strong>${l.codeLines.toLocaleString()} LOC (${pct}%)</strong>
          </div>
          <div class="pillar-track">
            <div class="pillar-fill" style="width:${Math.max(4, pct)}%;background:var(--ink)"></div>
          </div>
        </div>
      `;
    })
    .join('');

  els.externalDepList.innerHTML =
    externals.length === 0
      ? '<span class="muted small">Zero external dependencies — standalone codebase.</span>'
      : externals
          .map((e) => `<span class="tag">${escapeHtml(e.name)} · ${e.count}</span>`)
          .join('');

  els.hotspotsTableBody.innerHTML = health.hotspots
    .map(
      (h) => `
      <tr data-jump="${escapeHtml(h.id)}">
        <td>${escapeHtml(h.id)}</td>
        <td><span class="tag">${escapeHtml(h.cluster)}</span></td>
        <td class="num"><span class="tag ${riskTagClass(h.riskLevel)}">${h.riskScore}</span></td>
        <td class="num">${h.complexity}</td>
        <td class="num">${h.codeLines}</td>
        <td class="num">${h.fanIn} / ${h.fanOut}</td>
        <td class="num">${h.blastTotal} (${h.blastPercent}%)</td>
        <td>${h.inCycle ? '<span class="tag tag-danger">Cycle</span>' : '<span class="muted">—</span>'}</td>
      </tr>
    `
    )
    .join('');

  // Diagnostics View
  if (cycles.length === 0) {
    els.cyclesContainer.innerHTML = '<div class="diag-clean">No circular dependencies found — clean Directed Acyclic Graph.</div>';
  } else {
    els.cyclesContainer.innerHTML = cycles
      .map(
        (c, idx) => `
        <div class="cycle-row" data-cycle-idx="${idx}">
          <div>
            <div class="block-label" style="color:var(--danger);margin-bottom:4px">${escapeHtml(c.id.toUpperCase())} · ${c.length} modules</div>
            <div class="cycle-path">${escapeHtml(c.path.join('  →  '))}</div>
          </div>
          <span class="btn-outline" style="height:28px;line-height:26px;font-size:11.5px;white-space:nowrap">Trace on Graph</span>
        </div>
      `
      )
      .join('');
  }

  if (health.orphans.length === 0) {
    els.orphansContainer.innerHTML = '<div class="diag-clean">No unreferenced orphan modules detected.</div>';
  } else {
    els.orphansContainer.innerHTML = health.orphans
      .map(
        (o) => `
        <button class="row-btn" data-jump="${escapeHtml(o.id)}">
          <span class="row-path">${escapeHtml(o.id)}</span>
          <span class="tag tag-warn">${o.codeLines} LOC</span>
        </button>
      `
      )
      .join('');
  }

  if (brokenImports.length === 0) {
    els.brokenContainer.innerHTML = '<div class="diag-clean">All local imports resolve cleanly.</div>';
  } else {
    els.brokenContainer.innerHTML = brokenImports
      .map(
        (b) => `
        <button class="row-btn" data-jump="${escapeHtml(b.source)}">
          <span class="row-path">${escapeHtml(b.source)}:${b.line} → "${escapeHtml(b.specifier)}"</span>
          <span class="tag tag-danger">Unresolved</span>
        </button>
      `
      )
      .join('');
  }

  clearSelection();
  graph.setData(report);

  if (state.activeView === 'report') {
    loadMarkdownReport();
  }
}

async function loadMarkdownReport() {
  if (!state.currentPath) return;
  els.markdownPreview.textContent = 'Generating ARCHITECTURE.md…';
  try {
    const res = await fetch(`/api/report?path=${encodeURIComponent(state.currentPath)}`);
    const data = await res.json();
    state.markdownCache = data.markdown || '';
    els.markdownPreview.textContent = state.markdownCache;
  } catch {
    els.markdownPreview.textContent = 'Failed to generate Markdown report.';
  }
}

async function analyzePath(targetPath) {
  els.loadingOverlay.classList.remove('hidden');
  try {
    const res = await fetch(`/api/analyze?path=${encodeURIComponent(targetPath)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Analysis failed');
    state.currentPath = data.meta.rootDir;
    els.pathInput.value = data.meta.rootDir;
    renderReport(data);
    showToast(`Analyzed ${data.meta.projectName} · ${data.summary.totalFiles} modules in ${data.meta.durationMs}ms`);
  } catch (err) {
    showToast(err.message || 'Could not analyze directory', true);
  } finally {
    els.loadingOverlay.classList.add('hidden');
  }
}

function wireEvents() {
  els.themeToggleBtn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  els.healthPill.addEventListener('click', () => switchView('health'));

  els.presetSelect.addEventListener('change', () => {
    if (els.presetSelect.value) analyzePath(els.presetSelect.value);
  });
  els.scanBtn.addEventListener('click', () => {
    const p = els.pathInput.value.trim();
    if (p) analyzePath(p);
  });
  els.pathInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && els.pathInput.value.trim()) {
      analyzePath(els.pathInput.value.trim());
    }
  });

  document.querySelectorAll('#layoutControl .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#layoutControl .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      graph.applyLayout(btn.dataset.layout, true);
    });
  });

  document.querySelectorAll('#colorControl .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#colorControl .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      graph.setColorMode(btn.dataset.color);
    });
  });

  document.getElementById('toggleCyclesOnly').addEventListener('change', (e) => {
    graph.setCyclesOnly(e.target.checked);
  });
  document.getElementById('toggleFlowAnim').addEventListener('change', (e) => {
    graph.setAnimateFlow(e.target.checked);
  });
  document.getElementById('toggleLabels').addEventListener('change', (e) => {
    graph.setShowLabels(e.target.checked);
  });

  document.getElementById('zoomInBtn').addEventListener('click', () => graph.zoomBy(1.25));
  document.getElementById('zoomOutBtn').addEventListener('click', () => graph.zoomBy(0.8));
  document.getElementById('fitBtn').addEventListener('click', () => graph.fitView());
  document.getElementById('reheatBtn').addEventListener('click', () => graph.reheat());

  els.clearFocusBtn.addEventListener('click', clearSelection);
  document.getElementById('closeInspectorBtn').addEventListener('click', clearSelection);
  els.clearClusterBtn.addEventListener('click', () => {
    state.activeCluster = null;
    graph.setActiveCluster(null);
    els.clearClusterBtn.classList.add('hidden');
    document.querySelectorAll('.cluster-item').forEach((el) => el.classList.remove('active'));
    updateFocusBanner();
  });

  els.clusterList.addEventListener('click', (e) => {
    const item = e.target.closest('.cluster-item');
    if (!item) return;
    const name = item.dataset.cluster;
    const next = state.activeCluster === name ? null : name;
    state.activeCluster = next;
    graph.setActiveCluster(next);
    els.clearClusterBtn.classList.toggle('hidden', !next);
    document.querySelectorAll('.cluster-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.cluster === next);
    });
    updateFocusBanner();
  });

  document.querySelectorAll('.subtab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.subtab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.subtab-pane').forEach((p) => {
        p.classList.toggle('active', p.id === `subtab-${btn.dataset.subtab}`);
      });
    });
  });

  els.nodeSearch.addEventListener('input', () => {
    const q = els.nodeSearch.value.trim().toLowerCase();
    els.clearSearchBtn.classList.toggle('hidden', !q);
    els.searchKbd.classList.toggle('hidden', Boolean(q));
    if (!q || !state.report) {
      els.searchResults.classList.add('hidden');
      return;
    }
    const matches = state.report.nodes
      .filter((n) => n.id.toLowerCase().includes(q) || n.cluster.toLowerCase().includes(q))
      .slice(0, 10);

    if (matches.length === 0) {
      els.searchResults.innerHTML = '<div style="padding:8px" class="muted">No matching modules.</div>';
    } else {
      els.searchResults.innerHTML = matches
        .map(
          (n) =>
            `<button class="search-item" data-jump="${escapeHtml(n.id)}"><span>${escapeHtml(n.id)}</span><span class="tag ${riskTagClass(n.riskLevel)}">${n.riskScore}</span></button>`
        )
        .join('');
    }
    els.searchResults.classList.remove('hidden');
  });

  els.clearSearchBtn.addEventListener('click', () => {
    els.nodeSearch.value = '';
    els.clearSearchBtn.classList.add('hidden');
    els.searchKbd.classList.remove('hidden');
    els.searchResults.classList.add('hidden');
  });

  document.body.addEventListener('click', (e) => {
    const jumpEl = e.target.closest('[data-jump]');
    if (jumpEl) {
      els.searchResults.classList.add('hidden');
      focusNodeOnGraph(jumpEl.dataset.jump);
      return;
    }

    const cycleEl = e.target.closest('[data-cycle-idx]');
    if (cycleEl && state.report) {
      const cycle = state.report.cycles[Number(cycleEl.dataset.cycleIdx)];
      if (cycle) focusCycleOnGraph(cycle);
    }
  });

  els.copyMdBtn.addEventListener('click', async () => {
    if (!state.markdownCache) await loadMarkdownReport();
    try {
      await navigator.clipboard.writeText(state.markdownCache);
      showToast('Copied ARCHITECTURE.md to clipboard');
    } catch {
      showToast('Select text manually to copy', true);
    }
  });

  els.downloadMdBtn.addEventListener('click', async () => {
    if (!state.markdownCache) await loadMarkdownReport();
    const blob = new Blob([state.markdownCache], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ARCHITECTURE-${state.report?.meta?.projectName || 'reporay'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      switchView('graph');
      els.nodeSearch.focus();
    } else if (e.key === 'Escape') {
      clearSelection();
    } else if (e.key === 'f' || e.key === 'F') {
      graph.fitView();
    } else if (e.key === 'r' || e.key === 'R') {
      graph.reheat();
    } else if (e.key === '+' || e.key === '=') {
      graph.zoomBy(1.2);
    } else if (e.key === '-') {
      graph.zoomBy(0.84);
    }
  });
}

async function init() {
  let savedTheme = 'light';
  try {
    savedTheme = localStorage.getItem('reporay-theme') || 'light';
  } catch {
    // default light
  }
  setTheme(savedTheme);
  wireEvents();

  try {
    const res = await fetch('/api/presets');
    const data = await res.json();
    state.presets = data.presets || [];
    els.presetSelect.innerHTML = state.presets
      .map((p) => `<option value="${escapeHtml(p.path)}">${escapeHtml(p.label)}</option>`)
      .join('');

    const initialPath = data.defaultPath || state.presets[0]?.path;
    if (initialPath) {
      els.presetSelect.value = initialPath;
      await analyzePath(initialPath);
    }
  } catch {
    showToast('Failed to connect to local RepoRay API', true);
  }
}

init();
