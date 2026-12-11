// 脱出ゲームの共通エンジン(画面を持たない、純粋なロジック)。
// レベルは「アクション」の集まりで、画面のタップはすべてアクション名で呼ぶ。
// こうしておくと、攻略手順をそのまま流して、全レベルが最後まで解けるかを画面なしで確かめられる。

export type Val = number | string | boolean;

export type State = {
  /** いま見ている画面 */
  view: string;
  /** 持っているアイテム(手に入れた順) */
  inv: string[];
  /** 進行状況のフラグ */
  f: Record<string, Val>;
  /** 選んでいるアイテム */
  sel: string | null;
  /** 脱出できたか */
  won: boolean;
};

export type ItemDef = {
  name: string;
  desc: string | ((s: State) => string);
  /** アイテムを調べたときに出るボタン(裏返す など) */
  verbs?: { label: string; action: string; arg?: string; when?: (s: State) => boolean }[];
};

export type ViewDef = {
  name: string;
  /** 左右の矢印で移る先 */
  left?: string;
  right?: string;
  /** 下の「もどる」で移る先(近づいて見る画面のとき) */
  back?: string;
};

export type Goal = {
  /** この目標を達成したか */
  done: (s: State) => boolean;
  /** 弱いものから順に出すヒント */
  hints: string[];
};

export type Action = (c: Ctx, arg?: string) => void;

export type Level = {
  id: string;
  rank: "初級" | "中級" | "上級";
  title: string;
  intro: string;
  outro: string;
  start: string;
  items: Record<string, ItemDef>;
  views: Record<string, ViewDef>;
  actions: Record<string, Action>;
  /** 2つのアイテムの組み合わせ。組み合わせられたら true を返す */
  combine?: (c: Ctx, a: string, b: string) => boolean;
  goals: Goal[];
};

/** アクションの中で使う操作。state は複製してから書き換えるので、元の state は変わらない */
export class Ctx {
  s: State;
  msg = "";
  got: string | null = null;
  readonly L: Level;
  private used = false;
  constructor(L: Level, s: State) {
    this.L = L;
    this.s = { ...s, inv: s.inv.slice(), f: { ...s.f } };
  }
  has(id: string) { return this.s.inv.includes(id); }
  /** 選んでいるアイテムが id なら true(使ったものとして扱う) */
  use(id: string) {
    if (this.s.sel !== id) return false;
    this.used = true;
    return true;
  }
  give(id: string) {
    if (!this.has(id)) this.s.inv.push(id);
    this.got = id;
    this.say(`${this.L.items[id].name}を手に入れた。`, true);
  }
  take(id: string) {
    this.s.inv = this.s.inv.filter((x) => x !== id);
    if (this.s.sel === id) this.s.sel = null;
  }
  on(k: string) { return !!this.s.f[k]; }
  get(k: string) { return this.s.f[k]; }
  num(k: string) { return Number(this.s.f[k] ?? 0); }
  set(k: string, v: Val = true) { this.s.f[k] = v; }
  /** メッセージ。add なら前のメッセージに続けて出す */
  say(m: string, add = false) { this.msg = add && this.msg ? `${this.msg}\n${m}` : m; }
  go(view: string) { this.s.view = view; }
  win() { this.s.won = true; }
  /** アクションのあとに呼ぶ。使ったアイテムの選択を外す */
  finish() {
    if (this.used) this.s.sel = null;
    return { s: this.s, msg: this.msg, got: this.got };
  }
}

export type Result = { s: State; msg: string; got: string | null };

export function initial(L: Level): State {
  return { view: L.start, inv: [], f: {}, sel: null, won: false };
}

export function run(L: Level, s: State, action: string, arg?: string): Result {
  const fn = L.actions[action];
  if (!fn) throw new Error(`unknown action: ${L.id}.${action}`);
  const c = new Ctx(L, s);
  fn(c, arg);
  return c.finish();
}

/** 矢印・もどるでの移動 */
export function move(L: Level, s: State, dir: "left" | "right" | "back"): State {
  const to = L.views[s.view]?.[dir];
  return to ? { ...s, view: to } : s;
}

export function select(s: State, id: string | null): State {
  return { ...s, sel: s.sel === id ? null : id };
}

export function combineItems(L: Level, s: State, a: string, b: string): Result {
  const c = new Ctx(L, s);
  const ok = L.combine?.(c, a, b) || L.combine?.(c, b, a);
  if (!ok) c.say(`${L.items[a].name}と${L.items[b].name}は組み合わせられないようだ。`);
  c.s.sel = null;
  return c.finish();
}

export function goalIndex(L: Level, s: State) {
  const i = L.goals.findIndex((g) => !g.done(s));
  return i === -1 ? L.goals.length : i;
}

export function itemDesc(L: Level, s: State, id: string) {
  const d = L.items[id].desc;
  return typeof d === "function" ? d(s) : d;
}

/** ダイヤル(0〜n-1)を1つ進める・戻す。arg は "番号+" か "番号-" */
export function turn(c: Ctx, prefix: string, arg: string | undefined, n: number) {
  const i = (arg ?? "0+").slice(0, -1);
  const d = arg?.endsWith("-") ? -1 : 1;
  const k = `${prefix}${i}`;
  c.set(k, (c.num(k) + d + n) % n);
}

/** ダイヤルの並びを読む */
export function dials(s: State, prefix: string, count: number) {
  return Array.from({ length: count }, (_, i) => Number(s.f[`${prefix}${i}`] ?? 0));
}
