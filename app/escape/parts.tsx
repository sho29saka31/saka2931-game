// 脱出ゲームの絵で使う、共通の SVG 部品。画面はすべて viewBox 0 0 400 300 で描く。
import type { ReactNode } from "react";
import type { State } from "./core";

export type A = (action: string, arg?: string) => void;
export type DrawP = { s: State; a: A };
export type Art = {
  views: Record<string, (p: DrawP) => ReactNode>;
  /** 持ち物のアイコン(viewBox 0 0 100 100) */
  items: Record<string, ReactNode>;
  /** 調べたときの大きな絵(viewBox 0 0 200 150)。なければアイコンを大きく出す */
  detail?: Record<string, (s: State) => ReactNode>;
};

/** タップできる場所。キーボードでも押せる */
export function Hot({ a, act, arg, label, children, off }: { a: A; act: string; arg?: string; label: string; children: ReactNode; off?: boolean }) {
  if (off) return <g aria-hidden>{children}</g>;
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={label}
      className="esc-hot"
      onClick={(e) => { e.stopPropagation(); a(act, arg); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); a(act, arg); } }}
    >
      <title>{label}</title>
      {children}
    </g>
  );
}

/** 透明なタップ範囲 */
export const Area = (p: { x: number; y: number; w: number; h: number; r?: number }) => (
  <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r ?? 0} fill="#000" fillOpacity={0} />
);

/** 部屋の壁と床 */
export function Room({ id, wall, wall2, floor, floor2, plank = true, horizon = 215 }: { id: string; wall: string; wall2: string; floor: string; floor2: string; plank?: boolean; horizon?: number }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-w`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={wall2} /><stop offset="1" stopColor={wall} /></linearGradient>
        <linearGradient id={`${id}-f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={floor2} /><stop offset="1" stopColor={floor} /></linearGradient>
        <radialGradient id={`${id}-v`} cx="0.5" cy="0.45" r="0.75"><stop offset="0.55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.28" /></radialGradient>
      </defs>
      <rect width="400" height={horizon} fill={`url(#${id}-w)`} />
      <rect y="0" width="400" height="6" fill="#fff" fillOpacity="0.35" />
      <rect y={horizon} width="400" height={300 - horizon} fill={`url(#${id}-f)`} />
      {plank && Array.from({ length: 9 }, (_, i) => (
        <line key={i} x1={i * 50 - 10} y1={horizon} x2={i * 62 - 48} y2={300} stroke="#000" strokeOpacity="0.07" strokeWidth="1.2" />
      ))}
      <rect y={horizon - 8} width="400" height="8" fill="#fff" fillOpacity="0.55" />
      <rect y={horizon - 1} width="400" height="1.5" fill="#000" fillOpacity="0.12" />
    </g>
  );
}

/** 部屋の四すみを暗くして奥行きを出す(最後に重ねる) */
export const Vignette = ({ id }: { id: string }) => <rect width="400" height="300" fill={`url(#${id}-v)`} pointerEvents="none" />;

/** 床に落ちる影 */
export const Shadow = ({ cx, cy, rx, ry = 5, o = 0.18 }: { cx: number; cy: number; rx: number; ry?: number; o?: number }) => (
  <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#000" opacity={o} />
);

