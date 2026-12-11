import type { ReactNode } from "react";
import { dials, type State } from "../core";
import { Area, Close, Dial, Hot, KeyIcon, Keypad, Label, Room, Shadow, Vignette, type Art, type DrawP } from "../parts";
import { ARROWS, BIRDS, LETTERS, bedroomDark, glowing } from "./hard";

const BED = { wall: "#c4ae8c", wall2: "#e6dac2", floor: "#5a3a1e", floor2: "#86592f" };
const HALL = { wall: "#cfc6b6", wall2: "#ebe4d7", floor: "#4f3219", floor2: "#74492a" };
const STUDY = { wall: "#55634f", wall2: "#748269", floor: "#3f2a17", floor2: "#654326" };
const ENT = { wall: "#d4cdbf", wall2: "#eee8dc", floor: "#78716c", floor2: "#a8a29e" };

const DIR_ANGLE = [-90, 0, 90, 180];

/** 上から見た、飛んでいる鳥(右向きを基本に回す) */
const Bird = ({ x, y, dir, s = 1, color = "#334155" }: { x: number; y: number; dir: number; s?: number; color?: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${DIR_ANGLE[dir]}) scale(${s})`}>
    <path d="M-8-3L-18-7Q-16 0-18 7L-8 3Z" fill={color} />
    <path d="M4-3Q0-12-6-19Q-14-22-12-16Q-8-9-6-3Z" fill={color} />
    <path d="M4 3Q0 12-6 19Q-14 22-12 16Q-8 9-6 3Z" fill={color} />
    <ellipse cx="0" cy="0" rx="10" ry="4.5" fill={color} />
    <circle cx="10" cy="0" r="4.5" fill={color} />
    <path d="M13.5-1.8L19.5 0L13.5 1.8Z" fill="#f97316" />
    <circle cx="11" cy="-1.8" r="1" fill="#fff" />
    <circle cx="11" cy="1.8" r="1" fill="#fff" />
  </g>
);

/** 額の絵(幅200・高さ130)。fixed でなければ上下さかさまに掛かっている */
function PaintingArt({ fixed }: { fixed: boolean }) {
  return (
    <g transform={fixed ? undefined : "rotate(180 100 65)"}>
      <rect x="0" y="0" width="200" height="130" rx="2" fill="#6b4423" />
      <rect x="8" y="8" width="184" height="96" fill="#bae6fd" />
      <rect x="8" y="76" width="184" height="28" fill="#86efac" />
      <path d="M8 80q40-12 80 0t104-2v26H8z" fill="#4ade80" />
      <circle cx="34" cy="30" r="11" fill="#fde047" />
      <path d="M140 26q8-6 16 0q6-4 12 2h-32z" fill="#fff" opacity="0.9" />
      {BIRDS.map((d, i) => <Bird key={i} x={40 + i * 40} y={52} dir={d} s={0.85} />)}
      <rect x="62" y="110" width="76" height="16" rx="2" fill="#d4b483" stroke="#4a2e14" />
      <Label x={100} y={122} size={10} color="#3b2410" weight={700}>とびたつ四羽</Label>
    </g>
  );
}

/** 3×5 の点で描いた数字(夜光シールの並び) */
const DOTS: Record<string, string[]> = {
  "8": ["111", "101", "111", "101", "111"],
  "5": ["111", "100", "111", "001", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "6": ["111", "100", "111", "101", "111"],
};
const Star = ({ x, y, r, fill, stroke }: { x: number; y: number; r: number; fill: string; stroke?: string }) => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const ang = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    return `${(x + Math.cos(ang) * rr).toFixed(1)},${(y + Math.sin(ang) * rr).toFixed(1)}`;
  }).join(" ");
  return <polygon points={pts} fill={fill} stroke={stroke} strokeWidth={stroke ? 0.6 : 0} />;
};

/** 夜光シール。昼間は全部が同じに見え、暗くすると数字の分だけ光る */
function Stickers({ s }: { s: State }) {
  const glow = glowing(s), dark = bedroomDark(s);
  const stars: ReactNode[] = [];
  "8516".split("").forEach((ch, d) => {
    for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) {
      const on = col < 3 && DOTS[ch][row][col] === "1";
      const x = 152 + d * 46 + col * 11 + ((row * 7 + col * 3 + d) % 3) - 1;
      const y = 34 + row * 11 + ((row * 5 + col * 7 + d) % 3) - 1;
      if (dark && !(glow && on)) continue;
      stars.push(
        <Star key={`${d}-${row}-${col}`} x={x} y={y} r={glow && on ? 5.2 : 4.4}
          fill={glow && on ? "#a7f3d0" : "#f5f5dc"} stroke={glow ? undefined : "#a8a29e"} />,
      );
    }
  });
  return (
    <g>
      {glow && (
        <defs>
          <filter id="hglow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.4" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
      )}
      <g filter={glow ? "url(#hglow)" : undefined}>{stars}</g>
    </g>
  );
}

/** 寝室の明るさ(夕方・電気・真っ暗) */
function BedroomLight({ s }: { s: State }) {
  const lit = !!(s.f.power && s.f.light);
  if (bedroomDark(s)) return <rect width="400" height="300" fill="#020617" opacity="0.88" pointerEvents="none" />;
  if (lit) return <rect width="400" height="300" fill="#fde68a" opacity="0.1" pointerEvents="none" />;
  return <rect width="400" height="300" fill="#7c2d12" opacity="0.08" pointerEvents="none" />;
}

function B1({ s, a }: DrawP) {
  const closed = !!s.f.curtain;
  return (
    <g>
      <Room id="hb1" {...BED} />
      {/* 窓とカーテン */}
      <defs>
        <linearGradient id="hsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fb923c" /><stop offset="1" stopColor="#fde68a" /></linearGradient>
      </defs>
      <rect x="24" y="38" width="92" height="110" fill="#e7e5e4" stroke="#a8a29e" strokeWidth="3" />
      <Hot a={a} act="window" label="窓">
        <rect x="30" y="44" width="80" height="98" fill="url(#hsky)" />
        <path d="M30 120l18-10 16 8 22-14 24 12v26H30z" fill="#78350f" opacity="0.35" />
        <line x1="70" y1="44" x2="70" y2="142" stroke="#e7e5e4" strokeWidth="4" />
        <line x1="30" y1="92" x2="110" y2="92" stroke="#e7e5e4" strokeWidth="4" />
      </Hot>
      <rect x="14" y="30" width="112" height="6" rx="3" fill="#78350f" />
      <Hot a={a} act="curtain" label={closed ? "カーテンを開ける" : "カーテンを閉める"}>
        {closed ? (
          <g>
            <path d="M18 34h52v126q-26 6-52 0z" fill="#7f1d1d" />
            <path d="M70 34h52v126q-26 6-52 0z" fill="#991b1b" />
            {[30, 44, 58, 84, 98, 112].map((x) => <line key={x} x1={x} y1="36" x2={x} y2="158" stroke="#000" strokeOpacity="0.18" strokeWidth="2" />)}
          </g>
        ) : (
          <g>
            <path d="M18 34h22q-4 60 4 126h-26z" fill="#991b1b" />
            <path d="M100 34h22v126h-26q8-66 4-126z" fill="#7f1d1d" />
            <line x1="28" y1="36" x2="30" y2="158" stroke="#000" strokeOpacity="0.18" strokeWidth="2" />
            <line x1="112" y1="36" x2="110" y2="158" stroke="#000" strokeOpacity="0.18" strokeWidth="2" />
          </g>
        )}
      </Hot>
      {/* ベッドの上の壁(夜光シール) */}
      <Hot a={a} act="stickers" label="壁の星のシール">
        <Area x={140} y={22} w={200} h={70} />
        <Stickers s={s} />
      </Hot>
      {/* ベッド */}
      <Shadow cx={244} cy={214} rx={110} ry={6} o={0.3} />
      <rect x="146" y="98" width="196" height="70" rx="10" fill="#5b3416" />
      <rect x="154" y="104" width="180" height="58" rx="6" fill="#6f4019" />
      <rect x="146" y="150" width="200" height="40" rx="6" fill="#f5f0e6" />
      <path d="M146 162h200v30q-100 10-200 0z" fill="#3b5b8c" />
      <path d="M146 162h200v6h-200z" fill="#fff" opacity="0.18" />
      <Hot a={a} act="pillow" label="枕">
        <rect x="190" y="132" width="104" height="30" rx="14" fill="#fff" stroke="#d6d3d1" strokeWidth="2" />
      </Hot>
      <rect x="146" y="190" width="200" height="10" fill="#4a2a10" />
      <Hot a={a} act="underBed" label="ベッドの下">
        <rect x="152" y="200" width="188" height="13" fill="#140b04" />
      </Hot>
      {/* ナイトテーブル */}
      <Shadow cx={372} cy={215} rx={26} ry={4} />
      <rect x="348" y="146" width="48" height="68" rx="3" fill="#6f4019" />
      <rect x="348" y="146" width="48" height="5" fill="#fff" opacity="0.15" />
      <Hot a={a} act="night" label="ナイトテーブルの引き出し">
        <rect x="353" y="160" width="38" height="24" rx="2" fill={s.f.night ? "#2b170a" : "#8a5226"} stroke="#3b200c" />
        {!s.f.night && <g><rect x="360" y="168" width="24" height="9" rx="2" fill="#e7e5e4" /><Label x={372} y={176} size={7} color="#334155">↑↑↑↑</Label></g>}
      </Hot>
      <Hot a={a} act="clock" label="目覚まし時計">
        <circle cx="372" cy="132" r="12" fill="#e5e7eb" stroke="#475569" strokeWidth="2.5" />
        <path d="M372 124v8l5 3" stroke="#0f172a" strokeWidth="1.8" fill="none" />
        <rect x="363" y="142" width="4" height="4" fill="#475569" /><rect x="377" y="142" width="4" height="4" fill="#475569" />
      </Hot>
      <BedroomLight s={s} />
      {glowing(s) && <g pointerEvents="none"><Stickers s={s} /></g>}
      <Vignette id="hb1" />
    </g>
  );
}

function CeilingLamp({ x, on, a, act, label }: { x: number; on: boolean; a: DrawP["a"]; act: string; label: string }) {
  return (
    <Hot a={a} act={act} label={label}>
      <line x1={x} y1="0" x2={x} y2="16" stroke="#44403c" strokeWidth="2" />
      {on && <ellipse cx={x} cy="34" rx="56" ry="30" fill="#fef3c7" opacity="0.35" />}
      <path d={`M${x - 18} 26q18-14 36 0z`} fill="#57534e" />
      <ellipse cx={x} cy="27" rx="9" ry="4" fill={on ? "#fef08a" : "#a8a29e"} />
    </Hot>
  );
}

function B2({ s, a }: DrawP) {
  return (
    <g>
      <Room id="hb2" {...BED} />
      {/* クローゼット */}
      <Shadow cx={92} cy={215} rx={66} ry={5} />
      <Hot a={a} act="closet" label="クローゼット">
        <rect x="26" y="40" width="132" height="174" fill="#7a4a22" />
        <rect x="32" y="46" width="58" height="166" fill={s.f.closet ? "#2b170a" : "#9a6233"} />
        <rect x="94" y="46" width="58" height="166" fill={s.f.closet ? "#2b170a" : "#9a6233"} />
        {!s.f.closet && <>
          {[60, 132].map((y) => <g key={y}><rect x="38" y={y} width="46" height="60" fill="none" stroke="#6b3d1a" strokeWidth="2" /><rect x="100" y={y} width="46" height="60" fill="none" stroke="#6b3d1a" strokeWidth="2" /></g>)}
          <rect x="70" y="112" width="44" height="18" rx="3" fill="#cbd5e1" stroke="#475569" />
          <Label x={92} y={125} size={9} color="#0f172a" weight={700}>ABCD</Label>
        </>}
        {s.f.closet && <g><line x1="36" y1="62" x2="148" y2="62" stroke="#a8a29e" strokeWidth="3" /><path d="M60 64l-12 70h40z" fill="#475569" /></g>}
      </Hot>
      {/* 額の絵 */}
      <Hot a={a} act="painting" label="額の絵">
        <g transform="translate(178 58) scale(0.46)">
          <PaintingArt fixed={!!s.f.paintFixed} />
        </g>
      </Hot>
      {/* コート */}
      <circle cx="286" cy="64" r="3" fill="#44403c" />
      <Hot a={a} act="coat" label="コート">
        <path d="M286 66l-16 10-6 70h44l-6-70z" fill="#57534e" />
        <path d="M286 70v76" stroke="#292524" strokeWidth="1.5" />
        {[90, 104, 118].map((y) => <circle key={y} cx="290" cy={y} r="1.8" fill="#d6d3d1" />)}
      </Hot>
      {/* 照明のスイッチ */}
      <Hot a={a} act="lightSwitch" label="照明のスイッチ">
        <rect x="312" y="114" width="14" height="22" rx="2" fill="#f5f5f4" stroke="#a8a29e" />
        <rect x="316" y={s.f.light ? 117 : 125} width="6" height="8" rx="1" fill="#78716c" />
      </Hot>
      {/* 廊下へのドア */}
      <rect x="332" y="52" width="66" height="162" fill="#e7e5e4" />
      <Hot a={a} act="bedroomDoor" label="廊下へ出る">
        <rect x="338" y="58" width="60" height="156" fill="#8a5226" />
        <rect x="346" y="68" width="44" height="56" fill="none" stroke="#6b3d1a" strokeWidth="2" />
        <rect x="346" y="136" width="44" height="66" fill="none" stroke="#6b3d1a" strokeWidth="2" />
        <circle cx="390" cy="134" r="4" fill="#d4b483" />
        <Label x={368} y={100} size={10} color="#fef3c7">廊下へ</Label>
      </Hot>
      <CeilingLamp x={230} on={!!(s.f.power && s.f.light)} a={a} act="lightSwitch" label="天井の電気" />
      <BedroomLight s={s} />
      <Vignette id="hb2" />
    </g>
  );
}

function Painting({ s, a }: DrawP) {
  const fixed = !!s.f.paintFixed;
  return (
    <g>
      <Close id="hpt" c1="#a8916c" c2="#e6dac2" />
      <line x1="200" y1="6" x2={fixed ? 130 : 270} y2="40" stroke="#57534e" strokeWidth="1.5" />
      <line x1="200" y1="6" x2={fixed ? 270 : 130} y2="40" stroke="#57534e" strokeWidth="1.5" />
      <circle cx="200" cy="6" r="3" fill="#44403c" />
      <Hot a={a} act="paintingLook" label="絵を見る">
        <g transform="translate(60 30) scale(1.4)">
          <PaintingArt fixed={fixed} />
        </g>
      </Hot>
      <Hot a={a} act="paintingFix" label={fixed ? "額をさかさまに戻す" : "額の上下を直す"}>
        <rect x="140" y="252" width="120" height="34" rx="8" fill="#1f2937" />
        <path d="M160 269a9 9 0 1 1 3 7" stroke="#fff" strokeWidth="2.5" fill="none" />
        <path d="M158 279l5-3-1 6z" fill="#fff" />
        <Label x={214} y={274} size={12} color="#fff">額を回す</Label>
      </Hot>
    </g>
  );
}

function Night({ s, a }: DrawP) {
  const v = dials(s, "arw", 4);
  return (
    <g>
      <Close id="hnt" c1="#3b200c" c2="#6f4019" />
      <rect x="40" y="40" width="320" height="230" rx="6" fill="#8a5226" stroke="#3b200c" strokeWidth="3" />
      {s.f.night ? (
        <g>
          <path d="M40 90h320l-24 170H64z" fill="#2b170a" />
          <path d="M64 260h272l24-170H40z" fill="none" stroke="#6b3d1a" strokeWidth="6" />
          <rect x="90" y="120" width="70" height="40" rx="3" fill="#e7e5e4" transform="rotate(-6 125 140)" />
          {!s.f.gotFlash && (
            <Hot a={a} act="flashlight" label="懐中電灯">
              <Area x={170} y={150} w={160} h={90} />
              <g transform="translate(190 150) scale(1.2)"><Flashlight /></g>
            </Hot>
          )}
        </g>
      ) : (
        <g>
          <rect x="60" y="60" width="280" height="196" rx="4" fill="#9a6233" stroke="#6b3d1a" strokeWidth="2" />
          <Label x={200} y={84} size={12} color="#fef3c7">矢印をそろえると開く</Label>
          {v.map((d, i) => (
            <Dial key={i} a={a} act="arrow" i={i} x={82 + i * 64} y={136} w={44} h={50} label={`${i + 1}番目の矢印`}>
              <text x={104 + i * 64} y={172} textAnchor="middle" fontSize="28" fontWeight="700" fill="#0f172a">{ARROWS[d]}</text>
            </Dial>
          ))}
        </g>
      )}
    </g>
  );
}

function UnderBed({ s, a }: DrawP) {
  const lit = !!s.f.bedLit;
  return (
    <g>
      <rect width="400" height="300" fill="#0c0603" />
      <Hot a={a} act="bedDark" label={lit ? "ベッドの下の奥" : "暗いベッドの下"}>
        <Area x={0} y={20} w={400} h={260} />
        {lit ? (
          <g>
            <defs>
              <radialGradient id="hbeam" cx="0.5" cy="0.6" r="0.6"><stop offset="0" stopColor="#fef3c7" stopOpacity="0.55" /><stop offset="1" stopColor="#fef3c7" stopOpacity="0" /></radialGradient>
            </defs>
            {Array.from({ length: 7 }, (_, i) => <line key={i} x1={i * 70 - 30} y1="300" x2={140 + i * 20} y2="60" stroke="#3b2410" strokeWidth="2" />)}
            <ellipse cx="210" cy="190" rx="190" ry="110" fill="url(#hbeam)" />
            {[[90, 220], [130, 160], [300, 230], [330, 150], [180, 250]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="12" ry="5" fill="#a8a29e" opacity="0.45" />)}
            {!s.f.gotDriver && <g transform="translate(220 150) rotate(70 50 50) scale(0.9)"><Driver /></g>}
          </g>
        ) : (
          <g>
            <ellipse cx="200" cy="160" rx="170" ry="80" fill="#1c1209" />
            <Label x={200} y={164} size={13} color="#57534e">暗くて、奥が見えない</Label>
          </g>
        )}
      </Hot>
      <rect width="400" height="22" fill="#2b170a" />
      <rect y="22" width="400" height="4" fill="#4a2a10" />
    </g>
  );
}

function Closet({ s, a }: DrawP) {
  const v = dials(s, "ltr", 4);
  return (
    <g>
      <Close id="hcl" c1="#3b200c" c2="#6f4019" />
      {s.f.closet ? (
        <g>
          <rect x="30" y="20" width="340" height="270" fill="#1f1209" />
          <rect x="40" y="40" width="320" height="10" fill="#6f4019" />
          <line x1="50" y1="120" x2="350" y2="120" stroke="#a8a29e" strokeWidth="5" strokeLinecap="round" />
          <Hot a={a} act="coat" label="冬のコート">
            <path d="M110 122l-28 18-8 130h72l-8-130z" fill="#57534e" />
            <path d="M110 126v144" stroke="#292524" strokeWidth="2" />
          </Hot>
          {!s.f.gotHanger && (
            <Hot a={a} act="hanger" label="ハンガー">
              <Area x={200} y={100} w={110} h={90} />
              <g transform="translate(206 96) scale(1)"><Hanger /></g>
            </Hot>
          )}
          {!s.f.gotFuse && (
            <Hot a={a} act="fuse" label="ヒューズ">
              <rect x="250" y="22" width="60" height="18" rx="2" fill="#e7e5e4" />
              <g transform="translate(250 -6) scale(0.55)"><Fuse /></g>
            </Hot>
          )}
          <rect x="300" y="210" width="40" height="60" rx="3" fill="#57534e" />
        </g>
      ) : (
        <g>
          <rect x="30" y="20" width="168" height="270" fill="#9a6233" stroke="#6b3d1a" strokeWidth="2" />
          <rect x="202" y="20" width="168" height="270" fill="#9a6233" stroke="#6b3d1a" strokeWidth="2" />
          <rect x="84" y="68" width="232" height="160" rx="8" fill="#cbd5e1" stroke="#475569" strokeWidth="3" />
          <Label x={200} y={86} size={12} color="#1e293b">4文字の言葉で開く</Label>
          {v.map((l, i) => (
            <Dial key={i} a={a} act="letter" i={i} x={106 + i * 52} y={130} w={40} h={46} label={`${i + 1}文字目`}>
              <text x={126 + i * 52} y={163} textAnchor="middle" fontSize="26" fontWeight="800" fill="#0f172a" fontFamily="ui-monospace, monospace">{LETTERS[l]}</text>
            </Dial>
          ))}
        </g>
      )}
    </g>
  );
}

function Door({ x, w, label, color = "#8a5226", plate, a, act, hot, children }: { x: number; w: number; label: string; color?: string; plate?: string; a: DrawP["a"]; act: string; hot: string; children?: ReactNode }) {
  return (
    <g>
      <rect x={x - 6} y="54" width={w + 12} height="161" fill="#e7e5e4" />
      <Hot a={a} act={act} label={hot}>
        <rect x={x} y="60" width={w} height="155" fill={color} />
        <rect x={x + 8} y="72" width={w - 16} height="54" fill="none" stroke="#000" strokeOpacity="0.2" strokeWidth="2" />
        <rect x={x + 8} y="138" width={w - 16} height="66" fill="none" stroke="#000" strokeOpacity="0.2" strokeWidth="2" />
        <circle cx={x + w - 9} cy="140" r="4" fill="#d4b483" />
        {plate && <g><rect x={x + w / 2 - 20} y="84" width="40" height="18" rx="2" fill="#fef3c7" stroke="#78350f" /><Label x={x + w / 2} y={97} size={10} color="#78350f" weight={700}>{plate}</Label></g>}
        {children}
      </Hot>
      <Label x={x + w / 2} y={48} size={10} color="#44403c">{label}</Label>
    </g>
  );
}

const Dim = ({ s }: { s: State }) => (s.f.power ? null : <rect width="400" height="300" fill="#0b1120" opacity="0.32" pointerEvents="none" />);

function HallView({ s, a }: DrawP) {
  return (
    <g>
      <Room id="hhl" {...HALL} />
      <path d="M60 300l40-70h200l40 70z" fill="#7f1d1d" opacity="0.8" />
      <path d="M78 300l30-60h184l30 60" fill="none" stroke="#fbbf24" strokeOpacity="0.4" strokeWidth="2" />
      <Door x={18} w={68} label="寝室" a={a} act="toBedroom" hot="寝室へ" />
      <Door x={112} w={62} label="洗面所" color="#a8a29e" a={a} act="toBath" hot="洗面所へ" />
      <Door x={300} w={74} label="書斎" color={s.f.studyOpen ? "#5b3416" : "#6f4019"} plate="書斎" a={a} act="studyDoor" hot="書斎のドア">
        {!s.f.studyOpen && <g><circle cx={362} cy="160" r="4" fill="#1c1917" /><rect x="361" y="160" width="2" height="7" fill="#1c1917" /></g>}
      </Door>
      {/* 分電盤 */}
      <Hot a={a} act="breaker" label="分電盤">
        <rect x="204" y="36" width="60" height="52" rx="3" fill="#d6d3d1" stroke="#78716c" strokeWidth="2" />
        <rect x="208" y="40" width="52" height="8" fill="#a8a29e" />
        <Label x={234} y={70} size={9} color="#44403c">分電盤</Label>
        {s.f.coverOff && <rect x="212" y="52" width="44" height="30" fill="#57534e" />}
        {s.f.power && <circle cx="256" cy="44" r="2.5" fill="#22c55e" />}
      </Hot>
      <CeilingLamp x={234} on={!!s.f.power} a={a} act="hallLamp" label="廊下の電灯" />
      <Dim s={s} />
      <Vignette id="hhl" />
    </g>
  );
}

function Entrance({ s, a }: DrawP) {
  const screen = !s.f.power ? "#0f172a" : s.f.lockCode ? "#22c55e" : "#14532d";
  return (
    <g>
      <Room id="hen" {...ENT} plank={false} />
      {Array.from({ length: 6 }, (_, i) => <line key={i} x1={i * 80} y1="215" x2={i * 80 - 40} y2="300" stroke="#57534e" strokeOpacity="0.3" />)}
      <rect x="0" y="236" width="400" height="6" fill="#57534e" opacity="0.4" />
      {/* 玄関のドア */}
      <rect x="128" y="24" width="144" height="194" fill="#e7e5e4" />
      <Hot a={a} act="frontDoor" label="玄関のドア">
        <rect x="136" y="30" width="128" height="188" fill="#4a2a10" />
        {[44, 92, 140].map((y) => <rect key={y} x="150" y={y} width="100" height="40" rx="2" fill="#5b3416" stroke="#2b170a" />)}
        <rect x="186" y="36" width="28" height="6" rx="2" fill="#a8a29e" />
      </Hot>
      <Hot a={a} act="keyhole" label="鍵穴">
        <rect x="234" y="112" width="18" height="40" rx="4" fill="#b08d57" stroke="#5c4320" strokeWidth="2" />
        {s.f.lockKey ? <rect x="236" y="126" width="14" height="4" rx="1" fill="#1c1917" /> : <g><circle cx="243" cy="126" r="3.4" fill="#1c1917" /><path d="M241 128h4l1 9h-6z" fill="#1c1917" /></g>}
      </Hot>
      {/* 暗証番号パネル */}
      <Hot a={a} act="panel" label="暗証番号のパネル">
        <rect x="284" y="96" width="44" height="66" rx="5" fill="#334155" stroke="#0f172a" strokeWidth="2" />
        <rect x="290" y="102" width="32" height="16" rx="2" fill={screen} />
        {Array.from({ length: 9 }, (_, i) => <rect key={i} x={291 + (i % 3) * 11} y={124 + Math.floor(i / 3) * 11} width="8" height="8" rx="1.5" fill="#64748b" />)}
      </Hot>
      {/* 靴箱 */}
      <Shadow cx={66} cy={217} rx={52} ry={4} />
      <Hot a={a} act="shoes" label="靴箱">
        <rect x="20" y="146" width="96" height="70" rx="3" fill="#8a5226" />
        <rect x="26" y="152" width="40" height="58" fill="none" stroke="#5b3416" strokeWidth="2" />
        <rect x="70" y="152" width="40" height="58" fill="none" stroke="#5b3416" strokeWidth="2" />
        <circle cx="62" cy="181" r="2.5" fill="#d4b483" /><circle cx="74" cy="181" r="2.5" fill="#d4b483" />
        <path d="M40 146q-8-14 4-20q16 0 18 14" fill="#78716c" />
      </Hot>
      <rect x="150" y="226" width="100" height="14" rx="2" fill="#7c2d12" opacity="0.8" />
      <Dim s={s} />
      <Vignette id="hen" />
    </g>
  );
}

function Breaker({ s, a }: DrawP) {
  return (
    <g>
      <Close id="hbk" c1="#a8a29e" c2="#e7e5e4" />
      <rect x="80" y="24" width="240" height="252" rx="8" fill="#9ca3af" stroke="#4b5563" strokeWidth="3" />
      {s.f.coverOff ? (
        <g>
          <rect x="92" y="36" width="216" height="228" rx="4" fill="#374151" />
          {/* メインスイッチ */}
          <Hot a={a} act="mainSwitch" label="メインスイッチ">
            <rect x="110" y="70" width="60" height="150" rx="6" fill="#1f2937" stroke="#6b7280" />
            <Label x={140} y={62} size={11} color="#f9fafb">メイン</Label>
            <rect x="126" y="90" width="28" height="110" rx="4" fill="#111827" />
            <rect x="122" y={s.f.power ? 94 : 162} width="36" height="34" rx="4" fill={s.f.power ? "#16a34a" : "#dc2626"} />
            <Label x={140} y={s.f.power ? 116 : 184} size={10} color="#fff">{s.f.power ? "入" : "切"}</Label>
          </Hot>
          {/* ヒューズ */}
          <Label x={250} y={62} size={11} color="#f9fafb">ヒューズ</Label>
          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(${196 + i * 28} 76)`}>
              <rect x="0" y="0" width="22" height="70" rx="3" fill="#111827" />
              <rect x="5" y="6" width="12" height="58" rx="2" fill="#e5e7eb" opacity="0.85" />
              <rect x="5" y="6" width="12" height="9" fill="#9ca3af" /><rect x="5" y="55" width="12" height="9" fill="#9ca3af" />
            </g>
          ))}
          <Hot a={a} act="fuseSlot" label="空いているヒューズの差しこみ口">
            <rect x="280" y="76" width="22" height="70" rx="3" fill="#111827" stroke={s.f.fuseIn ? "none" : "#fbbf24"} strokeDasharray="4 3" strokeWidth="2" />
            {s.f.fuseIn && <g><rect x="285" y="82" width="12" height="58" rx="2" fill="#e5e7eb" opacity="0.85" /><rect x="285" y="82" width="12" height="9" fill="#9ca3af" /><rect x="285" y="131" width="12" height="9" fill="#9ca3af" /></g>}
          </Hot>
          <circle cx="250" cy="196" r="10" fill={s.f.power ? "#22c55e" : "#450a0a"} stroke="#111827" strokeWidth="3" />
          <Label x={250} y={226} size={10} color="#d1d5db">{s.f.power ? "通電中" : "停電"}</Label>
        </g>
      ) : (
        <Hot a={a} act="cover" label="分電盤のふた">
          <rect x="92" y="36" width="216" height="228" rx="4" fill="#d1d5db" stroke="#6b7280" />
          <rect x="92" y="36" width="216" height="18" fill="#fff" opacity="0.3" />
          {[[104, 48], [296, 48], [104, 252], [296, 252]].map(([x, y]) => (
            <g key={`${x}-${y}`}><circle cx={x} cy={y} r="7" fill="#9ca3af" stroke="#4b5563" strokeWidth="1.5" /><line x1={x - 5} y1={y} x2={x + 5} y2={y} stroke="#374151" strokeWidth="2" /></g>
          ))}
          <Label x={200} y={150} size={20} color="#374151" weight={800}>分電盤</Label>
          <Label x={200} y={176} size={10} color="#4b5563">ふたはネジで留めてある</Label>
        </Hot>
      )}
    </g>
  );
}

