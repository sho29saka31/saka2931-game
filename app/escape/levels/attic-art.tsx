import { dials, type State } from "../core";
import { Area, Close, Dial, Hot, KeyIcon, Label, Room, Shadow, Vignette, type Art, type DrawP } from "../parts";
import { BANDS, CANS } from "./attic";

const GARAGE = { wall: "#a8b0ba", wall2: "#cfd5dc", floor: "#6b7280", floor2: "#8d939c" };
const fill = (id: string) => CANS.find((c) => c.id === id)!.fill;

/** 電気が来るまでの、うす暗いガレージ */
const Dim = ({ s }: { s: State }) => (s.f.power ? null : <rect width="400" height="300" fill="#0f172a" opacity="0.38" pointerEvents="none" />);

function GarageRoom({ s }: { s: State }) {
  return (
    <g>
      <Room id="at" {...GARAGE} plank={false} />
      {/* コンクリートの目地としみ */}
      {[70, 140].map((y) => <line key={y} x1="0" x2="400" y1={y} y2={y} stroke="#000" strokeOpacity="0.06" />)}
      <ellipse cx="300" cy="268" rx="50" ry="8" fill="#000" opacity="0.08" />
      {/* 天井の蛍光灯 */}
      <rect x="150" y="2" width="100" height="8" rx="3" fill={s.f.power ? "#f8fafc" : "#9ca3af"} />
      {s.f.power && <path d="M150 10h100l40 40h-180z" fill="#fff" opacity="0.12" />}
    </g>
  );
}

function Shutter({ s, a }: DrawP) {
  return (
    <g>
      <GarageRoom s={s} />
      {/* シャッター */}
      <Hot a={a} act="shutter" label="シャッター">
        <rect x="84" y="24" width="232" height="192" fill="#64748b" />
        <rect x="90" y="30" width="220" height="186" fill="#cbd5e1" />
        {Array.from({ length: 23 }, (_, i) => <g key={i}><line x1="90" x2="310" y1={34 + i * 8} y2={34 + i * 8} stroke="#94a3b8" strokeWidth="2" /><line x1="90" x2="310" y1={36 + i * 8} y2={36 + i * 8} stroke="#fff" strokeOpacity="0.4" /></g>)}
        <rect x="186" y="200" width="28" height="8" rx="2" fill="#475569" />
      </Hot>
      {/* ヒューズ箱 */}
      <Hot a={a} act="fusebox" label="ヒューズ箱">
        <rect x="26" y="74" width="44" height="60" rx="3" fill="#e5e7eb" stroke="#475569" strokeWidth="2" />
        <rect x="32" y="82" width="32" height="10" fill="#334155" />
        <Label x={48} y={110} size={8} color="#334155">ヒューズ</Label>
        <path d="M48 134v60" stroke="#334155" strokeWidth="3" />
      </Hot>
      {/* 操作盤 */}
      <Hot a={a} act="panel" label="シャッターの操作盤">
        <rect x="330" y="92" width="44" height="70" rx="3" fill="#f1f5f9" stroke="#475569" strokeWidth="2" />
        <circle cx="352" cy="104" r="5" fill={s.f.keyOn ? "#22c55e" : s.f.power ? "#ef4444" : "#57534e"} />
        <circle cx="352" cy="120" r="5" fill="#94a3b8" stroke="#334155" />
        {[134, 146].map((y) => <rect key={y} x="342" y={y} width="20" height="8" rx="2" fill="#334155" />)}
      </Hot>
      <Shadow cx={200} cy={222} rx={130} ry={5} o={0.15} />
      <Dim s={s} />
      <Vignette id="at" />
    </g>
  );
}

