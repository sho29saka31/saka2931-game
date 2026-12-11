import { dials } from "../core";
import { Area, Close, Dial, Hot, KeyIcon, Label, Room, Shadow, Vignette, type Art, type DrawP } from "../parts";
import { COLORS, SUITS } from "./normal";

const KITCHEN = { wall: "#dfe9e4", wall2: "#f4f8f6", floor: "#9ca3af", floor2: "#cbd5e1" };
const DINING = { wall: "#eadfcf", wall2: "#f8f2e8", floor: "#8b5e3c", floor2: "#b98557" };

/** キッチンの壁のタイル */
const Tiles = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} fill="#f8fafc" />
    {Array.from({ length: Math.ceil(h / 14) }, (_, i) => <line key={`h${i}`} x1={x} x2={x + w} y1={y + i * 14} y2={y + i * 14} stroke="#cbd5e1" strokeWidth="1" />)}
    {Array.from({ length: Math.ceil(w / 20) }, (_, i) => <line key={`v${i}`} y1={y} y2={y + h} x1={x + i * 20} x2={x + i * 20} stroke="#cbd5e1" strokeWidth="1" />)}
  </g>
);

const Ice = ({ x, y, s = 1, withKey = true }: { x: number; y: number; s?: number; withKey?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="0" y="0" width="60" height="46" rx="6" fill="#bae6fd" stroke="#7dd3fc" strokeWidth="2" opacity="0.95" />
    {withKey && <g transform="translate(4 -4) scale(0.52)" opacity="0.75"><KeyIcon color="#d6b25e" dark="#8a6a1c" /></g>}
    <path d="M6 6l14 0M8 12l6 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
    <rect x="0" y="0" width="60" height="46" rx="6" fill="#e0f2fe" opacity="0.35" />
  </g>
);

function K1({ s, a }: DrawP) {
  return (
    <g>
      <Room id="nk" {...KITCHEN} plank={false} />
      {Array.from({ length: 10 }, (_, i) => <line key={i} x1={0} x2={400} y1={215 + i * 10} y2={215 + i * 10} stroke="#fff" strokeOpacity="0.25" />)}
      <Tiles x={160} y={70} w={220} h={70} />
      {/* 冷蔵庫 */}
      <Shadow cx={92} cy={216} rx={58} ry={5} />
      <Hot a={a} act="fridge" label="冷蔵庫">
        <rect x="38" y="30" width="108" height="184" rx="8" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
        <rect x="38" y="30" width="18" height="184" rx="8" fill="#fff" opacity="0.4" />
        <line x1="38" y1="140" x2="146" y2="140" stroke="#94a3b8" strokeWidth="2" />
        <rect x="132" y="60" width="6" height="56" rx="3" fill="#94a3b8" />
        <rect x="132" y="152" width="6" height="40" rx="3" fill="#94a3b8" />
      </Hot>
      <Hot a={a} act="recipe" label="冷蔵庫に貼ってあるレシピ">
        <rect x="62" y="56" width="50" height="62" fill="#fffbeb" stroke="#d6d3d1" transform="rotate(-4 87 87)" />
        <circle cx="86" cy="56" r="5" fill="#ef4444" />
        {[72, 80, 88, 96, 104].map((y) => <line key={y} x1="68" x2="104" y1={y} y2={y - 2} stroke="#a8a29e" strokeWidth="2" />)}
      </Hot>
      {/* 流し台 */}
      <Shadow cx={270} cy={216} rx={110} ry={5} />
      <rect x="160" y="140" width="220" height="74" fill="#f1f5f9" stroke="#cbd5e1" />
      <rect x="156" y="134" width="228" height="10" rx="2" fill="#94a3b8" />
      <Hot a={a} act="sink" label="流し">
        <rect x="236" y="134" width="96" height="8" rx="2" fill="#475569" />
        <path d="M282 134v-30q0-10 12-10h10" stroke="#64748b" strokeWidth="6" fill="none" strokeLinecap="round" />
        <circle cx="268" cy="126" r="5" fill="#dc2626" /><circle cx="296" cy="126" r="5" fill="#2563eb" />
        {s.f.iceInSink && !s.f.melted && <rect x="270" y="126" width="20" height="10" rx="2" fill="#bae6fd" />}
      </Hot>
      <rect x="166" y="150" width="60" height="58" rx="2" fill="#e2e8f0" stroke="#cbd5e1" />
      <rect x="216" y="168" width="4" height="18" rx="2" fill="#94a3b8" />
      <Hot a={a} act="under" label="流しの下の戸棚">
        {s.f.under ? (
          <g>
            <rect x="236" y="150" width="96" height="58" fill="#334155" />
            <rect x="244" y="176" width="14" height="28" rx="3" fill="#22c55e" />
            <rect x="262" y="190" width="22" height="12" rx="3" fill="#facc15" />
            {!s.f.gotDriver && <g><rect x="292" y="196" width="26" height="6" rx="2" fill="#dc2626" /><rect x="316" y="198" width="14" height="2" fill="#d4d4d8" /></g>}
            <path d="M236 150l-14 6v56l14-4z" fill="#e2e8f0" stroke="#cbd5e1" />
            <path d="M332 150l14 6v56l-14-4z" fill="#e2e8f0" stroke="#cbd5e1" />
          </g>
        ) : (
          <g>
            <rect x="236" y="150" width="47" height="58" rx="2" fill="#e2e8f0" stroke="#cbd5e1" />
            <rect x="285" y="150" width="47" height="58" rx="2" fill="#e2e8f0" stroke="#cbd5e1" />
            <rect x="276" y="168" width="4" height="18" rx="2" fill="#94a3b8" /><rect x="288" y="168" width="4" height="18" rx="2" fill="#94a3b8" />
            <circle cx="284" cy="196" r="3" fill="#a16207" />
          </g>
        )}
      </Hot>
      <rect x="342" y="150" width="34" height="58" rx="2" fill="#e2e8f0" stroke="#cbd5e1" />
      <Vignette id="nk" />
    </g>
  );
}

function Fridge({ s, a }: DrawP) {
  return (
    <g>
      <Close id="nf" c1="#94a3b8" c2="#e2e8f0" />
      <rect x="60" y="10" width="280" height="290" rx="10" fill="#f8fafc" stroke="#94a3b8" strokeWidth="3" />
      <rect x="74" y="22" width="252" height="160" rx="4" fill="#e0f2fe" />
      <rect x="74" y="22" width="252" height="160" rx="4" fill="#fff" opacity="0.5" />
      {[78, 132].map((y) => <rect key={y} x="74" y={y} width="252" height="4" fill="#bae6fd" />)}
      <Hot a={a} act="milk" label="牛乳と卵">
        <path d="M100 78v-36l10-10h22l10 10v36z" fill="#fff" stroke="#94a3b8" />
        <rect x="104" y="50" width="34" height="16" fill="#3b82f6" />
        <rect x="170" y="112" width="80" height="20" rx="4" fill="#e7e5e4" />
        {[180, 196, 212, 228].map((x) => <ellipse key={x} cx={x + 6} cy="110" rx="7" ry="9" fill="#fef3c7" stroke="#d6d3d1" />)}
        <rect x="262" y="44" width="40" height="34" rx="4" fill="#fca5a5" />
      </Hot>
      <Hot a={a} act="freezer" label="冷凍庫">
        {s.f.freezer ? (
          <g>
            <rect x="74" y="196" width="252" height="96" rx="4" fill="#cbd5e1" />
            <path d="M74 206h252l14 78H60z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
            <rect x="96" y="220" width="40" height="30" rx="3" fill="#a5b4fc" opacity="0.7" />
            <rect x="260" y="222" width="46" height="34" rx="3" fill="#fde68a" opacity="0.7" />
            {!s.f.gotIce && <Ice x={168} y={214} s={1.1} />}
            {Array.from({ length: 6 }, (_, i) => <circle key={i} cx={90 + i * 44} cy={274} r="2" fill="#fff" />)}
          </g>
        ) : (
          <g>
            <rect x="74" y="196" width="252" height="96" rx="4" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="2" />
            <rect x="160" y="206" width="80" height="8" rx="4" fill="#94a3b8" />
            <Label x={200} y={250} size={13} color="#64748b">冷凍庫</Label>
          </g>
        )}
      </Hot>
    </g>
  );
}

const Veg = ({ kind, x, y }: { kind: string; x: number; y: number }) => {
  const st = { fill: "none", stroke: "#57534e", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <g transform={`translate(${x} ${y})`}>
      {kind === "carrot" && <g><path d="M4 4l22 22q4 2 2-4L8 2" {...st} /><path d="M4 4l-4-6M4 4l-6-2M4 4l-2-7" {...st} /></g>}
      {kind === "spinach" && <g><path d="M14 26V8" {...st} /><path d="M14 10q-14-6-8 10M14 10q14-6 8 10M14 16q-10 2-6 10" {...st} /></g>}
      {kind === "eggplant" && <g><path d="M6 6q-6 10 4 18t14-6Q20 4 6 6z" {...st} /><path d="M6 6l-4-4M6 6q4-4 8 0" {...st} /></g>}
      {kind === "corn" && <g><path d="M14 2q8 10 0 26q-8-16 0-26z" {...st} /><path d="M10 10h8M9 16h10M10 22h8" {...st} /><path d="M14 28q-10-4-10-14M14 28q10-4 10-14" {...st} /></g>}
    </g>
  );
};

function Recipe(_: DrawP) {
  const rows = [["1", "にんじん", "carrot"], ["2", "ほうれんそう", "spinach"], ["3", "なす", "eggplant"], ["4", "とうもろこし", "corn"]];
  return (
    <g>
      <Close id="nr" c1="#94a3b8" c2="#e2e8f0" />
      <g aria-label="レシピ">
        <g transform="rotate(-2 200 150)">
          <rect x="96" y="22" width="208" height="262" fill="#fffbeb" stroke="#d6d3d1" />
          <circle cx="200" cy="22" r="10" fill="#ef4444" /><circle cx="197" cy="19" r="3" fill="#fff" opacity="0.6" />
          <Label x={200} y={62} size={20} color="#44403c" weight={800}>野菜スープ</Label>
          <Label x={200} y={84} size={11} color="#78716c">具を入れる順番</Label>
          {rows.map(([n, name, k], i) => (
            <g key={n}>
              <text x="122" y={124 + i * 40} fontSize="16" fill="#44403c" fontWeight="700">{n}.</text>
              <text x="142" y={124 + i * 40} fontSize="16" fill="#44403c">{name}</text>
              <Veg kind={k} x={262} y={102 + i * 40} />
            </g>
          ))}
          <Label x={200} y={274} size={9} color="#a8a29e">弱火でコトコト20分</Label>
        </g>
      </g>
    </g>
  );
}

function Sink({ s, a }: DrawP) {
  return (
    <g>
      <Tiles x={0} y={0} w={400} h={150} />
      <rect x="0" y="150" width="400" height="150" fill="#94a3b8" />
      <rect x="0" y="146" width="400" height="10" fill="#64748b" />
      <Hot a={a} act="basin" label="流し">
        <rect x="70" y="170" width="260" height="120" rx="14" fill="#cbd5e1" stroke="#64748b" strokeWidth="3" />
        <rect x="82" y="180" width="236" height="104" rx="10" fill="#e2e8f0" />
        <circle cx="200" cy="258" r="10" fill="#94a3b8" stroke="#64748b" />
        {s.f.iceInSink && !s.f.melted && <Ice x={150} y={205} s={1.6} />}
        {s.f.melted && <ellipse cx="200" cy="250" rx="60" ry="14" fill="#7dd3fc" opacity="0.4" />}
      </Hot>
      <rect x="176" y="96" width="48" height="60" rx="6" fill="#64748b" />
      <path d="M200 100v-40q0-14 16-14h30q10 0 10 12v14" stroke="#94a3b8" strokeWidth="12" fill="none" strokeLinecap="round" />
      <Hot a={a} act="faucet" arg="hot" label="赤い蛇口(お湯)">
        <rect x="120" y="104" width="44" height="30" rx="8" fill="#dc2626" />
        <rect x="136" y="96" width="12" height="44" rx="4" fill="#ef4444" />
        <Label x={142} y={160} size={10} color="#7f1d1d">お湯</Label>
      </Hot>
      <Hot a={a} act="faucet" arg="cold" label="青い蛇口(水)">
        <rect x="236" y="104" width="44" height="30" rx="8" fill="#2563eb" />
        <rect x="252" y="96" width="12" height="44" rx="4" fill="#3b82f6" />
        <Label x={258} y={160} size={10} color="#1e3a8a">水</Label>
      </Hot>
    </g>
  );
}

function K2({ s, a }: DrawP) {
  const v = dials(s, "cup", 4);
  return (
    <g>
      <Room id="nk" {...KITCHEN} plank={false} />
      {Array.from({ length: 10 }, (_, i) => <line key={i} x1={0} x2={400} y1={215 + i * 10} y2={215 + i * 10} stroke="#fff" strokeOpacity="0.25" />)}
      <Tiles x={20} y={96} w={360} h={44} />
      <Shadow cx={200} cy={216} rx={185} ry={5} />
      <rect x="20" y="140" width="360" height="74" fill="#fafaf9" stroke="#d6d3d1" />
      <rect x="16" y="134" width="368" height="10" rx="2" fill="#78716c" />
      {[30, 90, 300].map((x) => <g key={x}><rect x={x} y="150" width="54" height="58" rx="2" fill="#f5f5f4" stroke="#d6d3d1" /><rect x={x + 22} y="156" width="10" height="4" rx="2" fill="#a8a29e" /></g>)}
      {/* コンロ */}
      <Hot a={a} act="stove" label="コンロ">
        <rect x="150" y="128" width="120" height="12" rx="2" fill="#1f2937" />
        <rect x="150" y="146" width="120" height="62" rx="2" fill="#374151" />
        <rect x="162" y="158" width="96" height="40" rx="3" fill="#111827" />
      </Hot>
      <Hot a={a} act="pan" label="フライパン">
        <ellipse cx="184" cy="128" rx="26" ry="6" fill="#111827" />
        <rect x="208" y="124" width="40" height="5" rx="2" fill="#78350f" />
      </Hot>
      <circle cx="244" cy="130" r="8" fill="none" stroke="#9ca3af" strokeWidth="2" />
      {/* 換気扇 */}
      <Hot a={a} act="vent" label="換気扇">
        <path d="M150 34h120l14 50H136z" fill="#d1d5db" stroke="#9ca3af" strokeWidth="2" />
        <rect x="170" y="14" width="80" height="22" fill="#e5e7eb" stroke="#9ca3af" />
        <rect x="140" y="80" width="140" height="8" rx="2" fill="#9ca3af" />
        {!s.f.vent && [178, 242].map((x) => <circle key={x} cx={x} cy="60" r="2.5" fill="#6b7280" />)}
        {s.f.vent && <rect x="176" y="46" width="68" height="28" rx="3" fill="#374151" />}
      </Hot>
      {/* 吊り戸棚 */}
      <Hot a={a} act="cupboard" label="吊り戸棚">
        <rect x="296" y="14" width="96" height="72" rx="2" fill={s.f.cup ? "#57534e" : "#fafaf9"} stroke="#d6d3d1" strokeWidth="2" />
        {s.f.cup
          ? <g><path d="M296 14l-12 6v62l12 4z" fill="#f5f5f4" stroke="#d6d3d1" /><rect x="304" y="50" width="80" height="3" fill="#a8a29e" /><rect x="312" y="34" width="14" height="16" rx="2" fill="#fef3c7" /></g>
          : <g><line x1="344" y1="16" x2="344" y2="84" stroke="#d6d3d1" strokeWidth="2" />{v.map((c, i) => <circle key={i} cx={314 + i * 20} cy="72" r="5" fill={COLORS[c].fill} stroke="#57534e" />)}</g>}
      </Hot>
      <rect x="8" y="14" width="96" height="72" rx="2" fill="#fafaf9" stroke="#d6d3d1" strokeWidth="2" />
      <line x1="56" y1="16" x2="56" y2="84" stroke="#d6d3d1" strokeWidth="2" />
      <Vignette id="nk" />
    </g>
  );
}

function Vent({ s, a }: DrawP) {
  return (
    <g>
      <Close id="nv" c1="#9ca3af" c2="#e5e7eb" />
      <Hot a={a} act="ventCover" label={s.f.vent ? "換気扇の奥" : "換気扇のカバー"}>
        <rect x="60" y="30" width="280" height="240" rx="10" fill="#d1d5db" stroke="#6b7280" strokeWidth="3" />
        {s.f.vent ? (
          <g>
            <rect x="80" y="50" width="240" height="200" rx="6" fill="#1f2937" />
            <circle cx="200" cy="150" r="80" fill="#111827" />
            {[0, 120, 240].map((r) => <path key={r} d="M200 150q20-60 70-40q-30 20-70 40z" fill="#4b5563" transform={`rotate(${r} 200 150)`} />)}
            <circle cx="200" cy="150" r="12" fill="#6b7280" />
            {!s.f.gotBlade && <g transform="translate(236 70) rotate(20) scale(0.8)"><Blade /></g>}
          </g>
        ) : (
          <g>
            <rect x="80" y="50" width="240" height="200" rx="6" fill="#e5e7eb" />
            {Array.from({ length: 14 }, (_, i) => <rect key={i} x="100" y={64 + i * 13} width="200" height="6" rx="3" fill="#9ca3af" />)}
            {[[84, 54], [316, 54], [84, 246], [316, 246]].map(([x, y]) => (
              <g key={`${x}${y}`}><circle cx={x} cy={y} r="7" fill="#6b7280" stroke="#374151" /><path d={`M${x - 4} ${y}h8M${x} ${y - 4}v8`} stroke="#1f2937" strokeWidth="1.6" /></g>
            ))}
          </g>
        )}
      </Hot>
    </g>
  );
}

function Cupboard({ s, a }: DrawP) {
  const v = dials(s, "cup", 4);
  return (
    <g>
      <Close id="nc" c1="#d6d3d1" c2="#fafaf9" />
      <rect x="40" y="10" width="320" height="250" rx="6" fill="#fafaf9" stroke="#a8a29e" strokeWidth="3" />
      {s.f.cup ? (
        <g>
          <rect x="52" y="22" width="296" height="226" fill="#57534e" />
          <rect x="52" y="132" width="296" height="6" fill="#a8a29e" />
          {[70, 110, 150].map((x) => <g key={x}><rect x={x} y="96" width="30" height="36" rx="4" fill="#fef3c7" /><path d={`M${x + 30} 104q10 0 10 10t-10 10`} stroke="#fef3c7" strokeWidth="4" fill="none" /></g>)}
          {[220, 270].map((x) => <ellipse key={x} cx={x + 20} cy="126" rx="26" ry="6" fill="#e7e5e4" />)}
          {!s.f.gotUV && (
            <Hot a={a} act="uv" label="ブラックライト">
              <Area x={150} y={170} w={120} h={70} />
              <g transform="translate(160 160) scale(0.9)"><UvLight /></g>
            </Hot>
          )}
        </g>
      ) : (
        <g>
          <line x1="200" y1="12" x2="200" y2="258" stroke="#d6d3d1" strokeWidth="3" />
          <rect x="70" y="62" width="260" height="168" rx="8" fill="#292524" />
          <Label x={200} y={82} size={12} color="#e7e5e4">スープの具を入れる順に</Label>
          {v.map((c, i) => (
            <Dial key={i} a={a} act="color" i={i} x={90 + i * 58} y={134} w={46} h={46} label={`${i + 1}番目の色`}>
              <circle cx={113 + i * 58} cy="157" r="16" fill={COLORS[c].fill} stroke="#1f2937" strokeWidth="2" />
            </Dial>
          ))}
        </g>
      )}
    </g>
  );
}

function D1({ s, a }: DrawP) {
  return (
    <g>
      <Room id="nd" {...DINING} />
      {/* ペンダントライト */}
      <line x1="200" y1="0" x2="200" y2="40" stroke="#44403c" strokeWidth="2" />
      <path d="M176 60q24-30 48 0z" fill="#44403c" /><ellipse cx="200" cy="60" rx="24" ry="4" fill="#fde68a" />
      {/* カレンダー */}
      <Hot a={a} act="calendar" label="カレンダー">
        <rect x="48" y="40" width="70" height="90" fill="#fff" stroke="#d6d3d1" strokeWidth="2" />
        <rect x="48" y="40" width="70" height="20" fill="#16a34a" />
        <Label x={83} y={55} size={11} color="#fff">6月</Label>
        {Array.from({ length: 30 }, (_, i) => <rect key={i} x={53 + (i % 7) * 9} y={66 + Math.floor(i / 7) * 12} width="6" height="6" fill={s.f.calUV ? "#a78bfa" : "#d6d3d1"} />)}
        <circle cx="83" cy="40" r="3" fill="#78716c" />
      </Hot>
      <Hot a={a} act="clock" label="時計">
        <circle cx="320" cy="70" r="24" fill="#fff" stroke="#78350f" strokeWidth="4" />
        <line x1="320" y1="70" x2="320" y2="54" stroke="#292524" strokeWidth="2" />
        <line x1="320" y1="70" x2="331" y2="70" stroke="#292524" strokeWidth="3" />
      </Hot>
      {/* 食卓 */}
      <Shadow cx={200} cy={250} rx={150} ry={12} o={0.2} />
      <Hot a={a} act="chair" label="椅子">
        {[100, 300].map((x) => <g key={x}><rect x={x - 20} y="120" width="40" height="70" rx="4" fill="#92400e" /><rect x={x - 24} y="184" width="48" height="10" rx="2" fill="#78350f" /><rect x={x - 20} y="194" width="6" height="46" fill="#78350f" /><rect x={x + 14} y="194" width="6" height="46" fill="#78350f" /></g>)}
      </Hot>
      <rect x="70" y="170" width="260" height="14" rx="3" fill="#a16207" />
      <rect x="70" y="170" width="260" height="4" rx="2" fill="#fff" opacity="0.2" />
      <rect x="90" y="184" width="10" height="66" fill="#854d0e" /><rect x="300" y="184" width="10" height="66" fill="#854d0e" />
      <rect x="120" y="164" width="160" height="6" fill="#fef3c7" opacity="0.8" />
      <Hot a={a} act="vase" label="花瓶">
        <path d="M188 170q-8-20 4-36h16q12 16 4 36z" fill="#38bdf8" stroke="#0369a1" />
        {[[-16, -36], [-6, -46], [8, -44], [18, -34]].map(([dx, dy], i) => (
          <g key={i}>
            <path d={`M200 136Q${200 + dx / 2} ${136 + dy / 2} ${200 + dx} ${136 + dy}`} stroke="#16a34a" strokeWidth="2" fill="none" />
            {Array.from({ length: 6 }, (_, j) => <circle key={j} cx={200 + dx + Math.cos(j) * 5} cy={136 + dy + Math.sin(j) * 5} r="3.2" fill="#facc15" />)}
            <circle cx={200 + dx} cy={136 + dy} r="2.6" fill="#a16207" />
          </g>
        ))}
      </Hot>
      <Vignette id="nd" />
    </g>
  );
}

function Calendar({ s, a }: DrawP) {
  const marks: Record<number, number> = { 3: 0, 8: 1, 6: 2, 1: 3 };
  const uv = !!s.f.calUV;
  return (
    <g>
      <Close id="ncal" c1={uv ? "#1e1b4b" : "#d6c7b0"} c2={uv ? "#3b0764" : "#f5efe6"} />
      <Hot a={a} act="calendarPage" label="カレンダー">
        <rect x="70" y="14" width="260" height="276" fill={uv ? "#ddd6fe" : "#fff"} stroke="#a8a29e" strokeWidth="2" />
        <rect x="70" y="14" width="260" height="52" fill="#16a34a" />
        <Label x={200} y={50} size={26} color="#fff" weight={800}>6月</Label>
        {["日", "月", "火", "水", "木", "金", "土"].map((d, i) => <Label key={d} x={92 + i * 36} y={86} size={11} color={i === 0 ? "#dc2626" : i === 6 ? "#2563eb" : "#57534e"}>{d}</Label>)}
        {Array.from({ length: 30 }, (_, i) => {
          const d = i + 1, col = (i + 1) % 7, row = Math.floor((i + 1) / 7);
          const x = 92 + col * 36, y = 116 + row * 36;
          const m = marks[d];
          return (
            <g key={d}>
              <text x={x} y={y} textAnchor="middle" fontSize="16" fill={col === 0 ? "#dc2626" : col === 6 ? "#2563eb" : "#44403c"}>{d}</text>
              {uv && m !== undefined && (
                <g>
                  <circle cx={x} cy={y - 6} r="15" fill="none" stroke="#a3e635" strokeWidth="2.5" opacity="0.9" />
                  <circle cx={x + 15} cy={y - 20} r="10" fill="#365314" />
                  <text x={x + 15} y={y - 14} textAnchor="middle" fontSize="16" fill="#d9f99d" fontWeight="700">{SUITS[m]}</text>
                </g>
              )}
            </g>
          );
        })}
      </Hot>
      {uv && <rect width="400" height="300" fill="#7c3aed" opacity="0.12" pointerEvents="none" />}
    </g>
  );
}

function D2({ s, a }: DrawP) {
  return (
    <g>
      <Room id="nd" {...DINING} />
      {/* 出口 */}
      <rect x="52" y="34" width="116" height="174" fill="#f5f5f4" stroke="#d6d3d1" strokeWidth="2" />
      <Hot a={a} act="door" label="出口のドア">
        {s.f.door ? <rect x="60" y="42" width="100" height="166" fill="#fef9c3" /> : (
          <g>
            <rect x="60" y="42" width="100" height="166" fill="#334155" />
            {[60, 96, 132, 168].map((y) => <rect key={y} x="72" y={y} width="76" height="26" rx="2" fill="#3f4c63" />)}
            <rect x="138" y="118" width="10" height="34" rx="3" fill="#cbd5e1" />
            <path d="M143 130l-3 6h6z" fill="#0f172a" /><circle cx="143" cy="129" r="2.5" fill="#0f172a" />
          </g>
        )}
      </Hot>
      {/* 絵 */}
      <rect x="236" y="44" width="96" height="66" fill="#fef3c7" stroke="#78350f" strokeWidth="5" />
      <path d="M240 106l26-30 18 20 14-12 30 22z" fill="#84cc16" /><circle cx="306" cy="66" r="8" fill="#f97316" />
      {/* サイドボード */}
      <Shadow cx={284} cy={216} rx={84} ry={5} />
      <Hot a={a} act="side" label="サイドボード">
        <rect x="206" y="138" width="156" height="72" rx="3" fill="#78350f" />
        <rect x="206" y="138" width="156" height="6" fill="#fff" opacity="0.12" />
        <rect x="216" y="152" width="136" height="24" rx="2" fill={s.f.side ? "#451a03" : "#92400e"} stroke="#451a03" />
        {!s.f.side && SUITS.map((su, i) => <g key={su}><rect x={238 + i * 24} y="157" width="16" height="14" rx="2" fill="#fef3c7" /><Label x={246 + i * 24} y={168} size={9} color="#78350f">{su}</Label></g>)}
        <rect x="216" y="182" width="64" height="22" rx="2" fill="#92400e" /><rect x="288" y="182" width="64" height="22" rx="2" fill="#92400e" />
        <rect x="212" y="210" width="8" height="6" fill="#451a03" /><rect x="348" y="210" width="8" height="6" fill="#451a03" />
      </Hot>
      <path d="M270 138q-4-14 6-22h14q10 8 6 22z" fill="#a8a29e" />
      <Vignette id="nd" />
    </g>
  );
}

function Side({ s, a }: DrawP) {
  const v = dials(s, "side", 4);
  return (
    <g>
      <Close id="nsd" c1="#451a03" c2="#78350f" />
      <rect x="20" y="40" width="360" height="230" rx="6" fill="#92400e" stroke="#451a03" strokeWidth="3" />
      {s.f.side ? (
        <g>
          <rect x="40" y="60" width="320" height="80" fill="#451a03" />
          <path d="M40 140h320l20 100H20z" fill="#a16207" stroke="#451a03" strokeWidth="2" />
          <path d="M56 150h288l14 80H42z" fill="#713f12" />
          {!s.f.gotGrip && (
            <Hot a={a} act="grip" label="鍵の持ち手">
              <Area x={150} y={160} w={100} h={60} />
              <g transform="translate(160 150) scale(0.9)"><Grip /></g>
            </Hot>
          )}
        </g>
      ) : (
        <g>
          <rect x="52" y="76" width="296" height="176" rx="6" fill="#78350f" stroke="#451a03" />
          {v.map((d, i) => (
            <g key={i}>
              <text x={98 + i * 68} y={110} textAnchor="middle" fontSize="20" fill="#fef3c7">{SUITS[i]}</text>
              <Dial a={a} act="sideDial" i={i} x={76 + i * 68} y={154} w={44} h={46} label={`${SUITS[i]}のダイヤル`}>
                <text x={98 + i * 68} y={186} textAnchor="middle" fontSize="26" fontWeight="700" fill="#0f172a" fontFamily="ui-monospace, monospace">{d}</text>
              </Dial>
            </g>
          ))}
        </g>
      )}
    </g>
  );
}

const Blade = () => (
  <g>
    <rect x="10" y="42" width="56" height="14" rx="2" fill="#a8a29e" stroke="#57534e" strokeWidth="3" />
    <path d="M30 56v12h7v-12M46 56v8h6v-8M58 56v14h6v-14" fill="#a8a29e" stroke="#57534e" strokeWidth="3" strokeLinejoin="round" />
    <rect x="66" y="40" width="20" height="18" rx="3" fill="#78716c" stroke="#57534e" strokeWidth="3" />
  </g>
);
const Grip = () => (
  <g>
    <path d="M50 20a28 28 0 1 1 0 56a28 28 0 1 1 0-56z" fill="#b45309" stroke="#78350f" strokeWidth="4" />
    <circle cx="50" cy="48" r="11" fill="#fef3c7" stroke="#78350f" strokeWidth="3" />
    <rect x="76" y="40" width="20" height="16" rx="2" fill="#451a03" stroke="#78350f" strokeWidth="3" />
  </g>
);
const UvLight = () => (
  <g>
    <rect x="16" y="40" width="58" height="22" rx="6" fill="#312e81" />
    <path d="M74 36h12v30H74z" fill="#4338ca" />
    <path d="M86 38l12-8v42l-12-8z" fill="#c4b5fd" opacity="0.9" />
    <rect x="30" y="46" width="10" height="10" rx="2" fill="#a78bfa" />
  </g>
);

export const normalArt: Art = {
  views: {
    k1: K1, k2: K2, d1: D1, d2: D2,
    fridge: Fridge, recipe: Recipe, sink: Sink, vent: Vent, cupboard: Cupboard, calendar: Calendar, side: Side,
  },
  items: {
    iceKey: <Ice x={14} y={22} s={1.2} />,
    smallKey: <KeyIcon color="#d6b25e" dark="#8a6a1c" />,
    driver: (
      <g transform="rotate(-40 50 50)">
        <rect x="36" y="8" width="28" height="40" rx="8" fill="#dc2626" />
        <rect x="40" y="12" width="6" height="32" rx="3" fill="#fff" opacity="0.3" />
        <rect x="46" y="48" width="8" height="40" fill="#d4d4d8" stroke="#71717a" />
        <path d="M46 88h8l-4 6z" fill="#71717a" />
      </g>
    ),
    blade: <Blade />,
    uv: <UvLight />,
    grip: <Grip />,
    exitKey: (
      <g>
        <path d="M30 22a26 26 0 1 1 0 52a26 26 0 1 1 0-52z" fill="#b45309" stroke="#78350f" strokeWidth="4" />
        <circle cx="30" cy="48" r="10" fill="#fef3c7" stroke="#78350f" strokeWidth="3" />
        <rect x="54" y="41" width="38" height="13" rx="2" fill="#a8a29e" stroke="#57534e" strokeWidth="3" />
        <path d="M68 54v10h6v-10M82 54v13h6v-13" fill="#a8a29e" stroke="#57534e" strokeWidth="3" />
      </g>
    ),
  },
};