function Bath({ s, a }: DrawP) {
  const fog = !!s.f.fog;
  return (
    <g>
      <rect width="400" height="215" fill="#dbeafe" />
      {Array.from({ length: 16 }, (_, i) => <line key={`h${i}`} x1="0" x2="400" y1={i * 14} y2={i * 14} stroke="#bfdbfe" />)}
      {Array.from({ length: 20 }, (_, i) => <line key={`v${i}`} y1="0" y2="215" x1={i * 20} x2={i * 20} stroke="#bfdbfe" />)}
      <rect y="215" width="400" height="85" fill="#94a3b8" />
      {Array.from({ length: 8 }, (_, i) => <line key={i} x1={i * 60} y1="215" x2={i * 70 - 40} y2="300" stroke="#64748b" strokeOpacity="0.5" />)}
      {/* タオル */}
      <Hot a={a} act="towel" label="タオル">
        <rect x="30" y="80" width="70" height="5" rx="2" fill="#9ca3af" />
        <rect x="38" y="84" width="54" height="64" rx="3" fill="#fbcfe8" />
        <rect x="38" y="132" width="54" height="6" fill="#f472b6" opacity="0.6" />
      </Hot>
      {/* 鏡 */}
      <Hot a={a} act="mirror" label="鏡">
        <rect x="138" y="24" width="124" height="96" rx="6" fill="#cbd5e1" stroke="#64748b" strokeWidth="4" />
        <path d="M150 34l30 0-40 40z" fill="#fff" opacity="0.5" />
        {fog && <rect x="140" y="26" width="120" height="92" rx="5" fill="#f1f5f9" opacity="0.85" />}
        {fog && <g transform="translate(200 82) scale(-1 1)"><text x="0" y="0" textAnchor="middle" fontSize="26" fontWeight="800" fill="none" stroke="#94a3b8" strokeWidth="2.4" fontFamily="sans-serif">HOME</text></g>}
      </Hot>
      {/* 洗面台 */}
      <rect x="130" y="150" width="140" height="64" rx="4" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
      <ellipse cx="200" cy="152" rx="56" ry="10" fill="#e2e8f0" stroke="#94a3b8" />
      <path d="M200 132v14" stroke="#94a3b8" strokeWidth="5" />
      <Hot a={a} act="tap" arg="hot" label="お湯の蛇口">
        <circle cx="174" cy="140" r="9" fill="#ef4444" stroke="#991b1b" strokeWidth="2" />
        <Label x={174} y={128} size={8} color="#991b1b">お湯</Label>
      </Hot>
      <Hot a={a} act="tap" arg="cold" label="水の蛇口">
        <circle cx="226" cy="140" r="9" fill="#3b82f6" stroke="#1e40af" strokeWidth="2" />
        <Label x={226} y={128} size={8} color="#1e40af">水</Label>
      </Hot>
      {/* 浴槽 */}
      <Hot a={a} act="tub" label="浴槽">
        <rect x="290" y="146" width="112" height="70" rx="8" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
        <rect x="298" y="150" width="104" height="12" rx="4" fill={s.f.drained ? "#e2e8f0" : "#7c8ea3"} />
      </Hot>
      {fog && (
        <g pointerEvents="none" opacity="0.55">
          {[160, 200, 240].map((x, i) => <path key={x} d={`M${x} 150q-12-20 0-40t0-40t0-40`} stroke="#fff" strokeWidth="10" fill="none" strokeLinecap="round" opacity={0.5 - i * 0.1} />)}
          <rect width="400" height="300" fill="#fff" opacity="0.12" />
        </g>
      )}
      <Dim s={s} />
    </g>
  );
}

