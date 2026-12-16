# game

ブラウザですぐ遊べる無料のミニゲーム集(2048、スライドパズル、ライトアウト、マインスイーパ、光のみち、ひと筆ぬり、神経衰弱、数独、リバーシ、クロスワード、暗算チャレンジ、数当て、三目並べ、反応速度テスト、もぐらたたき、色当てチャレンジ、タイピング、軌道ジャンプ、スネーク、じゃんけん、家からの脱出ゲーム 6本(リビング・キッチン・一軒家・子ども部屋・和室・ガレージと屋根裏))。ゲームの一覧は `app/games.ts`。

3D のゲーム(`/circuit` サンセット・サーキット、`/island` ひかりの島)は [three.js](https://threejs.org/) で描いています。three.js はゲームのページを開いたときだけ読み込みます(`app/circuit`・`app/island` の `engine.ts`)。コースや島の形、車や主人公の動きは three.js を使わない `track.ts`・`physics.ts`・`world.ts`・`player.ts` にまとめています。

`/scratch` には Scratch で作った作品を埋め込んで載せています(一覧は `app/scratch/works.ts`。「ここで遊ぶ」を押したときだけ scratch.mit.edu を読み込みます)。

- 公開URL: https://game.saka2931.jp
- 構成: TypeScript / Next.js (App Router) / [vinext](https://github.com/cloudflare/vinext) / Tailwind CSS / Cloudflare Workers

## 開発

```bash
npm install
npm run dev     # 開発サーバー
npm run build   # 本番ビルド
npm run start   # ビルド結果をローカルでプレビュー
npm run deploy  # Cloudflare Workers へデプロイ
```

データはすべてブラウザ内で処理され、サーバーには送信されません(ハイスコアはブラウザの localStorage に保存します)。

## Unity 版(3D ゲーム)

`/circuit` と `/island` には、[Unity](https://unity.com/) で作った版もあります(`unity/` フォルダ)。場面はすべて C# のコードから作るので、画像やモデルのファイルはありません。島の地形と光のかけらの場所、車と主人公の動きは、サイトの `track.ts`・`world.ts`・`player.ts` と同じ計算を C# に移したもので、three.js 版と一致します。

- Unity のビルドが `public/unity/` にあるゲームは、Unity 版で開きます(「軽い版で遊ぶ」で three.js 版に切り替えられ、選んだほうをブラウザに覚えます)。ビルドが無いゲームは three.js 版のままです。
- ページと Unity のやりとりは `app/components/unity.ts`(読み込み・画質の自動調整)と、各ゲームの `unity-engine.ts`(入力・ミニマップ)です。three.js 版と同じ操作で遊べます。
- ビルドのファイルは Brotli で圧縮したまま置き、`worker.ts` が `Content-Encoding: br` を付けて返します。Cloudflare の静的ファイルは 1 ファイル 25 MB までです(`npm run unity:sync` が確かめます)。

### ビルドの手順(Unity が入ったパソコンで)

1. Unity Hub で Unity 6(LTS。いまのビルドは 6.7 / 6000.7.0f1)と「Web Build Support」を入れ、`unity/` フォルダをプロジェクトとして開く。
2. コマンドラインで、ゲームごとに別の起動でビルドする(Unity 6.7 は同じ起動で続けてビルドすると、前のゲームの `Build` フォルダを消すため)。1 本できるたびに `unity/Builds/WebGL/<ゲーム>` を別の場所へ退避し、2 本そろったら戻す。
   `Unity -batchmode -quit -projectPath unity -buildTarget WebGL -executeMethod S29.BuildScript.BuildOneWebGL -game circuit`
   `Unity -batchmode -quit -projectPath unity -buildTarget WebGL -executeMethod S29.BuildScript.BuildOneWebGL -game island`
   (場面の作成と WebGL の設定もここで行います。メニュー「S29 > WebGL でビルド(2つとも)」は、6.7 では先に作ったほうが消えることがあります)。
3. `npm run unity:sync` を実行すると、ビルドが `public/unity/` に写され、`app/unity/builds.ts` が書き換わる。
4. `npm run build` で確かめてから、コミットしてデプロイする。

エディタで再生すると、ページが無くても自動で「高」画質で始まります。エディタではキーボードでも遊べます(レース: WASD・スペース・Shift、Enter でスタート、C で視点。島: WASD・Shift・スペース、右ドラッグで視点、Enter で開始)。

## 環境変数

| 変数 | 説明 |
|---|---|
| `NEXT_PUBLIC_GTM_CONTAINER_ID` | Google Tag Manager のコンテナID(例: `GTM-XXXXXXX`)。未設定なら GTM も Cookie 同意バナーも無効。 |

本番の値は、リポジトリに含めた `.env.production` に入っています(saka2931.jp・auth・status と共有する GTM コンテナ `GTM-PWTSL5MF`)。`NEXT_PUBLIC_` の値は**ビルド時に埋め込まれる**ため、変えたら再ビルド・再デプロイが必要です。手元で上書きするときは `.env.production.local` を使います(`.env.local` などに空の `NEXT_PUBLIC_GTM_CONTAINER_ID=` があると、そちらが優先されて GTM が無効になります)。GTM は Consent Mode v2 に対応し、同意(`.saka2931.jp` 共通の Cookie)を得てから読み込みます。

## SEO

`app/lib/seo.ts` でページごとの title / description / canonical / OGP / Twitter カード / 構造化データ(JSON-LD)を生成します。`robots.txt`・`sitemap.xml`・アイコン・OGP 画像は `app/` 配下のファイルから自動生成されます。

## デプロイ(Cloudflare Workers)

公開先は独自ドメイン `game.saka2931.jp` のみです。`cloudflare.config.ts` で `workersDev: false`・`previewUrls: false` を指定しており、`*.workers.dev` の URL もプレビュー URL も作られません(Pages も使いません)。

```bash
npx cf auth login # 初回のみ(ブラウザで Cloudflare にログイン)
npm run deploy    # ビルドして本番へデプロイ
```

前提: `saka2931.jp` が同じ Cloudflare アカウントのゾーンとして管理されていること(独自ドメインの DNS レコードと証明書は自動で作成されます)。

## 緊急メンテナンス

`worker.ts` が機能フラグを読み、有効なあいだは全ページをメンテナンス画面(HTTP 503、`Retry-After: 600`)にします。フラグは、まず Workers KV(`FLAGS` の `maintenance:game`。管理画面が切り替えのたびに書き写す)から読み、キーが無いときだけ saka2931.jp の公開 API(`/api/maintenance/game`、1.5秒でタイムアウト)から取得します。結果は同じ実行環境で1分使い回し、KV 側の読み取りも最大1分キャッシュされるため、切り替えの反映は最大およそ2分遅れます。`robots.txt`・`sitemap.xml`・`/_next/`・`favicon.ico` は止めません。取得に失敗したときは止めません。

Worker のシークレット `MAINTENANCE_VIEWER_CODE`(任意)を設定すると、`?viewer=<合言葉>` を付けて開いたブラウザ(Cookie `maint-viewer`)だけは、メンテナンス中も通常どおり表示できます。
