// すなの大地の地形と、土が崩れて流れる計算。three.js を使わないので Node でも動く。
//
// 地面は 0.5m ごとの高さの格子。セルごとに次を持つ。
//   h    いまの地表の高さ
//   L    上に乗っている「崩れた土(ばらばらの土)」の厚み
//   h0   もとの地表の高さ(地層の深さはここから測る)
//   rock 岩盤の高さ(ここより下は掘れない)
// 表面の素材(崩れた土・砂・土・粘土・岩盤)ごとに、崩れずにいられる傾き(安息角)が違う。
// それより急なところは、まわりの低いセルへ少しずつ土が流れ落ちる。

export const CELL = 0.5;
export const N = 384;
export const SIZE = N * CELL;
export const HALF = SIZE / 2;
/** 地下水とオアシスの水面の高さ */
export const WATER = 1;
export const TILE = 16;
export const NT = N / TILE;

export const MAT = { LOOSE: 0, SAND: 1, DIRT: 2, CLAY: 3, ROCK: 4 } as const;
export type Mat = (typeof MAT)[keyof typeof MAT];
export const MAT_NAME = ["崩れた土", "砂", "土", "粘土", "岩盤"] as const;
/** 隣のセル(0.5m)との高さの差がこれを超えると崩れる。砂は約32度、土は45度、粘土は62度。 */
const TALUS = [0.31, 0.31, 0.5, 0.94, Infinity];
/** 掘りやすさ */
export const HARD = [1.15, 1, 0.7, 0.42, 0];

export const SPAWN: [number, number] = [8, 28];
export const OASIS = { x: -48, z: 42, r: 24 };
export const MESAS = [
  { x: 52, z: -38, r: 16, hgt: 8, name: "太陽の台地" },
  { x: -34, z: -58, r: 11, hgt: 6, name: "風の台地" },
  { x: 66, z: 58, r: 10, hgt: 7, name: "月の台地" },
];

// ---- ノイズ ----
function hash(i: number, j: number) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const sstep = (t: number) => t * t * (3 - 2 * t);
export const smoothstep = (a: number, b: number, x: number) => sstep(Math.max(0, Math.min(1, (x - a) / (b - a))));
function vnoise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z);
  const fx = sstep(x - i), fz = sstep(z - j);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
