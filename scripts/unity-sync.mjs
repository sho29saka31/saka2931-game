// Unity の WebGL ビルド(unity/Builds/WebGL/<ゲーム>/)を、サイトの public/unity/<ゲーム>/ へ写し、
// app/unity/builds.ts を書き換える。Unity でビルドしたあとに `npm run unity:sync` で実行する。
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "unity/Builds/WebGL");
const DEST = join(ROOT, "public/unity");
const OUT = join(ROOT, "app/unity/builds.ts");
const GAMES = { circuit: "サンセット・サーキット", island: "ひかりの島", sands: "すなの大地", escape: "脱出ゲーム" };
// Cloudflare Workers の静的ファイルは 1 ファイル 25 MiB まで
const LIMIT = 25 * 1024 * 1024;

const builds = {};
for (const [id, name] of Object.entries(GAMES)) {
  const dir = join(SRC, id, "Build");
  if (!existsSync(dir)) { console.log(`- ${id}: ビルドが無いので、three.js 版のままにします`); continue; }
  const files = readdirSync(dir);
  const pick = (re) => {
    const f = files.find((x) => re.test(x));
    if (!f) throw new Error(`${id}: ${re} に合うファイルがありません (${dir})`);
    return f;
  };
  const loader = pick(/\.loader\.js$/);
  const data = pick(/\.data(\.br)?$/);
  const framework = pick(/\.framework\.js(\.br)?$/);
  const code = pick(/\.wasm(\.br)?$/);
  if (![data, framework, code].every((f) => f.endsWith(".br"))) {
    throw new Error(`${id}: Brotli 圧縮(.br)でビルドしてください(Unity の S29 > WebGL でビルド を使うと設定されます)`);
  }

  // 中身が変わったら別の場所に置き直す(ブラウザのキャッシュが古いファイルを使わないように)
  const h = createHash("sha256");
  for (const f of [loader, data, framework, code]) h.update(readFileSync(join(dir, f)));
  const version = h.digest("hex").slice(0, 10);

  const out = join(DEST, id);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, version), { recursive: true });
  let total = 0;
  for (const f of [loader, data, framework, code]) {
    const size = statSync(join(dir, f)).size;
    if (size > LIMIT) throw new Error(`${id}: ${f} が ${(size / 1048576).toFixed(1)} MB あり、25 MB の上限を超えています`);
    total += size;
    copyFileSync(join(dir, f), join(out, version, f));
  }
  const url = (f) => `/unity/${id}/${version}/${f}`;
  builds[id] = { name, version, loader: url(loader), data: url(data), framework: url(framework), code: url(code) };
  console.log(`- ${id}: ${(total / 1048576).toFixed(1)} MB を public/unity/${id}/${version}/ に写しました`);
}

const head = readFileSync(OUT, "utf8").split("export const UNITY_BUILDS")[0];
writeFileSync(OUT, `${head}export const UNITY_BUILDS: Partial<Record<UnityGameId, UnityBuild>> = ${JSON.stringify(builds, null, 2)};\n`);
console.log("app/unity/builds.ts を書き換えました");
