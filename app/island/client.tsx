"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { hasWebGL, HoldButton, Stage3D, useIsTouch } from "../components/Stage3D";
import { useBest } from "../components/useBest";
import type { Handle, Hud, Save } from "./engine";

const SAVE_KEY = "island-save";
const fmt = (t: number | null) => {
  if (t === null) return "--:--";
  const s = Math.floor(t), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
};
function loadSave(): Save | null {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Save | null;
    if (v && Array.isArray(v.found) && typeof v.time === "number") return v;
  } catch { /* 壊れた保存データは無視する */ }
  return null;
}

/** 左下の移動パッド。中心からのずれを -1〜1 で返す(上が前)。 */
function Joystick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState<{ x: number; y: number } | null>(null);
  const id = useRef<number | null>(null);
  const R = 46;
  const update = (e: React.PointerEvent) => {
    const b = base.current!.getBoundingClientRect();
    let x = e.clientX - (b.left + b.width / 2), y = e.clientY - (b.top + b.height / 2);
    const d = Math.hypot(x, y);
    if (d > R) { x = (x / d) * R; y = (y / d) * R; }
    setKnob({ x, y });
    const k = Math.min(1, d / R) < 0.15 ? 0 : 1;
    onMove((x / R) * k, (-y / R) * k);
  };
  const end = () => { id.current = null; setKnob(null); onMove(0, 0); };
  return (
    <div
      ref={base}
      className="relative h-32 w-32 touch-none select-none rounded-full border-2 border-white/40 bg-black/25"
      onPointerDown={(e) => { id.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); update(e); }}
      onPointerMove={(e) => { if (id.current === e.pointerId) update(e); }}
      onPointerUp={end}
      onPointerCancel={end}
      aria-label="移動"
    >
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-white/70 shadow"
        style={{ transform: `translate(calc(-50% + ${knob?.x ?? 0}px), calc(-50% + ${knob?.y ?? 0}px))` }}
      />
    </div>
  );
}

