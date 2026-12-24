// frontend/src/pages/landing/filmShapes.js
//
// Point clouds for the scroll film, in 3D. Each shape is N points
// [x, y, z, colour]; the film's particles fly from one to the next, so every
// shape has exactly N. Units: y runs -1..1 over the frame's height, z = 0 is
// the plane the paper lies in, negative z is further away.
//
//   0 voice  - rows of a sound wave receding into the distance (the shader
//              moves them, see terrain() in filmRenderer.js)
//   1 sheet  - the sheet of paper the words land on
//   2 dust   - loose light drifting behind the sheet while it is marked
//   3 graph  - the 93-topic prerequisite graph with one gap's chain lit
//   4 climb  - the rating, session by session, as a ridge

import { KNOWLEDGE_CATEGORIES } from "./content";

export const PAL = { violet: 0, lavender: 1, green: 2, yellow: 3, dim: 4, white: 5, magenta: 6, coral: 7 };
export const PALETTE_HEX = ["#8566ff", "#d9d2ff", "#3ddc9f", "#ffe14d", "#5646b8", "#ffffff", "#d45aa8", "#ff8a70"];

// Where the gap's three topics sit on the stage, as fractions of its half
// size. The labels are placed from the same numbers.
export const CHAIN = [
  { name: "Hash maps", x: -0.62, y: -0.5 },
  { name: "Caching", x: 0.02, y: 0.02 },
  { name: "Rate limiting", x: 0.56, y: 0.56 },
];

export const FILM_SCORES = [
  ["Technical accuracy", 8.2],
  ["Problem solving", 7.6],
  ["Communication", 6.9],
  ["Culture fit", 7.8],
  ["Confidence", 6.4],
];
export const FILM_OVERALL = FILM_SCORES.reduce((sum, [, v]) => sum + v, 0) / FILM_SCORES.length;

// The last step is what update_elo() gives for a 7.4 on a difficulty-4
// question from 1284 (backend/engines/adaptive_difficulty.py).
export const FILM_ELO = [1188, 1204, 1197, 1231, 1226, 1259, 1284, 1288];

// Deterministic, so shapes don't reshuffle on a resize.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Exactly n points, shuffled: any first part of the list is an even sample of
// the whole shape, which lets the renderer draw fewer on a slow device.
function fit(points, n, rand) {
  const src = points.slice();
  for (let i = src.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [src[i], src[j]] = [src[j], src[i]];
  }
  return Array.from({ length: n }, (_, i) => src[i % src.length]);
}

const inDisc = (rand, r) => {
  const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * r;
  return [Math.cos(a) * d, Math.sin(a) * d];
};

// Rows from just in front of you to the horizon, each exactly as wide as the
// frame at its distance. The voice peaks at the middle of the stage (x = 0).
function voice(n, { aspect, cx }, rand) {
  const rows = n > 5000 ? 34 : 26;
  const cols = Math.ceil(n / rows);
  const pts = [];
  for (let r = 0; r < rows; r++) {
    const z = 0.7 - (r / (rows - 1)) * 2.9;
    const wide = ((2.6 - z) / 2.6) * aspect;
    for (let c = 0; c < cols; c++) pts.push([(((c + 0.5) / cols * 2 - 1) * 1.08 - cx) * wide, 0, z, PAL.violet]);
  }
  return fit(pts, n, rand);
}

function sheet(n, { page }, rand) {
  const { x, y, hw, hh } = page;
  const pts = [];
  const lines = 9;
  while (pts.length < n) {
    const k = rand();
    if (k < 0.22) { // the edge
      const t = rand() * 2 - 1, side = Math.floor(rand() * 4);
      pts.push([x + (side < 2 ? t : side === 2 ? 1 : -1) * hw, y + (side < 2 ? (side ? 1 : -1) : t) * hh, 0, PAL.white]);
    } else if (k < 0.62) { // lines of writing
      const l = Math.floor(rand() * lines);
      const len = l % 3 === 2 ? 0.55 : 0.86;
      pts.push([x + (-0.86 + rand() * (len + 0.86)) * hw, y + (0.66 - (l / (lines - 1)) * 1.4) * hh + (rand() - 0.5) * 0.012, 0.01, PAL.lavender]);
    } else pts.push([x + (rand() * 2 - 1) * hw, y + (rand() * 2 - 1) * hh, 0, PAL.dim]);
  }
  return fit(pts, n, rand);
}

function dust(n, { w, h, page }, rand) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const r = 1.02 + Math.pow(rand(), 1.7) * 1.1;
    const c = rand();
    pts.push([page.x + Math.cos(a) * r * Math.max(page.hw, w * 0.55), page.y + Math.sin(a) * r * Math.max(page.hh, h * 0.6), -0.15 - rand() * 1.3,
      c < 0.5 ? PAL.dim : c < 0.78 ? PAL.violet : c < 0.92 ? PAL.magenta : PAL.lavender]);
  }
  return pts;
}

