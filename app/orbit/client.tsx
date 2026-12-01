"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { useBest } from "../components/useBest";
import { draw, H, initWorld, launch, update, W, type Phase, type World } from "./logic";

export default function Client() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [score, setScore] = useState(0);
  const [best, submit] = useBest("orbit-best");

  useEffect(() => {
    world.current = initWorld();
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = W * dpr; el.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let raf = 0, last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min((t - last) / 1000, 0.04);
      last = t;
      const w = world.current!;
      update(w, dt, () => { setPhase("over"); submit(w.score); }, () => setScore(w.score));
      draw(ctx, w);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [submit]);

  const start = useCallback(() => {
    const w = initWorld();
    w.phase = "play";
    world.current = w;
    setScore(0); setPhase("play");
  }, []);

  const press = useCallback(() => {
    const w = world.current;
    if (!w) return;
    if (w.phase === "play") launch(w);
    else if (w.phase === "idle") start();
  }, [start]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== " " && e.key !== "Enter") return;
      if ((e.target as HTMLElement)?.tagName === "BUTTON") return;
      e.preventDefault();
      const w = world.current;
      if (w?.phase === "over") start(); else press();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, start]);

  return (
    <div className="mx-auto max-w-[360px]">
      <div className="mb-3 flex items-center justify-between text-sm">
        <div>スコア <b className="text-lg">{score}</b> / ベスト <b>{best ?? 0}</b></div>
        <button className={btn} onClick={start}>{phase === "play" ? "最初から" : phase === "over" ? "もう一度" : "スタート"}</button>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-gray-300">
        <canvas ref={canvas} width={W} height={H} onPointerDown={(e) => { e.preventDefault(); press(); }}
          className="block h-auto w-full touch-none select-none" aria-label="軌道ジャンプのゲーム画面。タップで次の惑星へ飛ぶ" />
        {phase !== "play" && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/35 text-center text-white">
            {phase === "over" ? (
              <>
                <div className="text-2xl font-bold">ゲームオーバー</div>
                <div className="text-sm">スコア {score}{best !== null && score >= best && score > 0 ? "(ベスト更新)" : ""}</div>
                <button className={`${btn} pointer-events-auto mt-2`} onClick={start}>もう一度</button>
              </>
            ) : (
              <>
                <div className="text-xl font-bold">タップでスタート</div>
                <div className="px-8 text-xs leading-relaxed text-gray-200">惑星のまわりを回る光を、タップで放って次の惑星の軌道に乗せよう</div>
              </>
            )}
          </div>
        )}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-gray-500">
        タップ(PC はクリック・スペースキー)で、回っている向きのまま真っすぐ飛び出します。点線の円に入るとその惑星をつかまえます。画面の外に出たり、隕石にぶつかったりするとおしまい。惑星1つで1点、黄色い星で1点。進むほど速くなります。
      </p>
    </div>
  );
}
