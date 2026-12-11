import type { ReactNode } from "react";
import { dials, type State } from "../core";
import { Area, Close, Dial, Hot, KeyIcon, Label, Shadow, type A, type Art, type DrawP } from "../parts";
import { CUPS, SIDES, shadeVisible } from "./washitsu";

// ---- 絵がら(掛け軸・行灯・寄木の箱・湯のみで使う)
type PicK = "moon" | "snow" | "flower" | "bird" | "momiji" | "wave";
function Pic({ k, x, y, r = 14, ink }: { k: PicK; x: number; y: number; r?: number; ink?: string }) {
  const t = `translate(${x} ${y}) scale(${r / 14})`;
  switch (k) {
    case "moon":
      return <g transform={t}><circle r="12" fill={ink ?? "#fde047"} stroke={ink ? "none" : "#ca8a04"} strokeWidth="1.5" /><circle cx="-4" cy="-3" r="2.5" fill="#000" opacity="0.08" /><circle cx="4" cy="4" r="2" fill="#000" opacity="0.08" /></g>;
    case "snow":
      return (
        <g transform={t} stroke={ink ?? "#38bdf8"} strokeWidth="2" strokeLinecap="round">
          {[0, 60, 120].map((d) => <g key={d} transform={`rotate(${d})`}><line x1="0" y1="-13" x2="0" y2="13" /><path d="M-4 -9l4 3 4 -3M-4 9l4 -3 4 3" fill="none" /></g>)}
        </g>
      );
    case "flower":
      return (
        <g transform={t}>
          {[0, 72, 144, 216, 288].map((d) => <ellipse key={d} cx="0" cy="-7" rx="5" ry="7" fill={ink ?? "#f9a8d4"} stroke={ink ? "none" : "#db2777"} strokeWidth="1" transform={`rotate(${d})`} />)}
          <circle r="3" fill={ink ? "#fff" : "#facc15"} opacity={ink ? 0.3 : 1} />
        </g>
      );
    case "bird":
      return (
        <g transform={t}>
          <ellipse cx="0" cy="2" rx="10" ry="7" fill={ink ?? "#84cc16"} />
          <circle cx="7" cy="-4" r="5" fill={ink ?? "#84cc16"} />
          <path d="M11 -5l6 1 -6 2z" fill={ink ?? "#78350f"} />
          <path d="M-9 2l-8 -4 2 7z" fill={ink ?? "#65a30d"} />
          <path d="M-4 0q4 -6 10 0" stroke={ink ? "#fff" : "#3f6212"} strokeWidth="1.5" fill="none" opacity={ink ? 0.3 : 1} />
          {!ink && <circle cx="8" cy="-5" r="1.2" fill="#1c1917" />}
        </g>
      );
    case "momiji":
      return (
        <g transform={t}>
          <path d="M0 -13l3 7 6 -6 -1 8 8 -1 -6 6 6 3 -9 1 1 7 -6 -4 -2 6 -2 -6 -6 4 1 -7 -9 -1 6 -3 -6 -6 8 1 -1 -8 6 6z" fill={ink ?? "#dc2626"} stroke={ink ? "none" : "#7f1d1d"} strokeWidth="0.8" />
          <line x1="0" y1="6" x2="1" y2="14" stroke={ink ?? "#7f1d1d"} strokeWidth="1.5" />
        </g>
      );
    case "wave":
      return (
        <g transform={t} fill="none" stroke={ink ?? "#2563eb"} strokeWidth="2.4" strokeLinecap="round">
          <path d="M-14 6q7 -12 14 0t14 0" />
          <path d="M-14 0q4 -14 12 -8q-6 0 -4 6" />
          <path d="M-14 12q7 -8 14 0t14 0" opacity="0.6" />
        </g>
      );
  }
}

// ---- 部屋
function Tatami() {
  return (
    <g>
      <defs>
        <linearGradient id="ws-w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f2e8d0" /><stop offset="1" stopColor="#e3d3ae" /></linearGradient>
        <linearGradient id="ws-f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d6d08f" /><stop offset="1" stopColor="#b9b46a" /></linearGradient>
        <radialGradient id="ws-v" cx="0.5" cy="0.45" r="0.75"><stop offset="0.55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.3" /></radialGradient>
      </defs>
      <rect width="400" height="215" fill="url(#ws-w)" />
      {/* 長押(なげし)と柱 */}
      <rect y="24" width="400" height="9" fill="#a16207" />
      <rect y="24" width="400" height="2" fill="#fff" opacity="0.25" />
      <rect y="0" width="400" height="24" fill="#d9c79c" />
      {[0, 392].map((x) => <rect key={x} x={x} y="0" width="8" height="215" fill="#a16207" />)}
      <rect y="210" width="400" height="6" fill="#78350f" />
      <rect y="215" width="400" height="85" fill="url(#ws-f)" />
      {Array.from({ length: 40 }, (_, i) => <line key={i} x1="0" x2="400" y1={218 + i * 2.1} y2={218 + i * 2.1} stroke="#000" strokeOpacity="0.035" />)}
      {/* 畳のへり */}
      <path d="M0 252h400" stroke="#1f3d2b" strokeWidth="4" />
      <path d="M150 215l-30 37M150 252l-40 48M280 252l40 48" stroke="#1f3d2b" strokeWidth="4" />
    </g>
  );
}

