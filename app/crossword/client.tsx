"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { PUZZLES, type Puzzle, type Word } from "./puzzles";

const KEY = "crossword-cleared";
const SMALL: { [k: string]: string } = { ぁ: "あ", ぃ: "い", ぅ: "う", ぇ: "え", ぉ: "お", っ: "つ", ゃ: "や", ゅ: "ゆ", ょ: "よ", ゎ: "わ" };
/** カタカナはひらがなに、小さい字は大きい字にそろえる */
const normalize = (s: string) =>
  [...s.replace(/\s/g, "")].map((c) => {
    const code = c.charCodeAt(0);
    const h = code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : c;
    return SMALL[h] ?? h;
  });

type Numbered = Word & { no: number; cells: number[] };

function layout(p: Puzzle) {
  const answer = p.cells.join("").split("").map((c) => (c === "＃" ? "" : c));
  // 番号は左上から順に、単語の始まりのマスへ振る
  const starts = [...new Set(p.words.map((w) => w.y * p.w + w.x))].sort((a, b) => a - b);
  const numberOf = new Map(starts.map((s, i) => [s, i + 1]));
  const words: Numbered[] = p.words.map((w) => ({
    ...w,
    no: numberOf.get(w.y * p.w + w.x)!,
    cells: normalize(w.word).map((_, k) => (w.y + (w.dir === "down" ? k : 0)) * p.w + w.x + (w.dir === "across" ? k : 0)),
  }));
  words.sort((a, b) => a.no - b.no);
  return { answer, words, numberOf };
}

export default function Client() {
  const [index, setIndex] = useState(0);
  const [cleared, setCleared] = useState<number[]>([]);
  useEffect(() => {
    try {
      const c = JSON.parse(localStorage.getItem(KEY) ?? "[]") as number[];
      setCleared(c);
      const first = PUZZLES.findIndex((_, i) => !c.includes(i));
      setIndex(first < 0 ? 0 : first);
    } catch { /* 保存できなくても遊べる */ }
  }, []);
  const markCleared = (i: number) => setCleared((c) => {
    if (c.includes(i)) return c;
    const n = [...c, i];
    try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* 保存できなくても遊べる */ }
    return n;
  });

  return (
    <div className="mx-auto max-w-md">
      <div className="mb-4 flex flex-wrap gap-1.5">
        {PUZZLES.map((_, i) => (
          <button key={i} aria-pressed={index === i} onClick={() => setIndex(i)}
            className={`h-9 min-w-9 rounded-md border px-2 text-sm font-bold ${index === i ? "border-accent bg-accent text-white" : cleared.includes(i) ? "border-amber-400 bg-amber-50 text-amber-700" : "border-gray-300 bg-white text-gray-700"}`}>
            {i + 1}{cleared.includes(i) && index !== i ? "✓" : ""}
          </button>
        ))}
      </div>
      <Board key={index} puzzle={PUZZLES[index]} no={index + 1} onClear={() => markCleared(index)}
        onNext={index < PUZZLES.length - 1 ? () => setIndex(index + 1) : undefined} />
    </div>
  );
}