function FuseBox({ s, a }: DrawP) {
  return (
    <g>
      <Close id="atf" c1="#64748b" c2="#cbd5e1" />
      <rect x="70" y="30" width="260" height="240" rx="8" fill="#e5e7eb" stroke="#334155" strokeWidth="4" />
      <Label x={200} y={58} size={16} color="#334155" weight={800}>ヒューズ</Label>
      {[0, 1, 2, 3].map((i) => {
        const x = 96 + i * 54;
        const empty = i === 2;
        return (
          <g key={i}>
            <rect x={x} y="80" width="44" height="140" rx="4" fill="#cbd5e1" stroke="#475569" strokeWidth="2" />
            <rect x={x + 16} y="88" width="12" height="12" fill="#475569" /><rect x={x + 16} y="200" width="12" height="12" fill="#475569" />
            {empty ? (
              <Hot a={a} act="fuseSlot" label="ヒューズの空き">
                <Area x={x} y={80} w={44} h={140} />
                {s.f.power ? <FuseShape x={x + 10} y={100} ok /> : <rect x={x + 14} y="104" width="16" height="92" rx="3" fill="#94a3b8" stroke="#475569" strokeDasharray="4 3" />}
              </Hot>
            ) : <FuseShape x={x + 10} y={100} />}
          </g>
        );
      })}
      <circle cx="200" cy="246" r="8" fill={s.f.power ? "#22c55e" : "#57534e"} stroke="#334155" />
    </g>
  );
}

/** ヒューズ(ok なら新しい、そうでなければ切れて黒い) */
const FuseShape = ({ x, y, ok }: { x: number; y: number; ok?: boolean }) => (
  <g>
    <rect x={x} y={y} width="24" height="16" rx="2" fill="#a1a1aa" stroke="#52525b" />
    <rect x={x + 3} y={y + 16} width="18" height="68" fill={ok ? "#e0f2fe" : "#3f3f46"} stroke="#52525b" />
    {ok && <line x1={x + 12} x2={x + 12} y1={y + 18} y2={y + 82} stroke="#a1a1aa" strokeWidth="1.5" />}
    <rect x={x} y={y + 84} width="24" height="16" rx="2" fill="#a1a1aa" stroke="#52525b" />
  </g>
);

function Panel({ s, a }: DrawP) {
  return (
    <g>
      <Close id="atp" c1="#64748b" c2="#cbd5e1" />
      <rect x="100" y="20" width="200" height="262" rx="10" fill="#f1f5f9" stroke="#334155" strokeWidth="4" />
      <Label x={200} y={48} size={14} color="#334155" weight={800}>シャッター</Label>
      <circle cx="200" cy="74" r="12" fill={s.f.keyOn ? "#22c55e" : s.f.power ? "#ef4444" : "#57534e"} stroke="#334155" strokeWidth="2" />
      {s.f.keyOn && <circle cx="200" cy="74" r="20" fill="#22c55e" opacity="0.25" />}
      <Hot a={a} act="keySwitch" label="鍵のスイッチ">
        <circle cx="200" cy="124" r="24" fill="#cbd5e1" stroke="#334155" strokeWidth="3" />
        <rect x="196" y="108" width="8" height="32" rx="3" fill="#1e293b" transform={s.f.keyOn ? "rotate(45 200 124)" : undefined} />
        <Label x={168} y={128} size={10} color="#334155">切</Label>
        <Label x={232} y={128} size={10} color="#334155">入</Label>
      </Hot>
      {[["up", "▲ 開", "#16a34a"], ["stop", "■ 停止", "#ca8a04"], ["down", "▼ 閉", "#dc2626"]].map(([act, t, c], i) => (
        <Hot key={act} a={a} act={act} label={t.slice(2)}>
          <rect x="130" y={168 + i * 36} width="140" height="30" rx="6" fill={c} />
          <rect x="130" y={168 + i * 36} width="140" height="12" rx="6" fill="#fff" opacity="0.15" />
          <Label x={200} y={188 + i * 36} size={14} color="#fff" weight={800}>{t}</Label>
        </Hot>
      ))}
    </g>
  );
}