/** 天井の電気と、そのひも(どの面にも見える) */
function Ceiling({ s, a }: DrawP) {
  return (
    <g>
      <line x1="200" y1="0" x2="200" y2="6" stroke="#57534e" strokeWidth="2" />
      <path d="M170 6h60l10 22h-80z" fill={s.f.dark ? "#a8a29e" : "#fefce8"} stroke="#78350f" strokeWidth="2" />
      {[180, 200, 220].map((x) => <line key={x} x1={x} y1="6" x2={x + (x - 200) * 0.3} y2="28" stroke="#78350f" strokeWidth="1" opacity="0.6" />)}
      <Hot a={a} act="cord" label="電気のひも">
        <line x1="214" y1="28" x2="214" y2="66" stroke="#44403c" strokeWidth="1.5" />
        <rect x="200" y="28" width="28" height="48" fill="#000" fillOpacity="0" />
        <ellipse cx="214" cy="70" rx="4" ry="6" fill="#dc2626" stroke="#7f1d1d" />
      </Hot>
    </g>
  );
}

/** 暗いときの覆い。行灯がついていれば、そのまわりを明るくする */
function Darkness({ s, glow }: { s: State; glow?: [number, number] }) {
  if (!s.f.dark) return null;
  const lit = !!s.f.andon && glow;
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="ws-dark" cx={lit ? glow[0] / 400 : 0.5} cy={lit ? glow[1] / 300 : 0.5} r="0.8">
          <stop offset="0" stopColor="#0b1020" stopOpacity={lit ? 0.15 : 0.62} />
          <stop offset={lit ? 0.35 : 1} stopColor="#0b1020" stopOpacity="0.62" />
          <stop offset="1" stopColor="#0b1020" stopOpacity="0.7" />
        </radialGradient>
      </defs>
      <rect width="400" height="300" fill="url(#ws-dark)" />
    </g>
  );
}

const Vig = () => <rect width="400" height="300" fill="url(#ws-v)" pointerEvents="none" />;

function AndonBody({ s, x, y, w, h, pics }: { s: State; x: number; y: number; w: number; h: number; pics?: boolean }) {
  const lit = !!s.f.bulbIn && !!s.f.andon;
  const show = pics && shadeVisible(s);
  const order: PicK[] = ["snow", "flower", "momiji", "wave"];
  return (
    <g>
      <rect x={x - 4} y={y + h} width={w + 8} height={h * 0.12} fill="#451a03" />
      {[x, x + w - w * 0.06].map((lx) => <rect key={lx} x={lx} y={y - h * 0.08} width={w * 0.06} height={h * 1.2} fill="#78350f" />)}
      <rect x={x} y={y} width={w} height={h} fill={lit ? "#fef3c7" : "#f5f5f4"} stroke="#78350f" strokeWidth="2" />
      {lit && <rect x={x} y={y} width={w} height={h} fill="#fbbf24" opacity="0.35" />}
      {Array.from({ length: 3 }, (_, i) => <line key={i} x1={x} x2={x + w} y1={y + ((i + 1) * h) / 4} y2={y + ((i + 1) * h) / 4} stroke="#78350f" strokeWidth="1" opacity="0.35" />)}
      {show && order.map((k, i) => <Pic key={k} k={k} x={x + w * (0.2 + i * 0.2)} y={y + h * 0.5} r={w * 0.062} ink="#92400e" />)}
      <rect x={x - 4} y={y - h * 0.14} width={w + 8} height={h * 0.08} fill="#451a03" />
    </g>
  );
}

