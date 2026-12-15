// ひかりの島の Unity 版をページに組み込む。three.js 版(engine.ts)と同じ Handle を返す。
// 入力(キーボード・指・マウス・ゲームパッド)はページで読んで Unity に送り、ミニマップはページで描く。
// 島の地形と光のかけらの場所は、world.ts と Unity の IslandWorld.cs で同じ計算をしているので一致する。
import { edges, readPad } from "../components/pad";
import { loadUnityGame, type UnityMsg } from "../components/unity";
import type { QualityPref } from "../components/quality";
import type { GfxInfo } from "../components/gfx";
import type { UnityBuild } from "../unity/builds";
import { buildHeights, buildWorld, sampleHeights, SIZE, WATER } from "./world";
import type { Handle, Hud, Input, Save } from "./engine";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function createUnityIsland(
  container: HTMLElement,
  mini: HTMLCanvasElement | null,
  onHud: (h: Hud) => void,
  onSave: (s: Save) => void,
  build: UnityBuild,
  opts: {
    quality: QualityPref; muted: boolean; hint: boolean;
    onInfo?: (i: GfxInfo) => void; onPadStart?: () => void; onLock?: (locked: boolean) => void;
    onProgress?: (p: number) => void; onError?: () => void; onReady?: () => void;
  },
): Handle {
  const heights = buildHeights();
  const crystals = buildWorld().crystals;
  const input: Input = { mx: 0, mz: 0, run: false, jump: false };
  let started = false;
  let px = 0, pz = 0, yaw = 0;
  let got = new Set<number>();
  const edge = edges();

  const game = loadUnityGame(container, build, {
    quality: opts.quality,
    initExtra: `${opts.muted ? 1 : 0}|${opts.hint ? 1 : 0}`,
    onInfo: opts.onInfo,
    onProgress: opts.onProgress,
    onError: opts.onError,
    onMsg: (m: UnityMsg) => {
      if (m.t === "ready") opts.onReady?.();
      else if (m.t === "save") onSave({ found: (m.found as number[]) ?? [], time: Number(m.time) || 0 });
      else if (m.t === "hud") {
        started = !!m.started;
        px = Number(m.px) || 0; pz = Number(m.pz) || 0; yaw = Number(m.yaw) || 0;
        got = new Set((m.got as number[]) ?? []);
        onHud({
          started, found: Number(m.found), total: Number(m.total), time: Number(m.time),
          clock: String(m.clock), part: String(m.part), hint: (m.hint as Hud["hint"]) ?? null,
          toast: (m.toast as string | null) ?? null, done: !!m.done, swimming: !!m.swimming, gliding: !!m.gliding,
        });
      }
    },
  });
  const cv = game.canvas;

  // ミニマップの下絵(three.js 版と同じ色分け)
  const mapImg = document.createElement("canvas");
  mapImg.width = mapImg.height = 200;
  {
    const g = mapImg.getContext("2d");
    if (g) {
      const img = g.createImageData(200, 200);
      for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++) {
        const x = -SIZE / 2 + (i / 200) * SIZE, z = -SIZE / 2 + (j / 200) * SIZE;
        const hh = sampleHeights(heights, x, z);
        let c: [number, number, number];
        if (hh < WATER) { const d = clamp(-hh / 12, 0, 1); c = [lerp(90, 40, d), lerp(170, 110, d), lerp(205, 170, d)]; }
        else if (hh < 2.2) c = [226, 207, 156];
        else if (hh > 38) c = [150, 145, 140];
        else { const k = hh / 38; c = [lerp(110, 70, k), lerp(160, 110, k), lerp(80, 60, k)]; }
        const o = (j * 200 + i) * 4;
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 230;
      }
      g.putImageData(img, 0, 0);
    }
  }
  const drawMini = () => {
    const g = mini?.getContext("2d");
    if (!mini || !g) return;
    const W = mini.width;
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = "#3a78a8"; g.fillRect(0, 0, W, W);
    const R = 120, k = W / (R * 2);
    const sx = ((px - R + SIZE / 2) / SIZE) * 200, sz = ((pz - R + SIZE / 2) / SIZE) * 200, ss = ((R * 2) / SIZE) * 200;
    g.drawImage(mapImg, sx, sz, ss, ss, 0, 0, W, W);
    for (const c of crystals) {
      if (got.has(c.id)) continue;
      const x = (c.x - px) * k + W / 2, z = (c.z - pz) * k + W / 2;
      if (x < 0 || z < 0 || x > W || z > W) continue;
      g.fillStyle = "#7fe3ff"; g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 1;
      g.beginPath(); g.arc(x, z, 3.2, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.translate(W / 2, W / 2);
    g.rotate(-yaw + Math.PI);
    g.fillStyle = "#c2410c"; g.strokeStyle = "#fff"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2.5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();
    g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 2;
    g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#fff"; g.font = "bold 10px sans-serif"; g.textAlign = "center"; g.fillText("N", W / 2, 12);
  };

  // 視点の操作(three.js 版と同じ量で回す)。パソコンは画面をクリックするとマウスがそのまま視点になる(Esc で解除)
  let lookX = 0, lookY = 0;
  const look = (dx: number, dy: number) => { lookX += dx; lookY += dy; };
  const drags = new Map<number, { x: number; y: number }>();
  const locked = () => document.pointerLockElement === cv;
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.pointerType === "mouse" && started && !locked()) {
      try { const r = cv.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } catch { /* 使えない環境ではドラッグで操作 */ }
    }
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { cv.setPointerCapture(e.pointerId); } catch { /* 無視 */ }
  };
  const onLockMove = (e: MouseEvent) => { if (locked()) look(-e.movementX * 0.28, e.movementY * 0.28); };
  const onLockChange = () => { const l = locked(); game.send(`lock|${l ? 1 : 0}`); opts.onLock?.(l); };
  const onMove = (e: PointerEvent) => {
    const d = drags.get(e.pointerId);
    if (!d || (e.pointerType === "mouse" && locked())) return;
    const k = e.pointerType === "mouse" ? 0.005 : 0.007;
    look(-(e.clientX - d.x) * k * 100, (e.clientY - d.y) * k * 100);
    d.x = e.clientX; d.y = e.clientY;
  };
  const onUp = (e: PointerEvent) => { drags.delete(e.pointerId); };
  const onWheel = (e: WheelEvent) => { e.preventDefault(); game.send(`zoom|${Math.sign(e.deltaY)}`); };
  document.addEventListener("mousemove", onLockMove);
  document.addEventListener("pointerlockchange", onLockChange);
  cv.addEventListener("pointerdown", onDown);
  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerup", onUp);
  cv.addEventListener("pointercancel", onUp);
  cv.addEventListener("wheel", onWheel, { passive: false });
  cv.style.touchAction = "none";

  let last = performance.now(), raf = 0, miniT = 0, sendT = 0, sent = "";
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    const pad = readPad();
    let mx = input.mx, mz = input.mz, run = input.run, jump = input.jump;
    if (pad) {
      if (Math.abs(pad.lx) + Math.abs(pad.ly) > 0) { mx = pad.lx; mz = -pad.ly; }
      if (pad.left || pad.right || pad.up || pad.down) { mx = (pad.right ? 1 : 0) - (pad.left ? 1 : 0); mz = (pad.up ? 1 : 0) - (pad.down ? 1 : 0); }
      run = run || pad.b || pad.rt > 0.3 || Math.hypot(pad.lx, pad.ly) > 0.92;
      jump = jump || pad.a;
      if (pad.rx || pad.ry) look(-pad.rx * 240 * dt, pad.ry * 150 * dt);
      if (edge("start", pad.start || pad.a) && !started) opts.onPadStart?.();
    }
    const cmd = `in|${mx.toFixed(3)}|${mz.toFixed(3)}|${run ? 1 : 0}|${jump ? 1 : 0}`;
    sendT -= dt;
    if (cmd !== sent || sendT <= 0) { sent = cmd; sendT = 0.2; game.send(cmd); }
    // 視点の動きは 1 フレーム分まとめて送る
    if (lookX || lookY) { game.send(`look|${lookX.toFixed(2)}|${lookY.toFixed(2)}`); lookX = 0; lookY = 0; }
    miniT -= dt;
    if (miniT <= 0 && started) { miniT = 0.08; drawMini(); }
  };
  raf = requestAnimationFrame(loop);

  return {
    input,
    start: (sv) => game.send(`start|${(sv?.found ?? []).join(",")}|${sv?.time ?? 0}`),
    look,
    setMuted: (m) => game.send(`mute|${m ? 1 : 0}`),
    setHint: (h) => game.send(`hint|${h ? 1 : 0}`),
    setQuality: (q) => game.setQuality(q),
    dispose: () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointercancel", onUp);
      cv.removeEventListener("wheel", onWheel);
      document.removeEventListener("mousemove", onLockMove);
      document.removeEventListener("pointerlockchange", onLockChange);
      if (locked()) document.exitPointerLock();
      game.dispose();
    },
  };
}
