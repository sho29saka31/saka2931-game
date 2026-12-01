"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "../components/GameShell";
import { adjacent, generate, type Puzzle } from "./logic";

const SIZES = [
  { n: 5, label: "かんたん" },
  { n: 6, label: "ふつう" },
  { n: 7, label: "むずかしい" },
  { n: 8, label: "達人" },
];
const U = 10;
const bestKey = (n: number) => `onestroke-best-${n}`;
const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${Math.floor((ms % 1000) / 100)}`;

export default function Client() {
  const [size, setSize] = useState(5);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [path, setPath] = useState<number[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [doneMs, setDoneMs] = useState<number | null>(null);
  const [hints, setHints] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);

  const newPuzzle = useCallback((n: number) => {
    const p = generate(n);
    setPuzzle(p); setPath([p.start]); setStartedAt(null); setDoneMs(null); setHints(0);
  }, []);
  useEffect(() => { newPuzzle(size); }, [size, newPuzzle]);
  useEffect(() => {
    try { const v = localStorage.getItem(bestKey(size)); setBest(v === null ? null : Number(v)); } catch { setBest(null); }
  }, [size]);

  const free = puzzle ? puzzle.walls.filter((w) => !w).length : 0;
  const solved = !!puzzle && path.length === free;

  // 時間の表示
  useEffect(() => {
    if (startedAt === null || doneMs !== null) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [startedAt, doneMs]);

  // クリアしたら記録
  useEffect(() => {
    if (!solved || doneMs !== null) return;
    const ms = Date.now() - (startedAt ?? Date.now());
    setDoneMs(ms);
    if (hints === 0 && (best === null || ms < best)) {
      setBest(ms);
      try { localStorage.setItem(bestKey(size), String(ms)); } catch { /* 保存できなくても遊べる */ }
    }
  }, [solved, doneMs, startedAt, hints, best, size]);

  /** マス c へ進む。1つ前のマスなら戻る。tap のときは、通ったマスを押すとそこまで戻す。 */
  const step = useCallback((c: number, tap: boolean) => {
    if (!puzzle || solved) return;
    setPath((p) => {
      const end = p[p.length - 1];
      if (c === end) return p;
      const at = p.indexOf(c);
      if (at >= 0) {
        if (at === p.length - 2) return p.slice(0, -1);
        return tap ? p.slice(0, at + 1) : p;
      }
      if (puzzle.walls[c]) return p;
      const n = puzzle.size;
      // 指が速く動いて途中のマスを飛ばしたときは、同じ列・行ならまとめて進む
      const ex = end % n, ey = Math.floor(end / n), cx = c % n, cy = Math.floor(c / n);
      if (!adjacent(end, c, n)) {
        if (ex !== cx && ey !== cy) return p;
        const sx = Math.sign(cx - ex), sy = Math.sign(cy - ey);
        const next = p.slice();
        let x = ex, y = ey;
        while (x !== cx || y !== cy) {
          x += sx; y += sy;
          const i = y * n + x;
          if (puzzle.walls[i] || next.includes(i)) return p;
          next.push(i);
        }
        return next;
      }
      return [...p, c];
    });
    setStartedAt((s) => s ?? Date.now());
  }, [puzzle, solved]);

  const cellAt = (e: React.PointerEvent) => {
    const el = svg.current;
    if (!el || !puzzle) return -1;
    const r = el.getBoundingClientRect();
    const n = puzzle.size;
    const x = Math.floor(((e.clientX - r.left) / r.width) * n), y = Math.floor(((e.clientY - r.top) / r.height) * n);
    return x < 0 || y < 0 || x >= n || y >= n ? -1 : y * n + x;
  };

  useEffect(() => {
    const dirs: { [k: string]: [number, number] } = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const onKey = (e: KeyboardEvent) => {
      const d = dirs[e.key];
      if (!d || !puzzle) return;
      e.preventDefault();
      const n = puzzle.size, end = path[path.length - 1];
      const x = (end % n) + d[0], y = Math.floor(end / n) + d[1];
      if (x >= 0 && y >= 0 && x < n && y < n) step(y * n + x, false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [puzzle, path, step]);

  const hint = () => {
    if (!puzzle || solved) return;
    let k = 0;
    while (k < path.length && path[k] === puzzle.solution[k]) k++;
    setPath(puzzle.solution.slice(0, Math.min(k + 1, puzzle.solution.length)));
    setHints((h) => h + 1);
    setStartedAt((s) => s ?? Date.now());
  };

  if (!puzzle) return <div className="mx-auto aspect-square max-w-sm rounded-xl bg-gray-100" />;
  const n = puzzle.size;
  const center = (i: number) => [(i % n) * U + U / 2, Math.floor(i / n) * U + U / 2];
  const elapsed = doneMs ?? (startedAt ? Math.max(0, now - startedAt) : 0);
  const end = path[path.length - 1];
  const [ecx, ecy] = center(end);

  return (
    <div className="mx-auto max-w-sm">
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2">
        {SIZES.map((s) => (
          <button key={s.n} aria-pressed={size === s.n} onClick={() => setSize(s.n)}
            className={`border-b-2 px-1 pb-1 text-sm ${size === s.n ? "border-accent font-bold text-accent" : "border-transparent text-gray-500 hover:text-gray-900"}`}>
            {s.label} <span className="font-mono text-xs">{s.n}×{s.n}</span>
          </button>
        ))}
      </div>
      <div className="mb-3 flex items-center justify-between gap-2 text-sm">
        <div>
          <span className="font-mono text-lg font-bold">{fmt(elapsed)}</span>
          <span className="ml-3 text-gray-500">ベスト {best === null ? "-" : fmt(best)}</span>
        </div>
        <div className="flex gap-2">
          <button className={btn} onClick={hint} disabled={solved}>ヒント</button>
          <button className={btn} onClick={() => newPuzzle(size)}>次の盤面</button>
        </div>
      </div>
      <div className="relative rounded-xl bg-gray-200 p-2">
        <svg ref={svg} viewBox={`0 0 ${n * U} ${n * U}`} className="block w-full touch-none select-none"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); dragging.current = true; const c = cellAt(e); if (c >= 0) step(c, true); }}
          onPointerMove={(e) => { if (!dragging.current) return; const c = cellAt(e); if (c >= 0) step(c, false); }}
          onPointerUp={() => { dragging.current = false; }}
          onPointerCancel={() => { dragging.current = false; }}>
          {puzzle.walls.map((w, i) => {
            const x = (i % n) * U, y = Math.floor(i / n) * U;
            const k = path.indexOf(i);
            const fill = w ? "#374151" : k >= 0 ? `hsl(${24 - (k / free) * 30} 90% ${solved ? 62 : 70}%)` : "#ffffff";
            return <rect key={i} x={x + 0.35} y={y + 0.35} width={U - 0.7} height={U - 0.7} rx={1.4} fill={fill} style={{ transition: "fill .12s" }} />;
          })}
          <polyline points={path.map((i) => center(i).join(",")).join(" ")} fill="none" stroke="#9a3412" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" opacity={0.75} />
          {(() => { const [x, y] = center(puzzle.start); return <circle cx={x} cy={y} r={2.2} fill="#9a3412" />; })()}
          {!solved && (
            <circle cx={ecx} cy={ecy} r={2.6} fill="none" stroke="#9a3412" strokeWidth={0.7}>
              <animate attributeName="r" values="2.2;3.6;2.2" dur="1.4s" repeatCount="indefinite" />
            </circle>
          )}
        </svg>
        {solved && (
          <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-3 rounded-lg bg-white/95 px-4 py-3 shadow">
            <div>
              <div className="font-bold">クリア！ {fmt(elapsed)}</div>
              <div className="text-xs text-gray-500">{hints > 0 ? `ヒント ${hints} 回(記録には残りません)` : best === doneMs ? "ベスト更新" : "全部のマスを通れました"}</div>
            </div>
            <button className={btn} onClick={() => newPuzzle(size)}>次の盤面</button>
          </div>
        )}
      </div>
      <div className="mt-2 text-right font-mono text-xs text-gray-500">{path.length} / {free} マス</div>
      <p className="mt-2 text-xs leading-relaxed text-gray-500">
        ●のマスから指(マウス)でなぞって、白いマスを全部、一度ずつ通ってください。1つ前のマスへなぞると戻れます。通ったマスをタップすると、そこからやり直せます。PC は矢印キーでも動かせます。
      </p>
    </div>
  );
}
