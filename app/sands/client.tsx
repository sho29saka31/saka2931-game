"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { hasWebGL, HoldButton, Stage3D, useIsTouch } from "../components/Stage3D";
import { useBest } from "../components/useBest";
import { FpsBadge, QualityMenu } from "../components/QualityMenu";
import { CONTROL_HINT, CONTROL_LABEL, DEFAULT_SETUP, LOOK_SPEEDS, QUALITY_HINT, loadSetup, saveSetup, type Control, type Setup } from "./setup";
import { TouchStick } from "../components/TouchPad";
import { QUALITY_LABEL, loadQuality, type QualityPref } from "../components/quality";
import type { GfxInfo } from "../components/gfx";
import { DEFS } from "./treasures";
import type { Handle, Hud, Play, Save } from "./engine";
import { BLOCKS, FOOD, ITEM_NAME, RECIPES, blockOf, canCraft, holdable, isUpgrade, recipeName, type Held, type ItemId, type Stock } from "./blocks";
import { STEPS } from "./guide";
import { KIND_NAME, VILLAGERS } from "./life";
import { hasUnity, loadEngine, switchEngine, type EngineKind } from "../components/engineChoice";
import { UNITY_BUILDS } from "../unity/builds";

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
const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"];
const KEYS = new Set([...Object.keys(KEY_DIR), ...DIGITS, "Space", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "KeyF", "KeyG", "KeyE", "KeyV", "KeyR", "KeyQ", "Escape"]);
const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
const TREES = ["ヤシの木", "アカシアの木", "枯れ木"];
const BLOCK_NAMES = BLOCKS.map((b) => ITEM_NAME[b.item]);
const MATERIALS: ItemId[] = ["sand", "dirt", "clay", "stone", "wood", "iron", "gold", "crystal"];
const GOODS: ItemId[] = ["seeds", "wheat", "dates", "rawMeat", "cookedMeat", "bread", "shadeSand", "furnace", "bed"];
const ANIMALS = [KIND_NAME.shade, KIND_NAME.hare, KIND_NAME.goat];
const VILLAGER_NAMES = VILLAGERS.map((v) => v.name);
/** 手に持つものの色 */
const itemBg = (it: ItemId) => it === "torch" ? "linear-gradient(#ffcc66 0 35%, #6b4a2c 35%)" : it === "seeds" ? "radial-gradient(circle, #e7d28a 0 30%, #8a6a3a 32% 60%, transparent 62%)" : hex(BLOCKS[blockOf(it)]?.color ?? 0x888888);
const VOL = new Set<ItemId>(["sand", "dirt", "clay", "stone"]);
/** スマホの右下ボタンの名前 */
const digLabel = (what: string) =>
  ANIMALS.includes(what) ? "たたく" : what.startsWith("砂麦") ? "かる" : TREES.includes(what) ? "切る" : BLOCK_NAMES.includes(what) ? "こわす" : VILLAGER_NAMES.includes(what) ? "—" : "掘る";
const pileLabel = (what: string, item: Held | null) =>
  VILLAGER_NAMES.includes(what) ? "話す" : what === ITEM_NAME.bed || what === ITEM_NAME.chest ? "使う" : !item ? "—" : item === "seeds" ? "植える" : item === "shovel" ? "盛る" : FOOD[item] ? "食べる" : "置く";
const heldName = (it: Held) => (it === "shovel" ? "シャベル" : ITEM_NAME[it]);
const amount = (k: ItemId, v: number) => (VOL.has(k) ? `${v.toFixed(1)}㎥` : `${Math.floor(v + 1e-6)}`);
const needText = (need: Stock) => Object.entries(need).map(([k, v]) => `${ITEM_NAME[k as ItemId]} ${VOL.has(k as ItemId) ? `${v}㎥` : v}`).join("・");

