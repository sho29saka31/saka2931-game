"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { combineItems, goalIndex, initial, itemDesc, move, run, select, type Level, type State } from "./core";
import type { Art } from "./parts";
import { loadUnityGame, type UnityGame } from "../components/unity";
import { loadQuality } from "../components/quality";
import { hasUnity, loadEngine, switchEngine, type EngineKind } from "../components/engineChoice";
import { UNITY_BUILDS } from "../unity/builds";

export const LEVELS = [
  { id: "easy", slug: "escape-easy", rank: "初級", room: "リビング" },
  { id: "normal", slug: "escape-normal", rank: "中級", room: "キッチン" },
  { id: "hard", slug: "escape-hard", rank: "上級", room: "一軒家" },
  { id: "kids", slug: "escape-kids", rank: "初級", room: "子ども部屋" },
  { id: "washitsu", slug: "escape-washitsu", rank: "中級", room: "和室" },
  { id: "attic", slug: "escape-attic", rank: "上級", room: "屋根裏" },
];

type Save = { s: State; t: number; hints: Record<number, number>; msg: string };
type Best = { t: number; h: number };

const saveKey = (id: string) => `escape-${id}`;
const bestKey = (id: string) => `escape-${id}-best`;
function read<T>(k: string): T | null {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
function write(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できなくても遊べる */ }
}
const clock = (ms: number) => {
  const sec = Math.floor(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};
const hintCount = (h: Record<number, number>) => Object.values(h).reduce((x, y) => x + y, 0);

const CSS = `
.esc-hot{cursor:pointer;outline:none}
.esc-hot:hover>*:not(title),.esc-hot:focus-visible>*:not(title){filter:brightness(1.13) drop-shadow(0 0 2px rgba(255,255,255,.6))}
@keyframes esc-fade{from{opacity:0}to{opacity:1}}
@keyframes esc-pop{0%{transform:scale(.4);opacity:0}60%{transform:scale(1.15);opacity:1}100%{transform:scale(1)}}
@keyframes esc-ripple{from{transform:translate(-50%,-50%) scale(.2);opacity:.55}to{transform:translate(-50%,-50%) scale(1);opacity:0}}
@keyframes esc-up{from{transform:translateY(6px);opacity:0}to{transform:none;opacity:1}}
.esc-fade{animation:esc-fade .28s ease-out}
.esc-unity svg.esc-scene *{fill-opacity:0!important;stroke-opacity:0!important;filter:none!important}
.esc-unity svg.esc-scene text{fill-opacity:1!important}
.esc-unity svg.esc-scene .esc-hot:hover *:not(text):not(title),.esc-unity svg.esc-scene .esc-hot:focus-visible *:not(text):not(title){fill:#fff!important;fill-opacity:.16!important}
.esc-pop{animation:esc-pop .45s ease-out}
.esc-up{animation:esc-up .25s ease-out}
`;

export function EscapeGame({ L, art }: { L: Level; art: Art }) {
  const [save, setSave] = useState<Save | null>(null);
  const [best, setBest] = useState<Best | null>(null);
  const [cleared, setCleared] = useState<Record<string, boolean>>({});
  const [intro, setIntro] = useState(false);
  const [exam, setExam] = useState<string | null>(null);
  const [combining, setCombining] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [ripple, setRipple] = useState<{ x: number; y: number; k: number } | null>(null);
  const [showClear, setShowClear] = useState(false);
  const rippleK = useRef(0);
  // 絵は Unity で描く(使えないときは SVG のまま)。SVG は透明にして、タップの当たり判定に使う
  const [engine, setEngine] = useState<EngineKind>("three");
  const [uReady, setUReady] = useState(false);
  const [uDrawn, setUDrawn] = useState(false);
  const [uError, setUError] = useState(false);
  const [uProgress, setUProgress] = useState(0);
  const uCont = useRef<HTMLDivElement>(null);
  const uGame = useRef<UnityGame | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const lastSvg = useRef("");
  // 連打しても最新の状態から計算できるよう、state とは別に最新の値を持つ
  const cur = useRef<Save | null>(null);

  // Unity の読み込み(この部屋の絵を描くだけで、謎や持ち物のしくみはこのページにある)。部屋の画面ができてから始める
  const roomUp = !!save;
  useEffect(() => {
    const kind = loadEngine("escape");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEngine(kind);
    const build = UNITY_BUILDS.escape;
    if (kind !== "unity" || !build || !roomUp || !uCont.current) return;
    let alive = true;
    const g = loadUnityGame(uCont.current, build, {
      quality: loadQuality(),
      initExtra: "0",
      onProgress: (p) => alive && setUProgress(p),
      onError: () => alive && setUError(true),
      onMsg: (m) => {
        if (!alive) return;
        if (m.t === "ready") setUReady(true);
        else if (m.t === "drawn") setUDrawn(true);
      },
    });
    g.canvas.style.pointerEvents = "none";
    uGame.current = g;
    return () => { alive = false; uGame.current = null; g.dispose(); setUReady(false); setUDrawn(false); lastSvg.current = ""; };
  }, [roomUp]);

  // 読み込み(前回の続き・記録)
  useEffect(() => {
    const sv = read<Save>(saveKey(L.id));
    const ok = sv && sv.s && sv.s.view in L.views;
    // localStorage はブラウザでしか読めないため、読み込み後に反映する
    // eslint-disable-next-line react-hooks/set-state-in-effect
    const v = ok ? sv : { s: initial(L), t: 0, hints: {}, msg: "" };
    cur.current = v;
    setSave(v);
    setIntro(!ok);
    setShowClear(!!(ok && sv!.s.won));
    setBest(read<Best>(bestKey(L.id)));
    setCleared(Object.fromEntries(LEVELS.map((l) => [l.id, !!read<Best>(bestKey(l.id))])));
  }, [L]);

  // 自動保存
  useEffect(() => { if (save) write(saveKey(L.id), save); }, [save, L.id]);

  // 経過時間(画面を見ている間だけ進む)
  const playing = !!save && !save.s.won && !intro;
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      if (document.hidden) return;
      const v = cur.current;
      if (v && !v.s.won) { cur.current = { ...v, t: v.t + 1000 }; setSave(cur.current); }
    }, 1000);
    return () => clearInterval(id);
  }, [playing]);

  const finish = useCallback((v: Save) => {
    const h = hintCount(v.hints);
    const prev = read<Best>(bestKey(L.id));
    const better = !prev || h < prev.h || (h === prev.h && v.t < prev.t);
    if (better) { write(bestKey(L.id), { t: v.t, h }); setBest({ t: v.t, h }); }
    setCleared((c) => ({ ...c, [L.id]: true }));
    setTimeout(() => setShowClear(true), 900);
  }, [L.id]);

  const commit = useCallback((next: Save, got: string | null) => {
    const wasWon = cur.current?.s.won;
    cur.current = next;
    setSave(next);
    if (got) setFresh(got);
    if (next.s.won && !wasWon) finish(next);
  }, [finish]);

  const act = useCallback((name: string, arg?: string) => {
    const v = cur.current;
    if (!v || v.s.won) return;
    const r = run(L, v.s, name, arg);
    commit({ ...v, s: r.s, msg: r.msg || v.msg }, r.got);
  }, [L, commit]);

  const nav = (dir: "left" | "right" | "back") => { const v = cur.current; if (v) commit({ ...v, s: move(L, v.s, dir), msg: "" }, null); };

  const tapItem = (id: string) => {
    if (!save) return;
    if (combining && exam && id !== exam) { doCombine(exam, id); return; }
    if (save.s.sel === id) { setExam(id); setCombining(false); return; }
    commit({ ...save, s: select(save.s, id) }, null);
  };
  const doCombine = (x: string, y: string) => {
    const v = cur.current;
    if (!v) return;
    const r = combineItems(L, v.s, x, y);
    commit({ ...v, s: r.s, msg: r.msg }, r.got);
    setExam(null);
    setCombining(false);
  };
  const verb = (action: string, arg?: string) => act(action, arg);

  const reset = () => {
    commit({ s: initial(L), t: 0, hints: {}, msg: "" }, null);
    setShowClear(false);
    setMenu(false);
    setExam(null);
    setIntro(true);
  };

  const gi = save ? goalIndex(L, save.s) : 0;
  const goal = L.goals[gi];
  const shown = save?.hints[gi] ?? 0;
  const nextLevel = LEVELS[LEVELS.findIndex((l) => l.id === L.id) + 1];
  const viewDef = save ? L.views[save.s.view] : null;
  const scene = useMemo(() => (save ? art.views[save.s.view]?.({ s: save.s, a: act }) : null), [save, art, act]);

  // いま画面にある SVG を、そのまま Unity に送って描いてもらう(同じ絵なら送らない)
  useLayoutEffect(() => {
    const el = svgRef.current, g = uGame.current;
    if (!uReady || !el || !g) return;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">${el.innerHTML}</svg>`;
    if (svg === lastSvg.current) return;
    lastSvg.current = svg;
    g.send(`svg|${btoa(unescape(encodeURIComponent(svg)))}`);
  }, [scene, uReady]);

  if (!save) return <div className="mx-auto aspect-[4/3] max-w-xl animate-pulse rounded-xl bg-gray-200" />;
  const { s } = save;

  return (
    <div className="mx-auto max-w-xl select-none">
      <style>{CSS}</style>

      {/* 難易度の切りかえ */}
      <nav className="mb-3 grid grid-cols-3 gap-1 rounded-lg bg-gray-100 p-1 text-sm" aria-label="ステージ">
        {LEVELS.map((l) => (
          <Link key={l.id} href={`/${l.slug}`} aria-current={l.id === L.id ? "page" : undefined}
            className={`rounded-md px-1 py-1.5 text-center leading-tight ${l.id === L.id ? "bg-white font-bold text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900"}`}>
            <span className="block text-[10px] opacity-70">{l.rank}</span>
            {l.room}{cleared[l.id] && <span className="ml-1 text-amber-500" aria-label="クリア済み">★</span>}
          </Link>
        ))}
      </nav>

      <div className="mb-2 flex items-center justify-between gap-2 text-sm">
        <div className="min-w-0">
          <span className="font-mono text-gray-900">{clock(save.t)}</span>
          <span className="ml-3 text-gray-500">ヒント {hintCount(save.hints)}</span>
          {best && <span className="ml-3 hidden text-gray-400 sm:inline">ベスト {clock(best.t)}・ヒント{best.h}</span>}
        </div>
        <div className="flex shrink-0 gap-2">
          <button className={btn} onClick={() => setHintOpen(true)} disabled={s.won}>ヒント</button>
          <button className="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100" onClick={() => setMenu(true)}>メニュー</button>
        </div>
      </div>

      {/* 部屋 */}
      <div
        className={`relative overflow-hidden rounded-xl bg-gray-900 shadow-lg ring-1 ring-black/10 ${uDrawn ? "esc-unity" : ""}`}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setRipple({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100, k: ++rippleK.current });
        }}
      >
        <div ref={uCont} className="absolute inset-0" aria-hidden />
        <svg ref={svgRef} key={s.view} viewBox="0 0 400 300" className={`esc-scene block w-full touch-manipulation ${uDrawn ? "relative" : "esc-fade relative"}`} role="img" aria-label={viewDef?.name}>
          {scene}
        </svg>
        {engine === "unity" && !uDrawn && !uError && uProgress < 1 && (
          <div className="pointer-events-none absolute bottom-0 left-0 h-1 bg-amber-300/80 transition-all" style={{ width: `${Math.round(uProgress * 100)}%` }} />
        )}
        {ripple && (
          <span key={ripple.k} className="pointer-events-none absolute h-16 w-16 rounded-full border-2 border-white/80"
            style={{ left: `${ripple.x}%`, top: `${ripple.y}%`, animation: "esc-ripple .45s ease-out forwards" }} />
        )}
        <div className="pointer-events-none absolute left-2 top-2 rounded bg-black/45 px-2 py-0.5 text-[11px] text-white">{viewDef?.name}</div>
        {viewDef?.left && <NavBtn side="left" onClick={() => nav("left")} />}
        {viewDef?.right && <NavBtn side="right" onClick={() => nav("right")} />}
        {viewDef?.back && (
          <button onClick={() => nav("back")} aria-label="もどる"
            className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/55 px-4 py-1.5 text-xs font-medium text-white backdrop-blur hover:bg-black/70">
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5"><path d="M4 7l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            もどる
          </button>
        )}

        {/* はじめに */}
        {intro && (
          <Overlay>
            <div className="text-xs font-bold tracking-widest text-amber-300">{L.rank}</div>
            <div className="mt-1 text-xl font-bold">{L.title}</div>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-gray-200">{L.intro}</p>
            <ul className="mt-3 max-w-sm space-y-0.5 text-left text-xs leading-relaxed text-gray-300">
              <li>・気になる場所をタップして調べる。左右の矢印で向きを変える</li>
              <li>・アイテムはタップで選び、選んだまま使いたい場所をタップ</li>
              <li>・選んだアイテムをもう一度タップすると、調べたり組み合わせたりできる</li>
              <li>・進み具合は自動で保存。困ったらヒントを</li>
            </ul>
            <button className={`${btn} mt-4 px-8`} onClick={() => setIntro(false)}>はじめる</button>
          </Overlay>
        )}

        {/* クリア */}
        {s.won && showClear && (
          <Overlay>
            <div className="text-xs font-bold tracking-widest text-amber-300">ESCAPED</div>
            <div className="mt-1 text-2xl font-bold">脱出成功!</div>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-gray-200">{L.outro}</p>
            <div className="mt-3 flex gap-6 text-sm">
              <div>時間 <b className="font-mono text-lg">{clock(save.t)}</b></div>
              <div>ヒント <b className="text-lg">{hintCount(save.hints)}</b> 回</div>
            </div>
            {best && <div className="mt-1 text-xs text-gray-400">ベスト記録 {clock(best.t)}・ヒント{best.h}回</div>}
            <div className="mt-4 flex gap-2">
              <button className={btn} onClick={reset}>もう一度</button>
              {nextLevel && <Link href={`/${nextLevel.slug}`} className={btn}>{nextLevel.room}({nextLevel.rank})へ</Link>}
            </div>
          </Overlay>
        )}

        {/* アイテムを調べる */}
        {exam && s.inv.includes(exam) && (
          <Overlay onClose={() => { setExam(null); setCombining(false); }}>
            <div className="w-full max-w-sm rounded-lg bg-white p-3 text-left text-gray-900 shadow-xl">
              <div className="flex items-start gap-3">
                <svg viewBox={art.detail?.[exam] ? "0 0 200 150" : "0 0 100 100"} className={`${art.detail?.[exam] ? "w-40" : "w-20"} shrink-0 rounded-md bg-gray-100`}>
                  {art.detail?.[exam]?.(s) ?? art.items[exam]}
                </svg>
                <div className="min-w-0">
                  <div className="font-bold">{L.items[exam].name}</div>
                  <p className="mt-1 text-xs leading-relaxed text-gray-600">{itemDesc(L, s, exam)}</p>
                </div>
              </div>
              {combining ? (
                <div className="mt-3">
                  <div className="text-xs text-gray-500">組み合わせるアイテムを選んでください</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {s.inv.filter((x) => x !== exam).map((x) => (
                      <button key={x} onClick={() => doCombine(exam, x)} className="flex items-center gap-1 rounded-md border border-gray-300 px-2 py-1 text-xs hover:border-accent">
                        <svg viewBox="0 0 100 100" className="h-6 w-6">{art.items[x]}</svg>{L.items[x].name}
                      </button>
                    ))}
                    {s.inv.length < 2 && <span className="text-xs text-gray-400">ほかにアイテムがありません</span>}
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {L.items[exam].verbs?.filter((v) => !v.when || v.when(s)).map((v) => (
                    <button key={v.label} className={btn} onClick={() => verb(v.action, v.arg)}>{v.label}</button>
                  ))}
                  <button className={btn} onClick={() => setCombining(true)}>組み合わせる</button>
                  <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={() => setExam(null)}>閉じる</button>
                </div>
              )}
            </div>
          </Overlay>
        )}

        {/* ヒント */}
        {hintOpen && goal && (
          <Overlay onClose={() => setHintOpen(false)}>
            <div className="w-full max-w-sm rounded-lg bg-white p-4 text-left text-gray-900 shadow-xl">
              <div className="flex items-baseline justify-between">
                <div className="font-bold">ヒント</div>
                <div className="font-mono text-xs text-gray-400">進み具合 {gi}/{L.goals.length}</div>
              </div>
              {shown === 0 ? (
                <p className="mt-2 text-sm text-gray-600">いまの目標についてのヒントを、弱いものから順に出します。ヒントを見た回数は記録に残ります。</p>
              ) : (
                <ol className="mt-2 space-y-1.5 text-sm leading-relaxed">
                  {goal.hints.slice(0, shown).map((h, i) => (
                    <li key={i} className="esc-up flex gap-2"><span className="font-mono text-xs leading-6 text-accent">{i + 1}</span><span>{h}</span></li>
                  ))}
                </ol>
              )}
              <div className="mt-3 flex gap-2">
                {shown < goal.hints.length && (
                  <button className={btn} onClick={() => commit({ ...save, hints: { ...save.hints, [gi]: shown + 1 } }, null)}>
                    {shown === 0 ? "ヒントを見る" : shown === goal.hints.length - 1 ? "答えを見る" : "もっとくわしく"}
                  </button>
                )}
                <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={() => setHintOpen(false)}>閉じる</button>
              </div>
            </div>
          </Overlay>
        )}

        {/* メニュー */}
        {menu && (
          <Overlay onClose={() => setMenu(false)}>
            <div className="w-full max-w-xs rounded-lg bg-white p-4 text-left text-gray-900 shadow-xl">
              <div className="font-bold">メニュー</div>
              <p className="mt-1 text-xs text-gray-500">進み具合は、このブラウザに自動で保存されています。</p>
              <div className="mt-3 flex flex-col gap-2">
                <button className={btn} onClick={() => { setMenu(false); setIntro(true); }}>あらすじと遊び方</button>
                <button className="rounded-md border border-red-300 px-3 py-2 text-sm text-red-700 hover:bg-red-50"
                  onClick={() => { if (confirm("最初からやり直しますか?(いまの進み具合は消えます)")) reset(); }}>最初からやり直す</button>
                {hasUnity("escape") && (
                  <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={() => switchEngine("escape", engine === "unity" ? "three" : "unity")}>
                    {engine === "unity" ? "軽い版(SVG)で遊ぶ" : "Unity版で遊ぶ"}
                  </button>
                )}
                <button className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100" onClick={() => setMenu(false)}>閉じる</button>
              </div>
            </div>
          </Overlay>
        )}
      </div>

      {/* メッセージ */}
      <div className="mt-2 min-h-[4.5rem] rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm leading-relaxed text-gray-800" aria-live="polite">
        {s.sel && (
          <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent">
            <svg viewBox="0 0 100 100" className="h-4 w-4">{art.items[s.sel]}</svg>{L.items[s.sel].name}を選択中
          </div>
        )}
        <p key={save.msg} className="esc-up whitespace-pre-line">{save.msg || <span className="text-gray-400">気になるところをタップして調べよう。</span>}</p>
      </div>

      {/* 持ち物 */}
      <div className="mt-2 grid grid-cols-8 gap-1.5" aria-label="持ち物">
        {Array.from({ length: 8 }, (_, i) => {
          const id = s.inv[i];
          if (!id) return <div key={i} className="aspect-square rounded-md border border-dashed border-gray-300 bg-gray-50" />;
          const sel = s.sel === id;
          return (
            <button key={id} onClick={() => tapItem(id)} aria-pressed={sel} title={L.items[id].name} aria-label={L.items[id].name}
              className={`relative aspect-square rounded-md border bg-white p-1 transition ${sel ? "border-accent ring-2 ring-accent" : "border-gray-300 hover:border-gray-500"}`}>
              <svg viewBox="0 0 100 100" className={`h-full w-full ${fresh === id ? "esc-pop" : ""}`} onAnimationEnd={() => setFresh(null)}>{art.items[id]}</svg>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-gray-500">
        アイテムはタップで選び、選んだまま使いたい場所をタップ。選んでいるアイテムをもう一度タップすると、調べたり組み合わせたりできます。
      </p>
    </div>
  );
}

function NavBtn({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label={side === "left" ? "左を向く" : "右を向く"}
      className={`absolute top-1/2 flex h-12 w-9 -translate-y-1/2 items-center justify-center bg-black/40 text-white backdrop-blur hover:bg-black/60 ${side === "left" ? "left-0 rounded-r-lg" : "right-0 rounded-l-lg"}`}>
      <svg viewBox="0 0 20 20" className="h-5 w-5"><path d={side === "left" ? "M13 4l-6 6 6 6" : "M7 4l6 6-6 6"} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  );
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="esc-fade absolute inset-0 z-10 overflow-y-auto bg-gray-950/80 text-center text-white backdrop-blur-[2px]"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="flex min-h-full flex-col items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
        {children}
      </div>
    </div>
  );
}
