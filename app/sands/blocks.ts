// 建てるためのブロックと、持ち物・作り方。three.js を使わないので Node でも動く。

/** 持ち物。土・砂・粘土・石は体積(m³)、ほかは個数 */
export type ItemId =
  | "sand" | "dirt" | "clay" | "stone" | "wood" | "iron" | "gold" | "crystal"
  | "sandstone" | "brick" | "stoneblock" | "plank" | "glass" | "torch" | "goldblock" | "lamp" | "dirtblock"
  | "ruin" | "furnace" | "bed" | "chest" | "crystalc"
  | "seeds" | "wheat" | "bread" | "dates" | "rawMeat" | "cookedMeat" | "shadeSand";
export type Stock = Partial<Record<ItemId, number>>;
export const ITEM_NAME: Record<ItemId, string> = {
  sand: "砂", dirt: "土", clay: "粘土", stone: "石", wood: "木", iron: "鉄", gold: "金", crystal: "水晶",
  sandstone: "砂岩ブロック", brick: "レンガ", stoneblock: "石ブロック", plank: "木の板", glass: "ガラス", torch: "たいまつ",
  goldblock: "金ブロック", lamp: "水晶ランプ", dirtblock: "土ブロック",
  ruin: "古い石れんが", furnace: "炉", bed: "寝床", chest: "宝箱", crystalc: "水晶の結晶",
  seeds: "砂麦の種", wheat: "砂麦", bread: "パン", dates: "ナツメヤシの実", rawMeat: "生の肉", cookedMeat: "焼いた肉", shadeSand: "かげの砂",
};
/** 食べもの(ふえる満腹度、20 で満腹) */
export const FOOD: Partial<Record<ItemId, number>> = { dates: 3, rawMeat: 2, cookedMeat: 7, bread: 6, wheat: 1 };
/** 体積で数えるもの */
export const VOLUME_ITEMS: ItemId[] = ["sand", "dirt", "clay", "stone"];
export const SOIL: ItemId[] = ["sand", "dirt", "clay"];

export type BlockDef = {
  item: ItemId; solid: boolean; light: number; color: number; hard: number;
  /** こわしたときに出るもの(ないときはそのブロック1つ) */
  drop?: Stock;
};
/** 置けるブロック(番号は保存に使うので、並びを変えない) */
export const BLOCKS: BlockDef[] = [
  { item: "sandstone", solid: true, light: 0, color: 0xe0c08a, hard: 0.5 },
  { item: "brick", solid: true, light: 0, color: 0xb4583a, hard: 0.6 },
  { item: "stoneblock", solid: true, light: 0, color: 0x9a948a, hard: 0.8 },
  { item: "plank", solid: true, light: 0, color: 0xb98a52, hard: 0.4 },
  { item: "glass", solid: true, light: 0, color: 0xcfeef2, hard: 0.3 },
  { item: "torch", solid: false, light: 1, color: 0xffb85c, hard: 0.1 },
  { item: "goldblock", solid: true, light: 0, color: 0xf2c94c, hard: 0.8 },
  { item: "lamp", solid: true, light: 1.6, color: 0x9fe8ff, hard: 0.4 },
  { item: "dirtblock", solid: true, light: 0, color: 0x8a5d3c, hard: 0.35 },
  { item: "ruin", solid: true, light: 0, color: 0x8b7d6b, hard: 0.95 },
  { item: "furnace", solid: true, light: 0.5, color: 0x6f6a64, hard: 0.8 },
  { item: "bed", solid: false, light: 0, color: 0xc0583e, hard: 0.3 },
  { item: "chest", solid: true, light: 0, color: 0x9a6b35, hard: 0.6, drop: {} },
  { item: "crystalc", solid: false, light: 1.2, color: 0x8fe6f2, hard: 0.35, drop: { crystal: 2 } },
];
export const blockOf = (item: ItemId) => BLOCKS.findIndex((b) => b.item === item);

