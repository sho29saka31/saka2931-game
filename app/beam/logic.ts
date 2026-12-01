/** 光のみち: 盤面の生成と光線の追跡。ステージ番号から毎回同じ盤面を作る。 */

export type Dir = 0 | 1 | 2 | 3; // 右, 下, 左, 上
export const DX = [1, 0, -1, 0];
export const DY = [0, 1, 0, -1];

/** 鏡の向き。0 = 「/」, 1 = 「\」 */
export type Cell =
  | { t: "empty" }
  | { t: "wall" }
  | { t: "src"; d: Dir }
  | { t: "target" }
  | { t: "mirror"; fixed: boolean };

export type Level = { size: number; cells: Cell[]; src: number; start: number[] };

export const STAGES = 30;

/** 鏡で曲がった後の向き */
export const reflect = (d: Dir, m: number): Dir => ((m % 2 === 0 ? [3, 2, 1, 0] : [1, 0, 3, 2])[d] as Dir);

/** 決まった種から同じ乱数列を出す(mulberry32) */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Trace = { points: [number, number][]; lit: Set<number> };

/** 光源から光をたどる。mirrors[i] はマス i の鏡の向き(回した回数。偶数で「/」)。 */
export function trace(level: Level, mirrors: number[]): Trace {
  const { size, cells, src } = level;
  let x = src % size, y = Math.floor(src / size);
  let d = (cells[src] as { d: Dir }).d;
  const points: [number, number][] = [[x + 0.5, y + 0.5]];
  const lit = new Set<number>();
  const seen = new Set<number>();
  for (;;) {
    const nx = x + DX[d], ny = y + DY[d];
    const ni = ny * size + nx;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size || cells[ni].t === "wall" || cells[ni].t === "src") {
      points.push([x + 0.5 + DX[d] * 0.5, y + 0.5 + DY[d] * 0.5]);
      return { points, lit };
    }
    x = nx; y = ny;
    if (seen.has(ni * 4 + d)) { points.push([x + 0.5, y + 0.5]); return { points, lit }; }
    seen.add(ni * 4 + d);
    const c = cells[ni];
    if (c.t === "target") lit.add(ni);
    if (c.t === "mirror") { d = reflect(d, mirrors[ni]); points.push([x + 0.5, y + 0.5]); }
  }
}

export const targetsOf = (level: Level) => level.cells.flatMap((c, i) => (c.t === "target" ? [i] : []));
export const isSolved = (level: Level, mirrors: number[]) => {
  const { lit } = trace(level, mirrors);
  return targetsOf(level).every((i) => lit.has(i));
};

/** ステージの難しさ */
function params(stage: number) {
  return {
    size: stage <= 5 ? 6 : stage <= 14 ? 7 : 8,
    mirrors: Math.min(2 + Math.floor(stage / 2), 10),
    targets: Math.min(2 + Math.floor(stage / 7), 5),
    decoys: Math.min(Math.floor(stage / 3), 7),
    walls: Math.min(1 + Math.floor(stage / 4), 8),
    fixed: stage >= 8 ? 0.3 : 0,
  };
}

/**
 * 正解の光の道を先に作り、その上に鏡と的を置いてから鏡の向きをばらばらにする。
 * 道から外れたマスにだけ、おとりの鏡と壁を置くので、必ず解ける。
 */