function graph(n, { w, h }, rand) {
  const cats = KNOWLEDGE_CATEGORIES;
  const nodes = [], edges = [];
  const small = Math.min(w, h);
  cats.forEach((cat, ci) => {
    const a = (ci / cats.length) * Math.PI * 2 - Math.PI / 2;
    const cx = Math.cos(a) * w * 0.82, cy = Math.sin(a) * h * 0.82, cz = -0.25 - 0.75 * Math.abs(Math.sin(a * 1.5 + 0.6));
    const first = nodes.length;
    cat.nodes.forEach((node, i) => {
      const r = Math.sqrt((i + 0.6) / cat.nodes.length) * small * 0.36, t = i * 2.39996;
      nodes.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r, z: cz + Math.sin(t * 1.7) * 0.28,
        c: node.status === "passed" ? PAL.green : node.status === "gap" ? PAL.coral : PAL.dim });
      if (i > 0) edges.push([first + Math.floor(i / 2), first + i]);
    });
    if (ci > 0) edges.push([first, first - cats[ci - 1].nodes.length]);
    if (ci === cats.length - 1) edges.push([first, 0]);
  });
  const pts = [];
  const chainShare = Math.floor(n * 0.2), nodeShare = Math.floor(n * 0.42);
  // The chain is the subject: dense, in the paper's plane, highlighter yellow.
  const C = CHAIN.map((p) => ({ x: p.x * w, y: p.y * h }));
  for (let i = 0; i < chainShare; i++) {
    if (i % 2) {
      const s = i % 4 === 1 ? 0 : 1, t = rand();
      pts.push([C[s].x + (C[s + 1].x - C[s].x) * t, C[s].y + (C[s + 1].y - C[s].y) * t + (rand() - 0.5) * 0.008, 0, PAL.yellow]);
    } else {
      const p = C[(i / 2) % 3], [dx, dy] = inDisc(rand, small * 0.075);
      pts.push([p.x + dx, p.y + dy, 0, PAL.yellow]);
    }
  }
  const per = Math.max(3, Math.round(nodeShare / nodes.length));
  nodes.forEach((nd) => {
    for (let j = 0; j < per; j++) { const [dx, dy] = inDisc(rand, small * 0.034); pts.push([nd.x + dx, nd.y + dy, nd.z, nd.c]); }
  });
  while (pts.length < n) {
    const [a, b] = edges[Math.floor(rand() * edges.length)], A = nodes[a], B = nodes[b], t = rand();
    pts.push([A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, A.z + (B.z - A.z) * t, PAL.violet]);
  }
  return fit(pts, n, rand);
}

function climb(n, { w, h }, rand) {
  const lo = Math.min(...FILM_ELO) - 16, hi = Math.max(...FILM_ELO) + 22;
  const P = FILM_ELO.map((v, i) => [(i / (FILM_ELO.length - 1) * 2 - 1) * w * 0.92, ((v - lo) / (hi - lo) * 2 - 1) * h * 0.72]);
  const at = (f) => { const i = Math.min(P.length - 2, Math.floor(f)), t = f - i; return [P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t]; };
  const span = P.length - 1;
  const pts = [];
  P.forEach((p, i) => {
    const last = i === P.length - 1;
    for (let j = 0; j < (last ? n * 0.06 : n * 0.012); j++) {
      const [dx, dy] = inDisc(rand, (last ? 0.085 : 0.034) * Math.min(w, h));
      pts.push([p[0] + dx, p[1] + dy, 0.02, last ? PAL.yellow : PAL.white]);
    }
  });
  while (pts.length < n) {
    const k = rand(), f = rand() * span, [x, y] = at(f);
    if (k < 0.34) pts.push([x, y + (rand() - 0.5) * 0.012, 0, f > span - 1 ? PAL.yellow : PAL.white]);
    else if (k < 0.82) { // the same line, again and again into the distance
      const layer = 1 + Math.floor(rand() * 13);
      pts.push([x, y - layer * 0.012, -layer * 0.13, layer < 5 ? PAL.lavender : PAL.violet]);
    } else pts.push([x, y - Math.pow(rand(), 0.7) * (y + h * 0.95), 0, PAL.dim]);
  }
  return fit(pts, n, rand);
}

// box: { w, h } half size of the stage, { cx, aspect } where it sits in the
// frame, and page: where the sheet of paper lies.
export const SHAPES = [voice, sheet, dust, graph, climb];
export const buildShape = (k, n, box) => SHAPES[k](n, box, rng(1301 + k * 97));
