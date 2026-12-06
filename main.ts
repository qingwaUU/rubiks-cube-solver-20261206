// Rubik's Cube solver — Kociemba two-phase search (own implementation).
// Reads /input/<id>/cube.txt (54-letter facelet string, U,R,F,D,L,B order),
// writes /output/<id>/solution.txt (space-separated moves, half-turn metric).
// Plain JavaScript in a .ts file (no TS-only syntax); run with `node main.ts`.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const IN = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------- geometry ----------------
// Faces: 0 U, 1 R, 2 F, 3 D, 4 L, 5 B. Facelet index = face*9 + r*3 + c.
const FACE_N = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const FACE_CH = 'URFDLB';
function facePos(f, r, c) {
  switch (f) {
    case 0: return [c - 1, 1, r - 1];
    case 1: return [1, 1 - r, 1 - c];
    case 2: return [c - 1, 1 - r, 1];
    case 3: return [c - 1, -1, 1 - r];
    case 4: return [-1, 1 - r, c - 1];
    default: return [1 - c, 1 - r, -1];
  }
}
const POS = [], NOR = [];
const faceletIndex = new Map();
for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
  const i = f * 9 + r * 3 + c;
  POS[i] = facePos(f, r, c); NOR[i] = FACE_N[f];
  faceletIndex.set(POS[i].join(',') + '|' + NOR[i].join(','), i);
}
// Quarter-turn rotations (clockwise seen from outside the face).
const ROT = [
  (v) => [-v[2], v[1], v[0]],  // U: -90 about +y
  (v) => [v[0], v[2], -v[1]],  // R: -90 about +x
  (v) => [v[1], -v[0], v[2]],  // F: -90 about +z
  (v) => [v[2], v[1], -v[0]],  // D: +90 about +y
  (v) => [v[0], -v[2], v[1]],  // L: +90 about +x
  (v) => [-v[1], v[0], v[2]],  // B: +90 about +z
];
const MOVE_AXIS = [1, 0, 2, 1, 0, 2];
const MOVE_LAYER = [1, 1, 1, -1, -1, -1];
const basicPerm = [];
for (let f = 0; f < 6; f++) {
  const p = new Array(54);
  for (let i = 0; i < 54; i++) {
    if (POS[i][MOVE_AXIS[f]] === MOVE_LAYER[f]) {
      const np = ROT[f](POS[i]), nn = ROT[f](NOR[i]);
      p[i] = faceletIndex.get(np.join(',') + '|' + nn.join(','));
    } else p[i] = i;
  }
  basicPerm.push(p);
}
function composePerm(a, b) { const r = new Array(54); for (let i = 0; i < 54; i++) r[i] = b[a[i]]; return r; }
function invertPerm(a) { const r = new Array(54); for (let i = 0; i < 54; i++) r[a[i]] = i; return r; }
// 18 moves: index = face*3 + variant (0 quarter, 1 half, 2 prime).
const MOVE_PERM = [], MOVE_NAME = [], MOVE_FACE = [];
for (let f = 0; f < 6; f++) {
  const q = basicPerm[f];
  MOVE_PERM.push(q, composePerm(q, q), invertPerm(q));
  MOVE_NAME.push(FACE_CH[f], FACE_CH[f] + '2', FACE_CH[f] + "'");
  MOVE_FACE.push(f, f, f);
}
function applyPermToFacelets(s, perm) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[perm[i]] = s[i];
  return out;
}
const SOLVED = [];
for (let f = 0; f < 6; f++) for (let k = 0; k < 9; k++) SOLVED.push(f);
const LETTER_TO_FACE = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };

