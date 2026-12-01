"use client";
import { useState } from "react";

/** 押すまでは Scratch を読み込まない(ページを軽くし、外部サイトへの通信も押したときだけにする) */
export function Player({ id, title }: { id: string; title: string }) {
  const [on, setOn] = useState(false);
  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-gray-300 bg-gray-900" style={{ aspectRatio: "485 / 402" }}>
      {on ? (
        <iframe src={`https://scratch.mit.edu/projects/${id}/embed`} title={title} allowFullScreen
          className="absolute inset-0 h-full w-full border-0" />
      ) : (
        <button onClick={() => setOn(true)} className="group absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent shadow-lg transition group-hover:scale-105">
            <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7 fill-white" aria-hidden><path d="M8 5v14l11-7z" /></svg>
          </span>
          <span className="text-sm font-medium">ここで遊ぶ</span>
          <span className="text-xs text-gray-400">Scratch のプレイヤーを読み込みます</span>
        </button>
      )}
    </div>
  );
}