function Mirror({ s, a }: DrawP) {
  const fog = !!s.f.fog;
  return (
    <g>
      <Close id="hmr" c1="#93c5fd" c2="#dbeafe" />
      <Hot a={a} act="mirrorLook" label="鏡を見る">
        <rect x="60" y="20" width="280" height="260" rx="10" fill="#cbd5e1" stroke="#64748b" strokeWidth="6" />
        <path d="M80 40l80 0-80 80z" fill="#fff" opacity="0.5" />
        <ellipse cx="200" cy="190" rx="60" ry="80" fill="#94a3b8" opacity="0.35" />
        {fog && <rect x="63" y="23" width="274" height="254" rx="8" fill="#f1f5f9" opacity="0.9" />}
        {fog && (
          <g transform="translate(200 170) scale(-1 1)">
            <text x="0" y="0" textAnchor="middle" fontSize="64" fontWeight="800" fill="none" stroke="#8b9bb0" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fontFamily="sans-serif" letterSpacing="4">HOME</text>
          </g>
        )}
        {fog && [90, 140, 260, 300].map((x, i) => <path key={x} d={`M${x} ${200 + i * 12}v${20 + i * 6}`} stroke="#cbd5e1" strokeWidth="2" />)}
      </Hot>
    </g>
  );
}

