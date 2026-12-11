import { dials } from "../core";
import { Area, Close, Dial, Hot, KeyIcon, Label, Room, Shadow, Vignette, type Art, type DrawP } from "../parts";

const ROOM = { wall: "#efe3cc", wall2: "#fbf5ea", floor: "#a8703f", floor2: "#c99566" };
const BOOKS = [
  { color: "green", jp: "緑", fill: "#15803d", no: 7, w: 30, h: 112 },
  { color: "blue", jp: "青", fill: "#1d4ed8", no: 2, w: 36, h: 124 },
  { color: "yellow", jp: "黄色", fill: "#eab308", no: 8, w: 32, h: 104 },
  { color: "red", jp: "赤", fill: "#b91c1c", no: 5, w: 38, h: 120 },
];

function Door({ s, a }: DrawP) {
  return (
    <g>
      <Room id="ez" {...ROOM} />
      {/* 時計 */}
      <Hot a={a} act="clock" label="時計">
        <circle cx="78" cy="72" r="25" fill="#fff" stroke="#57534e" strokeWidth="4" />
        {Array.from({ length: 12 }, (_, i) => {
          const r = (i * Math.PI) / 6;
          return <line key={i} x1={78 + Math.sin(r) * 18} y1={72 - Math.cos(r) * 18} x2={78 + Math.sin(r) * 21} y2={72 - Math.cos(r) * 21} stroke="#57534e" strokeWidth={i % 3 ? 1 : 2} />;
        })}
        <line x1="78" y1="72" x2="66" y2="66" stroke="#292524" strokeWidth="3" strokeLinecap="round" />
        <line x1="78" y1="72" x2="93" y2="62" stroke="#292524" strokeWidth="2" strokeLinecap="round" />
        <circle cx="78" cy="72" r="2" fill="#292524" />
      </Hot>
      {/* 玄関ドア */}
      <rect x="142" y="38" width="116" height="170" fill="#f8fafc" stroke="#d6d3d1" strokeWidth="2" />
      <Hot a={a} act="door" label="玄関のドア">
        {s.f.door ? (
          <g>
            <rect x="150" y="46" width="100" height="162" fill="#fef9c3" />
            <path d="M150 46l-28 8v162l28-8z" fill="#7c4a1e" />
          </g>
        ) : (
          <g>
            <rect x="150" y="46" width="100" height="162" fill="#8a5a2e" />
            <rect x="162" y="58" width="76" height="62" rx="3" fill="#7a4d25" stroke="#5c3816" strokeWidth="1.5" />
            <rect x="162" y="130" width="76" height="66" rx="3" fill="#7a4d25" stroke="#5c3816" strokeWidth="1.5" />
            <rect x="150" y="46" width="100" height="6" fill="#fff" opacity="0.12" />
            <rect x="228" y="124" width="12" height="28" rx="3" fill="#d4d4d8" stroke="#71717a" />
            <rect x="214" y="128" width="20" height="5" rx="2" fill="#e4e4e7" stroke="#71717a" />
            <circle cx="234" cy="143" r="2.2" fill="#27272a" />
            <rect x="233" y="144" width="2" height="4" fill="#27272a" />
          </g>
        )}
      </Hot>
      {/* 玄関マット */}
      <path d="M150 222h100l14 22H136z" fill="#9f1239" opacity="0.85" />
      <path d="M156 226h88l9 14h-106z" fill="none" stroke="#fda4af" strokeWidth="1" opacity="0.6" />
      {/* 観葉植物 */}
      <Hot a={a} act="plant" label="観葉植物">
        <Shadow cx={322} cy={240} rx={30} />
        <path d="M302 196h40l-6 44h-28z" fill="#e7e5e4" stroke="#a8a29e" strokeWidth="1.5" />
        {[[-38, -70], [-20, -92], [0, -100], [18, -88], [34, -66], [-8, -78], [26, -96]].map(([dx, dy], i) => (
          <path key={i} d={`M322 198Q${322 + dx * 0.3} ${198 + dy * 0.6} ${322 + dx} ${198 + dy}Q${322 + dx * 0.9} ${198 + dy * 0.4} 322 198`} fill={i % 2 ? "#15803d" : "#22c55e"} stroke="#14532d" strokeWidth="0.8" />
        ))}
      </Hot>
      <Vignette id="ez" />
    </g>
  );
}

