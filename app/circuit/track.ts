// サンセット・サーキットのコース形状と、車の位置からの進み具合の計算。
// three.js に依存しない純粋な計算だけを置く(Node でも確かめられるように)。

export type V3 = [number, number, number];

/** コースの制御点(x, 高さ, z)。閉じた Catmull-Rom 曲線でなめらかにつなぐ。 */
const CTRL: V3[] = [
  [0, 0, 0], [90, 0, 4], [170, 1, -6], [240, 3, -34], [280, 6, -96], [262, 9, -160],
  [196, 11, -196], [128, 9, -168], [84, 6, -132], [30, 4, -150], [-16, 3, -214],
  [-96, 2, -236], [-168, 3, -196], [-186, 5, -128], [-150, 6, -84], [-196, 4, -36],
  [-178, 2, 26], [-118, 0, 40], [-58, 0, 22],
];

export const ROAD_HALF = 8; // 路面の半分の幅
export const WALL = ROAD_HALF + 6; // 中心からこの距離に壁
export const N = 1200; // コースを等間隔に分けた点の数

export type Sample = { p: V3; t: V3; r: V3; s: number };

function catmull(p0: V3, p1: V3, p2: V3, p3: V3, u: number): V3 {
  const u2 = u * u, u3 = u2 * u;
  const out: V3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    out[i] = 0.5 * (2 * p1[i] + (-p0[i] + p2[i]) * u + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * u2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * u3);
  }
  return out;
}

function buildTrack(): { samples: Sample[]; length: number } {
  // 細かく分けてから、道のりが等間隔になるように取り直す
  const fine: V3[] = [];
  const n = CTRL.length;
  const SUB = 80;
  for (let i = 0; i < n; i++) {
    const p0 = CTRL[(i - 1 + n) % n], p1 = CTRL[i], p2 = CTRL[(i + 1) % n], p3 = CTRL[(i + 2) % n];
    for (let k = 0; k < SUB; k++) fine.push(catmull(p0, p1, p2, p3, k / SUB));
  }
  const cum = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1], b = fine[i % fine.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const length = cum[cum.length - 1];
  const pts: V3[] = [];
  let j = 0;
  for (let k = 0; k < N; k++) {
    const d = (k / N) * length;
    while (cum[j + 1] < d) j++;
    const f = (d - cum[j]) / (cum[j + 1] - cum[j] || 1);
    const a = fine[j], b = fine[(j + 1) % fine.length];
    pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
  }
  const samples: Sample[] = pts.map((p, k) => {
    const a = pts[(k - 1 + N) % N], b = pts[(k + 1) % N];
    const t: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...t);
    t[0] /= l; t[1] /= l; t[2] /= l;
    const h = Math.hypot(t[0], t[2]);
    const r: V3 = [-t[2] / h, 0, t[0] / h];
    return { p, t, r, s: (k / N) * length };
  });
  return { samples, length };
}

export const track = buildTrack();

/** idx 付近から一番近い点を探す。window を省くと全体から探す。 */
export function nearest(x: number, z: number, idx = -1, window = 40): number {
  const S = track.samples;
  let best = 0, bd = Infinity;
  const from = idx < 0 ? 0 : idx - window, to = idx < 0 ? N - 1 : idx + window;
  for (let k = from; k <= to; k++) {
    const i = ((k % N) + N) % N;
    const p = S[i].p;
    const d = (p[0] - x) ** 2 + (p[2] - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** 点 i での横のずれ(右が正)。 */
export function lateral(i: number, x: number, z: number): number {
  const s = track.samples[i];
  return (x - s.p[0]) * s.r[0] + (z - s.p[2]) * s.r[2];
}

/** a から b へ、周回をまたいでも正しい差(-N/2〜N/2)。 */
export function wrapDelta(a: number, b: number): number {
  let d = b - a;
  if (d > N / 2) d -= N;
  if (d < -N / 2) d += N;
  return d;
}

/** i から先 ahead 点ぶんの曲がり具合(向きの変化の合計、ラジアン)。 */
export function curvature(i: number, ahead: number): number {
  const S = track.samples;
  let sum = 0;
  for (let k = 0; k < ahead; k += 4) {
    const a = S[(i + k) % N].t, b = S[(i + k + 4) % N].t;
    const ca = Math.atan2(a[0], a[2]), cb = Math.atan2(b[0], b[2]);
    let d = cb - ca;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    sum += Math.abs(d);
  }
  return sum;
}
