/** 数独: 答えが1通りだけの問題を作る。 */

export type Grid = number[]; // 81マス、0 は空き

const row = (i: number) => Math.floor(i / 9), col = (i: number) => i % 9;
const box = (i: number) => Math.floor(row(i) / 3) * 3 + Math.floor(col(i) / 3);

/** マス i と同じ行・列・ブロックにあるマス(自分は含まない) */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, i) =>
  Array.from({ length: 81 }, (_, j) => j).filter((j) => j !== i && (row(j) === row(i) || col(j) === col(i) || box(j) === box(i))),
);

const candidates = (g: Grid, i: number) => {
  const used = new Set(PEERS[i].map((j) => g[j]));
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((v) => !used.has(v));
};

/** 解の数を limit まで数える(候補が一番少ないマスから埋める) */
export function countSolutions(g: Grid, limit = 2): number {
  let best = -1, bestC: number[] = [];
  for (let i = 0; i < 81; i++) {
    if (g[i]) continue;
    const c = candidates(g, i);
    if (c.length === 0) return 0;
    if (best < 0 || c.length < bestC.length) { best = i; bestC = c; if (c.length === 1) break; }
  }
  if (best < 0) return 1;
  let n = 0;
  for (const v of bestC) {
    g[best] = v;
    n += countSolutions(g, limit - n);
    g[best] = 0;
    if (n >= limit) break;
  }
  return n;
}

function shuffle<T>(a: T[], rand: () => number) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function fill(g: Grid, rand: () => number): boolean {
  const i = g.indexOf(0);
  if (i < 0) return true;
  for (const v of shuffle(candidates(g, i), rand)) {
    g[i] = v;
    if (fill(g, rand)) return true;
  }
  g[i] = 0;
  return false;
}

export const LEVELS = [
  { id: "easy", name: "かんたん", clues: 40 },
  { id: "normal", name: "ふつう", clues: 32 },
  { id: "hard", name: "むずかしい", clues: 26 },
] as const;
export type LevelId = (typeof LEVELS)[number]["id"];

/** 完成した盤面から、答えが1通りのまま消せるだけ数字を消す(目標のヒント数まで) */
export function generate(level: LevelId, rand: () => number = Math.random): { puzzle: Grid; solution: Grid } {
  const target = LEVELS.find((l) => l.id === level)!.clues;
  const solution: Grid = Array(81).fill(0);
  fill(solution, rand);
  const puzzle = solution.slice();
  let clues = 81;
  // 点対称に2マスずつ消すと、見た目の整った問題になる
  for (const i of shuffle(Array.from({ length: 41 }, (_, k) => k), rand)) {
    if (clues <= target) break;
    const j = 80 - i;
    const a = puzzle[i], b = puzzle[j];
    puzzle[i] = 0; puzzle[j] = 0;
    if (countSolutions(puzzle.slice()) !== 1) { puzzle[i] = a; puzzle[j] = b; continue; }
    clues -= i === j ? 1 : 2;
  }
  return { puzzle, solution };
}

/** 同じ行・列・ブロックに同じ数字があるマス */
export function conflicts(g: Grid): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < 81; i++) if (g[i] && PEERS[i].some((j) => g[j] === g[i])) out.add(i);
  return out;
}
