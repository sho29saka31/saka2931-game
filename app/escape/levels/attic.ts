import type { Level } from "../core";
import { dials, turn } from "../core";

// 上級「ガレージと屋根裏からの脱出」
// 流れ: 棚のフック棒 → 天井の点検口のひもを引いて、はしごを下ろす → 作業台の引き出し(カッター)
//      → 屋根裏の段ボールを切る(車の鍵)→ 車の中(ドライバー・ウエス)→ 屋根裏のラジオの裏ぶた(ヒューズ)
//      → ガレージのヒューズ箱に入れて電気を通す → ウエスでペンキ缶のほこりをふく(数字)
//      → トランクの色の帯の順(青・赤・緑・黄)に缶の数字を読む(3781)→ トランク(シャッターの鍵)
//      → シャッターの操作盤で鍵を回し、開くボタン
export const CANS = [
  { id: "red", name: "赤", fill: "#dc2626", n: 7 },
  { id: "blue", name: "青", fill: "#2563eb", n: 3 },
  { id: "yellow", name: "黄", fill: "#eab308", n: 1 },
  { id: "green", name: "緑", fill: "#16a34a", n: 8 },
];
/** トランクの帯の色の順 */
export const BANDS = ["blue", "red", "green", "yellow"];
export const TRUNK_CODE = [3, 7, 8, 1];

