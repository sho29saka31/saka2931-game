/** リバーシ: 盤面の操作と CPU の思考。0 = 空き、1 = 黒(あなた)、2 = 白(CPU) */

export type Board = number[];
export const opp = (p: number) => 3 - p;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export function initial(): Board {
  const b = Array(64).fill(0);
  b[27] = 2; b[28] = 1; b[35] = 1; b[36] = 2;
  return b;
}

/** i に p が置いたときに裏返る石 */
export function flips(b: Board, i: number, p: number): number[] {
  if (b[i]) return [];
  const x = i % 8, y = Math.floor(i / 8), out: number[] = [];
  for (const [dx, dy] of DIRS) {
    const line: number[] = [];
    let cx = x + dx, cy = y + dy;
    while (cx >= 0 && cy >= 0 && cx < 8 && cy < 8 && b[cy * 8 + cx] === opp(p)) { line.push(cy * 8 + cx); cx += dx; cy += dy; }
    if (line.length && cx >= 0 && cy >= 0 && cx < 8 && cy < 8 && b[cy * 8 + cx] === p) out.push(...line);
  }
  return out;
}

export const moves = (b: Board, p: number) => b.flatMap((_, i) => (flips(b, i, p).length ? [i] : []));

export function play(b: Board, i: number, p: number): Board {
  const n = b.slice();
  n[i] = p;
  for (const f of flips(b, i, p)) n[f] = p;
  return n;
}

export const count = (b: Board, p: number) => b.filter((v) => v === p).length;

/** 角は強く、角のとなりは弱い */
const W = [
  120, -20, 20, 5, 5, 20, -20, 120,
  -20, -40, -5, -5, -5, -5, -40, -20,
  20, -5, 15, 3, 3, 15, -5, 20,
  5, -5, 3, 3, 3, 3, -5, 5,
  5, -5, 3, 3, 3, 3, -5, 5,
  20, -5, 15, 3, 3, 15, -5, 20,
  -20, -40, -5, -5, -5, -5, -40, -20,
  120, -20, 20, 5, 5, 20, -20, 120,
];
const CORNERS: [number, number[]][] = [[0, [1, 8, 9]], [7, [6, 15, 14]], [56, [57, 48, 49]], [63, [62, 55, 54]]];

function evaluate(b: Board, p: number) {
  const empties = b.filter((v) => !v).length;
  if (empties === 0) return (count(b, p) - count(b, opp(p))) * 1000;
  let s = 0;
  for (let i = 0; i < 64; i++) {
    if (!b[i]) continue;
    let w = W[i];
    // 角を取ったあとは、そのとなりはもう危なくない
    for (const [c, near] of CORNERS) if (near.includes(i) && b[c]) w = 8;
    s += b[i] === p ? w : -w;
  }
  const mob = moves(b, p).length - moves(b, opp(p)).length;
  return s + mob * (empties > 20 ? 8 : 4);
}

function search(b: Board, p: number, depth: number, alpha: number, beta: number, passed: boolean): number {
  const ms = moves(b, p);
  if (depth === 0) return evaluate(b, p);
  if (ms.length === 0) {
    if (passed) return (count(b, p) - count(b, opp(p))) * 1000;
    return -search(b, opp(p), depth - 1, -beta, -alpha, true);
  }
  ms.sort((a, c) => W[c] - W[a]);
  for (const m of ms) {
    const v = -search(play(b, m, p), opp(p), depth - 1, -beta, -alpha, false);
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return alpha;
}

export const LEVELS = [
  { id: 1, name: "よわい" },
  { id: 2, name: "ふつう" },
  { id: 3, name: "つよい" },
] as const;

/** CPU の手。強さ 1 は気まぐれ、2 は1手先、3 は数手先まで読む(終盤は最後まで) */
export function cpuMove(b: Board, p: number, level: number, rand: () => number = Math.random): number | null {
  const ms = moves(b, p);
  if (!ms.length) return null;
  if (level === 1) {
    // たくさん取れる手を選びがち(角も気にしない)
    if (rand() < 0.4) return ms[Math.floor(rand() * ms.length)];
    return ms.reduce((a, c) => (flips(b, c, p).length > flips(b, a, p).length ? c : a));
  }
  const empties = b.filter((v) => !v).length;
  const depth = level === 2 ? 1 : empties <= 8 ? empties : 5;
  let best = ms[0], bestV = -Infinity;
  for (const m of [...ms].sort((a, c) => W[c] - W[a])) {
    // 根では窓を狭めない(枝刈りの値は下限でしかなく、ゆらぎを足すと悪い手を選んでしまうため)
    const v = -search(play(b, m, p), opp(p), depth - 1, -Infinity, Infinity, false) + rand() * (level === 2 ? 6 : 0.5);
    if (v > bestV) { bestV = v; best = m; }
  }
  return best;
}