const KEY_DIR: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export default function Client() {
  const mount = useRef<HTMLDivElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const handle = useRef<Handle | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "nogl" | "error">("loading");
  const [muted, setMuted] = useState(false);
  const [hint, setHint] = useState(true);
  const [saved, setSaved] = useState<Save | null>(null);
  const [best, submitBest] = useBest("island-best", true);
  const touch = useIsTouch();
  const submitted = useRef(false);

  useEffect(() => {
    setMuted(localStorage.getItem("island-muted") === "1");
    setHint(localStorage.getItem("island-hint") !== "0");
    setSaved(loadSave());
  }, []);

  useEffect(() => {
    if (!hasWebGL()) { setState("nogl"); return; }
    let alive = true;
    import("./engine").then(({ createIsland }) => {
      if (!alive || !mount.current) return;
      handle.current = createIsland(mount.current, mini.current, setHud, (s) => {
        localStorage.setItem(SAVE_KEY, JSON.stringify(s));
      }, {
        lowPower: window.matchMedia("(pointer: coarse)").matches,
        muted: localStorage.getItem("island-muted") === "1",
        hint: localStorage.getItem("island-hint") !== "0",
      });
      setState("ok");
    }).catch(() => alive && setState("error"));
    return () => { alive = false; handle.current?.dispose(); handle.current = null; };
  }, []);

  // キーボード
  useEffect(() => {
    const held = new Set<string>();
    const apply = () => {
      const h = handle.current;
      if (!h) return;
      let x = 0, y = 0;
      for (const c of held) { const d = KEY_DIR[c]; if (d) { x += d[0]; y += d[1]; } }
      h.input.mx = Math.max(-1, Math.min(1, x));
      h.input.mz = Math.max(-1, Math.min(1, y));
      h.input.run = held.has("ShiftLeft") || held.has("ShiftRight");
      h.input.jump = held.has("Space");
    };
    const down = (e: KeyboardEvent) => {
      if (!handle.current || !hud?.started) return;
      if (!(e.code in KEY_DIR) && !["Space", "ShiftLeft", "ShiftRight", "KeyQ", "KeyE"].includes(e.code)) return;
      e.preventDefault();
      if (e.code === "KeyQ") handle.current.look(-12, 0);
      if (e.code === "KeyE") handle.current.look(12, 0);
      held.add(e.code);
      apply();
    };
    const up = (e: KeyboardEvent) => { held.delete(e.code); apply(); };
    const blur = () => { held.clear(); apply(); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, [hud?.started]);

  useEffect(() => {
    if (hud?.done && hud.started && !submitted.current) {
      submitted.current = true;
      submitBest(Math.round(hud.time));
    }
  }, [hud, submitBest]);

  const start = useCallback((fresh: boolean) => {
    const s = fresh ? null : loadSave();
    if (fresh) localStorage.removeItem(SAVE_KEY);
    submitted.current = !!s && s.found.length >= 30;
    handle.current?.start(s);
    setSaved(s);
  }, []);

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    localStorage.setItem("island-muted", m ? "1" : "0");
    handle.current?.setMuted(m);
  };
  const toggleHint = () => {
    const h = !hint;
    setHint(h);
    localStorage.setItem("island-hint", h ? "1" : "0");
    handle.current?.setHint(h);
  };
  const move = (x: number, y: number) => { const h = handle.current; if (h) { h.input.mx = x; h.input.mz = y; h.input.run = Math.hypot(x, y) > 0.92; } };
  const jump = (d: boolean) => { if (handle.current) handle.current.input.jump = d; };
  const playing = hud?.started;

  return (
    <div>
      <Stage3D label="ひかりの島のゲーム画面">
        {(full) => (
          <>
            <div ref={mount} className="absolute inset-0" />
            {state === "loading" && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/80">島をつくっています…</div>}
            {state === "nogl" && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white">このブラウザでは3D表示(WebGL)が使えないため、遊べません。</div>}
            {state === "error" && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white">読み込みに失敗しました。ページを再読み込みしてください。</div>}

            <canvas ref={mini} width={150} height={150} className={`pointer-events-none absolute left-2 top-2 ${playing ? "" : "hidden"} ${full ? "w-[150px]" : "w-[96px] sm:w-[130px]"}`} aria-hidden />
            {hud && playing && (
              <>
                <div className="pointer-events-none absolute right-2 top-11 text-right text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                  <div className="text-xl font-bold leading-none sm:text-2xl">
                    <span className="text-cyan-200">◆</span> {hud.found}<span className="text-sm">/{hud.total}</span>
                  </div>
                  <div className="mt-1 font-mono text-xs sm:text-sm">{fmt(hud.time)}</div>
                  <div className="text-[10px] text-white/85 sm:text-xs">島の時刻 {hud.clock}({hud.part})</div>
                </div>
                {hud.hint && !hud.done && (
                  <div className={`pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/35 px-3 py-1 text-xs text-white ${touch ? "top-2" : "bottom-3"}`}>
                    <span className="inline-block text-cyan-200" style={{ transform: `rotate(${hud.hint.angle}rad)` }}>▲</span>
                    <span>{hud.hint.text}・{hud.hint.dist}m</span>
                  </div>
                )}
                {hud.toast && (
                  <div className="pointer-events-none absolute inset-x-0 top-1/4 text-center text-lg font-bold text-cyan-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)] sm:text-xl">{hud.toast}</div>
                )}
                {hud.gliding && <div className="pointer-events-none absolute inset-x-0 bottom-24 text-center text-xs text-white/80">滑空中(もう一度ジャンプでたたむ)</div>}
                {hud.done && !hud.toast && (
                  <div className="absolute inset-x-0 top-1/4 flex flex-col items-center gap-2 text-center text-white">
                    <div className="rounded-xl bg-black/45 px-5 py-3">
                      <div className="text-lg font-bold">島じゅうの光を集めました</div>
                      <div className="font-mono text-sm">クリアタイム {fmt(hud.time)}</div>
                      <div className="mt-1 text-xs text-white/85">このまま島を歩き続けられます</div>
                    </div>
                  </div>
                )}
                {touch && (
                  <>
                    <div className="absolute bottom-4 left-4"><Joystick onMove={move} /></div>
                    <div className="absolute bottom-5 right-4">
                      <HoldButton label="ジャンプ" onChange={jump} className="h-20 w-20 text-sm" />
                    </div>
                  </>
                )}
              </>
            )}
            {state === "ok" && !playing && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/25 px-6 text-center text-white">
                <div className="text-2xl font-bold sm:text-3xl">ひかりの島</div>
                <div className="max-w-md text-xs leading-relaxed text-white/90 sm:text-sm">島のあちこちに落ちた光のかけらは30個。灯台のてっぺん、風車の上、遺跡の柱、桟橋の先、そして山の頂上。歩いて、跳んで、空を滑って探そう。</div>
                <div className="flex flex-wrap justify-center gap-2">
                  {saved && saved.found.length > 0 && <button className={`${btn} px-6 py-2.5 text-base`} onClick={() => start(false)}>つづきから({saved.found.length}/30)</button>}
                  <button className={saved && saved.found.length > 0 ? "rounded-md border border-white/70 px-4 py-2 text-sm hover:bg-white/10" : `${btn} px-6 py-2.5 text-base`} onClick={() => start(true)}>はじめから</button>
                </div>
                <div className="text-[11px] text-white/80">ベストクリアタイム {fmt(best)}</div>
              </div>
            )}
          </>
        )}
      </Stage3D>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="text-gray-600">ベストクリアタイム <b className="font-mono text-gray-900">{fmt(best)}</b></div>
        <div className="flex gap-2">
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={toggleHint}>{hint ? "ヒントを隠す" : "ヒントを出す"}</button>
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={toggleMute}>{muted ? "音を出す" : "音を消す"}</button>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm text-gray-600">
        <dt className="font-medium text-gray-900">キーボード</dt><dd>WASD/矢印 移動、Shift 走る、スペース ジャンプ(空中でもう一度押すと滑空)、Q/E またはマウスのドラッグでカメラ、ホイールで寄る・引く</dd>
        <dt className="font-medium text-gray-900">スマホ</dt><dd>左下のパッドで移動(大きく倒すと走る)、右下でジャンプ。画面をなぞるとカメラが回ります</dd>
        <dt className="font-medium text-gray-900">保存</dt><dd>集めたかけらはこのブラウザに自動で保存され、「つづきから」で再開できます</dd>
      </dl>
    </div>
  );
}