function Shelf({ s, a }: DrawP) {
  return (
    <g>
      <Room id="ez" {...ROOM} />
      <Shadow cx={200} cy={216} rx={100} ry={6} />
      <Hot a={a} act="openShelf" label="本棚">
        <rect x="108" y="34" width="184" height="180" rx="3" fill="#7c4f2a" />
        <rect x="116" y="42" width="168" height="164" fill="#5c3a1d" />
        {[92, 148].map((y) => <rect key={y} x="116" y={y} width="168" height="7" fill="#8a5a31" />)}
        {/* 上の段: 木の箱 */}
        <g>
          <rect x="226" y="64" width="46" height="28" rx="2" fill="#b45309" stroke="#78350f" />
          {s.f.box ? <path d="M226 64l6-14h46l-6 14z" fill="#c2691d" stroke="#78350f" /> : <rect x="244" y="74" width="10" height="9" rx="1" fill="#a1a1aa" />}
        </g>
        <rect x="126" y="70" width="40" height="22" rx="2" fill="#e7e5e4" />
        <circle cx="146" cy="81" r="7" fill="#93c5fd" />
        {/* 中の段: 本 */}
        {(() => { let x = 132; return BOOKS.map((b) => { const el = <rect key={b.color} x={x} y={148 - b.h * 0.42} width={b.w * 0.42} height={b.h * 0.42} fill={b.fill} />; x += b.w * 0.42 + 3; return el; }); })()}
        <rect x="220" y="122" width="54" height="26" rx="2" fill="#d6d3d1" />
        {/* 下の段 */}
        <rect x="128" y="170" width="70" height="36" fill="#a16207" opacity="0.6" />
        <rect x="210" y="176" width="62" height="30" rx="4" fill="#e5e7eb" />
      </Hot>
      {/* フロアランプ */}
      <Hot a={a} act="lamp" label="フロアランプ">
        <Shadow cx={340} cy={240} rx={22} ry={4} />
        <path d="M318 70h44l-8 34h-28z" fill="#fef3c7" stroke="#d6d3d1" />
        <line x1="340" y1="104" x2="340" y2="236" stroke="#57534e" strokeWidth="4" />
        <ellipse cx="340" cy="238" rx="18" ry="4" fill="#44403c" />
      </Hot>
      <Vignette id="ez" />
    </g>
  );
}

function ShelfZoom({ s, a }: DrawP) {
  let x = 40;
  return (
    <g>
      <Close id="ezs" c1="#3f2712" c2="#6b4423" />
      <rect x="0" y="230" width="400" height="70" fill="#8a5a31" />
      <rect x="0" y="230" width="400" height="5" fill="#fff" opacity="0.12" />
      {BOOKS.map((b) => {
        const bx = x;
        x += b.w * 1.25 + 6;
        const w = b.w * 1.25, h = b.h * 1.5;
        return (
          <Hot key={b.color} a={a} act="book" arg={b.color} label={`${b.jp}の本`}>
            <rect x={bx} y={230 - h} width={w} height={h} rx="2" fill={b.fill} />
            <rect x={bx} y={230 - h} width={w * 0.25} height={h} fill="#fff" opacity="0.15" />
            <rect x={bx} y={230 - h + 14} width={w} height="4" fill="#fde68a" opacity="0.8" />
            <rect x={bx} y={230 - 22} width={w} height="4" fill="#fde68a" opacity="0.8" />
            <text x={bx + w / 2} y={230 - h / 2 + 12} textAnchor="middle" fontSize="34" fontWeight="800" fill="#fff" fontFamily="Georgia, serif">{b.no}</text>
          </Hot>
        );
      })}
      <Hot a={a} act="openBox" label="木の箱">
        <Shadow cx={318} cy={230} rx={58} ry={5} o={0.3} />
        <rect x="262" y="150" width="112" height="80" rx="4" fill="#b45309" stroke="#78350f" strokeWidth="2" />
        <rect x="262" y="150" width="112" height="10" fill="#fff" opacity="0.12" />
        {s.f.box
          ? <path d="M262 150l14-36h112l-14 36z" fill="#c2691d" stroke="#78350f" strokeWidth="2" />
          : <g><rect x="296" y="174" width="44" height="30" rx="3" fill="#71717a" /><rect x="302" y="180" width="32" height="18" rx="2" fill="#e4e4e7" /><Label x={318} y={193} size={10} color="#18181b">{dials(s, "box", 3).join("")}</Label></g>}
      </Hot>
      <Vignette id="ezs" />
    </g>
  );
}

