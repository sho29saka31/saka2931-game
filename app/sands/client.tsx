"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { hasWebGL, HoldButton, Stage3D, useIsTouch } from "../components/Stage3D";
import { useBest } from "../components/useBest";
import { FpsBadge, QualityMenu } from "../components/QualityMenu";
import { TouchStick } from "../components/TouchPad";
import { loadQuality } from "../components/quality";
import type { GfxInfo } from "../components/gfx";
import { DEFS } from "./treasures";
import type { Handle, Hud, Save } from "./engine";

const SAVE_KEY = "sands-save";
const TOTAL = DEFS.length;
const SIZE_NAME = ["小", "中", "大"];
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
function writeSave(s: Save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); }
  catch {
    // 容量が足りないときは、地形を除いて保存する
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...s, terrain: undefined })); } catch { /* あきらめる */ }
  }
}

const KEY_DIR: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const KEYS = new Set([...Object.keys(KEY_DIR), "Space", "ShiftLeft", "ShiftRight", "KeyF", "KeyG", "KeyQ", "KeyE", "Digit1", "Digit2", "Digit3", "KeyR"]);

export default function Client() {
  const mount = useRef<HTMLDivElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const handle = useRef<Handle | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "nogl" | "error">("loading");
  const [muted, setMuted] = useState(false);
  const [saved, setSaved] = useState<Save | null>(null);
  const [best, submitBest] = useBest("sands-best", true);
  const touch = useIsTouch();
  const submitted = useRef(false);
  const [info, setInfo] = useState<GfxInfo | null>(null);
  const [showFps, setShowFps] = useState(false);
  const [locked, setLocked] = useState(false);
  const [book, setBook] = useState(false);
  const padStart = useRef<() => void>(() => {});

  useEffect(() => {
    setMuted(localStorage.getItem("sands-muted") === "1");
    setSaved(loadSave());
    setShowFps(localStorage.getItem("game3d-fps") === "1");
  }, []);

  useEffect(() => {
    if (!hasWebGL()) { setState("nogl"); return; }
    let alive = true;
    import("./engine").then(({ createSands }) => {
      if (!alive || !mount.current) return;
      handle.current = createSands(mount.current, mini.current, setHud, writeSave, {
        quality: loadQuality(),
        muted: localStorage.getItem("sands-muted") === "1",
        onInfo: setInfo,
        onPadStart: () => padStart.current(),
        onLock: setLocked,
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
      h.input.dig = held.has("KeyF");
      h.input.pile = held.has("KeyG");
    };
    const down = (e: KeyboardEvent) => {
      const h = handle.current;
      if (!h || !hud?.started || !KEYS.has(e.code)) return;
      if (e.target instanceof HTMLElement && ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
      e.preventDefault();
      if (e.code === "KeyQ") h.look(-14, 0);
      if (e.code === "KeyE") h.look(14, 0);
      if (e.code === "Digit1") h.setSize(0);
      if (e.code === "Digit2") h.setSize(1);
      if (e.code === "Digit3") h.setSize(2);
      if (e.code === "KeyR" && !e.repeat) h.cycleSize();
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
    submitted.current = !!s && s.found.length >= TOTAL;
    handle.current?.start(s);
    setSaved(s);
  }, []);
  padStart.current = () => { const s = loadSave(); start(!(s && s.found.length > 0)); };

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    localStorage.setItem("sands-muted", m ? "1" : "0");
    handle.current?.setMuted(m);
  };
  const move = (x: number, y: number) => { const h = handle.current; if (h) { h.input.mx = x; h.input.mz = -y; h.input.run = Math.hypot(x, y) > 0.9; } };
  const set = (k: "jump" | "dig" | "pile") => (d: boolean) => { if (handle.current) handle.current.input[k] = d; };
  const playing = hud?.started;
  const hasSave = !!saved && (saved.found.length > 0 || !!saved.terrain);
  const sig = hud?.signal ?? 0;

  return (
    <div>
      <Stage3D label="すなの大地のゲーム画面">
        {(full) => (
          <>
            <div ref={mount} className="absolute inset-0" />
            {state === "loading" && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/80">砂の大地をつくっています…</div>}
            {state === "nogl" && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white">このブラウザでは3D表示(WebGL)が使えないため、遊べません。</div>}
            {state === "error" && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white">読み込みに失敗しました。ページを再読み込みしてください。</div>}

            <canvas ref={mini} width={150} height={150} className={`pointer-events-none absolute left-2 top-2 ${playing ? "" : "hidden"} ${full ? "w-[150px]" : "w-[96px] sm:w-[130px]"}`} aria-hidden />
            {hud && playing && (
              <>
                {/* 画面の真ん中の照準 */}
                <div className="pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 shadow" />
                <div className="pointer-events-none absolute right-2 top-11 text-right text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                  <div className="text-xl font-bold leading-none sm:text-2xl">
                    <span className="text-amber-200">★</span> {hud.found}<span className="text-sm">/{hud.total}</span>
                  </div>
                  <div className="mt-1 font-mono text-xs sm:text-sm">{fmt(hud.time)}</div>
                  <div className="text-[10px] text-white/85 sm:text-xs">時刻 {hud.clock}({hud.part})</div>
                </div>

                {/* 探知機とバッグ */}
                <div className={`pointer-events-none absolute left-2 rounded-lg bg-black/40 px-2.5 py-2 text-white ${full ? "top-[164px]" : "top-[108px] sm:top-[142px]"}`}>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span>探知機</span>
                    <div className="flex items-end gap-[2px]" aria-label={`反応 ${Math.round(sig * 100)}%`}>
                      {[0, 1, 2, 3, 4].map((i) => (
                        <div key={i} className={`w-1.5 rounded-sm ${sig > i * 0.2 + 0.02 ? (sig > 0.7 ? "bg-amber-300" : "bg-lime-300") : "bg-white/25"}`} style={{ height: 5 + i * 3 }} />
                      ))}
                    </div>
                  </div>
                  <div className="mt-1.5 text-[11px]">バッグ {hud.bag.toFixed(1)}/{hud.cap}㎥</div>
                  <div className="mt-0.5 h-1.5 w-24 overflow-hidden rounded bg-white/25">
                    <div className={`h-full ${hud.bag >= hud.cap - 0.05 ? "bg-orange-400" : "bg-teal-300"}`} style={{ width: `${Math.min(100, (hud.bag / hud.cap) * 100)}%` }} />
                  </div>
                  <div className="mt-1 text-[10px] text-white/85">シャベル Lv{hud.level + 1}・はば {SIZE_NAME[hud.size]}</div>
                  {hud.aim && <div className="text-[10px] text-white/85">{hud.aim.mat}{hud.aim.depth > 0 ? `・${hud.aim.depth}m 掘った` : ""}</div>}
                </div>

                {hud.toast && (
                  <div className="pointer-events-none absolute inset-x-0 top-[22%] px-4 text-center text-base font-bold text-amber-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] sm:text-xl">{hud.toast}</div>
                )}
                {hud.swimming && <div className="pointer-events-none absolute inset-x-0 bottom-24 text-center text-xs text-white/80">泳いでいます(ジャンプで上がる)</div>}
                {!touch && !locked && !hud.done && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-10 text-center text-[11px] text-white/75">画面をクリックするとマウスで視点を動かせます。左クリックで掘る、右クリックで盛る(Esc で解除)</div>
                )}
                {hud.done && !hud.toast && (
                  <div className="absolute inset-x-0 top-1/4 flex flex-col items-center gap-2 text-center text-white">
                    <div className="rounded-xl bg-black/45 px-5 py-3">
                      <div className="text-lg font-bold">すべてのお宝を掘り出しました</div>
                      <div className="font-mono text-sm">クリアタイム {fmt(hud.time)}</div>
                      <div className="mt-1 text-xs text-white/85">このまま掘ったり盛ったりして遊べます</div>
                    </div>
                  </div>
                )}
                {touch && (
                  <>
                    <TouchStick
                      radius={52}
                      className="absolute bottom-0 left-0 top-40 w-1/2"
                      hint="左半分に指を置いて移動"
                      onMove={move}
                    />
                    <div className="absolute bottom-4 right-3 grid grid-cols-2 gap-2">
                      <HoldButton label="盛る" onChange={set("pile")} className="h-16 w-16 text-sm" />
                      <HoldButton label="掘る" onChange={set("dig")} className="h-[72px] w-[72px] border-amber-200/70 bg-amber-300/25 text-base" />
                      <button
                        type="button"
                        onPointerDown={(e) => { e.preventDefault(); handle.current?.cycleSize(); }}
                        className="h-12 w-16 touch-none select-none rounded-full border border-white/40 bg-white/15 text-xs font-bold text-white backdrop-blur active:bg-white/35"
                      >
                        はば {SIZE_NAME[hud.size]}
                      </button>
                      <HoldButton label="ジャンプ" onChange={set("jump")} className="h-14 w-[72px] text-xs" />
                    </div>
                  </>
                )}
              </>
            )}
            {showFps && info && <FpsBadge fps={info.fps} level={info.level} scale={info.scale} />}
            {state === "ok" && !playing && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/30 px-6 text-center text-white">
                <div className="text-2xl font-bold sm:text-3xl">すなの大地</div>
                <div className="max-w-md text-xs leading-relaxed text-white/90 sm:text-sm">
                  さらさらの砂、しっとりした土、かたい粘土。掘ればまわりから崩れて流れこみます。
                  探知機の音をたよりに、大地に埋まったお宝{TOTAL}個を掘り出そう。掘った土はバッグにたまるので、盛って坂や足場にしよう。
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {hasSave && <button className={`${btn} px-6 py-2.5 text-base`} onClick={() => start(false)}>つづきから({saved!.found.length}/{TOTAL})</button>}
                  <button className={hasSave ? "rounded-md border border-white/70 px-4 py-2 text-sm hover:bg-white/10" : `${btn} px-6 py-2.5 text-base`} onClick={() => start(true)}>はじめから</button>
                </div>
                {hasSave && <div className="text-[11px] text-white/75">「はじめから」を選ぶと、掘った地形もお宝ももとに戻ります</div>}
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
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={() => setBook((b) => !b)}>{book ? "図鑑を閉じる" : "お宝図鑑"}</button>
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={toggleMute}>{muted ? "音を出す" : "音を消す"}</button>
        </div>
      </div>
      {book && (
        <ul className="mt-3 grid grid-cols-2 gap-1.5 text-sm sm:grid-cols-4">
          {DEFS.map((d, i) => {
            const got = (hud?.foundIds ?? saved?.found ?? []).includes(i);
            return (
              <li key={i} className={`rounded-md border px-2 py-1.5 ${got ? "border-amber-300 bg-amber-50 text-gray-900" : "border-gray-200 text-gray-400"}`}>
                <span className="mr-1">{["☆", "★", "✦"][d.tier]}</span>{got ? d.name : "???"}
              </li>
            );
          })}
        </ul>
      )}
      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm text-gray-600">
        <dt className="font-medium text-gray-900">遊び方</dt><dd>探知機の音が速くなる方へ進み、足もとを掘ります。お宝が見えたら近づくと拾えます。深いお宝は穴のまわりが崩れてくるので、広めに掘るか、土を盛って足場を作ろう。3個見つけるごとにシャベルとバッグが強くなります</dd>
        <dt className="font-medium text-gray-900">土の種類</dt><dd>砂はさらさら流れてゆるい坂になり、土は少し立ち、粘土は崖のように立ちます。いちばん下の岩盤は掘れません。深い穴の底には水がわきます</dd>
        <dt className="font-medium text-gray-900">キーボード</dt><dd>WASD/矢印 移動、Shift 走る、スペース ジャンプ、F 掘る、G 盛る、1/2/3 か R で掘るはばを変える、画面をクリックするとマウスで視点(左クリック 掘る・右クリック 盛る、Esc で解除)、Q/E でも回せる、ホイールで寄る・引く。掘る場所は画面の真ん中の印です</dd>
        <dt className="font-medium text-gray-900">ゲームパッド</dt><dd>左スティック 移動、右スティック 視点、RT 掘る、LT 盛る、A ジャンプ、B 走る、X/RB/LB 掘るはば、スタートボタン はじめる</dd>
        <dt className="font-medium text-gray-900">スマホ</dt><dd>左半分に指を置いて移動、右半分をなぞると視点、右下の「掘る」「盛る」を押している間だけ掘ったり盛ったりします</dd>
        <dt className="font-medium text-gray-900">画質</dt><dd>画質を上げると、舞い上がる砂粒や崩れる砂の量、影、映り込みが増えます。「自動」は動きが重いと解像度と画質を下げます。草や岩の量は次に開いたときから変わります</dd>
        <dt className="font-medium text-gray-900">保存</dt><dd>掘った地形と見つけたお宝はこのブラウザに自動で保存され、「つづきから」で再開できます</dd>
      </dl>
    </div>
  );
}
