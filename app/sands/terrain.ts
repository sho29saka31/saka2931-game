// すなの大地の地形と、土が崩れて流れる計算。three.js を使わないので Node でも動く。
//
// 地面は 0.5m ごとの高さの格子。セルごとに次を持つ。
//   h    いまの地表の高さ
//   L    上に乗っている「崩れた土(ばらばらの土)」の厚み
//   h0   もとの地表の高さ(地層の深さはここから測る)
//   rock 岩盤の高さ(ここより下は掘れない)
//   bed  これより下はかたすぎて掘れない
// 表面の素材(崩れた土・砂・土・粘土・岩)ごとに、崩れずにいられる傾き(安息角)が違う。
// それより急なところは、まわりの低いセルへ少しずつ土が流れ落ちる。岩は崩れない。

export const CELL = 0.5;
export const N = 768;
export const SIZE = N * CELL;
export const HALF = SIZE / 2;
/** 地下水とオアシスの水面の高さ */
export const WATER = 1;
export const TILE = 16;
export const NT = N / TILE;

export const MAT = { LOOSE: 0, SAND: 1, DIRT: 2, CLAY: 3, ROCK: 4 } as const;
export type Mat = (typeof MAT)[keyof typeof MAT];
export const MAT_NAME = ["崩れた土", "砂", "土", "粘土", "岩"] as const;
/** 隣のセル(0.5m)との高さの差がこれを超えると崩れる。砂は約32度、土は45度、粘土は62度。 */
const TALUS = [0.31, 0.31, 0.5, 0.94, Infinity];
/** 掘りやすさ(岩はツルハシでゆっくり) */
export const HARD = [1.15, 1, 0.7, 0.42, 0.22];