function Tub({ s, a }: DrawP) {
  const drained = !!s.f.drained;
  return (
    <g>
      <Close id="htb" c1="#94a3b8" c2="#e2e8f0" />
      <rect x="30" y="40" width="340" height="230" rx="40" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="4" />
      <rect x="54" y="62" width="292" height="186" rx="30" fill="#e2e8f0" />
      {!drained && (
        <g>
          <rect x="54" y="62" width="292" height="186" rx="30" fill="#64748b" opacity="0.85" />
          {[100, 150, 210].map((y) => <path key={y} d={`M80 ${y}q30-8 60 0t60 0t60 0t60 0`} stroke="#94a3b8" strokeWidth="2" fill="none" opacity="0.6" />)}
          <path d="M226 200l6-4 2 7z" fill="#fde68a" opacity="0.9" />
        </g>
      )}
      <Hot a={a} act="plug" label="浴槽の栓">
        <circle cx="200" cy="216" r="14" fill={drained ? "#1e293b" : "#334155"} stroke="#94a3b8" strokeWidth="3" />
        {!drained && <path d="M210 208q20-10 24-26" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="3 2" fill="none" />}
      </Hot>
      {drained && !s.f.gotStudyKey && (
        <Hot a={a} act="tubKey" label="浴槽の底の鍵">
          <Area x={110} y={120} w={110} h={80} />
          <g transform="translate(120 120) scale(0.9)"><KeyIcon color="#d6b25e" dark="#8a6a1c" tag="#60a5fa" /></g>
        </Hot>
      )}
    </g>
  );
}

