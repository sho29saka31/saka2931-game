import handler from "vinext/server/fetch-handler";
export * from "vinext/server/fetch-handler";

// 緊急メンテナンス: 機能フラグ(service=game)が有効なあいだ、メンテナンス画面(503)を返す。
// フラグは、まず Workers KV(FLAGS。管理画面が切り替えのたびに書き写す)から読み、キーが無いときだけ
// saka2931.jp(service)の公開 API から取得する(このサイトには DB がないため)。取得に失敗したときは、止めない(通常どおり表示)。
// 結果は同じ実行環境で1分だけ使い回す(切り替えの反映は最大およそ2分遅れる)。
const FLAG_KEY = "maintenance:game";
const FLAG_URL = "https://saka2931.jp/api/maintenance/game";
const CACHE_MS = 60_000;
let cached: { active: boolean; at: number } | null = null;

type Env = { MAINTENANCE_VIEWER_CODE?: string; ASSETS?: { fetch(req: Request): Promise<Response> }; FLAGS?: { get(key: string, options?: { cacheTtl?: number }): Promise<string | null> } };

async function readFlag(env: Env): Promise<boolean> {
  try {
    const v = await env.FLAGS?.get(FLAG_KEY, { cacheTtl: 60 });
    if (v === "1" || v === "0") return v === "1";
  } catch {
    // KV が読めないときは、公開 API へ
  }
  try {
    const res = await fetch(FLAG_URL, { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      const body = (await res.json()) as { active?: boolean };
      return body.active === true;
    }
  } catch {
    // 取得できないときは、止めない
  }
  return false;
}

async function isMaintenance(env: Env): Promise<boolean> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.active;
  const active = await readFlag(env);
  cached = { active, at: Date.now() };
  return active;
}

const PAGE = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>メンテナンス中 | saka2931.jp</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,'Hiragino Sans','Noto Sans JP',sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.25rem;line-height:1.8;color:#1f2937"><h1 style="font-size:1.4rem">メンテナンス中です</h1><p>ただいま、メンテナンスのため、このサイトをご利用いただけません。作業が終わり次第、再開します。</p><p><a href="https://status.saka2931.jp">ステータスページで、状況を確認する</a></p></body></html>`;

// 運営者の確認用(?viewer=合言葉)。Cookie には合言葉そのものではなく、合言葉を鍵にした HMAC-SHA256 を入れる
// (Cookie が漏れても合言葉は分からず、`;` などを含む合言葉でも Cookie が壊れない)。照合は定数時間で行う。
const enc = new TextEncoder();

function timingSafeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function viewerToken(code: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(code), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode("maint-viewer:v1")));
  let bin = "";
  for (const b of sig) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function viewerOk(request: Request, env: { MAINTENANCE_VIEWER_CODE?: string }): Promise<{ ok: boolean; redirect?: Response }> {
  const code = env.MAINTENANCE_VIEWER_CODE;
  if (!code) return { ok: false };
  const url = new URL(request.url);
  const given = url.searchParams.get("viewer");
  if (given !== null && timingSafeEqual(given, code)) {
    url.searchParams.delete("viewer");
    const token = await viewerToken(code);
    return { ok: true, redirect: new Response(null, { status: 302, headers: { Location: url.toString(), "Set-Cookie": `maint-viewer=${token}; Path=/; HttpOnly; Secure; SameSite=Lax` } }) };
  }
  const got = /(?:^|; )maint-viewer=([^;]*)/.exec(request.headers.get("cookie") ?? "")?.[1];
  return { ok: !!got && timingSafeEqual(got, await viewerToken(code)) };
}

// どの応答にも付けるセキュリティヘッダー(vinext は next.config の headers を使わない可能性があるため、Worker で付ける)
// Permissions-Policy は付けない(埋め込んだ Scratch の作品が、カメラ・マイクの拡張機能を使えなくなるため)
const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

function withSecurityHeaders(res: Response): Response {
  if (res.status === 101) return res; // WebSocket の切り替えは、そのまま返す
  // リダイレクトや fetch の応答はヘッダーが変更できないことがあるので、作り直してから付ける
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  return out;
}

// Unity(WebGL)のビルド(public/unity/)。Brotli で圧縮したまま置いてあるので、
// 「Content-Encoding: br」を付けて、ブラウザに解いてもらう(Workers が二重に圧縮しないよう encodeBody: "manual")。
const UNITY_TYPES: [RegExp, string][] = [
  [/\.wasm\.br$/, "application/wasm"],
  [/\.js\.br$/, "application/javascript"],
  [/\.data\.br$/, "application/octet-stream"],
  [/\.js$/, "application/javascript"],
];

async function serveUnity(request: Request, env: Env, pathname: string): Promise<Response> {
  if (!env.ASSETS || (request.method !== "GET" && request.method !== "HEAD")) return new Response("Not Found", { status: 404 });
  // 圧縮の指定を外して、置いたままの中身を受け取る
  const res = await env.ASSETS.fetch(new Request(request.url, { method: request.method }));
  if (!res.ok) return new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const type = UNITY_TYPES.find(([re]) => re.test(pathname))?.[1] ?? "application/octet-stream";
  const headers = new Headers({
    "Content-Type": type,
    // ファイルの場所に中身のハッシュが入っているので、長く使い回してよい
    "Cache-Control": "public, max-age=31536000, immutable",
    ...SECURITY_HEADERS,
  });
  if (pathname.endsWith(".br")) {
    headers.set("Content-Encoding", "br");
    headers.set("Vary", "Accept-Encoding");
    return new Response(res.body, { status: 200, headers, encodeBody: "manual" } as ResponseInit);
  }
  return new Response(res.body, { status: 200, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx: unknown) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/unity/")) return serveUnity(request, env, pathname);
    const exempt = pathname === "/robots.txt" || pathname === "/sitemap.xml" || pathname.startsWith("/_next/") || pathname === "/favicon.ico";
    if (!exempt) {
      const v = await viewerOk(request, env);
      if (v.redirect) return withSecurityHeaders(v.redirect);
      if (!v.ok && (await isMaintenance(env))) {
        return withSecurityHeaders(new Response(PAGE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "600", "Cache-Control": "no-store" } }));
      }
    }
    // vinext の既定の入口(関数、または fetch を持つオブジェクト)へ、そのまま渡す
    const h = handler as unknown as ((r: Request, e: unknown, c: unknown) => Promise<Response>) | { fetch: (r: Request, e: unknown, c: unknown) => Promise<Response> };
    return withSecurityHeaders(await (typeof h === "function" ? h(request, env, ctx) : h.fetch(request, env, ctx)));
  },
};