function Bench({ s, a }: DrawP) {
  return (
    <g>
      <GarageRoom s={s} />
      {/* 穴あきボード */}
      <Hot a={a} act="pegboard" label="穴あきボード">
        <rect x="90" y="30" width="200" height="86" fill="#c08a55" />
        {Array.from({ length: 60 }, (_, i) => <circle key={i} cx={98 + (i % 15) * 13} cy={38 + Math.floor(i / 15) * 20} r="1.5" fill="#6b4423" />)}
        <path d="M110 50h36l6 6h-42z" fill="#475569" /><circle cx="186" cy="70" r="14" fill="none" stroke="#475569" strokeWidth="4" />
        <rect x="226" y="46" width="6" height="44" fill="#fff" opacity="0.7" /><rect x="256" y="50" width="6" height="36" fill="#fff" opacity="0.7" />
      </Hot>
      {/* ライト */}
      <Hot a={a} act="lamp" label="作業用のライト">
        <path d="M310 40l-20 30" stroke="#334155" strokeWidth="4" />
        <path d="M280 66l24 -8 10 20 -26 6z" fill="#f59e0b" stroke="#92400e" />
        {s.f.power && <path d="M290 82l-40 60h80z" fill="#fef9c3" opacity="0.25" />}
      </Hot>
      {/* 作業台 */}
      <Shadow cx={200} cy={218} rx={120} ry={6} />
      <Hot a={a} act="benchZoom" label="作業台">
        <rect x="76" y="124" width="248" height="14" fill="#92400e" />
        <rect x="84" y="138" width="12" height="78" fill="#78350f" /><rect x="304" y="138" width="12" height="78" fill="#78350f" />
        <rect x="190" y="142" width="100" height="30" fill="#b45309" stroke="#78350f" />
        <rect x="226" y="154" width="28" height="6" rx="3" fill="#44403c" />
        <rect x="96" y="194" width="208" height="8" fill="#78350f" />
        {/* 万力 */}
        <rect x="104" y="104" width="50" height="20" fill="#2563eb" stroke="#1e3a8a" />
        <rect x="118" y="92" width="40" height="14" fill="#d6b48a" />
      </Hot>
      <rect x="110" y="200" width="40" height="16" rx="2" fill="#dc2626" />
      <Dim s={s} />
      <Vignette id="at" />
    </g>
  );
}

function BenchZoom({ s, a }: DrawP) {
  return (
    <g>
      <rect width="400" height="300" fill="#c08a55" />
      {Array.from({ length: 140 }, (_, i) => <circle key={i} cx={10 + (i % 20) * 20} cy={10 + Math.floor(i / 20) * 20} r="2" fill="#6b4423" />)}
      <Hot a={a} act="pegboard" label="工具の形">
        <rect x="40" y="20" width="320" height="120" fill="#000" fillOpacity="0" />
        {/* かかっている工具 */}
        <path d="M60 50h70l10 10h-80z" fill="#475569" /><rect x="60" y="60" width="20" height="16" fill="#475569" />
        <circle cx="180" cy="74" r="26" fill="none" stroke="#475569" strokeWidth="7" />
        {/* 空いている形 */}
        <rect x="240" y="34" width="12" height="90" rx="4" fill="#fff" opacity="0.75" /><rect x="236" y="34" width="20" height="40" rx="6" fill="#fff" opacity="0.75" />
        <rect x="290" y="40" width="16" height="80" rx="3" fill="#fff" opacity="0.75" />
      </Hot>
      {/* 作業台 */}
      <rect y="160" width="400" height="140" fill="#92400e" />
      <rect y="160" width="400" height="8" fill="#fff" opacity="0.18" />
      <Hot a={a} act="vise" label="万力">
        <rect x="40" y="120" width="100" height="44" fill="#2563eb" stroke="#1e3a8a" strokeWidth="3" />
        <rect x="70" y="96" width="90" height="30" fill="#d6b48a" stroke="#92400e" />
        <path d="M140 140h40" stroke="#64748b" strokeWidth="8" strokeLinecap="round" />
      </Hot>
      <Hot a={a} act="benchDrawer" label="作業台の引き出し">
        <rect x="200" y="200" width="160" height="70" rx="4" fill="#b45309" stroke="#78350f" strokeWidth="3" />
        <rect x="256" y="226" width="48" height="12" rx="6" fill="#44403c" />
        {!s.f.gotCutter && <rect x="210" y="204" width="40" height="8" fill="#facc15" opacity="0.8" />}
      </Hot>
    </g>
  );
}

