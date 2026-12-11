"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** 指で操作する端末か(タッチ用のボタンを出すかどうか)。 */
export function useIsTouch() {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(pointer: coarse)");
    const on = () => setTouch(m.matches || navigator.maxTouchPoints > 0 && !window.matchMedia("(pointer: fine)").matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return touch;
}

/** WebGL が使えるか。使えない環境では案内だけ出す。 */
export function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
type FsDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> };

/**
 * 3Dゲームの画面枠。全画面ボタン付き。
 * Fullscreen API が使えない端末(iPhone など)では、画面いっぱいに広げる表示に切り替える。
 */
export function Stage3D({ children, label }: { children: (full: boolean) => React.ReactNode; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const fsUsed = useRef(false);

  useEffect(() => {
    const sync = () => {
      const d = document as FsDoc;
      if (!(d.fullscreenElement || d.webkitFullscreenElement)) setFull((f) => (f && fsUsed.current ? false : f));
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);

  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [full]);

  const toggle = useCallback(async () => {
    const el = box.current as FsEl | null;
    const d = document as FsDoc;
    if (!full) {
      setFull(true);
      try {
        if (el?.requestFullscreen) { await el.requestFullscreen(); fsUsed.current = true; }
        else if (el?.webkitRequestFullscreen) { await el.webkitRequestFullscreen(); fsUsed.current = true; }
      } catch { fsUsed.current = false; }
    } else {
      setFull(false);
      try {
        if (d.fullscreenElement) await d.exitFullscreen();
        else if (d.webkitFullscreenElement && d.webkitExitFullscreen) await d.webkitExitFullscreen();
      } catch { /* 何もしない */ }
      fsUsed.current = false;
    }
  }, [full]);

  return (
    <div
      ref={box}
      role="region"
      aria-label={label}
      className={full
        ? "fixed inset-0 z-[70] bg-black"
        : "relative aspect-[4/5] w-full overflow-hidden rounded-xl border border-gray-300 bg-black sm:aspect-[16/10]"}
    >
      {children(full)}
      <button
        type="button"
        onClick={toggle}
        className="absolute right-2 top-2 z-20 rounded-md bg-black/45 px-2.5 py-1 text-xs font-medium text-white backdrop-blur hover:bg-black/60"
      >
        {full ? "もとに戻す" : "全画面"}
      </button>
    </div>
  );
}

/** 押している間だけ on になるタッチ用ボタン。 */
export function HoldButton({ label, onChange, className = "" }: { label: string; onChange: (down: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); onChange(true); }}
      onPointerUp={(e) => { e.preventDefault(); onChange(false); }}
      onPointerCancel={() => onChange(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none rounded-full border border-white/40 bg-white/15 text-sm font-bold text-white backdrop-blur active:bg-white/35 ${className}`}
    >
      {label}
    </button>
  );
}
