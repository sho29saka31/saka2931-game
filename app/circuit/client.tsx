"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { hasWebGL, HoldButton, Stage3D, useIsTouch } from "../components/Stage3D";
import { useBest } from "../components/useBest";
import { FpsBadge, QualityMenu } from "../components/QualityMenu";
import { TouchStick } from "../components/TouchPad";
import { loadQuality } from "../components/quality";
import type { GfxInfo } from "../components/gfx";
import type { CamMode, Handle, Hud, Input } from "./engine";
import { hasUnity, loadEngine, switchEngine, type EngineKind } from "../components/engineChoice";
import { UNITY_BUILDS } from "../unity/builds";

type BoolKey = "up" | "down" | "left" | "right" | "drift" | "boost";
type SteerMode = "slide" | "tilt" | "buttons";
const STEER_LABEL: Record<SteerMode, string> = { slide: "スライド", tilt: "傾き", buttons: "ボタン" };
const CAM: Record<CamMode, string> = { chase: "うしろ", far: "遠め", hood: "運転席" };
type OrientPerm = { requestPermission?: () => Promise<"granted" | "denied"> };

const LAPS = 3;
const fmt = (t: number | null) => {
  if (t === null) return "--:--.--";
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
};
const KEYS: Record<string, BoolKey> = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right", Space: "drift", ShiftLeft: "boost", ShiftRight: "boost", KeyX: "boost",
};

