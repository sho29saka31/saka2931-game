"use client";
import { useEffect, useMemo, useState } from "react";
import { btn } from "../components/GameShell";
import { generate, isSolved, STAGES, targetsOf, trace, type Level } from "./logic";

const KEY = "beam-cleared";
const U = 10; // 1マスの大きさ(SVG座標)
type Progress = { [stage: number]: number }; // ステージ → 最少タップ数

function loadRecord(): Progress {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Progress; } catch { return {}; }
}

export default function Client() {
  const [record, setRecord] = useState<Progress>({});
  const [stage, setStage] = useState<number | null>(null);
  const [showList, setShowList] = useState(false);
  useEffect(() => {
    const r = loadRecord();
    setRecord(r);
    // 前回の続き: まだクリアしていない最初のステージ
    let s = 1;
    while (s < STAGES && r[s] !== undefined) s++;
    setStage(s);
  }, []);

  const clear = (s: number, taps: number) => {
    setRecord((cur) => {
      if (cur[s] !== undefined && cur[s] <= taps) return cur;
      const next = { ...cur, [s]: taps };
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* 保存できなくても遊べる */ }
      return next;
    });
  };
  const unlocked = (s: number) => s === 1 || record[s - 1] !== undefined || record[s] !== undefined;
  const clearedCount = Object.keys(record).length;

  if (stage === null) return <div className="mx-auto aspect-square max-w-sm rounded-xl bg-gray-900" />;

  return (
    <div className="mx-auto max-w-sm">
      {showList ? (
        <div>
          <div className="mb-3 flex items-center justify-between text-sm">
            <div>クリア <b className="text-lg">{clearedCount}</b> / {STAGES}</div>
            <button className={btn} onClick={() => setShowList(false)}>戻る</button>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: STAGES }, (_, i) => i + 1).map((s) => {
              const open = unlocked(s), done = record[s] !== undefined;
              return (
                <button key={s} disabled={!open} onClick={() => { setStage(s); setShowList(false); }}
                  className={`flex aspect-square flex-col items-center justify-center rounded-md border text-sm font-bold ${done ? "border-amber-400 bg-amber-50 text-amber-700" : open ? "border-gray-300 bg-white text-gray-800 hover:border-accent" : "border-gray-200 bg-gray-100 text-gray-300"} ${s === stage ? "ring-2 ring-accent" : ""}`}>
                  {s}
                  <span className="font-mono text-[10px] font-normal">{done ? `${record[s]}手` : open ? "" : "🔒"}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-gray-500">1つクリアすると、次のステージが遊べるようになります。</p>
        </div>
      ) : (
        <Board key={stage} stage={stage} best={record[stage]} onClear={(t) => clear(stage, t)}
          onNext={stage < STAGES ? () => setStage(stage + 1) : undefined} onList={() => setShowList(true)} />
      )}
    </div>
  );
}