/** 手に持つもの(シャベルか、持ち物の品) */
export type Held = ItemId | "shovel";
/** 下の列のマスの数 */
export const BAR_SIZE = 9;
/** 自由に建てるモードではじめに並べるもの */
export const FREE_BAR: Held[] = ["shovel", "sandstone", "brick", "stoneblock", "plank", "glass", "torch", "lamp", "goldblock"];
/** 置けるブロックか */
export const isBlockItem = (it: Held | null): it is ItemId => !!it && it !== "shovel" && blockOf(it) >= 0;
/** 下の列に並べられるもの(ブロック・種・食べもの) */
export const holdable = (it: ItemId) => isBlockItem(it) || it === "seeds" || !!FOOD[it];

export type Upgrade = "ironShovel" | "bigBag" | "stoneSword" | "ironSword";
export const UPGRADES: Upgrade[] = ["ironShovel", "bigBag", "stoneSword", "ironSword"];
export type Recipe = {
  out: ItemId | Upgrade; n: number; need: Stock; name?: string; note?: string;
  /** 炉のそば(5m 以内)でしか作れない */
  furnace?: boolean;
};
export const RECIPES: Recipe[] = [
  { out: "sandstone", n: 2, need: { sand: 0.5 } },
  { out: "dirtblock", n: 2, need: { dirt: 0.5 } },
  { out: "brick", n: 2, need: { clay: 0.5 } },
  { out: "stoneblock", n: 2, need: { stone: 0.5 } },
  { out: "plank", n: 4, need: { wood: 1 } },
  { out: "glass", n: 2, need: { sand: 0.5, wood: 1 }, note: "砂をとかす", furnace: true },
  { out: "torch", n: 4, need: { wood: 1 } },
  { out: "goldblock", n: 1, need: { gold: 3 } },
  { out: "lamp", n: 1, need: { crystal: 2, glass: 1 } },
  { out: "furnace", n: 1, need: { stone: 2 }, note: "そばで焼く・とかすができる" },
  { out: "bed", n: 1, need: { plank: 3, wheat: 2 }, note: "夜に使うと朝まで眠れる。目をさます場所になる" },
  { out: "cookedMeat", n: 1, need: { rawMeat: 1, wood: 0.5 }, furnace: true },
  { out: "bread", n: 1, need: { wheat: 3 }, furnace: true },
  { out: "stoneSword", n: 1, need: { stone: 1.5, wood: 1 }, name: "石の剣", note: "かげを2倍の強さでたたく" },
  { out: "ironSword", n: 1, need: { iron: 3, wood: 1 }, name: "鉄の剣", note: "かげを3倍の強さでたたく", furnace: true },
  { out: "ironShovel", n: 1, need: { iron: 4, wood: 2 }, name: "鉄のシャベル", note: "掘るのが1.7倍速くなる" },
  { out: "bigBag", n: 1, need: { iron: 2, wood: 3 }, name: "大きなバッグ", note: "土を10㎥多く運べる" },
];
export const recipeName = (r: Recipe) => r.name ?? ITEM_NAME[r.out as ItemId];
export const isUpgrade = (o: Recipe["out"]): o is Upgrade => (UPGRADES as string[]).includes(o);
export function canCraft(s: Stock, r: Recipe) {
  return Object.entries(r.need).every(([k, v]) => (s[k as ItemId] ?? 0) >= (v as number) - 1e-6);
}
export function craft(s: Stock, r: Recipe): boolean {
  if (!canCraft(s, r)) return false;
  for (const [k, v] of Object.entries(r.need)) s[k as ItemId] = Math.max(0, (s[k as ItemId] ?? 0) - (v as number));
  if (!isUpgrade(r.out)) s[r.out] = (s[r.out] ?? 0) + r.n;
  return true;
}
export const soilOf = (s: Stock) => SOIL.reduce((a, k) => a + (s[k] ?? 0), 0);
/** 盛るときに使う土を、いちばん多いものから減らす */
export function takeSoil(s: Stock, v: number) {
  let left = v;
  while (left > 1e-6) {
    const k = SOIL.reduce((a, b) => ((s[b] ?? 0) > (s[a] ?? 0) ? b : a));
    const have = s[k] ?? 0;
    if (have <= 1e-6) break;
    const t = Math.min(have, left);
    s[k] = have - t;
    left -= t;
  }
  return v - left;
}

// ---- 置いたブロック ----
/** 1m 角。横は 1m の格子、高さは 0.25m 刻み(砂の上に置くため) */
export type Block = { t: number; ix: number; iz: number; yq: number };
export const blockY = (b: Block) => b.yq * 0.25;
const colKey = (ix: number, iz: number) => (ix + 1024) * 4096 + (iz + 1024);