function Box({ s, a }: DrawP) {
  const v = dials(s, "box", 3);
  return (
    <g>
      <Close id="ezb" c1="#3f2712" c2="#7a4d25" />
      <rect x="70" y="70" width="260" height="190" rx="8" fill="#b45309" stroke="#78350f" strokeWidth="3" />
      {[95, 135, 175, 215].map((y) => <path key={y} d={`M78 ${y}q120 -6 244 0`} stroke="#92400e" strokeWidth="1.5" fill="none" opacity="0.6" />)}
      {s.f.box ? (
        <g>
          <rect x="90" y="88" width="220" height="150" rx="4" fill="#451a03" />
          <path d="M70 70l30-46h260l-30 46z" fill="#c2691d" stroke="#78350f" strokeWidth="3" />
          {!s.f.gotDoorKey && (
            <Hot a={a} act="boxKey" label="ドアの鍵">
              <Area x={140} y={120} w={120} h={90} />
              <g transform="translate(150 125) scale(1)"><KeyIcon color="#fbbf24" dark="#92400e" tag="#38bdf8" /></g>
            </Hot>
          )}
        </g>
      ) : (
        <g>
          <rect x="98" y="86" width="204" height="150" rx="6" fill="#52525b" />
          <Label x={200} y={104} size={11} color="#e4e4e7">3けたの番号</Label>
          {v.map((d, i) => (
            <Dial key={i} a={a} act="dial" i={i} x={124 + i * 56} y={146} w={40} h={50} label={`${i + 1}けた目`}>
              <text x={144 + i * 56} y={181} textAnchor="middle" fontSize="28" fontWeight="700" fill="#0f172a" fontFamily="ui-monospace, monospace">{d}</text>
            </Dial>
          ))}
        </g>
      )}
    </g>
  );
}

