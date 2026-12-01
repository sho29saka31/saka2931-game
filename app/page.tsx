import Link from "next/link";
import { pageMetadata } from "./lib/seo";
import { Catalog } from "./components/Catalog";
import { categories, games } from "./games";

export const metadata = pageMetadata({ title: "game - 無料のブラウザゲーム集", description: "ひと休みに遊べる小さなゲームを置いています。記録は、お使いのブラウザにだけ保存されます。", path: "/" });

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-14">
      <p className="font-mono text-xs text-accent">game.saka2931.jp</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-gray-900">game</h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-gray-600">ひと休みに遊べる小さなゲームを置いています。記録は、お使いのブラウザにだけ保存されます。</p>
      <div className="mt-10">
        <Catalog items={games} categories={categories} />
      </div>
      <section className="mt-12">
        <h2 className="border-b border-gray-900 pb-2 text-sm font-bold text-gray-900">Scratch作品</h2>
        <Link href="/scratch" className="group flex items-baseline gap-4 border-b border-gray-200 py-3 hover:bg-gray-100/70">
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-gray-900 group-hover:text-accent">Scratch で作った作品集</span>
            <span className="mt-0.5 block text-sm text-gray-500">Scratch で作ったゲームを、このサイトの中でそのまま遊べます</span>
          </span>
          <span aria-hidden className="text-gray-300 group-hover:text-accent">→</span>
        </Link>
      </section>
    </main>
  );
}
