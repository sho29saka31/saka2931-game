"use client";
import { useEffect, useState } from "react";
import { QUALITY_LABEL, loadQuality, saveQuality, type QualityPref } from "./quality";

const ORDER: QualityPref[] = ["auto", "low", "mid", "high", "ultra"];

/** 画質の選択。木や草の量は次に読み込んだときから変わる。 */
export function QualityMenu({ onChange }: { onChange: (q: QualityPref) => void }) {
  const [q, setQ] = useState<QualityPref>("auto");
  useEffect(() => { setQ(loadQuality()); }, []);
  return (
    <label className="flex items-center gap-1.5 text-sm text-gray-700">
      画質
      <select
        className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm"
        value={q}
        onChange={(e) => {
          const v = e.target.value as QualityPref;
          setQ(v); saveQuality(v); onChange(v);
        }}
      >
        {ORDER.map((k) => <option key={k} value={k}>{QUALITY_LABEL[k]}</option>)}
      </select>
    </label>
  );
}

/** 右上に出す小さな表示(フレームレートと、いま使っている画質)。 */
export function FpsBadge({ fps, level, scale }: { fps: number; level: string; scale: number }) {
  return (
    <div className="pointer-events-none absolute bottom-1 right-2 font-mono text-[10px] text-white/70">
      {fps} fps / {level}{scale < 1 ? ` ${Math.round(scale * 100)}%` : ""}
    </div>
  );
}
