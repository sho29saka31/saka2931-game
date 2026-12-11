"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { hasWebGL, HoldButton, Stage3D, useIsTouch } from "../components/Stage3D";
import { useBest } from "../components/useBest";
import type { Handle, Hud, Input } from "./engine";

const LAPS = 3;
const fmt = (t: number | null) => {
  if (t === null) return "--:--.--";
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
};
const KEYS: Record<string, keyof Input> = {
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

  useEffect(() => {
    setMuted(localStorage.getItem("circuit-muted") === "1");
  }, []);

  useEffect(() => {
    if (!hasWebGL()) { setState("nogl"); return; }
    let alive = true;
    import("./engine").then(({ createRace }) => {
      if (!alive || !mount.current) return;
      handle.current = createRace(mount.current, mini.current, setHud, {
        lowPower: window.matchMedia("(pointer: coarse)").matches,
        muted: localStorage.getItem("circuit-muted") === "1",
      });
      setState("ok");
    }).catch(() => alive && setState("error"));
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
      if (!k) return;
      e.preventDefault();
      h.input[k] = true;
    };
    const up = (e: KeyboardEvent) => { const k = KEYS[e.code]; if (k && handle.current) handle.current.input[k] = false; };
    const blur = () => { const h = handle.current; if (h) for (const k of Object.keys(h.input) as (keyof Input)[]) h.input[k] = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  });

  useEffect(() => {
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

  const set = (k: keyof Input) => (d: boolean) => { if (handle.current) handle.current.input[k] = d; };
  const racing = hud?.phase === "race" || hud?.phase === "countdown";

  return (
    <div>
      <Stage3D label="サンセット・サーキットのゲーム画面">
        {(full) => (
          <>
            <div ref={mount} className="absolute inset-0" />
            {state === "loading" && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/80">コースを準備しています…</div>}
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
                    <div className="mt-0.5 text-[10px] text-white/85">{hud.drifting ? "ドリフト中: ブーストがたまる" : "ブースト"}</div>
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
                {touch && racing && (
                  <>
                    <div className="absolute bottom-3 left-3 flex gap-3">
                      <HoldButton label="◀" onChange={set("left")} className="h-16 w-16 text-xl" />
                      <HoldButton label="▶" onChange={set("right")} className="h-16 w-16 text-xl" />
                    </div>
                    <div className="absolute bottom-3 right-3 flex items-end gap-2">
                      <HoldButton label="ブレーキ" onChange={set("down")} className="h-12 w-14 text-[11px]" />
                      <div className="flex flex-col gap-2">
                        <HoldButton label="ブースト" onChange={set("boost")} className="h-12 w-16 text-[11px]" />
                        <HoldButton label="ドリフト" onChange={set("drift")} className="h-16 w-16 text-xs" />
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}
      </Stage3D>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="text-gray-600">ベストタイム <b className="font-mono text-gray-900">{fmt(best)}</b> / ベストラップ <b className="font-mono text-gray-900">{fmt(bestLap)}</b></div>
        <div className="flex gap-2">
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={toggleMute}>{muted ? "音を出す" : "音を消す"}</button>
          <button className={btn} onClick={start} disabled={state !== "ok"}>{racing ? "最初から" : "スタート"}</button>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm text-gray-600">
        <dt className="font-medium text-gray-900">キーボード</dt><dd>↑/W アクセル、↓/S ブレーキ・バック、←→/AD ハンドル、スペース ドリフト、Shift/X ブースト</dd>
        <dt className="font-medium text-gray-900">スマホ</dt><dd>アクセルは自動。◀▶で曲がり、曲がりながら「ドリフト」を押し続けるとブーストがたまる</dd>
        <dt className="font-medium text-gray-900">コツ</dt><dd>芝生に出ると遅くなります。カーブの手前でドリフトを始め、出口でブースト</dd>
      </dl>
    </div>
  );
}
