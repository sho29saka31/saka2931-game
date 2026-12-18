import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "saka2931-game",
    entrypoint: "./worker.ts",
    compatibilityDate: "2026-11-24",
    compatibilityFlags: ["nodejs_compat"],
    // 独自ドメインのみで公開する。workers.dev とプレビューURLは無効にする。
    domains: ["game.saka2931.jp"],
    workersDev: false,
    previewUrls: false,
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // 緊急メンテナンスの写し(管理画面が書き、各サイトが読む。キー maintenance:<service>)
      FLAGS: bindings.kv({ id: "c918fb0af17f472c8fd4f6ef785cc1f4" }),
      // 運営者の確認用の合言葉(?viewer=)の試行は、IP ごとに1分5回まで(インスタンスをまたいで数える)
      VIEWER_LIMITER: bindings.rateLimit({ namespace: "2954", simple: { limit: 5, period: 60 } }),
    },
  }),
});