export const attic: Level = {
  id: "attic",
  rank: "上級",
  title: "ガレージと屋根裏からの脱出",
  intro: "冷たいコンクリートの上で目が覚めた。古い家のガレージだ。シャッターは閉まっていて、明かりもつかない。天井には屋根裏への入り口が見える。",
  outro: "モーターがうなり、シャッターがゆっくり上がっていく。外の空気が流れこんできた。ガレージと屋根裏から脱出した!",
  start: "shutter",
  items: {
    hook: { name: "フック棒", desc: "先がかぎの形になった長い棒。高いところのひもを引っかけられる。" },
    cutter: { name: "カッター", desc: "黄色いカッターナイフ。ガムテープくらいなら切れる。" },
    carKey: { name: "車の鍵", desc: "段ボール箱の中にあった、古い車の鍵。" },
    driver: { name: "ドライバー", desc: "プラスのドライバー。小さなねじを回せる。" },
    rag: { name: "ウエス", desc: "車のふき掃除に使う布。ほこりや汚れをふき取れる。" },
    fuse: { name: "ヒューズ", desc: "ガラスの筒のヒューズ。「予備」と書いた紙が巻いてある。" },
    shutterKey: { name: "シャッターの鍵", desc: "トランクに入っていた鍵。タグに「シャッター」と書いてある。" },
  },
  views: {
    shutter: { name: "シャッター", left: "rack", right: "bench" },
    bench: { name: "作業台", left: "shutter", right: "car" },
    car: { name: "車", left: "bench", right: "rack" },
    rack: { name: "棚", left: "car", right: "shutter" },
    fusebox: { name: "ヒューズ箱", back: "shutter" },
    panel: { name: "シャッターの操作盤", back: "shutter" },
    benchZoom: { name: "作業台の上", back: "bench" },
    carIn: { name: "車の中", back: "car" },
    cans: { name: "ペンキ缶", back: "rack" },
    attic1: { name: "屋根裏(窓)", left: "attic2", right: "attic2" },
    attic2: { name: "屋根裏(物置)", left: "attic1", right: "attic1" },
    trunk: { name: "トランク", back: "attic1" },
    radio: { name: "ラジオ", back: "attic2" },
  },
  actions: {
    // ---- シャッター
    shutter(c) {
      c.say(c.on("keyOn") ? "シャッター。操作盤のボタンで開けられそうだ。" : "重い電動シャッター。手で持ち上げようとしても、びくともしない。");
    },
    fusebox(c) { c.go("fusebox"); },
    fuseSlot(c) {
      if (c.on("power")) { c.say("ヒューズはしっかり入っている。"); return; }
      if (c.use("fuse")) {
        c.take("fuse");
        c.set("power");
        c.say("ヒューズを差しこむと、ブーンと音がして、ガレージの電気がついた!");
        return;
      }
      c.say("ヒューズ箱。1か所だけ、ヒューズが抜けている。ほかは切れて黒くなっている。");
    },
    panel(c) {
      c.go("panel");
      if (!c.on("power")) c.say("シャッターの操作盤。ランプは消えている。電気が来ていないようだ。");
    },
    keySwitch(c) {
      if (c.on("keyOn")) { c.say("鍵は「入」になっている。"); return; }
      if (c.use("shutterKey")) {
        if (!c.on("power")) { c.say("鍵はささったが、回しても何も起きない。電気が来ていないようだ。"); return; }
        c.take("shutterKey");
        c.set("keyOn");
        c.say("鍵を回すと、操作盤のランプが緑色に光った。");
        return;
      }
      c.say("鍵穴のあるスイッチ。「切・入」と書いてある。");
    },
    up(c) {
      if (!c.on("power")) { c.say("ボタンを押しても、何も起きない。"); return; }
      if (!c.on("keyOn")) { c.say("ボタンを押しても動かない。先に鍵のスイッチを入れる必要がありそうだ。"); return; }
      c.set("open");
      c.say("「開」のボタンを押した。");
      c.win();
    },
    down(c) { c.say("「閉」のボタン。シャッターはもう閉まっている。"); },
    stop(c) { c.say("「停止」のボタン。"); },
    // ---- 作業台
    benchZoom(c) { c.go("benchZoom"); },
    benchDrawer(c) {
      if (c.on("gotCutter")) { c.say("引き出しの中は、ねじやくぎばかりだ。"); return; }
      c.set("gotCutter");
      c.say("作業台の引き出しを開けると、カッターがあった。");
      c.give("cutter");
    },
    vise(c) { c.say("万力に木の板がはさまっている。のこぎりで切りかけのようだ。"); },
    pegboard(c) { c.say("穴あきボードに、工具の形が白くかいてある。ドライバーとカッターの形のところが空いている。"); },
    lamp(c) { c.say(c.on("power") ? "作業用のライト。明るく照らしている。" : "作業用のライト。スイッチを入れてもつかない。"); },
    // ---- 車
    car(c) {
      if (c.on("car")) { c.go("carIn"); return; }
      if (c.use("carKey")) {
        c.take("carKey");
        c.set("car");
        c.say("車の鍵でドアが開いた。");
        c.go("carIn");
        return;
      }
      c.say("ほこりをかぶった古い車。ドアには鍵がかかっている。");
    },
    hatch(c) {
      if (c.on("ladder")) {
        c.go("attic1");
        c.say("はしごをのぼって、屋根裏に上がった。");
        return;
      }
      if (c.use("hook")) {
        c.set("ladder");
        c.say("フック棒でひもを引っかけて引くと、点検口が開いて、はしごがするすると下りてきた。");
        return;
      }
      c.say("天井に屋根裏への点検口がある。ひもが下がっているが、高くて手が届かない。");
    },
    glovebox(c) {
      if (c.on("gotDriver")) { c.say("グローブボックスの中は、地図と古いレシートだけだ。"); return; }
      c.set("gotDriver");
      c.say("グローブボックスを開けると、ドライバーが入っていた。");
      c.give("driver");
    },
    pocket(c) {
      if (c.on("gotRag")) { c.say("ドアポケットは空っぽだ。"); return; }
      c.set("gotRag");
      c.say("ドアポケットに、布が丸めて入っていた。");
      c.give("rag");
    },
    meter(c) { c.say("メーターの走行距離は「014702」。ガソリンは空っぽだ。"); },
    // ---- 棚
    hookTake(c) {
      if (c.on("gotHook")) return;
      c.set("gotHook");
      c.say("棚に立てかけてあった長い棒を取った。");
      c.give("hook");
    },
    cans(c) { c.go("cans"); },
    can(c, id) {
      const can = CANS.find((x) => x.id === id);
      if (!can) return;
      if (!c.on("wiped")) {
        if (c.use("rag")) {
          c.set("wiped");
          c.say("ウエスでペンキ缶のふたをふくと、4つとも、ほこりの下から数字が出てきた。");
          return;
        }
        c.say(`${can.name}のペンキ缶。ふたにほこりが積もっていて、何か書いてあるようだが読めない。`);
        return;
      }
      c.say(`${can.name}のペンキ缶。ふたに「${can.n}」と書いてある。`);
    },
    tires(c) { c.say("車のタイヤが4本、積んである。"); },
    // ---- 屋根裏
    ladderDown(c) {
      c.go("car");
      c.say("はしごを下りて、ガレージにもどった。");
    },
    trunk(c) {
      c.go("trunk");
      if (!c.on("trunk")) c.say("大きな古いトランク。4色の帯がぐるりと巻いてあり、4けたのダイヤル錠がついている。");
    },
    trunkDial(c, arg) {
      if (c.on("trunk")) return;
      turn(c, "trunk", arg, 10);
      if (dials(c.s, "trunk", 4).join("") === TRUNK_CODE.join("")) {
        c.set("trunk");
        c.say("カチャ。ダイヤル錠が外れて、トランクのふたが開いた!");
      }
    },
    shutterKey(c) {
      if (c.on("gotShutterKey")) return;
      c.set("gotShutterKey");
      c.give("shutterKey");
    },
    window(c) { c.say("小さな丸い窓。夕日が差しこんでいる。窓は小さすぎて、外には出られない。"); },
    bulb(c) { c.say(c.on("power") ? "裸電球が、屋根裏をぼんやり照らしている。" : "天井から裸電球が下がっている。ひもを引いても、明かりはつかない。"); },
    boxes(c) {
      if (c.on("boxes")) { c.say("段ボールの中は、古いおもちゃや本ばかりだ。"); return; }
      if (c.use("cutter")) {
        c.set("boxes");
        c.set("gotCarKey");
        c.say("カッターでガムテープを切って、段ボールを開けた。中に、車の鍵が入っていた。");
        c.give("carKey");
        return;
      }
      c.say("積み上げられた段ボール箱。ガムテープでしっかり留めてあって、手では開けられない。");
    },
    horse(c) { c.say("木の馬のおもちゃ。ゆらゆら揺れる。"); },
    radio(c) { c.go("radio"); },
    radioBack(c) {
      if (c.on("radioOpen")) {
        if (!c.on("gotFuse")) { c.set("gotFuse"); c.give("fuse"); return; }
        c.say("ラジオの中には、真空管がたくさん並んでいる。");
        return;
      }
      if (c.use("driver")) {
        c.set("radioOpen");
        c.say("ドライバーでねじを外し、裏ぶたを開けた。中に、紙を巻いたヒューズがテープで留めてある。");
        return;
      }
      c.say("ラジオの裏ぶた。4本のねじで留めてある。");
    },
    radioOn(c) {
      if (!c.on("power")) { c.say("古い真空管ラジオ。スイッチを入れても、何も聞こえない。"); return; }
      c.set("radio", !c.on("radio"));
      c.say(c.on("radio") ? "ラジオから、雑音まじりの天気予報が流れてきた。「今夜は晴れ、星がよく見えるでしょう」" : "ラジオを消した。");
    },
  },
  goals: [
    { done: (s) => !!s.f.gotHook, hints: ["高いところに届く道具がほしい。", "棚の横に、長い棒が立てかけてある。", "棚の画面で、フック棒をタップして取る。"] },
    { done: (s) => !!s.f.ladder, hints: ["天井の点検口に、ひもが下がっている。", "フック棒なら、高いひもにも届く。", "車の画面で、「フック棒」を選んだまま天井の点検口をタップする。"] },
    { done: (s) => !!s.f.gotCutter, hints: ["作業台を調べてみよう。", "作業台に近づき、引き出しを開けよう。", "作業台の上の画面で、引き出しをタップするとカッターがある。"] },
    { done: (s) => !!s.f.gotCarKey, hints: ["屋根裏に、開けていない箱がある。", "屋根裏の物置の段ボールは、ガムテープで留めてある。", "屋根裏(物置)で、「カッター」を選んだまま段ボールをタップする。"] },
    { done: (s) => !!s.f.car, hints: ["手に入れた鍵は、何の鍵?", "ガレージの車のドアをタップしてみよう。", "「車の鍵」を選んだまま、車をタップする。"] },
    { done: (s) => !!s.f.gotDriver && !!s.f.gotRag, hints: ["車の中をすみずみまで調べよう。", "グローブボックスとドアポケットに、何か入っている。", "車の中で、グローブボックスとドアポケットをタップして、ドライバーとウエスを取る。"] },
    { done: (s) => !!s.f.gotFuse, hints: ["ねじで留めてあるものを探そう。", "屋根裏の古いラジオの裏ぶたは、ねじで留めてある。", "ラジオに近づき、「ドライバー」を選んだまま裏ぶたをタップし、中のヒューズを取る。"] },
    { done: (s) => !!s.f.power, hints: ["ガレージの電気が止まっているのは、なぜだろう。", "シャッターの横のヒューズ箱に、ヒューズが1か所抜けている。", "ヒューズ箱に近づき、「ヒューズ」を選んだまま、空いている場所をタップする。"] },
    { done: (s) => !!s.f.wiped, hints: ["ほこりで読めなかったものがある。", "棚のペンキ缶のふたが、ほこりをかぶっている。", "ペンキ缶に近づき、「ウエス」を選んだまま缶をタップする。"] },
    { done: (s) => !!s.f.trunk, hints: ["屋根裏のトランクには、4色の帯が巻いてある。", "帯の色の順に、同じ色のペンキ缶の数字を読もう。", "帯は青・赤・緑・黄。缶は青3・赤7・緑8・黄1。トランクを 3781 に合わせる。"] },
    { done: (s) => !!s.f.gotShutterKey, hints: ["開いたトランクの中を見よう。", "トランクの中の鍵をタップして取る。"] },
    { done: (s) => !!s.f.keyOn, hints: ["シャッターの鍵を使う場所は?", "シャッターの横の操作盤に、鍵穴のあるスイッチがある。", "電気を通してから、「シャッターの鍵」を選んだまま、操作盤の鍵穴をタップする。"] },
    { done: (s) => s.won, hints: ["操作盤のランプが緑になった。", "操作盤の「開」のボタンを押す。"] },
  ],
};