function Study({ s, a }: DrawP) {
  return (
    <g>
      <Room id="hst" {...STUDY} />
      {/* 本棚 */}
      <Hot a={a} act="books" label="本棚">
        <rect x="16" y="30" width="110" height="186" fill="#3b200c" />
        {[40, 96, 152].map((y, r) => (
          <g key={y}>
            <rect x="22" y={y + 46} width="98" height="6" fill="#5b3416" />
            {Array.from({ length: 9 }, (_, i) => <rect key={i} x={24 + i * 10.6} y={y + 4 + ((i * 7 + r) % 3) * 4} width="9" height={42 - ((i * 7 + r) % 3) * 4} fill={["#7f1d1d", "#1e3a8a", "#14532d", "#78350f", "#4c1d95"][(i + r) % 5]} />)}
          </g>
        ))}
      </Hot>
      {/* 机 */}
      <Shadow cx={236} cy={216} rx={96} ry={5} o={0.3} />
      <rect x="146" y="150" width="184" height="12" fill="#6f4019" />
      <rect x="152" y="162" width="16" height="52" fill="#5b3416" /><rect x="308" y="162" width="16" height="52" fill="#5b3416" />
      <path d="M302 150l-8-30h-14l10 30" fill="#78716c" />
      <ellipse cx="287" cy="118" rx="14" ry="6" fill="#fef08a" opacity="0.9" />
      <ellipse cx="270" cy="150" rx="40" ry="6" fill="#fef3c7" opacity="0.3" />
      <Hot a={a} act="photoFrame" label="写真立て">
        <rect x="170" y="110" width="34" height="40" rx="2" fill="#d4b483" stroke="#78350f" strokeWidth="2" />
        <rect x="175" y="115" width="24" height="30" fill={s.f.gotPhoto ? "#e7e5e4" : "#bae6fd"} />
        {!s.f.gotPhoto && [179, 185, 191, 197].map((x, i) => <circle key={x} cx={x - 1} cy={130 + (i % 2) * 2} r="2.6" fill="#78350f" />)}
      </Hot>
      <Hot a={a} act="diary" label="日記">
        <path d="M214 146l28-6 30 6-30 4z" fill="#fef3c7" stroke="#a16207" />
        <path d="M242 140v10" stroke="#a16207" />
      </Hot>
      {/* 金庫 */}
      <Shadow cx={364} cy={217} rx={30} ry={4} o={0.35} />
      <Hot a={a} act="safe" label="金庫">
        <rect x="336" y="160" width="56" height="56" rx="4" fill="#374151" stroke="#111827" strokeWidth="2" />
        <rect x="342" y="166" width="44" height="44" rx="2" fill={s.f.safe ? "#111827" : "#4b5563"} />
        {!s.f.safe && <g><rect x="352" y="174" width="24" height="10" rx="1" fill="#0f172a" />{Array.from({ length: 6 }, (_, i) => <rect key={i} x={352 + (i % 3) * 9} y={188 + Math.floor(i / 3) * 8} width="6" height="5" fill="#9ca3af" />)}</g>}
      </Hot>
      {/* 地球儀 */}
      <Hot a={a} act="globe" label="地球儀">
        <path d="M352 146l-6 8h28l-6-8z" fill="#78350f" />
        <circle cx="360" cy="122" r="22" fill="#38bdf8" />
        <path d="M346 112q8-4 12 4t10 2 4 10M350 132q6 2 8-4" stroke="#15803d" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M338 122a22 22 0 0 0 44 0" fill="none" stroke="#a16207" strokeWidth="2.5" />
      </Hot>
      <Vignette id="hst" />
    </g>
  );
}

