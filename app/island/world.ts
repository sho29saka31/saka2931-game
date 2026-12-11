// ひかりの島の地形・置き物・光のかけらの位置。three.js に依存しない計算だけを置く。

export const SIZE = 560; // 地形の一辺(-SIZE/2〜SIZE/2)
export const SEG = 200; // 地形の分割数
export const WATER = 0;
export const LIMIT = 300; // これより外へは行けない(海の果て)

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function smooth(t: number) { return t * t * (3 - 2 * t); }
function vnoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return (a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf) * 2 - 1;
}
export function fbm(x: number, y: number, oct = 5) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += vnoise(x * f, y * f) * amp; f *= 2.03; amp *= 0.5; }
  return s;
}

/** 地形の高さ(式で求める。メッシュの頂点はこれで作る)。 */
export function heightAt(x: number, z: number) {
  const warp = fbm(x * 0.004 + 11, z * 0.004 - 7, 3) * 60;
  const d = Math.hypot(x + warp * 0.6, z - warp * 0.4) / 215;
  const mask = 1 - smooth(Math.min(1, Math.max(0, (d - 0.55) / 0.5)));
  const e = fbm(x / 150, z / 150) * 0.5 + 0.5;
  let h = Math.pow(e, 1.7) * 38 * mask + 6 * mask - 14 * (1 - mask) - 1.5;
  // 島の中央の山
  const mx = x - 50, mz = z + 40;
  h += 46 * Math.exp(-(mx * mx + mz * mz) / (2 * 62 * 62)) * mask;
  // 東の小島
  const ix = x - 232, iz = z - 120;
  h += 26 * Math.exp(-(ix * ix + iz * iz) / (2 * 18 * 18));
  // 村のあたりはなだらかに
  const vx = x + 70, vz = z - 70;
  const flat = Math.exp(-(vx * vx + vz * vz) / (2 * 45 * 45));
  h = h * (1 - flat * 0.75) + 5 * flat * 0.75;
  return h;
}

/** 地形メッシュと同じ格子の高さ(歩くときはこちらを補間して使い、見た目とずらさない)。 */
export function buildHeights(): Float32Array {
  const n = SEG + 1;
  const a = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    a[j * n + i] = heightAt(-SIZE / 2 + (i / SEG) * SIZE, -SIZE / 2 + (j / SEG) * SIZE);
  }
  return a;
}