function Shoji({ s, a }: DrawP) {
  return (
    <g>
      <Tatami />
      {/* 障子 */}
      <Hot a={a} act="shoji" label="障子">
        <rect x="84" y="33" width="232" height="177" fill="#78350f" />
        {[0, 1].map((p) => {
          const x0 = 90 + p * 112 + (s.f.shojiOpen && p === 1 ? -30 : 0);
          return (
            <g key={p}>
              <rect x={x0} y="38" width="108" height="168" fill="#fffbeb" stroke="#92400e" strokeWidth="3" />
              {[1, 2, 3].map((i) => <line key={`v${i}`} x1={x0 + i * 27} x2={x0 + i * 27} y1="38" y2="206" stroke="#a16207" strokeWidth="1.6" />)}
              {[1, 2, 3, 4, 5, 6].map((i) => <line key={`h${i}`} x1={x0} x2={x0 + 108} y1={38 + i * 24} y2={38 + i * 24} stroke="#a16207" strokeWidth="1.6" />)}
              <rect x={x0} y="182" width="108" height="24" fill="#a16207" opacity="0.5" />
            </g>
          );
        })}
        {s.f.shojiOpen && <rect x="292" y="38" width="20" height="168" fill="#57534e" />}
      </Hot>
      {/* 行灯 */}
      <Hot a={a} act="andon" label="行灯">
        <Shadow cx={350} cy={238} rx={26} ry={4} o={0.25} />
        <AndonBody s={s} x={330} y={150} w={40} h={70} pics />
      </Hot>
      {/* 座布団 */}
      <path d="M40 240h70l8 26h-86z" fill="#7c2d12" />
      <path d="M46 244h58l5 18h-68z" fill="#9a3412" />
      <Ceiling s={s} a={a} />
      <Darkness s={s} glow={[350, 185]} />
      <Vig />
    </g>
  );
}

function Engawa({ s, a }: DrawP) {
  return (
    <g>
      <rect width="400" height="300" fill="#57534e" />
      {/* 雨戸 */}
      <Hot a={a} act="amado" label="雨戸">
        <rect x="20" y="20" width="360" height="200" fill="#78716c" />
        {Array.from({ length: 4 }, (_, i) => (
          <g key={i}>
            <rect x={24 + i * 89} y="24" width="85" height="192" fill="#8a7a64" stroke="#44403c" strokeWidth="2" />
            {Array.from({ length: 8 }, (_, j) => <line key={j} x1={24 + i * 89} x2={109 + i * 89} y1={48 + j * 22} y2={48 + j * 22} stroke="#44403c" strokeWidth="1" opacity="0.5" />)}
          </g>
        ))}
      </Hot>
      <Hot a={a} act="garden" label="雨戸のすきま">
        <rect x="374" y="24" width="6" height="192" fill="#fde68a" opacity="0.9" />
        <Area x={366} y={24} w={18} h={192} />
      </Hot>
      {/* 南京錠 */}
      <Hot a={a} act="padlock" label="南京錠">
        <rect x="184" y="98" width="32" height="10" rx="2" fill="#a1a1aa" stroke="#3f3f46" />
        <path d={s.f.padlock ? "M190 104v-12q10 -14 20 0" : "M190 118v-14q10 -14 20 0v14"} fill="none" stroke="#a1a1aa" strokeWidth="4" />
        <rect x="184" y={s.f.padlock ? 124 : 118} width="32" height="30" rx="4" fill="#ca8a04" stroke="#713f12" strokeWidth="2" />
        {[0, 1, 2, 3].map((i) => <rect key={i} x={188 + i * 7} y={s.f.padlock ? 132 : 126} width="5" height="14" rx="1" fill="#fef3c7" />)}
        <Area x={170} y={84} w={60} h={80} />
      </Hot>
      {/* 縁側の板 */}
      <rect y="220" width="400" height="80" fill="#a16207" />
      {Array.from({ length: 8 }, (_, i) => <line key={i} x1="0" x2="400" y1={228 + i * 10} y2={228 + i * 10} stroke="#78350f" strokeWidth="1.5" />)}
      <rect y="220" width="400" height="5" fill="#fff" opacity="0.2" />
    </g>
  );
}

function Padlock({ s, a }: DrawP) {
  const v = dials(s, "lock", 4);
  return (
    <g>
      <Close id="wsp" c1="#44403c" c2="#78716c" />
      <path d={s.f.padlock ? "M140 120v-46q60 -70 120 0" : "M140 140v-56q60 -70 120 0v56"} fill="none" stroke="#a1a1aa" strokeWidth="18" strokeLinecap="round" />
      <rect x="90" y={s.f.padlock ? 130 : 122} width="220" height="150" rx="16" fill="#ca8a04" stroke="#713f12" strokeWidth="4" />
      <rect x="96" y={s.f.padlock ? 136 : 128} width="208" height="14" rx="6" fill="#fff" opacity="0.18" />
      {v.map((d, i) => (
        <Dial key={i} a={a} act="lockDial" i={i} x={108 + i * 48} y={182} w={40} h={50} label={`${i + 1}けた目`} done={!!s.f.padlock}>
          <text x={128 + i * 48} y={217} textAnchor="middle" fontSize="28" fontWeight="700" fill="#0f172a" fontFamily="ui-monospace, monospace">{d}</text>
        </Dial>
      ))}
    </g>
  );
}