export function fbm(x: number, z: number, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { s += vnoise(x * f, z * f) * a; n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}

/** 砂丘の形(0〜1)と高さ。風上はゆるく、風下は急。 */
function dune(x: number, z: number) {
  const a = 0.6, ca = Math.cos(a), sa = Math.sin(a);
  const u = x * ca + z * sa, v = -x * sa + z * ca;
  const warp = (fbm(v * 0.012, 1.3, 3) - 0.5) * 40 + (fbm(x * 0.02, z * 0.02, 2) - 0.5) * 8;
  const wl = 26;
  let p = ((u + warp) / wl) % 1;
  if (p < 0) p += 1;
  const prof = p < 0.6 ? sstep(p / 0.6) : sstep(1 - (p - 0.6) / 0.4);
  const amp = 1 + fbm(v * 0.02 + 9, u * 0.005, 2) * 2.5;
  return { prof, amp };
}

/** 世界のどこでも使える地形の高さ(遠くの景色にも使う)。 */
export function baseHeight(x: number, z: number) {
  let h = 6 + fbm(x * 0.008 + 3, z * 0.008 - 7, 4) * 9;
  const d = dune(x, z);
  h += d.prof * d.amp;
  const od = Math.hypot(x - OASIS.x, z - OASIS.z);
  h += (3.5 - h) * smoothstep(OASIS.r * 2.2, OASIS.r * 0.9, od);
  h -= smoothstep(OASIS.r, 0, od) * 5.5;
  for (const m of MESAS) {
    const k = smoothstep(m.r + 3, m.r, Math.hypot(x - m.x, z - m.z));
    h += k * m.hgt;
  }
  return h;
}
/** 台地(岩)の上かどうか */
export function mesaAt(x: number, z: number) {
  for (const m of MESAS) if (Math.hypot(x - m.x, z - m.z) < m.r + 2.2) return m;
  return null;
}

export const cellX = (i: number) => -HALF + (i + 0.5) * CELL;

export type Flow = { x: number; z: number; dx: number; dz: number; a: number; mat: number };

const NB: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

export class Terrain {
  h = new Float32Array(N * N);
  L = new Float32Array(N * N);
  h0 = new Float32Array(N * N);
  rock = new Float32Array(N * N);
  sandD = new Float32Array(N * N);
  dirtD = new Float32Array(N * N);
  /** 世界のふち。崩れず、掘れない */
  lock = new Uint8Array(N * N);
  private active = new Uint8Array(NT * NT);
  private list: number[] = [];
  /** 前に読み出してから地形が変わったタイル */
  dirty = new Set<number>();
  /** 土が流れた場所(砂の粒を飛ばすのに使う)。読んだ側が空にする */
  flows: Flow[] = [];
  /** 前に読み出してから流れた土の量(m³) */
  flowVol = 0;
  private parity = 0;

  constructor() {
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = cellX(i), z = cellX(j), k = j * N + i;
        const hh = baseHeight(x, z);
        this.h[k] = hh;
        const d = dune(x, z);
        let rd = 2.6 + fbm(x * 0.015 + 20, z * 0.015, 3) * 7;
        rd += (1.6 - rd) * smoothstep(OASIS.r * 1.2, OASIS.r * 0.4, Math.hypot(x - OASIS.x, z - OASIS.z));
        const edge = i < 6 || j < 6 || i >= N - 6 || j >= N - 6;
        if (mesaAt(x, z) || edge) rd = 0;
        if (edge) this.lock[k] = 1;
        this.rock[k] = hh - rd;
        this.sandD[k] = 0.7 + d.prof * d.amp * 0.8 + fbm(x * 0.05, z * 0.05 + 5, 2) * 0.8;
        this.dirtD[k] = 1 + fbm(x * 0.04 + 11, z * 0.04, 2) * 1.6;
      }
    }
    // 急すぎるところを先に崩しておき、落ち着いた形をもとの地表にする
    this.activateAll();
    for (let it = 0; it < 24 && this.list.length; it++) this.step(0.5);
    this.dirty.clear();
    this.flows = [];
    this.flowVol = 0;
    for (let k = 0; k < N * N; k++) {
      this.h0[k] = this.h[k];
      this.L[k] = 0;
      if (this.rock[k] > this.h[k]) this.rock[k] = this.h[k];
    }
  }

  idx(x: number, z: number) {
    const i = Math.max(0, Math.min(N - 1, Math.round((x + HALF) / CELL - 0.5)));
    const j = Math.max(0, Math.min(N - 1, Math.round((z + HALF) / CELL - 0.5)));
    return j * N + i;
  }

  /** 表面の素材 */
  mat(k: number): Mat {
    if (this.L[k] > 0.03) return MAT.LOOSE;
    if (this.lock[k]) return MAT.SAND;
    const top = this.h[k] - this.L[k];
    if (top <= this.rock[k] + 0.02) return MAT.ROCK;
    const d = this.h0[k] - top;
    if (d < this.sandD[k]) return MAT.SAND;
    if (d < this.sandD[k] + this.dirtD[k]) return MAT.DIRT;
    return MAT.CLAY;
  }
  /** その地点の、もとの地表からの深さ(m) */
  depthAt(x: number, z: number) {
    const k = this.idx(x, z);
    return this.h0[k] - this.h[k];
  }

  /** なめらかにした地表の高さ */
  heightAt(x: number, z: number) {
    let fi = (x + HALF) / CELL - 0.5, fj = (z + HALF) / CELL - 0.5;
    fi = Math.max(0, Math.min(N - 1.001, fi));
    fj = Math.max(0, Math.min(N - 1.001, fj));
    const i = Math.floor(fi), j = Math.floor(fj), tx = fi - i, tz = fj - j;
    const k = j * N + i, h = this.h;
    const a = h[k], b = h[k + 1], c = h[k + N], d = h[k + N + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }

  activateAll() {
    this.list = [];
    for (let t = 0; t < NT * NT; t++) { this.active[t] = 1; this.list.push(t); }
  }
  private activateTile(tx: number, tz: number) {
    if (tx < 0 || tz < 0 || tx >= NT || tz >= NT) return;
    const t = tz * NT + tx;
    if (!this.active[t]) { this.active[t] = 1; this.list.push(t); }
  }
  /** セルの範囲を含むタイル(と、そのまわり)を動かす */
  activateCells(i0: number, j0: number, i1: number, j1: number) {
    const a = Math.floor((i0 - 1) / TILE), b = Math.floor((i1 + 1) / TILE);
    const c = Math.floor((j0 - 1) / TILE), d = Math.floor((j1 + 1) / TILE);
    for (let tz = c; tz <= d; tz++) for (let tx = a; tx <= b; tx++) {
      this.activateTile(tx, tz);
      if (tx >= 0 && tz >= 0 && tx < NT && tz < NT) this.dirty.add(tz * NT + tx);
    }
  }
  get busy() { return this.list.length; }

  /** 崩れる計算を1歩進める。流れた土の量(m³)を返す。 */
  step(rate = 0.35) {
    const cur = this.list;
    this.list = [];
    for (const t of cur) this.active[t] = 0;
    this.parity ^= 1;
    let total = 0;
    for (const t of cur) {
      const moved = this.stepTile(t, rate);
      if (moved > 1e-5) {
        total += moved;
        const tx = t % NT, tz = (t / NT) | 0;
        this.dirty.add(t);
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.activateTile(tx + dx, tz + dz);
      }
    }
    const v = total * CELL * CELL;
    this.flowVol += v;
    return v;
  }

  private stepTile(t: number, rate: number) {
    const tx = t % NT, tz = (t / NT) | 0;
    const { h, L, rock, lock } = this;
    const ex = new Float32Array(8);
    let moved = 0;
    const rev = this.parity === 1;
    for (let jj = 0; jj < TILE; jj++) {
      const j = tz * TILE + (rev ? TILE - 1 - jj : jj);
      for (let ii = 0; ii < TILE; ii++) {
        const i = tx * TILE + (rev ? TILE - 1 - ii : ii);
        const k = j * N + i;
        const m = this.mat(k);
        const tal = TALUS[m];
        if (tal === Infinity) continue;
        const avail = lock[k] ? L[k] : h[k] - rock[k];
        if (avail <= 1e-4) continue;
        const hc = h[k];
        let sum = 0, mx = 0;
        for (let n = 0; n < 8; n++) {
          ex[n] = 0;
          const ni = i + NB[n][0], nj = j + NB[n][1];
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
          const e = hc - h[nj * N + ni] - tal * NB[n][2];
          if (e > 0) { ex[n] = e; sum += e; if (e > mx) mx = e; }
        }
        if (sum < 2e-4) continue;
        let mv = Math.min(mx * 0.5 * rate, avail);
        if (mv < 1e-4) continue;
        // 上のばらばらの土から先に流れる
        const fromL = Math.min(L[k], mv);
        L[k] -= fromL;
        h[k] -= mv;
        let fdx = 0, fdz = 0;
        for (let n = 0; n < 8; n++) {
          if (!ex[n]) continue;
          const a = (mv * ex[n]) / sum;
          const nk = (j + NB[n][1]) * N + i + NB[n][0];
          h[nk] += a; L[nk] += a;
          fdx += NB[n][0] * a; fdz += NB[n][1] * a;
        }
        moved += mv;
        if (mv > 0.012 && this.flows.length < 600) {
          this.flows.push({ x: cellX(i), z: cellX(j), dx: fdx / mv, dz: fdz / mv, a: mv, mat: m });
        }
      }
    }
    return moved;
  }

  private brush(x: number, z: number, r: number, fn: (k: number, w: number) => void) {
    const ci = (x + HALF) / CELL - 0.5, cj = (z + HALF) / CELL - 0.5, rc = r / CELL;
    const i0 = Math.max(0, Math.floor(ci - rc)), i1 = Math.min(N - 1, Math.ceil(ci + rc));
    const j0 = Math.max(0, Math.floor(cj - rc)), j1 = Math.min(N - 1, Math.ceil(cj + rc));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d2 = ((i - ci) ** 2 + (j - cj) ** 2) / (rc * rc);
      if (d2 >= 1) continue;
      fn(j * N + i, 1 - d2);
    }
    this.activateCells(i0, j0, i1, j1);
  }

  /**
   * 掘る。中心で amount(m)ほど下げ、まわりはなだらかに。取れた土の体積(m³)を返す。
   * maxVol を超えて取らない(バッグの空き)。
   */
  dig(x: number, z: number, r: number, amount: number, maxVol: number) {
    if (maxVol <= 0) return { vol: 0, mat: -1 };
    const cells: [number, number][] = [];
    let total = 0, wsum = 0, msum = 0;
    const { h, L, rock, lock } = this;
    const ci = this.idx(x, z);
    const mat = this.mat(ci);
    this.brush(x, z, r, (k, w) => {
      if (lock[k]) return;
      const want = Math.min(amount * w * HARD[this.mat(k)], h[k] - rock[k]);
      if (want <= 0) return;
      cells.push([k, want]);
      total += want; wsum += w; msum += w * this.mat(k);
    });
    let vol = total * CELL * CELL;
    const s = vol > maxVol ? maxVol / vol : 1;
    for (const [k, want] of cells) {
      const a = want * s;
      const fromL = Math.min(L[k], a);
      L[k] -= fromL;
      h[k] -= a;
    }
    vol *= s;
    return { vol, mat: wsum > 0 ? Math.round(msum / wsum) : mat };
  }

  /** 盛る。中心で amount(m)ほど上げる。置けた体積(m³)を返す。 */
  pile(x: number, z: number, r: number, amount: number, maxVol: number) {
    if (maxVol <= 0) return 0;
    const cells: [number, number][] = [];
    let total = 0;
    this.brush(x, z, r, (k, w) => {
      if (this.lock[k]) return;
      cells.push([k, amount * w]);
      total += amount * w;
    });
    let vol = total * CELL * CELL;
    const s = vol > maxVol ? maxVol / vol : 1;
    for (const [k, a] of cells) { this.h[k] += a * s; this.L[k] += a * s; }
    vol *= s;
    return vol;
  }

  /** 地形の変化を短い文字列にする(保存用)。2cm 単位で、変わっていないところはまとめる。 */
  encode() {
    const out: string[] = [];
    let zeros = 0;
    const push = (v: number) => {
      if (v === 0) { zeros++; return; }
      if (zeros) { out.push("~" + zeros.toString(36)); zeros = 0; }
      out.push(v.toString(36));
    };
    for (let k = 0; k < N * N; k++) push(Math.round((this.h[k] - this.h0[k]) * 50));
    for (let k = 0; k < N * N; k++) push(Math.round(this.L[k] * 50));
    if (zeros) out.push("~" + zeros.toString(36));
    return out.join(",");
  }
  decode(s: string) {
    const vals = new Int32Array(N * N * 2);
    let p = 0;
    for (const tok of s.split(",")) {
      if (!tok) continue;
      if (tok[0] === "~") { p += parseInt(tok.slice(1), 36); continue; }
      if (p < vals.length) vals[p++] = parseInt(tok, 36);
    }
    if (p !== vals.length) return false;
    for (let k = 0; k < N * N; k++) {
      this.L[k] = Math.max(0, vals[N * N + k] / 50);
      this.h[k] = Math.max(this.rock[k], this.h0[k] + vals[k] / 50);
    }
    this.activateAll();
    for (let t = 0; t < NT * NT; t++) this.dirty.add(t);
    return true;
  }
  reset() {
    this.h.set(this.h0);
    this.L.fill(0);
    this.list = [];
    this.active.fill(0);
    for (let t = 0; t < NT * NT; t++) this.dirty.add(t);
  }
}
