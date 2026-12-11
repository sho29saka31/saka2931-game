"use client";
import { useRef, useState } from "react";

/**
 * 指を置いた場所を中心にして動かすスティック。置いた位置からのずれを -1〜1 で返す。
 * 左右だけ使うとき(ハンドル)は axis="x" にする。
 */
export function TouchStick({
  onMove, axis = "xy", radius = 56, className = "", hint,
}: {
  onMove: (x: number, y: number) => void; axis?: "x" | "xy"; radius?: number; className?: string; hint?: string;
}) {
  const origin = useRef<{ id: number; x: number; y: number } | null>(null);
  const [knob, setKnob] = useState<{ ox: number; oy: number; x: number; y: number } | null>(null);
  const end = () => { origin.current = null; setKnob(null); onMove(0, 0); };
  return (
    <div
      className={`touch-none select-none ${className}`}
      onPointerDown={(e) => {
        if (origin.current) return;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        origin.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        setKnob({ ox: e.clientX - r.left, oy: e.clientY - r.top, x: 0, y: 0 });
      }}
      onPointerMove={(e) => {
        const o = origin.current;
        if (!o || o.id !== e.pointerId) return;
        let dx = (e.clientX - o.x) / radius, dy = axis === "x" ? 0 : (e.clientY - o.y) / radius;
        const m = Math.hypot(dx, dy);
        if (m > 1) { dx /= m; dy /= m; }
        setKnob((k) => (k ? { ...k, x: dx, y: dy } : k));
        onMove(dx, dy);
      }}
      onPointerUp={(e) => { if (origin.current?.id === e.pointerId) end(); }}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      {knob ? (
        <div className="pointer-events-none absolute" style={{ left: knob.ox - radius, top: knob.oy - radius, width: radius * 2, height: radius * 2 }}>
          <div className={`absolute inset-0 border-2 border-white/40 bg-white/10 ${axis === "x" ? "top-1/3 h-1/3 rounded-full" : "rounded-full"}`} />
          <div
            className="absolute h-12 w-12 rounded-full border border-white/70 bg-white/45"
            style={{ left: radius - 24 + knob.x * radius, top: radius - 24 + knob.y * radius }}
          />
        </div>
      ) : hint ? (
        <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] text-white/60">{hint}</div>
      ) : null}
    </div>
  );
}
