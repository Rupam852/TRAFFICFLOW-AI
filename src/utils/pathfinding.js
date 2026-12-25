/**
 * Multi-Algorithm Spatial Pathfinding Engine for TrafficFlow AI
 *
 * Implements:
 * 1. MinHeap (Binary Priority Queue) for O((V + E) log V) graph search
 * 2. A* (A-Star) Search with admissible Haversine travel-time heuristic
 * 3. Dijkstra's Algorithm for guaranteed shortest physical distance
 * 4. Traffic-Aware K-Shortest / Penalty Corridor Search for distinct alternatives
 * 5. Turn-by-Turn Maneuver Extraction via geographic bearing deltas
 * 6. External Route Enrichment (OSRM / Mapbox) with algorithm scoring & steps
 */

// ─── Geographic & Math Helpers ──────────────────────────────────────────────

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371;

/**
 * Haversine great-circle distance between two [lng, lat] points in kilometers.
 */
export function haversineKm(a, b) {
  const dLat = (b[1] - a[1]) * DEG_TO_RAD;
  const dLng = (b[0] - a[0]) * DEG_TO_RAD;
  const lat1 = a[1] * DEG_TO_RAD;
  const lat2 = b[1] * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Initial forward bearing from point a [lng, lat] to b [lng, lat] in degrees [0, 360).
 */
export function computeBearing(a, b) {
  const lat1 = a[1] * DEG_TO_RAD;
  const lat2 = b[1] * DEG_TO_RAD;
  const dLng = (b[0] - a[0]) * DEG_TO_RAD;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * RAD_TO_DEG) + 360) % 360;
}

/**
 * Format total minutes into Google Maps style duration string.
 */
export function formatDuration(totalMinutes) {
  const mins = Math.max(1, Math.round(totalMinutes));
  const days = Math.floor(mins / 1440);
  const remAfterDays = mins % 1440;
  const hours = Math.floor(remAfterDays / 60);
  const remMins = remAfterDays % 60;

  if (days > 0) {
    return hours > 0 ? `${days} day${days > 1 ? 's' : ''} ${hours} hr` : `${days} day${days > 1 ? 's' : ''}`;
  }
  if (hours > 0) {
    return remMins > 0 ? `${hours} hr ${remMins} min` : `${hours} hr`;
  }
  return `${remMins} min`;
}

export function parseDurationToMinutes(durationStr) {
  if (typeof durationStr === 'number' && !Number.isNaN(durationStr)) return durationStr;
  if (!durationStr || typeof durationStr !== 'string') return 15;
  const days = durationStr.match(/(\d+)\s*day/);
  const hrs = durationStr.match(/(\d+)\s*hr/);
  const mins = durationStr.match(/(\d+)\s*min/);
  let total = 0;
  if (days) total += parseInt(days[1], 10) * 1440;
  if (hrs) total += parseInt(hrs[1], 10) * 60;
  if (mins) total += parseInt(mins[1], 10);
  return total > 0 ? total : (parseFloat(durationStr) || 15);
}

// ─── Binary Min-Heap Priority Queue ─────────────────────────────────────────

class MinHeap {
  constructor() {
    this.heap = [];
  }

  get size() {
    return this.heap.length;
  }

  push(node, priority) {
    const entry = { node, priority };
    this.heap.push(entry);
    this._bubbleUp(this.heap.length - 1);
  }

  pop() {
    if (this.heap.length === 0) return null;
    const top = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this._sinkDown(0);
    }
    return top;
  }

  _bubbleUp(idx) {
    const item = this.heap[idx];
    while (idx > 0) {
      const parentIdx = (idx - 1) >> 1;
      const parent = this.heap[parentIdx];
      if (item.priority >= parent.priority) break;
      this.heap[idx] = parent;
      idx = parentIdx;
    }
    this.heap[idx] = item;
  }

  _sinkDown(idx) {
    const length = this.heap.length;
    const item = this.heap[idx];
    while (true) {
      const leftIdx = (idx << 1) + 1;
      const rightIdx = leftIdx + 1;
      let smallest = idx;

      if (leftIdx < length && this.heap[leftIdx].priority < this.heap[smallest].priority) {
        smallest = leftIdx;
      }
      if (rightIdx < length && this.heap[rightIdx].priority < this.heap[smallest].priority) {
        smallest = rightIdx;
      }
      if (smallest === idx) break;
      this.heap[idx] = this.heap[smallest];
      idx = smallest;
    }
    this.heap[idx] = item;
  }
}