function Car({ s, a }: DrawP) {
  return (
    <g>
      <GarageRoom s={s} />
      {/* 点検口とはしご */}
      <Hot a={a} act="hatch" label={s.f.ladder ? "はしご" : "天井の点検口"}>
        <rect x="270" y="0" width="80" height="14" fill={s.f.ladder ? "#1c1917" : "#e5e7eb"} stroke="#475569" strokeWidth="2" />
        {!s.f.ladder && <g><line x1="310" y1="14" x2="310" y2="44" stroke="#44403c" strokeWidth="2" /><circle cx="310" cy="46" r="4" fill="#dc2626" /></g>}
        {s.f.ladder && (
          <g>
            <line x1="286" y1="14" x2="296" y2="228" stroke="#a16207" strokeWidth="6" />
            <line x1="334" y1="14" x2="344" y2="228" stroke="#a16207" strokeWidth="6" />
            {Array.from({ length: 9 }, (_, i) => <line key={i} x1={287 + i * 1.1} x2={335 + i * 1.1} y1={34 + i * 22} y2={34 + i * 22} stroke="#ca8a04" strokeWidth="5" />)}
          </g>
        )}
        <Area x={260} y={0} w={100} h={s.f.ladder ? 230 : 56} />
      </Hot>
      {/* 車 */}
      <Shadow cx={170} cy={234} rx={150} ry={9} o={0.3} />
      <Hot a={a} act="car" label="車">
        <path d="M30 186q0 -30 30 -34l40 -4 34 -38q10 -10 26 -10h80q16 0 26 12l28 36 48 6q26 4 26 32v20h-364z" fill="#0f766e" stroke="#134e4a" strokeWidth="2" />
        <path d="M110 148l28 -32q6 -6 14 -6h40v38z" fill="#bae6fd" stroke="#134e4a" />
        <path d="M200 110h42q10 0 16 8l22 30h-80z" fill="#bae6fd" stroke="#134e4a" />
        <line x1="198" y1="150" x2="198" y2="208" stroke="#134e4a" strokeWidth="1.5" />
        <rect x="208" y="160" width="18" height="5" rx="2" fill="#d4d4d8" />
        <rect x="30" y="196" width="364" height="10" fill="#d4d4d8" opacity="0.6" />
        <circle cx="88" cy="212" r="22" fill="#1c1917" /><circle cx="88" cy="212" r="10" fill="#a1a1aa" />
        <circle cx="300" cy="212" r="22" fill="#1c1917" /><circle cx="300" cy="212" r="10" fill="#a1a1aa" />
        <rect x="36" y="168" width="14" height="10" rx="3" fill="#fde68a" />
        {/* ほこり */}
        <path d="M140 100q40 -6 80 0" stroke="#fff" strokeWidth="2" opacity="0.3" />
      </Hot>
      <Dim s={s} />
      <Vignette id="at" />
    </g>
  );
}

function CarIn({ s, a }: DrawP) {
  return (
    <g>
      <rect width="400" height="300" fill="#1c1917" />
      <path d="M0 0h400v110q-200 -30 -400 0z" fill="#64748b" opacity="0.5" />
      {/* ダッシュボード */}
      <path d="M0 120q200 -40 400 0v80h-400z" fill="#44403c" />
      <Hot a={a} act="meter" label="メーター">
        <rect x="60" y="112" width="130" height="56" rx="12" fill="#1c1917" stroke="#78716c" strokeWidth="2" />
        <circle cx="96" cy="140" r="20" fill="#0c0a09" stroke="#a8a29e" /><path d="M96 140l-12 8" stroke="#ef4444" strokeWidth="2" />
        <rect x="124" y="132" width="56" height="16" rx="2" fill="#0c0a09" />
        <text x="152" y="145" textAnchor="middle" fontSize="11" fill="#fbbf24" fontFamily="ui-monospace, monospace">014702</text>
      </Hot>
      <circle cx="120" cy="208" r="56" fill="none" stroke="#292524" strokeWidth="12" />
      <Hot a={a} act="glovebox" label="グローブボックス">
        <rect x="250" y="150" width="120" height="44" rx="6" fill={s.f.gotDriver ? "#292524" : "#57534e"} stroke="#292524" strokeWidth="2" />
        <rect x="296" y="156" width="28" height="6" rx="3" fill="#a8a29e" />
      </Hot>
      {/* ドアポケット */}
      <path d="M0 210h60v90h-60z" fill="#57534e" />
      <Hot a={a} act="pocket" label="ドアポケット">
        <rect x="0" y="240" width="70" height="40" rx="4" fill="#292524" stroke="#78716c" />
        {!s.f.gotRag && <path d="M10 246q20 -10 40 0q-10 10 -40 0z" fill="#e5e7eb" />}
      </Hot>
    </g>
  );
}