function Diary({ a }: DrawP) {
  const lines = ["12月3日", "金庫の番号を新しくした。", "家族4人の生まれた月を、", "いちばん年上の人から順に", "並べた4けた。", "生まれた年と月は、", "机の家族写真の裏に", "書いておいたから大丈夫。"];
  return (
    <g>
      <Close id="hdy" c1="#3b200c" c2="#6f4019" />
      <Hot a={a} act="diary" label="日記">
        <rect x="40" y="24" width="320" height="252" rx="4" fill="#fefce8" stroke="#a16207" strokeWidth="2" />
        <line x1="200" y1="26" x2="200" y2="274" stroke="#d6d3d1" strokeWidth="3" />
        {Array.from({ length: 11 }, (_, i) => <g key={i}><line x1="54" x2="190" y1={56 + i * 20} y2={56 + i * 20} stroke="#e7e5e4" /><line x1="210" x2="346" y1={56 + i * 20} y2={56 + i * 20} stroke="#e7e5e4" /></g>)}
        {lines.map((t, i) => <Label key={i} x={i < 4 ? 58 : 214} y={(i % 4) * 40 + 70} size={i === 0 ? 13 : 11} color="#1c1917" anchor="start" weight={500}>{t}</Label>)}
      </Hot>
    </g>
  );
}