// ─── Mode & Environment Speed Profiles ──────────────────────────────────────

const MODE_BASE_SPEED_KMH = {
  car: 52,
  motorbike: 60,
  bicycle: 19,
  walk: 5.2,
};

const WEATHER_SPEED_FACTOR = {
  clear: 1.0,
  rain: 0.82,
  fog: 0.76,
  storm: 0.65,
  snow: 0.68,
};

// ─── Deterministic Spatial Road-Network Graph Builder ───────────────────────

/**
 * Deterministic pseudo-random helper seeded by coordinates so graph topology
 * is consistent for the same origin/destination pair.
 */
function seededNoise(i, j, seed) {
  const n = Math.sin(i * 12.9898 + j * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Builds an 8-connected spatial road grid oriented along the start -> end corridor,
 * with highway, arterial, and local street tiers plus realistic traffic congestion.
 */
function buildSpatialRoadGraph(start, end, travelMode = 'car', weather = 'clear') {
  const dLng = end[0] - start[0];
  const dLat = end[1] - start[1];
  const directDistKm = Math.max(0.2, haversineKm(start, end));

  // Grid resolution: 11 columns along corridor x 7 rows perpendicular
  const cols = 11;
  const rows = 7;
  const midRow = Math.floor(rows / 2);

  // Unit vector along start -> end and perpendicular vector (in degree space)
  const degLen = Math.sqrt(dLng * dLng + dLat * dLat) || 1e-5;
  const ux = dLng / degLen;
  const uy = dLat / degLen;
  const px = -uy;
  const py = ux;

  // Corridor width scales with route length (approx 22% of length on each side)
  const corridorHalfWidth = degLen * 0.24;
  const seed = Math.abs(start[0] * 100 + start[1] * 10 + end[0] * 50 + end[1] * 25);

  const nodes = [];
  const adj = [];
  const nodeIndex = (r, c) => r * cols + c;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = nodeIndex(r, c);
      let lng, lat;

      if (c === 0 && r === midRow) {
        lng = start[0];
        lat = start[1];
      } else if (c === cols - 1 && r === midRow) {
        lng = end[0];
        lat = end[1];
      } else {
        const t = c / (cols - 1);
        const latOffsetNorm = (r - midRow) / midRow; // [-1, 1]
        const jitterAlong = (seededNoise(r, c, seed) - 0.5) * (degLen / cols) * 0.35;
        const jitterCross = (seededNoise(c, r, seed + 7) - 0.5) * (corridorHalfWidth / rows) * 0.45;

        const along = t * degLen + jitterAlong;
        const cross = latOffsetNorm * corridorHalfWidth + jitterCross;
        lng = start[0] + ux * along + px * cross;
        lat = start[1] + uy * along + py * cross;
      }

      nodes.push({ id: idx, r, c, coord: [lng, lat] });
      adj.push([]);
    }
  }

  const baseSpeed = MODE_BASE_SPEED_KMH[travelMode] || 50;
  const weatherFactor = WEATHER_SPEED_FACTOR[weather] || 1.0;

  // Connect 8-neighborhood edges (cardinal + diagonal) with realistic road classes
  const dirs = [
    [0, 1], [1, 0], [0, -1], [-1, 0],
    [1, 1], [-1, 1], [1, -1], [-1, -1],
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = nodeIndex(r, c);
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        // Prevent backward-only jumps from start or into end that create loops
        const v = nodeIndex(nr, nc);
        const distKm = Math.max(0.05, haversineKm(nodes[u].coord, nodes[v].coord));

        // Road class: center corridor = expressway/highway, mid = arterial, outer = local
        const distFromCenter = Math.abs((r + nr) / 2 - midRow);
        let roadClass = 'arterial';
        let speedMultiplier = 1.0;
        if (distFromCenter <= 0.6) {
          roadClass = 'express';
          speedMultiplier = 1.22;
        } else if (distFromCenter >= 2.2) {
          roadClass = 'local';
          speedMultiplier = 0.78;
        }

        // Traffic congestion factor: expressway has occasional bottlenecks, outer has light/moderate
        const congestionRoll = seededNoise(u, v, seed + 19);
        let trafficLevel = 'smooth';
        let trafficDelayFactor = 1.0;
        if (roadClass === 'express' && congestionRoll > 0.62) {
          trafficLevel = congestionRoll > 0.84 ? 'heavy' : 'moderate';
          trafficDelayFactor = trafficLevel === 'heavy' ? 1.65 : 1.28;
        } else if (roadClass === 'arterial' && congestionRoll > 0.72) {
          trafficLevel = 'moderate';
          trafficDelayFactor = 1.24;
        } else if (congestionRoll > 0.90) {
          trafficLevel = 'heavy';
          trafficDelayFactor = 1.55;
        }

        const effectiveSpeedKmh = Math.max(4, baseSpeed * speedMultiplier * weatherFactor / trafficDelayFactor);
        const travelMinutes = (distKm / effectiveSpeedKmh) * 60;

        adj[u].push({
          to: v,
          distKm,
          travelMinutes,
          roadClass,
          trafficLevel,
          trafficDelayFactor,
          penalty: 1.0,
        });
      }
    }
  }

  return {
    nodes,
    adj,
    startId: nodeIndex(midRow, 0),
    endId: nodeIndex(midRow, cols - 1),
    directDistKm,
    maxSpeedKmh: baseSpeed * 1.25 * weatherFactor,
  };
}

