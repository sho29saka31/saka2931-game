// すなの大地の Unity 版をページに組み込む。three.js 版(engine.ts)と同じ Handle を返す。
// 地形・掘る/盛る・流れ・ブロック・生き物・畑・案内のしくみは C#(Scripts/Sands)に同じ計算で移してあり、
// ページは入力(キーボード・指・マウス・ゲームパッド)を読んで送り、HUD と保存を受け取り、ミニマップを描く。
import { edges, readPad } from "../components/pad";
import { loadUnityGame, type UnityMsg } from "../components/unity";
import type { QualityPref } from "../components/quality";
import type { GfxInfo } from "../components/gfx";
import type { UnityBuild } from "../unity/builds";
import { SIZE, SPAWN } from "./terrain";
import type { Held } from "./blocks";
import type { Handle, Hud, Input, Play, Save } from "./engine";
import { packStart } from "./unity-pack";

const SLOTS = 9;
const SIZE_COUNT = 3;

type HudExtra = Hud & {
  px?: number; pz?: number; yaw?: number;
  mobs?: [number, number, number][]; opens?: [number, number][]; hints?: [number, number][]; gt?: [number, number] | null;
  hurt?: number;
};

export function createUnitySands(
  container: HTMLElement,
  mini: HTMLCanvasElement | null,
  onHud: (h: Hud) => void,
  onSave: (s: Save) => void,
  build: UnityBuild,
  opts: {
    quality: QualityPref; muted: boolean;
    onInfo?: (i: GfxInfo) => void; onPadStart?: () => void; onPadMenu?: () => void; onLock?: (locked: boolean) => void;
    onProgress?: (p: number) => void; onError?: () => void; onReady?: () => void;
  },
): Handle {
  const input: Input = { mx: 0, mz: 0, run: false, jump: false, dig: false, pile: false, sneak: false };
  let started = false, dead = false, menuOpen = false;
  let hud: HudExtra | null = null;
  let slot = 0, size = 1;
  let mapImg: HTMLCanvasElement | null = null;
  const edge = edges();

  const game = loadUnityGame(container, build, {
    quality: opts.quality,
    initExtra: `${opts.muted ? 1 : 0}`,
    onInfo: opts.onInfo,
    onProgress: opts.onProgress,
    onError: opts.onError,
    onMsg: (m: UnityMsg) => {
      if (m.t === "ready") opts.onReady?.();
      else if (m.t === "save") onSave(m as unknown as Save);
      else if (m.t === "map") {
        const n = Number(m.n) || 0;
        try {
          const bin = atob(String(m.d));
          const c = document.createElement("canvas");
          c.width = c.height = n;
          const g = c.getContext("2d");
          if (g) {
            const img = g.createImageData(n, n);
            for (let i = 0; i < n * n; i++) {
              img.data[i * 4] = bin.charCodeAt(i * 3);
              img.data[i * 4 + 1] = bin.charCodeAt(i * 3 + 1);
              img.data[i * 4 + 2] = bin.charCodeAt(i * 3 + 2);
              img.data[i * 4 + 3] = 255;
            }
            g.putImageData(img, 0, 0);
            mapImg = c;
          }
        } catch { /* 下絵が作れなくてもミニマップの印は出る */ }
      } else if (m.t === "hud") {
        hud = m as unknown as HudExtra;
        started = !!hud.started;
        dead = !!hud.dead;
        slot = hud.slot;
        size = hud.size;
        onHud(hud);
      }
    },
  });
  const cv = game.canvas;

  let clock = 0;
  const drawMini = () => {
    const g = mini?.getContext("2d");
    if (!mini || !g || !hud) return;
    const W = mini.width;
    const px = hud.px ?? SPAWN[0], pz = hud.pz ?? SPAWN[1], yaw = hud.yaw ?? 0;
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = "#c9a46a"; g.fillRect(0, 0, W, W);
    const R = 64, k = W / (R * 2);
    if (mapImg) {
      const s = mapImg.width / SIZE;
      g.imageSmoothingEnabled = true;
      g.drawImage(mapImg, (px - R + SIZE / 2) * s, (pz - R + SIZE / 2) * s, R * 2 * s, R * 2 * s, 0, 0, W, W);
    }
    // キャンプ
    const cx = (SPAWN[0] - px) * k + W / 2, cz = (SPAWN[1] - pz) * k + W / 2;
    g.fillStyle = "#c2410c"; g.fillRect(cx - 3, cz - 3, 6, 6);
    // 掘り出したけれど拾っていないお宝
    for (const o of hud.opens ?? []) {
      const x = (o[0] - px) * k + W / 2, z = (o[1] - pz) * k + W / 2;
      g.fillStyle = "#ffe27a"; g.beginPath(); g.arc(x, z, 3, 0, Math.PI * 2); g.fill();
    }
    const ring = (tx: number, tz: number, col: string, lw: number, r: number) => {
      let x = (tx - px) * k, z = (tz - pz) * k;
      const d = Math.hypot(x, z), lim = W / 2 - 8;
      if (d > lim) { x *= lim / d; z *= lim / d; }
      g.strokeStyle = col; g.lineWidth = lw;
      g.beginPath(); g.arc(x + W / 2, z + W / 2, r, 0, Math.PI * 2); g.stroke();
    };
    // 星読みに教わったお宝のありか
    for (const o of hud.hints ?? []) ring(o[0], o[1], "#d9a8ff", 2, 5 + Math.sin(clock * 4) * 1.2);
    // 「やること」の目的地
    if (hud.gt) ring(hud.gt[0], hud.gt[1], "#ffd23f", 2.5, 5.5 + Math.sin(clock * 5) * 1.3);
    // 生き物(0 かげ、3 集落の人、ほかは動物)
    for (const c of hud.mobs ?? []) {
      const x = (c[0] - px) * k + W / 2, z = (c[1] - pz) * k + W / 2;
      if (x < 0 || z < 0 || x > W || z > W) continue;
      g.fillStyle = c[2] === 0 ? "#ff4d4d" : c[2] === 3 ? "#7fc8ff" : "#fff6e0";
      g.beginPath(); g.arc(x, z, c[2] === 0 ? 2.6 : 2, 0, Math.PI * 2); g.fill();
    }
    g.translate(W / 2, W / 2);
    g.rotate(-yaw + Math.PI);
    g.fillStyle = "#0f766e"; g.strokeStyle = "#fff"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2.5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();
    g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 2;
    g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#fff"; g.font = "bold 10px sans-serif"; g.textAlign = "center"; g.fillText("N", W / 2, 12);
  };

  // 視点の操作。パソコンは画面をクリックするとマウスがそのまま視点になる(Esc で解除)
  let lookX = 0, lookY = 0;
  const look = (dx: number, dy: number) => { lookX += dx; lookY += dy; };
  const drags = new Map<number, { x: number; y: number }>();
  const locked = () => document.pointerLockElement === cv;
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.pointerType === "mouse" && started && !menuOpen && !dead && !locked()) {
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
    clock += dt;
    const pad = readPad();
    let mx = input.mx, mz = input.mz, run = input.run, jump = input.jump, dig = input.dig, pile = input.pile, sneak = input.sneak;
    if (pad) {
      if (Math.abs(pad.lx) + Math.abs(pad.ly) > 0) { mx = pad.lx; mz = -pad.ly; }
      if (pad.left || pad.right || pad.up || pad.down) { mx = (pad.right ? 1 : 0) - (pad.left ? 1 : 0); mz = (pad.up ? 1 : 0) - (pad.down ? 1 : 0); }
      run = run || pad.b || Math.hypot(pad.lx, pad.ly) > 0.95;
      jump = jump || pad.a;
      dig = dig || pad.rt > 0.3;
      pile = pile || pad.lt > 0.3;
      if (edge("size", pad.x)) { size = (size + 1) % SIZE_COUNT; game.send(`size|${size}`); }
      if (edge("rb", pad.rb)) { slot = (slot + 1) % SLOTS; game.send(`slot|${slot}`); }
      if (edge("lb", pad.lb)) { slot = (slot + SLOTS - 1) % SLOTS; game.send(`slot|${slot}`); }
      if (edge("menu", pad.y) && started) opts.onPadMenu?.();
      if (pad.rx || pad.ry) look(-pad.rx * 240 * dt, pad.ry * 150 * dt);
      if (edge("start", pad.start || pad.a) && !started) opts.onPadStart?.();
      if (edge("eat", pad.start) && started && !dead) game.send("eat");
      if (edge("rsp", pad.a) && dead) game.send("respawn");
    }
    if (dead) { mx = 0; mz = 0; run = false; jump = false; dig = false; pile = false; }
    const cmd = `in|${mx.toFixed(3)}|${mz.toFixed(3)}|${run ? 1 : 0}|${jump ? 1 : 0}|${dig ? 1 : 0}|${pile ? 1 : 0}|${sneak ? 1 : 0}`;
    sendT -= dt;
    if (cmd !== sent || sendT <= 0) { sent = cmd; sendT = 0.2; game.send(cmd); }
    if (lookX || lookY) { game.send(`look|${lookX.toFixed(2)}|${lookY.toFixed(2)}`); lookX = 0; lookY = 0; }
    miniT -= dt;
    if (miniT <= 0 && started) { miniT = 0.08; drawMini(); }
  };
  raf = requestAnimationFrame(loop);

  return {
    input,
    start: (sv, play = "survival") => game.send(packStart(sv, play)),
    eat: () => game.send("eat"),
    trade: (i) => game.send(`trade|${i}`),
    closeTrade: () => game.send("closeTrade"),
    respawn: () => game.send("respawn"),
    assign: (it: Held) => game.send(`assign|${it}`),
    skipGuide: () => game.send("skipGuide"),
    look,
    setSize: (i) => { size = Math.max(0, Math.min(SIZE_COUNT - 1, i)); game.send(`size|${size}`); },
    cycleSize: () => { size = (size + 1) % SIZE_COUNT; game.send(`size|${size}`); },
    setSlot: (i) => { slot = ((i % SLOTS) + SLOTS) % SLOTS; game.send(`slot|${slot}`); },
    cycleSlot: (d) => { slot = (((slot + d) % SLOTS) + SLOTS) % SLOTS; game.send(`slot|${slot}`); },
    craft: (i) => { game.send(`craft|${i}`); return true; },
    toggleView: () => game.send(`view|${hud?.fp ? 0 : 1}`),
    setView: (fp) => game.send(`view|${fp ? 1 : 0}`),
    setLook: (speed, invert) => game.send(`lookCfg|${speed}|${invert ? 1 : 0}`),
    menu: (open) => { menuOpen = open; game.send(`menu|${open ? 1 : 0}`); },
    setMuted: (m) => game.send(`mute|${m ? 1 : 0}`),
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