function Sofa({ s, a }: DrawP) {
  const open = !!s.f.curtain;
  return (
    <g>
      <Room id="ez" {...ROOM} />
      {/* 窓とカーテン */}
      <rect x="118" y="24" width="164" height="108" fill="#f8fafc" stroke="#d6d3d1" strokeWidth="3" />
      <defs><linearGradient id="ez-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7dd3fc" /><stop offset="1" stopColor="#e0f2fe" /></linearGradient></defs>
      <rect x="124" y="30" width="152" height="96" fill="url(#ez-sky)" />
      <circle cx="160" cy="70" r="12" fill="#fff" opacity="0.8" /><circle cx="174" cy="66" r="15" fill="#fff" opacity="0.8" /><circle cx="190" cy="72" r="10" fill="#fff" opacity="0.8" />
      <path d="M124 126q40-30 80-10t72-14v24z" fill="#86efac" />
      <line x1="200" y1="30" x2="200" y2="126" stroke="#f8fafc" strokeWidth="3" />
      <Hot a={a} act="curtain" label="カーテン">
        <rect x="110" y="16" width="180" height="6" rx="3" fill="#78716c" />
        {open ? (
          <g>
            <path d="M108 20h24q-6 50 4 118h-28z" fill="#a5b4fc" stroke="#6366f1" />
            <path d="M292 20h-24q6 50-4 118h28z" fill="#a5b4fc" stroke="#6366f1" />
          </g>
        ) : (
          <g>
            <path d="M108 20h94v118h-94z" fill="#a5b4fc" stroke="#6366f1" />
            <path d="M198 20h94v118h-94z" fill="#a5b4fc" stroke="#6366f1" />
            {[124, 142, 160, 178, 216, 234, 252, 270].map((x) => <line key={x} x1={x} y1="22" x2={x} y2="136" stroke="#6366f1" opacity="0.35" />)}
          </g>
        )}
      </Hot>
      {/* ラグ */}
      <Hot a={a} act="rug" label="ラグ">
        <ellipse cx="200" cy="262" rx="150" ry="26" fill="#e9d5ff" />
        <ellipse cx="200" cy="262" rx="132" ry="20" fill="none" stroke="#c084fc" strokeWidth="2" strokeDasharray="6 4" />
      </Hot>
      {/* ソファ */}
      <Shadow cx={200} cy={224} rx={135} ry={8} o={0.22} />
      <rect x="66" y="118" width="268" height="66" rx="18" fill="#0f766e" />
      <rect x="56" y="150" width="40" height="72" rx="14" fill="#115e59" />
      <rect x="304" y="150" width="40" height="72" rx="14" fill="#115e59" />
      <rect x="86" y="178" width="228" height="40" rx="8" fill="#0d9488" />
      <rect x="208" y="160" width="100" height="30" rx="10" fill="#14b8a6" />
      <Hot a={a} act="cushion" label="クッション">
        {s.f.cushion
          ? <g><rect x="96" y="132" width="98" height="30" rx="10" fill="#14b8a6" transform="rotate(-14 145 147)" /><rect x="96" y="168" width="100" height="18" rx="6" fill="#0f766e" /></g>
          : <rect x="94" y="160" width="100" height="30" rx="10" fill="#14b8a6" />}
      </Hot>
      <rect x="160" y="140" width="34" height="30" rx="8" fill="#fbbf24" transform="rotate(-8 177 155)" />
      <Vignette id="ez" />
    </g>
  );
}

function Tv({ s, a }: DrawP) {
  return (
    <g>
      <Room id="ez" {...ROOM} />
      <Shadow cx={200} cy={218} rx={100} ry={6} />
      {/* テレビ */}
      <Hot a={a} act="tv" label="テレビ">
        <rect x="120" y="58" width="160" height="96" rx="4" fill="#18181b" />
        <rect x="126" y="64" width="148" height="84" fill={s.f.tv ? "#1e293b" : "#27272a"} />
        {s.f.tv ? (
          <g>
            <rect x="126" y="64" width="148" height="84" fill="#0ea5e9" opacity="0.15" />
            {["#2563eb", "#dc2626", "#facc15"].map((c, i) => <rect key={c} x={150 + i * 36} y="96" width="26" height="26" fill={c} />)}
            <Label x={200} y={86} size={10} color="#e2e8f0">じゅんばん</Label>
          </g>
        ) : <path d="M130 68l40 0-40 30z" fill="#fff" opacity="0.06" />}
        <rect x="194" y="154" width="12" height="8" fill="#27272a" />
      </Hot>
      {/* テレビ台 */}
      <rect x="96" y="162" width="208" height="52" rx="3" fill="#d6b48a" />
      <rect x="96" y="162" width="208" height="5" fill="#fff" opacity="0.3" />
      <rect x="104" y="172" width="58" height="36" rx="2" fill="#c9a679" />
      <rect x="238" y="172" width="58" height="36" rx="2" fill="#c9a679" />
      <Hot a={a} act="drawer" label="テレビ台の引き出し">
        {s.f.drawer ? (
          <g>
            <rect x="166" y="176" width="68" height="34" fill="#7c5a32" />
            <path d="M160 186h80l6 30h-92z" fill="#e0c097" stroke="#a37b4f" />
            {!s.f.gotBattery && <g><rect x="184" y="196" width="24" height="9" rx="2" fill="#16a34a" /><rect x="186" y="204" width="24" height="9" rx="2" fill="#16a34a" /></g>}
          </g>
        ) : (
          <g>
            <rect x="168" y="172" width="64" height="36" rx="2" fill="#e0c097" stroke="#a37b4f" />
            <rect x="188" y="182" width="24" height="4" rx="2" fill="#78350f" />
            <circle cx="200" cy="196" r="3" fill="#a1a1aa" stroke="#52525b" />
          </g>
        )}
      </Hot>
      {!s.f.gotBattery && s.f.drawer && <Hot a={a} act="battery" label="乾電池"><Area x={178} y={190} w={40} h={26} /></Hot>}
      {!s.f.gotRemote && (
        <Hot a={a} act="remote" label="リモコン">
          <rect x="250" y="152" width="34" height="10" rx="3" fill="#27272a" transform="rotate(-6 267 157)" />
          <circle cx="258" cy="157" r="1.5" fill="#ef4444" />
        </Hot>
      )}
      {/* 本 */}
      <rect x="110" y="146" width="26" height="16" rx="1" fill="#0369a1" />
      <rect x="112" y="140" width="22" height="6" rx="1" fill="#f59e0b" />
      <Vignette id="ez" />
    </g>
  );
}