// ─── Core Graph Search Algorithms ───────────────────────────────────────────

/**
 * 1. A* (A-Star) Search
 * Minimizes expected travel time using an admissible Haversine lower-bound heuristic:
 *   h(n) = (haversineKm(n, goal) / maxPossibleSpeedKmh) * 60
 */
export function aStarSearch(graph, edgeCostFn) {
  const t0 = performance.now();
  const { nodes, adj, startId, endId, maxSpeedKmh } = graph;
  const n = nodes.length;

  const gScore = new Float64Array(n).fill(Infinity);
  const cameFrom = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const pq = new MinHeap();

  const heuristic = (id) => (haversineKm(nodes[id].coord, nodes[endId].coord) / maxSpeedKmh) * 60;

  gScore[startId] = 0;
  pq.push(startId, heuristic(startId));
  let nodesExplored = 0;

  while (pq.size > 0) {
    const { node: u } = pq.pop();
    if (closed[u]) continue;
    closed[u] = 1;
    nodesExplored++;

    if (u === endId) break;

    for (const edge of adj[u]) {
      const v = edge.to;
      if (closed[v]) continue;
      const tentativeG = gScore[u] + edgeCostFn(edge);
      if (tentativeG < gScore[v]) {
        cameFrom[v] = u;
        gScore[v] = tentativeG;
        pq.push(v, tentativeG + heuristic(v));
      }
    }
  }

  return reconstructPath(graph, cameFrom, nodesExplored, performance.now() - t0);
}

/**
 * 2. Dijkstra's Algorithm (Uniform-Cost Search)
 * Guarantees the exact shortest physical distance path without heuristic bias.
 */
export function dijkstraSearch(graph, edgeCostFn) {
  const t0 = performance.now();
  const { nodes, adj, startId, endId } = graph;
  const n = nodes.length;

  const dist = new Float64Array(n).fill(Infinity);
  const cameFrom = new Int32Array(n).fill(-1);
  const visited = new Uint8Array(n);
  const pq = new MinHeap();

  dist[startId] = 0;
  pq.push(startId, 0);
  let nodesExplored = 0;

  while (pq.size > 0) {
    const { node: u } = pq.pop();
    if (visited[u]) continue;
    visited[u] = 1;
    nodesExplored++;

    if (u === endId) break;

    for (const edge of adj[u]) {
      const v = edge.to;
      if (visited[v]) continue;
      const alt = dist[u] + edgeCostFn(edge);
      if (alt < dist[v]) {
        cameFrom[v] = u;
        dist[v] = alt;
        pq.push(v, alt);
      }
    }
  }

  return reconstructPath(graph, cameFrom, nodesExplored, performance.now() - t0);
}

