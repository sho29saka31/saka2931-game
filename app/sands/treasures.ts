// 砂の下に埋まっているお宝。置き場所は毎回同じ(種から決める)。three.js を使わない。
import { HALF, OASIS, SPAWN, WATER, mesaAt, type Terrain } from "./terrain";

export type Kind = "coin" | "ring" | "gem" | "urn" | "bone" | "box" | "orb" | "tube" | "shell" | "crown" | "bottle" | "key" | "mask" | "cup";
export type TreasureDef = { name: string; kind: Kind; color: number; tier: 0 | 1 | 2 };
export type Treasure = TreasureDef & { id: number; x: number; y: number; z: number; depth: number };

/** tier 0 は浅い(砂の中)、1 は土の中、2 は深い粘土の中 */
export const DEFS: TreasureDef[] = [
  { name: "ガラスの小びん", kind: "bottle", color: 0x7fd6c9, tier: 0 },
  { name: "古い銅貨", kind: "coin", color: 0xc07a45, tier: 0 },
  { name: "さびた鍵", kind: "key", color: 0x8a6a52, tier: 0 },
  { name: "貝の化石", kind: "shell", color: 0xe7dcc6, tier: 0 },
  { name: "青いビーズの首かざり", kind: "ring", color: 0x3f7fd0, tier: 0 },
  { name: "土器のかけら", kind: "urn", color: 0xb4683e, tier: 0 },
  { name: "銀の指輪", kind: "ring", color: 0xdfe6ee, tier: 0 },
  { name: "方位磁針", kind: "coin", color: 0xb8a070, tier: 0 },
  { name: "金の腕輪", kind: "ring", color: 0xf2c14e, tier: 1 },
  { name: "恐竜の歯", kind: "bone", color: 0xeee2c8, tier: 1 },
  { name: "素焼きのつぼ", kind: "urn", color: 0xc4733f, tier: 1 },
  { name: "石のお面", kind: "mask", color: 0x9a948a, tier: 1 },
  { name: "琥珀", kind: "gem", color: 0xe89a2c, tier: 1 },
  { name: "ラピスラズリ", kind: "gem", color: 0x2f4fb8, tier: 1 },
  { name: "古代のさいころ", kind: "box", color: 0xe9e2cf, tier: 1 },
  { name: "ブロンズの鈴", kind: "orb", color: 0xb88a3c, tier: 1 },
  { name: "アンモナイト", kind: "shell", color: 0xa88c6a, tier: 1 },
  { name: "古い地図の筒", kind: "tube", color: 0x7a4a2a, tier: 1 },
  { name: "王さまの金貨", kind: "coin", color: 0xffd34d, tier: 2 },
  { name: "水晶の玉", kind: "orb", color: 0xd8f4ff, tier: 2 },
  { name: "星のかけら(隕石)", kind: "gem", color: 0x5a4f6a, tier: 2 },
  { name: "黄金のさかずき", kind: "cup", color: 0xffc83d, tier: 2 },
  { name: "恐竜の頭の骨", kind: "bone", color: 0xddd0b0, tier: 2 },
  { name: "太陽の王冠", kind: "crown", color: 0xffd760, tier: 2 },
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** お宝を地形に合わせて埋める */
export function placeTreasures(t: Terrain): Treasure[] {
  const r = rng(20261211);
  const out: Treasure[] = [];
  const lim = HALF - 10;
  DEFS.forEach((d, id) => {
    for (let tries = 0; tries < 4000; tries++) {
      let x: number, z: number;
      if (id < 2) {
        // 最初の2つはキャンプのすぐ近く(遊び方を覚えるため)
        const a = r() * Math.PI * 2, dist = 9 + r() * 9;
        x = SPAWN[0] + Math.cos(a) * dist; z = SPAWN[1] + Math.sin(a) * dist;
      } else {
        x = (r() * 2 - 1) * lim; z = (r() * 2 - 1) * lim;
      }
      if (mesaAt(x, z) || Math.hypot(x - SPAWN[0], z - SPAWN[1]) < 7) continue;
      if (Math.hypot(x - OASIS.x, z - OASIS.z) < OASIS.r * 0.75) continue;
      const k = t.idx(x, z);
      const h0 = t.h0[k], room = h0 - t.rock[k];
      if (h0 < WATER + 1.5) continue;
      const lo = d.tier === 0 ? 0.45 : d.tier === 1 ? t.sandD[k] + 0.15 : t.sandD[k] + t.dirtD[k] + 0.2;
      const hi = d.tier === 0 ? Math.min(1.2, t.sandD[k] - 0.1) : d.tier === 1 ? t.sandD[k] + t.dirtD[k] - 0.1 : Math.min(room - 0.45, lo + 1.3);
      if (hi < lo || hi > room - 0.4) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < (id < 2 ? 6 : 16))) continue;
      const depth = lo + r() * (hi - lo);
      out.push({ ...d, id, x, z, depth, y: h0 - depth });
      return;
    }
  });
  return out;
}
