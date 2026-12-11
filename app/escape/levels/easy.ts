import type { Level } from "../core";
import { dials, turn } from "../core";

// 初級「リビングからの脱出」
// 流れ: クッションの下の小さな鍵 → テレビ台の引き出し(乾電池) → リモコンに電池を入れる → テレビに色の順番
//      → 本の背の数字を色の順に読む(2・5・8) → 本棚の箱 → ドアの鍵 → 玄関
export const BOX_CODE = [2, 5, 8];

export const easy: Level = {
  id: "easy",
  rank: "初級",
  title: "リビングからの脱出",
  intro: "目が覚めると、知らない家のリビングにいた。玄関のドアには鍵がかかっている。部屋のものを調べて、外に出よう。",
  outro: "ドアが開き、外の光が差しこんだ。リビングから脱出した!",
  start: "door",
  items: {
    smallKey: { name: "小さな鍵", desc: "ソファのクッションの下にあった、小さな銀色の鍵。家具の鍵だろうか。" },
    battery: { name: "乾電池", desc: "単3形の乾電池が2本。まだ使えそうだ。" },
    remote: { name: "リモコン", desc: "テレビのリモコン。裏のふたを開けると、電池が入っていない。" },
    remoteOn: { name: "リモコン(電池入り)", desc: "乾電池を入れたテレビのリモコン。これで操作できそうだ。" },
    doorKey: { name: "ドアの鍵", desc: "大きめの鍵。家のアイコンがついたキーホルダーがぶら下がっている。" },
  },
  views: {
    door: { name: "玄関側", left: "tv", right: "shelf" },
    shelf: { name: "本棚", left: "door", right: "sofa" },
    sofa: { name: "ソファ", left: "shelf", right: "tv" },
    tv: { name: "テレビ", left: "sofa", right: "door" },
    shelfZoom: { name: "本棚の中", back: "shelf" },
    box: { name: "木の箱", back: "shelfZoom" },
    tvZoom: { name: "テレビの画面", back: "tv" },
  },
  actions: {
    door(c) {
      if (c.use("doorKey")) {
        c.take("doorKey");
        c.set("door");
        c.say("鍵を回すと、カチャリと音がした。");
        c.win();
        return;
      }
      c.say(c.has("doorKey") ? "鍵がかかっている。持っている鍵が合いそうだ。" : "玄関のドア。鍵がかかっていて開かない。");
    },
    clock(c) { c.say("壁の時計。10時10分で止まっている。"); },
    plant(c) { c.say("観葉植物。よく育っている。鉢の中には土しかない。"); },
    rug(c) { c.say("ふかふかのラグ。めくっても何もなかった。"); },
    cushion(c) {
      if (c.on("cushion")) { c.say("クッションの下には、もう何もない。"); return; }
      c.set("cushion");
      c.say("クッションを持ち上げると、下に何か光るものが……");
      c.give("smallKey");
    },
    curtain(c) {
      c.set("curtain", !c.on("curtain"));
      c.say(c.on("curtain") ? "カーテンを開けた。外は晴れている。窓ははめ殺しで開かない。" : "カーテンを閉めた。");
    },
    lamp(c) { c.say("フロアランプ。スイッチを押しても明かりはつかない。"); },
    openShelf(c) { c.go("shelfZoom"); },
    book(c, color) {
      const no: Record<string, number> = { green: 7, blue: 2, yellow: 8, red: 5 };
      const name: Record<string, string> = { green: "緑", blue: "青", yellow: "黄色", red: "赤" };
      c.say(`${name[color!]}の本。背表紙に大きく「${no[color!]}」と書いてある。中は白紙だ。`);
    },
    openBox(c) {
      c.go("box");
      if (!c.on("box")) c.say("3けたのダイヤル錠がついた木の箱。");
    },
    dial(c, arg) {
      if (c.on("box")) return;
      turn(c, "box", arg, 10);
      if (dials(c.s, "box", 3).join("") === BOX_CODE.join("")) {
        c.set("box");
        c.say("カチッ。ダイヤル錠が外れて、ふたが開いた!");
      }
    },
    boxKey(c) {
      if (c.on("gotDoorKey")) return;
      c.set("gotDoorKey");
      c.give("doorKey");
    },
    drawer(c) {
      if (c.on("drawer")) {
        c.say(c.on("gotBattery") ? "引き出しの中は空っぽだ。" : "引き出しの中に乾電池がある。");
        return;
      }
      if (c.use("smallKey")) {
        c.take("smallKey");
        c.set("drawer");
        c.say("小さな鍵がぴったり合った。引き出しが開いた。");
        return;
      }
      c.say("テレビ台の引き出し。小さな鍵穴があって、開かない。");
    },
    battery(c) {
      if (c.on("gotBattery")) return;
      c.set("gotBattery");
      c.give("battery");
    },
    remote(c) {
      if (c.on("gotRemote")) return;
      c.set("gotRemote");
      c.give("remote");
    },
    tv(c) {
      if (c.on("tv")) { c.go("tvZoom"); return; }
      if (c.use("remoteOn")) {
        c.set("tv");
        c.say("リモコンの電源ボタンを押すと、テレビがついた。");
        c.go("tvZoom");
        return;
      }
      if (c.use("remote")) { c.say("ボタンを押しても反応がない。リモコンに電池が入っていないようだ。"); return; }
      c.say("テレビ。本体にはボタンが見当たらない。リモコンが必要だ。");
    },
    screen(c) { c.say("画面に「じゅんばん」という文字と、色のついた四角が3つ並んでいる。"); },
  },
  combine(c, a, b) {
    if (a === "remote" && b === "battery") {
      c.take("remote");
      c.take("battery");
      c.set("remoteOn");
      c.say("リモコンに乾電池を入れた。");
      c.give("remoteOn");
      return true;
    }
    return false;
  },
  goals: [
    { done: (s) => !!s.f.cushion, hints: ["部屋をぐるっと見て、まだ調べていない家具を探そう。", "ソファのあたりが怪しい。", "ソファのクッションをタップすると、下に小さな鍵がある。"] },
    { done: (s) => !!s.f.drawer, hints: ["小さな鍵が合いそうな、小さな鍵穴を探そう。", "テレビ台の引き出しに小さな鍵穴がある。", "持ち物の「小さな鍵」をタップして選んだまま、テレビ台の引き出しをタップする。"] },
    { done: (s) => !!s.f.gotBattery && !!s.f.gotRemote, hints: ["開いた引き出しの中と、テレビのまわりをよく見よう。", "引き出しの乾電池と、テレビ台の上のリモコンを取ろう。"] },
    { done: (s) => !!s.f.remoteOn, hints: ["手に入れた2つのものは、組み合わせられそうだ。", "持ち物の乾電池を2回タップして調べ、「組み合わせる」からリモコンを選ぶ。"] },
    { done: (s) => !!s.f.tv, hints: ["電池の入ったリモコンで、何かを操作してみよう。", "「リモコン(電池入り)」を選んだまま、テレビをタップする。"] },
    { done: (s) => !!s.f.box, hints: ["テレビに出た色の順番は、何かを読む順番のようだ。", "本棚の本にも同じ色がある。背表紙の数字に注目しよう。", "青→赤→黄色の順に本の数字を読むと 2・5・8。本棚の木の箱のダイヤルを 258 に合わせる。"] },
    { done: (s) => !!s.f.gotDoorKey, hints: ["開いた木の箱の中を見よう。", "箱の中の鍵をタップして取る。"] },
    { done: (s) => s.won, hints: ["手に入れた鍵が合いそうな扉は?", "「ドアの鍵」を選んだまま、玄関のドアをタップする。"] },
  ],
};