/** 近づいて見る画面の背景(机や壁の質感) */
export function Close({ id, c1, c2 }: { id: string; c1: string; c2: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-c`} cx="0.5" cy="0.4" r="0.8"><stop offset="0" stopColor={c2} /><stop offset="1" stopColor={c1} /></radialGradient>
      </defs>
      <rect width="400" height="300" fill={`url(#${id}-c)`} />
    </g>
  );
}

/** 上下のボタンで回すダイヤル1つ分 */
export function Dial({ a, act, i, x, y, w = 44, h = 56, children, label, done }: { a: A; act: string; i: number; x: number; y: number; w?: number; h?: number; children: ReactNode; label: string; done?: boolean }) {
  const cx = x + w / 2;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="6" fill="#f8fafc" stroke="#334155" strokeWidth="2" />
      <rect x={x + 3} y={y + 3} width={w - 6} height={h * 0.22} rx="3" fill="#000" opacity="0.06" />
      {children}
      {!done && (
        <>
          <Hot a={a} act={act} arg={`${i}+`} label={`${label}を進める`}>
            <rect x={cx - 20} y={y - 34} width="40" height="30" rx="6" fill="#1f2937" />
            <path d={`M${cx - 9} ${y - 14}L${cx} ${y - 25}L${cx + 9} ${y - 14}Z`} fill="#fff" />
          </Hot>
          <Hot a={a} act={act} arg={`${i}-`} label={`${label}を戻す`}>
            <rect x={cx - 20} y={y + h + 4} width="40" height="30" rx="6" fill="#1f2937" />
            <path d={`M${cx - 9} ${y + h + 14}L${cx} ${y + h + 25}L${cx + 9} ${y + h + 14}Z`} fill="#fff" />
          </Hot>
        </>
      )}
    </g>
  );
}

/** 数字キー(0〜9、消す、決定) */
export function Keypad({ a, act, x, y, input, dark = true, disabled }: { a: A; act: string; x: number; y: number; input: string; dark?: boolean; disabled?: boolean }) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "E"];
  const W = 40, H = 30, G = 6;
  return (
    <g>
      <rect x={x - 6} y={y - 44} width={3 * W + 2 * G + 12} height="36" rx="5" fill={dark ? "#0f172a" : "#e2e8f0"} />
      <text x={x + (3 * W + 2 * G) / 2} y={y - 18} textAnchor="middle" fontFamily="ui-monospace, monospace" fontSize="22" letterSpacing="8" fill={dark ? "#4ade80" : "#0f172a"}>
        {(input + "____").slice(0, 4)}
      </text>
      {keys.map((k, i) => {
        const kx = x + (i % 3) * (W + G), ky = y + Math.floor(i / 3) * (H + G);
        const lbl = k === "C" ? "消す" : k === "E" ? "決定" : k;
        return (
          <Hot key={k} a={a} act={act} arg={k} label={k === "C" ? "入力を消す" : k === "E" ? "決定" : `${k}を押す`} off={disabled}>
            <rect x={kx} y={ky} width={W} height={H} rx="5" fill={k === "E" ? "#16a34a" : k === "C" ? "#64748b" : "#334155"} />
            <rect x={kx} y={ky} width={W} height={H / 2} rx="5" fill="#fff" opacity="0.08" />
            <text x={kx + W / 2} y={ky + H / 2 + 5} textAnchor="middle" fontSize={k === "C" || k === "E" ? 12 : 15} fontWeight="700" fill="#fff">{lbl}</text>
          </Hot>
        );
      })}
    </g>
  );
}

/** 鍵のアイコン */
export function KeyIcon({ color = "#d1d5db", dark = "#6b7280", tag }: { color?: string; dark?: string; tag?: string }) {
  return (
    <g>
      <circle cx="32" cy="50" r="17" fill={color} stroke={dark} strokeWidth="3" />
      <circle cx="32" cy="50" r="6" fill="#fff" stroke={dark} strokeWidth="2" />
      <rect x="47" y="45" width="38" height="10" rx="2" fill={color} stroke={dark} strokeWidth="3" />
      <path d="M70 55v10h6v-10M80 55v7h5v-7" fill={color} stroke={dark} strokeWidth="3" strokeLinejoin="round" />
      {tag && <g><path d="M22 36l-10-18" stroke="#92400e" strokeWidth="2" /><rect x="4" y="6" width="16" height="16" rx="3" fill={tag} stroke="#78350f" strokeWidth="1.5" /></g>}
    </g>
  );
}

/** 文字(縦書きの注意書きなどに使う小さなラベル) */
export const Label = ({ x, y, children, size = 9, color = "#334155", anchor = "middle", weight = 600 }: { x: number; y: number; children: ReactNode; size?: number; color?: string; anchor?: "start" | "middle" | "end"; weight?: number }) => (
  <text x={x} y={y} fontSize={size} fill={color} textAnchor={anchor} fontWeight={weight}>{children}</text>
);
