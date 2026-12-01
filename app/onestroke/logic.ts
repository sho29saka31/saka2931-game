/** ひと筆ぬり: 必ず解ける盤面を作る。 */

export type Puzzle = { size: number; walls: boolean[]; start: number; solution: number[] };

export const neighbors = (i: number, n: number) => {
  const x = i % n, y = Math.floor(i / n), out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < n - 1) out.push(i + 1);
  if (y > 0) out.push(i - n);
  if (y < n - 1) out.push(i + n);
  return out;
};

export const adjacent = (a: number, b: number, n: number) => neighbors(a, n).includes(b);

function connected(walls: boolean[], n: number) {
  const first = walls.findIndex((w) => !w);
  const seen = new Set([first]), q = [first];
  while (q.length) { const c = q.pop()!; for (const nb of neighbors(c, n)) if (!walls[nb] && !seen.has(nb)) { seen.add(nb); q.push(nb); } }
  return seen.size === walls.filter((w) => !w).length;
}

/** 行き先の少ないマスから先に埋める(ワーンスドルフ法)。全マスを通れたら、その道を返す。 */
function walk(walls: boolean[], n: number, start: number, rand: () => number) {
  const free = walls.filter((w) => !w).length;
  const visited = new Set([start]), path = [start];
  let cur = start;
  for (;;) {
    const opts = neighbors(cur, n).filter((nb) => !walls[nb] && !visited.has(nb));
    if (!opts.length) break;
    const deg = (c: number) => neighbors(c, n).filter((nb) => !walls[nb] && !visited.has(nb)).length;
    const min = Math.min(...opts.map(deg));
    const best = opts.filter((o) => deg(o) === min);
    cur = best[Math.floor(rand() * best.length)];
    visited.add(cur); path.push(cur);
  }
  return path.length === free ? path : null;
}

/**
 * ランダムに壁を置いてから、全マスを通る道を探す。見つかった道の始点をスタートにするので必ず解ける。
 */
export function generate(size: number, rand: () => number = Math.random): Puzzle {
  const total = size * size;
  for (let attempt = 0; attempt < 600; attempt++) {
    const walls = Array(total).fill(false);
    const k = Math.max(1, Math.floor(total * (0.06 + rand() * 0.08)));
    for (let j = 0; j < k; j++) walls[Math.floor(rand() * total)] = true;
    if (!connected(walls, size)) continue;
    const frees = walls.flatMap((w, i) => (w ? [] : [i]));
    for (let t = 0; t < 40; t++) {
      const start = frees[Math.floor(rand() * frees.length)];
      const path = walk(walls, size, start, rand);
      if (path) return { size, walls, start, solution: path };
    }
  }
  // 見つからなかったときの保険: 壁なしの蛇行
  const solution: number[] = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) solution.push(y * size + (y % 2 ? size - 1 - x : x));
  return { size, walls: Array(total).fill(false), start: 0, solution };
}
