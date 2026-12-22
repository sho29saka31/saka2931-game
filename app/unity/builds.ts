// Unity で作ったゲームのビルド(public/unity/ に置いたファイル)の一覧。
// このファイルは `npm run unity:sync` が書き換える。手で直さない。
// ビルドが無いゲームは、これまでどおり three.js 版で動く。

export type UnityGameId = "circuit" | "island" | "sands" | "escape";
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
  },
  "sands": {
    "name": "すなの大地",
    "version": "ef0281f048",
    "loader": "/unity/sands/ef0281f048/15cab9e40b84465adf6186a2e800c9a1.loader.js",
    "data": "/unity/sands/ef0281f048/7d5801d642e23bb3c62d5be9aea1d92c.data.br",
    "framework": "/unity/sands/ef0281f048/f10b72753501780a71c128177b09d9ba.framework.js.br",
    "code": "/unity/sands/ef0281f048/45608b5573dab50e6e2557a5f11ea65b.wasm.br"
  },
  "escape": {
    "name": "脱出ゲーム",
    "version": "38a770db76",
    "loader": "/unity/escape/38a770db76/e532b04b98a0441b9b2ed664a9e73199.loader.js",
    "data": "/unity/escape/38a770db76/9c38d548f42675e59709f5896fb4ad09.data.br",
    "framework": "/unity/escape/38a770db76/377c794e1f0e2a24874ab52b0ef6e354.framework.js.br",
    "code": "/unity/escape/38a770db76/ebe12eb16f370ee9ae46131fd9f8804d.wasm.br"
  }
};
