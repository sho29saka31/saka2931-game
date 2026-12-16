// サンセット・サーキットの Unity 版をページに組み込む。three.js 版(engine.ts)と同じ Handle を返すので、
// 画面(client.tsx)はどちらの版でも同じように扱える。
// 入力(キーボード・指・ゲームパッド)はページで読み、まとめて Unity に送る。ミニマップもページで描く。
import { edges, readPad } from "../components/pad";
import { loadUnityGame, type UnityMsg } from "../components/unity";
import type { QualityPref } from "../components/quality";
import type { GfxInfo } from "../components/gfx";
import type { UnityBuild } from "../unity/builds";
import { track } from "./track";
import type { CamMode, Handle, Hud, Input, Phase } from "./engine";

const COLORS = ["#c2410c", "#2563eb", "#16a34a", "#9333ea"];

export function createUnityRace(
  container: HTMLElement,
  mini: HTMLCanvasElement | null,
  onHud: (h: Hud) => void,
  build: UnityBuild,
  opts: { quality: QualityPref; muted: boolean; onInfo?: (i: GfxInfo) => void; onProgress?: (p: number) => void; onError?: () => void; onReady?: () => void },
): Handle {
  const input: Input = { up: false, down: false, left: false, right: false, drift: false, boost: false, steer: 0, gas: 0, brake: 0 };
  let autoAccel = false;
  let padOn = false;
  let phase: Phase = "ready";
  let view: CamMode = "chase";
  let xs: number[] = [], zs: number[] = [];
  const edge = edges();

  const game = loadUnityGame(container, build, {
    quality: opts.quality,
    initExtra: opts.muted ? "1" : "0",
    onInfo: opts.onInfo,
    onProgress: opts.onProgress,
    onError: opts.onError,
    onMsg: (m: UnityMsg) => {
      if (m.t === "ready") opts.onReady?.();
      else if (m.t === "view") view = m.view as CamMode;
      else if (m.t === "hud") {
        phase = m.phase as Phase;
        xs = (m.xs as number[]) ?? []; zs = (m.zs as number[]) ?? [];
        onHud({
          phase, count: Number(m.count), lap: Number(m.lap), pos: Number(m.pos), cars: Number(m.cars), time: Number(m.time),
          speed: Number(m.speed), boost: Number(m.boost), boosting: !!m.boosting, drifting: !!m.drifting,
          lastLap: m.lastLap as number | null, bestLap: m.bestLap as number | null, wrong: !!m.wrong,
          place: Number(m.place), total: Number(m.total), turbo: !!m.turbo, driftReady: !!m.driftReady, pad: padOn,
        });
      }
    },
  });

  // ミニマップ(コースの形はサイトの track.ts と Unity の Track.cs で同じ)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of track.samples) { minX = Math.min(minX, s.p[0]); maxX = Math.max(maxX, s.p[0]); minZ = Math.min(minZ, s.p[2]); maxZ = Math.max(maxZ, s.p[2]); }
  const drawMini = () => {
    const g = mini?.getContext("2d");
    if (!mini || !g) return;
    const W = mini.width, H = mini.height, pad = 10;
    const k = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
    const ox = (W - (maxX - minX) * k) / 2, oz = (H - (maxZ - minZ) * k) / 2;
    const X = (x: number) => ox + (x - minX) * k, Z = (z: number) => oz + (z - minZ) * k;
    g.clearRect(0, 0, W, H);
    g.lineJoin = "round";
    g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 7;
    g.beginPath();
    track.samples.forEach((s, i) => (i ? g.lineTo(X(s.p[0]), Z(s.p[2])) : g.moveTo(X(s.p[0]), Z(s.p[2]))));
    g.closePath(); g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 3; g.stroke();
    for (let i = xs.length - 1; i >= 0; i--) {
      g.fillStyle = COLORS[i % COLORS.length];
      g.beginPath(); g.arc(X(xs[i]), Z(zs[i]), i === 0 ? 5 : 3.5, 0, Math.PI * 2); g.fill();
      if (i === 0) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); }
    }
  };

  const start = () => game.send("start");
  const cycleView = (): CamMode => {
    const order: CamMode[] = ["chase", "far", "hood"];
    view = order[(order.indexOf(view) + 1) % order.length];
    game.send("view");
    return view;
  };

  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const curve = (x: number) => Math.sign(x) * (0.4 * Math.abs(x) + 0.6 * x * x);
  let kbSteer = 0, last = performance.now(), raf = 0, miniT = 0, sendT = 0, sent = "";
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 1 / 15);
    last = now;
    // 入力の組み立ては three.js 版と同じ(キーボードは押した長さで少しずつ切れ、離すとすばやく戻る)
    const pad = readPad();
    padOn = !!pad;
    const kb = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const rate = kb === 0 || (kbSteer !== 0 && Math.sign(kb) !== Math.sign(kbSteer)) ? 8 : 3.4;
    kbSteer += clamp(kb - kbSteer, -rate * dt, rate * dt);
    const padSteer = pad ? curve(pad.lx) + (pad.right ? 1 : 0) - (pad.left ? 1 : 0) : 0;
    const steer = clamp(kbSteer + input.steer + padSteer, -1, 1);
    const brake = Math.max(input.down ? 1 : 0, input.brake, pad ? pad.lt : 0, pad?.down ? 1 : 0);
    const gas = Math.max(input.up ? 1 : 0, input.gas, pad ? pad.rt : 0, pad?.up ? 1 : 0, autoAccel && brake < 0.1 ? 1 : 0);
    const drift = input.drift || !!pad?.a || !!pad?.rb;
    const boost = input.boost || !!pad?.b || !!pad?.x || !!pad?.lb;
    if (pad) {
      if (edge("start", pad.start) && (phase === "ready" || phase === "finish")) start();
      if (edge("view", pad.y)) cycleView();
    }
    const cmd = `in|${gas.toFixed(3)}|${brake.toFixed(3)}|${steer.toFixed(3)}|${drift ? 1 : 0}|${boost ? 1 : 0}`;
    // 変わったときと、念のため 0.2 秒ごとに送る(読み込みが終わる前の入力は捨てられるため)
    sendT -= dt;
    if (cmd !== sent || sendT <= 0) { sent = cmd; sendT = 0.2; game.send(cmd); }
    miniT -= dt;
    if (miniT <= 0) { miniT = 0.05; drawMini(); }
  };
  raf = requestAnimationFrame(loop);

  return {
    input,
    start,
    setMuted: (m) => game.send(`mute|${m ? 1 : 0}`),
    setAutoAccel: (a) => { autoAccel = a; },
    setQuality: (q) => game.setQuality(q),
    cycleView,
    dispose: () => { cancelAnimationFrame(raf); game.dispose(); },
  };
}
