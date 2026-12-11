import { dials } from "../core";
import { Area, Close, Dial, Hot, KeyIcon, Label, Room, Shadow, Vignette, type Art, type DrawP } from "../parts";

const ROOM = { wall: "#d9efe4", wall2: "#f1faf5", floor: "#bf8752", floor2: "#dcab78" };

// ---- クレヨンの動物(壁の絵とポスターで使う)
const Rabbit = ({ x, y, k = 1 }: { x: number; y: number; k?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${k})`} strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="-5" cy="-20" rx="4" ry="11" fill="#fff" stroke="#f472b6" strokeWidth="2" />
    <ellipse cx="5" cy="-20" rx="4" ry="11" fill="#fff" stroke="#f472b6" strokeWidth="2" />
    <circle cx="0" cy="0" r="11" fill="#fff" stroke="#f472b6" strokeWidth="2" />
    <circle cx="-4" cy="-2" r="1.6" fill="#be185d" /><circle cx="4" cy="-2" r="1.6" fill="#be185d" />
    <path d="M-2 4q2 2 4 0" stroke="#be185d" strokeWidth="1.5" fill="none" />
  </g>
);
const Cat = ({ x, y, k = 1 }: { x: number; y: number; k?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${k})`} strokeLinecap="round" strokeLinejoin="round">
    <path d="M-11 -4l2 -14 8 8M11 -4l-2 -14 -8 8" fill="#fb923c" stroke="#c2410c" strokeWidth="2" />
    <circle cx="0" cy="0" r="11" fill="#fdba74" stroke="#c2410c" strokeWidth="2" />
    <circle cx="-4" cy="-1" r="1.6" fill="#431407" /><circle cx="4" cy="-1" r="1.6" fill="#431407" />
    <path d="M-1 3l1 1 1 -1M-12 2h-6M-12 5l-5 2M12 2h6M12 5l5 2" stroke="#431407" strokeWidth="1.2" fill="none" />
  </g>
);
const Bird = ({ x, y, k = 1 }: { x: number; y: number; k?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${k})`} strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="0" cy="0" rx="11" ry="9" fill="#7dd3fc" stroke="#0369a1" strokeWidth="2" />
    <path d="M-3 -1q-6 -10 -12 -2q6 2 12 2z" fill="#38bdf8" stroke="#0369a1" strokeWidth="1.5" />
    <path d="M10 -2l7 2 -7 2z" fill="#facc15" stroke="#a16207" strokeWidth="1" />
    <circle cx="5" cy="-3" r="1.6" fill="#0c4a6e" />
  </g>
);

/** 壁の絵の動物の位置(うさぎ3・ねこ7・とり4) */
const DRAW_RABBITS = [[70, 196], [128, 214], [186, 192]];
const DRAW_CATS = [[238, 210], [286, 192], [330, 216], [64, 248], [150, 252], [256, 252], [326, 250]];
const DRAW_BIRDS = [[96, 92], [172, 70], [244, 98], [300, 72]];

function Door({ s, a }: DrawP) {
  return (
    <g>
      <Room id="kd" {...ROOM} />
      {/* 壁の模様 */}
      {Array.from({ length: 9 }, (_, i) => <circle key={i} cx={20 + i * 46} cy={18} r="5" fill="#fbcfe8" opacity="0.7" />)}
      {/* ランドセル */}
      <circle cx="84" cy="74" r="4" fill="#78716c" />
      <Hot a={a} act="bag" label="ランドセル">
        <path d="M84 74l-16 22M84 74l16 22" stroke="#7f1d1d" strokeWidth="3" />
        <rect x="58" y="94" width="52" height="62" rx="10" fill="#dc2626" stroke="#7f1d1d" strokeWidth="2" />
        <path d="M58 104q26 -16 52 0v22h-52z" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="1.5" />
        <rect x="79" y="120" width="10" height="8" rx="2" fill="#fbbf24" />
        {!s.f.gotNote && <rect x="64" y="90" width="18" height="8" fill="#e0f2fe" stroke="#0369a1" />}
      </Hot>
      {/* ドア */}
      <rect x="142" y="38" width="116" height="170" fill="#f8fafc" stroke="#d6d3d1" strokeWidth="2" />
      <Hot a={a} act="door" label="部屋のドア">
        {s.f.door ? (
          <g>
            <rect x="150" y="46" width="100" height="162" fill="#fef3c7" />
            <path d="M150 46l-28 8v162l28-8z" fill="#fde68a" stroke="#d97706" />
          </g>
        ) : (
          <g>
            <rect x="150" y="46" width="100" height="162" fill="#fde68a" stroke="#d97706" strokeWidth="1.5" />
            <rect x="162" y="58" width="76" height="60" rx="4" fill="#fcd34d" />
            <rect x="162" y="128" width="76" height="68" rx="4" fill="#fcd34d" />
            {/* 星のステッカー */}
            <path d="M200 72l5 11 12 1 -9 8 3 12 -11 -6 -11 6 3 -12 -9 -8 12 -1z" fill="#fff" stroke="#f59e0b" strokeWidth="1.5" />
            <circle cx="232" cy="134" r="7" fill="#d4d4d8" stroke="#71717a" />
            <rect x="229" y="144" width="6" height="10" rx="2" fill="#a1a1aa" stroke="#52525b" />
            <circle cx="232" cy="148" r="1.6" fill="#27272a" />
          </g>
        )}
      </Hot>
      {/* カレンダー */}
      <Hot a={a} act="calendar" label="カレンダー">
        <rect x="290" y="52" width="66" height="78" rx="2" fill="#fff" stroke="#a8a29e" />
        <rect x="290" y="52" width="66" height="34" fill="#bae6fd" />
        <ellipse cx="323" cy="74" rx="9" ry="12" fill="#1e293b" /><ellipse cx="323" cy="77" rx="5" ry="8" fill="#fff" /><path d="M321 66l2 3 2-3" fill="#f59e0b" />
        {Array.from({ length: 15 }, (_, i) => <rect key={i} x={296 + (i % 5) * 12} y={92 + Math.floor(i / 5) * 12} width="8" height="7" fill="#e7e5e4" />)}
      </Hot>
      {/* ラグ */}
      <Hot a={a} act="rug" label="ラグ">
        <path d="M60 236h280l30 52H30z" fill="#4ade80" />
        <path d="M110 262h180" stroke="#64748b" strokeWidth="14" />
        <path d="M120 262h20M160 262h20M200 262h20M240 262h20" stroke="#fff" strokeWidth="2" />
        <rect x="74" y="246" width="20" height="12" rx="3" fill="#ef4444" /><rect x="300" y="268" width="22" height="12" rx="3" fill="#3b82f6" />
      </Hot>
      <Vignette id="kd" />
    </g>
  );
}

function Desk({ s, a }: DrawP) {
  return (
    <g>
      <Room id="kd" {...ROOM} />
      {/* ポスター */}
      <rect x="236" y="30" width="78" height="60" rx="2" fill="#fefce8" stroke="#ca8a04" />
      <Label x={275} y={44} size={8} color="#a16207">どうぶつ だいすき</Label>
      <Rabbit x={252} y={70} k={0.55} /><Bird x={276} y={70} k={0.55} /><Cat x={300} y={70} k={0.55} />
      {/* 地球儀 */}
      <Hot a={a} act="globe" label="地球儀">
        <path d="M118 118a24 24 0 1 1 1 0" fill="none" stroke="#a16207" strokeWidth="3" />
        <circle cx="118" cy="94" r="20" fill="#38bdf8" />
        <path d="M104 86q8-6 14 2t12-2v10q-10 10-24 2z" fill="#4ade80" />
        <rect x="114" y="116" width="8" height="10" fill="#a16207" />
        <ellipse cx="118" cy="128" rx="14" ry="3" fill="#78350f" />
      </Hot>
      {/* 机 */}
      <Shadow cx={200} cy={216} rx={110} ry={6} />
      <Hot a={a} act="desk" label="勉強机">
        <rect x="92" y="130" width="216" height="12" rx="2" fill="#f59e0b" />
        <rect x="96" y="142" width="14" height="72" fill="#d97706" />
        <rect x="236" y="142" width="68" height="72" fill="#fbbf24" stroke="#d97706" />
        <rect x="242" y="150" width="56" height="24" rx="2" fill="#fcd34d" stroke="#d97706" />
        <rect x="242" y="180" width="56" height="26" rx="2" fill="#fcd34d" stroke="#d97706" />
        <path d="M270 162l2 4 4 0-3 3 1 4-4-2-4 2 1-4-3-3 4 0z" fill="#fff" stroke="#b45309" strokeWidth="0.8" />
        {/* ペン立て・本 */}
        <rect x="150" y="104" width="22" height="26" rx="3" fill="#60a5fa" />
        {[154, 160, 166].map((x, i) => <rect key={x} x={x} y={92 + i * 3} width="3" height="16" fill={["#ef4444", "#22c55e", "#f59e0b"][i]} />)}
        {!s.f.gotScissors && <path d="M168 104l6 -14" stroke="#f472b6" strokeWidth="3" />}
        <rect x="186" y="100" width="40" height="30" fill="#fff" stroke="#94a3b8" />
        <rect x="196" y="110" width="12" height="20" fill="#a855f7" />
      </Hot>
      {/* いす */}
      <Hot a={a} act="chair" label="いす">
        <Shadow cx={170} cy={262} rx={40} ry={5} />
        <rect x="140" y="150" width="60" height="50" rx="10" fill="#22c55e" />
        <rect x="134" y="200" width="72" height="16" rx="6" fill="#16a34a" />
        <rect x="166" y="216" width="8" height="34" fill="#64748b" />
        <path d="M144 258h52M170 250v10" stroke="#475569" strokeWidth="5" strokeLinecap="round" />
      </Hot>
      <Vignette id="kd" />
    </g>
  );
}

function DeskZoom({ s, a }: DrawP) {
  return (
    <g>
      <rect width="400" height="300" fill="#e6f5ee" />
      <rect y="186" width="400" height="114" fill="#f59e0b" />
      <rect y="186" width="400" height="6" fill="#fff" opacity="0.3" />
      {/* ポスター */}
      <Hot a={a} act="poster" label="ポスター">
        <rect x="200" y="16" width="176" height="134" rx="3" fill="#fefce8" stroke="#ca8a04" strokeWidth="2" />
        <Label x={288} y={42} size={16} color="#a16207" weight={800}>どうぶつ だいすき</Label>
        <Rabbit x={236} y={98} k={1.2} /><Bird x={290} y={98} k={1.2} /><Cat x={342} y={98} k={1.2} />
        {/* とても小さな字 */}
        <rect x="322" y="132" width="46" height="10" fill="#fef9c3" />
        {Array.from({ length: 6 }, (_, i) => <rect key={i} x={326 + i * 7} y="136" width="4" height="2" fill="#a16207" opacity="0.7" />)}
      </Hot>
      {/* ペン立て */}
      <Hot a={a} act="pens" label="ペン立て">
        <Shadow cx={74} cy={186} rx={30} ry={4} o={0.25} />
        {[["#ef4444", -8], ["#22c55e", 0], ["#3b82f6", 6], ["#f59e0b", 14]].map(([c, dx], i) => (
          <g key={i}><rect x={58 + Number(dx)} y={92 + i * 4} width="6" height="60" fill={String(c)} /><path d={`M${58 + Number(dx)} ${92 + i * 4}l3 -10 3 10z`} fill="#fde68a" /></g>
        ))}
        {!s.f.gotScissors && <g><circle cx="94" cy="98" r="7" fill="none" stroke="#f472b6" strokeWidth="4" /><circle cx="104" cy="104" r="7" fill="none" stroke="#f472b6" strokeWidth="4" /><path d="M96 108l-8 40M102 112l-12 36" stroke="#9ca3af" strokeWidth="3" /></g>}
        <rect x="46" y="126" width="56" height="60" rx="5" fill="#60a5fa" stroke="#1d4ed8" strokeWidth="2" />
        <rect x="46" y="138" width="56" height="8" fill="#fff" opacity="0.4" />
      </Hot>
      {/* 引き出し */}
      <Hot a={a} act="drawer" label="机の引き出し">
        {s.f.drawer ? (
          <g>
            <rect x="120" y="208" width="170" height="40" fill="#92400e" />
            <path d="M110 228h190l14 58h-218z" fill="#fcd34d" stroke="#b45309" strokeWidth="2" />
            <path d="M122 240h166l8 36h-182z" fill="#fef3c7" />
          </g>
        ) : (
          <g>
            <rect x="120" y="208" width="170" height="70" rx="4" fill="#fcd34d" stroke="#b45309" strokeWidth="2" />
            <rect x="180" y="222" width="50" height="8" rx="4" fill="#b45309" />
            <path d="M205 240l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1z" fill="#fff" stroke="#b45309" />
            <circle cx="205" cy="252" r="2" fill="#27272a" />
          </g>
        )}
      </Hot>
      {s.f.drawer && !s.f.gotLoupe && (
        <Hot a={a} act="loupe" label="虫めがね">
          <Area x={160} y={236} w={90} h={44} />
          <circle cx="190" cy="256" r="13" fill="#e0f2fe" stroke="#64748b" strokeWidth="4" />
          <path d="M200 264l26 12" stroke="#2563eb" strokeWidth="7" strokeLinecap="round" />
        </Hot>
      )}
      {/* 消しゴムとノート */}
      <rect x="320" y="200" width="54" height="40" rx="2" fill="#fff" stroke="#94a3b8" transform="rotate(6 347 220)" />
      <rect x="128" y="168" width="22" height="12" rx="2" fill="#fff" stroke="#a1a1aa" />
      <rect x="128" y="168" width="8" height="12" fill="#3b82f6" />
    </g>
  );
}

function Poster({ a }: DrawP) {
  return (
    <g>
      <rect width="400" height="300" fill="#fefce8" />
      <circle cx="200" cy="150" r="138" fill="#fff" stroke="#64748b" strokeWidth="10" />
      <circle cx="200" cy="150" r="128" fill="#fef9c3" />
      <Hot a={a} act="posterText" label="小さな字">
        <Area x={70} y={50} w={260} h={200} />
        <Label x={200} y={104} size={18} color="#854d0e" weight={800}>どうぶつの かずを</Label>
        <Label x={200} y={130} size={18} color="#854d0e" weight={800}>この じゅんに</Label>
        <Rabbit x={120} y={190} k={1.5} />
        <path d="M148 190h22m-7 -7l7 7-7 7" stroke="#854d0e" strokeWidth="3" fill="none" />
        <Bird x={200} y={190} k={1.5} />
        <path d="M228 190h22m-7 -7l7 7-7 7" stroke="#854d0e" strokeWidth="3" fill="none" />
        <Cat x={280} y={190} k={1.5} />
        <Label x={120} y={228} size={12} color="#854d0e">うさぎ</Label>
        <Label x={200} y={228} size={12} color="#854d0e">とり</Label>
        <Label x={280} y={228} size={12} color="#854d0e">ねこ</Label>
      </Hot>
      <rect x="0" y="0" width="400" height="300" fill="#000" opacity="0" />
    </g>
  );
}

function Bed({ s, a }: DrawP) {
  const open = !!s.f.curtain;
  return (
    <g>
      <Room id="kd" {...ROOM} />
      {/* 壁の絵 */}
      <Hot a={a} act="drawing" label="壁の絵">
        <rect x="56" y="30" width="118" height="84" fill="#fff" stroke="#f59e0b" strokeWidth="4" />
        <rect x="62" y="36" width="106" height="72" fill="#f0f9ff" />
        <rect x="62" y="84" width="106" height="24" fill="#bbf7d0" />
        <circle cx="152" cy="50" r="8" fill="#fde047" />
        {DRAW_RABBITS.map(([x, y], i) => <Rabbit key={`r${i}`} x={62 + (x - 40) * 0.33} y={36 + (y - 40) * 0.3} k={0.3} />)}
        {DRAW_CATS.map(([x, y], i) => <Cat key={`c${i}`} x={62 + (x - 40) * 0.33} y={36 + (y - 40) * 0.3} k={0.3} />)}
        {DRAW_BIRDS.map(([x, y], i) => <Bird key={`b${i}`} x={62 + (x - 40) * 0.33} y={36 + (y - 40) * 0.3} k={0.3} />)}
      </Hot>
      {/* 窓 */}
      <rect x="228" y="26" width="120" height="92" fill="#fff" stroke="#d6d3d1" strokeWidth="3" />
      <defs><linearGradient id="kd-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fdba74" /><stop offset="1" stopColor="#fde68a" /></linearGradient></defs>
      <rect x="234" y="32" width="108" height="80" fill="url(#kd-sky)" />
      <circle cx="300" cy="96" r="14" fill="#fb923c" />
      <path d="M234 112q30-20 60-6t48-6v12z" fill="#65a30d" />
      <line x1="288" y1="32" x2="288" y2="112" stroke="#fff" strokeWidth="3" />
      <Hot a={a} act="window" label="カーテン">
        <rect x="222" y="18" width="132" height="6" rx="3" fill="#a8a29e" />
        {open ? (
          <g><path d="M220 22h20q-4 48 4 102h-24z" fill="#fda4af" stroke="#e11d48" /><path d="M356 22h-20q4 48 -4 102h24z" fill="#fda4af" stroke="#e11d48" /></g>
        ) : (
          <g>
            <path d="M220 22h70v102h-70z" fill="#fda4af" stroke="#e11d48" /><path d="M286 22h70v102h-70z" fill="#fda4af" stroke="#e11d48" />
            {[236, 256, 274, 302, 322, 340].map((x) => <circle key={x} cx={x} cy={60 + (x % 3) * 18} r="4" fill="#fff" opacity="0.7" />)}
          </g>
        )}
      </Hot>
      {/* ベッド */}
      <Shadow cx={190} cy={222} rx={150} ry={7} o={0.22} />
      <rect x="40" y="112" width="18" height="108" rx="4" fill="#60a5fa" />
      <rect x="40" y="168" width="296" height="40" rx="6" fill="#93c5fd" />
      <rect x="322" y="146" width="16" height="74" rx="4" fill="#60a5fa" />
      <Hot a={a} act="blanket" label="布団">
        <rect x="120" y="146" width="208" height="40" rx="10" fill="#fde047" />
        {[150, 190, 230, 270, 306].map((x, i) => <path key={x} d={`M${x} ${158 + (i % 2) * 10}l3 6 6 1 -5 4 1 6 -5 -3 -5 3 1 -6 -5 -4 6 -1z`} fill="#fff" opacity="0.8" />)}
      </Hot>
      <Hot a={a} act="pillow" label="枕">
        <rect x="62" y="140" width="62" height="30" rx="12" fill="#fff" stroke="#cbd5e1" />
      </Hot>
      {/* くま */}
      <Hot a={a} act="bearOpen" label="くまのぬいぐるみ">
        <circle cx="216" cy="112" r="8" fill="#b45309" /><circle cx="248" cy="112" r="8" fill="#b45309" />
        <ellipse cx="232" cy="150" rx="22" ry="20" fill="#d97706" />
        <circle cx="232" cy="122" r="17" fill="#d97706" />
        <ellipse cx="232" cy="128" rx="8" ry="6" fill="#fde68a" />
        <circle cx="226" cy="118" r="2" fill="#1c1917" /><circle cx="238" cy="118" r="2" fill="#1c1917" /><circle cx="232" cy="126" r="2" fill="#1c1917" />
        <path d="M220 138l12 6 12-6-12 6v4" stroke={s.f.ribbon ? "#d97706" : "#ec4899"} strokeWidth="4" fill="none" />
      </Hot>
      <Vignette id="kd" />
    </g>
  );
}

function BearZoom({ s, a }: DrawP) {
  return (
    <g>
      <Close id="kdb" c1="#fde047" c2="#fef9c3" />
      <Label x={200} y={26} size={12} color="#854d0e">くまのせなか</Label>
      <circle cx="140" cy="62" r="26" fill="#b45309" /><circle cx="260" cy="62" r="26" fill="#b45309" />
      <circle cx="200" cy="90" r="62" fill="#d97706" />
      <ellipse cx="200" cy="214" rx="92" ry="82" fill="#d97706" />
      <ellipse cx="200" cy="214" rx="92" ry="82" fill="#000" opacity="0.06" />
      {/* ファスナー */}
      <Hot a={a} act="zipper" label="せなかのファスナー">
        {s.f.bear ? (
          <g>
            <path d="M176 166q24 -10 48 0v96q-24 10 -48 0z" fill="#7c2d12" />
            <path d="M176 166q24 -10 48 0" stroke="#78716c" strokeWidth="3" fill="none" />
          </g>
        ) : (
          <g>
            <line x1="200" y1="160" x2="200" y2="268" stroke="#78716c" strokeWidth="6" />
            {Array.from({ length: 13 }, (_, i) => <line key={i} x1="195" x2="205" y1={164 + i * 8} y2={164 + i * 8} stroke="#a8a29e" strokeWidth="2" />)}
            <rect x="193" y="156" width="14" height="18" rx="3" fill="#d4d4d8" stroke="#52525b" />
          </g>
        )}
        <Area x={170} y={150} w={60} h={124} />
      </Hot>
      {/* リボン */}
      {!s.f.ribbon && (
        <Hot a={a} act="ribbon" label="リボン">
          <path d="M108 206q92 30 184 0" stroke="#ec4899" strokeWidth="12" fill="none" />
          <path d="M200 214l-30 -22v40zM200 214l30 -22v40z" fill="#f472b6" stroke="#be185d" strokeWidth="2" />
          <circle cx="200" cy="214" r="9" fill="#db2777" />
          <path d="M196 222l-12 34M204 222l14 32" stroke="#ec4899" strokeWidth="7" strokeLinecap="round" />
        </Hot>
      )}
      {s.f.ribbon && <g opacity="0.8"><path d="M108 206q30 10 50 12" stroke="#ec4899" strokeWidth="8" fill="none" /><path d="M292 206q-30 10 -50 12" stroke="#ec4899" strokeWidth="8" fill="none" /></g>}
    </g>
  );
}

function Drawing({ a }: DrawP) {
  return (
    <g>
      <rect width="400" height="300" fill="#f59e0b" />
      <rect x="18" y="14" width="364" height="272" fill="#fff" />
      <rect x="26" y="22" width="348" height="256" fill="#f0f9ff" />
      <path d="M26 170q80 -20 170 0t178 -6v114h-348z" fill="#bbf7d0" />
      <circle cx="340" cy="56" r="20" fill="#fde047" />
      {Array.from({ length: 8 }, (_, i) => { const r = (i * Math.PI) / 4; return <line key={i} x1={340 + Math.cos(r) * 26} y1={56 + Math.sin(r) * 26} x2={340 + Math.cos(r) * 34} y2={56 + Math.sin(r) * 34} stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />; })}
      <path d="M40 60q14 -10 28 0q12 -8 22 2" stroke="#94a3b8" strokeWidth="2" fill="none" />
      {DRAW_RABBITS.map(([x, y], i) => <Hot key={`r${i}`} a={a} act="animal" arg="rabbit" label="うさぎ"><Rabbit x={x} y={y} k={1.1} /></Hot>)}
      {DRAW_CATS.map(([x, y], i) => <Hot key={`c${i}`} a={a} act="animal" arg="cat" label="ねこ"><Cat x={x} y={y} k={1.1} /></Hot>)}
      {DRAW_BIRDS.map(([x, y], i) => <Hot key={`b${i}`} a={a} act="animal" arg="bird" label="とり"><Bird x={x} y={y} k={1.1} /></Hot>)}
      <Label x={60} y={272} size={10} color="#64748b">けんた</Label>
    </g>
  );
}

function Toy({ s, a }: DrawP) {
  return (
    <g>
      <Room id="kd" {...ROOM} />
      {/* 棚 */}
      <Shadow cx={240} cy={216} rx={90} ry={6} />
      <rect x="160" y="40" width="160" height="174" rx="3" fill="#f9a8d4" />
      <rect x="168" y="48" width="144" height="158" fill="#fbcfe8" />
      {[100, 156].map((y) => <rect key={y} x="168" y={y} width="144" height="7" fill="#f472b6" />)}
      {/* オルゴール(上の段) */}
      <Hot a={a} act="music" label="オルゴール">
        <rect x="200" y="72" width="64" height="28" rx="2" fill="#92400e" stroke="#451a03" />
        <rect x="200" y="72" width="64" height="5" fill="#fff" opacity="0.15" />
        <path d="M232 72v-12M226 62l6 -6 6 6" stroke="#f9a8d4" strokeWidth="3" fill="none" />
        <circle cx="232" cy="56" r="4" fill="#fde68a" />
        <rect x="222" y="90" width="20" height="6" rx="1" fill={s.f.music ? "#451a03" : "#b45309"} />
      </Hot>
      {/* 積み木(中の段) */}
      <Hot a={a} act="blocks" label="積み木">
        {[["#ef4444", "A", 176], ["#3b82f6", "B", 200], ["#22c55e", "C", 224]].map(([c, t, x]) => (
          <g key={String(t)}><rect x={Number(x)} y="134" width="22" height="22" fill={String(c)} /><Label x={Number(x) + 11} y={150} size={13} color="#fff" weight={800}>{t}</Label></g>
        ))}
        <rect x="188" y="112" width="22" height="22" fill="#eab308" /><Label x={199} y={128} size={13} color="#fff" weight={800}>D</Label>
      </Hot>
      {/* ロケット */}
      <Hot a={a} act="rocket" label="ロケットのおもちゃ">
        <path d="M282 156v-40q10 -14 20 0v40z" fill="#f8fafc" stroke="#64748b" />
        <circle cx="292" cy="124" r="4" fill="#38bdf8" />
        <path d="M282 146l-8 10h8zM302 146l8 10h-8z" fill="#ef4444" />
      </Hot>
      {/* ボール(下の段) */}
      <Hot a={a} act="ball" label="ボール">
        <circle cx="196" cy="186" r="18" fill="#f97316" />
        <path d="M178 186h36M196 168q10 18 0 36" stroke="#fff" strokeWidth="2" fill="none" />
      </Hot>
      <rect x="236" y="176" width="66" height="28" rx="3" fill="#a78bfa" />
      {/* おもちゃ箱 */}
      <Hot a={a} act="toybox" label="おもちゃ箱">
        <Shadow cx={88} cy={250} rx={60} ry={6} o={0.25} />
        <rect x="32" y="178" width="112" height="72" rx="6" fill="#38bdf8" stroke="#0369a1" strokeWidth="2" />
        {s.f.toybox
          ? <path d="M32 178l10 -30h112l-10 30z" fill="#7dd3fc" stroke="#0369a1" strokeWidth="2" />
          : <rect x="28" y="170" width="120" height="16" rx="4" fill="#7dd3fc" stroke="#0369a1" strokeWidth="2" />}
        <circle cx="62" cy="216" r="10" fill="#fde047" /><path d="M110 206l6 12h-12z" fill="#f472b6" /><rect x="80" y="210" width="14" height="14" fill="#4ade80" />
        {!s.f.toybox && <rect x="80" y="182" width="16" height="12" rx="2" fill="#a1a1aa" stroke="#52525b" />}
      </Hot>
      <Vignette id="kd" />
    </g>
  );
}

function ToyBox({ s, a }: DrawP) {
  const v = dials(s, "toy", 3);
  return (
    <g>
      <Close id="kdt" c1="#0369a1" c2="#38bdf8" />
      <rect x="60" y="70" width="280" height="200" rx="12" fill="#38bdf8" stroke="#0369a1" strokeWidth="4" />
      <circle cx="96" cy="236" r="16" fill="#fde047" /><path d="M300 214l14 28h-28z" fill="#f472b6" /><rect x="250" y="226" width="22" height="22" fill="#4ade80" />
      {s.f.toybox ? (
        <g>
          <rect x="78" y="86" width="244" height="120" rx="6" fill="#0c4a6e" />
          <path d="M60 70l26 -50h250l-26 50z" fill="#7dd3fc" stroke="#0369a1" strokeWidth="4" />
          <rect x="96" y="150" width="40" height="40" fill="#ef4444" /><circle cx="300" cy="170" r="20" fill="#fb923c" />
          {!s.f.gotWind && (
            <Hot a={a} act="windKey" label="ゼンマイのねじ">
              <Area x={150} y={110} w={110} h={90} />
              <g transform="translate(155 108)"><WindKey /></g>
            </Hot>
          )}
        </g>
      ) : (
        <g>
          <rect x="96" y="80" width="208" height="134" rx="8" fill="#52525b" />
          <Label x={200} y={100} size={11} color="#e4e4e7">3けたの番号</Label>
          {v.map((d, i) => (
            <Dial key={i} a={a} act="dial" i={i} x={124 + i * 56} y={140} w={40} h={50} label={`${i + 1}けた目`}>
              <text x={144 + i * 56} y={175} textAnchor="middle" fontSize="28" fontWeight="700" fill="#0f172a" fontFamily="ui-monospace, monospace">{d}</text>
            </Dial>
          ))}
        </g>
      )}
    </g>
  );
}

function Music({ s, a }: DrawP) {
  return (
    <g>
      <Close id="kdm" c1="#9d174d" c2="#f9a8d4" />
      <Shadow cx={200} cy={262} rx={140} ry={10} o={0.3} />
      {/* 本体 */}
      <rect x="70" y="120" width="260" height="140" rx="8" fill="#92400e" stroke="#451a03" strokeWidth="3" />
      <rect x="70" y="120" width="260" height="10" fill="#fff" opacity="0.12" />
      <path d="M90 140h220v8h-220z" fill="#b45309" />
      {/* 人形 */}
      <path d="M200 120v-34" stroke="#d6d3d1" strokeWidth="3" />
      <g>
        <circle cx="200" cy="44" r="10" fill="#fde68a" />
        <path d="M200 54l-24 30h48z" fill="#f9a8d4" stroke="#db2777" strokeWidth="2" />
        <path d="M190 62l-18 -12M210 62l18 -12" stroke="#fde68a" strokeWidth="4" strokeLinecap="round" />
      </g>
      {s.f.music && [[140, 70], [262, 60], [290, 96]].map(([x, y], i) => (
        <g key={i}><circle cx={x} cy={y} r="5" fill="#fff" /><path d={`M${x + 5} ${y}v-18h8`} stroke="#fff" strokeWidth="2" fill="none" /></g>
      ))}
      {/* ねじの穴 */}
      <Hot a={a} act="windHole" label="ねじの穴">
        <rect x="330" y="166" width="44" height="44" rx="6" fill="#000" fillOpacity="0" />
        <circle cx="336" cy="188" r="10" fill="#451a03" stroke="#fbbf24" strokeWidth="3" />
        {s.f.music && <g transform="translate(336 188) rotate(90) scale(0.45) translate(-50 -88)"><WindKey /></g>}
      </Hot>
      {/* 引き出し */}
      <Hot a={a} act="musicDrawer" label="オルゴールの引き出し">
        {s.f.music ? (
          <g>
            <rect x="140" y="214" width="120" height="30" fill="#451a03" />
            <path d="M130 228h140l12 44h-164z" fill="#b45309" stroke="#451a03" strokeWidth="2" />
            {!s.f.gotDoorKey && <g transform="translate(160 214) scale(0.8)"><KeyIcon color="#e2e8f0" dark="#475569" tag="#ef4444" /></g>}
          </g>
        ) : (
          <g>
            <rect x="140" y="210" width="120" height="38" rx="3" fill="#b45309" stroke="#451a03" strokeWidth="2" />
            <circle cx="200" cy="229" r="5" fill="#fbbf24" />
          </g>
        )}
      </Hot>
    </g>
  );
}

const WindKey = () => (
  <g>
    <path d="M50 46c-10 -24 -36 -30 -40 -10c-4 20 26 18 40 10zM50 46c10 -24 36 -30 40 -10c4 20 -26 18 -40 10z" fill="#fbbf24" stroke="#92400e" strokeWidth="3" />
    <rect x="45" y="44" width="10" height="40" rx="2" fill="#fbbf24" stroke="#92400e" strokeWidth="3" />
    <rect x="42" y="80" width="16" height="8" rx="2" fill="#d97706" stroke="#92400e" strokeWidth="2" />
  </g>
);

export const kidsArt: Art = {
  views: {
    door: Door, desk: Desk, bed: Bed, toy: Toy,
    deskZoom: DeskZoom, poster: Poster, bear: BearZoom, drawing: Drawing, toybox: ToyBox, music: Music,
  },
  items: {
    note: (
      <g>
        <rect x="22" y="14" width="56" height="72" rx="4" fill="#e0f2fe" stroke="#0369a1" strokeWidth="3" />
        <rect x="22" y="14" width="12" height="72" fill="#38bdf8" />
        {[34, 46, 58, 70].map((y) => <line key={y} x1="40" y1={y} x2="70" y2={y} stroke="#0369a1" strokeWidth="2" opacity="0.5" />)}
      </g>
    ),
    scissors: (
      <g>
        <circle cx="30" cy="70" r="12" fill="none" stroke="#f472b6" strokeWidth="6" />
        <circle cx="56" cy="78" r="12" fill="none" stroke="#f472b6" strokeWidth="6" />
        <path d="M38 60l40 -46M50 66l32 -40" stroke="#9ca3af" strokeWidth="6" strokeLinecap="round" />
        <circle cx="52" cy="46" r="3" fill="#475569" />
      </g>
    ),
    smallKey: <KeyIcon tag="#facc15" />,
    loupe: (
      <g>
        <circle cx="42" cy="42" r="24" fill="#e0f2fe" stroke="#64748b" strokeWidth="7" />
        <path d="M32 34q6 -8 14 -6" stroke="#fff" strokeWidth="4" fill="none" />
        <path d="M60 60l26 26" stroke="#2563eb" strokeWidth="12" strokeLinecap="round" />
      </g>
    ),
    windKey: <WindKey />,
    doorKey: <KeyIcon color="#e2e8f0" dark="#475569" tag="#ef4444" />,
  },
};