export function generate(stage: number): Level {
  const r = rng(stage * 9973 + 17);
  const p = params(stage);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const n = p.size;
  for (let attempt = 0; ; attempt++) {
    const cells: Cell[] = Array.from({ length: n * n }, () => ({ t: "empty" }) as Cell);
    const mirrors: number[] = Array(n * n).fill(0);
    const sx = Math.floor(r() * n), sy = Math.floor(r() * n);
    const src = sy * n + sx;
    let dir = Math.floor(r() * 4) as Dir;
    cells[src] = { t: "src", d: dir };
    const path: number[] = []; // 光が通るマス(順番どおり)
    const onPath = new Set<number>();
    const turns: number[] = [];
    let cx = sx, cy = sy, ok = true;
    let lastRun: number[] = [];
    for (let k = 0; k <= p.mirrors && ok; k++) {
      const ahead: number[] = [];
      let px = cx, py = cy, blockedByMirror = false;
      for (;;) {
        px += DX[dir]; py += DY[dir];
        if (px < 0 || py < 0 || px >= n || py >= n) break;
        const i = py * n + px;
        if (cells[i].t === "src") break;
        if (cells[i].t === "mirror") { blockedByMirror = true; break; }
        ahead.push(i);
      }
      if (k === p.mirrors) {
        if (blockedByMirror || ahead.length === 0) ok = false;
        else { ahead.forEach((i) => { path.push(i); onPath.add(i); }); lastRun = ahead; }
        break;
      }
      // 次の鏡を置けるマス: まだ光が通っていなくて、曲がった先に1マス以上の空きがある
      const options: { j: number; nd: Dir }[] = [];
      ahead.forEach((i, j) => {
        if (onPath.has(i)) return;
        const x = i % n, y = Math.floor(i / n);
        for (const nd of [((dir + 1) % 4) as Dir, ((dir + 3) % 4) as Dir]) {
          const fx = x + DX[nd], fy = y + DY[nd];
          if (fx < 0 || fy < 0 || fx >= n || fy >= n) continue;
          const fi = fy * n + fx;
          if (cells[fi].t !== "empty" || fi === i) continue;
          options.push({ j, nd });
        }
      });
      if (options.length === 0) { ok = false; break; }
      const o = pick(options);
      for (let j = 0; j <= o.j; j++) { path.push(ahead[j]); onPath.add(ahead[j]); }
      const mi = ahead[o.j];
      cells[mi] = { t: "mirror", fixed: false };
      mirrors[mi] = reflect(dir, 0) === o.nd ? 0 : 1;
      turns.push(mi);
      dir = o.nd;
      cx = mi % n; cy = Math.floor(mi / n);
    }
    if (!ok || path.length < n * 1.6) continue;

    // 的: 最後の直線に1つ、残りは道のあちこちに
    const plain = path.filter((i) => cells[i].t === "empty");
    const last = lastRun.filter((i) => cells[i].t === "empty");
    if (last.length === 0 || plain.length < p.targets) continue;
    const tg = new Set<number>([last[Math.floor(r() * last.length)]]);
    while (tg.size < p.targets) tg.add(pick(plain));
    tg.forEach((i) => { cells[i] = { t: "target" }; });

    // 道の外に、おとりの鏡と壁
    const free = () => cells.flatMap((c, i) => (c.t === "empty" && !onPath.has(i) ? [i] : []));
    for (let k = 0; k < p.decoys; k++) {
      const f = free(); if (!f.length) break;
      const i = pick(f); cells[i] = { t: "mirror", fixed: false }; mirrors[i] = Math.floor(r() * 2);
    }
    for (let k = 0; k < p.walls; k++) {
      const f = free(); if (!f.length) break;
      cells[pick(f)] = { t: "wall" };
    }

    // 一部の鏡は動かせない(正しい向きで固定)
    const allMirrors = cells.flatMap((c, i) => (c.t === "mirror" ? [i] : []));
    if (p.fixed > 0) {
      const canFix = turns.slice(); // 道の鏡を最低2枚は動かせるように残す
      const nFix = Math.min(Math.floor(allMirrors.length * p.fixed), Math.max(0, turns.length - 2));
      for (let k = 0; k < nFix; k++) {
        const i = canFix.splice(Math.floor(r() * canFix.length), 1)[0];
        (cells[i] as { fixed: boolean }).fixed = true;
      }
    }

    // 動かせる鏡の向きをばらばらにする(解けた状態からは始めない)
    const start = mirrors.slice();
    const movable = allMirrors.filter((i) => !(cells[i] as { fixed: boolean }).fixed);
    movable.forEach((i) => { start[i] = Math.floor(r() * 2); });
    const level: Level = { size: n, cells, src, start };
    const movablePath = turns.filter((i) => movable.includes(i));
    let guard = 0;
    while (isSolved(level, start) && guard++ < 20) {
      const i = pick(movablePath);
      start[i] = 1 - start[i];
    }
    if (isSolved(level, start)) continue;
    if (!isSolved(level, mirrors)) continue; // 念のため、正解の向きで解けることを確かめる
    return level;
  }
}
