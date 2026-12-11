import type { Level } from "../core";
import { dials, turn } from "../core";

// 初級「子ども部屋からの脱出」
// 流れ: 机のペン立て(はさみ)→ くまのぬいぐるみのリボンを切る(小さな鍵)→ 机の引き出し(虫めがね)
//      → ポスターの小さな字(うさぎ→とり→ねこ)→ 絵の動物の数を順に読む(3・4・7)→ おもちゃ箱(ゼンマイのねじ)
//      → オルゴールを巻く(ドアの鍵)→ ドア
export const TOY_CODE = [3, 4, 7];
/** 壁の絵に描かれた動物の数 */
export const ANIMALS = [
  { id: "rabbit", name: "うさぎ", n: 3 },
  { id: "cat", name: "ねこ", n: 7 },
  { id: "bird", name: "とり", n: 4 },
];

export const kids: Level = {
  id: "kids",
  rank: "初級",
  title: "子ども部屋からの脱出",
  intro: "気がつくと、おもちゃがいっぱいの子ども部屋にいた。ドアには鍵がかかっている。部屋のあちこちを調べて、外に出よう。",
  outro: "ドアの鍵がカチャリと回った。廊下の明かりが見える。子ども部屋から脱出した!",
  start: "door",
  items: {
    note: { name: "れんらく帳", desc: "ランドセルに入っていたノート。最後のページに「くまさんの せなかに、たいせつなものを しまったよ」と書いてある。" },
    scissors: { name: "はさみ", desc: "子ども用の、先が丸いはさみ。紙やひもなら切れそうだ。" },
    smallKey: { name: "小さな鍵", desc: "くまのせなかのポケットに入っていた、小さな鍵。星のマークがついている。" },
    loupe: { name: "虫めがね", desc: "持ち手の青い虫めがね。小さな字も大きく見える。" },
    windKey: { name: "ゼンマイのねじ", desc: "金色の、ちょうちょの形をしたねじ。何かを巻くためのものだ。" },
    doorKey: { name: "ドアの鍵", desc: "オルゴールの引き出しに入っていた鍵。ロケットのキーホルダーがついている。" },
  },
  views: {
    door: { name: "ドア", left: "toy", right: "desk" },
    desk: { name: "勉強机", left: "door", right: "bed" },
    bed: { name: "ベッド", left: "desk", right: "toy" },
    toy: { name: "おもちゃ棚", left: "bed", right: "door" },
    deskZoom: { name: "机の上", back: "desk" },
    poster: { name: "ポスター", back: "deskZoom" },
    bear: { name: "くまのぬいぐるみ", back: "bed" },
    drawing: { name: "壁の絵", back: "bed" },
    toybox: { name: "おもちゃ箱", back: "toy" },
    music: { name: "オルゴール", back: "toy" },
  },
  actions: {
    // ---- ドア
    door(c) {
      if (c.use("doorKey")) {
        c.take("doorKey");
        c.set("door");
        c.say("鍵をさしこんで回すと、カチャリと音がした。");
        c.win();
        return;
      }
      c.say(c.has("doorKey") ? "鍵がかかっている。持っている鍵が合いそうだ。" : "部屋のドア。鍵がかかっていて開かない。鍵穴がある。");
    },
    bag(c) {
      if (c.on("gotNote")) { c.say("ランドセルの中は、もう教科書しか入っていない。"); return; }
      c.set("gotNote");
      c.say("壁にかかったランドセルを開けると、ノートが1冊入っていた。");
      c.give("note");
    },
    calendar(c) { c.say("動物のカレンダー。今月のページには、ペンギンの写真がのっている。"); },
    rug(c) { c.say("道路の絵がかいてあるラグ。めくっても何もない。"); },
    // ---- 勉強机
    desk(c) { c.go("deskZoom"); },
    globe(c) { c.say("地球儀。くるくる回る。日本のところにシールがはってある。"); },
    chair(c) { c.say("回るいす。すわると少し低い。"); },
    pens(c) {
      if (c.on("gotScissors")) { c.say("ペン立てには、えんぴつと色えんぴつしか残っていない。"); return; }
      c.set("gotScissors");
      c.say("ペン立ての中に、はさみがまざっていた。");
      c.give("scissors");
    },
    drawer(c) {
      if (c.on("drawer")) {
        c.say(c.on("gotLoupe") ? "引き出しの中には、消しゴムのかすしかない。" : "引き出しの中に虫めがねがある。");
        return;
      }
      if (c.use("smallKey")) {
        c.take("smallKey");
        c.set("drawer");
        c.say("星のマークの鍵がぴったり合った。引き出しが開いた。");
        return;
      }
      c.say("机の引き出し。星のマークの鍵穴があって、開かない。");
    },
    loupe(c) {
      if (c.on("gotLoupe")) return;
      c.set("gotLoupe");
      c.give("loupe");
    },
    poster(c) {
      if (c.on("read") || c.use("loupe")) {
        c.set("read");
        c.go("poster");
        c.say("虫めがねでのぞくと、ポスターのすみの小さな字が読めた。");
        return;
      }
      c.say("「どうぶつ だいすき」と書かれたポスター。右下のすみに、とても小さな字で何か書いてあるが、目で見ても読めない。");
    },
    posterText(c) { c.say("「どうぶつの かずを この じゅんに うさぎ → とり → ねこ」と書いてある。"); },
    // ---- ベッド
    pillow(c) { c.say("ふわふわの枕。下には何もない。"); },
    blanket(c) { c.say("星の模様の布団。めくっても何もなかった。"); },
    window(c) {
      c.set("curtain", !c.on("curtain"));
      c.say(c.on("curtain") ? "カーテンを開けた。外は夕方だ。窓には子ども用のロックがかかっていて開かない。" : "カーテンを閉めた。");
    },
    bearOpen(c) { c.go("bear"); },
    ribbon(c) {
      if (c.on("ribbon")) return;
      if (c.use("scissors")) {
        c.set("ribbon");
        c.say("はさみでリボンを切った。せなかのファスナーが開けられるようになった。");
        return;
      }
      c.say("くまのせなかにファスナーがある。でも、リボンがかたく結ばれていて開けられない。");
    },
    zipper(c) {
      if (!c.on("ribbon")) { c.say("リボンがじゃまで、ファスナーが動かない。"); return; }
      if (c.on("bear")) { c.say("せなかのポケットは、もう空っぽだ。"); return; }
      c.set("bear");
      c.say("ファスナーを開けると、せなかのポケットに鍵が入っていた。");
      c.give("smallKey");
    },
    drawing(c) { c.go("drawing"); },
    animal(c, id) {
      const a = ANIMALS.find((x) => x.id === id);
      if (a) c.say(`クレヨンでかいた${a.name}。`);
    },
    // ---- おもちゃ棚
    blocks(c) { c.say("積み木。ABCの文字がかいてあるが、全部そろっていない。"); },
    ball(c) { c.say("ゴムのボール。よくはずむ。"); },
    rocket(c) { c.say("ロケットのおもちゃ。ボタンを押すと「3、2、1、発射!」としゃべった。"); },
    toybox(c) {
      c.go("toybox");
      if (!c.on("toybox")) c.say("ふたに3けたのダイヤル錠がついたおもちゃ箱。");
    },
    dial(c, arg) {
      if (c.on("toybox")) return;
      turn(c, "toy", arg, 10);
      if (dials(c.s, "toy", 3).join("") === TOY_CODE.join("")) {
        c.set("toybox");
        c.say("カチッ。ダイヤル錠が外れて、おもちゃ箱のふたが開いた!");
      }
    },
    windKey(c) {
      if (c.on("gotWind")) return;
      c.set("gotWind");
      c.give("windKey");
    },
    music(c) {
      c.go("music");
      if (!c.on("music")) c.say("木のオルゴール。横に、ねじをさす穴がある。下には小さな引き出しがあるが、開かない。");
    },
    windHole(c) {
      if (c.on("music")) { c.say("オルゴールはもう止まっている。"); return; }
      if (c.use("windKey")) {
        c.take("windKey");
        c.set("music");
        c.say("ねじをさして巻くと、オルゴールがやさしい曲を鳴らしはじめた。曲が終わると、下の引き出しがカタンと開いた。");
        return;
      }
      c.say("ねじをさす穴がある。何かで巻けば動きそうだ。");
    },
    musicDrawer(c) {
      if (!c.on("music")) { c.say("小さな引き出し。引っぱってもびくともしない。"); return; }
      if (c.on("gotDoorKey")) { c.say("引き出しの中は空っぽだ。"); return; }
      c.set("gotDoorKey");
      c.give("doorKey");
    },
  },
  goals: [
    { done: (s) => !!s.f.gotScissors, hints: ["机のまわりをよく調べてみよう。", "机の上のペン立ての中を見てみよう。", "机をタップして近づき、ペン立てをタップすると、はさみがある。"] },
    { done: (s) => !!s.f.bear, hints: ["ランドセルのノートに、大事なものの場所が書いてある。", "ベッドのくまのぬいぐるみのせなかを調べよう。リボンが結ばれている。", "「はさみ」を選んだままリボンをタップして切り、ファスナーをタップする。"] },
    { done: (s) => !!s.f.drawer, hints: ["星のマークの鍵穴を探そう。", "勉強机の引き出しに、星のマークの鍵穴がある。", "「小さな鍵」を選んだまま、机の上の引き出しをタップする。"] },
    { done: (s) => !!s.f.gotLoupe, hints: ["開いた引き出しの中を見よう。", "引き出しの中の虫めがねをタップして取る。"] },
    { done: (s) => !!s.f.read, hints: ["虫めがねで見たい、小さな字はどこにある?", "机の上のポスターのすみに、小さな字がある。", "「虫めがね」を選んだまま、机の上のポスターをタップする。"] },
    { done: (s) => !!s.f.toybox, hints: ["ポスターに書いてある順番で、何かの数を数えよう。", "ベッドの上の壁の絵に、うさぎ・ねこ・とりがかいてある。", "うさぎ3・とり4・ねこ7。おもちゃ箱のダイヤルを 347 に合わせる。"] },
    { done: (s) => !!s.f.gotWind, hints: ["開いたおもちゃ箱の中を見よう。", "箱の中のゼンマイのねじをタップして取る。"] },
    { done: (s) => !!s.f.gotDoorKey, hints: ["ねじで巻けるものが、おもちゃ棚にある。", "オルゴールの横の穴に、ねじをさしてみよう。", "「ゼンマイのねじ」を選んだまま穴をタップし、開いた引き出しをタップする。"] },
    { done: (s) => s.won, hints: ["手に入れた鍵が合いそうなのは?", "「ドアの鍵」を選んだまま、部屋のドアをタップする。"] },
  ],
};