function Rack({ s, a }: DrawP) {
  return (
    <g>
      <GarageRoom s={s} />
      {/* 金属の棚 */}
      <Shadow cx={210} cy={218} rx={110} ry={6} />
      <rect x="110" y="30" width="6" height="188" fill="#475569" /><rect x="304" y="30" width="6" height="188" fill="#475569" />
      {[80, 140, 200].map((y) => <rect key={y} x="106" y={y} width="208" height="7" fill="#64748b" />)}
      <Hot a={a} act="cans" label="ペンキ缶">
        {CANS.map((c, i) => (
          <g key={c.id}>
            <rect x={126 + i * 44} y="50" width="34" height="30" fill={c.fill} />
            <ellipse cx={143 + i * 44} cy="50" rx="17" ry="4" fill={s.f.wiped ? "#d4d4d8" : "#a8a29e"} />
            <rect x={126 + i * 44} y="56" width="34" height="10" fill="#fff" opacity="0.6" />
          </g>
        ))}
      </Hot>
      <rect x="130" y="112" width="70" height="28" fill="#b45309" /><rect x="214" y="116" width="80" height="24" fill="#a8a29e" />
      <Hot a={a} act="tires" label="タイヤ">
        {[0, 1].map((i) => <ellipse key={i} cx="210" cy={186 + i * 10} rx="70" ry="12" fill="#1c1917" stroke="#44403c" strokeWidth="3" />)}
      </Hot>
      {/* フック棒 */}
      {!s.f.gotHook && (
        <Hot a={a} act="hookTake" label="フック棒">
          <line x1="342" y1="36" x2="356" y2="226" stroke="#ca8a04" strokeWidth="6" strokeLinecap="round" />
          <path d="M342 36q-14 -2 -12 -14q2 -8 10 -6" stroke="#64748b" strokeWidth="5" fill="none" />
          <Area x={326} y={14} w={40} h={216} />
        </Hot>
      )}
      <Dim s={s} />
      <Vignette id="at" />
    </g>
  );
}

function Cans({ s, a }: DrawP) {
  return (
    <g>
      <Close id="atc" c1="#334155" c2="#94a3b8" />
      <rect y="232" width="400" height="16" fill="#64748b" />
      {CANS.map((c, i) => {
        const x = 26 + i * 92;
        return (
          <Hot key={c.id} a={a} act="can" arg={c.id} label={`${c.name}のペンキ缶`}>
            <rect x={x} y="110" width="76" height="122" fill={c.fill} />
            <rect x={x} y="140" width="76" height="40" fill="#fff" opacity="0.65" />
            <Label x={x + 38} y={166} size={12} color="#334155">PAINT</Label>
            <path d={`M${x + 4} 110q34 -30 68 0`} fill="none" stroke="#475569" strokeWidth="3" />
            <ellipse cx={x + 38} cy="110" rx="38" ry="12" fill="#d4d4d8" stroke="#52525b" strokeWidth="2" />
            {s.f.wiped
              ? <text x={x + 38} y="117" textAnchor="middle" fontSize="20" fontWeight="800" fill="#0f172a" fontFamily="Georgia, serif">{c.n}</text>
              : <g><ellipse cx={x + 38} cy="110" rx="34" ry="10" fill="#a8a29e" />{[-14, 2, 16].map((d) => <circle key={d} cx={x + 38 + d} cy={108 + (d % 3)} r="3" fill="#78716c" opacity="0.5" />)}</g>}
          </Hot>
        );
      })}
    </g>
  );
}

// ---- 屋根裏
function AtticRoom({ s }: { s: State }) {
  return (
    <g>
      <rect width="400" height="300" fill="#3f2a1a" />
      <path d="M0 0h400v230h-400z" fill="#5b3b22" />
      {/* 屋根の傾き */}
      <path d="M0 0l140 0 -140 120z" fill="#2b1a0e" /><path d="M400 0l-140 0 140 120z" fill="#2b1a0e" />
      {[60, 140, 220, 300, 380].map((x) => <rect key={x} x={x - 6} y="0" width="12" height="230" fill="#4a2f18" />)}
      <rect y="40" width="400" height="10" fill="#4a2f18" />
      {/* 床 */}
      <rect y="230" width="400" height="70" fill="#7c5230" />
      {Array.from({ length: 6 }, (_, i) => <line key={i} x1="0" x2="400" y1={236 + i * 11} y2={236 + i * 11} stroke="#3f2a1a" strokeWidth="1.5" />)}
      {s.f.power && <circle cx="200" cy="80" r="140" fill="#fde68a" opacity="0.12" />}
    </g>
  );
}