function AndonZoom({ s, a }: DrawP) {
  const vis = shadeVisible(s);
  return (
    <g>
      <rect width="400" height="300" fill={s.f.dark ? "#1c1917" : "#e7dcc0"} />
      {vis && <circle cx="200" cy="150" r="180" fill="#fbbf24" opacity="0.18" />}
      <Hot a={a} act="shade" label="行灯の紙">
        <AndonBody s={s} x={110} y={60} w={180} h={170} pics />
      </Hot>
      {s.f.andon && (
        <Hot a={a} act="andonSwitch" label="行灯のスイッチ">
          <rect x="300" y="232" width="56" height="34" rx="6" fill="#292524" stroke="#a8a29e" />
          <Label x={328} y={254} size={12} color="#fef3c7">消す</Label>
        </Hot>
      )}
    </g>
  );
}

function Tokonoma({ s, a }: DrawP) {
  return (
    <g>
      <Tatami />
      {/* 床の間 */}
      <rect x="30" y="33" width="210" height="177" fill="#d6c69d" />
      <rect x="30" y="33" width="210" height="177" fill="#000" opacity="0.06" />
      <rect x="236" y="33" width="10" height="190" fill="#57534e" />
      <rect x="24" y="196" width="222" height="20" fill="#7c2d12" />
      <rect x="24" y="196" width="222" height="3" fill="#fff" opacity="0.25" />
      {/* 掛け軸 */}
      <Hot a={a} act="scroll" label="掛け軸">
        <line x1="92" y1="40" x2="98" y2="33" stroke="#44403c" /><line x1="104" y1="40" x2="98" y2="33" stroke="#44403c" />
        <rect x="78" y="40" width="40" height="140" fill="#a8a29e" />
        <rect x="83" y="50" width="30" height="118" fill="#fafaf9" />
        {(["moon", "snow", "flower", "bird"] as PicK[]).map((k, i) => <Pic key={k} k={k} x={98} y={64 + i * 28} r={8} />)}
        <rect x="74" y="178" width="48" height="5" rx="2" fill="#44403c" />
      </Hot>
      {/* 花びん */}
      <Hot a={a} act="vase" label="花びん">
        <Shadow cx={180} cy={196} rx={20} ry={3} o={0.25} />
        {[-24, -10, 6, 18].map((dx, i) => <path key={i} d={`M180 160q${dx * 0.5} -40 ${dx} -70`} stroke="#a3a3a3" strokeWidth="2" fill="none" />)}
        {[-24, -10, 6, 18].map((dx, i) => <path key={`h${i}`} d={`M${180 + dx} 90q4 10 -2 22`} stroke="#d6d3d1" strokeWidth="5" fill="none" strokeLinecap="round" />)}
        <path d="M168 160q-8 18 0 36h24q8 -18 0 -36z" fill="#1e3a8a" />
        <rect x="172" y="154" width="16" height="8" fill="#1e3a8a" />
      </Hot>
      {/* 違い棚 */}
      <rect x="252" y="33" width="140" height="177" fill="#e3d3ae" />
      <rect x="262" y="96" width="64" height="7" fill="#78350f" />
      <rect x="316" y="120" width="70" height="7" fill="#78350f" />
      <rect x="322" y="103" width="5" height="18" fill="#78350f" />
      <rect x="256" y="160" width="134" height="50" fill="#92400e" />
      {[0, 1].map((i) => <rect key={i} x={260 + i * 66} y="164" width="62" height="42" fill="#b45309" stroke="#78350f" />)}
      <Hot a={a} act="yosegi" label="寄木の箱">
        <rect x="334" y="100" width="40" height="20" fill="#d6b48a" stroke="#78350f" />
        {Array.from({ length: 5 }, (_, i) => <path key={i} d={`M${336 + i * 8} 104l4 4 -4 4 -4 -4z`} fill={i % 2 ? "#78350f" : "#fef3c7"} />)}
        {s.f.yosegi && <path d="M334 100l6 -10h40l-6 10z" fill="#d6b48a" stroke="#78350f" />}
      </Hot>
      <Ceiling s={s} a={a} />
      <Darkness s={s} />
      <Vig />
    </g>
  );
}

function Scroll({ a }: DrawP) {
  const ks: PicK[] = ["moon", "snow", "flower", "bird"];
  return (
    <g>
      <rect width="400" height="300" fill="#d6c69d" />
      <rect x="132" y="6" width="136" height="292" fill="#a8a29e" />
      <rect x="146" y="24" width="108" height="254" fill="#fafaf9" />
      <rect x="126" y="0" width="148" height="10" rx="4" fill="#44403c" />
      {ks.map((k, i) => (
        <Hot key={k} a={a} act="scrollPic" arg={k} label={["月", "雪", "花", "鳥"][i]}>
          <Area x={150} y={30 + i * 62} w={100} h={58} />
          <Pic k={k} x={200} y={60 + i * 62} r={22} />
        </Hot>
      ))}
      <rect x="196" y="270" width="10" height="10" fill="#dc2626" />
    </g>
  );
}