export function sampleHeights(h: Float32Array, x: number, z: number) {
  const n = SEG + 1;
  const fx = ((x + SIZE / 2) / SIZE) * SEG, fz = ((z + SIZE / 2) / SIZE) * SEG;
  if (fx < 0 || fz < 0 || fx >= SEG || fz >= SEG) return heightAt(x, z);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
  // PlaneGeometry と同じ三角形の分け方(左上・左下・右上 / 左下・右下・右上)
  if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
  return d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

/** 足場になる置き物。円柱(cyl)か、回転なしの箱(box)。top は上面の高さ。 */
export type Collider =
  | { kind: "cyl"; x: number; z: number; r: number; bottom: number; top: number }
  | { kind: "box"; x: number; z: number; hw: number; hd: number; bottom: number; top: number };

export type Landmark =
  | { kind: "lighthouse"; x: number; z: number; y: number }
  | { kind: "windmill"; x: number; z: number; y: number }
  | { kind: "house"; x: number; z: number; y: number; w: number; d: number; color: number; flat: boolean }
  | { kind: "pillar"; x: number; z: number; y: number; h: number; r: number }
  | { kind: "block"; x: number; z: number; y: number; w: number; h: number; d: number }
  | { kind: "pier"; x: number; z: number; y: number; len: number; angle: number }
  | { kind: "tree-big"; x: number; z: number; y: number };

export type World = { landmarks: Landmark[]; colliders: Collider[]; crystals: { id: number; x: number; y: number; z: number; hint: string }[]; spawn: [number, number, number] };

export function buildWorld(): World {
  const landmarks: Landmark[] = [];
  const colliders: Collider[] = [];
  const crystals: World["crystals"] = [];
  const H = (x: number, z: number) => heightAt(x, z);
  const addCrystal = (x: number, z: number, y: number | null, hint: string) => {
    crystals.push({ id: crystals.length, x, z, y: (y ?? Math.max(H(x, z), WATER)) + 1.6, hint });
  };
  const block = (x: number, z: number, top: number, w: number, d: number, h = 0.6) => {
    landmarks.push({ kind: "block", x, z, y: top - h, w, h, d });
    colliders.push({ kind: "box", x, z, hw: w / 2, hd: d / 2, bottom: top - h, top });
  };
  /** (cx, cz) のまわりをらせん状に登る足場。1段 1.45 ずつ高くなる(ジャンプは約2.2まで届く)。 */
  const spiral = (cx: number, cz: number, base: number, radius: number, count: number, a0 = 0) => {
    for (let i = 0; i < count; i++) {
      const a = a0 + i * 0.62;
      block(cx + Math.cos(a) * radius, cz + Math.sin(a) * radius, base + 1.4 + i * 1.45, 2.2, 2.2);
    }
  };

  // 村(家と風車)
  const village: [number, number, number, number, number][] = [
    [-90, 60, 7, 6, 0xd97757], [-62, 48, 6, 7, 0x6b8fd6], [-48, 78, 8, 6, 0xe2b04a], [-80, 92, 6, 6, 0x7cb08a], [-104, 84, 7, 5, 0xc57fb0],
  ];
  for (const [x, z, w, d, color] of village) {
    const y = H(x, z) - 0.3;
    landmarks.push({ kind: "house", x, z, y, w, d, color, flat: x === -62 });
    colliders.push({ kind: "box", x, z, hw: w / 2, hd: d / 2, bottom: y - 2, top: y + 4.3 });
  }
  // 青い家は屋上が平らで、木箱を積んで登れるようにする
  const bh = H(-62, 48) - 0.3;
  block(-62 + 4.6, 48 + 1, bh + 1.3, 2, 2, 1.6);
  block(-62 + 4.6, 48 - 1.4, bh + 2.7, 2, 2, 3);
  addCrystal(-62, 48, bh + 4.3, "村の青い屋根の上");
  const wmx = -30, wmz = 100, wmy = H(wmx, wmz) - 0.5;
  landmarks.push({ kind: "windmill", x: wmx, z: wmz, y: wmy });
  colliders.push({ kind: "cyl", x: wmx, z: wmz, r: 3.4, bottom: wmy - 2, top: wmy + 14 });
  spiral(wmx, wmz, wmy, 4.6, 9, 1.2);
  addCrystal(wmx, wmz, wmy + 14.2, "風車のてっぺん");

  // 灯台(北西の岬)と、そこへ登る石の段
  let lx = -150, lz = -150;
  for (let k = 0; k < 40 && H(lx, lz) < 3; k++) { lx *= 0.97; lz *= 0.97; }
  const ly = H(lx, lz) - 0.5;
  landmarks.push({ kind: "lighthouse", x: lx, z: lz, y: ly });
  colliders.push({ kind: "cyl", x: lx, z: lz, r: 3.2, bottom: ly - 2, top: ly + 18 });
  spiral(lx, lz, ly, 4.6, 12);
  addCrystal(lx, lz, ly + 18.2, "灯台のてっぺん");

  // 遺跡(山の南の丘): 石柱の輪と、高い柱へ跳び移る足場
  const rx = 90, rz = 40, ry = H(rx, rz);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const px = rx + Math.cos(a) * 14, pz = rz + Math.sin(a) * 14;
    const py = H(px, pz) - 0.5;
    const h = i % 3 === 0 ? 3 : 6;
    landmarks.push({ kind: "pillar", x: px, z: pz, y: py, h, r: 1.2 });
    colliders.push({ kind: "cyl", x: px, z: pz, r: 1.2, bottom: py, top: py + h });
  }
  const steps = [1.6, 3.2, 4.8, 6.4, 8.0, 9.6];
  const base = ry - 0.3;
  steps.forEach((t, i) => {
    const px = rx + (i - 2.5) * 3.2, pz = rz + Math.sin(i) * 1.5;
    const py = Math.min(H(px, pz), base) - 1;
    const top = base + t;
    landmarks.push({ kind: "pillar", x: px, z: pz, y: py, h: top - py, r: 1.0 });
    colliders.push({ kind: "cyl", x: px, z: pz, r: 1.0, bottom: py, top });
    if (i === steps.length - 1) addCrystal(px, pz, top, "遺跡の一番高い柱の上");
  });
  addCrystal(rx, rz + 8, H(rx, rz + 8), "遺跡の石の輪の中");

  // 桟橋(村の南の海へ)
  // 村から南へ進み、岸に着いたところから桟橋をのばす
  let pierX = -55, pierZ = 90;
  while (H(pierX, pierZ) > 0.6 && pierZ < 280) { pierX += 0.35; pierZ += 1; }
  pierX -= 0.35 * 4; pierZ -= 4;
  landmarks.push({ kind: "pier", x: pierX, z: pierZ, y: 1.1, len: 40, angle: 0.35 });
  const ca = Math.cos(0.35), sa = Math.sin(0.35);
  for (let i = 0; i < 9; i++) {
    const t = i * 5;
    colliders.push({ kind: "box", x: pierX + sa * t, z: pierZ + ca * t, hw: 2.4, hd: 2.4, bottom: -3, top: 1.1 });
  }
  addCrystal(pierX + sa * 40, pierZ + ca * 40, 1.1, "桟橋の先");

  // 大きな木(森の真ん中)
  const tx = -120, tz = -30;
  landmarks.push({ kind: "tree-big", x: tx, z: tz, y: H(tx, tz) });
  colliders.push({ kind: "cyl", x: tx, z: tz, r: 2.2, bottom: H(tx, tz) - 1, top: H(tx, tz) + 14 });
  addCrystal(tx + 5, tz, null, "森の大きな木の根もと");

  // 決まった場所
  addCrystal(50, -40, H(50, -40) + 0.2, "島でいちばん高い山の頂上");
  addCrystal(232, 120, null, "東の小島");
  let bx = 100;
  while (H(bx, -55) > 1.8 && bx < 260) bx += 1;
  addCrystal(bx - 3, -55, null, "東の浜辺");

  // 残りは島じゅうにちらばらせる(高さや間隔の条件つき)
  let seed = 9;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const hints = ["草原", "森の中", "浜辺", "山の斜面", "丘の上", "岩場"];
  let guard = 0;
  while (crystals.length < 30 && guard++ < 20000) {
    const x = (rnd() - 0.5) * 460, z = (rnd() - 0.5) * 460;
    const h = H(x, z);
    if (h < 0.8 || h > 70) continue;
    if (crystals.some((c) => Math.hypot(c.x - x, c.z - z) < 42)) continue;
    if (Math.hypot(x - 50, z + 40) < 30) continue;
    const kind = h < 3 ? 2 : h > 30 ? 3 : Math.floor(rnd() * 6);
    addCrystal(x, z, null, hints[kind]);
  }

  return { landmarks, colliders, crystals, spawn: [-70, H(-70, 70) + 1, 70] };
}
