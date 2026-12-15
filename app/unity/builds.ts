// Unity で作ったゲームのビルド(public/unity/ に置いたファイル)の一覧。
// このファイルは `npm run unity:sync` が書き換える。手で直さない。
// ビルドが無いゲームは、これまでどおり three.js 版で動く。

export type UnityGameId = "circuit" | "island";
export type UnityBuild = {
  name: string;
  version: string;
  loader: string;
  data: string;
  framework: string;
  code: string;
};

export const UNITY_BUILDS: Partial<Record<UnityGameId, UnityBuild>> = {};