function Yosegi({ s, a }: DrawP) {
  const cx = 200, cy = 150, n = 96;
  const pos: Record<string, [number, number, number, number]> = {
    top: [cx - n / 2, cy - n / 2 - 64, n, 60],
    bottom: [cx - n / 2, cy + n / 2 + 4, n, 60],
    left: [cx - n / 2 - 64, cy - n / 2, 60, n],
    right: [cx + n / 2 + 4, cy - n / 2, 60, n],
  };
  const pic: Record<string, PicK> = { top: "flower", right: "wave", bottom: "momiji", left: "snow" };
  const pressed = String(s.f.seq ?? "").split(",").filter(Boolean);
  return (
    <g>
      <Close id="wsy" c1="#57534e" c2="#a8a29e" />
      {/* ふた */}
      <rect x={cx - n / 2} y={cy - n / 2} width={n} height={n} fill={s.f.yosegi ? "#451a03" : "#d6b48a"} stroke="#78350f" strokeWidth="3" />
      {!s.f.yosegi && Array.from({ length: 36 }, (_, i) => {
        const x = cx - n / 2 + (i % 6) * 16, y = cy - n / 2 + Math.floor(i / 6) * 16;
        return <path key={i} d={`M${x + 8} ${y}l8 8 -8 8 -8 -8z`} fill={(i + Math.floor(i / 6)) % 2 ? "#78350f" : "#fef3c7"} opacity="0.85" />;
      })}
      {s.f.yosegi && !s.f.gotCopper && (
        <Hot a={a} act="copperKey" label="銅の鍵">
          <Area x={cx - n / 2} y={cy - n / 2} w={n} h={n} />
          <g transform={`translate(${cx - 40} ${cy - 40}) scale(0.8)`}><KeyIcon color="#c2410c" dark="#7c2d12" /></g>
        </Hot>
      )}
      {SIDES.map((sd) => {
        const [x, y, w, h] = pos[sd.id];
        const on = pressed.includes(sd.id);
        return (
          <Hot key={sd.id} a={a} act="side" arg={sd.id} label={`${sd.pic}の面`} off={!!s.f.yosegi}>
            <rect x={x} y={y} width={w} height={h} rx="4" fill={on ? "#b08a5c" : "#c9a679"} stroke="#78350f" strokeWidth="3" />
            <rect x={x + 4} y={y + 4} width={w - 8} height={h - 8} rx="2" fill="none" stroke="#78350f" strokeWidth="1" opacity="0.5" />
            <Pic k={pic[sd.id]} x={x + w / 2} y={y + h / 2} r={18} ink={on ? "#57351a" : "#78350f"} />
          </Hot>
        );
      })}
    </g>
  );
}

function Oshiire({ s, a }: DrawP) {
  return (
    <g>
      <Tatami />
      <rect x="60" y="33" width="280" height="177" fill="#78350f" />
      {s.f.oshiire ? (
        <g>
          <rect x="66" y="38" width="268" height="168" fill="#44403c" />
          <rect x="66" y="118" width="268" height="8" fill="#a16207" />
          <Hot a={a} act="futon" label="布団">
            {[0, 1, 2].map((i) => <rect key={i} x={84 + i * 4} y={58 + i * 18} width={220 - i * 8} height="18" rx="6" fill={["#f9a8d4", "#bfdbfe", "#fef3c7"][i]} stroke="#57534e" />)}
          </Hot>
          <Hot a={a} act="chabako" label="茶箱">
            <rect x="196" y="142" width="96" height="62" fill="#d6b48a" stroke="#78350f" strokeWidth="2" />
            <rect x="196" y="142" width="96" height="10" fill="#fff" opacity="0.2" />
            {[196, 286].map((x) => <rect key={x} x={x} y="142" width="6" height="62" fill="#a16207" />)}
            {!s.f.chabako ? <rect x="236" y="164" width="16" height="16" rx="2" fill="#3f3f46" /> : <path d="M196 142l8 -16h96l-8 16z" fill="#e7c89a" stroke="#78350f" />}
          </Hot>
          <rect x="80" y="160" width="80" height="44" rx="4" fill="#a8a29e" />
          <Label x={120} y={186} size={10} color="#44403c">ざぶとん</Label>
        </g>
      ) : (
        <Hot a={a} act="oshiire" label="押入れのふすま">
          {[0, 1].map((p) => (
            <g key={p}>
              <rect x={66 + p * 134} y="38" width="134" height="168" fill="#f5efe0" stroke="#a16207" strokeWidth="3" />
              <path d={`M${80 + p * 134} 160q30 -40 60 -10t50 -20`} stroke="#86efac" strokeWidth="3" fill="none" opacity="0.7" />
              <circle cx={p ? 316 : 84} cy="124" r="6" fill="#a16207" />
            </g>
          ))}
          <path d="M80 90q20 -16 40 0" stroke="#94a3b8" strokeWidth="2" fill="none" />
          <path d="M260 70q16 -10 30 0" stroke="#94a3b8" strokeWidth="2" fill="none" />
        </Hot>
      )}
      <Ceiling s={s} a={a} />
      <Darkness s={s} />
      <Vig />
    </g>
  );
}