export default function Client() {
  const mount = useRef<HTMLDivElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const handle = useRef<Handle | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "nogl" | "error">("loading");
  const [muted, setMuted] = useState(false);
  const [best, submitBest] = useBest("circuit-best", true);
  const [bestLap, submitLap] = useBest("circuit-lap", true);
  const touch = useIsTouch();
  const submitted = useRef(false);
  const [info, setInfo] = useState<GfxInfo | null>(null);
  const [showFps, setShowFps] = useState(false);
  const [cam, setCam] = useState<CamMode>("chase");
  const [steerMode, setSteerMode] = useState<SteerMode>("slide");
  const tiltZero = useRef<number | null>(null);
  const [engine, setEngine] = useState<EngineKind>("three");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    setMuted(localStorage.getItem("circuit-muted") === "1");
    setShowFps(localStorage.getItem("game3d-fps") === "1");
    const m = localStorage.getItem("circuit-steer");
    if (m === "slide" || m === "tilt" || m === "buttons") setSteerMode(m === "tilt" ? "slide" : m);
  }, []);

  // 傾きハンドル: 横持ちでも縦持ちでも、ハンドルを回すように端末を傾けると曲がる
  useEffect(() => {
    if (steerMode !== "tilt") return;
    tiltZero.current = null;
    const on = (e: DeviceOrientationEvent) => {
      const h = handle.current;
      if (!h || e.beta === null || e.gamma === null) return;
      const ang = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) as number;
      const raw = ang === 90 ? e.beta : ang === 270 || ang === -90 ? -e.beta : e.gamma;
      if (tiltZero.current === null) tiltZero.current = raw;
      const v = (raw - tiltZero.current) / 28;
      h.input.steer = Math.max(-1, Math.min(1, Math.abs(v) < 0.04 ? 0 : v));
    };
    window.addEventListener("deviceorientation", on);
    return () => { window.removeEventListener("deviceorientation", on); if (handle.current) handle.current.input.steer = 0; };
  }, [steerMode]);

  const chooseSteer = async (m: SteerMode) => {
    if (m === "tilt") {
      const D = (window as unknown as { DeviceOrientationEvent?: OrientPerm }).DeviceOrientationEvent;
      if (!D) { alert("この端末では傾きを読み取れません。"); return; }
      if (D.requestPermission) {
        try { if ((await D.requestPermission()) !== "granted") return; } catch { return; }
      }
    }
    setSteerMode(m);
    localStorage.setItem("circuit-steer", m);
  };

  const view = useCallback(() => { const v = handle.current?.cycleView(); if (v) setCam(v); }, []);

  useEffect(() => {
    if (!hasWebGL()) { setState("nogl"); return; }
    let alive = true;
    const kind = loadEngine("circuit");
    setEngine(kind);
    const muted0 = localStorage.getItem("circuit-muted") === "1";
    const build = UNITY_BUILDS.circuit;
    if (kind === "unity" && build) {
      import("./unity-engine").then(({ createUnityRace }) => {
        if (!alive || !mount.current) return;
        handle.current = createUnityRace(mount.current, mini.current, setHud, build, {
          quality: loadQuality(),
          muted: muted0,
          onInfo: setInfo,
          onProgress: setProgress,
          onReady: () => alive && setState("ok"),
          onError: () => alive && setState("error"),
        });
      }).catch(() => alive && setState("error"));
    } else {
      import("./engine").then(({ createRace }) => {
        if (!alive || !mount.current) return;
        handle.current = createRace(mount.current, mini.current, setHud, {
          quality: loadQuality(),
          muted: muted0,
          onInfo: setInfo,
        });
        setState("ok");
      }).catch(() => alive && setState("error"));
    }
    return () => { alive = false; handle.current?.dispose(); handle.current = null; };
  }, []);

  useEffect(() => { handle.current?.setAutoAccel(touch); }, [touch, state]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = KEYS[e.code];
      const h = handle.current;
      if (!h) return;
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.code === "Enter" && hud && (hud.phase === "ready" || hud.phase === "finish")) { e.preventDefault(); start(); return; }
      if (e.code === "KeyC" && !e.repeat) { view(); return; }
      if (!k) return;
      e.preventDefault();
      h.input[k] = true;
    };
    const up = (e: KeyboardEvent) => { const k = KEYS[e.code]; if (k && handle.current) handle.current.input[k] = false; };
    const blur = () => {
      const h = handle.current;
      if (!h) return;
      for (const k of Object.values(KEYS)) h.input[k] = false;
      h.input.steer = 0; h.input.gas = 0; h.input.brake = 0;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  });

  useEffect(() => {
    if (hud?.phase === "countdown") submitted.current = false;
    if (hud?.phase === "finish" && !submitted.current) {
      submitted.current = true;
      submitBest(Math.round(hud.total * 100) / 100);
      if (hud.bestLap !== null) submitLap(Math.round(hud.bestLap * 100) / 100);
    }
  }, [hud, submitBest, submitLap]);

  const start = useCallback(() => {
    submitted.current = false;
    handle.current?.start();
  }, []);

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    localStorage.setItem("circuit-muted", m ? "1" : "0");
    handle.current?.setMuted(m);
  };

  const set = (k: BoolKey) => (d: boolean) => { if (handle.current) handle.current.input[k] = d; };
  const setAxis = (k: keyof Pick<Input, "steer" | "gas" | "brake">, v: number) => { if (handle.current) handle.current.input[k] = v; };
  const racing = hud?.phase === "race" || hud?.phase === "countdown";

  return (
    <div>
      <Stage3D label="サンセット・サーキットのゲーム画面">
        {(full) => (
          <>
            <div ref={mount} className="absolute inset-0" />
            {state === "loading" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white/80">
                <div>コースを準備しています…</div>
                {engine === "unity" && (
                  <div className="h-1.5 w-40 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-amber-300" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                )}
              </div>
            )}
            {state === "nogl" && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white">このブラウザでは3D表示(WebGL)が使えないため、遊べません。</div>}
            {state === "error" && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white">読み込みに失敗しました。ページを再読み込みしてください。</div>}

            <canvas ref={mini} width={150} height={150} className={`pointer-events-none absolute left-2 top-2 ${hud ? "" : "hidden"} ${full ? "w-[150px]" : "w-[96px] sm:w-[130px]"}`} aria-hidden />
            {hud && (
              <>
                {hud.phase !== "ready" && (
                  <div className="pointer-events-none absolute right-2 top-11 text-right font-mono text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                    <div className="text-2xl font-bold leading-none sm:text-3xl">{hud.pos}<span className="text-sm">/{hud.cars}位</span></div>
                    <div className="mt-1 text-xs sm:text-sm">LAP {hud.lap}/{LAPS}</div>
                    <div className="text-xs sm:text-sm">{fmt(hud.time)}</div>
                    {hud.lastLap !== null && <div className="text-[10px] text-white/80 sm:text-xs">前の周 {fmt(hud.lastLap)}</div>}
                  </div>
                )}
                {racing && (
                  <div className={`pointer-events-none absolute left-1/2 -translate-x-1/2 text-center text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] ${touch ? "top-2" : "bottom-3"}`}>
                    <div className="font-mono text-2xl font-bold leading-none sm:text-3xl">{hud.speed}<span className="ml-1 text-xs">km/h</span></div>
                    <div className="mt-1 h-2 w-32 overflow-hidden rounded-full bg-black/40 sm:w-40">
                      <div className={`h-full rounded-full ${hud.boosting ? "bg-sky-300" : hud.boost > 0.99 ? "bg-amber-300" : "bg-orange-400"}`} style={{ width: `${Math.round(hud.boost * 100)}%` }} />
                    </div>
                    <div className={`mt-0.5 text-[10px] ${hud.driftReady || hud.turbo ? "font-bold text-amber-300" : "text-white/85"}`}>
                      {hud.turbo ? "ミニターボ!" : hud.driftReady ? "離すとミニターボ" : hud.drifting ? "ドリフト中: ブーストがたまる" : "ブースト"}
                    </div>
                  </div>
                )}
                {hud.phase === "countdown" && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-7xl font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">{Math.ceil(hud.count)}</div>
                )}
                {hud.phase === "race" && hud.time < 1 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-6xl font-black text-amber-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">GO!</div>
                )}
                {hud.wrong && hud.phase === "race" && (
                  <div className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-2xl font-bold text-red-300 drop-shadow">逆走しています</div>
                )}
                {hud.phase === "ready" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/30 px-6 text-center text-white">
                    <div className="text-2xl font-bold sm:text-3xl">サンセット・サーキット</div>
                    <div className="text-xs leading-relaxed text-white/90 sm:text-sm">CPU 3台と{LAPS}周のレース。ドリフトでブーストをためて、直線で一気に抜こう。</div>
                    <button className={`${btn} px-6 py-2.5 text-base`} onClick={start}>スタート</button>
                    <div className="text-[11px] text-white/80">ベストタイム {fmt(best)} / ベストラップ {fmt(bestLap)}</div>
                  </div>
                )}
                {hud.phase === "finish" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 px-6 text-center text-white">
                    <div className="text-sm">ゴール!</div>
                    <div className="text-4xl font-black">{hud.place}位</div>
                    <div className="font-mono text-sm">タイム {fmt(hud.total)} / ベストラップ {fmt(hud.bestLap)}</div>
                    {best !== null && hud.total <= best && <div className="text-xs text-amber-300">ベストタイム更新</div>}
                    <button className={`${btn} mt-2 px-6`} onClick={start}>もう一度走る</button>
                  </div>
                )}
                {racing && (
                  <button
                    type="button"
                    onClick={view}
                    className="absolute right-24 top-2 z-20 rounded-md bg-black/45 px-2.5 py-1 text-xs font-medium text-white backdrop-blur hover:bg-black/60"
                  >
                    視点: {CAM[cam]}
                  </button>
                )}
                {touch && racing && (
                  <>
                    {steerMode === "slide" && (
                      <TouchStick
                        axis="x"
                        radius={70}
                        className="absolute bottom-0 left-0 top-24 w-1/2"
                        hint="ここに指を置いて左右にすべらせる"
                        onMove={(x) => setAxis("steer", x)}
                      />
                    )}
                    {steerMode === "buttons" && (
                      <div className="absolute bottom-3 left-3 flex gap-3">
                        <HoldButton label="◀" onChange={set("left")} className="h-16 w-16 text-xl" />
                        <HoldButton label="▶" onChange={set("right")} className="h-16 w-16 text-xl" />
                      </div>
                    )}
                    {steerMode === "tilt" && (
                      <div className="pointer-events-none absolute bottom-4 left-4 text-[11px] text-white/70">端末を傾けて曲がる</div>
                    )}
                    <div className="absolute bottom-3 right-3 flex items-end gap-2">
                      <HoldButton label="ブレーキ" onChange={set("down")} className="h-14 w-14 text-[11px]" />
                      <div className="flex flex-col items-end gap-2">
                        <HoldButton label="ブースト" onChange={set("boost")} className="h-12 w-16 text-[11px]" />
                        <HoldButton label="ドリフト" onChange={set("drift")} className="h-20 w-20 text-sm" />
                      </div>
                    </div>
                  </>
                )}
                {showFps && info && <FpsBadge fps={info.fps} level={info.level} scale={info.scale} />}
              </>
            )}
          </>
        )}
      </Stage3D>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="text-gray-600">ベストタイム <b className="font-mono text-gray-900">{fmt(best)}</b> / ベストラップ <b className="font-mono text-gray-900">{fmt(bestLap)}</b></div>
        <div className="flex flex-wrap items-center gap-2">
          <QualityMenu onChange={(q) => handle.current?.setQuality(q)} />
          {touch && (
            <label className="flex items-center gap-1.5 text-sm text-gray-700">
              ハンドル
              <select className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm" value={steerMode} onChange={(e) => chooseSteer(e.target.value as SteerMode)}>
                {(Object.keys(STEER_LABEL) as SteerMode[]).map((k) => <option key={k} value={k}>{STEER_LABEL[k]}</option>)}
              </select>
            </label>
          )}
          <label className="flex items-center gap-1 text-sm text-gray-700">
            <input type="checkbox" checked={showFps} onChange={(e) => { setShowFps(e.target.checked); localStorage.setItem("game3d-fps", e.target.checked ? "1" : "0"); }} />
            FPS
          </label>
          {hasUnity("circuit") && (
            <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={() => switchEngine("circuit", engine === "unity" ? "three" : "unity")}>
              {engine === "unity" ? "軽い版で遊ぶ" : "Unity版で遊ぶ"}
            </button>
          )}
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={view} disabled={state !== "ok"}>視点: {CAM[cam]}</button>
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={toggleMute}>{muted ? "音を出す" : "音を消す"}</button>
          <button className={btn} onClick={start} disabled={state !== "ok"}>{racing ? "最初から" : "スタート"}</button>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm text-gray-600">
        <dt className="font-medium text-gray-900">キーボード</dt><dd>↑/W アクセル、↓/S ブレーキ・バック、←→/AD ハンドル(押す長さで切れ具合が変わる)、スペース ドリフト、Shift/X ブースト、C 視点、Enter スタート</dd>
        <dt className="font-medium text-gray-900">ゲームパッド</dt><dd>左スティック ハンドル、R2/RT アクセル、L2/LT ブレーキ、A/R1 ドリフト、B/X/L1 ブースト、Y 視点、スタートボタン スタート</dd>
        <dt className="font-medium text-gray-900">スマホ</dt><dd>アクセルは自動。画面の左半分に指を置いて左右にすべらせると、すべらせた分だけ曲がる。下の「ハンドル」で傾き操作やボタン操作にも変えられる</dd>
        <dt className="font-medium text-gray-900">コツ</dt><dd>曲がりながらドリフトを押し続けるとブーストがたまり、長めに続けて離すとミニターボ。壁はこすっても走り抜けられます</dd>
        <dt className="font-medium text-gray-900">画質</dt><dd>「自動」は動きが重いと解像度と画質を下げます。木の量などは次に開いたときから変わります</dd>
        {hasUnity("circuit") && <><dt className="font-medium text-gray-900">Unity版</dt><dd>Unity で作った、光や影がより細かい版です。読み込みに時間がかかる、動きが重いときは「軽い版で遊ぶ」に切り替えられます</dd></>}
      </dl>
    </div>
  );
}