function Safe({ s, a }: DrawP) {
  return (
    <g>
      <Close id="hsf" c1="#111827" c2="#374151" />
      <rect x="70" y="20" width="260" height="264" rx="10" fill="#4b5563" stroke="#111827" strokeWidth="4" />
      {s.f.safe ? (
        <g>
          <rect x="84" y="34" width="232" height="236" rx="4" fill="#111827" />
          <rect x="100" y="210" width="80" height="44" fill="#e7e5e4" transform="rotate(-4 140 232)" />
          <rect x="140" y="100" width="150" height="90" rx="6" fill="#7f1d1d" />
          <rect x="140" y="100" width="150" height="10" rx="4" fill="#fff" opacity="0.1" />
          {!s.f.gotEntKey && (
            <Hot a={a} act="entKey" label="古い鍵">
              <Area x={150} y={100} w={130} h={90} />
              <g transform="translate(160 96) scale(1.1)"><OldKey /></g>
            </Hot>
          )}
        </g>
      ) : (
        <g>
          <rect x="84" y="34" width="232" height="236" rx="4" fill="#6b7280" />
          <Keypad a={a} act="safeKey" x={134} y={118} input={String(s.f.safeIn ?? "")} />
          <Label x={200} y={58} size={10} color="#f9fafb">4けたの番号</Label>
        </g>
      )}
    </g>
  );
}