function Chabako({ s, a }: DrawP) {
  return (
    <g>
      <Close id="wsc" c1="#292524" c2="#57534e" />
      <rect x="70" y="90" width="260" height="180" fill="#d6b48a" stroke="#78350f" strokeWidth="4" />
      {[70, 310].map((x) => <rect key={x} x={x} y="90" width="20" height="180" fill="#a16207" />)}
      {s.f.chabako ? (
        <g>
          <rect x="90" y="100" width="220" height="160" fill="#451a03" />
          <path d="M70 90l30 -60h260l-30 60z" fill="#e7c89a" stroke="#78350f" strokeWidth="4" />
          {!s.f.gotBulb && (
            <Hot a={a} act="bulb" label="電球">
              <Area x={150} y={140} w={100} h={100} />
              <g transform="translate(150 140)"><BulbIcon /></g>
            </Hot>
          )}
        </g>
      ) : (
        <Hot a={a} act="chabakoLock" label="茶箱の南京錠">
          <path d="M180 150v-18q20 -24 40 0v18" fill="none" stroke="#a1a1aa" strokeWidth="7" />
          <rect x="170" y="146" width="60" height="54" rx="6" fill="#3f3f46" stroke="#18181b" strokeWidth="3" />
          <circle cx="200" cy="168" r="5" fill="#18181b" /><rect x="198" y="170" width="4" height="12" fill="#18181b" />
        </Hot>
      )}
    </g>
  );
}

const BulbIcon = () => (
  <g>
    <circle cx="50" cy="40" r="24" fill="#fef9c3" stroke="#a16207" strokeWidth="3" />
    <path d="M42 46q8 -12 16 0" stroke="#ca8a04" strokeWidth="2" fill="none" />
    <rect x="38" y="60" width="24" height="22" rx="3" fill="#a1a1aa" stroke="#52525b" strokeWidth="3" />
    {[66, 72, 78].map((y) => <line key={y} x1="38" x2="62" y1={y} y2={y} stroke="#52525b" strokeWidth="2" />)}
  </g>
);

function Chabudai({ s, a }: DrawP) {
  return (
    <g>
      <Tatami />
      {/* 茶だんす */}
      <Hot a={a} act="tansu" label="茶だんす">
        <Shadow cx={330} cy={216} rx={56} ry={5} />
        <rect x="276" y="92" width="108" height="122" fill="#7c2d12" stroke="#451a03" strokeWidth="2" />
        <rect x="282" y="100" width="96" height="50" fill={s.f.tansu ? "#3b0f05" : "#9a3412"} stroke="#451a03" />
        {!s.f.tansu && <><line x1="330" y1="100" x2="330" y2="150" stroke="#451a03" /><circle cx="330" cy="125" r="4" fill="#c2410c" stroke="#7c2d12" /></>}
        {s.f.tansu && !s.f.gotCup && <rect x="300" y="128" width="16" height="18" rx="3" fill="#f5f5f4" />}
        {[0, 1].map((i) => <rect key={i} x="282" y={158 + i * 26} width="96" height="22" fill="#9a3412" stroke="#451a03" />)}
        {[0, 1].map((i) => <rect key={`k${i}`} x="324" y={166 + i * 26} width="12" height="4" rx="2" fill="#fbbf24" />)}
      </Hot>
      {/* 火鉢 */}
      <Hot a={a} act="hibachi" label="火鉢">
        <Shadow cx={70} cy={240} rx={42} ry={6} o={0.25} />
        <path d="M30 186h80l-6 52h-68z" fill="#1e3a8a" stroke="#172554" strokeWidth="2" />
        <ellipse cx="70" cy="186" rx="40" ry="9" fill="#172554" />
        <ellipse cx="70" cy="188" rx="34" ry="6" fill={s.f.hibachi ? "#57534e" : "#e7e5e4"} />
        <path d="M44 210q26 -12 52 0" stroke="#bfdbfe" strokeWidth="2" fill="none" opacity="0.6" />
        <path d="M92 150l-10 38M98 152l-10 36" stroke="#78716c" strokeWidth="3" />
      </Hot>
      {/* ちゃぶ台 */}
      <Shadow cx={190} cy={252} rx={100} ry={8} o={0.25} />
      <rect x="120" y="210" width="10" height="40" fill="#451a03" /><rect x="250" y="210" width="10" height="40" fill="#451a03" />
      <ellipse cx="190" cy="214" rx="100" ry="10" fill="#451a03" />
      <ellipse cx="190" cy="208" rx="100" ry="24" fill="#7c2d12" />
      <ellipse cx="190" cy="206" rx="96" ry="21" fill="#9a3412" />
      <Hot a={a} act="teapot" label="急須">
        <ellipse cx="160" cy="196" rx="20" ry="16" fill="#3f6212" />
        <path d="M140 194l-14 -6" stroke="#3f6212" strokeWidth="5" strokeLinecap="round" />
        <rect x="154" y="176" width="12" height="6" rx="3" fill="#365314" />
        <path d="M150 182q10 -18 20 0" stroke="#78350f" strokeWidth="3" fill="none" />
      </Hot>
      <Hot a={a} act="cups" label="湯のみ">
        <Area x={186} y={186} w={80} h={30} />
        {[0, 1, 2, 3].map((i) => (i < 3 || s.f.cupPlaced) && (
          <g key={i}><path d={`M${196 + i * 18} 194h12l-2 16h-8z`} fill="#f5f5f4" stroke="#78716c" /><circle cx={202 + i * 18} cy="202" r="2.5" fill={["#fde047", "#38bdf8", "#f9a8d4", "#84cc16"][i]} /></g>
        ))}
      </Hot>
      <Ceiling s={s} a={a} />
      <Darkness s={s} />
      <Vig />
    </g>
  );
}

