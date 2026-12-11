import type { Ctx, Level } from "../core";
import { dials, turn } from "../core";

// 中級「キッチンとダイニングからの脱出」
// 流れ: 冷凍庫の氷づけの鍵 → 流しでお湯をかけて溶かす(小さな鍵) → 流しの下の戸棚(ドライバー)
//      → 換気扇のカバーを外す(鍵の先) → レシピの野菜を色に置きかえて吊り戸棚(ブラックライト)
//      → カレンダーに見えない記号 → サイドボード(鍵の持ち手) → 鍵を組み立てて出口
export const COLORS = [
  { name: "赤", fill: "#dc2626" },
  { name: "だいだい", fill: "#f97316" },
  { name: "黄", fill: "#facc15" },
  { name: "緑", fill: "#16a34a" },
  { name: "紫", fill: "#7c3aed" },
  { name: "白", fill: "#f8fafc" },
];
/** にんじん・ほうれんそう・なす・とうもろこし */
export const CUP_CODE = [1, 3, 4, 2];
/** ♠ ♥ ♦ ♣ の日付 */
export const SIDE_CODE = [3, 8, 6, 1];
export const SUITS = ["♠", "♥", "♦", "♣"];

export const normal: Level = {
  id: "normal",
  rank: "中級",
  title: "キッチンとダイニングからの脱出",
  intro: "気がつくと、広いキッチンにいた。隣はダイニングで、その奥に出口のドアが見える。冷蔵庫の低い音だけが響いている。",
  outro: "組み立てた鍵を回すと、重いドアがゆっくり開いた。キッチンとダイニングから脱出した!",
  start: "k1",
  items: {
    iceKey: { name: "氷づけの鍵", desc: "小さな鍵が、四角い氷の中に閉じこめられている。このままでは使えない。" },
    smallKey: { name: "小さな鍵", desc: "氷から取り出した、小さな真ちゅうの鍵。まだ少し冷たい。" },
    driver: { name: "ドライバー", desc: "プラスのドライバー。ネジを外すのに使えそうだ。" },
    blade: { name: "鍵の先", desc: "鍵の、ギザギザした先の部分だけ。持ち手がない。" },
    uv: { name: "ブラックライト", desc: "紫色の光が出る小さなライト。目に見えないインクを浮かび上がらせることができる。" },
    grip: { name: "鍵の持ち手", desc: "鍵の、持ち手の部分だけ。先の部分をはめこむ穴がある。" },
    exitKey: { name: "出口の鍵", desc: "先と持ち手を組み立てた鍵。カチッとはまって、しっかりしている。" },
  },
  views: {
    k1: { name: "冷蔵庫と流し", left: "d2", right: "k2" },
    k2: { name: "コンロ", left: "k1", right: "d1" },
    d1: { name: "食卓", left: "k2", right: "d2" },
    d2: { name: "出口", left: "d1", right: "k1" },
    fridge: { name: "冷蔵庫の中", back: "k1" },
    recipe: { name: "レシピ", back: "k1" },
    sink: { name: "流し", back: "k1" },
    vent: { name: "換気扇", back: "k2" },
    cupboard: { name: "吊り戸棚", back: "k2" },
    calendar: { name: "カレンダー", back: "d1" },
    side: { name: "サイドボード", back: "d2" },
  },
  actions: {
    fridge(c) { c.go("fridge"); c.set("fridge"); },
    recipe(c) { c.go("recipe"); },
    milk(c) { c.say("牛乳と卵。今は食べている場合ではない。"); },
    freezer(c) {
      if (!c.on("freezer")) { c.set("freezer"); c.say("冷凍庫を開けた。冷たい空気があふれてくる。"); return; }
      if (c.on("gotIce")) { c.say("冷凍庫には、もう何も入っていない。"); return; }
      c.set("gotIce");
      c.give("iceKey");
    },
    sink(c) {
      c.go("sink");
      if (c.use("iceKey")) {
        c.take("iceKey");
        c.set("iceInSink");
        c.say("氷づけの鍵を流しに置いた。");
      }
    },
    basin(c) {
      if (c.use("iceKey")) {
        c.take("iceKey");
        c.set("iceInSink");
        c.say("氷づけの鍵を流しに置いた。");
        return;
      }
      if (c.on("iceInSink") && !c.on("melted")) { c.say("流しに氷づけの鍵が置いてある。"); return; }
      c.say("ステンレスの流し。きれいに磨かれている。");
    },
    faucet(c, kind) {
      if (c.use("iceKey")) { c.say("鍵を流しに置いてから、水を出そう。"); return; }
      const hot = kind === "hot";
      if (c.on("iceInSink") && !c.on("melted")) {
        if (!hot) { c.say("冷たい水をかけた。氷はなかなか溶けない。"); return; }
        c.set("melted");
        c.say("お湯をかけると、みるみる氷が溶けていく。");
        c.give("smallKey");
        return;
      }
      c.say(hot ? "赤い蛇口をひねると、お湯が出た。" : "青い蛇口をひねると、冷たい水が出た。");
    },
    under(c) {
      if (c.on("under")) {
        if (c.on("gotDriver")) { c.say("戸棚の中には洗剤とスポンジしかない。"); return; }
        c.set("gotDriver");
        c.give("driver");
        return;
      }
      if (c.use("smallKey")) {
        c.take("smallKey");
        c.set("under");
        c.say("小さな鍵で、流しの下の戸棚が開いた。");
        return;
      }
      c.say("流しの下の戸棚。小さな鍵穴があって開かない。");
    },
    stove(c) { c.say("ガスコンロ。元栓が閉まっていて、火はつかない。"); },
    pan(c) { c.say("フライパン。裏返しても何もない。"); },
    vent(c) {
      c.go("vent");
      if (c.use("driver")) unscrew(c);
    },
    ventCover(c) {
      if (c.on("vent")) {
        if (c.on("gotBlade")) { c.say("換気扇の奥には、もう何もない。"); return; }
        c.set("gotBlade");
        c.say("換気扇の奥に、何か引っかかっていた。");
        c.give("blade");
        return;
      }
      if (c.use("driver")) { unscrew(c); return; }
      c.say("換気扇のカバーは4本のネジで留めてある。手では外せない。");
    },
    cupboard(c) { c.go("cupboard"); },
    color(c, arg) {
      if (c.on("cup")) return;
      turn(c, "cup", arg, COLORS.length);
      if (dials(c.s, "cup", 4).join() === CUP_CODE.join()) {
        c.set("cup");
        c.say("ピッ。4つの色がそろって、吊り戸棚の扉が開いた!");
      }
    },
    uv(c) {
      if (c.on("gotUV")) return;
      c.set("gotUV");
      c.give("uv");
    },
    vase(c) { c.say("花瓶に、黄色い花が4本いけてある。水は新しい。"); },
    chair(c) { c.say("木の椅子。座面の裏にも何もない。"); },
    clock(c) { c.say("壁の時計。ちゃんと動いている。"); },
    calendar(c) {
      c.go("calendar");
      if (c.use("uv")) reveal(c);
    },
    calendarPage(c) {
      if (c.use("uv")) { reveal(c); return; }
      c.say(c.on("calUV") ? "ブラックライトに照らされて、4つの日付に記号が浮かんでいる。" : "6月のカレンダー。書きこみは何もない。");
    },
    side(c) { c.go("side"); },
    sideDial(c, arg) {
      if (c.on("side")) return;
      turn(c, "side", arg, 10);
      if (dials(c.s, "side", 4).join() === SIDE_CODE.join()) {
        c.set("side");
        c.say("ガチャン。サイドボードの引き出しが開いた!");
      }
    },
    grip(c) {
      if (c.on("gotGrip")) return;
      c.set("gotGrip");
      c.give("grip");
    },
    door(c) {
      if (c.use("exitKey")) {
        c.take("exitKey");
        c.set("door");
        c.win();
        return;
      }
      if (c.use("blade") || c.use("grip")) { c.say("鍵の一部だけでは回せない。もう一方の部品と組み立てよう。"); return; }
      c.say("出口のドア。鍵がかかっている。鍵穴の形は少し変わっている。");
    },
  },
  combine(c, a, b) {
    if (a === "blade" && b === "grip") {
      c.take("blade");
      c.take("grip");
      c.set("exitKey");
      c.say("鍵の先を持ち手にはめこんだ。");
      c.give("exitKey");
      return true;
    }
    return false;
  },
  goals: [
    { done: (s) => !!s.f.gotIce, hints: ["キッチンの家電も調べてみよう。", "冷蔵庫を開けよう。下の段は冷凍庫だ。", "冷蔵庫の中の、下の冷凍庫をタップして開け、中の氷づけの鍵を取る。"] },
    { done: (s) => !!s.f.melted, hints: ["氷を溶かす方法を考えよう。", "キッチンの流しには、お湯と水の蛇口がある。", "氷づけの鍵を選んだまま流しをタップして置き、赤い(お湯の)蛇口をひねる。"] },
    { done: (s) => !!s.f.under, hints: ["小さな鍵が合う、小さな鍵穴を探そう。", "流しの下の戸棚に鍵穴がある。", "小さな鍵を選んだまま、流しの下の戸棚をタップする。"] },
    { done: (s) => !!s.f.gotDriver, hints: ["開いた戸棚の中をよく見よう。", "戸棚の中のドライバーをタップして取る。"] },
    { done: (s) => !!s.f.vent, hints: ["ネジで留めてあるものを探そう。", "コンロの上の換気扇のカバーがネジで留まっている。", "ドライバーを選んだまま、換気扇のカバーをタップする。"] },
    { done: (s) => !!s.f.gotBlade, hints: ["カバーを外した換気扇の奥を見よう。", "換気扇の奥をタップすると、鍵の先が取れる。"] },
    { done: (s) => !!s.f.cup, hints: ["吊り戸棚のボタンには「スープの具を入れる順に」と書いてある。", "冷蔵庫に貼ってあるレシピを見よう。野菜を色に置きかえる。", "にんじん=だいだい、ほうれんそう=緑、なす=紫、とうもろこし=黄。左からこの順に色を合わせる。"] },
    { done: (s) => !!s.f.gotUV, hints: ["開いた吊り戸棚の中を見よう。", "中のブラックライトを取る。"] },
    { done: (s) => !!s.f.calUV, hints: ["ブラックライトは、見えないインクを浮かび上がらせる。", "ダイニングの壁のカレンダーに当ててみよう。", "ブラックライトを選んだまま、カレンダーをタップする。"] },
    { done: (s) => !!s.f.side, hints: ["カレンダーに浮かんだ記号は、どこかでも見かけたはずだ。", "出口のそばのサイドボードのダイヤルにも ♠♥♦♣ がある。", "♠=3、♥=8、♦=6、♣=1。サイドボードのダイヤルを 3861 に合わせる。"] },
    { done: (s) => !!s.f.gotGrip, hints: ["開いた引き出しの中を見よう。", "引き出しの中の、鍵の持ち手を取る。"] },
    { done: (s) => !!s.f.exitKey, hints: ["鍵の先と鍵の持ち手は、ひとつになりそうだ。", "持ち物の「鍵の先」を2回タップして調べ、「組み合わせる」で「鍵の持ち手」を選ぶ。"] },
    { done: (s) => s.won, hints: ["組み立てた鍵で、出口を開けよう。", "「出口の鍵」を選んだまま、出口のドアをタップする。"] },
  ],
};

function unscrew(c: Ctx) {
  if (c.on("vent")) return;
  c.set("vent");
  c.say("ドライバーでネジを4本外し、換気扇のカバーを外した。");
}

function reveal(c: Ctx) {
  c.set("calUV");
  c.say("ブラックライトを当てると、カレンダーの4つの日付に、記号が浮かび上がった!");
}
