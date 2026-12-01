"use client";
import { useCallback, useEffect, useState } from "react";
import { btn } from "../components/GameShell";
import { conflicts, generate, LEVELS, type Grid, type LevelId } from "./logic";

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const bestKey = (l: LevelId) => `sudoku-best-${l}`;
type Snapshot = { values: Grid; notes: number[][] };

export default function Client() {
  const [level, setLevel] = useState<LevelId>("easy");
  const [given, setGiven] = useState<Grid | null>(null);
  const [solution, setSolution] = useState<Grid>([]);
  const [values, setValues] = useState<Grid>(Array(81).fill(0));
  const [notes, setNotes] = useState<number[][]>(() => Array.from({ length: 81 }, () => []));
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [memo, setMemo] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [doneMs, setDoneMs] = useState<number | null>(null);
  const [best, setBest] = useState<number | null>(null);

  const newGame = useCallback((l: LevelId) => {
    const { puzzle, solution } = generate(l);
    setGiven(puzzle); setSolution(solution); setValues(puzzle.slice());
    setNotes(Array.from({ length: 81 }, () => [])); setHistory([]);
    setSel(null); setDoneMs(null); setStartedAt(Date.now()); setNow(Date.now());
  }, []);
  useEffect(() => { newGame(level); }, [level, newGame]);
  useEffect(() => {
    try { const v = localStorage.getItem(bestKey(level)); setBest(v === null ? null : Number(v)); } catch { setBest(null); }
  }, [level]);
  useEffect(() => {
    if (doneMs !== null) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [doneMs]);

  const solved = !!given && values.every((v, i) => v === solution[i]);
  useEffect(() => {
    if (!solved || doneMs !== null) return;
    const ms = Date.now() - startedAt;
    setDoneMs(ms); setSel(null);
    if (best === null || ms < best) { setBest(ms); try { localStorage.setItem(bestKey(level), String(ms)); } catch { /* 保存できなくても遊べる */ } }
  }, [solved, doneMs, startedAt, best, level]);

  const bad = conflicts(values);
  const editable = (i: number) => !!given && given[i] === 0 && !solved;

  const input = useCallback((v: number) => {
    if (sel === null || !given || given[sel] !== 0 || solved) return;
    setHistory((h) => [...h.slice(-200), { values, notes }]);
    if (memo && v !== 0) {
      if (values[sel]) return;
      setNotes((ns) => { const n = ns.slice(); n[sel] = n[sel].includes(v) ? n[sel].filter((x) => x !== v) : [...n[sel], v].sort(); return n; });
      return;
    }
    const nextV = values.slice(); nextV[sel] = nextV[sel] === v ? 0 : v;
    setValues(nextV);
    if (v !== 0) {
      // 置いた数字は、同じ行・列・ブロックのメモから消す
      setNotes((ns) => ns.map((n, i) => (i === sel ? [] : n.includes(v) && sameGroup(i, sel) ? n.filter((x) => x !== v) : n)));
    } else setNotes((ns) => { const n = ns.slice(); n[sel] = []; return n; });
  }, [sel, given, solved, memo, values, notes]);

  const undo = () => { const last = history[history.length - 1]; if (!last || solved) return; setValues(last.values); setNotes(last.notes); setHistory((h) => h.slice(0, -1)); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[1-9]$/.test(e.key)) { input(Number(e.key)); return; }
      if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") { input(0); return; }
      const mv: { [k: string]: number } = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 };
      if (mv[e.key] !== undefined) {
        e.preventDefault();
        setSel((s) => { const c = s ?? 40, n = c + mv[e.key]; if (n < 0 || n > 80) return c; if (Math.abs(mv[e.key]) === 1 && Math.floor(n / 9) !== Math.floor(c / 9)) return c; return n; });
      }
      if (e.key === "m") setMemo((m) => !m);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [input]);

  if (!given) return <div className="mx-auto aspect-square max-w-sm rounded-xl bg-gray-100" />;
  const selV = sel !== null ? values[sel] : 0;
  const remaining = (v: number) => 9 - values.filter((x) => x === v).length;

  return (
    <div className="mx-auto max-w-sm">
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2">
        {LEVELS.map((l) => (
          <button key={l.id} aria-pressed={level === l.id} onClick={() => setLevel(l.id)}
            className={`border-b-2 px-1 pb-1 text-sm ${level === l.id ? "border-accent font-bold text-accent" : "border-transparent text-gray-500 hover:text-gray-900"}`}>
            {l.name}
          </button>
        ))}
      </div>
      <div className="mb-3 flex items-center justify-between text-sm">
        <div><span className="font-mono text-lg font-bold">{fmt(doneMs ?? Math.max(0, now - startedAt))}</span><span className="ml-3 text-gray-500">ベスト {best === null ? "-" : fmt(best)}</span></div>
        <button className={btn} onClick={() => newGame(level)}>新しい問題</button>
      </div>
      <div className="grid grid-cols-9 overflow-hidden rounded-lg border-2 border-gray-900 bg-white" role="grid" aria-label="数独の盤面">
        {values.map((v, i) => {
          const r = Math.floor(i / 9), c = i % 9;
          const related = sel !== null && sameGroup(i, sel);
          const same = selV !== 0 && v === selV;
          const isGiven = given[i] !== 0;
          const bg = i === sel ? "bg-orange-200" : same ? "bg-orange-100" : related ? "bg-gray-100" : "bg-white";
          return (
            <button key={i} onClick={() => setSel(i)} aria-label={`${r + 1}行${c + 1}列 ${v || "空き"}`}
              className={`relative flex aspect-square items-center justify-center text-lg sm:text-xl ${bg} ${c % 3 === 2 && c < 8 ? "border-r-2 border-r-gray-900" : c < 8 ? "border-r border-r-gray-300" : ""} ${r % 3 === 2 && r < 8 ? "border-b-2 border-b-gray-900" : r < 8 ? "border-b border-b-gray-300" : ""} ${bad.has(i) && !isGiven ? "text-red-600" : isGiven ? "font-bold text-gray-900" : "text-accent"}`}>
              {v ? v : notes[i].length > 0 && (
                <span className="absolute inset-0.5 grid grid-cols-3 text-[9px] leading-none text-gray-500 sm:text-[10px]">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n} className="flex items-center justify-center">{notes[i].includes(n) ? n : ""}</span>)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {solved ? (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-4 py-3">
          <div><div className="font-bold">完成！ {fmt(doneMs ?? 0)}</div><div className="text-xs text-gray-500">{best === doneMs ? "ベスト更新" : "おつかれさまでした"}</div></div>
          <button className={btn} onClick={() => newGame(level)}>次の問題</button>
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-9 gap-1">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <button key={n} onClick={() => input(n)} disabled={sel === null || !editable(sel)}
                className={`flex aspect-[3/4] flex-col items-center justify-center rounded-md border text-lg font-bold disabled:opacity-40 ${remaining(n) === 0 ? "border-gray-200 bg-gray-50 text-gray-300" : memo ? "border-gray-300 bg-white text-gray-500" : "border-gray-300 bg-white text-gray-900 hover:border-accent"}`}>
                {n}<span className="font-mono text-[9px] font-normal text-gray-400">{remaining(n)}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <button className={`rounded-md border px-3 py-2 text-sm ${memo ? "border-accent bg-orange-50 font-bold text-accent" : "border-gray-300 bg-white text-gray-700"}`} onClick={() => setMemo((m) => !m)} aria-pressed={memo}>メモ {memo ? "ON" : "OFF"}</button>
            <button className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 disabled:opacity-40" onClick={() => input(0)} disabled={sel === null || !editable(sel)}>消す</button>
            <button className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 disabled:opacity-40" onClick={undo} disabled={history.length === 0}>戻す</button>
          </div>
        </>
      )}
      <p className="mt-3 text-xs leading-relaxed text-gray-500">
        どの行・列・3×3のブロックにも1〜9が1つずつ入るように数字を埋めます。答えは1通りだけです。マスを選んで下の数字をタップ(PC は数字キー、矢印キーで移動、M でメモ切り替え)。同じ数字が重なると赤くなります。
      </p>
    </div>
  );
}

function sameGroup(a: number, b: number) {
  const ra = Math.floor(a / 9), ca = a % 9, rb = Math.floor(b / 9), cb = b % 9;
  return ra === rb || ca === cb || (Math.floor(ra / 3) === Math.floor(rb / 3) && Math.floor(ca / 3) === Math.floor(cb / 3));
}