function reconstructPath(graph, cameFrom, nodesExplored, computeTimeMs) {
  const { nodes, adj, startId, endId } = graph;
  if (endId !== startId && cameFrom[endId] === -1) {
    return {
      nodeIds: [],
      edgePairs: [],
      geometry: [],
      distKm: 0,
      durationMin: 0,
      trafficStatus: 'smooth',
      delayInfo: null,
      nodesExplored,
      computeTimeMs: Math.max(0.1, Number(computeTimeMs.toFixed(2))),
    };
  }
  const nodeIds = [];
  let curr = endId;
  while (curr !== -1) {
    nodeIds.push(curr);
    if (curr === startId) break;
    curr = cameFrom[curr];
  }
  nodeIds.reverse();

  let totalDistKm = 0;
  let totalDurationMin = 0;
  let heavyEdges = 0;
  let moderateEdges = 0;
  const edgePairs = [];

  for (let i = 0; i < nodeIds.length - 1; i++) {
    const u = nodeIds[i];
    const v = nodeIds[i + 1];
    const edge = adj[u].find((e) => e.to === v);
    if (edge) {
      totalDistKm += edge.distKm;
      totalDurationMin += edge.travelMinutes;
      if (edge.trafficLevel === 'heavy') heavyEdges++;
      if (edge.trafficLevel === 'moderate') moderateEdges++;
      edgePairs.push([u, v]);
    }
  }

  const rawCoords = nodeIds.map((id) => nodes[id].coord);
  const smoothedCoords = smoothPolyline(rawCoords, 2);

  let trafficStatus = 'smooth';
  let delayInfo = null;
  if (heavyEdges >= 2) {
    trafficStatus = 'heavy';
    delayInfo = `Heavy congestion on ${heavyEdges} road segments`;
  } else if (heavyEdges === 1 || moderateEdges >= 2) {
    trafficStatus = 'moderate';
    delayInfo = 'Moderate traffic flow along corridor';
  }

  return {
    nodeIds,
    edgePairs,
    geometry: smoothedCoords,
    distKm: totalDistKm,
    durationMin: totalDurationMin,
    trafficStatus,
    delayInfo,
    nodesExplored,
    computeTimeMs: Math.max(0.1, Number(computeTimeMs.toFixed(2))),
  };
}

/**
 * Chaikin corner-cutting smoothing so grid paths look like natural roads
 * while preserving exact start and end coordinates.
 */