// ---------------- cubies ----------------
// Corner positions (Kociemba order): URF UFL ULB UBR DFR DLF DBL DRB
const CPOS = [[1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1], [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]];
// Edge positions: UR UF UL UB DR DF DL DB FR FL BL BR
const EPOS = [[1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1], [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1], [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1]];
function faceletsAt(pos) {
  const out = [];
  for (let i = 0; i < 54; i++) if (POS[i][0] === pos[0] && POS[i][1] === pos[1] && POS[i][2] === pos[2]) out.push(i);
  return out;
}
const C_FACELETS = CPOS.map(faceletsAt);
const E_FACELETS = EPOS.map(faceletsAt);
const C_HOME = C_FACELETS.map((fl) => fl.map((i) => Math.floor(i / 9)).sort((a, b) => a - b).join(','));
const E_HOME = E_FACELETS.map((fl) => fl.map((i) => Math.floor(i / 9)).sort((a, b) => a - b).join(','));
const cornerHomeByColours = new Map(C_HOME.map((k, i) => [k, i]));
const edgeHomeByColours = new Map(E_HOME.map((k, i) => [k, i]));
// Corner orientation: cyclic order of a corner's 3 facelets, CCW seen from
// outside the corner, rotated to start at the U/D facelet. Orientation =
// index of the facelet holding the cubie's U/D-coloured sticker.
function cornerOrder(pos, fl) {
  const s3 = Math.sqrt(3);
  const d = [pos[0] / s3, pos[1] / s3, pos[2] / s3];
  let a = [0, 1, 0];
  if (Math.abs(d[1]) > 0.9) a = [1, 0, 0];
  let u = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const ul = Math.hypot(u[0], u[1], u[2]); u = u.map((x) => x / ul);
  const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const scored = fl.map((i) => {
    const n = NOR[i];
    return [Math.atan2(n[0] * v[0] + n[1] * v[1] + n[2] * v[2], n[0] * u[0] + n[1] * u[1] + n[2] * u[2]), i];
  });
  scored.sort((x, y) => x[0] - y[0]);
  const ord = scored.map((s) => s[1]);
  while (Math.floor(ord[0] / 9) !== 0 && Math.floor(ord[0] / 9) !== 3) ord.push(ord.shift());
  return ord;
}
const C_ORDER = CPOS.map((p, i) => cornerOrder(p, C_FACELETS[i]));
// Edge orientation (Kociemba): each position has a primary facelet — the
// U/D facelet for the 8 UD positions, the F/B facelet for the 4 E positions.
// A cubie's primary sticker is its U/D colour (UD edges) or F/B colour
// (E edges). Oriented (0) iff the primary sticker sits on the primary facelet.
const E_PRIMARY = E_FACELETS.map((fl, i) => {
  const want = i < 8 ? [0, 3] : [2, 5];
  return fl.find((j) => want.includes(Math.floor(j / 9)));
});
function edgePrimaryColour(homeIdx) {
  const faces = E_HOME[homeIdx].split(',').map(Number);
  const ud = faces.find((f) => f === 0 || f === 3);
  return ud !== undefined ? ud : faces.find((f) => f === 2 || f === 5);
}
function cubieState(facelets) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    const cols = C_FACELETS[i].map((j) => facelets[j]).sort((a, b) => a - b).join(',');
    const home = cornerHomeByColours.get(cols);
    cp[i] = home;
    const prim = C_HOME[home].split(',').map(Number).find((f) => f === 0 || f === 3);
    const heldAt = C_FACELETS[i].find((j) => facelets[j] === prim);
    co[i] = C_ORDER[i].indexOf(heldAt);
  }
  for (let i = 0; i < 12; i++) {
    const cols = E_FACELETS[i].map((j) => facelets[j]).sort((a, b) => a - b).join(',');
    const home = edgeHomeByColours.get(cols);
    ep[i] = home;
    const prim = edgePrimaryColour(home);
    const heldAt = E_FACELETS[i].find((j) => facelets[j] === prim);
    eo[i] = heldAt === E_PRIMARY[i] ? 0 : 1;
  }
  return { cp, co, ep, eo };
}
// Cubie move tables, derived by simulating each move on the solved cube.
// cPosPerm[m][i] = home position of the corner now at position i.
// cOriDelta[m][i] = orientation added (mod 3) to that corner. Same for edges.
const cPosPerm = [], cOriDelta = [], ePosPerm = [], eOriDelta = [];
for (let m = 0; m < 18; m++) {
  const st = cubieState(applyPermToFacelets(SOLVED, MOVE_PERM[m]));
  cPosPerm.push(st.cp); cOriDelta.push(st.co); ePosPerm.push(st.ep); eOriDelta.push(st.eo);
}
function applyCubieMove(st, m) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = st.cp[cPosPerm[m][i]];
    co[i] = (st.co[cPosPerm[m][i]] + cOriDelta[m][i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = st.ep[ePosPerm[m][i]];
    eo[i] = st.eo[ePosPerm[m][i]] ^ eOriDelta[m][i];
  }
  return { cp, co, ep, eo };
}