function Board({ stage, best, onClear, onNext, onList }: { stage: number; best?: number; onClear: (taps: number) => void; onNext?: () => void; onList: () => void }) {
  const level: Level = useMemo(() => generate(stage), [stage]);
  const [mirrors, setMirrors] = useState<number[]>(level.start);
  const [taps, setTaps] = useState(0);
  const beam = useMemo(() => trace(level, mirrors), [level, mirrors]);
  const targets = useMemo(() => targetsOf(level), [level]);
  const solved = isSolved(level, mirrors);
  useEffect(() => { if (solved) onClear(taps); }, [solved]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = level.size;
  const rotate = (i: number) => {
    if (solved) return;
    setMirrors((m) => { const next = m.slice(); next[i] += 1; return next; });
    setTaps((t) => t + 1);
  };
  const reset = () => { setMirrors(level.start); setTaps(0); };
  const pts = beam.points.map(([x, y]) => `${x * U},${y * U}`).join(" ");
  const litCount = targets.filter((i) => beam.lit.has(i)).length;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2 text-sm">
        <div>
          ステージ <b className="text-lg">{stage}</b>
          <span className="ml-3 text-gray-500">タップ {taps}{best !== undefined && ` / ベスト ${best}`}</span>
        </div>
        <div className="flex gap-2">
          <button className={btn} onClick={reset}>やり直す</button>
          <button className={btn} onClick={onList}>一覧</button>
        </div>
      </div>
      <div className="relative rounded-xl bg-gray-900 p-2">
        <svg viewBox={`-1 -1 ${n * U + 2} ${n * U + 2}`} className="block w-full touch-manipulation select-none">
          <defs>
            <filter id="beam-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.2" /></filter>
          </defs>
          {level.cells.map((c, i) => {
            const x = (i % n) * U, y = Math.floor(i / n) * U;
            return <rect key={`b${i}`} x={x + 0.4} y={y + 0.4} width={U - 0.8} height={U - 0.8} rx={1.2}
              fill={c.t === "wall" ? "#4b5563" : "#1f2937"} />;
          })}
          {level.cells.map((c, i) => {
            if (c.t !== "wall") return null;
            const x = (i % n) * U, y = Math.floor(i / n) * U;
            return <path key={`w${i}`} d={`M${x + 2} ${y + 8}L${x + 8} ${y + 2}M${x + 2} ${y + 5}L${x + 5} ${y + 2}M${x + 5} ${y + 8}L${x + 8} ${y + 5}`} stroke="#6b7280" strokeWidth={0.6} />;
          })}
          <polyline points={pts} fill="none" stroke="#fb923c" strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" opacity={0.55} filter="url(#beam-glow)" />
          <polyline points={pts} fill="none" stroke="#fff7ed" strokeWidth={0.8} strokeLinejoin="round" strokeLinecap="round" />
          {level.cells.map((c, i) => {
            const x = (i % n) * U, y = Math.floor(i / n) * U, cx = x + U / 2, cy = y + U / 2;
            if (c.t === "target") {
              const on = beam.lit.has(i);
              return (
                <g key={`t${i}`}>
                  <circle cx={cx} cy={cy} r={3.2} fill={on ? "#fbbf24" : "none"} stroke={on ? "#fde68a" : "#9ca3af"} strokeWidth={0.8} style={{ transition: "fill .2s" }} />
                  <circle cx={cx} cy={cy} r={1.2} fill={on ? "#fffbeb" : "#9ca3af"} />
                </g>
              );
            }
            if (c.t === "src") {
              const a = [0, 90, 180, 270][c.d];
              return (
                <g key={`s${i}`} transform={`rotate(${a} ${cx} ${cy})`}>
                  <rect x={x + 1.5} y={y + 1.5} width={U - 3} height={U - 3} rx={1.5} fill="#c2410c" />
                  <path d={`M${cx - 1.5} ${cy - 2.2}L${cx + 2.2} ${cy}L${cx - 1.5} ${cy + 2.2}Z`} fill="#fff" />
                </g>
              );
            }
            if (c.t === "mirror") {
              const deg = mirrors[i] * 90;
              return (
                <g key={`m${i}`} onClick={c.fixed ? undefined : () => rotate(i)} className={c.fixed ? "" : "cursor-pointer"}
                  role={c.fixed ? undefined : "button"} aria-label={c.fixed ? "固定の鏡" : `鏡を回す`}>
                  <rect x={x} y={y} width={U} height={U} fill="transparent" />
                  {!c.fixed && <circle cx={cx} cy={cy} r={4.3} fill="none" stroke="#374151" strokeWidth={0.5} />}
                  <line x1={x + 2} y1={y + 8} x2={x + 8} y2={y + 2} stroke={c.fixed ? "#6b7280" : "#e5e7eb"} strokeWidth={1.3} strokeLinecap="round"
                    style={{ transformBox: "fill-box", transformOrigin: "center", transform: `rotate(${deg}deg)`, transition: "transform .16s ease-out" }} />
                  {c.fixed && <circle cx={cx} cy={cy} r={0.9} fill="#9ca3af" />}
                </g>
              );
            }
            return null;
          })}
        </svg>
        {solved && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-gray-900/80 text-white">
            <div className="text-2xl font-bold">ステージ {stage} クリア</div>
            <div className="text-sm text-gray-300">{taps} タップで全部の的に光が届きました</div>
            <div className="flex gap-2">
              <button className={btn} onClick={reset}>もう一度</button>
              {onNext ? <button className={btn} onClick={onNext}>次のステージ</button> : <button className={btn} onClick={onList}>一覧へ</button>}
            </div>
          </div>
        )}
      </div>
      <div className="mt-2 text-right font-mono text-xs text-gray-500">的 {litCount} / {targets.length}</div>
      <p className="mt-2 text-xs leading-relaxed text-gray-500">
        鏡をタップすると向きが変わります(<span className="font-mono">/</span> と <span className="font-mono">\</span>)。オレンジの光源から出た光を、すべての的に通せばクリア。灰色の鏡は動かせません。全{STAGES}ステージ。
      </p>
    </div>
  );
}
