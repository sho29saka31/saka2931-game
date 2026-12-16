// Unity(WebGL)で作ったゲームをページに読み込む共通の部品。three.js は使わない。
// ゲームとのやりとり:
//   ページ → ゲーム: send("名前|値|値...")(Unity の Bridge.Cmd に届く)
//   ゲーム → ページ: window.__s29unity(JSON 文字列)(unity/Assets/Plugins/WebGL/S29Bridge.jslib)
import { QUALITIES, type Quality, type QualityPref } from "./quality";
import type { GfxInfo } from "./gfx";
import type { UnityBuild } from "../unity/builds";

type UnityInstance = {
  SendMessage: (obj: string, method: string, arg?: string | number) => void;
  Quit: () => Promise<void>;
  Module: { devicePixelRatio?: number };
};
type CreateUnityInstance = (
  canvas: HTMLCanvasElement,
  config: Record<string, unknown>,
  onProgress?: (p: number) => void,
) => Promise<UnityInstance>;

export type UnityMsg = { t: string; [k: string]: unknown };

/** 画質ごとの解像度の上限(three.js 版の PRESETS.ratio と同じ)。 */
const RATIO: Record<Quality, number> = { low: 1, mid: 1.5, high: 2, ultra: 3 };

function startLevel(): Quality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const cores = navigator.hardwareConcurrency || 4;
  if (cores <= 4) return "mid";
  return coarse && cores < 8 ? "mid" : "high";
}

let listener: ((m: UnityMsg) => void) | null = null;
const scripts = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  let p = scripts.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { scripts.delete(src); reject(new Error("loader")); };
      document.head.appendChild(s);
    });
    scripts.set(src, p);
  }
  return p;
}

export type UnityGame = {
  /** ゲームを描く canvas(マウスや指の操作を受け取るのに使う)。 */
  canvas: HTMLCanvasElement;
  /** ゲームへ命令を送る(読み込み前に送った命令は、読み込み後に順に送る)。 */
  send: (cmd: string) => void;
  setQuality: (q: QualityPref) => void;
  dispose: () => void;
};

export type UnityOptions = {
  quality: QualityPref;
  /** init 命令の残り(画質の後ろ)。例: "0"(音を出す)や "0|1" */
  initExtra: string;
  onMsg: (m: UnityMsg) => void;
  onInfo?: (i: GfxInfo) => void;
  onProgress?: (p: number) => void;
  onError?: () => void;
};

/**
 * container の中に canvas を作り、Unity のゲームを読み込む。
 * 「自動」画質のときは、ゲームが知らせるフレームレートで解像度と画質を上げ下げする(three.js 版と同じ考え方)。
 */
export function loadUnityGame(container: HTMLElement, build: UnityBuild, opts: UnityOptions): UnityGame {
  const canvas = document.createElement("canvas");
  // Unity 6.7 の読み込み(loader)は canvas を「#id」で探すため、id が必要
  canvas.id = "unity-canvas";
  canvas.className = "absolute inset-0 h-full w-full outline-none";
  canvas.tabIndex = -1;
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  container.appendChild(canvas);

  let inst: UnityInstance | null = null;
  let disposed = false;
  let ready = false;
  const queue: string[] = [];
  let pref: QualityPref = opts.quality;
  let level: Quality = pref === "auto" ? startLevel() : pref;
  let scale = 1, good = 0;
  let booted = false, initSent = false;

  const raw = (cmd: string) => { try { inst?.SendMessage("Bridge", "Cmd", cmd); } catch { /* 終了中 */ } };
  const send = (cmd: string) => { if (ready) raw(cmd); else if (!cmd.startsWith("in|") && !cmd.startsWith("look|")) queue.push(cmd); };
  const applyRatio = () => {
    if (inst) inst.Module.devicePixelRatio = Math.min(window.devicePixelRatio || 1, RATIO[level]) * scale;
  };
  // ゲームが起動を知らせたあと、最初の命令(画質・音など)を1度だけ送る。
  // 起動の知らせは、読み込みの完了(inst が決まる)より先に来ることがある
  const sendInit = () => {
    if (!booted || !inst || initSent) return;
    initSent = true;
    raw(`init|${level}|${opts.initExtra}`);
  };
  const setLevel = (q: Quality) => { level = q; applyRatio(); if (ready) raw(`quality|${q}`); };

  const handle = (m: UnityMsg) => {
    if (m.t === "boot") {
      booted = true;
      sendInit();
      return;
    }
    if (m.t === "ready") {
      ready = true;
      for (const c of queue.splice(0)) raw(c);
    }
    if (m.t === "fps") {
      const fps = Number(m.fps) || 0;
      if (pref === "auto") {
        if (fps < 45) {
          good = 0;
          if (scale > 0.65) { scale = Math.max(0.65, scale - 0.15); applyRatio(); }
          else {
            const i = QUALITIES.indexOf(level);
            if (i > 0) { scale = 0.85; setLevel(QUALITIES[i - 1]); }
          }
        } else if (fps > 56 && scale < 1) {
          if (++good >= 3) { good = 0; scale = Math.min(1, scale + 0.1); applyRatio(); }
        }
      }
      opts.onInfo?.({ fps, level, scale, pref });
      return;
    }
    opts.onMsg(m);
  };

  listener = handle;
  (window as unknown as { __s29unity?: (s: string) => void }).__s29unity = (s: string) => {
    let m: UnityMsg;
    try { m = JSON.parse(s) as UnityMsg; } catch { return; }
    listener?.(m);
  };

  loadScript(build.loader)
    .then(() => {
      if (disposed) return;
      const create = (window as unknown as { createUnityInstance?: CreateUnityInstance }).createUnityInstance;
      if (!create) throw new Error("createUnityInstance");
      return create(canvas, {
        dataUrl: build.data,
        frameworkUrl: build.framework,
        codeUrl: build.code,
        streamingAssetsUrl: "StreamingAssets",
        companyName: "saka2931",
        productName: build.name,
        productVersion: build.version,
        devicePixelRatio: Math.min(window.devicePixelRatio || 1, RATIO[level]),
        matchWebGLToCanvasSize: true,
        showBanner: () => {},
      }, (p) => opts.onProgress?.(p)).then((i) => {
        if (disposed) { i.Quit().catch(() => {}); return; }
        inst = i;
        applyRatio();
        sendInit();
      });
    })
    .catch(() => { if (!disposed) opts.onError?.(); });

  return {
    canvas,
    send,
    setQuality: (q) => {
      pref = q;
      scale = 1; good = 0;
      setLevel(q === "auto" ? level : q);
    },
    dispose: () => {
      disposed = true;
      if (listener === handle) listener = null;
      const i = inst;
      inst = null;
      const done = () => canvas.remove();
      if (i) i.Quit().then(done, done);
      else done();
    },
  };
}