function Attic1({ s, a }: DrawP) {
  return (
    <g>
      <AtticRoom s={s} />
      {/* 丸い窓 */}
      <Hot a={a} act="window" label="丸い窓">
        <circle cx="200" cy="96" r="38" fill="#7c2d12" />
        <circle cx="200" cy="96" r="32" fill="#fdba74" />
        <circle cx="210" cy="110" r="10" fill="#f97316" />
        <path d="M168 96h64M200 64v64" stroke="#7c2d12" strokeWidth="4" />
      </Hot>
      <path d="M200 96l-60 160h120z" fill="#fed7aa" opacity="0.08" />
      {/* 裸電球 */}
      <Hot a={a} act="bulb" label="裸電球">
        <line x1="300" y1="0" x2="300" y2="52" stroke="#1c1917" strokeWidth="2" />
        <circle cx="300" cy="62" r="10" fill={s.f.power ? "#fef08a" : "#d6d3d1"} />
        {s.f.power && <circle cx="300" cy="62" r="22" fill="#fef08a" opacity="0.3" />}
        <Area x={286} y={40} w={28} h={40} />
      </Hot>
      {/* トランク */}
      <Hot a={a} act="trunk" label="トランク">
        <Shadow cx={110} cy={262} rx={80} ry={6} o={0.35} />
        <rect x="36" y="170" width="148" height="88" rx="6" fill="#7c2d12" stroke="#431407" strokeWidth="2" />
        {s.f.trunk ? <path d="M36 170l14 -30h148l-14 30z" fill="#9a3412" stroke="#431407" strokeWidth="2" /> : <rect x="32" y="164" width="156" height="16" rx="4" fill="#9a3412" stroke="#431407" strokeWidth="2" />}
        {BANDS.map((b, i) => <rect key={b} x={52 + i * 34} y="164" width="12" height="94" fill={fill(b)} opacity="0.9" />)}
        {!s.f.trunk && <rect x="96" y="196" width="28" height="20" rx="3" fill="#a1a1aa" stroke="#3f3f46" />}
      </Hot>
      {/* 下への穴 */}
      <Hot a={a} act="ladderDown" label="はしごの穴">
        <path d="M236 250h120l14 40h-148z" fill="#1c1917" />
        <line x1="270" y1="256" x2="266" y2="290" stroke="#a16207" strokeWidth="5" /><line x1="322" y1="256" x2="326" y2="290" stroke="#a16207" strokeWidth="5" />
        {[264, 278].map((y) => <line key={y} x1="268" x2="324" y1={y} y2={y} stroke="#ca8a04" strokeWidth="4" />)}
      </Hot>
      <Vignette id="at" />
    </g>
  );
}

function Attic2({ s, a }: DrawP) {
  return (
    <g>
      <AtticRoom s={s} />
      {/* 段ボール */}
      <Hot a={a} act="boxes" label="段ボール">
        <Shadow cx={96} cy={262} rx={70} ry={6} o={0.35} />
        <rect x="34" y="180" width="124" height="80" fill="#c08a55" stroke="#78350f" />
        <rect x="52" y="120" width="92" height="60" fill="#d6a46e" stroke="#78350f" />
        {s.f.boxes ? <path d="M34 180l-12 -20M158 180l14 -20" stroke="#c08a55" strokeWidth="8" /> : <rect x="34" y="214" width="124" height="10" fill="#d6c5a0" opacity="0.9" />}
        <rect x="52" y="146" width="92" height="9" fill="#d6c5a0" opacity="0.9" />
        <Label x={96} y={248} size={10} color="#78350f">おもいで</Label>
      </Hot>
      {/* 古いラジオ */}
      <rect x="196" y="188" width="104" height="8" fill="#451a03" />
      <rect x="204" y="196" width="8" height="60" fill="#451a03" /><rect x="284" y="196" width="8" height="60" fill="#451a03" />
      <Hot a={a} act="radio" label="ラジオ">
        <rect x="204" y="128" width="88" height="60" rx="10" fill="#92400e" stroke="#451a03" strokeWidth="2" />
        <rect x="212" y="138" width="44" height="40" rx="4" fill="#fde68a" opacity="0.8" />
        {[0, 1, 2, 3].map((i) => <line key={i} x1="214" x2="254" y1={144 + i * 9} y2={144 + i * 9} stroke="#92400e" strokeWidth="2" />)}
        <circle cx="274" cy="146" r="7" fill="#451a03" /><circle cx="274" cy="168" r="7" fill="#451a03" />
        {s.f.radio && <path d="M300 136q8 8 0 16M308 130q14 14 0 28" stroke="#fde68a" strokeWidth="2" fill="none" />}
      </Hot>
      {/* 木馬 */}
      <Hot a={a} act="horse" label="木馬">
        <Shadow cx={350} cy={262} rx={36} ry={5} o={0.35} />
        <path d="M316 258q34 14 68 0" stroke="#78350f" strokeWidth="5" fill="none" />
        <rect x="320" y="200" width="52" height="24" rx="10" fill="#dc2626" />
        <path d="M366 204l12 -28 10 4 -6 26z" fill="#dc2626" />
        <path d="M326 224l-4 34M366 224l4 34" stroke="#78350f" strokeWidth="4" />
        <circle cx="382" cy="182" r="2" fill="#fff" />
      </Hot>
      <Vignette id="at" />
    </g>
  );
}