function Hibachi({ s, a }: DrawP) {
  return (
    <g>
      <Close id="wsh" c1="#8a8655" c2="#c9c58a" />
      <ellipse cx="200" cy="250" rx="150" ry="22" fill="#000" opacity="0.25" />
      <path d="M60 110h280l-24 140h-232z" fill="#1e3a8a" stroke="#172554" strokeWidth="4" />
      <path d="M90 180q110 -40 220 0" stroke="#bfdbfe" strokeWidth="4" fill="none" opacity="0.5" />
      <ellipse cx="200" cy="110" rx="140" ry="30" fill="#172554" />
      <Hot a={a} act="ash" label="灰">
        <ellipse cx="200" cy="114" rx="124" ry="22" fill={s.f.hibachi ? "#44403c" : "#e7e5e4"} />
        {!s.f.hibachi && Array.from({ length: 14 }, (_, i) => <circle key={i} cx={100 + ((i * 53) % 200)} cy={106 + ((i * 7) % 16)} r="5" fill="#d6d3d1" />)}
        {s.f.hibachi && <ellipse cx="200" cy="114" rx="60" ry="10" fill="#d6d3d1" opacity="0.4" />}
      </Hot>
      <path d="M300 30l-30 90M314 34l-30 88" stroke="#78716c" strokeWidth="6" strokeLinecap="round" />
    </g>
  );
}

function Cup({ x, y, id, flipped, a }: { x: number; y: number; id: string; flipped: boolean; a: A }) {
  const c = CUPS.find((q) => q.id === id)!;
  return (
    <Hot a={a} act="flip" arg={id} label={`${c.name}の湯のみ`}>
      <Shadow cx={x} cy={y + 42} rx={34} ry={6} o={0.3} />
      {flipped ? (
        <g>
          <path d={`M${x - 34} ${y + 40}l6 -70h56l6 70z`} fill="#f5f5f4" stroke="#78716c" strokeWidth="2" />
          <ellipse cx={x} cy={y - 30} rx="28" ry="8" fill="#e7e5e4" stroke="#78716c" strokeWidth="2" />
          <ellipse cx={x} cy={y - 30} rx="18" ry="5" fill="#d6d3d1" />
          <text x={x} y={y + 10} textAnchor="middle" fontSize="30" fontWeight="800" fill="#1c1917" fontFamily="Georgia, serif">{c.n}</text>
          <Label x={x} y={y + 30} size={10} color="#78716c">底</Label>
        </g>
      ) : (
        <g>
          <path d={`M${x - 28} ${y - 30}h56l-6 70h-44z`} fill="#f5f5f4" stroke="#78716c" strokeWidth="2" />
          <ellipse cx={x} cy={y - 30} rx="28" ry="7" fill="#a3e635" opacity="0.5" stroke="#78716c" strokeWidth="2" />
          <Pic k={id as PicK} x={x} y={y + 6} r={14} />
        </g>
      )}
    </Hot>
  );
}

function Cups({ s, a }: DrawP) {
  const xs = [80, 160, 240, 320];
  return (
    <g>
      <rect width="400" height="300" fill="#9a3412" />
      <rect width="400" height="300" fill="url(#wsk-g)" />
      <defs><radialGradient id="wsk-g" cx="0.5" cy="0.4" r="0.8"><stop offset="0" stopColor="#fff" stopOpacity="0.15" /><stop offset="1" stopColor="#000" stopOpacity="0.25" /></radialGradient></defs>
      {CUPS.map((c, i) => {
        if (c.id === "bird" && !s.f.cupPlaced) {
          return (
            <Hot key={c.id} a={a} act="place" label="あいている場所">
              <ellipse cx={xs[i]} cy={190} rx="34" ry="12" fill="#000" opacity="0.18" stroke="#fde68a" strokeDasharray="5 4" strokeWidth="2" />
              <Area x={xs[i] - 38} y={120} w={76} h={90} />
            </Hot>
          );
        }
        return <Cup key={c.id} x={xs[i]} y={150} id={c.id} flipped={!!s.f[`flip_${c.id}`]} a={a} />;
      })}
    </g>
  );
}

