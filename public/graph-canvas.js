// Calibrated editorial muted palette (works cleanly on both warm paper & carbon dark)
const CLUSTER_PALETTE = [
  '#2563eb', // cobalt
  '#0d9488', // teal
  '#7c3aed', // violet
  '#d97706', // ochre
  '#db2777', // magenta
  '#059669', // emerald
  '#ea580c', // burnt orange
  '#4f46e5', // indigo
  '#0284c7', // slate blue
  '#65a30d', // olive
];

export function getClusterColor(clusterName, clusterList) {
  const idx = clusterList.findIndex((c) => c.name === clusterName);
  return CLUSTER_PALETTE[(idx >= 0 ? idx : 0) % CLUSTER_PALETTE.length];
}

function getThemeTokens() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  if (isDark) {
    return {
      isDark: true,
      cardBg: '#141417',
      cardBgSelected: '#ededef',
      cardText: '#ededef',
      cardTextSelected: '#09090b',
      cardSubtext: '#7e7e88',
      cardSubtextSelected: '#52525b',
      cardBorder: '#2a2a30',
      cardHoverBorder: '#6f6f78',
      edgeDefault: '#35353d',
      edgeUpstream: '#60a5fa',
      edgeDirect: '#f59e0b',
      edgeTransitive: '#f87171',
      edgeCycle: '#f87171',
      minimapBg: 'rgba(17, 17, 19, 0.92)',
      minimapBorder: '#2a2a30',
      minimapViewport: '#ededef',
      shadow: 'rgba(0, 0, 0, 0.45)',
    };
  }
  return {
    isDark: false,
    cardBg: '#ffffff',
    cardBgSelected: '#141413',
    cardText: '#141413',
    cardTextSelected: '#ffffff',
    cardSubtext: '#85837a',
    cardSubtextSelected: '#b5b3aa',
    cardBorder: '#dbd9d0',
    cardHoverBorder: '#7c7a72',
    edgeDefault: '#c4c1b7',
    edgeUpstream: '#2563eb',
    edgeDirect: '#b45309',
    edgeTransitive: '#c81e1e',
    edgeCycle: '#c81e1e',
    minimapBg: 'rgba(255, 255, 255, 0.94)',
    minimapBorder: '#dcdad2',
    minimapViewport: '#141413',
    shadow: 'rgba(20, 20, 19, 0.08)',
  };
}

function riskColor(riskScore, isDark) {
  if (riskScore >= 65) return isDark ? '#f87171' : '#c81e1e';
  if (riskScore >= 38) return isDark ? '#f59e0b' : '#b45309';
  return isDark ? '#34d399' : '#15803d';
}

function blastColor(pct, isDark) {
  if (pct >= 45) return isDark ? '#f87171' : '#c81e1e';
  if (pct >= 20) return isDark ? '#f59e0b' : '#b45309';
  if (pct > 0) return isDark ? '#60a5fa' : '#2563eb';
  return isDark ? '#52525b' : '#a8a69d';
}

function instabilityColor(instability, isDark) {
  if (instability <= 0.25) return isDark ? '#34d399' : '#15803d';
  if (instability <= 0.65) return isDark ? '#60a5fa' : '#2563eb';
  return isDark ? '#a78bfa' : '#7c3aed';
}

/**
 * Computes the point on a rounded-rect boundary intersected by a ray from center toward (tx, ty).
 */
function rectAnchorPoint(cx, cy, w, h, tx, ty, pad = 4) {
  const dx = tx - cx;
  const dy = ty - cy;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return { x: cx, y: cy };
  const hw = w / 2 + pad;
  const hh = h / 2 + pad;
  const scaleX = Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity;
  const scaleY = Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(scaleX, scaleY);
  return { x: cx + dx * t, y: cy + dy * t };
}

export class DependencyGraphCanvas {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectNode = options.onSelectNode || (() => {});
    this.onHoverNode = options.onHoverNode || (() => {});

