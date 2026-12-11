// はじめる前に選ぶ設定(画質は 3D ゲーム共通の保存先を使う)。
import { loadQuality, saveQuality, type QualityPref } from "../components/quality";

export type Control = "auto" | "touch" | "mouse" | "pad";
export type Setup = { quality: QualityPref; control: Control; fp: boolean; look: number; invert: boolean };

const KEY = "sands-setup";
export const DEFAULT_SETUP: Setup = { quality: "auto", control: "auto", fp: true, look: 1, invert: false };

export const QUALITY_HINT: Record<QualityPref, string> = {
  auto: "動きの重さを見て自動で調整",
  low: "古いスマホでも軽く動く",
  mid: "ふつうのスマホ向け",
  high: "新しいスマホやパソコン向け",
  ultra: "性能の高いパソコン向け。砂粒や影がいちばん細かい",
};
export const CONTROL_LABEL: Record<Control, string> = { auto: "自動", touch: "タッチ", mouse: "キーボードとマウス", pad: "ゲームパッド" };
export const CONTROL_HINT: Record<Control, string> = {
  auto: "使っている端末に合わせて切り替え",
  touch: "画面のスティックとボタンで遊ぶ",
  mouse: "WASD で移動、マウスで視点、クリックで掘る・置く",
  pad: "スティックで移動と視点、RT/LT で掘る・置く",
};
export const LOOK_SPEEDS = [
  { v: 0.6, label: "おそい" },
  { v: 1, label: "ふつう" },
  { v: 1.6, label: "はやい" },
];

/** 保存された設定。まだ一度も決めていなければ null。 */
export function loadSetup(): Setup | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<Setup> & { v?: number };
    // 前の版の保存は、はじめの視点を「目線」に変えてから使う(一度だけ)
    if (!o.v) o.fp = true;
    return {
      quality: loadQuality(),
      control: o.control && o.control in CONTROL_LABEL ? o.control : "auto",
      fp: !!o.fp,
      look: typeof o.look === "number" && o.look > 0 ? o.look : 1,
      invert: !!o.invert,
    };
  } catch {
    return null;
  }
}

export function saveSetup(s: Setup) {
  saveQuality(s.quality);
  localStorage.setItem(KEY, JSON.stringify({ v: 2, control: s.control, fp: s.fp, look: s.look, invert: s.invert }));
}