function TvZoom({ a }: DrawP) {
  return (
    <g>
      <Close id="ezt" c1="#0b0b0c" c2="#27272a" />
      <Hot a={a} act="screen" label="テレビの画面">
        <rect x="40" y="30" width="320" height="220" rx="10" fill="#18181b" />
        <rect x="52" y="42" width="296" height="196" fill="#1e293b" />
        <rect x="52" y="42" width="296" height="196" fill="#38bdf8" opacity="0.1" />
        <Label x={200} y={92} size={24} color="#f1f5f9" weight={800}>じゅんばん</Label>
        {["#2563eb", "#dc2626", "#facc15"].map((c, i) => (
          <g key={c}>
            <rect x={98 + i * 76} y="120" width="52" height="52" rx="4" fill={c} />
            {i < 2 && <path d={`M${156 + i * 76} 146l12 0m-5 -6l6 6-6 6`} stroke="#e2e8f0" strokeWidth="3" fill="none" />}
          </g>
        ))}
        {Array.from({ length: 30 }, (_, i) => <line key={i} x1="52" x2="348" y1={44 + i * 6.5} y2={44 + i * 6.5} stroke="#fff" opacity="0.03" />)}
      </Hot>
    </g>
  );
}

const Remote = ({ on }: { on?: boolean }) => (
  <g transform="rotate(-30 50 50)">
    <rect x="36" y="8" width="28" height="84" rx="9" fill="#27272a" />
    <circle cx="50" cy="22" r="5" fill="#ef4444" />
    {[38, 50, 62].map((y) => [44, 56].map((x) => <rect key={`${x}${y}`} x={x - 4} y={y} width="8" height="6" rx="2" fill="#71717a" />))}
    <rect x="42" y="74" width="16" height="10" rx="3" fill="#52525b" />
    {on && <circle cx="50" cy="11" r="2.5" fill="#4ade80" />}
  </g>
);

export const easyArt: Art = {
  views: {
    door: Door, shelf: Shelf, sofa: Sofa, tv: Tv,
    shelfZoom: ShelfZoom, box: Box, tvZoom: TvZoom,
  },
  items: {
    smallKey: <KeyIcon />,
    battery: <g>{[30, 56].map((x) => <g key={x}><rect x={x} y="22" width="18" height="60" rx="3" fill="#16a34a" /><rect x={x} y="22" width="18" height="16" rx="3" fill="#a3a3a3" /><rect x={x + 6} y="16" width="6" height="7" rx="1" fill="#a3a3a3" /></g>)}</g>,
    remote: <Remote />,
    remoteOn: <Remote on />,
    doorKey: <KeyIcon color="#fbbf24" dark="#92400e" tag="#38bdf8" />,
  },
};