export const SPAWN: [number, number] = [8, 28];
export const OASIS = { x: -88, z: 46, r: 28 };
/** 岩山(石と鉱石がとれる) */
export const MOUNT = { x: 112, z: -104, r: 78 };
/** 赤い谷(粘土が多い) */
export const CANYON = { x: 92, z: 118, r: 70 };
export const MESAS = [
  { x: 52, z: -38, r: 16, hgt: 8, name: "太陽の台地" },
  { x: -34, z: -58, r: 11, hgt: 6, name: "風の台地" },
  { x: 40, z: 70, r: 10, hgt: 7, name: "月の台地" },
  { x: -120, z: -120, r: 14, hgt: 9, name: "星の台地" },
  { x: -40, z: 150, r: 12, hgt: 7, name: "砂時計の台地" },
];
/** 風の集落(平らにならしてあり、家が建っている) */
export const VILLAGE = { x: -58, z: 14, r: 15, y: 3.8 };
/** 砂の下の古い地下道。pts の順に掘り進み、rooms は広間(道のりの位置 s と半径)。 */
export type Tunnel = { name: string; pts: [number, number][]; w: number; rooms: { s: number; r: number }[] };
export const TUNNELS: Tunnel[] = [
  { name: "砂の下の古道", pts: [[-26, 12], [-36, 0], [-50, -6], [-60, -18], [-72, -24]], w: 1.6, rooms: [{ s: 30, r: 3.6 }, { s: 999, r: 4.2 }] },
  { name: "赤い谷の地下道", pts: [[58, 92], [72, 106], [88, 102], [102, 114], [108, 132]], w: 1.6, rooms: [{ s: 26, r: 3.4 }, { s: 999, r: 4.4 }] },
];
/** 地下道の天井より上の、入り口のスロープの長さ */
export const RAMP = 7;
/** 地下道の深さ(天井の上面=もとの地表から床まで) */
export const TUNNEL_DEPTH = 3.5;
const tunnelLen = (t: Tunnel) => { let L = 0; for (let i = 1; i < t.pts.length; i++) L += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1]); return L; };
/** 地下道のどこにいるか: 道の中心からの距離 d と、入り口からの道のり s */
export function tunnelAt(t: Tunnel, x: number, z: number) {
  let best = Infinity, bs = 0, acc = 0;
  for (let i = 1; i < t.pts.length; i++) {
    const [ax, az] = t.pts[i - 1], [bx, bz] = t.pts[i];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (L * L)));
    const d = Math.hypot(x - (ax + dx * u), z - (az + dz * u));
    if (d < best) { best = d; bs = acc + u * L; }
    acc += L;
  }
  return { d: best, s: bs, len: acc };
}
/** 地下道の掘りこみの深さ(0 なら掘らない) */
const TBOX = TUNNELS.map((t) => {
  const xs = t.pts.map((p) => p[0]), zs = t.pts.map((p) => p[1]);
  const m = Math.max(...t.rooms.map((r) => r.r), t.w) + 2;
  return { x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, z0: Math.min(...zs) - m, z1: Math.max(...zs) + m, len: tunnelLen(t) };
});
/** 地下道の床の高さ(道のり 0.5m ごと)。坂は 0.7 までにならす */
let FLOORS: Float32Array[] | null = null;
function floorAlong(ti: number, s: number) {
  if (!FLOORS) {
    FLOORS = TUNNELS.map((t, i) => {
      const L = TBOX[i].len, n = Math.ceil(L / 0.5) + 1;
      const raw = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        const [x, z] = pointAt(t, k * 0.5);
        raw[k] = surfaceHeight(x, z) - TUNNEL_DEPTH * smoothstep(0, RAMP, k * 0.5);
      }
      const f = raw.slice();
      for (let k = 1; k < n; k++) f[k] = Math.min(f[k], f[k - 1] + 0.35);
      for (let k = n - 2; k >= 0; k--) f[k] = Math.min(f[k], f[k + 1] + 0.35);
      return f;
    });
  }
  const f = FLOORS[ti];
  const u = Math.max(0, Math.min(f.length - 1.001, s / 0.5)), k = Math.floor(u);
  return f[k] + (f[k + 1] - f[k]) * (u - k);
}
/** 道のり s の地点 */
export function pointAt(t: Tunnel, s: number): [number, number] {
  for (let i = 1; i < t.pts.length; i++) {
    const [ax, az] = t.pts[i - 1], [bx, bz] = t.pts[i];
    const L = Math.hypot(bx - ax, bz - az);
    if (s <= L || i === t.pts.length - 1) { const u = Math.max(0, Math.min(1, s / L)); return [ax + (bx - ax) * u, az + (bz - az) * u]; }
    s -= L;
  }
  return t.pts[0];
}
export function tunnelDepth(x: number, z: number) {
  let dep = 0;
  for (let ti = 0; ti < TUNNELS.length; ti++) {
    const t = TUNNELS[ti], bx = TBOX[ti];
    if (x < bx.x0 || x > bx.x1 || z < bx.z0 || z > bx.z1) continue;
    const p = tunnelAt(t, x, z);
    let w = t.w;
    for (const r of t.rooms) {
      const rs = Math.min(r.s, bx.len);
      const k = smoothstep(r.r + 3, 0, Math.abs(p.s - rs));
      w = Math.max(w, t.w + (r.r - t.w) * k);
    }
    if (p.d > w + 0.6) continue;
    const fl = floorAlong(ti, p.s);
    dep = Math.max(dep, Math.max(0, surfaceHeight(x, z) - fl) * smoothstep(w + 0.6, w, p.d));
  }
  return dep;
}
export const REGIONS = [
  { x: VILLAGE.x, z: VILLAGE.z, name: "風の集落" },
  ...TUNNELS.map((t) => ({ x: t.pts[0][0], z: t.pts[0][1], name: `${t.name}の入り口` })),
  { x: OASIS.x, z: OASIS.z, name: "みどりのオアシス" },
  { x: MOUNT.x, z: MOUNT.z, name: "けわしい岩山" },
  { x: CANYON.x, z: CANYON.z, name: "赤い谷" },
  ...MESAS.map((m) => ({ x: m.x, z: m.z, name: m.name })),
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

/** 岩山の強さ(0〜1) */
export function mountW(x: number, z: number) {
  const d = Math.hypot(x - MOUNT.x, z - MOUNT.z) + (fbm(x * 0.02, z * 0.02 + 40, 2) - 0.5) * 40;
  return smoothstep(MOUNT.r, MOUNT.r * 0.45, d);
}
/** 赤い谷の強さ(0〜1) */
export function canyonW(x: number, z: number) {
  const d = Math.hypot(x - CANYON.x, z - CANYON.z) + (fbm(x * 0.02 + 70, z * 0.02, 2) - 0.5) * 36;
  return smoothstep(CANYON.r, CANYON.r * 0.5, d);
}
/** 草の生え具合(0〜1) */
export function greenAt(x: number, z: number) {
  const od = Math.hypot(x - OASIS.x, z - OASIS.z) + (fbm(x * 0.05, z * 0.05 + 3, 2) - 0.5) * 30;
  return smoothstep(OASIS.r * 2.4, OASIS.r * 1.1, od);
}
function ridge(x: number, z: number) {
  let s = 0, a = 0.5, f = 1;
  for (let o = 0; o < 4; o++) { s += (1 - Math.abs(vnoise(x * f, z * f) * 2 - 1)) ** 2 * a; a *= 0.5; f *= 2.1; }
  return s;
}

/** 世界のどこでも使える地形の高さ(遠くの景色にも使う)。 */
export function baseHeight(x: number, z: number) {
  return surfaceHeight(x, z) - tunnelDepth(x, z);
}
/** 地下道を掘る前の地表 */
export function surfaceHeight(x: number, z: number) {
  const mt = mountW(x, z), cn = canyonW(x, z);
  let h = 6 + fbm(x * 0.008 + 3, z * 0.008 - 7, 4) * 9;
  const d = dune(x, z);
  h += d.prof * d.amp * (1 - mt * 0.85) * (1 - cn * 0.7);
  // 岩山: とがった尾根
  h += mt * (4 + ridge(x * 0.018, z * 0.018) * 30);
  // 赤い谷: 台地を川の跡がけずる
  if (cn > 0) {
    const v = Math.abs(fbm(x * 0.011 + 5, z * 0.011 - 2, 3) - 0.5);
    h += cn * (4 - smoothstep(0.07, 0.015, v) * 9);
  }
  const od = Math.hypot(x - OASIS.x, z - OASIS.z);
  h += (3.5 - h) * smoothstep(OASIS.r * 2.2, OASIS.r * 0.9, od);
  h -= smoothstep(OASIS.r, 0, od) * 5.5;
  for (const m of MESAS) {
    const k = smoothstep(m.r + 3, m.r, Math.hypot(x - m.x, z - m.z));
    h += k * m.hgt;
  }
  h += (VILLAGE.y - h) * smoothstep(VILLAGE.r + 12, VILLAGE.r, Math.hypot(x - VILLAGE.x, z - VILLAGE.z));
  return h;
}

// ---- 鉱石 ----
function hash3(i: number, j: number, k: number) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise3(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const fx = sstep(x - i), fy = sstep(y - j), fz = sstep(z - k);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(i + dx, j + dy, k + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
    l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy), fz,
  );
}
export const ORE = { NONE: 0, IRON: 1, GOLD: 2, CRYSTAL: 3 } as const;
export const ORE_NAME = ["", "鉄", "金", "水晶"] as const;
/** 岩の中の鉱脈。0 なし、1 鉄、2 金、3 水晶 */
export function oreAt(x: number, y: number, z: number) {
  const a = vnoise3(x * 0.45, y * 0.45, z * 0.45);
  if (a > 0.8) return ORE.IRON;
  const b = vnoise3(x * 0.6 + 31, y * 0.6, z * 0.6 - 17);
  if (b > 0.86 && y < 14) return ORE.GOLD;
  const c = vnoise3(x * 0.7 - 9, y * 0.7 + 5, z * 0.7 + 40);
  if (c > 0.9 && y < 10) return ORE.CRYSTAL;
  return ORE.NONE;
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
  bed = new Float32Array(N * N);
  rock0 = new Float32Array(0);
  /** 1: 世界のふち(崩れず掘れない)。2: ブロックが乗っている */
  lock = new Uint8Array(N * N);
  private holdN = new Uint16Array(N * N);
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
        const mt = mountW(x, z), cn = canyonW(x, z);
        let rd = 2.6 + fbm(x * 0.015 + 20, z * 0.015, 3) * 7;
        rd += (1.6 - rd) * smoothstep(OASIS.r * 1.2, OASIS.r * 0.4, Math.hypot(x - OASIS.x, z - OASIS.z));
        rd += (Math.max(0, fbm(x * 0.06, z * 0.06 - 8, 2) * 1.3 - 0.45) - rd) * mt;
        const edge = i < 6 || j < 6 || i >= N - 6 || j >= N - 6;
        if (mesaAt(x, z) || edge) rd = 0;
        if (edge) this.lock[k] = 1;
        this.rock[k] = hh - rd;
        this.bed[k] = Math.max(-6, hh - rd - 9 - fbm(x * 0.03, z * 0.03 + 60, 2) * 6);
        let sd = 0.7 + d.prof * d.amp * 0.8 + fbm(x * 0.05, z * 0.05 + 5, 2) * 0.8;
        let dd = 1 + fbm(x * 0.04 + 11, z * 0.04, 2) * 1.6;
        sd += (0.12 - sd) * mt * 0.7;
        sd += (-0.05 - sd) * cn;
        dd += ((fbm(x * 0.08, z * 0.08 + 13, 2) - 0.45) * 1.2 - dd) * cn;
        this.sandD[k] = sd;
        this.dirtD[k] = dd;
      }
    }
    // 地下道の壁は、はじめの崩しで埋まらないように止めておく
    const keep: number[] = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = cellX(i), z = cellX(j);
      if (tunnelDepth(x, z) > 0.01 || tunnelDepth(x + 1, z) > 0.01 || tunnelDepth(x - 1, z) > 0.01 || tunnelDepth(x, z + 1) > 0.01 || tunnelDepth(x, z - 1) > 0.01) {
        const k = j * N + i;
        if (!(this.lock[k] & 2)) { this.lock[k] |= 2; keep.push(k); }
      }
    }
    // 急すぎるところを先に崩しておき、落ち着いた形をもとの地表にする
    this.activateAll();
    for (let it = 0; it < 24 && this.list.length; it++) this.step(0.5);
    for (const k of keep) this.lock[k] &= ~2;
    // ここで止める(さわったところだけがまた動く)
    this.list = [];
    this.active.fill(0);
    this.dirty.clear();
    this.flows = [];
    this.flowVol = 0;
    for (let k = 0; k < N * N; k++) {
      this.h0[k] = this.h[k];
      this.L[k] = 0;
      if (this.rock[k] > this.h[k]) this.rock[k] = this.h[k];
    }
    this.rock0 = this.rock.slice();
  }

  idx(x: number, z: number) {
    const i = Math.max(0, Math.min(N - 1, Math.round((x + HALF) / CELL - 0.5)));
    const j = Math.max(0, Math.min(N - 1, Math.round((z + HALF) / CELL - 0.5)));
    return j * N + i;
  }

  /** 表面の素材 */
  mat(k: number): Mat {
    if (this.L[k] > 0.03) return MAT.LOOSE;
    if (this.lock[k] & 1) return MAT.SAND;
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
    const { h, L, rock, lock, h0 } = this;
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
        if (lock[k] & 2) continue;
        const loose = m === MAT.LOOSE;
        const avail = lock[k] ? L[k] : h[k] - rock[k];
        if (avail <= 1e-4) continue;
        const hc = h[k];
        let sum = 0, mx = 0;
        for (let n = 0; n < 8; n++) {
          ex[n] = 0;
          const ni = i + NB[n][0], nj = j + NB[n][1];
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
          const nk = nj * N + ni;
          if (lock[nk] & 2) continue;
          // 掘られていない地層は、もとの斜面の急さまでは崩れずにいられる
          const thr = loose ? tal * NB[n][2] : Math.max(tal * NB[n][2], h0[k] - h0[nk]);
          const e = hc - h[nk] - thr;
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
   * 掘る。中心で amount(m)ほど下げ、まわりはなだらかに。素材ごとの取れた体積(m³)を返す。
   * maxSoil を超えて土(崩れた土・砂・土・粘土)を取らない(バッグの空き)。岩は別に数える。
   */
  dig(x: number, z: number, r: number, amount: number, maxSoil: number) {
    const vols = [0, 0, 0, 0, 0];
    const cells: [number, number, number][] = [];
    let soil = 0;
    const { h, L, rock, lock, bed } = this;
    this.brush(x, z, r, (k, w) => {
      if (lock[k]) return;
      const m = this.mat(k);
      const floor = m === MAT.ROCK ? bed[k] : rock[k];
      const want = Math.min(amount * w * HARD[m], h[k] - floor);
      if (want <= 1e-5) return;
      cells.push([k, want, m]);
      if (m !== MAT.ROCK) soil += want;
    });
    const s = soil * CELL * CELL > maxSoil ? maxSoil / (soil * CELL * CELL) : 1;
    for (const [k, want, m] of cells) {
      if (m === MAT.ROCK) {
        h[k] -= want; rock[k] = h[k];
        vols[m] += want * CELL * CELL;
        continue;
      }
      const a = want * s;
      if (a <= 0) continue;
      const fromL = Math.min(L[k], a);
      L[k] -= fromL;
      h[k] -= a;
      vols[m] += a * CELL * CELL;
    }
    return vols;
  }

  /** その範囲のセルにブロックが乗る/どく(崩れず、掘れなくなる) */
  hold(x0: number, z0: number, x1: number, z1: number, d: 1 | -1) {
    const i0 = Math.max(0, Math.floor((x0 + HALF) / CELL)), i1 = Math.min(N - 1, Math.ceil((x1 + HALF) / CELL) - 1);
    const j0 = Math.max(0, Math.floor((z0 + HALF) / CELL)), j1 = Math.min(N - 1, Math.ceil((z1 + HALF) / CELL) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i;
      this.holdN[k] = Math.max(0, this.holdN[k] + d);
      if (this.holdN[k]) this.lock[k] |= 2; else this.lock[k] &= ~2;
    }
    this.activateCells(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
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
    for (let k = 0; k < N * N; k++) push(Math.round((this.rock0[k] - this.rock[k]) * 50));
    if (zeros) out.push("~" + zeros.toString(36));
    return out.join(",");
  }
  decode(s: string) {
    const vals = new Int32Array(N * N * 3);
    let p = 0;
    for (const tok of s.split(",")) {
      if (!tok) continue;
      if (tok[0] === "~") { p += parseInt(tok.slice(1), 36); continue; }
      if (p < vals.length) vals[p++] = parseInt(tok, 36);
    }
    if (p !== vals.length) return false;
    for (let k = 0; k < N * N; k++) {
      this.rock[k] = Math.max(this.bed[k], this.rock0[k] - vals[2 * N * N + k] / 50);
      this.L[k] = Math.max(0, vals[N * N + k] / 50);
      this.h[k] = Math.max(this.rock[k], this.h0[k] + vals[k] / 50);
    }
    this.activateAll();
    for (let t = 0; t < NT * NT; t++) this.dirty.add(t);
    return true;
  }
  reset() {
    this.h.set(this.h0);
    this.rock.set(this.rock0);
    this.holdN.fill(0);
    for (let k = 0; k < N * N; k++) this.lock[k] &= 1;
    this.L.fill(0);
    this.list = [];
    this.active.fill(0);
    for (let t = 0; t < NT * NT; t++) this.dirty.add(t);
  }
}
