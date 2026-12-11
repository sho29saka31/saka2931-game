import type { Ctx, Level, State } from "../core";
import { dials, turn } from "../core";

// 中級「和室からの脱出」
// 流れ: 押入れの布団(扇子)→ 扇子で火鉢の灰をあおぐ(小さな鍵)→ 押入れの茶箱(電球)→ 行灯に電球を入れる
//      → 天井の電気を消して行灯をつけると、紙に絵(雪・桜・紅葉・波)→ 寄木の箱の面をその順に押す(銅の鍵)
//      → 茶だんす(4つめの湯のみ)→ 湯のみの底の数字を掛け軸の順(月・雪・花・鳥)に読む(6294)→ 雨戸の南京錠
export const CUPS = [
  { id: "moon", name: "月", n: 6 },
  { id: "snow", name: "雪", n: 2 },
  { id: "flower", name: "花", n: 9 },
  { id: "bird", name: "鳥", n: 4 },
];
/** 掛け軸の上から: 月・雪・花・鳥 */
export const LOCK_CODE = [6, 2, 9, 4];
/** 寄木の箱の面(絵) */
export const SIDES = [
  { id: "top", name: "上", pic: "桜" },
  { id: "right", name: "右", pic: "波" },
  { id: "bottom", name: "下", pic: "紅葉" },
  { id: "left", name: "左", pic: "雪" },
];
/** 行灯に浮かぶ絵の順(雪・桜・紅葉・波) */
export const BOX_ORDER = ["left", "top", "bottom", "right"];

/** 部屋が暗く、行灯がついているか */
export const shadeVisible = (s: State) => !!s.f.dark && !!s.f.andon;

function seeShade(c: Ctx) {
  if (shadeVisible(c.s) && !c.on("shade")) {
    c.set("shade");
    c.say("暗い部屋で、行灯の紙に、うっすらと4つの絵が浮かび上がった。", true);
  }
}