export default function Client() {
  const mount = useRef<HTMLDivElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const handle = useRef<Handle | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "nogl" | "error">("loading");
  const [engine, setEngine] = useState<EngineKind>("three");
  const [progress, setProgress] = useState(0);
  const [muted, setMuted] = useState(false);
  const [saved, setSaved] = useState<Save | null>(null);
  const [best, submitBest] = useBest("sands-best", true);
  const touchDevice = useIsTouch();
  const [setup, setSetup] = useState<Setup>(DEFAULT_SETUP);
  const [setupOpen, setSetupOpen] = useState(false);
  const setupRef = useRef<Setup>(DEFAULT_SETUP);
  setupRef.current = setup;
  // 画面に出す操作ボタン:タッチを選んだか、自動でタッチの端末のとき
  const touch = setup.control === "touch" || (setup.control === "auto" && touchDevice);
  const submitted = useRef(false);
  const [info, setInfo] = useState<GfxInfo | null>(null);
  const [showFps, setShowFps] = useState(false);
  const [locked, setLocked] = useState(false);
  const [book, setBook] = useState(false);
  const [menu, setMenuState] = useState(false);
  const menuRef = useRef(false);
  const setMenu = useCallback((open: boolean) => {
    menuRef.current = open;
    setMenuState(open);
    const h = handle.current;
    if (!h) return;
    h.menu(open);
    if (open) { h.input.mx = 0; h.input.mz = 0; h.input.dig = false; h.input.pile = false; }
  }, []);
  const padMenu = useRef<() => void>(() => {});
  padMenu.current = () => setMenu(!menuRef.current);
  const padStart = useRef<() => void>(() => {});

  useEffect(() => {
    setMuted(localStorage.getItem("sands-muted") === "1");
    setSaved(loadSave());
    setShowFps(localStorage.getItem("game3d-fps") === "1");
    const st = loadSetup();
    if (st) setSetup(st);
    else setSetup({ ...DEFAULT_SETUP, quality: loadQuality() });
    setSetupOpen(!st); // はじめて遊ぶときは設定の画面から
  }, []);

  useEffect(() => {
    if (!hasWebGL()) { setState("nogl"); return; }
    let alive = true;
    const kind = loadEngine("sands");
    setEngine(kind);
    const common = {
      quality: loadQuality(),
      muted: localStorage.getItem("sands-muted") === "1",
      onInfo: setInfo,
      onPadStart: () => padStart.current(),
      onPadMenu: () => padMenu.current(),
      onLock: setLocked,
    };
    const build = UNITY_BUILDS.sands;
    const ready = () => {
      handle.current?.setLook(setupRef.current.look, setupRef.current.invert);
      setState("ok");
    };
    if (kind === "unity" && build) {
      import("./unity-engine").then(({ createUnitySands }) => {
        if (!alive || !mount.current) return;
        handle.current = createUnitySands(mount.current, mini.current, setHud, writeSave, build, {
          ...common,
          onProgress: setProgress,
          onReady: () => alive && ready(),
          onError: () => alive && setState("error"),
        });
      }).catch(() => alive && setState("error"));
    } else {
      import("./engine").then(({ createSands }) => {
        if (!alive || !mount.current) return;
        handle.current = createSands(mount.current, mini.current, setHud, writeSave, common);
        ready();
      }).catch(() => alive && setState("error"));
    }
    return () => { alive = false; handle.current?.dispose(); handle.current = null; };
  }, []);

  // キーボード
  useEffect(() => {
    const held = new Set<string>();
    let lastW = 0, sprint = false;
    const apply = () => {
      const h = handle.current;
      if (!h) return;
      if (menuRef.current) return;
      let x = 0, y = 0;
      for (const c of held) { const d = KEY_DIR[c]; if (d) { x += d[0]; y += d[1]; } }
      h.input.mx = Math.max(-1, Math.min(1, x));
      h.input.mz = Math.max(-1, Math.min(1, y));
      if (!held.has("KeyW") && !held.has("ArrowUp")) sprint = false;
      h.input.run = sprint || held.has("ControlLeft") || held.has("ControlRight");
      h.input.sneak = held.has("ShiftLeft") || held.has("ShiftRight");
      h.input.jump = held.has("Space");
      h.input.dig = held.has("KeyF");
      h.input.pile = held.has("KeyG");
    };
    const down = (e: KeyboardEvent) => {
      const h = handle.current;
      if (!h || !hud?.started || !KEYS.has(e.code)) return;
      if (e.target instanceof HTMLElement && ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
      e.preventDefault();
      if (e.code === "KeyE" && !e.repeat) { setMenu(!menuRef.current); held.clear(); apply(); return; }
      if (e.code === "Escape") { if (menuRef.current) setMenu(false); h.closeTrade(); return; }
      if (e.code === "KeyQ" && !e.repeat) { h.eat(); return; }
      if (menuRef.current) return;
      if ((e.code === "KeyW" || e.code === "ArrowUp") && !e.repeat) {
        // W を2回すばやく押すと走る
        const now = performance.now();
        if (now - lastW < 300) sprint = true;
        lastW = now;
      }
      const di = DIGITS.indexOf(e.code);
      if (di >= 0) h.setSlot(di);
      if (e.code === "KeyV" && !e.repeat) h.toggleView();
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
  }, [hud?.started, setMenu]);

  useEffect(() => {
    if (hud?.done && hud.started && !submitted.current) {
      submitted.current = true;
      submitBest(Math.round(hud.time));
    }
  }, [hud, submitBest]);

  const start = useCallback((fresh: boolean, play: Play = "survival") => {
    const s = fresh ? null : loadSave();
    if (fresh) localStorage.removeItem(SAVE_KEY);
    submitted.current = !!s && s.found.length >= TOTAL;
    handle.current?.setView(setupRef.current.fp);
    handle.current?.start(s, play);
    setSaved(s);
  }, []);
  const applySetup = useCallback((st: Setup) => {
    setSetup(st);
    saveSetup(st);
    const h = handle.current;
    if (h) { h.setQuality(st.quality); h.setLook(st.look, st.invert); }
  }, []);
  const closeSetup = () => { applySetup(setupRef.current); setSetupOpen(false); };
  padStart.current = () => {
    if (setupOpen) { closeSetup(); return; }
    const s = loadSave(); start(!(s && s.found.length > 0));
  };

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    localStorage.setItem("sands-muted", m ? "1" : "0");
    handle.current?.setMuted(m);
  };
  const move = (x: number, y: number) => { const h = handle.current; if (h) { h.input.mx = x; h.input.mz = -y; h.input.run = Math.hypot(x, y) > 0.9; } };
  const set = (k: "jump" | "dig" | "pile") => (d: boolean) => { if (handle.current) handle.current.input[k] = d; };
  const playing = hud?.started;
  const hasSave = !!saved && (saved.found.length > 0 || !!saved.terrain || !!saved.blocks);
  const stock = hud?.stock ?? {};
  const slotItem: Held | null = hud ? hud.bar[hud.slot] ?? null : "shovel";
  const hintKind: "key" | "touch" | "pad" = touch ? "touch" : setup.control === "pad" ? "pad" : "key";
  const step = hud?.guide ? STEPS[hud.guide.i] : null;
  const craft = (i: number) => { handle.current?.craft(i); };
  const sig = hud?.signal ?? 0;

  return (
    <div>
      <Stage3D label="すなの大地のゲーム画面">
        {(full) => (
          <>
            <div ref={mount} className="absolute inset-0" />
            {state === "loading" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white/80">
                <div>砂の大地をつくっています…</div>
                {engine === "unity" && (
                  <div className="h-1.5 w-40 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-amber-300" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                )}
              </div>
            )}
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
                  {hud.play === "survival" ? (
                    <div className="mt-1 flex flex-col items-end gap-0.5" aria-label={`体力 ${Math.ceil(hud.hp)}/20、おなか ${Math.ceil(hud.food)}/20`}>
                      <div className="flex gap-px text-[11px] leading-none sm:text-sm">
                        {Array.from({ length: 10 }, (_, i) => {
                          const v = hud.hp - i * 2;
                          return <span key={i} className={v >= 2 ? "text-rose-400" : v >= 1 ? "text-rose-300/70" : "text-white/25"}>♥</span>;
                        })}
                      </div>
                      <div className="flex gap-[2px]">
                        {Array.from({ length: 10 }, (_, i) => {
                          const v = hud.food - i * 2;
                          return <span key={i} className={`h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2 ${v >= 2 ? "bg-amber-300" : v >= 1 ? "bg-amber-300/50" : "bg-white/20"}`} />;
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-[10px] text-sky-200 sm:text-xs">自由に建てるモード</div>
                  )}
                </div>
                {hud.play === "survival" && hud.hp <= 6 && !hud.dead && <div className="pointer-events-none absolute inset-0 animate-pulse shadow-[inset_0_0_60px_rgba(220,38,38,0.55)]" />}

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
                  <div className="mt-1 text-[10px] text-white/85">{hud.ironShovel ? "鉄の" : ""}シャベル Lv{hud.level + 1}・はば {SIZE_NAME[hud.size]}</div>
                  {(hud.ups.includes("ironSword") || hud.ups.includes("stoneSword")) && <div className="text-[10px] text-white/85">{hud.ups.includes("ironSword") ? "鉄の剣" : "石の剣"}を持っている</div>}
                  {hud.nearFurnace && <div className="text-[10px] text-orange-200">炉のそば(焼く・とかすができる)</div>}
                  {hud.aim && <div className="text-[10px] text-white/85">{hud.aim.what}{hud.aim.depth > 0 ? `・${hud.aim.depth}m 掘った` : ""}</div>}
                  {(hud.mode === "break" || hud.mode === "chop" || hud.mode === "eat") && (
                    <div className="mt-1 h-1.5 w-24 overflow-hidden rounded bg-white/25"><div className="h-full bg-amber-300" style={{ width: `${Math.min(100, hud.progress * 100)}%` }} /></div>
                  )}
                </div>

                {/* 手に持つもの */}
                <div className={`absolute left-1/2 flex -translate-x-1/2 gap-1 rounded-lg bg-black/35 p-1 ${touch ? "top-1 max-w-[calc(100%-230px)] touch-pan-x overflow-x-auto" : "bottom-2"}`}>
                  {hud.bar.map((it, i) => {
                    const n = !it || it === "shovel" ? null : Math.floor((stock[it] ?? 0) + 1e-6);
                    return (
                      <button
                        key={i}
                        type="button"
                        title={it ? heldName(it) : "空き"}
                        aria-label={it ? (it === "shovel" ? "シャベル" : `${ITEM_NAME[it]} ${n}個`) : `空き ${i + 1}`}
                        onClick={(e) => { e.stopPropagation(); handle.current?.setSlot(i); }}
                        className={`relative flex h-8 w-8 shrink-0 select-none items-center justify-center rounded-md border text-[10px] font-bold text-white sm:h-10 sm:w-10 ${hud.slot === i ? "border-amber-200 bg-white/30" : "border-white/25 bg-black/20"}`}
                      >
                        {it === "shovel" ? (
                          <span className="text-[9px] leading-tight sm:text-[10px]">掘る<br />盛る</span>
                        ) : it ? (
                          FOOD[it] ? <span className="text-[9px] leading-tight sm:text-[10px]">{ITEM_NAME[it].slice(0, 3)}</span>
                          : <span className="block h-5 w-5 rounded-[3px] sm:h-6 sm:w-6" style={{ background: itemBg(it), boxShadow: it === "seeds" ? undefined : "inset 0 0 0 1px rgba(0,0,0,0.25)" }} />
                        ) : null}
                        {n !== null && <span className="absolute bottom-0 right-0.5 text-[9px] drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">{n}</span>}
                        {!touch && <span className="absolute left-0.5 top-0 text-[8px] text-white/70">{i + 1}</span>}
                      </button>
                    );
                  })}
                </div>

                {/* いま持っているものの名前と、拾ったもの */}
                <div className={`pointer-events-none absolute left-1/2 -translate-x-1/2 text-center text-xs font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${touch ? "top-11 sm:top-[52px]" : "bottom-[52px] sm:bottom-[60px]"}`}>
                  {slotItem ? heldName(slotItem) : "(空き:持ち物から選べます)"}
                </div>
                {hud.picks.length > 0 && (
                  <ul className={`pointer-events-none absolute left-2 flex flex-col gap-0.5 text-xs font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${touch ? "bottom-[150px] left-auto right-3 items-end" : "bottom-14"}`}>
                    {hud.picks.slice(-5).map((p) => (
                      <li key={p.item}>+{VOL.has(p.item) ? `${p.n.toFixed(1)}㎥` : Math.floor(p.n + 1e-6)} {ITEM_NAME[p.item]}</li>
                    ))}
                  </ul>
                )}
                {/* 「やること」の案内 */}
                {hud.guide && step && !hud.dead && !hud.trade && (
                  <div className={`absolute left-1/2 z-[5] w-[min(92%,420px)] -translate-x-1/2 rounded-xl bg-black/50 px-3 py-2 text-white shadow ${touch ? "top-12 sm:top-[60px]" : "top-2"}`} onPointerDown={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 rounded bg-amber-300 px-1.5 text-[10px] font-bold text-stone-900">やること {hud.guide.i + 1}/{STEPS.length}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-bold">{step.title}</span>
                      {hud.guide.prog && <span className="shrink-0 font-mono text-xs text-amber-200">{hud.guide.prog}</span>}
                      <button type="button" className="shrink-0 rounded border border-white/40 px-1.5 text-[10px] text-white/80 hover:bg-white/10" onClick={() => handle.current?.skipGuide()}>とばす</button>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      {hud.guide.dir !== null && (
                        <span className="flex shrink-0 items-center gap-1 text-[11px] text-amber-200" aria-label={`目的地まで ${Math.round(hud.guide.dist ?? 0)}m`}>
                          <span className="inline-block text-base leading-none" style={{ transform: `rotate(${(-hud.guide.dir * 180) / Math.PI}deg)` }}>↑</span>
                          {Math.round(hud.guide.dist ?? 0)}m
                        </span>
                      )}
                      <span className="text-[11px] leading-snug text-white/85">{step.hint[hintKind]}</span>
                    </div>
                  </div>
                )}
                {hud.toast && (
                  <div className="pointer-events-none absolute inset-x-0 top-[22%] px-4 text-center text-base font-bold text-amber-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] sm:text-xl">{hud.toast}</div>
                )}
                {hud.swimming && <div className="pointer-events-none absolute inset-x-0 bottom-24 text-center text-xs text-white/80">泳いでいます(ジャンプで上がる)</div>}
                {!touch && setup.control !== "pad" && !locked && !hud.done && !menu && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-14 text-center text-[11px] text-white/75">画面をクリックすると、マウスで見回せるようになります(Esc で解除)</div>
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
                {hud.trade && !hud.dead && (
                  <div className="absolute inset-x-0 top-[14%] z-10 flex justify-center px-3" onPointerDown={(e) => e.stopPropagation()}>
                    <div className="w-full max-w-sm rounded-xl bg-stone-900/90 p-3 text-white shadow-xl">
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-bold">{hud.trade.name}と交換</div>
                        <button type="button" className="rounded-md border border-white/40 px-2.5 py-1 text-xs hover:bg-white/10" onClick={() => handle.current?.closeTrade()}>閉じる{touch ? "" : "(Esc)"}</button>
                      </div>
                      <ul className="mt-2 grid gap-1.5">
                        {hud.trade.offers.map((o, i) => (
                          <li key={i} className="flex items-center justify-between gap-2 rounded-md bg-white/10 px-2 py-1.5 text-xs">
                            <span><span className="text-white/75">{o.give}</span> → <b>{o.get}</b></span>
                            <button type="button" disabled={!o.ok} onClick={() => handle.current?.trade(i)} className={`shrink-0 rounded-md px-3 py-1 font-bold ${o.ok ? "bg-amber-400 text-stone-900 hover:bg-amber-300" : "bg-white/10 text-white/40"}`}>交換</button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                {hud.dead && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-red-950/55 px-6 text-center text-white" onPointerDown={(e) => e.stopPropagation()}>
                    <div className="text-xl font-bold">倒れてしまいました</div>
                    <div className="text-xs text-white/85">バッグの砂や土は落としましたが、ほかの持ち物と建てたものはそのままです</div>
                    <button type="button" className={`${btn} px-6 py-2.5 text-base`} onClick={() => handle.current?.respawn()}>起きる{setup.control === "pad" ? "(A)" : ""}</button>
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
                      <HoldButton label={pileLabel(hud.aim?.what ?? "", slotItem)} onChange={set("pile")} className="h-16 w-16 text-sm" />
                      <HoldButton label={digLabel(hud.aim?.what ?? "")} onChange={set("dig")} className="h-[72px] w-[72px] border-amber-200/70 bg-amber-300/25 text-base" />
                      <button
                        type="button"
                        onPointerDown={(e) => { e.preventDefault(); handle.current?.cycleSize(); }}
                        className="h-12 w-16 touch-none select-none rounded-full border border-white/40 bg-white/15 text-xs font-bold text-white backdrop-blur active:bg-white/35"
                      >
                        はば {SIZE_NAME[hud.size]}
                      </button>
                      <HoldButton label="ジャンプ" onChange={set("jump")} className="h-14 w-[72px] text-xs" />
                    </div>
                    <div className="absolute right-3 top-40 flex flex-col gap-2">
                      <button type="button" onPointerDown={(e) => { e.preventDefault(); setMenu(!menu); }} className="h-10 w-16 touch-none select-none rounded-full border border-white/40 bg-white/15 text-xs font-bold text-white backdrop-blur active:bg-white/35">持ち物</button>
                      <button type="button" onPointerDown={(e) => { e.preventDefault(); handle.current?.toggleView(); }} className="h-10 w-16 touch-none select-none rounded-full border border-white/40 bg-white/15 text-xs font-bold text-white backdrop-blur active:bg-white/35">{hud.fp ? "うしろ" : "目線"}</button>
                      {hud.play === "survival" && <button type="button" onPointerDown={(e) => { e.preventDefault(); handle.current?.eat(); }} className="h-10 w-16 touch-none select-none rounded-full border border-amber-200/60 bg-amber-300/20 text-xs font-bold text-white backdrop-blur active:bg-amber-300/40">食べる</button>}
                    </div>
                  </>
                )}
              </>
            )}
            {playing && menu && (
              <div className="absolute inset-0 z-10 flex items-start justify-center overflow-y-auto bg-black/55 p-3 text-white sm:items-center" onPointerDown={(e) => e.stopPropagation()}>
                <div className="w-full max-w-xl rounded-xl bg-stone-900/90 p-4 shadow-xl">
                  <div className="flex items-center justify-between">
                    <div className="text-base font-bold">持ち物とクラフト</div>
                    <div className="flex gap-2">
                      <button type="button" className="rounded-md border border-white/40 px-3 py-1 text-sm hover:bg-white/10" onClick={() => setSetupOpen(true)}>設定</button>
                      <button type="button" className="rounded-md border border-white/40 px-3 py-1 text-sm hover:bg-white/10" onClick={() => setMenu(false)}>閉じる{touch ? "" : "(E)"}</button>
                    </div>
                  </div>
                  <div className="mt-3 text-sm font-bold">手に持つ列</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {hud.bar.map((it, i) => (
                      <button key={i} type="button" onClick={() => handle.current?.setSlot(i)} className={`h-9 min-w-9 rounded-md border px-1 text-[10px] font-bold ${hud.slot === i ? "border-amber-200 bg-white/30" : "border-white/25 bg-black/30"}`}>
                        {it ? heldName(it).slice(0, 4) : `${i + 1}`}
                      </button>
                    ))}
                  </div>
                  <div className="mt-1 text-[11px] text-white/70">列のマスを選んでから、下の持ち物を押すとそのマスに入ります。拾ったものは空いたマスに自動で入ります。</div>
                  <div className="mt-3 grid grid-cols-4 gap-1.5 text-xs">
                    {MATERIALS.map((k) => (
                      <div key={k} className="rounded-md bg-white/10 px-2 py-1.5"><div className="text-white/70">{ITEM_NAME[k]}</div><div className="font-mono font-bold">{amount(k, stock[k] ?? 0)}</div></div>
                    ))}
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-xs sm:grid-cols-5">
                    {GOODS.map((k) => (
                      <div key={k} className="rounded-md bg-white/5 px-2 py-1"><div className="text-white/70">{ITEM_NAME[k]}{FOOD[k] ? `(おなか+${FOOD[k]})` : ""}</div><div className="font-mono font-bold">{amount(k, stock[k] ?? 0)}</div></div>
                    ))}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                    {(["shovel", ...BLOCKS.map((b) => b.item), ...GOODS] as Held[]).filter((k, i, a) => a.indexOf(k) === i && (k === "shovel" || (holdable(k) && ((stock[k] ?? 0) >= 1 || hud.play === "free")))).map((k) => (
                      <button key={k} type="button" onClick={() => handle.current?.assign(k)} className={`flex items-center gap-1 rounded-md border px-2 py-1 ${hud.bar[hud.slot] === k ? "border-amber-200 bg-white/25" : "border-white/25 bg-white/5 hover:bg-white/15"}`}>
                        {k !== "shovel" && !FOOD[k] && <span className="block h-3.5 w-3.5 rounded-[2px]" style={{ background: itemBg(k) }} />}
                        {heldName(k)}{k !== "shovel" && hud.play !== "free" ? ` ${Math.floor((stock[k] ?? 0) + 1e-6)}` : ""}
                      </button>
                    ))}
                  </div>
                  <div className="mt-1 text-[11px] text-white/70">バッグに入る土・砂・粘土は {hud?.cap ?? 0}㎥ まで。石は岩を掘ると、鉄・金・水晶は色のついた鉱脈を掘ると出ます。木は木を切ると手に入ります。</div>
                  <div className="mt-3 text-sm font-bold">作る</div>
                  <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                    {RECIPES.map((r, i) => {
                      const owned = isUpgrade(r.out) && !!hud?.ups.includes(r.out);
                      const noFire = !!r.furnace && !hud?.nearFurnace && hud?.play !== "free";
                      const ok = !owned && !noFire && (hud?.play === "free" || canCraft(stock, r));
                      return (
                        <li key={i} className="flex items-center justify-between gap-2 rounded-md bg-white/10 px-2 py-1.5">
                          <div className="min-w-0">
                            <div className="text-sm font-bold">{recipeName(r)}{r.n > 1 ? ` ×${r.n}` : ""}{r.furnace && <span className={`ml-1.5 rounded px-1 text-[10px] ${noFire ? "bg-white/15 text-white/60" : "bg-orange-400/80 text-stone-900"}`}>炉</span>}</div>
                            <div className="text-[11px] text-white/70">{owned ? "持っています" : needText(r.need)}{r.note ? `(${r.note})` : ""}{noFire && !owned ? "・炉のそばで作れます" : ""}</div>
                          </div>
                          <button type="button" disabled={!ok} onClick={() => craft(i)} className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-bold ${ok ? "bg-amber-400 text-stone-900 hover:bg-amber-300" : "bg-white/10 text-white/40"}`}>作る</button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            )}
            {showFps && info && <FpsBadge fps={info.fps} level={info.level} scale={info.scale} />}
            {state === "ok" && setupOpen && (
              <SetupPanel
                value={setup}
                touchDevice={touchDevice}
                playing={!!playing}
                onChange={applySetup}
                onDone={closeSetup}
              />
            )}
            {state === "ok" && !playing && !setupOpen && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/30 px-6 text-center text-white">
                <div className="text-2xl font-bold sm:text-3xl">すなの大地</div>
                <div className="max-w-md text-xs leading-relaxed text-white/90 sm:text-sm">
                  さらさらの砂、しっとりした土、かたい粘土。掘ればまわりから崩れて流れこみます。
                  探知機の音をたよりに、大地に埋まったお宝{TOTAL}個を掘り出そう。岩山で鉱石を掘り、木を切り、ブロックを作って家や道も建てられます。集落の人との交換、畑、地下の古い通路の探検もできます。
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {hasSave && <button className={`${btn} px-6 py-2.5 text-base`} onClick={() => start(false)}>つづきから({saved!.found.length}/{TOTAL})</button>}
                  <button className={hasSave ? "rounded-md border border-white/70 px-4 py-2 text-sm hover:bg-white/10" : `${btn} px-6 py-2.5 text-base`} onClick={() => start(true, "survival")}>はじめから(冒険)</button>
                  <button className="rounded-md border border-sky-200/80 px-4 py-2 text-sm hover:bg-white/10" onClick={() => start(true, "free")}>はじめから(自由に建てる)</button>
                </div>
                <div className="max-w-md text-[11px] text-white/80">冒険:体力とおなかがあり、夜はスナカゲが出ます。画面の上の「やること」が遊び方を順に案内します。自由に建てる:材料が減らず、敵も出ません</div>
                {hasSave && <div className="text-[11px] text-white/75">「はじめから」を選ぶと、掘った地形も建てたものもお宝ももとに戻ります</div>}
                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-white/85">
                  <span>画質 {QUALITY_LABEL[setup.quality]}・操作 {CONTROL_LABEL[setup.control]}・視点 {setup.fp ? "目線" : "うしろから"}</span>
                  <button type="button" className="rounded-md border border-white/60 px-2.5 py-1 text-xs hover:bg-white/10" onClick={() => setSetupOpen(true)}>設定を変える</button>
                </div>
                {setup.control === "pad" && <div className="text-[11px] text-white/75">ゲームパッドのスタートボタンでもはじめられます</div>}
                <div className="text-[11px] text-white/80">ベストクリアタイム {fmt(best)}</div>
              </div>
            )}
          </>
        )}
      </Stage3D>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="text-gray-600">ベストクリアタイム <b className="font-mono text-gray-900">{fmt(best)}</b></div>
        <div className="flex flex-wrap items-center gap-2">
          <QualityMenu key={setup.quality} onChange={(q) => applySetup({ ...setupRef.current, quality: q })} />
          <label className="flex items-center gap-1 text-sm text-gray-700">
            <input type="checkbox" checked={showFps} onChange={(e) => { setShowFps(e.target.checked); localStorage.setItem("game3d-fps", e.target.checked ? "1" : "0"); }} />
            FPS
          </label>
          {hasUnity("sands") && (
            <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={() => switchEngine("sands", engine === "unity" ? "three" : "unity")}>
              {engine === "unity" ? "軽い版で遊ぶ" : "Unity版で遊ぶ"}
            </button>
          )}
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
        <dt className="font-medium text-gray-900">集めて作る</dt><dd>掘った砂・土・粘土はバッグに、岩を掘ると石、色のついた鉱脈からは鉄・金・水晶が出ます。木を切ると木が手に入ります。持ち物(E)で砂岩ブロック・レンガ・石ブロック・木の板・ガラス・たいまつなどを作り、鉄で鉄のシャベルや大きなバッグも作れます</dd>
        <dt className="font-medium text-gray-900">建てる</dt><dd>下の列(1〜9)でブロックを選んで右クリックで置き、左クリックでこわすと持ち物に戻ります。ブロックの面をねらうと横や上に積めます。地面に置いたブロックの下の砂は崩れません。夜はたいまつや水晶ランプが光ります</dd>
        <dt className="font-medium text-gray-900">冒険モード</dt><dd>右上のハートが体力、下の点がおなかです。おなかは歩いたり掘ったりすると減り、食べ物を持って右クリック(スマホは「食べる」)を押し続けるか、Q でナツメヤシ・パン・焼いた肉などを食べます。おなかがいっぱいだと体力が戻ります。高いところから落ちるとけがをします。倒れたらバッグの砂や土を落として寝床かはじまりの場所で起きます</dd>
        <dt className="font-medium text-gray-900">夜とスナカゲ</dt><dd>夜になると砂の影の生きもの「スナカゲ」が出て近づいてきます。たたくと崩れて「かげの砂」を落とします。明かりのそばと集落には近づけず、朝になると崩れます。石の剣や鉄の剣を作ると強くたたけます。寝床で眠ると朝まで進みます</dd>
        <dt className="font-medium text-gray-900">動物と畑</dt><dd>砂ウサギや岩ヤギをたたくと肉が手に入り、炉で焼くとおなかがよくふくれます。ヤシの木を切るとナツメヤシ、土を掘ると種が出ます。土や砂に種を植えると砂麦が育ち、水の近くだと早く育ちます。実ったら刈り取ってパンや寝床の材料にします</dd>
        <dt className="font-medium text-gray-900">集落と炉</dt><dd>西の「風の集落」には4人が住んでいて、話しかける(右クリック)と品物を交換できます。星読みの人はお宝のある方角を教えてくれます。炉のそばではガラス・焼いた肉・パン・鉄の剣を作れます</dd>
        <dt className="font-medium text-gray-900">地下の通路</dt><dd>大地の下には古い通路が2本あり、中は暗く、光る水晶と宝箱があります。宝箱は右クリックで開けます。たいまつを持っていこう</dd>
        <dt className="font-medium text-gray-900">自由に建てるモード</dt><dd>材料がなくならず、ブロックや土をいくらでも置けます。敵は出ず、おなかも減りません。こわすのも速くなります</dd>
        <dt className="font-medium text-gray-900">土の種類</dt><dd>砂はさらさら流れてゆるい坂になり、土は少し立ち、粘土は崖のように立ちます。岩はゆっくりなら掘れますが、いちばん下の岩盤は掘れません。深い穴の底には水がわきます</dd>
        <dt className="font-medium text-gray-900">はじめに</dt><dd>画面の上に「やること」が出ます。木を切る、木の板を作る、置く、掘る、石を集める、剣とたいまつを作る、集落へ行く…と順に進むと、遊び方がひととおり分かります。矢印と右上の地図の黄色い丸が目的地です。知っていれば「とばす」で次へ進めます。1日は12分で、朝から始まります</dd>
        <dt className="font-medium text-gray-900">キーボードとマウス</dt><dd>画面をクリックしてマウスで見回します(Esc で解除)。WASD/矢印 移動、W を2回すばやく押すか Ctrl で走る、Shift でしゃがむ(しゃがむと高い所から落ちません)、スペース ジャンプ。左クリック 掘る・こわす・木を切る・たたく、右クリック 盛る・置く・話す・使う、食べ物を持って右クリックを押し続けると食べる。1〜9 とホイールで持つものを選ぶ、E 持ち物とクラフト、Q 食べる、V 目線とうしろからの視点、R 掘るはば。F と G でもクリックと同じことができます。ねらう場所は画面の真ん中の印です</dd>
        <dt className="font-medium text-gray-900">ゲームパッド</dt><dd>左スティック 移動、右スティック 視点、RT 掘る・こわす、LT 盛る・置く、A ジャンプ、B 走る、LB/RB 持つものを選ぶ、X 掘るはば、Y 持ち物、スタートボタン はじめる・食べる、倒れたときは A で起きる</dd>
        <dt className="font-medium text-gray-900">スマホ</dt><dd>左半分に指を置いて移動(大きく倒すと走る)、右半分をなぞると視点。右下のボタンを押している間だけ掘ったり置いたりします。上の列で持つものを選び、「持ち物」でクラフト、「目線」で視点を切りかえ、「食べる」で食べます</dd>
        <dt className="font-medium text-gray-900">画質</dt><dd>画質を上げると、舞い上がる砂粒や崩れる砂の量、影、映り込み、遠くの地形の細かさが増えます。「自動」は動きが重いと解像度と画質を下げます。草や岩の量は次に開いたときから変わります</dd>
        <dt className="font-medium text-gray-900">保存</dt><dd>掘った地形、建てたもの、持ち物、畑、体力、見つけたお宝はこのブラウザに自動で保存され、「つづきから」で再開できます</dd>
      </dl>
    </div>
  );
}

const seg = (on: boolean) =>
  `rounded-md border px-2.5 py-1.5 text-xs sm:text-sm ${on ? "border-amber-200 bg-amber-300 font-bold text-stone-900" : "border-white/40 bg-white/10 text-white hover:bg-white/20"}`;
const QUALITY_ORDER: QualityPref[] = ["auto", "low", "mid", "high", "ultra"];
const CONTROL_ORDER: Control[] = ["auto", "touch", "mouse", "pad"];

/** はじめる前(と遊んでいる途中)に、画質と操作方法を選ぶ画面。選んだものは保存して次回も使う。 */
function SetupPanel({ value, touchDevice, playing, onChange, onDone }: {
  value: Setup; touchDevice: boolean; playing: boolean; onChange: (s: Setup) => void; onDone: () => void;
}) {
  const set = (p: Partial<Setup>) => onChange({ ...value, ...p });
  const autoIs = touchDevice ? "タッチ" : "キーボードとマウス";
  return (
    <div className="absolute inset-0 z-20 flex items-start justify-center overflow-y-auto bg-black/60 p-3 text-white sm:items-center" onPointerDown={(e) => e.stopPropagation()}>
      <div className="w-full max-w-lg rounded-xl bg-stone-900/90 p-4 shadow-xl">
        <div className="text-base font-bold">{playing ? "設定" : "はじめる前に"}</div>
        <div className="mt-0.5 text-[11px] text-white/70">選んだ内容はこのブラウザに保存され、次からもこのまま遊べます。あとから「設定を変える」でいつでも変えられます。</div>

        <div className="mt-3 text-sm font-bold">画質</div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {QUALITY_ORDER.map((q) => (
            <button key={q} type="button" className={seg(value.quality === q)} onClick={() => set({ quality: q })}>{QUALITY_LABEL[q]}</button>
          ))}
        </div>
        <div className="mt-1 text-[11px] text-white/75">{QUALITY_HINT[value.quality]}{value.quality === "auto" ? "" : "。重いと感じたら下げてください"}</div>

        <div className="mt-3 text-sm font-bold">操作方法</div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {CONTROL_ORDER.map((c) => (
            <button key={c} type="button" className={seg(value.control === c)} onClick={() => set({ control: c })}>{CONTROL_LABEL[c]}</button>
          ))}
        </div>
        <div className="mt-1 text-[11px] text-white/75">
          {value.control === "auto" ? `${CONTROL_HINT.auto}(この端末では${autoIs})` : CONTROL_HINT[value.control]}
          {value.control === "pad" ? "。つないでボタンを一度押すと使えます" : ""}
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <div className="text-sm font-bold">視点</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <button type="button" className={seg(!value.fp)} onClick={() => set({ fp: false })}>うしろから</button>
              <button type="button" className={seg(value.fp)} onClick={() => set({ fp: true })}>目線(一人称)</button>
            </div>
          </div>
          <div>
            <div className="text-sm font-bold">視点を動かす速さ</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {LOOK_SPEEDS.map((l) => (
                <button key={l.v} type="button" className={seg(Math.abs(value.look - l.v) < 0.01)} onClick={() => set({ look: l.v })}>{l.label}</button>
              ))}
            </div>
          </div>
        </div>
        <label className="mt-2 flex items-center gap-2 text-xs">
          <input type="checkbox" checked={value.invert} onChange={(e) => set({ invert: e.target.checked })} />
          視点の上下を反転する
        </label>

        <div className="mt-4 flex justify-end">
          <button type="button" className="rounded-md bg-amber-400 px-5 py-2 text-sm font-bold text-stone-900 hover:bg-amber-300" onClick={onDone}>{playing ? "閉じる" : "決定"}</button>
        </div>
      </div>
    </div>
  );
}
