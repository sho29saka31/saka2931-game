import type { Ctx, Level, State } from "../core";
import { dials, turn } from "../core";

// 上級「古い一軒家からの脱出」(寝室・廊下・洗面所・書斎・玄関)
// 流れ: さかさまの絵を直して鳥の向き(↑←↓→)→ ナイトテーブル(懐中電灯)→ ベッドの下(ドライバー)
//      → 洗面所でお湯を出し、くもった鏡に左右反対の文字(HOME)→ クローゼット(ヒューズ・ハンガー)
//      → ハンガーで浴槽の栓を抜く(書斎の鍵)→ 分電盤のふたを外し、ヒューズを入れて電気をつける
//      → 書斎の写真の裏の誕生月を年上から(7392)→ 金庫(玄関の鍵)
//      → 寝室の蓄光シールを光らせる(8516)→ 玄関の鍵と暗証番号で脱出
export const ARROWS = ["↑", "→", "↓", "←"];
/** 正しい向きの絵の鳥(左から ↑ ← ↓ →) */
export const BIRDS = [0, 3, 2, 1];
export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const CLOSET_WORD = "HOME";
export const SAFE_CODE = "7392";
export const PANEL_CODE = "8516";

/** 寝室が暗いか(カーテンを閉め、電気がついていない) */
export const bedroomDark = (s: State) => !!s.f.curtain && !(s.f.power && s.f.light);
/** 蓄光シールが光って見えるか */
export const glowing = (s: State) => bedroomDark(s) && !!s.f.charged;

function checkGlow(c: Ctx) {
  if (glowing(c.s)) {
    c.set("glowSeen");
    c.say("暗くなった部屋で、ベッドの上の壁に、緑色に光る数字が浮かび上がった!", true);
  }
}

function keypad(c: Ctx, key: string, arg: string | undefined, max = 4) {
  const cur = String(c.get(key) ?? "");
  if (arg === "C") { c.set(key, ""); return null; }
  if (arg === "E") { c.set(key, ""); return cur; }
  if (cur.length < max) c.set(key, cur + arg);
  return null;
}