function Trunk({ s, a }: DrawP) {
  const v = dials(s, "trunk", 4);
  return (
    <g>
      <Close id="att" c1="#2b1a0e" c2="#5b3b22" />
      <rect x="40" y="80" width="320" height="200" rx="10" fill="#7c2d12" stroke="#431407" strokeWidth="4" />
      {BANDS.map((b, i) => <rect key={b} x={58 + i * 78} y={s.f.trunk ? 80 : 50} width="26" height={s.f.trunk ? 200 : 230} fill={fill(b)} />)}
      {s.f.trunk ? (
        <g>
          <rect x="54" y="94" width="292" height="80" fill="#1c1917" />
          <path d="M40 80l30 -60h320l-30 60z" fill="#9a3412" stroke="#431407" strokeWidth="4" />
          {!s.f.gotShutterKey && (
            <Hot a={a} act="shutterKey" label="シャッターの鍵">
              <Area x={140} y={96} w={120} h={76} />
              <g transform="translate(150 92) scale(0.9)"><KeyIcon color="#e5e7eb" dark="#334155" tag="#f97316" /></g>
            </Hot>
          )}
        </g>
      ) : (
        <rect x="30" y="40" width="340" height="40" rx="8" fill="#9a3412" stroke="#431407" strokeWidth="4" />
      )}
      {!s.f.trunk && (
        <g>
          <rect x="96" y="150" width="208" height="100" rx="8" fill="#3f3f46" stroke="#18181b" strokeWidth="2" />
          {v.map((d, i) => (
            <Dial key={i} a={a} act="trunkDial" i={i} x={108 + i * 48} y={176} w={40} h={50} label={`${i + 1}けた目`}>
              <text x={128 + i * 48} y={211} textAnchor="middle" fontSize="28" fontWeight="700" fill="#0f172a" fontFamily="ui-monospace, monospace">{d}</text>
            </Dial>
          ))}
        </g>
      )}
    </g>
  );
}

