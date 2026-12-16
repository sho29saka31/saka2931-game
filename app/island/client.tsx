"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { hasWebGL, HoldButton, Stage3D, useIsTouch } from "../components/Stage3D";
import { useBest } from "../components/useBest";
import { FpsBadge, QualityMenu } from "../components/QualityMenu";
import { TouchStick } from "../components/TouchPad";
import { loadQuality } from "../components/quality";
import type { GfxInfo } from "../components/gfx";
import type { Handle, Hud, Save } from "./engine";
import { hasUnity, loadEngine, switchEngine, type EngineKind } from "../components/engineChoice";
import { UNITY_BUILDS } from "../unity/builds";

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
  const [info, setInfo] = useState<GfxInfo | null>(null);
  const [showFps, setShowFps] = useState(false);
  const [locked, setLocked] = useState(false);
  const padStart = useRef<() => void>(() => {});
  const [engine, setEngine] = useState<EngineKind>("three");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    setMuted(localStorage.getItem("island-muted") === "1");
    setHint(localStorage.getItem("island-hint") !== "0");
    setSaved(loadSave());
    setShowFps(localStorage.getItem("game3d-fps") === "1");
  }, []);

  useEffect(() => {
    if (!hasWebGL()) { setState("nogl"); return; }
    let alive = true;
    const kind = loadEngine("island");
    setEngine(kind);
    const save = (s: Save) => localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    const common = {
      quality: loadQuality(),
      muted: localStorage.getItem("island-muted") === "1",
      hint: localStorage.getItem("island-hint") !== "0",
      onInfo: setInfo,
      onPadStart: () => padStart.current(),
      onLock: setLocked,
    };
    const build = UNITY_BUILDS.island;
    if (kind === "unity" && build) {
      import("./unity-engine").then(({ createUnityIsland }) => {
        if (!alive || !mount.current) return;
        handle.current = createUnityIsland(mount.current, mini.current, setHud, save, build, {
          ...common,
          onProgress: setProgress,
          onReady: () => alive && setState("ok"),
          onError: () => alive && setState("error"),
        });
      }).catch(() => alive && setState("error"));
    } else {
      import("./engine").then(({ createIsland }) => {
        if (!alive || !mount.current) return;
        handle.current = createIsland(mount.current, mini.current, setHud, save, common);
        setState("ok");
      }).catch(() => alive && setState("error"));
    }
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
  padStart.current = () => { const s = loadSave(); start(!(s && s.found.length > 0)); };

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
  const move = (x: number, y: number) => { const h = handle.current; if (h) { h.input.mx = x; h.input.mz = -y; h.input.run = Math.hypot(x, y) > 0.9; } };
  const jump = (d: boolean) => { if (handle.current) handle.current.input.jump = d; };
  const playing = hud?.started;

  return (
    <div>
      <Stage3D label="ひかりの島のゲーム画面">
        {(full) => (
          <>
            <div ref={mount} className="absolute inset-0" />
            {state === "loading" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white/80">
                <div>島をつくっています…</div>
                {engine === "unity" && (
                  <div className="h-1.5 w-40 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-cyan-300" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                )}
              </div>
            )}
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
                {!touch && !locked && !hud.done && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-10 text-center text-[11px] text-white/70">画面をクリックするとマウスで視点を動かせます(Esc で解除)</div>
                )}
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
                    <TouchStick
                      radius={52}
                      className="absolute bottom-0 left-0 top-28 w-1/2"
                      hint="左半分に指を置いて移動(大きく動かすと走る)"
                      onMove={move}
                    />
                    <div className="absolute bottom-5 right-4">
                      <HoldButton label="ジャンプ" onChange={jump} className="h-20 w-20 text-sm" />
                    </div>
                  </>
                )}
              </>
            )}
            {showFps && info && <FpsBadge fps={info.fps} level={info.level} scale={info.scale} />}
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
        <div className="flex flex-wrap items-center gap-2">
          <QualityMenu onChange={(q) => handle.current?.setQuality(q)} />
          <label className="flex items-center gap-1 text-sm text-gray-700">
            <input type="checkbox" checked={showFps} onChange={(e) => { setShowFps(e.target.checked); localStorage.setItem("game3d-fps", e.target.checked ? "1" : "0"); }} />
            FPS
          </label>
          {hasUnity("island") && (
            <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={() => switchEngine("island", engine === "unity" ? "three" : "unity")}>
              {engine === "unity" ? "軽い版で遊ぶ" : "Unity版で遊ぶ"}
            </button>
          )}
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={toggleHint}>{hint ? "ヒントを隠す" : "ヒントを出す"}</button>
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={toggleMute}>{muted ? "音を出す" : "音を消す"}</button>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm text-gray-600">
        <dt className="font-medium text-gray-900">キーボード</dt><dd>WASD/矢印 移動、Shift 走る、スペース ジャンプ(長押しで高く、高いところでもう一度押すと滑空)、画面をクリックするとマウスで視点(Esc で解除)、Q/E でも回せる、ホイールで寄る・引く</dd>
        <dt className="font-medium text-gray-900">ゲームパッド</dt><dd>左スティック 移動(大きく倒すか B/RT で走る)、右スティック 視点、A ジャンプ・滑空、スタートボタン はじめる</dd>
        <dt className="font-medium text-gray-900">スマホ</dt><dd>画面の左半分のどこかに指を置いて動かすと移動(大きく動かすと走る)、右下でジャンプ、右半分をなぞると視点が回ります</dd>
        <dt className="font-medium text-gray-900">画質</dt><dd>「自動」は動きが重いと解像度と画質を下げます。木や草の量は次に開いたときから変わります</dd>
        {hasUnity("island") && <><dt className="font-medium text-gray-900">Unity版</dt><dd>Unity で作った、光や水面がより細かい版です。読み込みに時間がかかる、動きが重いときは「軽い版で遊ぶ」に切り替えられます。集めたかけらはどちらの版でも同じように引き継がれます</dd></>}
        <dt className="font-medium text-gray-900">保存</dt><dd>集めたかけらはこのブラウザに自動で保存され、「つづきから」で再開できます</dd>
      </dl>
    </div>
  );
}