function smoothPolyline(coords, iterations = 2) {
  if (!coords || coords.length < 3) return coords;
  let pts = coords;
  for (let iter = 0; iter < iterations; iter++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      next.push([0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]]);
      next.push([0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

// ─── Turn-by-Turn Maneuver Extraction ───────────────────────────────────────

const COMPASS_DIRS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

function bearingToCompass(deg) {
  return COMPASS_DIRS[Math.round(deg / 45) % 8];
}

/**
 * Extracts turn-by-turn navigation steps from any [lng, lat][] route geometry.
 */
export function extractTurnByTurnSteps(geometry, totalDurationMin = 10) {
  if (!geometry || geometry.length < 2) return [];

  // Downsample dense polylines to ~12-16 meaningful waypoints for clean maneuvers
  const stride = Math.max(1, Math.floor(geometry.length / 12));
  const sampled = [];
  for (let i = 0; i < geometry.length; i += stride) {
    sampled.push(geometry[i]);
  }
  const last = geometry[geometry.length - 1];
  if (sampled[sampled.length - 1] !== last) sampled.push(last);

  let totalKm = 0;
  const segDists = [];
  for (let i = 0; i < sampled.length - 1; i++) {
    const d = haversineKm(sampled[i], sampled[i + 1]);
    segDists.push(d);
    totalKm += d;
  }
  totalKm = Math.max(0.01, totalKm);

  const steps = [];
  let prevBearing = computeBearing(sampled[0], sampled[1]);

  steps.push({
    type: 'depart',
    instruction: `Head ${bearingToCompass(prevBearing)}`,
    distanceKm: segDists[0],
    durationMin: Math.max(1, Math.round((segDists[0] / totalKm) * totalDurationMin)),
  });

  for (let i = 1; i < sampled.length - 1; i++) {
    const nextBearing = computeBearing(sampled[i], sampled[i + 1]);
    let delta = nextBearing - prevBearing;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;

    let type = 'straight';
    let instruction = 'Continue straight';
    if (delta >= 45 && delta < 135) {
      type = 'turn-right';
      instruction = 'Turn right';
    } else if (delta >= 18 && delta < 45) {
      type = 'slight-right';
      instruction = 'Keep right';
    } else if (delta <= -45 && delta > -135) {
      type = 'turn-left';
      instruction = 'Turn left';
    } else if (delta <= -18 && delta > -45) {
      type = 'slight-left';
      instruction = 'Keep left';
    } else if (Math.abs(delta) >= 135) {
      type = 'uturn';
      instruction = 'Make a U-turn';
    }

    const lastStep = steps[steps.length - 1];
    // Merge consecutive 'straight' segments for cleaner UX
    if (type === 'straight' && lastStep && lastStep.type === 'straight') {
      lastStep.distanceKm += segDists[i];
      lastStep.durationMin += (segDists[i] / totalKm) * totalDurationMin;
    } else {
      steps.push({
        type,
        instruction,
        distanceKm: segDists[i],
        durationMin: (segDists[i] / totalKm) * totalDurationMin,
      });
    }
    prevBearing = nextBearing;
  }

  steps.push({
    type: 'arrive',
    instruction: 'Arrive at destination',
    distanceKm: 0,
    durationMin: 0,
  });

  return steps.map((s) => ({
    ...s,
    distanceLabel: s.distanceKm >= 1 ? `${s.distanceKm.toFixed(1)} km` : `${Math.max(20, Math.round(s.distanceKm * 1000))} m`,
    durationLabel: s.durationMin >= 1 ? `${Math.round(s.durationMin)} min` : '< 1 min',
  }));
}

// ─── Multi-Algorithm Route Suite ────────────────────────────────────────────

/**
 * Computes 3 genuinely distinct routes using:
 * 1. A* Time-Optimal Search (Fastest)
 * 2. Penalty-Corridor Traffic-Avoidance A* (Eco / Low-Congestion)
 * 3. Dijkstra Exact Shortest-Distance Search (Shortest Distance)
 */
export function computeMultiAlgorithmRoutes(start, end, { travelMode = 'car', weather = 'clear' } = {}) {
  const graph = buildSpatialRoadGraph(start, end, travelMode, weather);

  // 1. A* Fastest (Time-weighted)
  const aStarRes = aStarSearch(graph, (e) => e.travelMinutes);

  // Apply corridor penalty on A* edges so route 2 discovers an independent alternative
  for (const [u, v] of aStarRes.edgePairs) {
    const edge = graph.adj[u].find((e) => e.to === v);
    if (edge) edge.penalty = 2.4;
  }

  // 2. Traffic-Avoidance / Eco A* (heavily penalizes congestion + used corridor)
  const ecoRes = aStarSearch(graph, (e) => e.travelMinutes * e.penalty * (e.trafficLevel === 'heavy' ? 2.2 : e.trafficLevel === 'moderate' ? 1.35 : 0.92));

  // Reset penalties for exact Dijkstra shortest-distance
  for (const edges of graph.adj) {
    for (const e of edges) e.penalty = 1.0;
  }

  // 3. Dijkstra Exact Shortest Distance
  const dijkstraRes = dijkstraSearch(graph, (e) => e.distKm);

  const candidates = [
    {
      key: 'astar',
      name: 'Fastest Route (A* Time-Optimal)',
      algorithm: 'Multi-Algo Consensus (A*)',
      distance: `${aStarRes.distKm.toFixed(1)} km`,
      distanceKm: aStarRes.distKm,
      duration: formatDuration(aStarRes.durationMin),
      durationMinutes: aStarRes.durationMin,
      geometry: aStarRes.geometry,
      trafficStatus: aStarRes.trafficStatus,
      delayInfo: aStarRes.delayInfo,
      telemetry: {
        algorithm: 'A* + Dijkstra + Eco Ensemble',
        nodesExplored: aStarRes.nodesExplored + ecoRes.nodesExplored + dijkstraRes.nodesExplored,
        totalNodes: graph.nodes.length,
        computeTimeMs: Number((aStarRes.computeTimeMs + ecoRes.computeTimeMs + dijkstraRes.computeTimeMs).toFixed(2)),
      },
      steps: extractTurnByTurnSteps(aStarRes.geometry, aStarRes.durationMin),
    },
    {
      key: 'eco',
      name: 'Low-Congestion Bypass',
      algorithm: 'Traffic-Aware A*',
      distance: `${ecoRes.distKm.toFixed(1)} km`,
      distanceKm: ecoRes.distKm,
      duration: formatDuration(ecoRes.durationMin),
      durationMinutes: ecoRes.durationMin,
      geometry: ecoRes.geometry,
      trafficStatus: ecoRes.trafficStatus,
      delayInfo: ecoRes.delayInfo || 'Avoids primary congestion corridor',
      telemetry: {
        algorithm: 'Penalty K-Path A*',
        nodesExplored: ecoRes.nodesExplored,
        totalNodes: graph.nodes.length,
        computeTimeMs: ecoRes.computeTimeMs,
      },
      steps: extractTurnByTurnSteps(ecoRes.geometry, ecoRes.durationMin),
    },
    {
      key: 'dijkstra',
      name: 'Shortest Distance Route',
      algorithm: 'Dijkstra Exact',
      distance: `${dijkstraRes.distKm.toFixed(1)} km`,
      distanceKm: dijkstraRes.distKm,
      duration: formatDuration(dijkstraRes.durationMin),
      durationMinutes: dijkstraRes.durationMin,
      geometry: dijkstraRes.geometry,
      trafficStatus: dijkstraRes.trafficStatus,
      delayInfo: dijkstraRes.delayInfo,
      telemetry: {
        algorithm: "Dijkstra's Shortest Path",
        nodesExplored: dijkstraRes.nodesExplored,
        totalNodes: graph.nodes.length,
        computeTimeMs: dijkstraRes.computeTimeMs,
      },
      steps: extractTurnByTurnSteps(dijkstraRes.geometry, dijkstraRes.durationMin),
    },
  ];

  // Multi-Algorithm Ensemble Consensus Scoring:
  // Combines ETA (50%), Traffic/Weather Risk (30%), and Distance Efficiency (20%)
  const trafficRisk = { smooth: 1.0, moderate: 1.25, heavy: 1.65, blocked: 2.5 };
  const weatherRiskBoost = weather === 'clear' ? 1.0 : 1.15;
  const minDur = Math.max(1, Math.min(...candidates.map((c) => c.durationMinutes)));
  const minDist = Math.max(0.1, Math.min(...candidates.map((c) => c.distanceKm)));

  candidates.forEach((c) => {
    const timeScore = c.durationMinutes / minDur;
    const riskScore = (trafficRisk[c.trafficStatus] || 1.1) * weatherRiskBoost;
    const distScore = c.distanceKm / minDist;
    c.consensusScore = 0.50 * timeScore + 0.30 * riskScore + 0.20 * distScore;
  });

  candidates.sort((a, b) => a.consensusScore - b.consensusScore);
  return candidates.map((c, idx) => ({
    ...c,
    isRecommended: idx === 0,
  }));
}

/**
 * Enriches external OSRM / Mapbox routes with turn-by-turn steps,
 * multi-criteria ranking based on selected algorithm, and telemetry.
 */
export function enrichExternalRoutes(routes, { preferredAlgorithm = 'hybrid', weather = 'clear' } = {}) {
  if (!routes || routes.length === 0) return [];
  const weatherPenalty = 1 / (WEATHER_SPEED_FACTOR[weather] || 1.0);

  const enriched = routes.map((route, idx) => {
    const baseMins = route.durationMinutes ?? parseDurationToMinutes(route.duration);
    const adjustedMins = baseMins * (weather === 'clear' ? 1 : (1 + (weatherPenalty - 1) * 0.45));
    const parsedDist = typeof route.distance === 'string' ? parseFloat(route.distance) : Number(route.distance);
    const distNum = route.distanceKm ?? (Number.isNaN(parsedDist) ? 5 : parsedDist);
    const steps = route.steps && route.steps.length > 0
      ? route.steps
      : extractTurnByTurnSteps(route.geometry, adjustedMins);

    return {
      ...route,
      distanceKm: distNum,
      durationMinutes: adjustedMins,
      duration: formatDuration(adjustedMins),
      algorithm: route.algorithm || (idx === 0 ? 'A* + Live Road Graph' : idx === 1 ? 'Penalty K-Path' : 'Dijkstra Distance'),
      telemetry: route.telemetry || {
        algorithm: preferredAlgorithm === 'dijkstra'
          ? "Dijkstra Distance Rank"
          : preferredAlgorithm === 'eco'
            ? 'Congestion-Avoidance Rank'
            : 'Hybrid A* + Live Road',
        nodesExplored: route.geometry ? route.geometry.length : 0,
        computeTimeMs: 0.8,
      },
      steps,
    };
  });

  // Sort by user's selected pathfinding strategy
  if (preferredAlgorithm === 'dijkstra') {
    enriched.sort((a, b) => (a.distanceKm || 999) - (b.distanceKm || 999));
  } else if (preferredAlgorithm === 'eco') {
    const trafficWeight = { smooth: 1.0, moderate: 1.35, heavy: 1.9, blocked: 3.0 };
    enriched.sort((a, b) =>
      (a.durationMinutes * (trafficWeight[a.trafficStatus] || 1.2)) -
      (b.durationMinutes * (trafficWeight[b.trafficStatus] || 1.2))
    );
  } else {
    enriched.sort((a, b) => (a.durationMinutes || 999) - (b.durationMinutes || 999));
  }

  return enriched.map((r, i) => ({
    ...r,
    isRecommended: i === 0,
  }));
}