function Radio({ s, a }: DrawP) {
  return (
    <g>
      <Close id="atr" c1="#2b1a0e" c2="#5b3b22" />
      {/* 表 */}
      <Hot a={a} act="radioOn" label="ラジオのスイッチ">
        <rect x="24" y="60" width="200" height="170" rx="20" fill="#92400e" stroke="#451a03" strokeWidth="4" />
        <rect x="40" y="80" width="110" height="130" rx="8" fill="#fde68a" opacity="0.85" />
        {Array.from({ length: 9 }, (_, i) => <line key={i} x1="44" x2="146" y1={90 + i * 14} y2={90 + i * 14} stroke="#92400e" strokeWidth="3" />)}
        <rect x="160" y="84" width="52" height="30" rx="4" fill="#fef3c7" />
        <line x1="186" y1="86" x2="186" y2="112" stroke="#dc2626" strokeWidth="2" />
        <circle cx="186" cy="150" r="16" fill="#451a03" stroke="#fbbf24" strokeWidth="2" />
        <circle cx="186" cy="196" r="16" fill="#451a03" stroke="#fbbf24" strokeWidth="2" />
        <line x1="186" y1="196" x2={s.f.radio ? 198 : 176} y2={s.f.radio ? 186 : 184} stroke="#fbbf24" strokeWidth="3" />
        {s.f.radio && <circle cx="206" cy="72" r="5" fill="#f97316" />}
      </Hot>
      <Label x={124} y={252} size={11} color="#fde68a">表</Label>
      {/* 裏ぶた */}
      <Hot a={a} act="radioBack" label="ラジオの裏ぶた">
        <rect x="246" y="60" width="130" height="170" rx="10" fill={s.f.radioOpen ? "#1c1917" : "#a16207"} stroke="#451a03" strokeWidth="4" />
        {s.f.radioOpen ? (
          <g>
            {[0, 1, 2].map((i) => <g key={i}><rect x={262 + i * 34} y="84" width="20" height="40" rx="10" fill="#d4d4d8" opacity="0.7" /><rect x={260 + i * 34} y="122" width="24" height="10" fill="#57534e" /></g>)}
            {!s.f.gotFuse && <g transform="translate(280 152) rotate(-90 12 30) scale(0.6)"><FuseShape x={0} y={0} ok /><rect x="-4" y="36" width="32" height="24" fill="#fef3c7" opacity="0.9" /></g>}
          </g>
        ) : (
          <g>
            {[[258, 72], [364, 72], [258, 218], [364, 218]].map(([x, y]) => <g key={`${x}${y}`}><circle cx={x} cy={y} r="5" fill="#d4d4d8" stroke="#52525b" /><path d={`M${x - 3} ${y}h6M${x} ${y - 3}v6`} stroke="#52525b" strokeWidth="1.5" /></g>)}
            {Array.from({ length: 6 }, (_, i) => <rect key={i} x="270" y={90 + i * 20} width="82" height="6" rx="3" fill="#78350f" />)}
          </g>
        )}
      </Hot>
      <Label x={311} y={252} size={11} color="#fde68a">裏ぶた</Label>
    </g>
  );
}

export const atticArt: Art = {
  views: {
    shutter: Shutter, bench: Bench, car: Car, rack: Rack,
    fusebox: FuseBox, panel: Panel, benchZoom: BenchZoom, carIn: CarIn, cans: Cans,
    attic1: Attic1, attic2: Attic2, trunk: Trunk, radio: Radio,
  },
  items: {
    hook: (
      <g>
        <line x1="20" y1="90" x2="74" y2="20" stroke="#ca8a04" strokeWidth="8" strokeLinecap="round" />
        <path d="M74 20q10 -14 20 -4q6 8 -4 12" stroke="#64748b" strokeWidth="6" fill="none" strokeLinecap="round" />
      </g>
    ),
    cutter: (
      <g transform="rotate(-35 50 50)">
        <rect x="16" y="40" width="58" height="20" rx="5" fill="#facc15" stroke="#a16207" strokeWidth="3" />
        <path d="M74 44h18l-6 12h-12z" fill="#d4d4d8" stroke="#52525b" strokeWidth="2" />
        <rect x="30" y="36" width="14" height="6" rx="2" fill="#a16207" />
      </g>
    ),
    carKey: (
      <g>
        <rect x="10" y="30" width="40" height="40" rx="12" fill="#1c1917" />
        <circle cx="30" cy="50" r="6" fill="#57534e" />
        <rect x="50" y="44" width="40" height="12" fill="#d4d4d8" stroke="#52525b" strokeWidth="2" />
        <path d="M60 56v8h6v-8M74 56v6h5v-6" fill="#d4d4d8" stroke="#52525b" strokeWidth="2" />
      </g>
    ),
    driver: (
      <g transform="rotate(-40 50 50)">
        <rect x="10" y="40" width="40" height="20" rx="8" fill="#dc2626" stroke="#7f1d1d" strokeWidth="3" />
        <rect x="50" y="46" width="34" height="8" fill="#a1a1aa" stroke="#52525b" strokeWidth="2" />
        <path d="M84 44l8 6 -8 6z" fill="#a1a1aa" stroke="#52525b" strokeWidth="2" />
      </g>
    ),
    rag: <path d="M14 40q20 -20 40 -6t34 -10q6 30 -6 50q-30 10 -56 -2q-14 -14 -12 -32z" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="3" />,
    fuse: <g transform="rotate(-90 50 50) translate(38 0)"><FuseShape x={0} y={0} ok /></g>,
    shutterKey: <KeyIcon color="#e5e7eb" dark="#334155" tag="#f97316" />,
  },
};