function Panel({ s, a }: DrawP) {
  const ok = !!s.f.lockCode;
  return (
    <g>
      <Close id="hpn" c1="#a8a29e" c2="#eee8dc" />
      <rect x="110" y="14" width="180" height="274" rx="12" fill="#334155" stroke="#0f172a" strokeWidth="4" />
      <circle cx="200" cy="32" r="5" fill={ok ? "#22c55e" : "#ef4444"} />
      <Keypad a={a} act="panelKey" x={134} y={108} input={ok ? "" : String(s.f.panelIn ?? "")} disabled={ok} />
      {ok && <g><rect x="128" y="64" width="144" height="36" rx="5" fill="#22c55e" /><Label x={200} y={88} size={16} color="#052e16" weight={800}>解錠</Label></g>}
    </g>
  );
}

/* ---- 持ち物の絵 ---- */
function Flashlight() {
  return (
    <g>
      <rect x="10" y="40" width="54" height="20" rx="6" fill="#1e293b" />
      <rect x="14" y="44" width="40" height="4" rx="2" fill="#fff" opacity="0.25" />
      <path d="M64 36h12l12-6v40l-12-6H64z" fill="#475569" />
      <ellipse cx="88" cy="50" rx="4" ry="20" fill="#fef08a" />
      <rect x="30" y="36" width="10" height="6" rx="2" fill="#ef4444" />
    </g>
  );
}
function Driver() {
  return (
    <g transform="rotate(-40 50 50)">
      <rect x="36" y="8" width="28" height="40" rx="8" fill="#ca8a04" />
      <rect x="40" y="12" width="6" height="32" rx="3" fill="#fff" opacity="0.3" />
      <rect x="46" y="48" width="8" height="40" fill="#d4d4d8" stroke="#71717a" />
      <rect x="45" y="86" width="10" height="6" fill="#71717a" />
    </g>
  );
}
function Fuse() {
  return (
    <g>
      <rect x="22" y="38" width="56" height="24" rx="4" fill="#e0f2fe" stroke="#7dd3fc" strokeWidth="2" opacity="0.9" />
      <line x1="30" y1="50" x2="70" y2="50" stroke="#64748b" strokeWidth="2" />
      <rect x="10" y="36" width="16" height="28" rx="3" fill="#a8a29e" stroke="#57534e" strokeWidth="2" />
      <rect x="74" y="36" width="16" height="28" rx="3" fill="#a8a29e" stroke="#57534e" strokeWidth="2" />
    </g>
  );
}
function Hanger() {
  return (
    <g fill="none" stroke="#71717a" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
      <path d="M50 30q0-12 10-12t8 10q-2 6-18 12" />
      <path d="M50 40L10 72h80z" />
    </g>
  );
}
function OldKey() {
  return (
    <g>
      <circle cx="26" cy="50" r="18" fill="none" stroke="#57534e" strokeWidth="8" />
      <circle cx="26" cy="50" r="18" fill="none" stroke="#a8a29e" strokeWidth="3" />
      <rect x="42" y="45" width="48" height="10" rx="2" fill="#a8a29e" stroke="#57534e" strokeWidth="2" />
      <path d="M76 55v14h7V55M86 55v10h5V55" fill="#a8a29e" stroke="#57534e" strokeWidth="2" />
    </g>
  );
}
const PEOPLE = [
  { x: 40, h: 62, c: "#a78bfa", hair: "#e5e7eb" },
  { x: 80, h: 80, c: "#1e3a8a", hair: "#292524" },
  { x: 120, h: 74, c: "#f472b6", hair: "#57534e" },
  { x: 160, h: 56, c: "#facc15", hair: "#292524" },
];
function PhotoFront() {
  return (
    <g>
      <rect x="6" y="6" width="188" height="138" rx="3" fill="#fff" stroke="#d6d3d1" />
      <rect x="14" y="14" width="172" height="122" fill="#bfdbfe" />
      <rect x="14" y="96" width="172" height="40" fill="#bbf7d0" />
      {PEOPLE.map((p) => (
        <g key={p.x}>
          <rect x={p.x - 11} y={136 - p.h + 20} width="22" height={p.h - 20} rx="8" fill={p.c} />
          <circle cx={p.x} cy={136 - p.h + 10} r="10" fill="#fde7c7" />
          <path d={`M${p.x - 10} ${136 - p.h + 8}q10-12 20 0`} fill={p.hair} />
        </g>
      ))}
    </g>
  );
}
function PhotoBack() {
  const rows = ["わたし 2008年2月", "母 1980年9月", "祖母 1950年7月", "父 1978年3月"];
  return (
    <g>
      <rect x="6" y="6" width="188" height="138" rx="3" fill="#f5f5f4" stroke="#d6d3d1" />
      {rows.map((r, i) => <Label key={r} x={24} y={40 + i * 28} size={14} color="#1e3a8a" anchor="start" weight={500}>{r}</Label>)}
    </g>
  );
}

export const hardArt: Art = {
  views: {
    b1: B1, b2: B2, hall: HallView, entrance: Entrance, bath: Bath, study: Study,
    painting: Painting, night: Night, underBed: UnderBed, closet: Closet, mirror: Mirror, tub: Tub,
    breaker: Breaker, diary: Diary, safe: Safe, panel: Panel,
  },
  items: {
    flashlight: <Flashlight />,
    driver: <Driver />,
    fuse: <Fuse />,
    hanger: <Hanger />,
    studyKey: <KeyIcon color="#d6b25e" dark="#8a6a1c" tag="#60a5fa" />,
    photo: <g transform="translate(10 18) scale(0.4)"><PhotoFront /></g>,
    entKey: <OldKey />,
  },
  detail: {
    photo: (s) => (s.f.photoBack ? <PhotoBack /> : <PhotoFront />),
  },
};