export class Blocks {
  cols = new Map<number, Block[]>();
  count = 0;
  /** 変わったときに増える(描き直しの合図) */
  version = 0;

  column(ix: number, iz: number) { return this.cols.get(colKey(ix, iz)); }
  /** 重ならなければ置く */
  add(t: number, ix: number, iz: number, yq: number) {
    const k = colKey(ix, iz);
    const col = this.cols.get(k) ?? [];
    if (col.some((b) => Math.abs(b.yq - yq) < 4)) return null;
    const b: Block = { t, ix, iz, yq };
    col.push(b);
    col.sort((a, c) => a.yq - c.yq);
    this.cols.set(k, col);
    this.count++;
    this.version++;
    return b;
  }
  remove(b: Block) {
    const k = colKey(b.ix, b.iz);
    const col = this.cols.get(k);
    if (!col) return;
    const i = col.indexOf(b);
    if (i < 0) return;
    col.splice(i, 1);
    if (!col.length) this.cols.delete(k);
    this.count--;
    this.version++;
  }
  /** その点をふくむブロック */
  at(x: number, y: number, z: number) {
    const col = this.column(Math.floor(x), Math.floor(z));
    if (!col) return null;
    for (const b of col) { const y0 = blockY(b); if (y >= y0 && y < y0 + 1) return b; }
    return null;
  }
  /** 足もとの正方形(半径 r)にかかるブロックのうち、上面が maxTop 以下でいちばん高いもの */
  floorAt(x: number, z: number, r: number, maxTop: number) {
    let best = -Infinity;
    for (let ix = Math.floor(x - r); ix <= Math.floor(x + r); ix++) for (let iz = Math.floor(z - r); iz <= Math.floor(z + r); iz++) {
      const col = this.column(ix, iz);
      if (!col) continue;
      for (const b of col) {
        if (!BLOCKS[b.t].solid) continue;
        const top = blockY(b) + 1;
        if (top <= maxTop && top > best) best = top;
      }
    }
    return best;
  }
  /** 体(足もと y から高さ hgt、半径 r)とぶつかる壁があるか。足もとから step までの段は壁にしない */
  hits(x: number, z: number, r: number, y: number, hgt: number, step: number) {
    for (let ix = Math.floor(x - r); ix <= Math.floor(x + r); ix++) for (let iz = Math.floor(z - r); iz <= Math.floor(z + r); iz++) {
      const col = this.column(ix, iz);
      if (!col) continue;
      for (const b of col) {
        if (!BLOCKS[b.t].solid) continue;
        const y0 = blockY(b);
        if (y0 + 1 > y + step && y0 < y + hgt) return true;
      }
    }
    return false;
  }
  /** 頭の上のブロックの下面(なければ Infinity) */
  ceilAt(x: number, z: number, r: number, y: number) {
    let best = Infinity;
    for (let ix = Math.floor(x - r); ix <= Math.floor(x + r); ix++) for (let iz = Math.floor(z - r); iz <= Math.floor(z + r); iz++) {
      const col = this.column(ix, iz);
      if (!col) continue;
      for (const b of col) {
        if (!BLOCKS[b.t].solid) continue;
        const y0 = blockY(b);
        if (y0 >= y + 0.5 && y0 < best) best = y0;
      }
    }
    return best;
  }
  *all() { for (const col of this.cols.values()) yield* col; }
  clear() { this.cols.clear(); this.count = 0; this.version++; }
  encode() {
    const out: string[] = [];
    for (const b of this.all()) out.push([b.t, b.ix, b.iz, b.yq].map((v) => v.toString(36)).join("."));
    return out.join(";");
  }
  decode(s: string) {
    this.clear();
    const out: Block[] = [];
    for (const tok of s.split(";")) {
      const v = tok.split(".").map((p) => parseInt(p, 36));
      if (v.length !== 4 || v.some((n) => !Number.isFinite(n)) || !BLOCKS[v[0]]) continue;
      const b = this.add(v[0], v[1], v[2], v[3]);
      if (b) out.push(b);
    }
    return out;
  }
}