export const hard: Level = {
  id: "hard",
  rank: "上級",
  title: "古い一軒家からの脱出",
  intro: "古い一軒家の寝室で目を覚ました。家の電気は止まっていて、玄関には鍵と暗証番号のパネルがついているらしい。家じゅうを調べて、外へ出よう。",
  outro: "鍵が回り、パネルが緑に光る。玄関のドアを押し開けると、夕方の風が吹きこんできた。一軒家から脱出した!",
  start: "b1",
  items: {
    flashlight: { name: "懐中電灯", desc: "小さな懐中電灯。スイッチを入れると、まっすぐな光が出る。" },
    driver: { name: "ドライバー", desc: "マイナスのドライバー。ベッドの下に転がっていた。" },
    fuse: { name: "ヒューズ", desc: "ガラスの筒に金属のふたがついたヒューズ。分電盤で使うものだ。" },
    hanger: { name: "ハンガー", desc: "針金のハンガー。先がフックになっていて、何かを引っかけられそうだ。" },
    studyKey: { name: "書斎の鍵", desc: "浴槽の底に沈んでいた鍵。タグに「書斎」と書いてある。" },
    photo: {
      name: "家族の写真",
      desc: (s) => s.f.photoBack
        ? "写真の裏に、家族の生年月が書いてある。「わたし 2008年2月/母 1980年9月/祖母 1950年7月/父 1978年3月」"
        : "4人の家族が写った写真。裏にも何か書いてあるようだ。",
      verbs: [{ label: "裏返す", action: "flipPhoto" }],
    },
    entKey: { name: "玄関の鍵", desc: "金庫に入っていた、古くて重い鍵。玄関の鍵らしい。" },
  },
  views: {
    b1: { name: "寝室(ベッド)", left: "b2", right: "b2" },
    b2: { name: "寝室(クローゼット)", left: "b1", right: "b1" },
    hall: { name: "廊下", left: "entrance", right: "entrance" },
    entrance: { name: "玄関", left: "hall", right: "hall" },
    bath: { name: "洗面所", back: "hall" },
    study: { name: "書斎", back: "hall" },
    painting: { name: "額の絵", back: "b2" },
    night: { name: "ナイトテーブル", back: "b1" },
    underBed: { name: "ベッドの下", back: "b1" },
    closet: { name: "クローゼット", back: "b2" },
    mirror: { name: "鏡", back: "bath" },
    tub: { name: "浴槽", back: "bath" },
    breaker: { name: "分電盤", back: "hall" },
    diary: { name: "日記", back: "study" },
    safe: { name: "金庫", back: "study" },
    panel: { name: "暗証番号パネル", back: "entrance" },
  },
  actions: {
    // ---- 寝室(ベッド側)
    pillow(c) { c.say("ふかふかの枕。下には何もない。"); },
    clock(c) { c.say("目覚まし時計。電池が抜かれていて、針は止まっている。"); },
    window(c) { c.say(c.on("curtain") ? "カーテンが閉まっている。" : "窓の外は夕方だ。窓は固くて開かない。"); },
    curtain(c) {
      c.set("curtain", !c.on("curtain"));
      c.say(c.on("curtain") ? "カーテンを閉めた。" : "カーテンを開けた。部屋が明るくなった。");
      if (c.on("curtain") && bedroomDark(c.s) && !c.on("charged")) c.say("部屋が暗くなった。壁に何か貼ってあるようだが、よく見えない。", true);
      checkGlow(c);
    },
    stickers(c) {
      if (c.use("flashlight")) {
        c.set("charged");
        c.say(bedroomDark(c.s) ? "星のシールに懐中電灯の光を当てた。シールがうっすら光をためていく……" : "星のシールに光を当てた。明るくてよく分からない。");
        checkGlow(c);
        return;
      }
      if (glowing(c.s)) { c.say("壁の星のシールが、緑色に光って数字を描いている。"); return; }
      c.say(bedroomDark(c.s) ? "暗くて、何が貼ってあるのか分からない。" : "ベッドの上の壁に、星の形のシールがたくさん貼ってある。夜光シールだろうか。");
    },
    night(c) { c.go("night"); },
    arrow(c, arg) {
      if (c.on("night")) return;
      turn(c, "arw", arg, 4);
      if (dials(c.s, "arw", 4).join() === BIRDS.join()) {
        c.set("night");
        c.say("カチッ。矢印がそろい、引き出しが開いた!");
      }
    },
    flashlight(c) {
      if (c.on("gotFlash")) return;
      c.set("gotFlash");
      c.give("flashlight");
    },
    underBed(c) {
      c.go("underBed");
      if (c.use("flashlight")) light(c);
    },
    bedDark(c) {
      if (c.use("flashlight")) { light(c); return; }
      if (c.on("bedLit")) {
        if (c.on("gotDriver")) { c.say("ほこりしかない。"); return; }
        c.set("gotDriver");
        c.give("driver");
        return;
      }
      c.say("ベッドの下は暗くて、奥が見えない。何か光るものがあれば……");
    },
    // ---- 寝室(クローゼット側)
    painting(c) { c.go("painting"); },
    paintingFix(c) {
      c.set("paintFixed", !c.on("paintFixed"));
      c.say(c.on("paintFixed") ? "額をまっすぐに直した。プレートの文字が読めるようになった。" : "額を元のさかさまに戻した。");
    },
    paintingLook(c) {
      c.say(c.on("paintFixed")
        ? "題名は「とびたつ四羽」。鳥たちが、ばらばらの方向を向いている。"
        : "下のプレートの文字が、さかさまになっている。この額、上下が反対に掛かっているのでは?");
    },
    closet(c) { c.go("closet"); },
    letter(c, arg) {
      if (c.on("closet")) return;
      turn(c, "ltr", arg, 26);
      if (dials(c.s, "ltr", 4).map((i) => LETTERS[i]).join("") === CLOSET_WORD) {
        c.set("closet");
        c.say("ガチャ。文字がそろって、クローゼットが開いた!");
      }
    },
    fuse(c) {
      if (c.on("gotFuse")) return;
      c.set("gotFuse");
      c.give("fuse");
    },
    hanger(c) {
      if (c.on("gotHanger")) return;
      c.set("gotHanger");
      c.give("hanger");
    },
    coat(c) { c.say("冬のコート。ポケットは空っぽだ。"); },
    lightSwitch(c) {
      if (!c.on("power")) { c.say("カチ、カチ。電気が来ていないようだ。"); return; }
      c.set("light", !c.on("light"));
      if (c.on("light")) { c.set("charged"); c.say("寝室の電気をつけた。"); }
      else c.say("寝室の電気を消した。");
      checkGlow(c);
    },
    bedroomDoor(c) { c.go("hall"); },
    // ---- 廊下
    toBedroom(c) { c.go("b2"); },
    toBath(c) { c.go("bath"); },
    studyDoor(c) {
      if (!c.on("studyOpen")) {
        if (c.use("studyKey")) {
          c.take("studyKey");
          c.set("studyOpen");
          c.say("書斎の鍵が開いた。");
        } else {
          c.say("「書斎」と札のかかったドア。鍵がかかっている。");
          return;
        }
      }
      if (!c.on("power")) {
        c.say("書斎には窓がなく、真っ暗だ。部屋の電気がつけば……", !!c.msg);
        return;
      }
      c.set("inStudy");
      c.go("study");
    },
    breaker(c) {
      c.go("breaker");
      if (c.use("driver")) openCover(c);
    },
    cover(c) {
      if (c.use("driver")) { openCover(c); return; }
      c.say("分電盤のふたは、ネジで留めてある。");
    },
    fuseSlot(c) {
      if (c.on("fuseIn")) { c.say("ヒューズがしっかりはまっている。"); return; }
      if (c.use("fuse")) {
        c.take("fuse");
        c.set("fuseIn");
        c.say("空いていた差しこみ口に、ヒューズをはめた。");
        return;
      }
      c.say("ヒューズの差しこみ口が1つ空いている。");
    },
    mainSwitch(c) {
      if (c.on("power")) { c.say("メインスイッチは入っている。電気はちゃんと来ている。"); return; }
      if (!c.on("fuseIn")) { c.say("スイッチを上げても、パチッと音がして、すぐ落ちてしまう。ヒューズが足りないようだ。"); return; }
      c.set("power");
      c.say("メインスイッチを上げると、家じゅうに電気が戻った!");
    },
    hallLamp(c) { c.say(c.on("power") ? "廊下の電灯がついている。" : "廊下の電灯。今はついていない。"); },
    // ---- 洗面所
    mirror(c) { c.go("mirror"); },
    tap(c, kind) {
      if (kind === "hot") {
        c.set("fog");
        c.say("お湯を出すと、湯気がもうもうと立ちのぼった。鏡がくもっていく……");
      } else {
        c.say("冷たい水が出た。");
      }
    },
    mirrorLook(c) {
      c.say(c.on("fog")
        ? "くもった鏡に、指でなぞったような文字が浮かんでいる。左右が反対の文字みたいだ。"
        : "鏡に自分の顔が映っている。顔色はいまひとつだ。");
    },
    towel(c) { c.say("きれいにたたまれたタオル。"); },
    tub(c) { c.go("tub"); if (c.use("hanger")) drain(c); },
    plug(c) {
      if (c.use("hanger")) { drain(c); return; }
      if (c.on("drained")) { c.say("水は抜けた。"); return; }
      c.say("栓のチェーンが根元で切れていて、手では引っぱれない。水は冷たく、濁っていて、底に何か光っている。");
    },
    tubKey(c) {
      if (!c.on("drained") || c.on("gotStudyKey")) return;
      c.set("gotStudyKey");
      c.give("studyKey");
    },
    // ---- 書斎
    photoFrame(c) {
      if (c.on("gotPhoto")) { c.say("空の写真立て。"); return; }
      c.set("gotPhoto");
      c.say("写真立てから写真を抜き取った。", false);
      c.give("photo");
    },
    flipPhoto(c) {
      c.set("photoBack", !c.on("photoBack"));
      c.say(c.on("photoBack") ? "写真を裏返した。" : "写真を表に戻した。");
    },
    diary(c) { c.go("diary"); },
    books(c) { c.say("難しそうな本がぎっしり並んでいる。「世界の鳥」「鏡の科学」「夜光の不思議」……"); },
    globe(c) { c.say("古い地球儀。回すとカラカラ音がするが、何も出てこない。"); },
    safe(c) { c.go("safe"); },
    safeKey(c, arg) {
      if (c.on("safe")) return;
      const tried = keypad(c, "safeIn", arg);
      if (tried === null) return;
      if (tried === SAFE_CODE) { c.set("safe"); c.say("ピピッ。金庫の扉が開いた!"); }
      else c.say("ブブー。番号がちがうようだ。");
    },
    entKey(c) {
      if (!c.on("safe") || c.on("gotEntKey")) return;
      c.set("gotEntKey");
      c.give("entKey");
    },
    // ---- 玄関
    toHall(c) { c.go("hall"); },
    shoes(c) { c.say("靴箱。中には古い靴が数足。"); },
    keyhole(c) {
      if (c.on("lockKey")) { c.say("鍵はもう開いている。"); return; }
      if (c.use("entKey")) {
        c.take("entKey");
        c.set("lockKey");
        c.say("ガチャリ。玄関の鍵が開いた。あとは暗証番号だ。");
        if (c.on("lockCode")) { c.win(); }
        return;
      }
      c.say("ドアの鍵穴。古くて大きな鍵穴だ。");
    },
    panel(c) {
      if (!c.on("power")) { c.say("暗証番号のパネル。画面は真っ暗で、電源が入っていない。"); return; }
      c.go("panel");
    },
    panelKey(c, arg) {
      if (c.on("lockCode")) return;
      const tried = keypad(c, "panelIn", arg);
      if (tried === null) return;
      if (tried === PANEL_CODE) {
        c.set("lockCode");
        c.say("ピッ。パネルが緑色に変わった。");
        if (c.on("lockKey")) c.win();
      } else c.say("ブブー。番号がちがうようだ。");
    },
    frontDoor(c) {
      if (c.on("lockKey") && c.on("lockCode")) { c.win(); return; }
      if (c.use("entKey")) { hard.actions.keyhole(c); return; }
      const rest = [!c.on("lockKey") && "鍵", !c.on("lockCode") && "暗証番号"].filter(Boolean).join("と");
      c.say(`玄関のドア。${rest}で閉ざされている。`);
    },
  },
  goals: [
    { done: (s) => !!s.f.gotFlash, hints: ["寝室のナイトテーブルの引き出しに、矢印のダイヤルがついている。", "矢印の向きは、寝室に掛かっている額の絵の鳥と関係がありそうだ。", "絵の下のプレートの文字がさかさま。額をまっすぐに直してから、鳥の向きを左から読む。", "正しい向きの絵では、鳥は左から ↑ ← ↓ →。"] },
    { done: (s) => !!s.f.gotDriver, hints: ["懐中電灯で、暗いところを照らしてみよう。", "寝室のベッドの下は暗くて奥が見えない。", "懐中電灯を選んだままベッドの下をタップし、照らされたドライバーを取る。"] },
    { done: (s) => !!s.f.fog, hints: ["廊下から洗面所に行けるようだ。鏡を調べよう。", "湯気で鏡がくもると、何かが見えるかもしれない。", "洗面台の赤い(お湯の)蛇口をひねってから、鏡を見る。"] },
    { done: (s) => !!s.f.closet, hints: ["鏡に浮かんだ文字は、そのまま読むと意味が通らない。", "鏡の文字は左右が反対に書かれている。右から、裏返して読むと英単語になる。", "クローゼットの文字ダイヤルを HOME に合わせる。"] },
    { done: (s) => !!s.f.gotFuse && !!s.f.gotHanger, hints: ["開いたクローゼットの中を調べよう。", "棚のヒューズと、ハンガーを取る。"] },
    { done: (s) => !!s.f.gotStudyKey, hints: ["洗面所の浴槽の底で、何かが光っている。", "栓のチェーンが切れていて、手では引っぱれない。何か引っかけられるものは?", "ハンガーを選んだまま浴槽の栓をタップして水を抜き、底の鍵を取る。"] },
    { done: (s) => !!s.f.coverOff, hints: ["廊下の高いところに、分電盤がある。", "分電盤のふたはネジで留まっている。", "ドライバーを選んだまま、分電盤のふたをタップする。"] },
    { done: (s) => !!s.f.power, hints: ["分電盤のヒューズが1つ足りない。", "ヒューズを選んだまま空いている差しこみ口をタップし、メインスイッチを上げる。"] },
    { done: (s) => !!s.f.inStudy, hints: ["電気が戻ったので、窓のない部屋にも入れそうだ。", "書斎のドアは、浴槽の底にあった鍵で開く。", "書斎の鍵を選んだまま、廊下の書斎のドアをタップする。"] },
    { done: (s) => !!s.f.safe, hints: ["書斎の机の日記に、金庫の番号の手がかりがある。", "家族の誕生日は、机の写真立ての写真の裏に書いてある。", "写真を取り、持ち物から調べて「裏返す」。年上の人から順に、誕生月を並べる。", "祖母(1950年7月)、父(1978年3月)、母(1980年9月)、わたし(2008年2月)の順で 7392。"] },
    { done: (s) => !!s.f.gotEntKey, hints: ["開いた金庫の中を見よう。", "金庫の中の鍵を取る。"] },
    { done: (s) => !!s.f.lockKey, hints: ["金庫の鍵は、玄関の鍵穴に合いそうだ。", "玄関の鍵を選んだまま、玄関の鍵穴をタップする。"] },
    { done: (s) => !!s.f.glowSeen || !!s.f.lockCode, hints: ["玄関のパネルの4けたの番号は、この家のどこかで光っている。", "寝室のベッドの上の壁に、星の形の夜光シールが貼ってある。暗くすると……?", "夜光シールは、先に明かりを当てないと光らない。寝室の電気をつけてから消し、カーテンを閉める(懐中電灯を当ててもよい)。", "光った数字は 8516。"] },
    { done: (s) => s.won, hints: ["寝室の壁に光った数字を、玄関のパネルに入力しよう。", "パネルに 8516 と入れて、決定を押す。"] },
  ],
};

function light(c: Ctx) {
  c.set("bedLit");
  c.say(c.on("gotDriver") ? "懐中電灯で照らした。ほこりしかない。" : "懐中電灯で照らすと、奥にドライバーが落ちている!");
}

function openCover(c: Ctx) {
  if (c.on("coverOff")) return;
  c.set("coverOff");
  c.say("ドライバーでネジを外し、分電盤のふたを開けた。メインスイッチが下がっていて、ヒューズの差しこみ口が1つ空いている。");
}

function drain(c: Ctx) {
  if (c.on("drained")) return;
  c.set("drained");
  c.say("ハンガーのフックで栓を引っかけて抜いた。ゴボゴボと水が抜けていく。底に鍵が見える!");
}