// ---------------- coordinates ----------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function permToIndex(p) {
  let idx = 0; const n = p.length;
  for (let i = 0; i < n; i++) {
    let c = 0; for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    idx += c * FACT[n - 1 - i];
  }
  return idx;
}
function indexToPerm(idx, n) {
  const items = []; for (let i = 0; i < n; i++) items.push(i);
  const out = [];
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i], q = Math.floor(idx / f);
    idx -= q * f; out.push(items.splice(q, 1)[0]);
  }
  return out;
}
const CNK = [];
for (let n = 0; n <= 12; n++) {
  CNK.push([]);
  for (let k = 0; k <= 4; k++) CNK[n][k] = k === 0 ? 1 : (k > n ? 0 : CNK[n - 1][k - 1] + CNK[n - 1][k]);
}
function encodeTwist(co) { let v = 0; for (let i = 6; i >= 0; i--) v = v * 3 + co[i]; return v; }
function decodeTwist(v) {
  const co = new Array(8); let s = 0;
  for (let i = 0; i < 7; i++) { co[i] = v % 3; s += co[i]; v = Math.floor(v / 3); }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}
function encodeFlip(eo) { let v = 0; for (let i = 10; i >= 0; i--) v = (v << 1) | eo[i]; return v; }
function decodeFlip(v) {
  const eo = new Array(12); let s = 0;
  for (let i = 0; i < 11; i++) { eo[i] = v & 1; s += eo[i]; v >>= 1; }
  eo[11] = s % 2;
  return eo;
}
function encodeSlice(ep) {
  const q = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) q.push(i);
  // 0 must mean the E-slice edges are in the E-slice (positions 8..11).
  return 494 - (CNK[q[0]][1] + CNK[q[1]][2] + CNK[q[2]][3] + CNK[q[3]][4]);
}
function decodeSlice(v) {
  const isE = new Array(12).fill(false);
  let rem = 494 - v;
  for (let j = 3; j >= 0; j--) {
    let q = j;
    while (CNK[q + 1][j + 1] <= rem) q++;
    rem -= CNK[q][j + 1];
    isE[q] = true;
  }
  return isE;
}
const NS_POS = [0, 1, 2, 3, 4, 5, 6, 7];   // non-slice edge positions
const E_POS = [8, 9, 10, 11];               // E-slice edge positions
function encodeEp8(ep) { return permToIndex(NS_POS.map((p) => ep[p])); }
function encodeEslice(ep) { return permToIndex(E_POS.map((p) => ep[p] - 8)); }
// Phase-2 moves: U U2 U' D D2 D' R2 L2 F2 B2
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
function buildMoveTables() {
  const TW = [], FL = [], SL = [], CP = [], EP = [], ES = [];
  for (let m = 0; m < 18; m++) {
    const tw = new Int32Array(2187), fl = new Int32Array(2048), sl = new Int32Array(495);
    for (let v = 0; v < 2187; v++) {
      const co = decodeTwist(v), nc = new Array(8);
      for (let i = 0; i < 8; i++) nc[i] = (co[cPosPerm[m][i]] + cOriDelta[m][i]) % 3;
      tw[v] = encodeTwist(nc);
    }
    for (let v = 0; v < 2048; v++) {
      const eo = decodeFlip(v), ne = new Array(12);
      for (let i = 0; i < 12; i++) ne[i] = eo[ePosPerm[m][i]] ^ eOriDelta[m][i];
      fl[v] = encodeFlip(ne);
    }
    for (let v = 0; v < 495; v++) {
      const isE = decodeSlice(v), ne = new Array(12);
      for (let i = 0; i < 12; i++) ne[i] = isE[ePosPerm[m][i]];
      const ep = new Array(12);
      for (let i = 0; i < 12; i++) ep[i] = ne[i] ? 8 : 0;
      sl[v] = encodeSlice(ep);
    }
    TW.push(tw); FL.push(fl); SL.push(sl);
  }
  for (const m of P2_MOVES) {
    const cp = new Int32Array(40320), ep = new Int32Array(40320), es = new Int32Array(24);
    for (let v = 0; v < 40320; v++) {
      const p = indexToPerm(v, 8), np = new Array(8);
      for (let i = 0; i < 8; i++) np[i] = p[cPosPerm[m][i]];
      cp[v] = permToIndex(np);
    }
    for (let v = 0; v < 40320; v++) {
      const p = indexToPerm(v, 8), np = new Array(8);
      for (let j = 0; j < 8; j++) np[j] = p[NS_POS.indexOf(ePosPerm[m][NS_POS[j]])];
      ep[v] = permToIndex(np);
    }
    for (let v = 0; v < 24; v++) {
      const p = indexToPerm(v, 4), np = new Array(4);
      for (let j = 0; j < 4; j++) np[j] = p[E_POS.indexOf(ePosPerm[m][E_POS[j]])];
      es[v] = permToIndex(np);
    }
    CP.push(cp); EP.push(ep); ES.push(es);
  }
  return { TW, FL, SL, CP, EP, ES };
}
function bfs(tables, size) {
  const dist = new Int8Array(size).fill(-1);
  dist[0] = 0;
  const q = [0];
  for (let h = 0; h < q.length; h++) {
    const s = q[h], d = dist[s] + 1;
    for (const t of tables) {
      const ns = t[s];
      if (dist[ns] === -1) { dist[ns] = d; q.push(ns); }
    }
  }
  return dist;
}
const MT = buildMoveTables();
const TW_D = bfs(MT.TW, 2187);
const FL_D = bfs(MT.FL, 2048);
const SL_D = bfs(MT.SL, 495);
const CP_D = bfs(MT.CP, 40320);
const EP_D = bfs(MT.EP, 40320);
const ES_D = bfs(MT.ES, 24);
// Combined pruning tables: much stronger heuristics, cheap to build.
// TFS = twist x slice (2187x495), FLS = flip x slice (2048x495),
// CPES = corner-perm x e-slice-perm (40320x24), EPES = edge-perm x e-slice-perm.
function buildCombined(tables, sizes) {
  const N = sizes[0] * sizes[1];
  const dist = new Int8Array(N).fill(-1);
  dist[0] = 0;
  const q = [0];
  for (let head = 0; head < q.length; head++) {
    const s = q[head];
    const a = Math.floor(s / sizes[1]), b = s % sizes[1];
    const d = dist[s] + 1;
    for (let m = 0; m < tables[0].length; m++) {
      const ns = tables[0][m][a] * sizes[1] + tables[1][m][b];
      if (dist[ns] === -1) { dist[ns] = d; q.push(ns); }
    }
  }
  return dist;
}
const TFS_D = buildCombined([MT.TW, MT.SL], [2187, 495]);
const FLS_D = buildCombined([MT.FL, MT.SL], [2048, 495]);
const CPES_D = buildCombined([MT.CP, MT.ES], [40320, 24]);
const EPES_D = buildCombined([MT.EP, MT.ES], [40320, 24]);
function h1(t, f, s) {
  let h = TW_D[t];
  if (FL_D[f] > h) h = FL_D[f];
  if (SL_D[s] > h) h = SL_D[s];
  const a = TFS_D[t * 495 + s]; if (a > h) h = a;
  const b = FLS_D[f * 495 + s]; if (b > h) h = b;
  return h;
}
function h2(c, e, s) {
  let h = CP_D[c];
  if (EP_D[e] > h) h = EP_D[e];
  if (ES_D[s] > h) h = ES_D[s];
  const a = CPES_D[c * 24 + s]; if (a > h) h = a;
  const b = EPES_D[e * 24 + s]; if (b > h) h = b;
  return h;
}
export { MT, TW_D, FL_D, SL_D, CP_D, EP_D, ES_D, cubieState, applyCubieMove, applyPermToFacelets, MOVE_PERM, SOLVED, phase1Search, phase2Search, P2_MOVES, MOVE_NAME, MOVE_FACE, h1, h2 };