function Board({ puzzle, no, onClear, onNext }: { puzzle: Puzzle; no: number; onClear: () => void; onNext?: () => void }) {
  const { answer, words, numberOf } = useMemo(() => layout(puzzle), [puzzle]);
  const [fill, setFill] = useState<string[]>(() => answer.map(() => ""));
  const [sel, setSel] = useState<Numbered>(words[0]);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [checked, setChecked] = useState(false);
  const [hints, setHints] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const solved = answer.every((a, i) => a === fill[i]);
  useEffect(() => { if (solved) onClear(); }, [solved]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (w: Numbered, focus = true) => {
    setSel(w); setMessage("");
    setDraft(w.cells.map((c) => fill[c] || "").join(""));
    if (focus) setTimeout(() => inputRef.current?.focus(), 0);
  };
  const tapCell = (i: number) => {
    const hits = words.filter((w) => w.cells.includes(i));
    if (!hits.length) return;
    // 同じマスを続けて押すと、ヨコとタテを切り替える
    const next = hits.length > 1 && hits.includes(sel) ? hits.find((w) => w !== sel)! : hits.find((w) => w.dir === sel.dir) ?? hits[0];
    choose(next);
  };

  const submit = () => {
    const chars = normalize(draft);
    if (chars.length !== sel.cells.length) { setMessage(`${sel.cells.length}文字で入れてください(いまは${chars.length}文字)`); return; }
    if (chars.some((c) => !/^[ぁ-ゖー]$/.test(c))) { setMessage("ひらがなかカタカナで入れてください"); return; }
    setFill((f) => { const n = f.slice(); sel.cells.forEach((c, k) => { n[c] = chars[k]; }); return n; });
    setChecked(false); setMessage("");
    // 次のまだ埋まっていない単語へ
    const after = fill.slice(); sel.cells.forEach((c, k) => { after[c] = chars[k]; });
    const open = words.filter((w) => w.cells.some((c) => !after[c]));
    const next = open.find((w) => w.no > sel.no || (w.no === sel.no && w.dir !== sel.dir)) ?? open[0];
    if (next) { setSel(next); setDraft(next.cells.map((c) => after[c] || "").join("")); } else setDraft("");
  };
  const clearWord = () => {
    setFill((f) => { const n = f.slice(); sel.cells.forEach((c) => { n[c] = ""; }); return n; });
    setDraft(""); setChecked(false);
  };
  const hint = () => {
    const c = sel.cells.find((c) => fill[c] !== answer[c]);
    if (c === undefined) return;
    const n = fill.slice(); n[c] = answer[c];
    setFill(n); setHints((h) => h + 1);
    setDraft(sel.cells.map((x) => n[x] || "").join(""));
  };

  const across = words.filter((w) => w.dir === "across"), down = words.filter((w) => w.dir === "down");
  const done = (w: Numbered) => w.cells.every((c) => fill[c]);
  const wrongCount = checked ? answer.filter((a, i) => a && fill[i] && fill[i] !== a).length : 0;

  const clueList = (title: string, list: Numbered[]) => (
    <div>
      <h3 className="border-b border-gray-900 pb-1 text-sm font-bold">{title}</h3>
      <ol className="mt-1 space-y-0.5">
        {list.map((w) => (
          <li key={`${w.dir}${w.no}`}>
            <button onClick={() => choose(w, false)}
              className={`w-full rounded px-1.5 py-1 text-left text-sm leading-snug ${w === sel ? "bg-orange-100" : "hover:bg-gray-100"} ${done(w) ? "text-gray-400" : "text-gray-800"}`}>
              <span className="mr-1.5 font-mono text-xs font-bold">{w.no}</span>{w.clue}<span className="ml-1 font-mono text-xs text-gray-400">({w.cells.length})</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );

  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-sm">
        <div>問題 <b className="text-lg">{no}</b><span className="ml-3 text-gray-500">{words.length}語{hints > 0 && ` / ヒント ${hints}`}</span></div>
        <div className="flex gap-2">
          <button className={btn} onClick={() => setChecked(true)} disabled={solved}>答え合わせ</button>
          <button className={btn} onClick={() => { setFill(answer.map(() => "")); setDraft(""); setChecked(false); setHints(0); }}>消す</button>
        </div>
      </div>
      <div className="mx-auto grid gap-px rounded-md border-2 border-gray-900 bg-gray-900" style={{ gridTemplateColumns: `repeat(${puzzle.w}, minmax(0, 1fr))`, maxWidth: puzzle.w * 44 }}>
        {answer.map((a, i) => {
          if (!a) return <div key={i} className="aspect-square bg-gray-900" />;
          const inSel = sel.cells.includes(i);
          const wrong = checked && fill[i] && fill[i] !== a;
          return (
            <button key={i} onClick={() => tapCell(i)} aria-label={`マス ${fill[i] || "空き"}`}
              className={`relative flex aspect-square items-center justify-center text-base sm:text-lg ${inSel ? "bg-orange-100" : solved ? "bg-amber-50" : "bg-white"} ${wrong ? "text-red-600" : "text-gray-900"}`}>
              {numberOf.has(i) && <span className="absolute left-0.5 top-0 font-mono text-[9px] leading-tight text-gray-500">{numberOf.get(i)}</span>}
              {fill[i]}
            </button>
          );
        })}
      </div>
      {solved ? (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-4 py-3">
          <div><div className="font-bold">全部そろいました！</div><div className="text-xs text-gray-500">{hints > 0 ? `ヒント ${hints} 回` : "ヒントなしでクリア"}</div></div>
          {onNext && <button className={btn} onClick={onNext}>次の問題</button>}
        </div>
      ) : (
        <form className="mt-4 rounded-lg border border-gray-300 bg-white p-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="text-sm"><b className="text-accent">{sel.dir === "across" ? "ヨコ" : "タテ"} {sel.no}</b> {sel.clue} <span className="font-mono text-xs text-gray-400">({sel.cells.length}文字)</span></div>
          <div className="mt-2 flex gap-2">
            <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={"○".repeat(sel.cells.length)} lang="ja" autoComplete="off"
              className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2 text-base tracking-widest focus:border-accent focus:outline-none" />
            <button type="submit" className={btn}>入れる</button>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-xs text-red-600">{message || (checked ? (wrongCount ? `${wrongCount}マスちがっています` : "いまのところ全部あっています") : "")}</span>
            <span className="flex shrink-0 gap-3 text-xs">
              <button type="button" className="text-gray-500 underline hover:text-accent" onClick={hint}>1文字ヒント</button>
              <button type="button" className="text-gray-500 underline hover:text-accent" onClick={clearWord}>この語を消す</button>
            </span>
          </div>
        </form>
      )}
      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        {clueList("ヨコのカギ", across)}
        {clueList("タテのカギ", down)}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-gray-500">
        マスかカギを選んで、答えをひらがな(カタカナでも可)で入れます。小さい「ゃ」「っ」などは大きい字として1マスに入ります。同じマスを続けて押すと、ヨコとタテが切り替わります。
      </p>
    </div>
  );
}
