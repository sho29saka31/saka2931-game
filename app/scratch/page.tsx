import Link from "next/link";
import { pageMetadata } from "../lib/seo";
import { Player } from "./Player";
import { SCRATCH_USER, SCRATCH_WORKS } from "./works";

export const metadata = pageMetadata({
  title: "Scratch作品",
  description: "Scratch で作ったゲームや作品を、このページでそのまま遊べます。",
  path: "/scratch",
});

export default function Page() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <nav className="font-mono text-xs text-gray-500">
        <Link href="/" className="hover:text-accent">game</Link> / Scratch作品
      </nav>
      <h1 className="mt-3 text-2xl font-bold tracking-tight text-gray-900">Scratch作品</h1>
      <p className="mt-2 text-sm leading-relaxed text-gray-600">
        Scratch で作った作品です。「ここで遊ぶ」を押すと、Scratch のプレイヤーが開きます。作品は Scratch(scratch.mit.edu)から読み込むため、記録や通信は Scratch 側の仕組みになります。
      </p>
      <p className="mt-3 text-sm">
        <a href={`https://scratch.mit.edu/users/${SCRATCH_USER}/`} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
          Scratch のプロフィール({SCRATCH_USER})を見る ↗
        </a>
      </p>
      <ul className="mt-8 grid gap-8 border-t border-gray-900 pt-6 sm:grid-cols-2">
        {SCRATCH_WORKS.map((w, i) => (
          <li key={w.id}>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 className="font-medium text-gray-900"><span className="mr-2 font-mono text-xs text-gray-400">{String(i + 1).padStart(2, "0")}</span>{w.title}</h2>
              <a href={`https://scratch.mit.edu/projects/${w.id}/`} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs text-gray-500 hover:text-accent">Scratchで見る ↗</a>
            </div>
            <Player id={w.id} title={w.title} />
          </li>
        ))}
      </ul>
    </main>
  );
}