function Tansu({ s, a }: DrawP) {
  return (
    <g>
      <Close id="wst" c1="#292524" c2="#57534e" />
      <rect x="60" y="30" width="280" height="250" fill="#7c2d12" stroke="#451a03" strokeWidth="4" />
      {s.f.tansu ? (
        <g>
          <rect x="74" y="44" width="252" height="130" fill="#3b0f05" />
          <rect x="74" y="140" width="252" height="6" fill="#7c2d12" />
          {!s.f.gotCup && (
            <Hot a={a} act="cup" label="鳥の湯のみ">
              <Area x={110} y={70} w={80} h={72} />
              <path d="M124 84h52l-6 56h-40z" fill="#f5f5f4" stroke="#78716c" strokeWidth="2" />
              <Pic k="bird" x={150} y={112} r={14} />
            </Hot>
          )}
          <Hot a={a} act="tea" label="お茶の缶">
            <rect x="236" y="86" width="44" height="54" rx="4" fill="#15803d" stroke="#052e16" strokeWidth="2" />
            <rect x="236" y="86" width="44" height="10" fill="#052e16" />
            <Label x={258} y={124} size={14} color="#fef3c7" weight={800}>茶</Label>
          </Hot>
          <path d="M74 44l-30 10v130l30 -10z" fill="#9a3412" stroke="#451a03" />
        </g>
      ) : (
        <Hot a={a} act="tansuDoor" label="茶だんすのとびら">
          {[0, 1].map((i) => <rect key={i} x={74 + i * 126} y="44" width="126" height="130" fill="#9a3412" stroke="#451a03" strokeWidth="2" />)}
          {[0, 1].map((i) => <path key={`p${i}`} d={`M${90 + i * 126} 150q30 -50 60 -20t40 -40`} stroke="#fbbf24" strokeWidth="2" fill="none" opacity="0.5" />)}
          <rect x="188" y="94" width="24" height="34" rx="4" fill="#c2410c" stroke="#7c2d12" strokeWidth="2" />
          <circle cx="200" cy="106" r="4" fill="#1c1917" /><rect x="198" y="108" width="4" height="10" fill="#1c1917" />
        </Hot>
      )}
      {[0, 1].map((i) => <rect key={i} x="74" y={186 + i * 44} width="252" height="38" fill="#9a3412" stroke="#451a03" strokeWidth="2" />)}
      {[0, 1].map((i) => <rect key={`k${i}`} x="186" y={200 + i * 44} width="28" height="8" rx="4" fill="#fbbf24" />)}
    </g>
  );
}

const FanIcon = (): ReactNode => (
  <g>
    <path d="M50 86L10 40q40 -40 80 0z" fill="#fef3c7" stroke="#92400e" strokeWidth="3" />
    {[-36, -24, -12, 0, 12, 24, 36].map((d) => <line key={d} x1="50" y1="86" x2={50 + Math.sin((d * Math.PI) / 90) * 46} y2={86 - Math.cos((d * Math.PI) / 90) * 46} stroke="#92400e" strokeWidth="1.5" />)}
    <path d="M24 36q26 -20 52 0" stroke="#dc2626" strokeWidth="4" fill="none" />
    <circle cx="50" cy="86" r="4" fill="#451a03" />
  </g>
);

export const washitsuArt: Art = {
  views: {
    shoji: Shoji, tokonoma: Tokonoma, oshiire: Oshiire, chabudai: Chabudai,
    engawa: Engawa, padlock: Padlock, andon: AndonZoom, scroll: Scroll, yosegi: Yosegi,
    chabako: Chabako, hibachi: Hibachi, cups: Cups, tansu: Tansu,
  },
  items: {
    fan: <FanIcon />,
    smallKey: <KeyIcon color="#52525b" dark="#18181b" />,
    bulb: <BulbIcon />,
    copperKey: <KeyIcon color="#c2410c" dark="#7c2d12" />,
    cup: (
      <g>
        <path d="M24 22h52l-8 66h-36z" fill="#f5f5f4" stroke="#78716c" strokeWidth="3" />
        <ellipse cx="50" cy="22" rx="26" ry="6" fill="#e7e5e4" stroke="#78716c" strokeWidth="3" />
        <Pic k="bird" x={50} y={56} r={16} />
      </g>
    ),
  },
};
