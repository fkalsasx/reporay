/**
 * Tarjan's Strongly Connected Components algorithm (O(V + E)).
 */
export function findStronglyConnectedComponents(nodeIds, outgoingMap) {
  let index = 0;
  const indices = new Map();
  const lowlinks = new Map();
  const stack = [];
  const onStack = new Set();
  const components = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlinks.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    const neighbors = outgoingMap.get(v) || [];
    for (const w of neighbors) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlinks.set(v, Math.min(lowlinks.get(v), lowlinks.get(w)));
      } else if (onStack.has(w)) {
        lowlinks.set(v, Math.min(lowlinks.get(v), indices.get(w)));
      }
    }

    if (lowlinks.get(v) === indices.get(v)) {
      const scc = [];
      while (true) {
        const w = stack.pop();
        onStack.delete(w);
        scc.push(w);
        if (w === v) break;
      }
      components.push(scc);
    }
  }

  for (const id of nodeIds) {
    if (!indices.has(id)) {
      strongConnect(id);
    }
  }

  return components;
}

/**
 * Extracts concrete minimal simple cycles from each non-trivial SCC
 * (plus any self-loops) so diagnostics show exact dependency chains.
 */
function extractCyclesFromSCCs(components, outgoingMap) {
  const cycles = [];
  const seenKeys = new Set();

  function canonicalCycleKey(cycleNodes) {
    // Rotate so lexicographically smallest node is first
    let minIdx = 0;
    for (let i = 1; i < cycleNodes.length; i += 1) {
      if (cycleNodes[i] < cycleNodes[minIdx]) minIdx = i;
    }
    const rotated = [
      ...cycleNodes.slice(minIdx),
      ...cycleNodes.slice(0, minIdx),
    ];
    return rotated.join(' -> ');
  }

  for (const scc of components) {
    // Check self-loops
    if (scc.length === 1) {
      const single = scc[0];
      const outs = outgoingMap.get(single) || [];
      if (outs.includes(single)) {
        const key = `${single} -> ${single}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          cycles.push({
            id: `cycle-${cycles.length + 1}`,
            length: 1,
            nodes: [single],
            path: [single, single],
          });
        }
      }
      continue;
    }

    const sccSet = new Set(scc);
    const sortedMembers = [...scc].sort();

    // For each member, BFS shortest cycle returning to itself within the SCC
    for (const start of sortedMembers) {
      if (cycles.length >= 40) break;

      const queue = [[start]];
      const visited = new Set([start]);
      let found = null;

      while (queue.length > 0 && !found) {
        const currentPath = queue.shift();
        const last = currentPath[currentPath.length - 1];
        const neighbors = (outgoingMap.get(last) || []).filter((n) => sccSet.has(n));

        for (const next of neighbors) {
          if (next === start && currentPath.length >= 2) {
            found = currentPath;
            break;
          }
          if (!visited.has(next) && currentPath.length < 10) {
            visited.add(next);
            queue.push([...currentPath, next]);
          }
        }
      }

      if (found) {
        const key = canonicalCycleKey(found);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          cycles.push({
            id: `cycle-${cycles.length + 1}`,
            length: found.length,
            nodes: found,
            path: [...found, found[0]],
          });
        }
      }
    }
  }

  return cycles.sort((a, b) => a.length - b.length || a.nodes[0].localeCompare(b.nodes[0]));
}

/**
 * Computes reverse BFS blast radius: if `startId` changes or breaks,
 * which modules directly (depth 1) or transitively (depth >= 2) depend on it?
 */
function computeBlastRadius(startId, incomingMap, totalNodes) {
  const visited = new Map();
  const queue = [{ id: startId, depth: 0 }];

  while (queue.length > 0) {
    const { id, depth } = queue.shift();
    const dependents = incomingMap.get(id) || [];
    for (const dep of dependents) {
      if (dep === startId || visited.has(dep)) continue;
      const nextDepth = depth + 1;
      visited.set(dep, nextDepth);
      queue.push({ id: dep, depth: nextDepth });
    }
  }

  const impacted = [...visited.entries()]
    .map(([id, depth]) => ({ id, depth }))
    .sort((a, b) => a.depth - b.depth || a.id.localeCompare(b.id));

  const directCount = impacted.filter((item) => item.depth === 1).length;
  const maxDepth = impacted.reduce((m, item) => Math.max(m, item.depth), 0);
  const denominator = Math.max(1, totalNodes - 1);
  const percentage = Number(((impacted.length / denominator) * 100).toFixed(1));

  return {
    directCount,
    totalCount: impacted.length,
    percentage,
    maxDepth,
    impacted,
  };
}

function detectCluster(fileId) {
  const parts = fileId.split('/');
  if (parts.length === 1) return 'root';
  if (parts.length === 2) return parts[0];
  if (parts[0] === 'src' || parts[0] === 'lib' || parts[0] === 'app' || parts[0] === 'packages') {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts[0];
}

function isEntryPointFile(file) {
  const lowerId = file.id.toLowerCase();
  const lowerName = file.name.toLowerCase();
  if (file.language === 'html') return true;
  if (/^(?:bin|scripts|test|tests|__tests__|e2e|examples)\//.test(lowerId)) return true;
  if (/\.(?:test|spec|config|rc)\.[^.]+$/.test(lowerName)) return true;
  if (/^(?:index|main|app|server|cli|entry|bootstrap|manage|wsgi|asgi)\.[^.]+$/.test(lowerName)) {
    return true;
  }
  return false;
}

export function buildDependencyGraph(parsedFiles, edges) {
  const nodeIds = parsedFiles.map((f) => f.id);
  const outgoingMap = new Map(nodeIds.map((id) => [id, []]));
  const incomingMap = new Map(nodeIds.map((id) => [id, []]));

  for (const edge of edges) {
    if (outgoingMap.has(edge.source) && incomingMap.has(edge.target)) {
      outgoingMap.get(edge.source).push(edge.target);
      incomingMap.get(edge.target).push(edge.source);
    }
  }

  const sccs = findStronglyConnectedComponents(nodeIds, outgoingMap);
  const cycles = extractCyclesFromSCCs(sccs, outgoingMap);

  const cycleMembership = new Map();
  const cycleEdgeSet = new Set();

  for (const cycle of cycles) {
    for (const nodeId of cycle.nodes) {
      if (!cycleMembership.has(nodeId)) cycleMembership.set(nodeId, []);
      cycleMembership.get(nodeId).push(cycle.id);
    }
    for (let i = 0; i < cycle.path.length - 1; i += 1) {
      cycleEdgeSet.add(`${cycle.path[i]}->${cycle.path[i + 1]}`);
    }
  }

  const annotatedEdges = edges.map((edge) => ({
    ...edge,
    inCycle: cycleEdgeSet.has(`${edge.source}->${edge.target}`),
  }));

  const nodes = parsedFiles.map((file) => {
    const outgoing = outgoingMap.get(file.id) || [];
    const incoming = incomingMap.get(file.id) || [];
    const fanOut = outgoing.length;
    const fanIn = incoming.length;
    const instability =
      fanIn + fanOut === 0 ? 0 : Number((fanOut / (fanIn + fanOut)).toFixed(3));
    const blastRadius = computeBlastRadius(file.id, incomingMap, parsedFiles.length);
    const entryPoint = isEntryPointFile(file);
    const inCycles = cycleMembership.get(file.id) || [];
    const isOrphan =
      fanIn === 0 &&
      !entryPoint &&
      file.language !== 'css' &&
      parsedFiles.length > 1;

    return {
      id: file.id,
      name: file.name,
      ext: file.ext,
      language: file.language,
      cluster: detectCluster(file.id),
      bytes: file.bytes,
      totalLines: file.totalLines,
      codeLines: file.codeLines,
      commentLines: file.commentLines,
      blankLines: file.blankLines,
      complexity: file.complexity,
      maxNesting: file.maxNesting,
      functions: file.functions,
      exports: file.exports,
      todos: file.todos,
      externalDeps: file.externalDeps,
      imports: file.imports,
      dependents: [...incoming].sort(),
      fanIn,
      fanOut,
      instability,
      blastRadius,
      isEntryPoint: entryPoint,
      isOrphan,
      inCycle: inCycles.length > 0,
      cycleIds: inCycles,
    };
  });

  // Build cluster summaries
  const clusterMap = new Map();
  for (const node of nodes) {
    if (!clusterMap.has(node.cluster)) {
      clusterMap.set(node.cluster, {
        name: node.cluster,
        fileCount: 0,
        codeLines: 0,
        avgComplexity: 0,
        cycleFiles: 0,
        _totalComplexity: 0,
      });
    }
    const c = clusterMap.get(node.cluster);
    c.fileCount += 1;
    c.codeLines += node.codeLines;
    c._totalComplexity += node.complexity;
    if (node.inCycle) c.cycleFiles += 1;
  }

  const clusters = [...clusterMap.values()]
    .map(({ _totalComplexity, ...rest }) => ({
      ...rest,
      avgComplexity: Number((_totalComplexity / Math.max(1, rest.fileCount)).toFixed(1)),
    }))
    .sort((a, b) => b.fileCount - a.fileCount || a.name.localeCompare(b.name));

  return { nodes, edges: annotatedEdges, cycles, clusters };
}
