// 画質の選び方(three.js を使わないので画面側からも読み込める)。
export const QUALITIES = ["low", "mid", "high", "ultra"] as const;
export type Quality = (typeof QUALITIES)[number];
export type QualityPref = Quality | "auto";
export const QUALITY_LABEL: Record<QualityPref, string> = { auto: "自動", low: "低", mid: "中", high: "高", ultra: "最高" };
const KEY = "game3d-quality";

export function loadQuality(): QualityPref {
  const v = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
  return v === "auto" || (QUALITIES as readonly string[]).includes(v ?? "") ? (v as QualityPref) : "auto";
}
export function saveQuality(q: QualityPref) { localStorage.setItem(KEY, q); }