    this.nodes = [];
    this.nodeMap = new Map();
    this.edges = [];
    this.bidirectionalKeys = new Set();
    this.clusters = [];

    this.layoutMode = 'force';
    this.colorMode = 'cluster';
    this.showLabels = true;
    this.animateFlow = true;
    this.cyclesOnly = false;
    this.activeCluster = null;
    this.activeCycle = null;

    this.selectedId = null;
    this.hoveredId = null;
    this.draggedNode = null;

    this.camX = 0;
    this.camY = 0;
    this.zoom = 1;
    this.targetCamX = 0;
    this.targetCamY = 0;
    this.targetZoom = 1;

    this.alpha = 0;
    this.clusterAnchors = new Map();

    this.isPanning = false;
    this.panMoved = false;
    this.pointerStart = { x: 0, y: 0 };
    this.camStart = { x: 0, y: 0 };

    this.time = 0;
    this.rafId = null;

    this._bindEvents();
    this.resize();
    this._startLoop();
  }

  setData(report) {
    this.clusters = report.clusters || [];
    this.edges = report.edges || [];
    this.selectedId = null;
    this.hoveredId = null;
    this.activeCluster = null;
    this.activeCycle = null;

    // Detect reciprocal edges (A->B and B->A) so Bézier curves bend cleanly apart
    const edgeSet = new Set(this.edges.map((e) => `${e.source}->${e.target}`));
    this.bidirectionalKeys.clear();
    for (const e of this.edges) {
      if (edgeSet.has(`${e.target}->${e.source}`)) {
        this.bidirectionalKeys.add(`${e.source}->${e.target}`);
      }
    }

    // Measure precise node card widths
    const ctx = this.ctx;
    ctx.font = '500 11.5px "JetBrains Mono", Consolas, monospace';

    this.clusterAnchors.clear();
    const clusterCount = Math.max(1, this.clusters.length);
    const orbitRadius = Math.max(210, Math.min(420, clusterCount * 52));
    this.clusters.forEach((c, idx) => {
      const angle = (idx / clusterCount) * Math.PI * 2 - Math.PI / 2;
      this.clusterAnchors.set(c.name, {
        x: Math.cos(angle) * orbitRadius,
        y: Math.sin(angle) * orbitRadius,
      });
    });

    this.nodeMap.clear();
    this.nodes = (report.nodes || []).map((raw, i) => {
      const anchor = this.clusterAnchors.get(raw.cluster) || { x: 0, y: 0 };
      const jitterAngle = (i * 2.39996) % (Math.PI * 2);
      const jitterDist = 42 + (i % 6) * 20;

      const labelWidth = ctx.measureText(raw.name).width;
      const w = Math.max(96, Math.min(265, Math.ceil(labelWidth) + 38));
      const h = 34;

      const node = {
        ...raw,
        x: anchor.x + Math.cos(jitterAngle) * jitterDist,
        y: anchor.y + Math.sin(jitterAngle) * jitterDist,
        vx: 0,
        vy: 0,
        w,
        h,
        color: getClusterColor(raw.cluster, this.clusters),
      };
      this.nodeMap.set(node.id, node);
      return node;
    });

    this.applyLayout(this.layoutMode, true);
  }

  applyLayout(mode, shouldFit = false) {
    this.layoutMode = mode;

    if (mode === 'force') {
      this.alpha = 1;
      for (let i = 0; i < 140; i += 1) {
        this._stepPhysics();
      }
      this.alpha = 0.16;
    } else if (mode === 'radial') {
      this.alpha = 0;
      const sorted = [...this.nodes].sort(
        (a, b) => b.blastRadius.totalCount - a.blastRadius.totalCount || b.fanIn - a.fanIn
      );
      const rings = [[], [], [], []];
      sorted.forEach((n, idx) => {
        if (idx === 0 && sorted.length > 5) rings[0].push(n);
        else if (idx < Math.max(4, sorted.length * 0.22)) rings[1].push(n);
        else if (idx < Math.max(10, sorted.length * 0.58)) rings[2].push(n);
        else rings[3].push(n);
      });
      const radii = [0, 190, 360, 530];
      rings.forEach((ring, rIdx) => {
        const R = radii[rIdx];
        ring.forEach((n, i) => {
          const a = (i / Math.max(1, ring.length)) * Math.PI * 2 - Math.PI / 2;
          n.x = Math.cos(a) * R;
          n.y = Math.sin(a) * R;
          n.vx = 0;
          n.vy = 0;
        });
      });
    } else if (mode === 'layered') {
      this.alpha = 0;
      const buckets = new Map();
      for (const n of this.nodes) {
        let col;
        if (n.fanIn === 0 && n.fanOut > 0) col = 0;
        else if (n.instability >= 0.65) col = 1;
        else if (n.instability >= 0.3) col = 2;
        else if (n.fanIn > 0) col = 3;
        else col = 4;
        if (!buckets.has(col)) buckets.set(col, []);
        buckets.get(col).push(n);
      }

      const activeCols = [...buckets.keys()].sort((a, b) => a - b);
      const colGap = 250;
      const startX = -((activeCols.length - 1) * colGap) / 2;

      activeCols.forEach((colKey, cIdx) => {
        const items = buckets.get(colKey).sort((a, b) => a.cluster.localeCompare(b.cluster));
        const rowGap = 62;
        const startY = -((items.length - 1) * rowGap) / 2;
        items.forEach((n, rIdx) => {
          n.x = startX + cIdx * colGap;
          n.y = startY + rIdx * rowGap;
          n.vx = 0;
          n.vy = 0;
        });
      });
    }

    if (shouldFit) {
      this.fitView(true);
    }
  }

  reheat() {
    if (this.layoutMode !== 'force') {
      this.applyLayout(this.layoutMode, true);
      return;
    }
    this.alpha = 0.85;
  }

  setColorMode(mode) { this.colorMode = mode; }
  setShowLabels(val) { this.showLabels = Boolean(val); }
  setAnimateFlow(val) { this.animateFlow = Boolean(val); }
  setCyclesOnly(val) { this.cyclesOnly = Boolean(val); }

  setActiveCluster(clusterName) {
    this.activeCluster = clusterName;
    if (clusterName) {
      const subset = this.nodes.filter((n) => n.cluster === clusterName);
      if (subset.length > 0) this.fitSubset(subset);
    } else {
      this.fitView();
    }
  }

  focusCycle(cycle) {
    this.activeCycle = cycle;
    this.selectedId = null;
    if (cycle && cycle.nodes) {
      const subset = cycle.nodes.map((id) => this.nodeMap.get(id)).filter(Boolean);
      if (subset.length > 0) this.fitSubset(subset);
    }
  }

  selectNode(nodeId, flyTo = false) {
    this.activeCycle = null;
    this.selectedId = nodeId;
    if (nodeId && flyTo) {
      const node = this.nodeMap.get(nodeId);
      if (node) {
        this.targetCamX = node.x;
        this.targetCamY = node.y;
        this.targetZoom = Math.max(this.targetZoom, 0.95);
      }
    }
  }

  fitView(instant = false) {
    this.fitSubset(this.nodes, instant);
  }

  fitSubset(subset, instant = false) {
    if (!subset || subset.length === 0) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of subset) {
      minX = Math.min(minX, n.x - n.w / 2);
      maxX = Math.max(maxX, n.x + n.w / 2);
      minY = Math.min(minY, n.y - n.h / 2);
      maxY = Math.max(maxY, n.y + n.h / 2);
    }

    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, rect.width);
    const h = Math.max(260, rect.height);
    const padX = 110;
    const padY = 140;
    const spanX = Math.max(180, maxX - minX);
    const spanY = Math.max(160, maxY - minY);
    const nextZoom = Math.max(
      0.3,
      Math.min(1.2, Math.min((w - padX) / spanX, (h - padY) / spanY))
    );

    this.targetCamX = (minX + maxX) / 2;
    this.targetCamY = (minY + maxY) / 2;
    this.targetZoom = nextZoom;

    if (instant) {
      this.camX = this.targetCamX;
      this.camY = this.targetCamY;
      this.zoom = this.targetZoom;
    }
  }

  zoomBy(factor) {
    this.targetZoom = Math.max(0.24, Math.min(2.4, this.targetZoom * factor));
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.width / 2) / this.zoom + this.camX,
      y: (sy - this.height / 2) / this.zoom + this.camY,
    };
  }

  _hitTest(sx, sy) {
    const { x, y } = this.screenToWorld(sx, sy);
    for (let i = this.nodes.length - 1; i >= 0; i -= 1) {
      const n = this.nodes[i];
      const pad = 4 / this.zoom;
      if (
        x >= n.x - n.w / 2 - pad &&
        x <= n.x + n.w / 2 + pad &&
        y >= n.y - n.h / 2 - pad &&
        y <= n.y + n.h / 2 + pad
      ) {
        return n;
      }
    }
    return null;
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());

    this.canvas.addEventListener('pointerdown', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const hit = this._hitTest(sx, sy);

      this.pointerStart = { x: sx, y: sy };
      this.panMoved = false;

      if (hit) {
        this.draggedNode = hit;
        this.canvas.setPointerCapture(e.pointerId);
      } else {
        this.isPanning = true;
        this.camStart = { x: this.camX, y: this.camY };
        this.canvas.setPointerCapture(e.pointerId);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.draggedNode) {
        if (Math.hypot(sx - this.pointerStart.x, sy - this.pointerStart.y) > 4) {
          this.panMoved = true;
        }
        const w = this.screenToWorld(sx, sy);
        this.draggedNode.x = w.x;
        this.draggedNode.y = w.y;
        this.draggedNode.vx = 0;
        this.draggedNode.vy = 0;
        if (this.layoutMode === 'force') {
          this.alpha = Math.max(this.alpha, 0.1);
        }
        return;
      }

      if (this.isPanning) {
        const dx = sx - this.pointerStart.x;
        const dy = sy - this.pointerStart.y;
        if (Math.hypot(dx, dy) > 4) this.panMoved = true;
        this.camX = this.camStart.x - dx / this.zoom;
        this.camY = this.camStart.y - dy / this.zoom;
        this.targetCamX = this.camX;
        this.targetCamY = this.camY;
        return;
      }

      const hit = this._hitTest(sx, sy);
      const nextId = hit ? hit.id : null;
      this.canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (nextId !== this.hoveredId || hit) {
        this.hoveredId = nextId;
        this.onHoverNode(hit, sx, sy);
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.draggedNode) {
        const clicked = this.draggedNode;
        this.draggedNode = null;
        if (!this.panMoved) {
          this.selectNode(clicked.id, false);
          this.onSelectNode(clicked);
        }
      } else if (this.isPanning) {
        this.isPanning = false;
        if (!this.panMoved) {
          const hit = this._hitTest(sx, sy);
          if (!hit && (this.selectedId || this.activeCycle)) {
            this.selectedId = null;
            this.activeCycle = null;
            this.onSelectNode(null);
          }
        }
      }
    });

    this.canvas.addEventListener('pointerleave', () => {
      if (!this.isPanning && !this.draggedNode) {
        this.hoveredId = null;
        this.onHoverNode(null, 0, 0);
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        this.zoomBy(factor);
      },
      { passive: false }
    );
  }

  _stepPhysics() {
    if (this.alpha < 0.003 || this.nodes.length === 0) return;

    const nodes = this.nodes;
    const repulsion = 9500;
    const springLen = 185;
    const springK = 0.036;
    const clusterPull = 0.03;
    const centerPull = 0.006;

    // Pairwise box-aware repulsion so module cards never stack on top of each other
    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j += 1) {
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          dx = (Math.random() - 0.5) * 6;
          dy = (Math.random() - 0.5) * 6;
          distSq = dx * dx + dy * dy;
        }
        const dist = Math.sqrt(distSq);
        const force = (repulsion / distSq) * this.alpha;
        let fx = (dx / dist) * force;
        let fy = (dy / dist) * force;

        // Soft AABB separation
        const minX = (a.w + b.w) / 2 + 26;
        const minY = (a.h + b.h) / 2 + 24;
        const overlapX = minX - Math.abs(dx);
        const overlapY = minY - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          if (overlapX < overlapY) {
            const push = (dx >= 0 ? 1 : -1) * overlapX * 0.24;
            fx += push;
          } else {
            const push = (dy >= 0 ? 1 : -1) * overlapY * 0.28;
            fy += push;
          }
        }

        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    // Spring links
    for (const edge of this.edges) {
      const a = this.nodeMap.get(edge.source);
      const b = this.nodeMap.get(edge.target);
      if (!a || !b || a === b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const desired = a.cluster === b.cluster ? springLen * 0.85 : springLen * 1.3;
      const f = (dist - desired) * springK * this.alpha;
      const fx = (dx / dist) * f;
      const fy = (dy / dist) * f;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }

    for (const n of nodes) {
      if (n === this.draggedNode) continue;
      const anchor = this.clusterAnchors.get(n.cluster) || { x: 0, y: 0 };
      n.vx += (anchor.x - n.x) * clusterPull * this.alpha;
      n.vy += (anchor.y - n.y) * clusterPull * this.alpha;
      n.vx -= n.x * centerPull * this.alpha;
      n.vy -= n.y * centerPull * this.alpha;

      n.vx *= 0.8;
      n.vy *= 0.8;
      n.x += n.vx;
      n.y += n.vy;
    }

    this.alpha *= 0.982;
  }

  _computeHighlightState() {
    const state = {
      hasFocus: false,
      selected: null,
      upstream: new Set(),
      directBlast: new Set(),
      transitiveBlast: new Set(),
      cycleNodes: new Set(),
      cycleEdges: new Set(),
    };

    if (this.activeCycle) {
      state.hasFocus = true;
      for (const id of this.activeCycle.nodes) state.cycleNodes.add(id);
      for (let i = 0; i < this.activeCycle.path.length - 1; i += 1) {
        state.cycleEdges.add(`${this.activeCycle.path[i]}->${this.activeCycle.path[i + 1]}`);
      }
      return state;
    }

    if (this.selectedId) {
      const sel = this.nodeMap.get(this.selectedId);
      if (sel) {
        state.hasFocus = true;
        state.selected = sel.id;
        for (const imp of sel.imports || []) state.upstream.add(imp.target);
        for (const item of sel.blastRadius?.impacted || []) {
          if (item.depth === 1) state.directBlast.add(item.id);
          else state.transitiveBlast.add(item.id);
        }
      }
    }

    return state;
  }

  _accentColor(node, hl, theme) {
    if (hl.selected === node.id) return theme.isDark ? '#ededef' : '#141413';
    if (hl.directBlast.has(node.id)) return theme.edgeDirect;
    if (hl.transitiveBlast.has(node.id)) return theme.edgeTransitive;
    if (hl.upstream.has(node.id)) return theme.edgeUpstream;
    if (hl.cycleNodes.has(node.id)) return theme.edgeCycle;

    if (this.colorMode === 'risk') return riskColor(node.riskScore, theme.isDark);
    if (this.colorMode === 'blast') return blastColor(node.blastRadius?.percentage || 0, theme.isDark);
    if (this.colorMode === 'instability') return instabilityColor(node.instability, theme.isDark);
    return node.color;
  }

  _drawCurvedEdge(ctx, src, dst, opts) {
    const { stroke, lineWidth, alpha, dashed, curveSign, flowDot, idx } = opts;
    const dx = dst.x - src.x;
    const dy = dst.y - src.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 20) return;

    // Perpendicular midpoint offset for subtle clean architectural arc
    const bend = curveSign * Math.min(44, Math.max(14, dist * 0.12));
    const nx = -dy / dist;
    const ny = dx / dist;
    const cpx = (src.x + dst.x) / 2 + nx * bend;
    const cpy = (src.y + dst.y) / 2 + ny * bend;

    const start = rectAnchorPoint(src.x, src.y, src.w, src.h, cpx, cpy, 2);
    const end = rectAnchorPoint(dst.x, dst.y, dst.w, dst.h, cpx, cpy, 5);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    if (dashed) ctx.setLineDash([4, 4]);

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.quadraticCurveTo(cpx, cpy, end.x, end.y);
    ctx.stroke();

    // Tangent at end of quadratic Bézier: 2*(end - cp)
    const tx = end.x - cpx;
    const ty = end.y - cpy;
    const angle = Math.atan2(ty, tx);
    const headLen = 6 + lineWidth * 0.9;

    ctx.setLineDash([]);
    ctx.fillStyle = stroke;
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(
      end.x - headLen * Math.cos(angle - Math.PI / 6.5),
      end.y - headLen * Math.sin(angle - Math.PI / 6.5)
    );
    ctx.lineTo(
      end.x - headLen * Math.cos(angle + Math.PI / 6.5),
      end.y - headLen * Math.sin(angle + Math.PI / 6.5)
    );
    ctx.closePath();
    ctx.fill();

    // Understated precision flow tick along highlighted edges
    if (flowDot) {
      const t = (this.time * 0.38 + idx * 0.19) % 1;
      const omt = 1 - t;
      const px = omt * omt * start.x + 2 * omt * t * cpx + t * t * end.x;
      const py = omt * omt * start.y + 2 * omt * t * cpy + t * t * end.y;
      ctx.beginPath();
      ctx.arc(px, py, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawMinimap(ctx, theme) {
    if (this.nodes.length === 0 || this.width < 460) return;

    const mapW = 136;
    const mapH = 88;
    const mx = this.width - mapW - 14;
    const my = this.height - mapH - 14;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of this.nodes) {
      minX = Math.min(minX, n.x - n.w / 2 - 20);
      maxX = Math.max(maxX, n.x + n.w / 2 + 20);
      minY = Math.min(minY, n.y - n.h / 2 - 20);
      maxY = Math.max(maxY, n.y + n.h / 2 + 20);
    }
    const spanX = Math.max(240, maxX - minX);
    const spanY = Math.max(200, maxY - minY);
    const scale = Math.min((mapW - 16) / spanX, (mapH - 16) / spanY);
    const offsetX = mx + mapW / 2 - ((minX + maxX) / 2) * scale;
    const offsetY = my + mapH / 2 - ((minY + maxY) / 2) * scale;

    ctx.save();
    ctx.fillStyle = theme.minimapBg;
    ctx.strokeStyle = theme.minimapBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(mx, my, mapW, mapH, 6);
    ctx.fill();
    ctx.stroke();

    for (const n of this.nodes) {
      const px = n.x * scale + offsetX;
      const py = n.y * scale + offsetY;
      const nw = Math.max(4, n.w * scale);
      const nh = Math.max(2.5, n.h * scale);
      ctx.fillStyle =
        n.id === this.selectedId
          ? theme.minimapViewport
          : n.inCycle
          ? theme.edgeCycle
          : n.color;
      ctx.globalAlpha = n.id === this.selectedId ? 1 : 0.72;
      ctx.fillRect(px - nw / 2, py - nh / 2, nw, nh);
    }

    ctx.globalAlpha = 1;
    const topLeft = this.screenToWorld(0, 0);
    const botRight = this.screenToWorld(this.width, this.height);
    const vx = topLeft.x * scale + offsetX;
    const vy = topLeft.y * scale + offsetY;
    const vw = (botRight.x - topLeft.x) * scale;
    const vh = (botRight.y - topLeft.y) * scale;

    ctx.strokeStyle = theme.minimapViewport;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.max(mx + 2, vx),
      Math.max(my + 2, vy),
      Math.min(mapW - 4, Math.max(10, vw)),
      Math.min(mapH - 4, Math.max(10, vh))
    );
    ctx.restore();
  }

  _render() {
    const ctx = this.ctx;
    const theme = getThemeTokens();
    ctx.clearRect(0, 0, this.width, this.height);

    this.camX += (this.targetCamX - this.camX) * 0.14;
    this.camY += (this.targetCamY - this.camY) * 0.14;
    this.zoom += (this.targetZoom - this.zoom) * 0.14;

    if (this.layoutMode === 'force') {
      this._stepPhysics();
    }

    const hl = this._computeHighlightState();

    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // 1. Draw Curved Edges
    for (let idx = 0; idx < this.edges.length; idx += 1) {
      const edge = this.edges[idx];
      const src = this.nodeMap.get(edge.source);
      const dst = this.nodeMap.get(edge.target);
      if (!src || !dst) continue;
      if (this.cyclesOnly && !edge.inCycle) continue;

      const edgeKey = `${edge.source}->${edge.target}`;
      let stroke = theme.edgeDefault;
      let alpha = 0.72;
      let lineWidth = 1.15;
      let dashed = edge.kind === 'dynamic';
      let flowDot = false;

      if (this.activeCluster && src.cluster !== this.activeCluster && dst.cluster !== this.activeCluster) {
        alpha = 0.12;
      }

      if (hl.hasFocus) {
        if (this.activeCycle) {
          if (hl.cycleEdges.has(edgeKey)) {
            stroke = theme.edgeCycle;
            alpha = 0.95;
            lineWidth = 2;
            flowDot = this.animateFlow;
          } else {
            alpha = 0.08;
          }
        } else if (hl.selected) {
          const isUpstream = edge.source === hl.selected;
          const isDirectBlast = edge.target === hl.selected && hl.directBlast.has(edge.source);
          const isTransitiveBlast =
            (hl.directBlast.has(edge.target) || hl.transitiveBlast.has(edge.target)) &&
            (hl.directBlast.has(edge.source) || hl.transitiveBlast.has(edge.source));

          if (isDirectBlast) {
            stroke = theme.edgeDirect;
            alpha = 0.92;
            lineWidth = 1.85;
            flowDot = this.animateFlow;
          } else if (isTransitiveBlast) {
            stroke = theme.edgeTransitive;
            alpha = 0.82;
            lineWidth = 1.65;
            flowDot = this.animateFlow;
          } else if (isUpstream) {
            stroke = theme.edgeUpstream;
            alpha = 0.85;
            lineWidth = 1.65;
            flowDot = this.animateFlow;
          } else {
            alpha = 0.07;
          }
        }
      } else if (edge.inCycle) {
        stroke = theme.edgeCycle;
        alpha = 0.85;
        lineWidth = 1.6;
        dashed = true;
        flowDot = this.animateFlow;
      }

      const curveSign = this.bidirectionalKeys.has(edgeKey) ? 1.35 : 0.45;
      this._drawCurvedEdge(ctx, src, dst, {
        stroke,
        lineWidth,
        alpha,
        dashed,
        curveSign,
        flowDot,
        idx,
      });
    }

    // 2. Draw Crisp Architectural Module Cards
    for (const node of this.nodes) {
      if (this.cyclesOnly && !node.inCycle) continue;

      let alpha = 1;
      if (this.activeCluster && node.cluster !== this.activeCluster) alpha = 0.2;
      if (hl.hasFocus) {
        const active =
          hl.selected === node.id ||
          hl.upstream.has(node.id) ||
          hl.directBlast.has(node.id) ||
          hl.transitiveBlast.has(node.id) ||
          hl.cycleNodes.has(node.id);
        if (!active) alpha = 0.18;
      }

      const isSelected = hl.selected === node.id;
      const isHovered = this.hoveredId === node.id;
      const accent = this._accentColor(node, hl, theme);
      const x = node.x - node.w / 2;
      const y = node.y - node.h / 2;

      ctx.save();
      ctx.globalAlpha = alpha;

      // Subtle crisp paper shadow (zero neon glow)
      if (alpha > 0.5) {
        ctx.shadowColor = theme.shadow;
        ctx.shadowBlur = isSelected || isHovered ? 10 : 4;
        ctx.shadowOffsetY = isSelected || isHovered ? 3 : 1;
      }

      // Card surface
      ctx.beginPath();
      ctx.roundRect(x, y, node.w, node.h, 6);
      ctx.fillStyle = isSelected ? theme.cardBgSelected : theme.cardBg;
      ctx.fill();

      // Clear shadow before hairline stroke & typography
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Border styling
      let borderColor = theme.cardBorder;
      let borderWidth = 1;
      if (isSelected) {
        borderColor = theme.cardBgSelected;
        borderWidth = 1.5;
      } else if (hl.directBlast.has(node.id)) {
        borderColor = theme.edgeDirect;
        borderWidth = 1.6;
      } else if (hl.transitiveBlast.has(node.id) || hl.cycleNodes.has(node.id)) {
        borderColor = theme.edgeTransitive;
        borderWidth = 1.6;
      } else if (hl.upstream.has(node.id)) {
        borderColor = theme.edgeUpstream;
        borderWidth = 1.5;
      } else if (node.inCycle && !hl.hasFocus) {
        borderColor = theme.edgeCycle;
        borderWidth = 1.4;
      } else if (isHovered) {
        borderColor = theme.cardHoverBorder;
        borderWidth = 1.3;
      }

      if (node.isOrphan && !isSelected) {
        ctx.setLineDash([3, 3]);
      }
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = borderWidth;
      ctx.stroke();
      ctx.setLineDash([]);

      // Left calibrated accent dot inside card
      ctx.beginPath();
      ctx.arc(x + 12, node.y, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = isSelected
        ? theme.isDark
          ? '#09090b'
          : '#ffffff'
        : accent;
      ctx.fill();

      // Filename text
      ctx.font = `${isSelected ? '600' : '500'} 11.5px "JetBrains Mono", Consolas, monospace`;
      ctx.fillStyle = isSelected ? theme.cardTextSelected : theme.cardText;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const maxTextW = node.w - 30;
      let displayName = node.name;
      if (ctx.measureText(displayName).width > maxTextW) {
        while (displayName.length > 4 && ctx.measureText(`${displayName}…`).width > maxTextW) {
          displayName = displayName.slice(0, -1);
        }
        displayName = `${displayName}…`;
      }
      ctx.fillText(displayName, x + 22, node.y + 0.5);

      // Optional subtle cluster caption above card when zoomed in & showLabels is on
      if (this.showLabels && this.zoom >= 0.72 && alpha > 0.5) {
        ctx.font = '500 9.5px "Inter", -apple-system, sans-serif';
        ctx.fillStyle = isSelected ? theme.cardText : theme.cardSubtext;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(node.cluster, x + 2, y - 3);
      }

      // Small corner depth stamp during Blast Radius focus
      if (hl.directBlast.has(node.id) || hl.transitiveBlast.has(node.id)) {
        const badgeText = hl.directBlast.has(node.id) ? '1-HOP' : '2+';
        const badgeBg = hl.directBlast.has(node.id) ? theme.edgeDirect : theme.edgeTransitive;
        const bw = badgeText === '1-HOP' ? 34 : 20;
        const bh = 14;
        const bx = x + node.w - bw - 3;
        const by = y - bh / 2 - 2;
        ctx.fillStyle = badgeBg;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 3);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 8.5px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, bx + bw / 2, by + bh / 2 + 0.5);
      }

      ctx.restore();
    }

    ctx.restore();

    // 3. Minimap
    this._drawMinimap(ctx, theme);
  }

  _startLoop() {
    const tick = (now) => {
      this.time = now / 1000;
      this._render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
