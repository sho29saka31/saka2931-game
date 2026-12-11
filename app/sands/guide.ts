// 「やること」の案内。はじめての人が、切る→作る→置く→掘る→石→剣→明かり…と順に覚えられるようにする。
// three.js を使わないので Node でも動く。
import type { ItemId, Stock, Upgrade } from "./blocks";

/** 案内を進めるために数えておくもの(保存する) */
export type GuideState = {
  step: number;
  walked: number;
  looked: number;
  /** 手に入れた量の合計(使っても減らない) */
  got: Stock;
  /** 置いた数 */
  placed: Stock;
  planted: number;
};
export const newGuide = (): GuideState => ({ step: 0, walked: 0, looked: 0, got: {}, placed: {}, planted: 0 });

export type GuideCtx = GuideState & { stock: Stock; ups: Upgrade[]; found: number; total: number; inVillage: boolean };
export type GuideTarget = "tree" | "rock" | "village" | null;
export type GuideHints = { key: string; touch: string; pad: string };
export type GuideStep = {
  title: string;
  hint: GuideHints;
  done: (c: GuideCtx) => boolean;
  prog?: (c: GuideCtx) => string;
  target?: GuideTarget;
};

const n = (s: Stock, k: ItemId) => s[k] ?? 0;
const same = (t: string): GuideHints => ({ key: t, touch: t, pad: t });

export const STEPS: GuideStep[] = [
  {
    title: "まわりを見て、歩いてみよう",
    hint: {
      key: "画面をクリックしてから、マウスで見回し、WASD で歩きます",
      touch: "右半分をなぞって見回し、左半分に指を置いて歩きます",
      pad: "右スティックで見回し、左スティックで歩きます",
    },
    done: (c) => c.walked >= 10 && c.looked >= 1.2,
    prog: (c) => `${Math.min(10, Math.floor(c.walked))}/10m`,
  },
  {
    title: "木を切ろう",
    hint: {
      key: "矢印の方の木に近づき、木をねらって左クリックを押し続けます",
      touch: "矢印の方の木に近づき、木をねらって「切る」を押し続けます",
      pad: "矢印の方の木に近づき、木をねらって RT を押し続けます",
    },
    done: (c) => n(c.got, "wood") >= 3,
    prog: (c) => `木 ${Math.min(3, Math.floor(n(c.got, "wood")))}/3`,
    target: "tree",
  },
  {
    title: "木の板を作ろう",
    hint: {
      key: "E で持ち物を開き、「木の板」の「作る」を押します",
      touch: "「持ち物」を押し、「木の板」の「作る」を押します",
      pad: "Y で持ち物を開き、「木の板」の「作る」を押します",
    },
    done: (c) => n(c.got, "plank") >= 4,
  },
  {
    title: "木の板を置いてみよう",
    hint: {
      key: "下の列で木の板を持ち(数字キーかホイール)、右クリックで置きます。面をねらうと積めます",
      touch: "下の列で木の板を選び、「置く」を押します。ブロックの面をねらうと積めます",
      pad: "LB/RB で木の板を持ち、LT で置きます。ブロックの面をねらうと積めます",
    },
    done: (c) => Object.values(c.placed).reduce((a, v) => a + (v ?? 0), 0) >= 3,
    prog: (c) => `${Math.min(3, Object.values(c.placed).reduce((a, v) => a + (v ?? 0), 0))}/3`,
  },
  {
    title: "砂を掘ろう",
    hint: {
      key: "地面をねらって左クリックを押し続けます。掘った砂や土はバッグに入ります",
      touch: "地面をねらって「掘る」を押し続けます。掘った砂や土はバッグに入ります",
      pad: "地面をねらって RT を押し続けます。掘った砂や土はバッグに入ります",
    },
    done: (c) => n(c.got, "sand") + n(c.got, "dirt") + n(c.got, "clay") >= 2,
    prog: (c) => `${Math.min(2, n(c.got, "sand") + n(c.got, "dirt") + n(c.got, "clay")).toFixed(1)}/2㎥`,
  },
  {
    title: "岩山で石を集めよう",
    hint: same("矢印の方にある灰色の岩を、掘るのと同じように掘ると石が出ます"),
    done: (c) => n(c.got, "stone") >= 2,
    prog: (c) => `石 ${Math.min(2, n(c.got, "stone")).toFixed(1)}/2`,
    target: "rock",
  },
  {
    title: "石の剣を作ろう",
    hint: same("持ち物で「石の剣」を作ります。夜に出るスナカゲを強くたたけます"),
    done: (c) => c.ups.includes("stoneSword") || c.ups.includes("ironSword"),
  },
  {
    title: "たいまつを作って置こう",
    hint: same("夜は暗くなり、スナカゲが出ます。たいまつのそばにはスナカゲが近づけません"),
    done: (c) => n(c.placed, "torch") + n(c.placed, "lamp") >= 1,
  },
  {
    title: "風の集落へ行こう",
    hint: {
      key: "矢印の方にある集落の人に右クリックで話しかけると、品物を交換できます",
      touch: "矢印の方にある集落の人に「話す」で話しかけると、品物を交換できます",
      pad: "矢印の方にある集落の人に LT で話しかけると、品物を交換できます",
    },
    done: (c) => c.inVillage,
    target: "village",
  },
  {
    title: "お宝を1つ掘り出そう",
    hint: same("右上の探知機の音と光が強くなる方へ進み、足もとを深く掘ります"),
    done: (c) => c.found >= 1,
  },
  {
    title: "種を植えよう",
    hint: same("土を掘ると砂麦の種が出ます。種を持って、砂か土の上に置くように植えます"),
    done: (c) => c.planted >= 1,
  },
  {
    title: "寝床を作って置こう",
    hint: same("砂麦2つと木の板3枚で作れます。夜に使うと朝まで眠れ、倒れたときに目をさます場所になります"),
    done: (c) => n(c.placed, "bed") >= 1,
  },
  {
    title: "お宝をすべて見つけよう",
    hint: same("あとは自由に。家を建て、地下の通路を探検し、お宝を全部掘り出そう"),
    done: (c) => c.found >= c.total,
    prog: (c) => `${c.found}/${c.total}`,
  },
];

/** できている段は飛ばして、いまの段まで進める。進んだら true */
export function advance(g: GuideState, c: GuideCtx) {
  let moved = false;
  while (g.step < STEPS.length && STEPS[g.step].done(c)) { g.step++; moved = true; }
  return moved;
}

export function decodeGuide(v: unknown): GuideState {
  const g = newGuide();
  if (!v || typeof v !== "object") return g;
  const o = v as Partial<GuideState>;
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  const st = (x: unknown): Stock => {
    const r: Stock = {};
    if (x && typeof x === "object") for (const [k, val] of Object.entries(x)) if (typeof val === "number" && Number.isFinite(val)) r[k as ItemId] = val;
    return r;
  };
  g.step = Math.max(0, Math.min(STEPS.length, Math.floor(num(o.step))));
  g.walked = num(o.walked); g.looked = num(o.looked); g.planted = num(o.planted);
  g.got = st(o.got); g.placed = st(o.placed);
  return g;
}
