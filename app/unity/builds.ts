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

export const UNITY_BUILDS: Partial<Record<UnityGameId, UnityBuild>> = {
  "circuit": {
    "name": "サンセット・サーキット",
    "version": "2d2dbcf471",
    "loader": "/unity/circuit/2d2dbcf471/696df8c71b1a0ce2ffe629f12f998adb.loader.js",
    "data": "/unity/circuit/2d2dbcf471/3765c820f4cd8fd56fe2eee98cc39515.data.br",
    "framework": "/unity/circuit/2d2dbcf471/20e3253a6f5dd6b5a05392b15339de8d.framework.js.br",
    "code": "/unity/circuit/2d2dbcf471/e2aefc0c33d1ef8dd4227daffeb95872.wasm.br"
  },
  "island": {
    "name": "ひかりの島",
    "version": "e4295f2835",
    "loader": "/unity/island/e4295f2835/696df8c71b1a0ce2ffe629f12f998adb.loader.js",
    "data": "/unity/island/e4295f2835/4d038960bad1bb4a73b7714c2e3730fa.data.br",
    "framework": "/unity/island/e4295f2835/20e3253a6f5dd6b5a05392b15339de8d.framework.js.br",
    "code": "/unity/island/e4295f2835/e2aefc0c33d1ef8dd4227daffeb95872.wasm.br"
  }
};
