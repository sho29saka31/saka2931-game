"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { count, cpuMove, flips, initial, LEVELS, moves, play, type Board } from "./logic";

const ME = 1, CPU = 2;
type State = { board: Board; turn: number; last: number | null; flipped: number[]; note: string };
const fresh = (): State => ({ board: initial(), turn: ME, last: null, flipped: [], note: "" });

export default function Client() {
  const [level, setLevel] = useState(2);
  const [s, setS] = useState<State>(fresh);
  const [history, setHistory] = useState<State[]>([]);
  const [showHints, setShowHints] = useState(true);
  const recorded = useRef(false);

  const myMoves = s.turn === ME ? moves(s.board, ME) : [];
  const over = moves(s.board, ME).length === 0 && moves(s.board, CPU).length === 0;
  const black = count(s.board, ME), white = count(s.board, CPU);

  const advance = useCallback((board: Board, mover: number, at: number, flipped: number[]): State => {
    const next = mover === ME ? CPU : ME;
    if (moves(board, next).length) return { board, turn: next, last: at, flipped, note: "" };
    if (moves(board, mover).length) return { board, turn: mover, last: at, flipped, note: mover === ME ? "CPU は置ける場所がないのでパス" : "置ける場所がないのでパス" };
    return { board, turn: 0, last: at, flipped, note: "" };
  }, []);

  const put = (i: number) => {
    if (s.turn !== ME || !myMoves.includes(i)) return;
    const f = flips(s.board, i, ME);
    setHistory((h) => [...h, s]);
    setS(advance(play(s.board, i, ME), ME, i, f));
  };

  // CPU の番
  useEffect(() => {
    if (s.turn !== CPU) return;
    const id = setTimeout(() => {
      const m = cpuMove(s.board, CPU, level);
      if (m === null) return;
      setS(advance(play(s.board, m, CPU), CPU, m, flips(s.board, m, CPU)));
    }, 550);
    return () => clearTimeout(id);
  }, [s, level, advance]);

  // 勝ち数(強さごと、ブラウザに保存)
  const [winCount, setWinCount] = useState(0);
  useEffect(() => {
    try { setWinCount(Number(localStorage.getItem(`reversi-wins-${level}`) ?? 0)); } catch { setWinCount(0); }
  }, [level]);
  useEffect(() => {
    if (!over) { recorded.current = false; return; }
    if (recorded.current) return;
    recorded.current = true;
    if (black > white) {
      setWinCount((w) => { try { localStorage.setItem(`reversi-wins-${level}`, String(w + 1)); } catch { /* 保存できなくても遊べる */ } return w + 1; });
    }
  }, [over, black, white, level]);

  const restart = () => { setS(fresh()); setHistory([]); recorded.current = false; };
  // 自分の手の前まで戻す(CPU の手もまとめて取り消す)
  const undo = () => {
    if (s.turn === CPU) return;
    const prev = history[history.length - 1];
    if (!prev) return;
    setS(prev); setHistory((h) => h.slice(0, -1));
  };

  const result = over ? (black > white ? "あなたの勝ち！" : black < white ? "CPU の勝ち" : "引き分け") : null;

  return (
    <div className="mx-auto max-w-sm">
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2">
        {LEVELS.map((l) => (
          <button key={l.id} aria-pressed={level === l.id} onClick={() => { setLevel(l.id); restart(); }}
            className={`border-b-2 px-1 pb-1 text-sm ${level === l.id ? "border-accent font-bold text-accent" : "border-transparent text-gray-500 hover:text-gray-900"}`}>
            CPU {l.name}
          </button>
        ))}
      </div>
      <div className="mb-3 flex items-center justify-between text-sm">
        <div className="flex items-center gap-4">
          <span className={`flex items-center gap-1.5 ${s.turn === ME ? "font-bold" : ""}`}><span className="inline-block h-4 w-4 rounded-full bg-gray-900" />あなた {black}</span>
          <span className={`flex items-center gap-1.5 ${s.turn === CPU ? "font-bold" : ""}`}><span className="inline-block h-4 w-4 rounded-full border border-gray-400 bg-white" />CPU {white}</span>
        </div>
        <span className="text-gray-500">勝ち {winCount}</span>
      </div>
      <div className="relative">
        <div className="grid grid-cols-8 gap-px rounded-lg border-4 border-emerald-900 bg-emerald-900" role="grid" aria-label="リバーシの盤面">
          {s.board.map((v, i) => {
            const can = myMoves.includes(i);
            const flipped = s.flipped.includes(i);
            return (
              <button key={i} onClick={() => put(i)} disabled={!can} aria-label={`${Math.floor(i / 8) + 1}行${(i % 8) + 1}列 ${v === ME ? "黒" : v === CPU ? "白" : can ? "置ける" : "空き"}`}
                className="relative flex aspect-square items-center justify-center bg-emerald-600 disabled:cursor-default">
                {v !== 0 && (
                  <span key={`${i}-${v}`} className={`block h-[82%] w-[82%] rounded-full shadow-[inset_0_-2px_3px_rgba(0,0,0,0.35)] ${v === ME ? "bg-gray-900" : "bg-white"} ${flipped || s.last === i ? "animate-[pop_.28s_ease-out]" : ""}`} />
                )}
                {can && showHints && <span className="block h-[22%] w-[22%] rounded-full bg-black/25" />}
                {s.last === i && <span className="absolute right-[12%] top-[12%] h-1.5 w-1.5 rounded-full bg-red-500" />}
              </button>
            );
          })}
        </div>
        {result && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-lg bg-white/85">
            <div className="text-2xl font-bold">{result}</div>
            <div className="text-sm text-gray-600">黒 {black} − 白 {white}</div>
            <button className={btn} onClick={restart}>もう一局</button>
          </div>
        )}
      </div>
      <div className="mt-2 h-5 text-center text-sm text-gray-600">{s.note || (s.turn === CPU ? "CPU が考えています…" : s.turn === ME ? "あなたの番です" : "")}</div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={showHints} onChange={(e) => setShowHints(e.target.checked)} />置ける場所を表示</label>
        <div className="flex gap-2">
          <button className={btn} onClick={undo} disabled={s.turn === CPU || history.length === 0}>待った</button>
          <button className={btn} onClick={restart}>最初から</button>
        </div>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-gray-500">
        あなたは黒で先手です。相手の石をはさむと裏返せます。置ける場所がなければパス。最後に石が多いほうの勝ち。CPU は3段階で、「つよい」は数手先まで読み、終盤は最後まで読み切ります。
      </p>
    </div>
  );
}