// ---------------- search ----------------
// Budgets are fixed node counts (deterministic: never clock-based).
const P1_NODES = 8000000;
const P1_WANT = 100;
const P2_NODES = 4000000;
const P2_PER_RUN = 10;
// Precomputed random move permutations (fixed seed => deterministic).
// phase1Search picks a different permutation at every DFS node, so runs
// with different seeds explore different regions of the tree. (Fixed
// global move orders do NOT diversify: at small depths the solution set
// is tiny, so every order finds the same few solutions.)
const PERMS = (() => {
  let s = 0x9e3779b9;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const out = [];
  for (let p = 0; p < 64; p++) {
    const a = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
    for (let i = 17; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    out.push(a);
  }
  return out;
})();
function phase1Search(tw, fl, sl, maxDepth, nodeCap, wantCount, minDepth, seed) {
  const sols = [];
  let nodes = 0, stopped = false, ctr = 0;
  const path = [];
  function dfs(t, f, s, depth, lastFace) {
    if (stopped) return;
    if (depth === 0) {
      if (t === 0 && f === 0 && s === 0) {
        sols.push([...path]);
        if (sols.length >= wantCount) stopped = true;
      }
      return;
    }
    if (h1(t, f, s) > depth) return;
    const order = PERMS[((seed ?? 0) * 7 + ctr++) & 63];
    for (const m of order) {
      if (MOVE_FACE[m] === lastFace) continue;
      if (++nodes >= nodeCap) { stopped = true; return; }
      path.push(m);
      dfs(MT.TW[m][t], MT.FL[m][f], MT.SL[m][s], depth - 1, MOVE_FACE[m]);
      path.pop();
      if (stopped) return;
    }
  }
  for (let d = minDepth ?? 0; d <= maxDepth; d++) {
    if (h1(tw, fl, sl) > d) continue;
    stopped = false; nodes = 0;
    dfs(tw, fl, sl, d, -1);
    if (sols.length > 0) return { sols, depth: d };
  }
  return { sols, depth: -1 };
}
function phase2Search(cp, ep, es, maxDepth, nodeCap) {
  // nodeCap is a TOTAL budget across depths; a level cut short by the cap
  // does not abort deeper levels (the result is then best-effort, not
  // provably shortest, but a solution is still a solution).
  let totalNodes = 0, found = null;
  const path = [];
  function dfs(c, e, s, depth, lastFace) {
    if (found || totalNodes >= nodeCap) return;
    if (depth === 0) {
      if (c === 0 && e === 0 && s === 0) found = [...path];
      return;
    }
    if (h2(c, e, s) > depth) return;
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k];
      if (MOVE_FACE[m] === lastFace) continue;
      if (++totalNodes >= nodeCap) return;
      path.push(m);
      dfs(MT.CP[k][c], MT.EP[k][e], MT.ES[k][s], depth - 1, MOVE_FACE[m]);
      path.pop();
      if (found) return;
    }
  }
  for (let d = 0; d <= maxDepth; d++) {
    if (h2(cp, ep, es) > d) continue;
    if (totalNodes >= nodeCap) break;
    dfs(cp, ep, es, d, -1);
    if (found) return found;
  }
  return null;
}
function applyMovesToCoords(st, moves) {
  let cur = st;
  for (const m of moves) cur = applyCubieMove(cur, m);
  return cur;
}
function simplify(moves) {
  // Merge consecutive same-face moves (quarter=1, half=2, prime=3 mod 4).
  const out = [];
  for (const m of moves) {
    const last = out[out.length - 1];
    if (last !== undefined && MOVE_FACE[last] === MOVE_FACE[m]) {
      const sum = ((last % 3) + 1 + (m % 3) + 1) % 4;
      out.pop();
      if (sum === 1) out.push(MOVE_FACE[m] * 3);
      else if (sum === 2) out.push(MOVE_FACE[m] * 3 + 1);
      else if (sum === 3) out.push(MOVE_FACE[m] * 3 + 2);
    } else out.push(m);
  }
  return out;
}
export function solveCube(facelets) {
  const st = cubieState(facelets);
  const tw = encodeTwist(st.co), fl = encodeFlip(st.eo), sl = encodeSlice(st.ep);
  let best = null, bestLen = Infinity;
  function tryPhase1(p1sols, p1depth) {
    // Rank candidates by the phase-2 heuristic of their G1 state and only
    // run the full phase-2 search on the most promising few: a low h2
    // means a short phase-2 completion is plausible.
    const scored = [];
    for (const p1 of p1sols) {
      const mid = applyMovesToCoords(st, p1);
      const cp = permToIndex(mid.cp), ep = encodeEp8(mid.ep), es = encodeEslice(mid.ep);
      scored.push({ p1, cp, ep, es, h: h2(cp, ep, es) });
    }
    scored.sort((a, b) => a.h - b.h);
    let tried = 0;
    for (const c of scored) {
      if (tried >= P2_PER_RUN) break;
      const cap = best === null ? 14 : Math.min(14, bestLen - p1depth - 1);
      if (cap < 0 || c.h > cap) continue;
      tried++;
      const p2 = phase2Search(c.cp, c.ep, c.es, cap, P2_NODES);
      if (p2) {
        const total = simplify([...c.p1, ...p2]);
        if (total.length < bestLen) { best = total; bestLen = total.length; }
      }
      if (bestLen <= 19) return true;
    }
    return false;
  }
  // Minimal phase-1 depth (one solution is enough to learn it).
  const r0 = phase1Search(tw, fl, sl, 12, P1_NODES, 1);
  const d0 = r0.depth;
  if (d0 < 0) {
    // Fallback: wider search at depth 13.
    const r3 = phase1Search(tw, fl, sl, 13, P1_NODES * 3, 3, 13);
    if (r3.sols.length > 0) tryPhase1(r3.sols, 13);
  } else {
    for (let D = d0; D <= Math.min(12, d0 + 2) && bestLen > 19; D++) {
      for (let seed = 0; seed < 12; seed++) {
        if (bestLen <= 19) break;
        const r = phase1Search(tw, fl, sl, D, P1_NODES, P1_WANT, D, seed);
        if (r.sols.length > 0 && tryPhase1(r.sols, D)) break;
      }
    }
  }
  if (best === null) {
    // Last resort: wider phase-1 search, then phase-2 with a bigger budget.
    const r3 = phase1Search(tw, fl, sl, 13, P1_NODES * 3, 3, 13);
    if (r3.sols.length > 0) {
      for (const p1 of r3.sols) {
        const mid = applyMovesToCoords(st, p1);
        const p2 = phase2Search(permToIndex(mid.cp), encodeEp8(mid.ep), encodeEslice(mid.ep), 18, P2_NODES * 3);
        if (p2) { const total = simplify([...p1, ...p2]); if (total.length < bestLen) { best = total; bestLen = total.length; } }
      }
    }
  }
  if (best === null) throw new Error('no solution found');
  return best.map((m) => MOVE_NAME[m]).join(' ');
}

// ---------------- main ----------------
function main() {
  const ids = readdirSync(IN).sort();
  for (const id of ids) {
    const text = readFileSync(join(IN, id, 'cube.txt'), 'utf8').trim();
    if (text.length !== 54) throw new Error(`bad cube.txt for ${id}`);
    const facelets = [...text].map((ch) => LETTER_TO_FACE[ch]);
    const solution = solveCube(facelets);
    mkdirSync(join(OUT, id), { recursive: true });
    writeFileSync(join(OUT, id, 'solution.txt'), solution + '\n');
  }
}
const isMain = process.argv[1] && process.argv[1].endsWith('main.ts');
if (isMain) main();