export const washitsu: Level = {
  id: "washitsu",
  rank: "中級",
  title: "和室からの脱出",
  intro: "畳のにおいで目が覚めた。古い家の和室だ。障子の向こうの縁側には雨戸が閉まっていて、南京錠がかかっているらしい。",
  outro: "南京錠が外れ、雨戸をがらがらと開けると、庭の緑が見えた。和室から脱出した!",
  start: "shoji",
  items: {
    fan: { name: "扇子", desc: "竹の骨に和紙をはった扇子。あおぐと、強い風が起こせる。" },
    smallKey: { name: "小さな鍵", desc: "火鉢の灰の中から出てきた、黒い小さな鍵。南京錠のものだろうか。" },
    bulb: { name: "電球", desc: "丸い小さな電球。行灯に使うものらしい。" },
    copperKey: { name: "銅の鍵", desc: "寄木の箱に入っていた、赤茶色の鍵。持ち手に「茶」と彫ってある。" },
    cup: { name: "湯のみ", desc: "鳥の絵がついた湯のみ。ちゃぶ台の湯のみと同じ形だ。" },
  },
  views: {
    shoji: { name: "障子", left: "chabudai", right: "tokonoma" },
    tokonoma: { name: "床の間", left: "shoji", right: "oshiire" },
    oshiire: { name: "押入れ", left: "tokonoma", right: "chabudai" },
    chabudai: { name: "ちゃぶ台", left: "oshiire", right: "shoji" },
    engawa: { name: "縁側", back: "shoji" },
    padlock: { name: "雨戸の南京錠", back: "engawa" },
    andon: { name: "行灯", back: "shoji" },
    scroll: { name: "掛け軸", back: "tokonoma" },
    yosegi: { name: "寄木の箱", back: "tokonoma" },
    chabako: { name: "茶箱", back: "oshiire" },
    hibachi: { name: "火鉢", back: "chabudai" },
    cups: { name: "湯のみ", back: "chabudai" },
    tansu: { name: "茶だんす", back: "chabudai" },
  },
  actions: {
    // ---- 天井の電気(どの画面からでも)
    cord(c) {
      c.set("dark", !c.on("dark"));
      c.say(c.on("dark") ? "電気のひもを引くと、部屋が暗くなった。" : "電気のひもを引くと、明かりがついた。");
      seeShade(c);
    },
    // ---- 障子
    shoji(c) {
      c.go("engawa");
      if (!c.on("shojiOpen")) {
        c.set("shojiOpen");
        c.say("障子を開けると、縁側に出た。外側の雨戸が閉まっていて、真ん中に南京錠がかかっている。");
      }
    },
    padlock(c) {
      c.go("padlock");
      if (!c.on("padlock")) c.say("4つの数字を合わせる南京錠だ。");
    },
    lockDial(c, arg) {
      if (c.on("padlock")) return;
      turn(c, "lock", arg, 10);
      if (dials(c.s, "lock", 4).join("") === LOCK_CODE.join("")) {
        c.set("padlock");
        c.say("カチン。南京錠が外れた!");
      }
    },
    amado(c) {
      if (c.on("padlock")) {
        c.say("雨戸を開けた。");
        c.win();
        return;
      }
      c.say("雨戸。南京錠がかかっていて動かない。");
    },
    garden(c) { c.say("雨戸のすきまから、少しだけ光がもれている。"); },
    andon(c) {
      if (!c.on("bulbIn")) {
        if (c.use("bulb")) {
          c.take("bulb");
          c.set("bulbIn");
          c.say("行灯の中に電球を取りつけた。横にスイッチがある。");
          return;
        }
        c.say("紙をはった四角い行灯。中をのぞくと、電球がついていない。");
        return;
      }
      if (!c.on("andon")) {
        c.set("andon");
        c.say(c.on("dark") ? "行灯のスイッチを入れると、やわらかい明かりがともった。" : "行灯のスイッチを入れた。でも部屋が明るくて、あまり変わらない。");
        seeShade(c);
        return;
      }
      c.go("andon");
    },
    andonSwitch(c) {
      c.set("andon", false);
      c.say("行灯の明かりを消した。");
      c.go("shoji");
    },
    shade(c) {
      c.say(shadeVisible(c.s) ? "紙に、雪・桜・紅葉・波の絵が、この順に並んで浮かんでいる。" : "白い和紙がはってある。");
    },
    // ---- 床の間
    scroll(c) { c.go("scroll"); },
    scrollPic(c, id) {
      const t: Record<string, string> = { moon: "いちばん上に、まるい月。", snow: "上から2つめに、雪の結晶。", flower: "上から3つめに、桜の花。", bird: "いちばん下に、小さな鳥。" };
      c.say(t[id!] ?? "");
    },
    vase(c) { c.say("花びんに、ススキが生けてある。"); },
    yosegi(c) {
      c.go("yosegi");
      if (!c.on("yosegi")) c.say("細かい木の模様の小箱。ふたは開かない。4つの面に、それぞれ絵が彫ってある。");
    },
    side(c, id) {
      if (c.on("yosegi")) return;
      const seq = String(c.get("seq") ?? "").split(",").filter(Boolean);
      seq.push(id!);
      const ok = seq.every((x, i) => x === BOX_ORDER[i]);
      const name = SIDES.find((x) => x.id === id)?.pic;
      if (!ok) {
        c.set("seq", "");
        c.say(`${name}の面を押した。……カタン。ほかの面も、全部もとにもどってしまった。`);
        return;
      }
      if (seq.length === BOX_ORDER.length) {
        c.set("seq", "");
        c.set("yosegi");
        c.say(`${name}の面を押すと、カチリと音がして、ふたがすっと開いた!`);
        return;
      }
      c.set("seq", seq.join(","));
      c.say(`${name}の面を押すと、少しだけ沈んだ。`);
    },
    copperKey(c) {
      if (c.on("gotCopper")) return;
      c.set("gotCopper");
      c.give("copperKey");
    },
    // ---- 押入れ
    oshiire(c) {
      if (!c.on("oshiire")) {
        c.set("oshiire");
        c.say("押入れのふすまを開けた。上の段には布団、下の段には茶箱がある。");
        return;
      }
      c.say("押入れ。上の段に布団、下の段に茶箱。");
    },
    futon(c) {
      if (c.on("gotFan")) { c.say("布団の間には、もう何もない。"); return; }
      c.set("gotFan");
      c.say("布団を持ち上げると、間に扇子がはさまっていた。");
      c.give("fan");
    },
    chabako(c) {
      c.go("chabako");
      if (!c.on("chabako")) c.say("お茶の葉をしまう木の箱。前に、鍵で開ける南京錠がついている。");
    },
    chabakoLock(c) {
      if (c.on("chabako")) return;
      if (c.use("smallKey")) {
        c.take("smallKey");
        c.set("chabako");
        c.say("黒い小さな鍵で、南京錠が外れた。ふたを開けると、中に電球が入っていた。");
        return;
      }
      c.say("小さな南京錠。鍵がないと開かない。");
    },
    bulb(c) {
      if (c.on("gotBulb")) return;
      c.set("gotBulb");
      c.give("bulb");
    },
    // ---- ちゃぶ台
    cups(c) { c.go("cups"); },
    teapot(c) { c.say("急須。中は空っぽで、お茶の葉も入っていない。"); },
    place(c) {
      if (c.on("cupPlaced")) return;
      if (c.use("cup")) {
        c.take("cup");
        c.set("cupPlaced");
        c.say("鳥の湯のみを、あいている場所に置いた。4つそろった。");
        return;
      }
      c.say("湯のみが3つ。もう1つ置けそうな、あいた場所がある。");
    },
    flip(c, id) {
      const cup = CUPS.find((x) => x.id === id);
      if (!cup) return;
      if (id === "bird" && !c.on("cupPlaced")) return;
      const k = `flip_${id}`;
      c.set(k, !c.on(k));
      c.say(c.on(k) ? `${cup.name}の湯のみを裏返すと、底に「${cup.n}」と書いてある。` : `${cup.name}の湯のみを元にもどした。`);
    },
    hibachi(c) { c.go("hibachi"); },
    ash(c) {
      if (c.on("hibachi")) { c.say("灰はすっかり飛んで、底が見えている。"); return; }
      if (c.use("fan")) {
        c.set("hibachi");
        c.say("扇子で強くあおぐと、灰がふわっと舞い上がった。底から、黒い鍵が出てきた!");
        c.give("smallKey");
        return;
      }
      c.say("火鉢には火の気がなく、白い灰がたっぷり入っている。手でかき回すと、灰だらけになりそうだ。");
    },
    tansu(c) {
      c.go("tansu");
      if (!c.on("tansu")) c.say("小さな茶だんす。とびらに銅色の鍵穴がある。");
    },
    tansuDoor(c) {
      if (c.on("tansu")) return;
      if (c.use("copperKey")) {
        c.take("copperKey");
        c.set("tansu");
        c.say("銅の鍵で、茶だんすのとびらが開いた。中に湯のみが1つある。");
        return;
      }
      c.say("鍵がかかっている。銅色の鍵穴だ。");
    },
    cup(c) {
      if (c.on("gotCup")) return;
      c.set("gotCup");
      c.give("cup");
    },
    tea(c) { c.say("お茶の缶。ふたを開けると、いいにおいがする。中には茶葉だけだ。"); },
  },
  goals: [
    { done: (s) => !!s.f.gotFan, hints: ["部屋の中で、まだ開けていないところは?", "押入れのふすまを開けて、上の段の布団を調べよう。", "押入れを開け、布団をタップすると扇子がある。"] },
    { done: (s) => !!s.f.hibachi, hints: ["扇子で風を起こすと、何かが飛びそうだ。", "ちゃぶ台の横の火鉢には、灰がたっぷり入っている。", "火鉢に近づき、「扇子」を選んだまま灰をタップする。"] },
    { done: (s) => !!s.f.gotBulb, hints: ["小さな鍵で開く南京錠はどこ?", "押入れの下の段の茶箱に、南京錠がついている。", "茶箱に近づき、「小さな鍵」を選んだまま南京錠をタップして、中の電球を取る。"] },
    { done: (s) => !!s.f.bulbIn, hints: ["電球が足りない照明がある。", "障子の横の行灯をのぞいてみよう。", "「電球」を選んだまま、行灯をタップする。"] },
    { done: (s) => !!s.f.shade, hints: ["行灯の明かりは、明るい部屋では目立たない。", "天井から下がっている電気のひもを引いて、部屋を暗くしてみよう。", "電気のひもを引いて暗くし、行灯のスイッチを入れる。紙に絵が浮かぶ。"] },
    { done: (s) => !!s.f.yosegi, hints: ["行灯に浮かんだ4つの絵と、同じ絵がほかにもある。", "床の間の寄木の箱の4つの面に、雪・桜・紅葉・波が彫ってある。", "寄木の箱で、雪(左)→ 桜(上)→ 紅葉(下)→ 波(右)の順に面を押す。"] },
    { done: (s) => !!s.f.gotCopper, hints: ["開いた寄木の箱の中を見よう。", "箱の中の銅の鍵をタップして取る。"] },
    { done: (s) => !!s.f.gotCup, hints: ["銅の鍵の持ち手に「茶」と彫ってある。", "ちゃぶ台の部屋に、茶だんすがある。", "茶だんすに近づき、「銅の鍵」を選んだままとびらをタップし、中の湯のみを取る。"] },
    { done: (s) => !!s.f.cupPlaced, hints: ["この湯のみは、ちゃぶ台の湯のみと同じ形だ。", "ちゃぶ台の湯のみのところに、あいた場所がある。", "湯のみに近づき、「湯のみ」を選んだまま、あいた場所をタップする。"] },
    { done: (s) => !!s.f.padlock, hints: ["湯のみの底を見てみよう。読む順番は、床の間に書いてある。", "掛け軸には、上から月・雪・花・鳥の絵がある。湯のみの絵と同じだ。", "月6・雪2・花9・鳥4。縁側の南京錠を 6294 に合わせる。"] },
    { done: (s) => s.won, hints: ["南京錠は外れた。あとは開けるだけ。", "縁側の雨戸をタップする。"] },
  ],
};
