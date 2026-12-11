// すなの大地の描画と進行。client.tsx から動的に読み込む。
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  CELL, HALF, MAT, MAT_NAME, MESAS, N, NT, OASIS, ORE, ORE_NAME, REGIONS, SIZE, SPAWN, TILE, VILLAGE, WATER, Terrain,
  baseHeight, canyonW, cellX, fbm, greenAt, mesaAt, mountW, oreAt, smoothstep,
} from "./terrain";
import {
  BAR_SIZE, BLOCKS, Blocks, FOOD, FREE_BAR, ITEM_NAME, RECIPES, holdable, type Held, SOIL, UPGRADES, blockOf, blockY, craft as craftItem, isBlockItem, isUpgrade, soilOf, takeSoil,
  type Block, type ItemId, type Stock, type Upgrade,
} from "./blocks";
import { WORLD_VERSION, chestLoot, worldBlocks } from "./world";
import { BODY, DROPS, Farm, KIND_NAME, Life, VILLAGERS, farmable, stockText, type Creature, type Crop, type LifeEvent } from "./life";
import { placeTreasures, type Treasure } from "./treasures";
import { STEPS, advance, decodeGuide, newGuide, type GuideState } from "./guide";
import { newPlayer, stepPlayer, type PlayerState, type Solids } from "./player";
import { Gfx, type GfxInfo } from "../components/gfx";
import type { Quality, QualityPref } from "../components/quality";
import { edges, readPad } from "../components/pad";

export type Mode = "dig" | "pile" | "place" | "break" | "chop" | "hit" | "plant" | "reap" | "eat" | null;
/** 冒険(体力・おなか・夜の敵あり)か、自由に建てる(材料が減らない)か */
export type Play = "survival" | "free";
export type Trade = { vi: number; name: string; offers: { give: string; get: string; ok: boolean }[] };
export type Hud = {
  started: boolean; found: number; total: number; time: number; clock: string; part: string;
  bag: number; cap: number; level: number; size: number; signal: number;
  /** 狙っているもの(地面の素材、ブロック、木) */
  aim: { what: string; depth: number } | null;
  toast: string | null; done: boolean; swimming: boolean; mode: Mode;
  foundIds: number[];
  slot: number; stock: Stock; fp: boolean; progress: number; ironShovel: boolean; bigBag: boolean; blocks: number;
  play: Play; hp: number; food: number; dead: boolean; nearFurnace: boolean; trade: Trade | null;
  ups: Upgrade[]; cave: boolean; night: boolean;
  /** 下の列(9マス) */
  bar: (Held | null)[];
  /** さっき手に入れたもの */
  picks: { item: ItemId; n: number }[];
  /** 「やること」の案内(dir は画面の正面から左回りの角度) */
  guide: { i: number; prog: string | null; dir: number | null; dist: number | null } | null;
};
/** dig は左クリック(掘る・こわす・木を切る)、pile は右クリック(盛る・置く) */
export type Input = { mx: number; mz: number; run: boolean; jump: boolean; dig: boolean; pile: boolean; sneak: boolean };
export type Save = {
  found: number[]; time: number; terrain?: string; pos?: [number, number];
  stock?: Stock; blocks?: string; chopped?: number[]; up?: { shovel?: boolean; bag?: boolean };
  play?: Play; hp?: number; food?: number; bed?: [number, number]; crops?: string; world?: number; ups?: Upgrade[]; day?: number;
  bar?: (string | null)[]; guide?: GuideState;
};
export type Handle = {
  input: Input;
  /** play ははじめからのときだけ使う */
  start: (save: Save | null, play?: Play) => void;
  /** いちばんおなかがふくれるものを食べる */
  eat: () => void;
  /** 集落の人と交換する(VILLAGERS の offers の番号) */
  trade: (i: number) => void;
  closeTrade: () => void;
  /** 倒れたあとで起きる */
  respawn: () => void;
  /** 選んでいるマスに持ち物の品を入れる */
  assign: (it: Held) => void;
  /** 「やること」をひとつ飛ばす */
  skipGuide: () => void;
  look: (dx: number, dy: number) => void;
  setSize: (i: number) => void;
  cycleSize: () => void;
  setSlot: (i: number) => void;
  cycleSlot: (d: number) => void;
  /** RECIPES の番号のものを作る。作れたら true */
  craft: (i: number) => boolean;
  toggleView: () => void;
  /** 一人称(true)か、うしろから(false)か */
  setView: (fp: boolean) => void;
  /** 視点の速さ(1 がふつう)と上下の反転 */
  setLook: (speed: number, invert: boolean) => void;
  /** 持ち物を開いている間は視点の固定を外す */
  menu: (open: boolean) => void;
  setMuted: (m: boolean) => void;
  setQuality: (q: QualityPref) => void;
  dispose: () => void;
};

export const SIZES = [0.7, 1.2, 1.9];
export const SIZE_NAME = ["小", "中", "大"];
const DAY = 720; // 1日12分(昼6分、夜6分)
const REACH = 6;
const PR = 0.32; // 主人公の太さ(ブロックとの当たり)
const CH = 32; // 地形の描画のかたまり(セル)
const NC = Math.ceil((N - 1) / CH);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** 画質ごとの砂粒の数と、風で舞う砂の量 */
const GRAINS: Record<Quality, { max: number; wind: number; flow: number }> = {
  low: { max: 1500, wind: 0, flow: 0.3 },
  mid: { max: 5000, wind: 12, flow: 0.6 },
  high: { max: 14000, wind: 45, flow: 1 },
  ultra: { max: 32000, wind: 120, flow: 1.6 },
};

// 素材の色(sRGB)
const MAT_COL = [0xcfa86c, 0xe4c690, 0x86583a, 0xb3653f, 0x8f877c].map((c) => new THREE.Color(c));
const WET = new THREE.Color(0x8a6a48);
const GRASS = new THREE.Color(0x7d9a46);
const ORE_COL = [new THREE.Color(0), new THREE.Color(0xb0643a), new THREE.Color(0xf4cf4a), new THREE.Color(0x8fe6f2)];

type Mood = { top: THREE.Color; hor: THREE.Color; light: THREE.Color; li: number; hemi: number; amb: THREE.Color };
const MOODS: [number, Mood][] = [
  [-0.35, { top: new THREE.Color("#030714"), hor: new THREE.Color("#121a34"), light: new THREE.Color("#7f9cff"), li: 0.4, hemi: 0.3, amb: new THREE.Color("#2a3462") }],
  [-0.05, { top: new THREE.Color("#1c1d48"), hor: new THREE.Color("#6a3e5e"), light: new THREE.Color("#a3a8ff"), li: 0.3, hemi: 0.42, amb: new THREE.Color("#4a3c68") }],
  [0.07, { top: new THREE.Color("#3b4a92"), hor: new THREE.Color("#ff9858"), light: new THREE.Color("#ffa866"), li: 1.7, hemi: 0.7, amb: new THREE.Color("#b47c70") }],
  [0.3, { top: new THREE.Color("#3a7ad0"), hor: new THREE.Color("#f2d9b0"), light: new THREE.Color("#fff0d6"), li: 2.9, hemi: 1.0, amb: new THREE.Color("#b8c8dc") }],
  [1, { top: new THREE.Color("#2c6cd0"), hor: new THREE.Color("#f6e2bf"), light: new THREE.Color("#fffaf0"), li: 3.2, hemi: 1.05, amb: new THREE.Color("#c2d2e6") }],
];
function moodAt(e: number): Mood {
  for (let i = 0; i < MOODS.length - 1; i++) {
    const [a, A] = MOODS[i], [b, B] = MOODS[i + 1];
    if (e <= b || i === MOODS.length - 2) {
      const t = clamp((e - a) / (b - a), 0, 1);
      return {
        top: A.top.clone().lerp(B.top, t), hor: A.hor.clone().lerp(B.hor, t), light: A.light.clone().lerp(B.light, t),
        li: lerp(A.li, B.li, t), hemi: lerp(A.hemi, B.hemi, t), amb: A.amb.clone().lerp(B.amb, t),
      };
    }
  }
  return MOODS[MOODS.length - 1][1];
}

function glowTex(inner: string, outer: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.3, outer); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 砂の粒の模様(R: 細かい粒、G: 大きなむら) */
function grainTex(aniso: number) {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const img = g.createImageData(S, S);
  const r = rng(7);
  const fine = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) fine[i] = r();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // 粒をすこしにじませる(タイルの継ぎ目が出ないように端は折り返す)
    const at = (xx: number, yy: number) => fine[((yy + S) % S) * S + ((xx + S) % S)];
    const f = at(x, y) * 0.5 + (at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1)) * 0.125;
    const big = fbm((x / S) * 8, (y / S) * 8, 3);
    const big2 = fbm((x / S) * 8 + 50, (y / S) * 8, 3);
    // 端がつながるように、ずらした2つをまぜる
    const w = Math.min(x, S - x, y, S - y) / (S / 2);
    const o = (y * S + x) * 4;
    img.data[o] = Math.round(f * 255);
    img.data[o + 1] = Math.round(lerp(big2, big, Math.min(1, w * 4)) * 255);
    img.data[o + 2] = 0;
    img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

/** 斜めの面でも模様が伸びない(三方向から貼る)地面の材質 */
function groundMaterial(grain: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.grain = { value: grain };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D grain; varying vec3 vWP; varying vec3 vWN;")
      .replace("#include <map_fragment>", `
        vec3 bw = pow(abs(normalize(vWN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        float g1 = texture2D(grain, vWP.zy * 0.42).r * bw.x + texture2D(grain, vWP.xz * 0.42).r * bw.y + texture2D(grain, vWP.xy * 0.42).r * bw.z;
        float g2 = texture2D(grain, vWP.xz * 0.11 + 0.3).r;
        float g3 = texture2D(grain, vWP.xz * 0.013).g;
        // 斜面には地層のすじ
        float band = 1.0 + (1.0 - bw.y) * 0.07 * sin(vWP.y * 9.0 + g3 * 6.0);
        diffuseColor.rgb *= (0.8 + 0.34 * g1) * (0.93 + 0.14 * g2) * (0.86 + 0.28 * g3) * band;
      `);
  };
  return m;
}

class Sound {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  wind: GainNode | null = null;
  flow: GainNode | null = null;
  noise: AudioBuffer | null = null;
  muted = false;
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.5; this.master.connect(ctx.destination);
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loop = (freq: number, type: BiquadFilterType, q: number) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master!); src.start();
      return g;
    };
    this.wind = loop(380, "lowpass", 0.7);
    this.flow = loop(2600, "bandpass", 0.6);
  }
  tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = "sine") {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + len + 0.05);
  }
  /** ザクッという音(土の硬さで高さが変わる) */
  crunch(hard: number, vol = 0.22, at = 0) {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime + at;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 700 + hard * 900 + Math.random() * 300; f.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random()); s.stop(t + 0.2);
  }
  beep(sig: number) { this.tone(520 + sig * 900, 0, 0.07, 0.05 + sig * 0.05, "square"); }
  clink() { this.tone(1800, 0, 0.12, 0.06, "triangle"); this.tone(2400, 0.03, 0.1, 0.04, "triangle"); }
  chime() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, i * 0.07, 0.6, 0.12)); }
  fanfare() { [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => this.tone(f, i * 0.12, 0.9, 0.12, "triangle")); }
  jump() { this.tone(330, 0, 0.12, 0.05, "triangle"); }
  splash() { this.tone(160, 0, 0.25, 0.08); }
  knock(hard: number) { this.tone(150 + hard * 260, 0, 0.09, 0.09, "triangle"); this.crunch(hard, 0.12); }
  place() { this.tone(120, 0, 0.12, 0.12); this.crunch(0.6, 0.12); }
  /** たたかれた */
  hurt() { this.tone(210, 0, 0.22, 0.12, "sawtooth"); this.tone(150, 0.05, 0.25, 0.1, "sawtooth"); this.crunch(0.2, 0.18); }
  /** たたいた */
  hit() { this.tone(105, 0, 0.11, 0.15, "square"); this.crunch(0.35, 0.2); }
  /** スナカゲのうなり */
  growl() { this.tone(68, 0, 0.7, 0.05, "sawtooth"); this.tone(73, 0.08, 0.6, 0.045, "sawtooth"); this.crunch(0, 0.06, 0.1); }
  /** 砂にかえる */
  crumble() { for (let i = 0; i < 4; i++) this.crunch(0.1, 0.1, i * 0.07); }
  eat() { for (let i = 0; i < 3; i++) this.crunch(0.8, 0.12, i * 0.14); this.tone(520, 0.45, 0.12, 0.05, "triangle"); }
  squeak() { this.tone(1900, 0, 0.08, 0.05, "triangle"); this.tone(2350, 0.06, 0.08, 0.04, "triangle"); }
  bird() { const b = 2300 + Math.random() * 900, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) this.tone(b + (i % 2) * 380 + Math.random() * 120, i * 0.1, 0.07, 0.018, "sine"); }
  cricket() { for (let i = 0; i < 3; i++) this.tone(4300, i * 0.055, 0.03, 0.01, "square"); }
  sleep() { [392, 494, 587].forEach((f, i) => this.tone(f, i * 0.25, 1.4, 0.07)); }
  trade() { this.clink(); this.tone(880, 0.12, 0.2, 0.05, "triangle"); }
  setWind(v: number) { if (this.wind && this.ctx) this.wind.gain.setTargetAtTime(v, this.ctx.currentTime, 0.4); }
  setFlow(v: number) { if (this.flow && this.ctx) this.flow.gain.setTargetAtTime(v, this.ctx.currentTime, 0.12); }
  setMuted(m: boolean) { this.muted = m; if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05); }
  close() { this.ctx?.close().catch(() => {}); }
}

/** 砂の粒(掘ったとき・盛ったとき・崩れたとき・風で舞うとき) */
class Grains {
  max: number;
  pos: Float32Array; vel: Float32Array; col: Float32Array; size: Float32Array; alpha: Float32Array; life: Float32Array; life0: Float32Array; grav: Float32Array;
  head = 0;
  points: THREE.Points;
  uniforms = { scale: { value: 400 } };
  constructor(max: number) {
    this.max = max;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max); this.life = new Float32Array(max); this.life0 = new Float32Array(max); this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("acol", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("asize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aalpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 acol; attribute float asize; attribute float aalpha; uniform float scale; varying vec3 vC; varying float vA;
        void main(){ vC = acol; vA = aalpha; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aalpha > 0.0 ? max(1.0, asize * scale / -mv.z) : 0.0; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; if (r > 1.0) discard; gl_FragColor = vec4(vC, vA * (1.0 - r * r)); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: THREE.Color, size: number, life: number, grav = 1) {
    const i = this.head;
    this.head = (this.head + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.size[i] = size; this.life[i] = life; this.life0[i] = life; this.grav[i] = grav;
  }
  update(dt: number, ground: (x: number, z: number) => number) {
    const { pos, vel, life, alpha, grav } = this;
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { if (alpha[i] !== 0) { alpha[i] = 0; any = true; } continue; }
      any = true;
      life[i] -= dt;
      const o = i * 3;
      vel[o + 1] -= 18 * grav[i] * dt;
      const drag = 1 - Math.min(1, dt * (grav[i] < 0.5 ? 1.5 : 0.4));
      vel[o] *= drag; vel[o + 2] *= drag;
      pos[o] += vel[o] * dt; pos[o + 1] += vel[o + 1] * dt; pos[o + 2] += vel[o + 2] * dt;
      if (grav[i] > 0.5 && vel[o + 1] < 0) {
        const g = ground(pos[o], pos[o + 2]);
        if (pos[o + 1] < g) {
          // 地面に落ちたら少しだけ転がって消える
          pos[o + 1] = g; vel[o + 1] = 0; vel[o] *= 0.3; vel[o + 2] *= 0.3;
          life[i] = Math.min(life[i], 0.25);
        }
      }
      const f = life[i] / this.life0[i];
      alpha[i] = life[i] <= 0 ? 0 : Math.min(1, f * 4) * (grav[i] < 0.5 ? 0.35 : 0.95);
    }
    if (any) {
      const g = this.points.geometry;
      g.attributes.position.needsUpdate = true;
      g.attributes.acol.needsUpdate = true;
      g.attributes.asize.needsUpdate = true;
      g.attributes.aalpha.needsUpdate = true;
    }
  }
}

type Rig = {
  root: THREE.Group; body: THREE.Group; armL: THREE.Group; armR: THREE.Group; legL: THREE.Group; legR: THREE.Group; bag: THREE.Mesh; shovel: THREE.Group; lamp: THREE.Mesh; held: THREE.Mesh;
};
function makeRig(): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mat = (c: number, r = 0.8, mt = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt });
  const shirt = mat(0xe9dcc0), skin = mat(0xf1c7a0, 0.7), hair = mat(0x3b2a20, 0.9), pants = mat(0x5b4a36), shoe = mat(0x4a3424), hat = mat(0xc9a36a, 0.9), bagM = mat(0x2f6f6a, 0.7);
  const m = (g: THREE.BufferGeometry, mt: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
    const o = new THREE.Mesh(g, mt);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  m(new THREE.CapsuleGeometry(0.32, 0.5, 4, 10), shirt, 0, 1.08, 0);
  const bag = m(new THREE.BoxGeometry(0.5, 0.55, 0.3), bagM, 0, 1.12, -0.32);
  m(new THREE.SphereGeometry(0.3, 18, 14), skin, 0, 1.72, 0);
  m(new THREE.SphereGeometry(0.31, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, 0, 1.74, -0.04);
  // 探検帽とヘッドライト
  m(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 24), hat, 0, 1.9, 0);
  m(new THREE.CylinderGeometry(0.26, 0.31, 0.24, 20), hat, 0, 2.02, 0);
  const lamp = m(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe6a0, emissiveIntensity: 0 }), 0, 1.98, 0.3);
  lamp.rotation.x = Math.PI / 2;
  const eye = mat(0x1b1b1b, 0.4);
  m(new THREE.SphereGeometry(0.04, 8, 6), eye, -0.1, 1.74, 0.27);
  m(new THREE.SphereGeometry(0.04, 8, 6), eye, 0.1, 1.74, 0.27);
  const limb = (x: number, y: number, len: number, rad: number, mt: THREE.Material, foot: boolean) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    body.add(pivot);
    m(new THREE.CapsuleGeometry(rad, len, 4, 8), mt, 0, -len / 2 - rad, 0, pivot);
    if (foot) m(new THREE.BoxGeometry(0.2, 0.12, 0.32), shoe, 0, -len - rad * 2 + 0.02, 0.06, pivot);
    else m(new THREE.SphereGeometry(rad * 1.1, 8, 6), skin, 0, -len - rad * 2, 0, pivot);
    return pivot;
  };
  const armL = limb(-0.43, 1.38, 0.42, 0.09, shirt, false);
  const armR = limb(0.43, 1.38, 0.42, 0.09, shirt, false);
  const legL = limb(-0.16, 0.8, 0.42, 0.12, pants, true);
  const legR = limb(0.16, 0.8, 0.42, 0.12, pants, true);
  // シャベル(右手に持つ)
  const shovel = new THREE.Group();
  shovel.position.set(0, -0.68, 0.05);
  armR.add(shovel);
  m(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 8), mat(0x8a5a32, 0.7), 0, 0, 0.2, shovel).rotation.x = Math.PI / 2;
  const blade = m(new THREE.BoxGeometry(0.28, 0.03, 0.34), mat(0xb8bcc2, 0.35, 0.8), 0, 0, 0.95, shovel);
  blade.rotation.x = 0.15;
  // 手に持つブロック
  const held = m(new THREE.BoxGeometry(0.3, 0.3, 0.3), mat(0xffffff, 0.7), 0, -0.8, 0.16, armR);
  held.visible = false;
  return { root, body, armL, armR, legL, legR, bag, shovel, lamp, held };
}

/** お宝の形 */
function treasureMesh(t: Treasure) {
  const metal = ["coin", "ring", "crown", "cup", "key"].includes(t.kind);
  const gem = ["gem", "orb"].includes(t.kind);
  const mt = new THREE.MeshStandardMaterial({
    color: t.color, roughness: metal ? 0.22 : gem ? 0.08 : 0.75, metalness: metal ? 0.95 : 0,
    emissive: gem ? t.color : 0x000000, emissiveIntensity: gem ? 0.25 : 0,
    transparent: t.name.includes("水晶") || t.kind === "bottle", opacity: t.name.includes("水晶") || t.kind === "bottle" ? 0.78 : 1,
  });
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, mt); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; g.add(o); return o;
  };
  const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20);
  switch (t.kind) {
    case "coin": add(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 24), 0, 0, 0, 0.4, 0.2); break;
    case "ring": add(new THREE.TorusGeometry(0.2, 0.05, 10, 28), 0, 0, 0, 1.2); break;
    case "gem": add(new THREE.OctahedronGeometry(0.26, 0)).scale.y = 1.4; break;
    case "orb": add(new THREE.SphereGeometry(0.24, 24, 18)); break;
    case "urn": add(lathe([[0.01, -0.3], [0.2, -0.28], [0.3, -0.05], [0.22, 0.2], [0.12, 0.28], [0.15, 0.34]])); break;
    case "cup": add(lathe([[0.01, -0.3], [0.16, -0.29], [0.05, -0.22], [0.04, 0], [0.2, 0.12], [0.24, 0.32]])); break;
    case "bottle": add(lathe([[0.01, -0.25], [0.15, -0.24], [0.16, 0.05], [0.06, 0.15], [0.05, 0.3]])); break;
    case "bone": {
      const s = t.tier === 2 ? 1.8 : 1;
      add(new THREE.CapsuleGeometry(0.07 * s, 0.5 * s, 4, 10), 0, 0, 0, 0, Math.PI / 2);
      add(new THREE.SphereGeometry(0.11 * s, 10, 8), -0.32 * s, 0.04, 0);
      add(new THREE.SphereGeometry(0.11 * s, 10, 8), 0.32 * s, 0.04, 0);
      break;
    }
    case "box": add(new THREE.BoxGeometry(0.3, 0.3, 0.3), 0, 0, 0, 0.3, 0.5); break;
    case "tube": add(new THREE.CylinderGeometry(0.09, 0.09, 0.6, 14), 0, 0, 0, 0, Math.PI / 2.3); break;
    case "shell": add(new THREE.TorusGeometry(0.16, 0.08, 10, 24, Math.PI * 1.7), 0, 0, 0, 1.3); add(new THREE.SphereGeometry(0.08, 10, 8)); break;
    case "key": add(new THREE.TorusGeometry(0.08, 0.025, 8, 18), -0.16, 0, 0, Math.PI / 2); add(new THREE.BoxGeometry(0.3, 0.04, 0.04), 0.06); add(new THREE.BoxGeometry(0.04, 0.04, 0.1), 0.17, 0, 0.05); break;
    case "mask": { const o = add(new THREE.SphereGeometry(0.28, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0, 0, -Math.PI / 2); o.scale.z = 0.5; break; }
    case "crown": {
      add(new THREE.CylinderGeometry(0.26, 0.24, 0.16, 24, 1, true));
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(new THREE.ConeGeometry(0.05, 0.16, 6), Math.cos(a) * 0.25, 0.15, Math.sin(a) * 0.25); }
      add(new THREE.OctahedronGeometry(0.06), 0, 0.02, 0.27).material = new THREE.MeshStandardMaterial({ color: 0xd03040, emissive: 0x801020, roughness: 0.1 });
      break;
    }
  }
  return { g, mt };
}

export function createSands(
  container: HTMLElement,
  mini: HTMLCanvasElement | null,
  onHud: (h: Hud) => void,
  onSave: (s: Save) => void,
  opts: {
    quality: QualityPref; muted: boolean;
    onInfo?: (i: GfxInfo) => void;
    onPadStart?: () => void;
    onPadMenu?: () => void;
    onLock?: (locked: boolean) => void;
  },
): Handle {
  const scene = new THREE.Scene();
  const fog = new THREE.Fog(0xf2d9b0, 70, 430);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.15, 3000);
  const gfx = new Gfx(container, scene, camera, {
    pref: opts.quality, bloom: { strength: 0.5, radius: 0.55, threshold: 0.92 }, vignette: 0.32, onInfo: opts.onInfo,
  });
  const renderer = gfx.renderer;
  const cv = renderer.domElement;
  const dens = gfx.density;
  const tr = new Terrain();
  const heightAt = (x: number, z: number) => tr.heightAt(x, z);

  // ---- 空 ----
  const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, night: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sun; uniform float night; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float h = max(d.y, 0.0);
        vec3 c = mix(hor, top, pow(h, 0.45));
        float s = max(dot(d, sun), 0.0);
        c += vec3(1.0, 0.72, 0.4) * pow(s, 10.0) * 0.4 * (1.0 - night);
        c += vec3(1.0, 0.95, 0.85) * pow(s, 700.0) * 4.0 * (1.0 - night);
        float m = max(dot(d, -sun), 0.0);
        c += vec3(0.85, 0.9, 1.0) * pow(m, 900.0) * 2.5 * night;
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  sky.renderOrder = -1;
  scene.add(sky);
  const starGeo = new THREE.BufferGeometry();
  {
    const r = rng(11), p: number[] = [];
    for (let i = 0; i < 1600; i++) {
      const u = r(), v = r() * 0.95, th = u * Math.PI * 2, ph = Math.acos(1 - v);
      p.push(Math.sin(ph) * Math.cos(th) * 1400, Math.cos(ph) * 1400, Math.sin(ph) * Math.sin(th) * 1400);
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  }
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // ---- 光 ----
  const hemi = new THREE.HemisphereLight(0xc2d2e6, 0x9a7a52, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.shadow.camera.left = -42; sun.shadow.camera.right = 42; sun.shadow.camera.top = 42; sun.shadow.camera.bottom = -42;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  gfx.addShadowLight(sun);
  const headlamp = new THREE.SpotLight(0xffe2b0, 0, 34, 0.55, 0.55, 1.2);
  scene.add(headlamp, headlamp.target);

  const grain = grainTex(gfx.anisotropy);
  const gMat = groundMaterial(grain);

  // ---- 地面(掘れるところ) ----
  type Chunk = { mesh: THREE.Mesh; i0: number; j0: number; ni: number; nj: number; pos: Float32Array; nor: Float32Array; col: Float32Array; lod: number; cx: number; cz: number };
  const chunks: Chunk[] = [];
  const tmpC = new THREE.Color();
  // 遠くのかたまりは、頂点を間引いた三角形で描く(頂点は同じものを使う)
  const lodCache = new Map<string, THREE.BufferAttribute>();
  function lodIndex(ni: number, nj: number, st: number) {
    const key = `${ni},${nj},${st}`;
    let a = lodCache.get(key);
    if (a) return a;
    const pts = (n: number) => { const o: number[] = []; for (let v = 0; v < n - 1; v += st) o.push(v); o.push(n - 1); return o; };
    const xs = pts(ni), zs = pts(nj), idx: number[] = [];
    for (let b = 0; b < zs.length - 1; b++) for (let q = 0; q < xs.length - 1; q++) {
      const p0 = zs[b] * ni + xs[q], p1 = zs[b] * ni + xs[q + 1], p2 = zs[b + 1] * ni + xs[q], p3 = zs[b + 1] * ni + xs[q + 1];
      idx.push(p0, p2, p1, p1, p2, p3);
    }
    a = new THREE.BufferAttribute(new Uint32Array(idx), 1);
    lodCache.set(key, a);
    return a;
  }
  const updateLod = (cx: number, cz: number) => {
    const near = gfx.level === "low" ? 45 : gfx.level === "mid" ? 70 : 100;
    for (const c of chunks) {
      const d = Math.hypot(c.cx - cx, c.cz - cz);
      const st = d < near ? 1 : d < near * 2 ? 2 : 4;
      if (st !== c.lod) { c.lod = st; c.mesh.geometry.setIndex(lodIndex(c.ni, c.nj, st)); }
    }
  };
  const fillChunk = (c: Chunk) => {
    const { h, L } = tr;
    let ymin = Infinity, ymax = -Infinity;
    for (let jj = 0; jj < c.nj; jj++) for (let ii = 0; ii < c.ni; ii++) {
      const i = c.i0 + ii, j = c.j0 + jj, k = j * N + i, v = (jj * c.ni + ii) * 3;
      const y = h[k];
      c.pos[v + 1] = y;
      if (y < ymin) ymin = y; if (y > ymax) ymax = y;
      const hl = h[i > 0 ? k - 1 : k], hr = h[i < N - 1 ? k + 1 : k], hd = h[j > 0 ? k - N : k], hu = h[j < N - 1 ? k + N : k];
      let nx = -(hr - hl) / (2 * CELL), nz = -(hu - hd) / (2 * CELL);
      const nl = Math.hypot(nx, 1, nz);
      nx /= nl; nz /= nl;
      c.nor[v] = nx; c.nor[v + 1] = 1 / nl; c.nor[v + 2] = nz;
      // くぼみは暗く(遠くを含めて4方向の平均と比べる)
      const s = 4;
      const avg = (h[j * N + Math.max(0, i - s)] + h[j * N + Math.min(N - 1, i + s)] + h[Math.max(0, j - s) * N + i] + h[Math.min(N - 1, j + s) * N + i]) * 0.25;
      const cav = avg - y;
      const ao = clamp(1 - cav * 0.32, 0.42, 1.06);
      const m = tr.mat(k);
      const nv = ((i * 73856093) ^ (j * 19349663)) >>> 0;
      const jit = 0.95 + ((nv % 1000) / 1000) * 0.1;
      tmpC.copy(MAT_COL[m]);
      if (m === MAT.LOOSE) {
        // 崩れた土は、下の地層の色が少しまざる
        const top = y - L[k], d = tr.h0[k] - top;
        const under = d < tr.sandD[k] ? 1 : d < tr.sandD[k] + tr.dirtD[k] ? 2 : 3;
        if (L[k] < 0.25 && under > 1) tmpC.lerp(MAT_COL[under], 0.5 - L[k] * 2);
      }
      const x = cellX(i), z = cellX(j);
      if (m === MAT.ROCK) {
        // 岩に見える鉱脈
        const o = oreAt(x, y - 0.15, z);
        if (o) tmpC.lerp(ORE_COL[o], o === ORE.IRON ? 0.55 : 0.75);
        else if (mountW(x, z) > 0.2) tmpC.offsetHSL(0, -0.03, (fbm(x * 0.3, y * 0.6 + z * 0.3, 2) - 0.5) * 0.12);
      } else if (m === MAT.CLAY && canyonW(x, z) > 0.1) {
        // 赤い谷の地層のしま
        tmpC.offsetHSL(0, 0, Math.sin(y * 2.6 + fbm(x * 0.05, z * 0.05, 2) * 4) * 0.05);
      }
      if ((m === MAT.SAND || m === MAT.DIRT) && tr.h0[k] - y < 0.18 && Math.hypot(x - OASIS.x, z - OASIS.z) < OASIS.r * 2.4 + 16) {
        const gr = greenAt(x, z);
        if (gr > 0.02) tmpC.lerp(GRASS, gr * 0.85 * (0.75 + ((nv >> 10) % 100) / 400));
      }
      if (y < WATER + 0.5) tmpC.lerp(WET, clamp((WATER + 0.5 - y) * 1.2, 0, 0.75));
      c.col[v] = tmpC.r * ao * jit; c.col[v + 1] = tmpC.g * ao * jit; c.col[v + 2] = tmpC.b * ao * jit;
    }
    const g = c.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    const cx = (cellX(c.i0) + cellX(c.i0 + c.ni - 1)) / 2, cz = (cellX(c.j0) + cellX(c.j0 + c.nj - 1)) / 2;
    const hw = ((c.ni - 1) * CELL) / 2, hh = (ymax - ymin) / 2;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (ymax + ymin) / 2, cz), Math.hypot(hw, hw, hh) + 0.5);
  };
  for (let cj = 0; cj < NC; cj++) for (let ci = 0; ci < NC; ci++) {
    const i0 = ci * CH, j0 = cj * CH;
    const ni = Math.min(CH, N - 1 - i0) + 1, nj = Math.min(CH, N - 1 - j0) + 1;
    const pos = new Float32Array(ni * nj * 3), nor = new Float32Array(ni * nj * 3), col = new Float32Array(ni * nj * 3);
    for (let jj = 0; jj < nj; jj++) for (let ii = 0; ii < ni; ii++) {
      const v = (jj * ni + ii) * 3;
      pos[v] = cellX(i0 + ii); pos[v + 2] = cellX(j0 + jj);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(lodIndex(ni, nj, 1));
    const mesh = new THREE.Mesh(g, gMat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);
    const c: Chunk = { mesh, i0, j0, ni, nj, pos, nor, col, lod: 1, cx: (cellX(i0) + cellX(i0 + ni - 1)) / 2, cz: (cellX(j0) + cellX(j0 + nj - 1)) / 2 };
    fillChunk(c);
    chunks.push(c);
  }
  /** 変わったタイルのまわりの地面を描き直す */
  const dirtyChunks = new Set<number>();
  const refreshDirty = () => {
    for (const t of tr.dirty) {
      const tx = t % NT, tz = (t / NT) | 0;
      const i0 = tx * TILE - 5, i1 = tx * TILE + TILE + 5, j0 = tz * TILE - 5, j1 = tz * TILE + TILE + 5;
      for (let cj = Math.max(0, Math.floor(j0 / CH)); cj <= Math.min(NC - 1, Math.floor(j1 / CH)); cj++)
        for (let ci = Math.max(0, Math.floor(i0 / CH)); ci <= Math.min(NC - 1, Math.floor(i1 / CH)); ci++) dirtyChunks.add(cj * NC + ci);
    }
    tr.dirty.clear();
    for (const c of dirtyChunks) fillChunk(chunks[c]);
    const touched = [...dirtyChunks];
    dirtyChunks.clear();
    return touched;
  };

  // ---- 遠くの砂丘(掘れない景色) ----
  {
    const S = 1800, seg = 225; // 8m ごと
    const g = new THREE.PlaneGeometry(S, S, seg, seg);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(p.count * 3);
    const base = MAT_COL[MAT.SAND];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const inside = Math.abs(x) < HALF - 0.5 && Math.abs(z) < HALF - 0.5;
      // 遠くへ行くほど砂丘を高くして、地平線に山なみをつくる
      const far = Math.max(Math.abs(x), Math.abs(z));
      const y = inside ? -30 : baseHeight(x, z) + smoothstep(HALF + 40, 800, far) * (18 + fbm(x * 0.004, z * 0.004, 3) * 40);
      p.setY(i, y);
      const k = 0.9 + fbm(x * 0.01, z * 0.01, 2) * 0.2;
      cols[i * 3] = base.r * k; cols[i * 3 + 1] = base.g * k; cols[i * 3 + 2] = base.b * k;
    }
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    const far = new THREE.Mesh(g, gMat);
    far.receiveShadow = true;
    scene.add(far);
  }

  // ---- 水(オアシスと地下水) ----
  const waterNorm = (() => {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d")!;
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const a = Math.sin((x / S) * Math.PI * 8 + Math.sin((y / S) * Math.PI * 4) * 1.5), b = Math.cos((y / S) * Math.PI * 6 + Math.sin((x / S) * Math.PI * 2) * 2);
      const o = (y * S + x) * 4;
      img.data[o] = 128 + a * 40; img.data[o + 1] = 128 + b * 40; img.data[o + 2] = 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(60, 60);
    return t;
  })();
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2f8aa0, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.82, normalMap: waterNorm, normalScale: new THREE.Vector2(0.25, 0.25),
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER;
  water.receiveShadow = true;
  scene.add(water);
  const baker = gfx.envBaker(sky);
  let env = baker.update();
  scene.environment = null;
  waterMat.envMap = env;

  // ---- 置き物 ----
  type Deco = { obj: THREE.Object3D | null; inst: THREE.InstancedMesh | null; i: number; x: number; z: number; s: number; ry: number; sink: number; chunk: number; hidden?: boolean };
  const decos: Deco[] = [];
  const chunkOf = (x: number, z: number) => {
    const i = clamp(Math.floor((x + HALF) / CELL / CH), 0, NC - 1), j = clamp(Math.floor((z + HALF) / CELL / CH), 0, NC - 1);
    return j * NC + i;
  };
  const dm = new THREE.Matrix4(), dq = new THREE.Quaternion(), dv = new THREE.Vector3(), ds = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const placeDeco = (d: Deco) => {
    const y = heightAt(d.x, d.z) - d.sink;
    if (d.inst) {
      dq.setFromAxisAngle(up, d.ry);
      const sc = d.hidden ? 0 : d.s;
      dm.compose(dv.set(d.x, y, d.z), dq, ds.set(sc, sc, sc));
      d.inst.setMatrixAt(d.i, dm);
      d.inst.instanceMatrix.needsUpdate = true;
    } else if (d.obj) {
      d.obj.position.set(d.x, y, d.z);
    }
  };
  const r = rng(99);
  const freeSpot = (avoidSpawn = 10) => {
    for (let t = 0; t < 50; t++) {
      const x = (r() * 2 - 1) * (HALF - 6), z = (r() * 2 - 1) * (HALF - 6);
      if (mesaAt(x, z) || Math.hypot(x - SPAWN[0], z - SPAWN[1]) < avoidSpawn) continue;
      if (heightAt(x, z) < WATER + 0.6) continue;
      return [x, z] as const;
    }
    return null;
  };
  const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, sizeLo: number, sizeHi: number, sink: number, near?: () => readonly [number, number] | null) => {
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.castShadow = true; im.receiveShadow = true;
    let n = 0;
    for (let i = 0; i < count; i++) {
      const p = near ? near() : freeSpot();
      if (!p) continue;
      const d: Deco = { obj: null, inst: im, i: n++, x: p[0], z: p[1], s: lerp(sizeLo, sizeHi, r()), ry: r() * Math.PI * 2, sink, chunk: chunkOf(p[0], p[1]) };
      decos.push(d);
      placeDeco(d);
    }
    im.count = n;
    scene.add(im);
    return im;
  };
  // サボテン
  {
    const parts = [
      new THREE.CylinderGeometry(0.28, 0.32, 3, 10).translate(0, 1.5, 0),
      new THREE.SphereGeometry(0.28, 10, 8).translate(0, 3, 0),
      new THREE.CylinderGeometry(0.17, 0.17, 0.7, 8).rotateZ(Math.PI / 2).translate(0.5, 1.4, 0),
      new THREE.CylinderGeometry(0.17, 0.17, 1.1, 8).translate(0.82, 1.9, 0),
      new THREE.SphereGeometry(0.17, 8, 6).translate(0.82, 2.45, 0),
      new THREE.CylinderGeometry(0.15, 0.15, 0.55, 8).rotateZ(Math.PI / 2).translate(-0.42, 1.9, 0),
      new THREE.CylinderGeometry(0.15, 0.15, 0.8, 8).translate(-0.68, 2.25, 0),
      new THREE.SphereGeometry(0.15, 8, 6).translate(-0.68, 2.65, 0),
    ].map((g) => g.toNonIndexed());
    for (const p of parts) p.deleteAttribute("uv");
    instanced(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.8 }), Math.round(200 * dens), 0.7, 1.3, 0.2);
  }
  // 枯れた草むら
  instanced(new THREE.IcosahedronGeometry(0.5, 1).scale(1, 0.55, 1), new THREE.MeshStandardMaterial({ color: 0x9a7f4f, roughness: 1, flatShading: true }), Math.round(600 * dens), 0.6, 1.4, 0.1);
  // 小石
  instanced(new THREE.DodecahedronGeometry(0.4, 0).scale(1, 0.6, 1.2), new THREE.MeshStandardMaterial({ color: 0x8e8273, roughness: 0.9, flatShading: true }), Math.round(420 * dens), 0.4, 1.6, 0.12);
  // 岩山の大岩
  const whereR = (rr: () => number, ok: (x: number, z: number) => boolean) => () => {
    for (let t = 0; t < 80; t++) {
      const x = (rr() * 2 - 1) * (HALF - 6), z = (rr() * 2 - 1) * (HALF - 6);
      if (mesaAt(x, z) || Math.hypot(x - SPAWN[0], z - SPAWN[1]) < 10 || heightAt(x, z) < WATER + 0.6 || !ok(x, z)) continue;
      return [x, z] as const;
    }
    return null;
  };
  const where = (ok: (x: number, z: number) => boolean) => whereR(r, ok);
  instanced(new THREE.DodecahedronGeometry(1, 1).scale(1.2, 0.8, 1), new THREE.MeshStandardMaterial({ color: 0x8b847a, roughness: 0.95, flatShading: true }), Math.round(160 * dens), 0.6, 2.2, 0.4, where((x, z) => mountW(x, z) > 0.3));
  // オアシスのまわりの草
  instanced(new THREE.ConeGeometry(0.22, 0.7, 5).translate(0, 0.35, 0), new THREE.MeshStandardMaterial({ color: 0x7f9d45, roughness: 0.9, flatShading: true }), Math.round(900 * dens), 0.6, 1.4, 0.05, where((x, z) => greenAt(x, z) > 0.3 + r() * 0.4));

  // ---- 切れる木(ヤシ・アカシア・枯れ木)----
  type Tree = { id: number; kind: number; d: Deco; h: number; wood: number; chopped: boolean };
  const trees: Tree[] = [];
  {
    // 木の場所は画質で変わらないように、別の乱数で決める(切った木を保存するため)
    const rt = rng(4242);
    const paint = (g: THREE.BufferGeometry, c: number) => {
      const n = g.toNonIndexed();
      n.deleteAttribute("uv");
      const col = new THREE.Color(c), arr = new Float32Array(n.attributes.position.count * 3);
      for (let i = 0; i < arr.length; i += 3) { arr[i] = col.r; arr[i + 1] = col.g; arr[i + 2] = col.b; }
      n.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      return n;
    };
    const leaf = new THREE.PlaneGeometry(0.7, 3.2, 1, 6);
    {
      const p = leaf.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 1.6; p.setXYZ(i, p.getX(i) * (1 - y / 3.6), -0.15 * y * y, y); }
      leaf.computeVertexNormals();
    }
    const palm = [paint(new THREE.CylinderGeometry(0.2, 0.32, 7.2, 8).translate(0, 3.6, 0), 0x8a6a45)];
    for (let l = 0; l < 7; l++) palm.push(paint(leaf.clone().rotateY((l / 7) * Math.PI * 2).translate(0, 7.1, 0), 0x3f8a3a));
    const acacia = [
      paint(new THREE.CylinderGeometry(0.16, 0.26, 3.2, 7).translate(0, 1.6, 0), 0x6e5338),
      paint(new THREE.CylinderGeometry(0.08, 0.12, 1.6, 6).rotateZ(0.7).translate(-0.5, 3.2, 0), 0x6e5338),
      paint(new THREE.CylinderGeometry(0.08, 0.12, 1.6, 6).rotateZ(-0.6).translate(0.5, 3.3, 0.2), 0x6e5338),
      paint(new THREE.IcosahedronGeometry(1.6, 1).scale(1.3, 0.32, 1.1).translate(-0.9, 3.9, 0), 0x5f8236),
      paint(new THREE.IcosahedronGeometry(1.5, 1).scale(1.2, 0.3, 1.2).translate(1, 4.05, 0.3), 0x66893a),
      paint(new THREE.IcosahedronGeometry(1.2, 1).scale(1.2, 0.3, 1.1).translate(0, 4.35, -0.4), 0x58793a),
    ];
    const dead = [
      paint(new THREE.CylinderGeometry(0.1, 0.2, 2.8, 6).translate(0, 1.4, 0), 0x7a6650),
      paint(new THREE.CylinderGeometry(0.05, 0.08, 1.2, 5).rotateZ(0.8).translate(-0.4, 2.2, 0), 0x7a6650),
      paint(new THREE.CylinderGeometry(0.05, 0.08, 1.0, 5).rotateZ(-0.9).translate(0.35, 1.8, 0.1), 0x7a6650),
      paint(new THREE.CylinderGeometry(0.04, 0.06, 0.9, 5).rotateX(0.8).translate(0, 2.5, 0.3), 0x7a6650),
    ];
    const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    const kinds = [
      { geo: mergeGeometries(palm)!, n: 30, h: 7.5, wood: 4, at: () => {
        const a = rt() * Math.PI * 2, d = OASIS.r * (0.62 + rt() * 0.45);
        return [OASIS.x + Math.cos(a) * d, OASIS.z + Math.sin(a) * d] as const;
      } },
      { geo: mergeGeometries(acacia)!, n: 70, h: 4.4, wood: 5, at: whereR(rt, (x, z) => greenAt(x, z) > 0.35 && Math.hypot(x - OASIS.x, z - OASIS.z) > OASIS.r * 0.9) },
      { geo: mergeGeometries(dead)!, n: 50, h: 2.8, wood: 2, at: whereR(rt, (x, z) => greenAt(x, z) < 0.1 && mountW(x, z) < 0.3) },
    ];
    let id = 0;
    kinds.forEach((k, kind) => {
      const im = new THREE.InstancedMesh(k.geo, treeMat, k.n);
      im.castShadow = true; im.receiveShadow = true;
      let n = 0;
      for (let i = 0; i < k.n; i++) {
        const p = k.at();
        if (!p) continue;
        const sc = 0.8 + rt() * 0.45;
        const d: Deco = { obj: null, inst: im, i: n++, x: p[0], z: p[1], s: sc, ry: rt() * Math.PI * 2, sink: 0.25, chunk: chunkOf(p[0], p[1]) };
        decos.push(d);
        placeDeco(d);
        trees.push({ id: id++, kind, d, h: k.h * sc, wood: k.wood, chopped: false });
      }
      im.count = n;
      scene.add(im);
    });
  }
  // キャンプ(はじまりの場所)
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffb050, emissiveIntensity: 0.3 });
  const lanternLight = new THREE.PointLight(0xffb060, 0, 18, 1.6);
  {
    const camp = new THREE.Group();
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.6, 4, 1), new THREE.MeshStandardMaterial({ color: 0xd8c39a, roughness: 0.9, flatShading: true }));
    tent.position.set(-3, 1.3, -2); tent.rotation.y = Math.PI / 4; tent.castShadow = true;
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.7), new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.85 }));
    crate.position.set(-0.6, 0.35, -3); crate.castShadow = true;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 8), new THREE.MeshStandardMaterial({ color: 0x6a5040 }));
    pole.position.set(1.2, 1.7, -3.2);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), lanternMat);
    lantern.position.set(-0.6, 0.9, -3);
    lanternLight.position.set(-0.6, 1.4, -3);
    camp.add(tent, crate, pole, lantern, lanternLight);
    scene.add(camp);
    const d: Deco = { obj: camp, inst: null, i: 0, x: SPAWN[0], z: SPAWN[1], s: 1, ry: 0, sink: 0.15, chunk: chunkOf(SPAWN[0], SPAWN[1]) };
    decos.push(d);
    placeDeco(d);
  }
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7, 8, 1), new THREE.MeshStandardMaterial({ color: 0xc2410c, side: THREE.DoubleSide, roughness: 0.8 }));
  scene.add(flag);
  // 台地の遺跡
  type Pillar = { x: number; z: number; r: number; top: number };
  const pillars: Pillar[] = [];
  {
    const stone = new THREE.MeshStandardMaterial({ color: 0xc8b89a, roughness: 0.9 });
    for (const m of MESAS) {
      const n = Math.round(m.r * 0.7);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const x = m.x + Math.cos(a) * m.r * 0.55, z = m.z + Math.sin(a) * m.r * 0.55;
        const broken = r() < 0.4;
        const hgt = broken ? 1 + r() * 2 : 4.2;
        const y = heightAt(x, z);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, hgt, 14), stone);
        p.position.set(x, y + hgt / 2 - 0.1, z);
        p.castShadow = true; p.receiveShadow = true;
        scene.add(p);
        pillars.push({ x, z, r: 0.62, top: y + hgt - 0.1 });
        if (!broken) {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 1.5), stone);
          cap.position.set(x, y + hgt + 0.1, z);
          cap.castShadow = true;
          scene.add(cap);
        }
      }
      // 真ん中の石碑
      const y = heightAt(m.x, m.z);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3, 0.6), stone);
      slab.position.set(m.x, y + 1.4, m.z);
      slab.castShadow = true;
      scene.add(slab);
      pillars.push({ x: m.x, z: m.z, r: 1.2, top: y + 2.9 });
    }
  }

  // ---- お宝 ----
  const treasures = placeTreasures(tr);
  const glow = glowTex("rgba(255,250,220,1)", "rgba(255,210,120,0.45)");
  type TObj = { t: Treasure; g: THREE.Group; mt: THREE.MeshStandardMaterial; sp: THREE.Sprite; got: boolean; open: boolean };
  const tobjs: TObj[] = treasures.map((t) => {
    const { g, mt } = treasureMesh(t);
    g.position.set(t.x, t.y, t.z);
    g.rotation.y = t.id;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.scale.set(2.4, 2.4, 1);
    sp.visible = false;
    g.add(sp);
    scene.add(g);
    mt.envMap = env;
    return { t, g, mt, sp, got: false, open: false };
  });
  const isOpen = (o: TObj) => heightAt(o.t.x, o.t.z) < o.t.y + 0.12;

  // ---- 置いたブロック ----
  const blocks = new Blocks();
  /** 地面に乗っているブロック(その下の土は崩れない) */
  const held = new Set<Block>();
  const blockGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.035).translate(0.5, 0.5, 0.5);
  const css = (c: THREE.Color, k: number) => `rgb(${clamp(c.r * k * 255, 0, 255) | 0},${clamp(c.g * k * 255, 0, 255) | 0},${clamp(c.b * k * 255, 0, 255) | 0})`;
  /** ブロックの模様(この世界だけの絵。なめらかな筆で描く) */
  const blockTex = (t: number) => {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d")!;
    const rr = rng(31 + t * 17);
    const base = new THREE.Color(BLOCKS[t].color);
    const speck = (n: number, sz: number, lo: number, hi: number, a = 0.45) => {
      g.globalAlpha = a;
      for (let i = 0; i < n; i++) {
        g.fillStyle = css(base, lerp(lo, hi, rr()));
        g.beginPath(); g.arc(rr() * S, rr() * S, sz * (0.4 + rr()), 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
    };
    g.fillStyle = css(base, 1); g.fillRect(0, 0, S, S);
    switch (BLOCKS[t].item) {
      case "sandstone":
        for (let y = 0; y < S; y += 2) { g.fillStyle = css(base, 0.92 + Math.sin(y * 0.19 + Math.sin(y * 0.05) * 3) * 0.06 + (rr() - 0.5) * 0.03); g.fillRect(0, y, S, 2); }
        speck(240, 1.3, 0.85, 1.12);
        break;
      case "brick": {
        g.fillStyle = "#d8c6a8"; g.fillRect(0, 0, S, S);
        const rh = S / 4, bw = S / 2;
        for (let row = 0; row < 4; row++) for (let col = -1; col < 3; col++) {
          const x = col * bw + (row % 2 ? bw / 2 : 0);
          g.fillStyle = css(base, 0.85 + rr() * 0.25);
          g.beginPath(); g.roundRect(x + 3, row * rh + 3, bw - 6, rh - 6, 4); g.fill();
        }
        speck(160, 1.2, 0.7, 1.1, 0.35);
        break;
      }
      case "stoneblock":
        g.fillStyle = css(base, 0.6); g.fillRect(0, 0, S, S);
        for (const [x, y, w, h] of [[0, 0, 70, 58], [70, 0, 58, 58], [0, 58, 52, 70], [52, 58, 76, 70]]) {
          const gr = g.createLinearGradient(x, y, x + w, y + h);
          const k = 0.9 + rr() * 0.2;
          gr.addColorStop(0, css(base, k * 1.12)); gr.addColorStop(1, css(base, k * 0.9));
          g.fillStyle = gr; g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 6); g.fill();
        }
        speck(200, 1.4, 0.75, 1.15, 0.4);
        break;
      case "plank":
        for (let b = 0; b < 4; b++) {
          const y = b * (S / 4);
          g.fillStyle = css(base, 0.88 + rr() * 0.22); g.fillRect(0, y, S, S / 4);
          g.strokeStyle = css(base, 0.72); g.lineWidth = 1;
          for (let l = 0; l < 5; l++) {
            const yy = y + 4 + rr() * (S / 4 - 8), ph = rr() * 6;
            g.beginPath();
            for (let x = 0; x <= S; x += 8) g.lineTo(x, yy + Math.sin(x * 0.05 + ph) * 1.6);
            g.stroke();
          }
          g.fillStyle = css(base, 0.55); g.fillRect(0, y, S, 2);
          g.fillStyle = "#4a3a2a"; g.beginPath(); g.arc(10, y + S / 8, 2, 0, Math.PI * 2); g.arc(S - 10, y + S / 8, 2, 0, Math.PI * 2); g.fill();
        }
        break;
      case "glass":
        g.clearRect(0, 0, S, S);
        g.fillStyle = "rgba(210,240,245,0.18)"; g.fillRect(0, 0, S, S);
        g.strokeStyle = "rgba(235,250,252,0.9)"; g.lineWidth = 6; g.strokeRect(3, 3, S - 6, S - 6);
        g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 4;
        g.beginPath(); g.moveTo(26, 96); g.lineTo(70, 30); g.moveTo(44, 104); g.lineTo(82, 46); g.stroke();
        break;
      case "goldblock": {
        const gr = g.createRadialGradient(S * 0.35, S * 0.3, 4, S / 2, S / 2, S * 0.75);
        gr.addColorStop(0, css(base, 1.25)); gr.addColorStop(1, css(base, 0.78));
        g.fillStyle = gr; g.fillRect(0, 0, S, S);
        g.strokeStyle = css(base, 1.3); g.lineWidth = 5; g.strokeRect(9, 9, S - 18, S - 18);
        speck(60, 1.6, 1.1, 1.35, 0.5);
        break;
      }
      case "lamp": {
        g.fillStyle = "#6f7f86"; g.fillRect(0, 0, S, S);
        const gr = g.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S * 0.48);
        gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.5, css(base, 1.1)); gr.addColorStop(1, css(base, 0.6));
        g.fillStyle = gr; g.beginPath(); g.roundRect(12, 12, S - 24, S - 24, 10); g.fill();
        g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(S / 2, 16); g.lineTo(S - 16, S / 2); g.lineTo(S / 2, S - 16); g.lineTo(16, S / 2); g.closePath(); g.stroke();
        break;
      }
      case "ruin": {
        // すりへった古い石れんが(大きさのちがう石を組んだもの)
        g.fillStyle = css(base, 0.55); g.fillRect(0, 0, S, S);
        const rows = [0, 30, 66, 98, S];
        for (let r0 = 0; r0 < rows.length - 1; r0++) {
          let x = -((r0 * 23) % 40);
          while (x < S) {
            const w = 34 + rr() * 30;
            g.fillStyle = css(base, 0.82 + rr() * 0.3);
            g.beginPath(); g.roundRect(x + 2, rows[r0] + 2, w - 4, rows[r0 + 1] - rows[r0] - 4, 7); g.fill();
            x += w;
          }
        }
        speck(260, 1.4, 0.6, 1.1, 0.4);
        g.strokeStyle = "rgba(60,50,40,0.5)"; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(20, 10); g.lineTo(34, 40); g.lineTo(28, 62); g.moveTo(90, 70); g.lineTo(104, 92); g.stroke();
        g.fillStyle = "rgba(110,130,70,0.35)"; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(rr() * S, S - rr() * 20, 4 + rr() * 6, 0, Math.PI * 2); g.fill(); }
        break;
      }
      case "furnace": {
        g.fillStyle = css(base, 0.5); g.fillRect(0, 0, S, S);
        for (let y = 0; y < S; y += 21) for (let x = (y / 21) % 2 ? -16 : 0; x < S; x += 32) {
          g.fillStyle = css(base, 0.85 + rr() * 0.3); g.beginPath(); g.roundRect(x + 2, y + 2, 28, 17, 3); g.fill();
        }
        g.fillStyle = "#1c1410"; g.beginPath(); g.moveTo(32, S - 10); g.lineTo(32, 70); g.arc(S / 2, 70, 32, Math.PI, 0); g.lineTo(96, S - 10); g.closePath(); g.fill();
        g.fillStyle = "#ff8a30"; g.beginPath(); g.ellipse(S / 2, S - 22, 24, 12, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#ffd27a"; g.beginPath(); g.ellipse(S / 2, S - 22, 12, 6, 0, 0, Math.PI * 2); g.fill();
        break;
      }
      case "chest": {
        for (let b = 0; b < 4; b++) { g.fillStyle = css(base, 0.85 + rr() * 0.25); g.fillRect(0, b * 32, S, 30); }
        g.fillStyle = "#5a4a2a"; g.fillRect(0, 44, S, 10); g.fillRect(14, 0, 10, S); g.fillRect(S - 24, 0, 10, S);
        g.fillStyle = "#e8c45a"; g.beginPath(); g.roundRect(S / 2 - 11, 40, 22, 26, 4); g.fill();
        g.fillStyle = "#3a2a10"; g.fillRect(S / 2 - 2, 50, 4, 9);
        break;
      }
      default: // 土ブロック
        speck(420, 1.6, 0.7, 1.25, 0.5);
        speck(30, 3, 1.1, 1.4, 0.6);
    }
    if (BLOCKS[t].item !== "glass") { g.strokeStyle = "rgba(0,0,0,0.16)"; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4); }
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = gfx.anisotropy;
    return tx;
  };
  const lampMats: THREE.MeshStandardMaterial[] = [];
  const furnaceMats: THREE.MeshStandardMaterial[] = [];
  type BRender = { parts: { geo: THREE.BufferGeometry; mat: THREE.Material; shadow: boolean }[]; meshes: THREE.InstancedMesh[]; cap: number };
  const brs: BRender[] = BLOCKS.map((def, t) => {
    if (def.item === "torch") {
      return {
        parts: [
          { geo: new THREE.CylinderGeometry(0.05, 0.065, 0.62, 8).translate(0.5, 0.31, 0.5), mat: new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.9 }), shadow: true },
          { geo: new THREE.SphereGeometry(0.1, 12, 10).scale(1, 1.7, 1).translate(0.5, 0.72, 0.5), mat: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.5, 0.5) }), shadow: false },
        ],
        meshes: [], cap: 0,
      };
    }
    if (def.item === "bed") {
      const frame = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.8 });
      return {
        parts: [
          { geo: new RoundedBoxGeometry(0.96, 0.22, 0.96, 2, 0.04).translate(0.5, 0.11, 0.5), mat: frame, shadow: true },
          { geo: new RoundedBoxGeometry(0.9, 0.14, 0.9, 2, 0.06).translate(0.5, 0.29, 0.5), mat: new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.95 }), shadow: true },
          { geo: new RoundedBoxGeometry(0.62, 0.1, 0.24, 2, 0.05).translate(0.5, 0.4, 0.82), mat: new THREE.MeshStandardMaterial({ color: 0xf1e6cf, roughness: 0.95 }), shadow: false },
        ],
        meshes: [], cap: 0,
      };
    }
    if (def.item === "crystalc") {
      const parts: THREE.BufferGeometry[] = [];
      const rc = rng(5);
      for (let i = 0; i < 6; i++) {
        const h = 0.35 + rc() * 0.55, a = rc() * Math.PI * 2, d = i ? 0.12 + rc() * 0.18 : 0;
        const c = new THREE.OctahedronGeometry(0.11 + rc() * 0.06, 0).scale(1, h / 0.15, 1).translate(0, h * 0.55, 0);
        c.rotateZ((rc() - 0.5) * 0.7); c.rotateX((rc() - 0.5) * 0.7);
        parts.push(c.translate(0.5 + Math.cos(a) * d, 0, 0.5 + Math.sin(a) * d));
      }
      const m = new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.6, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88, flatShading: true });
      lampMats.push(m);
      return { parts: [{ geo: mergeGeometries(parts)!, mat: m, shadow: false }], meshes: [], cap: 0 };
    }
    const map = blockTex(t);
    let mat: THREE.Material;
    if (def.item === "glass") mat = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.05, metalness: 0, depthWrite: false });
    else if (def.item === "goldblock") mat = new THREE.MeshStandardMaterial({ map, roughness: 0.28, metalness: 0.85 });
    else if (def.item === "lamp") {
      const m = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.5, roughness: 0.3 });
      lampMats.push(m);
      mat = m;
    } else if (def.item === "furnace") {
      // 火の口だけ光らせる
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const g = c.getContext("2d")!;
      g.fillStyle = "#000"; g.fillRect(0, 0, 128, 128);
      const gr = g.createRadialGradient(64, 106, 2, 64, 100, 34);
      gr.addColorStop(0, "#ffd27a"); gr.addColorStop(0.5, "#ff7a2a"); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(0, 60, 128, 68);
      const em = new THREE.CanvasTexture(c);
      em.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: 1, roughness: 0.9 });
      furnaceMats.push(m);
      mat = m;
    } else mat = new THREE.MeshStandardMaterial({ map, roughness: def.item === "plank" || def.item === "chest" ? 0.75 : 0.9 });
    return { parts: [{ geo: blockGeo, mat, shadow: def.item !== "glass" }], meshes: [], cap: 0 };
  });
  const envMats = brs.flatMap((b) => b.parts.map((p) => p.mat)).filter((m): m is THREE.MeshStandardMaterial => m instanceof THREE.MeshStandardMaterial);
  const growBlocks = (br: BRender, n: number) => {
    if (n <= br.cap) return;
    let cap = Math.max(16, br.cap);
    while (cap < n) cap *= 2;
    for (const m of br.meshes) { scene.remove(m); m.dispose(); }
    br.meshes = br.parts.map((pt) => {
      const im = new THREE.InstancedMesh(pt.geo, pt.mat, cap);
      im.castShadow = pt.shadow; im.receiveShadow = true;
      im.count = 0;
      scene.add(im);
      return im;
    });
    br.cap = cap;
  };
  let blocksVer = -1;
  let lightBlocks: Block[] = [];
  const bm = new THREE.Matrix4();
  const syncBlocks = () => {
    if (blocks.version === blocksVer) return;
    blocksVer = blocks.version;
    const lists = BLOCKS.map(() => [] as Block[]);
    for (const b of blocks.all()) lists[b.t].push(b);
    lightBlocks = lists.flatMap((l, t) => (BLOCKS[t].light > 0 ? l : []));
    lists.forEach((l, t) => {
      const br = brs[t];
      growBlocks(br, l.length);
      for (const m of br.meshes) {
        l.forEach((b, i) => { bm.makeTranslation(b.ix, blockY(b), b.iz); m.setMatrixAt(i, bm); });
        m.count = l.length;
        m.visible = l.length > 0;
        m.instanceMatrix.needsUpdate = true;
        if (l.length) m.computeBoundingSphere();
      }
    });
  };
  /** 足もとの地面のいちばん高いところ */
  const groundHi = (ix: number, iz: number) => {
    let hi = -Infinity;
    for (let a = 0; a <= 2; a++) for (let b = 0; b <= 2; b++) hi = Math.max(hi, heightAt(ix + 0.05 + a * 0.45, iz + 0.05 + b * 0.45));
    return hi;
  };
  const holdB = (b: Block) => {
    if (blockY(b) > groundHi(b.ix, b.iz) + 0.3) return;
    tr.hold(b.ix, b.iz, b.ix + 1, b.iz + 1, 1);
    held.add(b);
  };
  const unholdB = (b: Block) => { if (held.delete(b)) tr.hold(b.ix, b.iz, b.ix + 1, b.iz + 1, -1); };
  const solidAt = (x: number, y: number, z: number) => {
    if (!blocks.count) return false;
    const b = blocks.at(x, y, z);
    return !!b && BLOCKS[b.t].solid;
  };
  // たいまつとランプの光(近いものから順に、いくつかだけ灯す)
  const blockLights = Array.from({ length: 4 }, () => {
    const l = new THREE.PointLight(0xffa850, 0, 16, 1.5);
    scene.add(l);
    return l;
  });

  // ---- 狙う場所の印 ----
  const RING = 48;
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((RING + 1) * 3), 3));
  const ringMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, fog: false });
  const ring = new THREE.Line(ringGeo, ringMat);
  ring.renderOrder = 10;
  ring.frustumCulled = false;
  scene.add(ring);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, fog: false }));
  dot.renderOrder = 10;
  scene.add(dot);
  const ghostMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, fog: false });
  const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03)), ghostMat);
  ghost.renderOrder = 10;
  ghost.frustumCulled = false;
  ghost.visible = false;
  scene.add(ghost);

  // ---- 砂粒 ----
  let grains = new Grains(GRAINS[gfx.level].max);
  scene.add(grains.points);
  let grainLevel = gfx.level;

  // ---- 主人公 ----
  const rig = makeRig();
  scene.add(rig.root);
  let player: PlayerState = newPlayer(SPAWN[0], heightAt(...SPAWN), SPAWN[1]);

  // ---- ミニマップ ----
  const MAPN = 256;
  const mapImg = document.createElement("canvas");
  mapImg.width = mapImg.height = MAPN;
  const drawMapImg = () => {
    const g = mapImg.getContext("2d")!;
    const img = g.createImageData(MAPN, MAPN);
    const st = N / MAPN;
    for (let j = 0; j < MAPN; j++) for (let i = 0; i < MAPN; i++) {
      const k = Math.floor(j * st) * N + Math.floor(i * st);
      const hh = tr.h[k];
      let c0: number, c1: number, c2: number;
      if (hh < WATER) { c0 = 60; c1 = 140; c2 = 170; }
      else {
        const m = tr.mat(k), col = MAT_COL[m];
        const k1 = Math.min(k + N + 1, N * N - 1);
        const shade = clamp(1 + (tr.h[k] - tr.h[k1]) * 0.35 + (hh - 10) * 0.012, 0.55, 1.35);
        c0 = col.r * 255 * shade; c1 = col.g * 255 * shade; c2 = col.b * 255 * shade;
      }
      const o = (j * MAPN + i) * 4;
      img.data[o] = c0; img.data[o + 1] = c1; img.data[o + 2] = c2; img.data[o + 3] = 235;
    }
    g.putImageData(img, 0, 0);
  };
  drawMapImg();

  const sound = new Sound();
  sound.muted = opts.muted;

  // ---- 生き物と畑 ----
  const LIGHT_ITEMS = new Set<ItemId>(["torch", "lamp", "furnace", "crystalc"]);
  const life = new Life(scene, {
    height: heightAt,
    floor: (x, z, y, rr) => { const t = heightAt(x, z), b = blocks.floorAt(x, z, rr, y); return b > t ? b : t; },
    wall: (x, z, y, rr, hh) => blocks.hits(x, z, rr, y, hh, 0.6),
    lit: (x, z, rr) => lightBlocks.some((b) => LIGHT_ITEMS.has(BLOCKS[b.t].item) && Math.abs(b.ix + 0.5 - x) < rr && Math.abs(b.iz + 0.5 - z) < rr),
  });
  const farm = new Farm(scene);
  let nightNow = 0;

  const input: Input = { mx: 0, mz: 0, run: false, jump: false, dig: false, pile: false, sneak: false };
  let camYaw = Math.PI * 0.15, camPitch = 0.38, camDist = 7.5, camDistNow = 7.5, lastLook = -10;
  const edge = edges();
  let started = false, done = false, playTime = 0, clock = 0, dayT = 0.32;
  let toast: string | null = null, toastT = 0, toastKey = "", toastCool = 0;
  let prevJump = false, size = 1, mode: Hud["mode"] = null, signal = 0, beepT = 0, crunchT = 0, terrainChanged = false;
  let mouseDig = false, mousePile = false, menuOpen = false;
  let stock: Stock = {}, slot = 0, fp = false, progress = 0, placeCool = 0;
  let bar: (Held | null)[] = ["shovel", ...Array<null>(BAR_SIZE - 1).fill(null)];
  const heldItem = (): Held | null => bar[slot] ?? null;
  let guide: GuideState = newGuide(), guideDir: number | null = null, guideDist: number | null = null, guideT = 0;
  const picks = new Map<ItemId, { n: number; t: number }>();
  let eatT = 0, nightWarn = -1, sneakNow = 0, lockClick = false;
  let ups = new Set<Upgrade>();
  // 冒険のための体力(20 でハート10個)とおなか(20 で満腹)
  let play: Play = "survival", hp = 20, food = 20, dead = false, regenT = 0, starveT = 0, minVy = 0, hurtFlash = 0;
  let bed: [number, number] | null = null;
  let trade: Trade | null = null;
  let nearFurnace = false, cave = 0, hitCool = 0, seedAcc = 0, birdT = 4, cricketT = 2, prevPile = false, knockX = 0, knockZ = 0, farmT = 0;
  const hinted = new Set<number>();
  const free = () => play === "free";
  let progKey: unknown = null;
  const oreAcc = [0, 0, 0, 0];
  const ORE_ITEM: ItemId[] = ["stone", "iron", "gold", "crystal"];
  const ORE_VOL = 0.5; // これだけ岩を掘ると鉱石が1つ
  const TREE_NAME = ["ヤシの木", "アカシアの木", "枯れ木"];
  const found = () => tobjs.filter((o) => o.got).length;
  const level = () => Math.min(8, Math.floor(found() / 3));
  const cap = () => 8 + level() * 3 + (ups.has("bigBag") ? 10 : 0) + (free() ? 9000 : 0);
  const volRate = () => (2.1 + level() * 0.45) * (ups.has("ironShovel") ? 1.7 : 1) * (free() ? 2 : 1);
  type Aim =
    | { kind: "ground"; x: number; y: number; z: number }
    | { kind: "block"; x: number; y: number; z: number; b: Block; n: [number, number, number] }
    | { kind: "tree"; x: number; y: number; z: number; tree: Tree }
    | { kind: "mob"; x: number; y: number; z: number; c: Creature };
  let aim: Aim | null = null;
  let nearTrees: Tree[] = [];

  const say = (text: string, t = 2.6, key = text) => {
    if (key === toastKey && toastCool > 0) return;
    toast = text; toastT = t; toastKey = key; toastCool = t + 1.5;
  };

  // ---- 視点の操作(island と同じ) ----
  const drags = new Map<number, { x: number; y: number }>();
  const locked = () => document.pointerLockElement === cv;
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse") {
      if (!started || menuOpen) return;
      if (!locked()) {
        const canLock = typeof cv.requestPointerLock === "function";
        try { const p = cv.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* 使えない環境ではドラッグで視点を動かす */ }
        // 視点を固定するための最初のクリックでは掘らない。固定できない環境では、押している間は掘る/置く
        if (canLock) lockClick = true;
        else { if (e.button === 0) mouseDig = true; if (e.button === 2) mousePile = true; }
      }
      if (e.button !== 0 && e.button !== 2) return;
    }
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { cv.setPointerCapture(e.pointerId); } catch { /* 何もしない */ }
  };
  const onDocDown = (e: MouseEvent) => {
    if (!locked() || menuOpen || lockClick) return;
    if (e.button === 0) mouseDig = true;
    if (e.button === 2) mousePile = true;
  };
  const onDocUp = (e: MouseEvent) => {
    lockClick = false;
    if (e.button === 0) mouseDig = false;
    if (e.button === 2) mousePile = false;
  };
  const onLockMove = (e: MouseEvent) => { if (locked()) look(-e.movementX * 0.26, e.movementY * 0.26); };
  const onLockChange = () => { if (!locked()) { mouseDig = false; mousePile = false; } opts.onLock?.(locked()); };
  const onMove = (e: PointerEvent) => {
    const d = drags.get(e.pointerId);
    if (!d || (e.pointerType === "mouse" && locked())) return;
    const k = e.pointerType === "mouse" ? 0.45 : 0.7;
    look(-(e.clientX - d.x) * k, (e.clientY - d.y) * k);
    d.x = e.clientX; d.y = e.clientY;
  };
  const onUp = (e: PointerEvent) => {
    drags.delete(e.pointerId);
    if (e.pointerType === "mouse" && !locked()) { mouseDig = false; mousePile = false; }
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    // 視点を固定しているときは持ち物の切りかえ、そうでなければカメラの距離
    if (locked() || fp) setSlot(slot + Math.sign(e.deltaY));
    else camDist = clamp(camDist * (1 + Math.sign(e.deltaY) * 0.1), 3, 16);
  };
  const onCtx = (e: Event) => e.preventDefault();
  cv.addEventListener("pointerdown", onDown);
  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerup", onUp);
  cv.addEventListener("pointercancel", onUp);
  cv.addEventListener("wheel", onWheel, { passive: false });
  cv.addEventListener("contextmenu", onCtx);
  document.addEventListener("mousedown", onDocDown);
  document.addEventListener("mouseup", onDocUp);
  document.addEventListener("mousemove", onLockMove);
  document.addEventListener("pointerlockchange", onLockChange);
  let lookK = 1, lookInv = 1;
  function look(dx: number, dy: number) {
    if (started) guide.looked += (Math.abs(dx) + Math.abs(dy)) * 0.01 * lookK;
    camYaw += dx * 0.01 * lookK;
    camPitch = clamp(camPitch + dy * 0.01 * lookK * lookInv, fp ? -1.35 : -0.3, fp ? 1.45 : 1.35);
    lastLook = clock;
  }

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    gfx.resize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    grains.uniforms.scale.value = (h * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const save = () => {
    const st: Stock = {};
    for (const [k, v] of Object.entries(stock)) if (v && v > 1e-4) st[k as ItemId] = Math.round(v * 100) / 100;
    const s: Save = {
      found: tobjs.filter((o) => o.got).map((o) => o.t.id), time: Math.round(playTime * 10) / 10,
      pos: [Math.round(player.x * 10) / 10, Math.round(player.z * 10) / 10],
      stock: st,
      chopped: trees.filter((t) => t.chopped).map((t) => t.id),
      up: { shovel: ups.has("ironShovel"), bag: ups.has("bigBag") },
      ups: [...ups], play, hp: Math.round(hp * 10) / 10, food: Math.round(food * 10) / 10, world: WORLD_VERSION,
      day: Math.round(dayT * 1000) / 1000,
      bar: [...bar],
      guide: { ...guide, walked: Math.round(guide.walked), looked: Math.round(guide.looked * 10) / 10 },
    };
    if (blocks.count) s.blocks = blocks.encode();
    if (bed) s.bed = bed;
    if (farm.crops.length) s.crops = farm.encode();
    if (terrainChanged || lastTerrain) {
      if (terrainChanged) { lastTerrain = tr.encode(); terrainChanged = false; }
      s.terrain = lastTerrain;
    }
    onSave(s);
  };
  let lastTerrain = "";

  const partOfDay = () => {
    const h = (dayT * 24 + 24) % 24;
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    const part = h < 5 ? "夜" : h < 8 ? "朝" : h < 16 ? "昼" : h < 19 ? "夕方" : "夜";
    return { clock: `${hh}:${String(mm).padStart(2, "0")}`, part };
  };

  const aimInfo = (): Hud["aim"] => {
    if (!aim || !started) return null;
    if (aim.kind === "block") return { what: ITEM_NAME[BLOCKS[aim.b.t].item], depth: 0 };
    if (aim.kind === "tree") return { what: TREE_NAME[aim.tree.kind], depth: 0 };
    if (aim.kind === "mob") return { what: aim.c.kind === "villager" ? VILLAGERS[aim.c.vi].name : KIND_NAME[aim.c.kind], depth: 0 };
    const crop = cropAt(aim);
    if (crop) return { what: crop.g >= 1 ? "砂麦(実った)" : `砂麦(育ち ${Math.floor(crop.g * 100)}%)`, depth: 0 };
    const k = tr.idx(aim.x, aim.z), m = tr.mat(k);
    let what: string = MAT_NAME[m];
    if (m === MAT.ROCK) {
      const o = oreAt(aim.x, tr.h[k] - 0.15, aim.z);
      if (o) what = `${ORE_NAME[o]}の鉱脈`;
    }
    return { what, depth: Math.max(0, Math.round((tr.h0[k] - tr.h[k]) * 10) / 10) };
  };
  let guideTX = NaN, guideTZ = NaN;
  const wrapA = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const emit = () => {
    const pd = partOfDay();
    tidyBar();
    if (Number.isFinite(guideTX)) {
      const dx = guideTX - player.x, dz = guideTZ - player.z;
      guideDist = Math.hypot(dx, dz);
      guideDir = guideDist < 4 ? null : wrapA(Math.atan2(-dx, -dz) - camYaw);
    } else { guideDir = null; guideDist = null; }
    onHud({
      started, found: found(), total: tobjs.length, time: playTime, clock: pd.clock, part: pd.part,
      bag: soilOf(stock), cap: cap(), level: level(), size, signal, aim: aimInfo(), toast, done, swimming: player.swimming, mode,
      foundIds: tobjs.filter((o) => o.got).map((o) => o.t.id),
      slot, stock: { ...stock }, fp, progress, ironShovel: ups.has("ironShovel"), bigBag: ups.has("bigBag"), blocks: blocks.count,
      play, hp, food, dead, nearFurnace, trade, ups: [...ups], cave: cave > 0.5, night: nightNow > 0.4,
      bar: [...bar],
      picks: [...picks].map(([item, p]) => ({ item, n: p.n })),
      guide: free() || !started || guide.step >= STEPS.length ? null
        : { i: guide.step, prog: STEPS[guide.step].prog?.(guideCtx()) ?? null, dir: guideDir, dist: guideDist },
    });
  };

  const drawMini = () => {
    if (!mini) return;
    const g = mini.getContext("2d");
    if (!g) return;
    const W = mini.width;
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = "#c9a46a"; g.fillRect(0, 0, W, W);
    const R = 64, k = W / (R * 2), px = MAPN / SIZE;
    g.imageSmoothingEnabled = true;
    g.drawImage(mapImg, (player.x - R + HALF) * px, (player.z - R + HALF) * px, R * 2 * px, R * 2 * px, 0, 0, W, W);
    // 建てたもの
    if (blocks.count) {
      g.fillStyle = "rgba(90,60,40,0.85)";
      for (const b of blocks.all()) {
        const x = (b.ix - player.x) * k + W / 2, z = (b.iz - player.z) * k + W / 2;
        if (x < -2 || z < -2 || x > W || z > W) continue;
        g.fillRect(x, z, Math.max(1.5, k), Math.max(1.5, k));
      }
    }
    // キャンプ
    const cx = (SPAWN[0] - player.x) * k + W / 2, cz = (SPAWN[1] - player.z) * k + W / 2;
    g.fillStyle = "#c2410c"; g.fillRect(cx - 3, cz - 3, 6, 6);
    // 掘り出したけれど拾っていないお宝
    for (const o of tobjs) {
      if (o.got || !o.open) continue;
      const x = (o.t.x - player.x) * k + W / 2, z = (o.t.z - player.z) * k + W / 2;
      g.fillStyle = "#ffe27a"; g.beginPath(); g.arc(x, z, 3, 0, Math.PI * 2); g.fill();
    }
    // 星読みに教わったお宝のありか
    for (const o of tobjs) {
      if (o.got || !hinted.has(o.t.id)) continue;
      let x = (o.t.x - player.x) * k, z = (o.t.z - player.z) * k;
      const d = Math.hypot(x, z), lim = W / 2 - 8;
      if (d > lim) { x *= lim / d; z *= lim / d; }
      g.strokeStyle = "#d9a8ff"; g.lineWidth = 2;
      g.beginPath(); g.arc(x + W / 2, z + W / 2, 5 + Math.sin(clock * 4) * 1.2, 0, Math.PI * 2); g.stroke();
    }
    // 「やること」の目的地
    if (Number.isFinite(guideTX)) {
      let x = (guideTX - player.x) * k, z = (guideTZ - player.z) * k;
      const d = Math.hypot(x, z), lim = W / 2 - 8;
      if (d > lim) { x *= lim / d; z *= lim / d; }
      g.strokeStyle = "#ffd23f"; g.lineWidth = 2.5;
      g.beginPath(); g.arc(x + W / 2, z + W / 2, 5.5 + Math.sin(clock * 5) * 1.3, 0, Math.PI * 2); g.stroke();
    }
    // 生き物
    for (const c of life.list) {
      const x = (c.x - player.x) * k + W / 2, z = (c.z - player.z) * k + W / 2;
      if (x < 0 || z < 0 || x > W || z > W) continue;
      g.fillStyle = c.kind === "shade" ? "#ff4d4d" : c.kind === "villager" ? "#7fc8ff" : "#fff6e0";
      g.beginPath(); g.arc(x, z, c.kind === "shade" ? 2.6 : 2, 0, Math.PI * 2); g.fill();
    }
    g.translate(W / 2, W / 2);
    g.rotate(-player.yaw + Math.PI);
    g.fillStyle = "#0f766e"; g.strokeStyle = "#fff"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2.5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();
    g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 2;
    g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#fff"; g.font = "bold 10px sans-serif"; g.textAlign = "center"; g.fillText("N", W / 2, 12);
  };

  const refreshTreasures = () => {
    for (const o of tobjs) {
      if (o.got) continue;
      const open = isOpen(o);
      if (open && !o.open) say(`何か見えてきた…(${o.t.name}?)`, 2.2, "open" + o.t.id);
      o.open = open;
      o.sp.visible = open;
    }
  };

  let lastRegion = "";
  const nearestRegion = (lim: number) => {
    let best = "", bd = lim;
    for (const g of REGIONS) { const d = Math.hypot(g.x - player.x, g.z - player.z); if (d < bd) { bd = d; best = g.name; } }
    return best;
  };
  const checkRegion = (silent: boolean) => {
    if (lastRegion) {
      const g = REGIONS.find((q) => q.name === lastRegion);
      if (g && Math.hypot(g.x - player.x, g.z - player.z) > 58) lastRegion = "";
    }
    if (lastRegion) return;
    const n = nearestRegion(42);
    if (!n) return;
    lastRegion = n;
    if (!silent) say(n, 2.6, "rg" + n);
  };

  const start = (sv: Save | null, pl?: Play) => {
    sound.init();
    sound.ctx?.resume().catch(() => {});
    tr.reset();
    blocks.clear();
    held.clear();
    lastTerrain = "";
    if (sv?.terrain && tr.decode(sv.terrain)) lastTerrain = sv.terrain;
    if (sv?.blocks) for (const b of blocks.decode(sv.blocks)) holdB(b);
    // 集落の家と地下道(はじめからのときと、まだ建っていない古い保存のとき)
    if (!sv || (sv.world ?? 0) < WORLD_VERSION) {
      for (const w of worldBlocks()) { const b = blocks.add(w.t, w.ix, w.iz, w.yq); if (b) holdB(b); }
    }
    const chopped = new Set(sv?.chopped ?? []);
    for (const t of trees) { t.chopped = chopped.has(t.id); t.d.hidden = t.chopped; }
    refreshDirty();
    drawMapImg();
    for (const d of decos) placeDeco(d);
    const ids = new Set(sv?.found ?? []);
    tobjs.forEach((o) => { o.got = ids.has(o.t.id); o.g.visible = !o.got; });
    hinted.clear();
    refreshTreasures();
    playTime = sv?.time ?? 0;
    play = sv ? (sv.play ?? "survival") : (pl ?? "survival");
    ups = new Set((sv?.ups ?? []).filter((u) => (UPGRADES as string[]).includes(u)));
    if (sv?.up?.shovel) ups.add("ironShovel");
    if (sv?.up?.bag) ups.add("bigBag");
    stock = {};
    if (sv?.stock) for (const [k, v] of Object.entries(sv.stock)) if (k in ITEM_NAME && typeof v === "number" && v > 0 && Number.isFinite(v)) stock[k as ItemId] = v;
    if (!sv) stock = { dates: 4 };
    const oldBag = (sv as { bag?: number } | null)?.bag;
    if (typeof oldBag === "number" && oldBag > 0) stock.sand = (stock.sand ?? 0) + oldBag;
    refill();
    hp = clamp(sv?.hp ?? 20, 1, 20); food = clamp(sv?.food ?? 20, 0, 20);
    dead = false; regenT = 0; starveT = 0; knockX = 0; knockZ = 0; hurtFlash = 0;
    bed = sv?.bed ?? null;
    trade = null;
    if (typeof sv?.day === "number" && Number.isFinite(sv.day)) dayT = ((sv.day % 1) + 1) % 1;
    else dayT = 0.27; // 朝からはじめる
    // 下の列
    const okHeld = (v: unknown): v is Held => v === "shovel" || (typeof v === "string" && v in ITEM_NAME && holdable(v as ItemId));
    if (Array.isArray(sv?.bar)) bar = Array.from({ length: BAR_SIZE }, (_, i) => (okHeld(sv.bar![i]) ? (sv.bar![i] as Held) : null));
    else if (free()) bar = [...FREE_BAR];
    else {
      bar = ["shovel", ...Array<null>(BAR_SIZE - 1).fill(null)];
      for (const k of Object.keys(stock) as ItemId[]) if (holdable(k)) putInBar(k);
    }
    tidyBar();
    slot = 0;
    // 案内(古い保存では、いま持っているものを手に入れたことにする)
    guide = sv?.guide ? decodeGuide(sv.guide) : newGuide();
    if (sv && !sv.guide) { guide.got = { ...stock }; guide.walked = 10; guide.looked = 2; }
    picks.clear();
    eatT = 0; nightWarn = -1;
    farm.decode(sv?.crops ?? "");
    farm.sync(heightAt);
    for (const c of [...life.list]) if (c.kind !== "villager") life.remove(c);
    oreAcc.fill(0);
    seedAcc = 0;
    progress = 0; progKey = null;
    done = tobjs.every((o) => o.got);
    const [px, pz] = sv?.pos ?? SPAWN;
    player = newPlayer(px, heightAt(px, pz), pz);
    player.y = groundP(px, pz);
    camYaw = Math.PI * 0.15; camPitch = 0.38; camDist = 7.5; camDistNow = 7.5;
    prevJump = true;
    started = true;
    terrainChanged = false;
    blocksVer = -1;
    syncBlocks();
    lastRegion = "";
    checkRegion(true);
    if (!sv) say(free() ? "自由に建てるモード。材料は減らず、敵も出ません" : "まずは上の「やること」のとおりに進めてみよう", 5);
    emit();
  };
  /** 自由に建てるモードでは、土のほかの材料をいつもいっぱいにしておく */
  const refill = () => {
    if (!free()) return;
    for (const k of Object.keys(ITEM_NAME) as ItemId[]) if (!SOIL.includes(k) && (stock[k] ?? 0) < 500) stock[k] = 999;
  };

  // カメラは主人公にしっかりついていく。地面やブロックにめりこむときだけ近づける
  const camTarget = new THREE.Vector3();
  let camTY = 0;
  const placeCamera = (dt: number, snap = false) => {
    camTY = snap ? player.y : camTY + (player.y - camTY) * (1 - Math.exp(-dt * 12));
    const cp = Math.cos(camPitch), spch = Math.sin(camPitch);
    if (fp) {
      const ey = player.y + (player.swimming ? 1.1 : 1.62 - sneakNow * 0.32);
      camera.position.set(player.x, ey, player.z);
      camera.lookAt(player.x - Math.sin(camYaw) * cp, ey - spch, player.z - Math.cos(camYaw) * cp);
      return;
    }
    camTarget.set(player.x, camTY + 1.55, player.z);
    let dist = camDist;
    for (let i = 1; i <= 14; i++) {
      const t = (i / 14) * camDist;
      const x = camTarget.x + Math.sin(camYaw) * cp * t, z = camTarget.z + Math.cos(camYaw) * cp * t, y = camTarget.y + spch * t;
      if (y < heightAt(x, z) + 0.45 || solidAt(x, y, z)) { dist = Math.max(1.1, t - camDist / 14); break; }
    }
    camDistNow = snap || dist < camDistNow ? dist : camDistNow + (dist - camDistNow) * (1 - Math.exp(-dt * 3));
    const dd = camDistNow;
    camera.position.set(camTarget.x + Math.sin(camYaw) * cp * dd, camTarget.y + spch * dd, camTarget.z + Math.cos(camYaw) * cp * dd);
    const gnd = heightAt(camera.position.x, camera.position.z);
    camera.position.y = Math.max(camera.position.y, gnd + 0.35, gnd < WATER ? WATER + 0.3 : -99);
    camera.lookAt(camTarget);
  };

  /** 画面の真ん中が指すもの(ブロック・木・地面)。遠すぎるときは足もとの少し前の地面 */
  const dir = new THREE.Vector3();
  const findAim = (): Aim => {
    camera.getWorldDirection(dir);
    const o = camera.position;
    const ex = player.x, ey = player.y + 1.3, ez = player.z;
    const maxT = (fp ? 0 : camDistNow) + REACH + 1.5;
    const STEP = 0.06;
    let px = o.x, py = o.y, pz = o.z;
    const hitC = life.ray(o, dir, maxT);
    for (let t = STEP; t <= maxT; t += STEP) {
      const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
      if (hitC && t >= hitC.t) {
        if (Math.hypot(x - ex, y - ey, z - ez) > REACH + 0.8) break;
        return { kind: "mob", x, y, z, c: hitC.c };
      }
      const b = blocks.count ? blocks.at(x, y, z) : null;
      if (b) {
        if (Math.hypot(x - ex, y - ey, z - ez) > REACH + 0.6) break;
        // どの面から入ったか(いちばん最近こえた面)
        const y0 = blockY(b);
        let best = Infinity, n: [number, number, number] = [0, 1, 0];
        const face = (cross: boolean, d: number, comp: number, nn: [number, number, number]) => {
          if (!cross) return;
          const tt = d / Math.max(1e-6, Math.abs(comp));
          if (tt < best) { best = tt; n = nn; }
        };
        face(py >= y0 + 1, Math.abs(y - (y0 + 1)), dir.y, [0, 1, 0]);
        face(py < y0, Math.abs(y - y0), dir.y, [0, -1, 0]);
        face(px < b.ix, Math.abs(x - b.ix), dir.x, [-1, 0, 0]);
        face(px >= b.ix + 1, Math.abs(x - b.ix - 1), dir.x, [1, 0, 0]);
        face(pz < b.iz, Math.abs(z - b.iz), dir.z, [0, 0, -1]);
        face(pz >= b.iz + 1, Math.abs(z - b.iz - 1), dir.z, [0, 0, 1]);
        return { kind: "block", x, y, z, b, n };
      }
      for (const tree of nearTrees) {
        if (tree.chopped) continue;
        const dx = x - tree.d.x, dz = z - tree.d.z;
        if (dx * dx + dz * dz > 0.3) continue;
        const g = heightAt(tree.d.x, tree.d.z);
        if (y < g - 0.3 || y > g + tree.h) continue;
        if (Math.hypot(x - ex, y - ey, z - ez) > REACH + 0.6) { t = maxT; break; }
        return { kind: "tree", x, y, z, tree };
      }
      if (y < heightAt(x, z)) {
        let a = t - STEP, bb = t;
        for (let i = 0; i < 6; i++) {
          const m = (a + bb) / 2;
          if (o.y + dir.y * m < heightAt(o.x + dir.x * m, o.z + dir.z * m)) bb = m; else a = m;
        }
        const hx = o.x + dir.x * bb, hz = o.z + dir.z * bb, hy = heightAt(hx, hz);
        const hd = Math.hypot(hx - player.x, hz - player.z), vd = Math.abs(hy - player.y);
        if (hd <= REACH && vd < 5.5 && hd > (fp ? 0.25 : 0.6)) return { kind: "ground", x: hx, y: hy, z: hz };
        break;
      }
      px = x; py = y; pz = z;
    }
    const fx = player.x + Math.sin(player.yaw) * 2.2, fz = player.z + Math.cos(player.yaw) * 2.2;
    return { kind: "ground", x: fx, y: heightAt(fx, fz), z: fz };
  };

  /** ブロックを置く場所 */
  const cropAt = (a: Aim | null): Crop | null => (a && a.kind === "ground" ? farm.near(a.x, a.z, 0.6) : null);
  const placeTarget = () => {
    if (!aim || aim.kind === "tree" || aim.kind === "mob") return null;
    if (aim.kind === "block") {
      const [nx, ny, nz] = aim.n;
      return { ix: aim.b.ix + nx, iz: aim.b.iz + nz, yq: aim.b.yq + ny * 4 };
    }
    const ix = Math.floor(aim.x), iz = Math.floor(aim.z);
    let lo = Infinity, hi = -Infinity;
    for (let a = 0; a <= 2; a++) for (let b = 0; b <= 2; b++) {
      const hh = heightAt(ix + 0.05 + a * 0.45, iz + 0.05 + b * 0.45);
      lo = Math.min(lo, hh); hi = Math.max(hi, hh);
    }
    let yq = Math.round(((lo + hi) / 2) * 4);
    const col = blocks.column(ix, iz);
    if (col) for (const b of col) if (Math.abs(b.yq - yq) < 4) yq = b.yq + 4;
    return { ix, iz, yq };
  };
  const canPlace = (p: { ix: number; iz: number; yq: number }, t: number) => {
    if (blocks.column(p.ix, p.iz)?.some((b) => Math.abs(b.yq - p.yq) < 4)) return false;
    const y0 = p.yq * 0.25;
    if (BLOCKS[t].solid && player.x + PR > p.ix && player.x - PR < p.ix + 1 && player.z + PR > p.iz && player.z - PR < p.iz + 1 && y0 < player.y + 1.8 && y0 + 1 > player.y) return false;
    const cx = p.ix + 0.5, cy = y0 + 0.5, cz = p.iz + 0.5;
    if (Math.hypot(cx - player.x, cy - (player.y + 1.2), cz - player.z) > REACH + 1) return false;
    if (Math.abs(cx) > HALF - 4 || Math.abs(cz) > HALF - 4 || y0 > 120 || y0 < -20) return false;
    return true;
  };

  const drawRing = () => {
    ring.visible = false; dot.visible = false; ghost.visible = false;
    if (!aim || !started || menuOpen) return;
    const item = heldItem();
    if (isBlockItem(item) && mode !== "break" && mode !== "chop" && aim.kind !== "tree" && aim.kind !== "mob") {
      const p = placeTarget();
      if (!p) return;
      ghost.visible = true;
      ghost.scale.setScalar(1);
      ghost.position.set(p.ix + 0.5, p.yq * 0.25 + 0.5, p.iz + 0.5);
      ghostMat.color.set(canPlace(p, blockOf(item)) ? 0x8fd0ff : 0xff6b6b);
      return;
    }
    if (aim.kind === "block") {
      ghost.visible = true;
      ghost.scale.setScalar(1 - progress * 0.12);
      ghost.position.set(aim.b.ix + 0.5, blockY(aim.b) + 0.5, aim.b.iz + 0.5);
      ghostMat.color.set(mode === "break" ? 0xff8a3d : 0xffd27a);
      return;
    }
    const crop = cropAt(aim);
    const cxz = aim.kind === "tree" ? { x: aim.tree.d.x, z: aim.tree.d.z } : aim.kind === "mob" ? { x: aim.c.x, z: aim.c.z } : crop ? crop : aim;
    ring.visible = true; dot.visible = aim.kind === "ground" && !crop;
    const rr = aim.kind === "tree" ? 0.75 * (1 - progress * 0.3) : aim.kind === "mob" ? BODY[aim.c.kind].r + 0.2 : crop ? 0.45 : item === "seeds" ? 0.35 : SIZES[size];
    const p = ringGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i <= RING; i++) {
      const a = (i / RING) * Math.PI * 2;
      const x = cxz.x + Math.cos(a) * rr, z = cxz.z + Math.sin(a) * rr;
      p.setXYZ(i, x, heightAt(x, z) + 0.06, z);
    }
    p.needsUpdate = true;
    dot.position.set(cxz.x, heightAt(cxz.x, cxz.z) + 0.06, cxz.z);
    const m = tr.mat(tr.idx(cxz.x, cxz.z));
    ringMat.color.set(aim.kind === "mob" ? (aim.c.kind === "villager" ? 0x8fd0ff : 0xff6b6b) : crop ? 0xf2d35a : item === "seeds" ? 0x9ee26b
      : aim.kind === "tree" ? 0x9ee26b : mode === "pile" ? 0x8fd0ff : m === MAT.ROCK ? 0xb8b8b8 : mode === "dig" ? 0xffb347 : 0xffffff);
  };

  const tmpCol = new THREE.Color();
  const colOf = (m: number) => tmpCol.copy(MAT_COL[m]).convertSRGBToLinear();
  const burst = (x: number, y: number, z: number, color: number, n: number, size0 = 0.08) => {
    const c = new THREE.Color(color).convertSRGBToLinear();
    const k = GRAINS[gfx.level].flow;
    for (let i = 0; i < Math.max(4, n * k); i++) {
      grains.spawn(x + (Math.random() - 0.5) * 0.8, y + (Math.random() - 0.5) * 0.8, z + (Math.random() - 0.5) * 0.8,
        (Math.random() - 0.5) * 5, 2 + Math.random() * 4, (Math.random() - 0.5) * 5, c, size0 + Math.random() * 0.05, 1.1);
    }
  };
  const add = (k: ItemId, v: number) => {
    stock[k] = (stock[k] ?? 0) + v;
    if (v <= 0) return;
    guide.got[k] = (guide.got[k] ?? 0) + v;
    const p = picks.get(k);
    picks.delete(k); // 新しいものを下に
    picks.set(k, { n: (p?.n ?? 0) + v, t: 2.6 });
    if (holdable(k)) putInBar(k);
  };

  let reapLock = false;
  const bedBlock = () => (bed ? blocks.column(Math.floor(bed[0]), Math.floor(bed[1]))?.find((b) => BLOCKS[b.t].item === "bed") ?? null : null);
  const openChest = (b: Block) => {
    const loot = chestLoot(b.ix, b.iz);
    unholdB(b);
    blocks.remove(b);
    for (const [k, v] of Object.entries(loot)) add(k as ItemId, v as number);
    burst(b.ix + 0.5, blockY(b) + 0.7, b.iz + 0.5, 0xf2c94c, 50, 0.07);
    sound.chime();
    say(`宝箱をあけた: ${stockText(loot, ITEM_NAME)}`, 4, `chest${b.ix},${b.iz}`);
    save();
  };
  const useBed = (b: Block) => {
    bed = [b.ix + 0.5, b.iz + 0.5];
    if (nightNow > 0.35) {
      dayT = 0.27;
      life.crumbleAll([]);
      if (!free()) hp = Math.min(20, hp + 6);
      sound.sleep();
      say("ぐっすり眠って朝になった。ここが目をさます場所になった", 3.6, "sleep");
    } else say("ここを目をさます場所にした(夜に使うと朝まで眠れます)", 3, "bedset");
    save();
  };
  const canPay = (g: Stock) => free() || Object.entries(g).every(([k, v]) => (stock[k as ItemId] ?? 0) >= (v as number) - 1e-6);
  const tradeView = (vi: number): Trade => ({
    vi, name: VILLAGERS[vi].name,
    offers: VILLAGERS[vi].offers.map((o) => ({ give: stockText(o.give, ITEM_NAME), get: o.get === "hint" ? "お宝のありか" : stockText(o.get, ITEM_NAME), ok: canPay(o.give) })),
  });
  const openTrade = (vi: number) => {
    trade = tradeView(vi);
    menuOpen = true;
    mouseDig = false; mousePile = false;
    if (locked()) document.exitPointerLock();
    sound.squeak();
    emit();
  };
  const DIRS = ["北", "北東", "東", "南東", "南", "南西", "西", "北西"];
  /** まだ見つけていない、いちばん近いお宝に印をつける */
  const giveHint = () => {
    let best: TObj | null = null, bd = Infinity;
    for (const o of tobjs) {
      if (o.got || hinted.has(o.t.id)) continue;
      const d = Math.hypot(o.t.x - player.x, o.t.z - player.z);
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) return false;
    hinted.add(best.t.id);
    const ang = Math.atan2(best.t.x - player.x, -(best.t.z - player.z));
    const di = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
    say(`「${DIRS[di]}へ${Math.round(bd)}mほどの砂の下に、何かが眠っている」地図に印をつけた`, 5, "hint");
    return true;
  };

  // ---- 掘る・こわす・木を切る・盛る・置く ----
  const act = (dt: number, dig: boolean, pile: boolean) => {
    mode = null;
    if (placeCool > 0) placeCool -= dt;
    if (hitCool > 0) hitCool -= dt;
    const press = pile && !prevPile;
    prevPile = pile;
    if (!dig) reapLock = false;
    if (!aim || menuOpen) { progress = 0; progKey = null; return; }
    const gs = GRAINS[gfx.level].flow;
    // 生き物: たたく、集落の人とは話す
    if (aim.kind === "mob") {
      progress = 0; progKey = null;
      const c = aim.c;
      if (dig) {
        mode = "hit";
        if (c.kind === "villager") { say(`${VILLAGERS[c.vi].name}です。右クリック(置く)で話しかけよう`, 2.4, "vtalk"); return; }
        if (hitCool > 0) return;
        hitCool = 0.45;
        const dmg = ups.has("ironSword") ? 3 : ups.has("stoneSword") ? 2 : 1;
        sound.hit();
        burst(c.x, c.y + BODY[c.kind].h * 0.6, c.z, c.kind === "shade" ? 0x3a2e3c : 0xc8a676, 14, 0.06);
        if (c.kind !== "shade") sound.squeak();
        if (life.hurt(c, dmg, player.x, player.z)) {
          const drop = DROPS[c.kind];
          for (const [k, v] of Object.entries(drop)) add(k as ItemId, v as number);
          burst(c.x, c.y + 0.8, c.z, c.kind === "shade" ? 0x4a3a50 : 0xd8c39a, c.kind === "shade" ? 70 : 30, 0.09);
          if (c.kind === "shade") sound.crumble();
          say(`${KIND_NAME[c.kind]}をたおした(${stockText(drop, ITEM_NAME)})`, 2.4, "kill" + c.kind);
          save();
        }
        return;
      }
      if (press && c.kind === "villager") openTrade(c.vi);
      return;
    }
    // 寝床と宝箱は使う(右クリック)
    if (press && aim.kind === "block") {
      const it = BLOCKS[aim.b.t].item;
      if (it === "bed") { useBed(aim.b); return; }
      if (it === "chest") { openChest(aim.b); return; }
    }
    if (dig && aim.kind === "block" && BLOCKS[aim.b.t].item === "chest") { openChest(aim.b); return; }
    if (dig && aim.kind === "block") {
      mode = "break";
      const b = aim.b, def = BLOCKS[b.t];
      if (progKey !== b) { progKey = b; progress = 0; }
      progress += (dt * (ups.has("ironShovel") ? 1.6 : 1) * (free() ? 3 : 1)) / (0.2 + def.hard * 1.1);
      if (crunchT <= 0) { sound.knock(def.hard); crunchT = 0.22; }
      if (progress >= 1) {
        progress = 0; progKey = null;
        if (def.item === "bed" && bed && Math.floor(bed[0]) === b.ix && Math.floor(bed[1]) === b.iz) bed = null;
        unholdB(b);
        blocks.remove(b);
        if (def.drop) for (const [k, v] of Object.entries(def.drop)) add(k as ItemId, v as number);
        else add(def.item, 1);
        if (def.item === "crystalc") { sound.clink(); say("水晶を2個手に入れた", 1.8, "crystalc"); }
        burst(b.ix + 0.5, blockY(b) + 0.5, b.iz + 0.5, def.color, 40);
        sound.crunch(1, 0.3);
      }
      return;
    }
    if (dig && aim.kind === "tree") {
      mode = "chop";
      const tree = aim.tree;
      if (progKey !== tree) { progKey = tree; progress = 0; }
      progress += (dt * (ups.has("ironShovel") ? 1.5 : 1)) / (0.6 + tree.wood * 0.18);
      if (crunchT <= 0) { sound.knock(0.45); crunchT = 0.3; burst(aim.x, aim.y, aim.z, 0x8a6a45, 8, 0.05); }
      if (progress >= 1) {
        progress = 0; progKey = null;
        tree.chopped = true; tree.d.hidden = true;
        placeDeco(tree.d);
        add("wood", tree.wood);
        if (tree.kind === 0) add("dates", 2);
        const g = heightAt(tree.d.x, tree.d.z);
        burst(tree.d.x, g + tree.h * 0.6, tree.d.z, tree.kind === 2 ? 0x7a6650 : 0x5f8236, 70, 0.1);
        sound.crunch(0.4, 0.3);
        say(tree.kind === 0 ? `木を${tree.wood}本と、ナツメヤシの実を2個手に入れた` : `木を${tree.wood}本手に入れた(持ち物 ${Math.round(stock.wood ?? 0)}本)`, 2.2, "wood");
        save();
      }
      return;
    }
    progress = 0; progKey = null;
    if (dig) {
      if (aim.kind !== "ground" || reapLock) return;
      // 畑の砂麦はかりとる
      const crop = cropAt(aim);
      if (crop) {
        mode = "reap";
        reapLock = true;
        farm.take(crop);
        farm.sync(heightAt);
        if (crop.g >= 1) {
          const sd = 1 + (Math.random() < 0.5 ? 1 : 0);
          add("wheat", 2); add("seeds", sd);
          say(`砂麦を2つ、種を${sd}つ手に入れた`, 2, "reap");
        } else { add("seeds", 1); say("まだ育っていなかった(種が1つもどった)", 2, "reap0"); }
        burst(crop.x, heightAt(crop.x, crop.z) + 0.5, crop.z, crop.g >= 1 ? 0xe0b64a : 0x6f9a3a, 20, 0.05);
        sound.crunch(0.3, 0.2);
        save();
        return;
      }
      mode = "dig";
      const rr = SIZES[size], area = (Math.PI * rr * rr) / 2;
      const room = Math.max(0, cap() - soilOf(stock));
      const k = tr.idx(aim.x, aim.z), m0 = tr.mat(k);
      const ore = m0 === MAT.ROCK ? oreAt(aim.x, tr.h[k] - 0.15, aim.z) : 0;
      const vols = tr.dig(aim.x, aim.z, rr, (volRate() / area) * dt, room);
      const soil = vols[0] + vols[1] + vols[2] + vols[3], total = soil + vols[4];
      if (total <= 1e-5) {
        if (m0 === MAT.ROCK) {
          say("ここから下はかたい岩盤で掘れません", 1.8, "bed");
          if (crunchT <= 0) { sound.clink(); crunchT = 0.3; }
        } else if (room <= 0.01) say("バッグがいっぱい。右クリックで土を盛るか、持ち物(E)でブロックにしよう", 3, "full");
        return;
      }
      add("sand", vols[0] + vols[1]); add("dirt", vols[2]); add("clay", vols[3]); add("stone", vols[4]);
      // 土の中には、ときどき砂麦の種がまじっている
      seedAcc += vols[2];
      if (seedAcc >= 1.4) { seedAcc -= 1.4; add("seeds", 1); say("土の中から砂麦の種が出てきた", 2, "seed"); }
      if (ore && vols[4] > 0) {
        oreAcc[ore] += vols[4];
        while (oreAcc[ore] >= ORE_VOL) {
          oreAcc[ore] -= ORE_VOL;
          add(ORE_ITEM[ore], 1);
          sound.clink();
          say(`${ORE_NAME[ore]}を手に入れた!(${Math.round(stock[ORE_ITEM[ore]] ?? 0)}個)`, 2, "ore" + ore);
        }
      }
      terrainChanged = true;
      // 土をすくって背中のバッグへ投げ入れる
      let mm = 0;
      for (let i = 1; i < 5; i++) if (vols[i] > vols[mm]) mm = i;
      const n = Math.min(60, Math.round(total * 260 * gs) + 1);
      const c = ore && vols[4] > soil ? new THREE.Color(ORE_COL[ore]).convertSRGBToLinear() : colOf(mm);
      const y = heightAt(aim.x, aim.z);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = Math.random() * rr;
        const x = aim.x + Math.cos(a) * s, z = aim.z + Math.sin(a) * s;
        const tx = player.x - x, tz = player.z - z;
        grains.spawn(x, y + 0.1, z, tx * 0.9 + (Math.random() - 0.5) * 2, 4 + Math.random() * 4, tz * 0.9 + (Math.random() - 0.5) * 2, c, 0.06 + Math.random() * 0.05, 1.2);
      }
      if (Math.random() < 0.35 * gs) grains.spawn(aim.x, y + 0.3, aim.z, (Math.random() - 0.5) * 1.5, 0.8, (Math.random() - 0.5) * 1.5, colOf(mm), 0.9 + Math.random() * 0.8, 1.4, 0.03);
      if (crunchT <= 0) { if (mm === MAT.ROCK) sound.knock(0.9); else sound.crunch(mm >= 2 ? 1 : 0); crunchT = 0.24; }
      return;
    }
    if (!pile) { eatT = 0; return; }
    const item = heldItem();
    if (item && item !== "shovel" && FOOD[item]) {
      // 食べものを持って押し続けると食べる
      mode = "eat";
      if (free()) { say("自由に建てるモードでは、おなかはへりません", 2, "eatfree"); return; }
      if (food >= 19.5) { say("おなかはいっぱい", 1.6, "full"); return; }
      eatT += dt;
      progress = Math.min(1, eatT / 0.9);
      if (crunchT <= 0) { sound.crunch(0.2, 0.12); crunchT = 0.22; }
      if (eatT >= 0.9) { eatT = 0; progress = 0; eatItem(item); }
      return;
    }
    if (!item) return;
    if (item === "seeds") {
      mode = "plant";
      if (placeCool > 0 || aim.kind !== "ground") return;
      if ((stock.seeds ?? 0) < 1) { say("砂麦の種がありません。土を掘るか、集落の人と交換しよう", 2.6, "noseed"); return; }
      const k = tr.idx(aim.x, aim.z);
      if (!farmable(tr.mat(k)) || heightAt(aim.x, aim.z) < WATER + 0.05) { say("種は砂か土の上に植えられます", 2, "nofarm"); return; }
      let wet = false;
      for (let i = 0; i < 8 && !wet; i++) { const a = (i / 8) * Math.PI * 2; if (heightAt(aim.x + Math.cos(a) * 4, aim.z + Math.sin(a) * 4) < WATER) wet = true; }
      if (!farm.plant(aim.x, aim.z, wet)) return;
      if (!free()) stock.seeds = (stock.seeds ?? 0) - 1;
      guide.planted++;
      farm.sync(heightAt);
      placeCool = 0.25;
      sound.place();
      burst(aim.x, aim.y + 0.1, aim.z, 0x86583a, 8, 0.04);
      if (wet) say("水べの畑は早く育つ", 2, "wet");
      return;
    }
    if (item !== "shovel") {
      if (!isBlockItem(item)) return;
      mode = "place";
      if (placeCool > 0) return;
      if ((stock[item] ?? 0) < 1) { say(`${ITEM_NAME[item]}がありません。持ち物(E)で作れます`, 2.4, "none" + item); return; }
      const t = blockOf(item);
      const p = placeTarget();
      if (!p || !canPlace(p, t)) return;
      const b = blocks.add(t, p.ix, p.iz, p.yq);
      if (!b) return;
      if (!free()) stock[item] = (stock[item] ?? 0) - 1;
      guide.placed[item] = (guide.placed[item] ?? 0) + 1;
      holdB(b);
      placeCool = 0.22;
      sound.place();
      burst(p.ix + 0.5, p.yq * 0.25, p.iz + 0.5, 0xd8c39a, 10, 0.05);
      return;
    }
    if (aim.kind !== "ground") { say("土はブロックの上には盛れません", 1.6, "noPile"); return; }
    mode = "pile";
    const have = free() ? 50 : soilOf(stock);
    if (have <= 0.01) { say("バッグが空です。まず掘ろう", 2, "empty"); return; }
    const rr = SIZES[size], area = (Math.PI * rr * rr) / 2;
    const v = tr.pile(aim.x, aim.z, rr, ((volRate() * 1.5) / area) * dt, have);
    if (v <= 1e-5) return;
    if (!free()) takeSoil(stock, v);
    terrainChanged = true;
    const n = Math.min(60, Math.round(v * 200 * gs) + 1);
    const c = colOf(MAT.LOOSE);
    const sy = player.y + 1.3;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random() * rr;
      const tx = aim.x + Math.cos(a) * s, tz = aim.z + Math.sin(a) * s;
      const T = 0.55;
      const ty = heightAt(tx, tz);
      const vy = (ty - sy + 9 * T * T) / T;
      grains.spawn(player.x, sy, player.z, (tx - player.x) / T, vy, (tz - player.z) / T, c, 0.06 + Math.random() * 0.05, 1.4);
    }
    if (crunchT <= 0) { sound.crunch(0, 0.12); crunchT = 0.2; }
  };

  // 主人公の足もと(地面か、乗れる高さのブロック)
  const groundP = (x: number, z: number) => {
    const t = heightAt(x, z);
    if (!blocks.count) return t;
    const b = blocks.floorAt(x, z, PR, player.y + 0.56);
    return b > t ? b : t;
  };
  const solids: Solids = {
    wall: (x, z, y) => blocks.count > 0 && blocks.hits(x, z, PR, y, 1.75, 0.56),
    ceil: (x, z, y) => (blocks.count ? blocks.ceilAt(x, z, PR, y) : Infinity),
    terrain: heightAt,
  };
  const setSlot = (i: number) => { slot = ((i % BAR_SIZE) + BAR_SIZE) % BAR_SIZE; progress = 0; progKey = null; eatT = 0; emit(); };
  /** 手に入れた品を、下の列のあいているマスに入れる */
  function putInBar(k: ItemId) {
    if (bar.includes(k)) return;
    const i = bar.indexOf(null);
    if (i >= 0) bar[i] = k;
  }
  /** なくなった品のマスをあける */
  function tidyBar() {
    if (free()) return;
    for (let i = 0; i < BAR_SIZE; i++) { const it = bar[i]; if (it && it !== "shovel" && (stock[it] ?? 0) < 1) bar[i] = null; }
  }
  let rockSpots: [number, number][] | null = null;
  /** 案内を進め、目的地(木・岩山・集落)を決める */
  function updateGuide() {
    if (free()) { guideTX = NaN; return; }
    if (advance(guide, guideCtx())) {
      sound.chime();
      const nx = STEPS[guide.step];
      say(nx ? `できた!次は「${nx.title}」` : "案内はここまで。あとは自由に遊ぼう", 3.4, "guide" + guide.step);
      save();
    }
    const tg = STEPS[guide.step]?.target ?? null;
    guideTX = NaN; guideTZ = NaN;
    if (tg === "village") { guideTX = VILLAGE.x; guideTZ = VILLAGE.z; }
    else if (tg === "tree") {
      let bd = Infinity;
      for (const t of trees) {
        if (t.chopped) continue;
        const d = Math.hypot(t.d.x - player.x, t.d.z - player.z);
        if (d < bd) { bd = d; guideTX = t.d.x; guideTZ = t.d.z; }
      }
    } else if (tg === "rock") {
      if (!rockSpots) {
        rockSpots = [];
        for (let z = -HALF + 6; z < HALF - 6; z += 3) for (let x = -HALF + 6; x < HALF - 6; x += 3) {
          if (tr.mat(tr.idx(x, z)) === MAT.ROCK && heightAt(x, z) > WATER + 0.3) rockSpots.push([x, z]);
        }
      }
      let bd = Infinity;
      for (const [x, z] of rockSpots) {
        const d = Math.hypot(x - player.x, z - player.z);
        if (d < bd) { bd = d; guideTX = x; guideTZ = z; }
      }
    }
  }
  function guideCtx() {
    return { ...guide, stock, ups: [...ups], found: found(), total: tobjs.length, inVillage: Math.hypot(player.x - VILLAGE.x, player.z - VILLAGE.z) < VILLAGE.r };
  }

  let animPhase = 0, digPhase = 0, heldSlot: Held | null | undefined = undefined;
  const animate = (dt: number) => {
    const p = player;
    rig.root.position.set(p.x, p.y, p.z);
    rig.root.rotation.y = p.yaw;
    const sp = p.speed;
    const moving = sp > 0.6 && p.onGround;
    animPhase += dt * (moving ? 2.2 + sp * 0.9 : 2);
    const sw = moving ? Math.min(1, sp / 8) * 0.9 : 0;
    let al = Math.sin(animPhase) * sw, ar = -al;
    const ll = -Math.sin(animPhase) * sw, lr = -ll;
    let bodyX = moving ? sp * 0.012 : 0;
    let bodyY = moving ? Math.abs(Math.sin(animPhase)) * 0.08 * sw : Math.sin(clock * 2) * 0.015;
    if (mode === "dig" || mode === "break" || mode === "chop" || mode === "hit" || mode === "reap") {
      digPhase += dt * (mode === "dig" ? 9 : 12);
      const s = Math.sin(digPhase);
      ar = -0.9 + s * 0.7; al = -0.7 + s * 0.6; bodyX = 0.35 + s * 0.15;
    } else if (mode === "eat") {
      digPhase += dt * 10;
      ar = -1.9 + Math.sin(digPhase) * 0.25; bodyX = 0.05;
    } else if (mode === "pile" || mode === "place" || mode === "plant") {
      digPhase += dt * 7;
      const s = Math.sin(digPhase);
      ar = -1.4 + s * 0.5; al = -1.2 + s * 0.4; bodyX = 0.1;
    }
    if (!p.onGround && !p.swimming) { al = -2.2; ar = -2.2; bodyY = 0; }
    if (p.swimming) { const s = Math.sin(animPhase * 1.2); al = -1.6 + s * 1.2; ar = -1.6 - s * 1.2; bodyX = 1.1; bodyY = -0.2; }
    const k = Math.min(1, dt * 14);
    rig.armL.rotation.x += (al - rig.armL.rotation.x) * k;
    rig.armR.rotation.x += (ar - rig.armR.rotation.x) * k;
    rig.legL.rotation.x += (ll - rig.legL.rotation.x) * k;
    rig.legR.rotation.x += (lr - rig.legR.rotation.x) * k;
    rig.body.rotation.x += (bodyX - rig.body.rotation.x) * k;
    rig.body.position.y = bodyY + (p.swimming ? 0.6 : 0);
    const fill = clamp(soilOf(stock) / cap(), 0, 1);
    const it = heldItem();
    rig.shovel.visible = it === "shovel";
    rig.held.visible = !!it && it !== "shovel";
    if (it !== heldSlot) {
      heldSlot = it;
      const mt = rig.held.material as THREE.MeshStandardMaterial;
      if (isBlockItem(it)) mt.color.set(BLOCKS[blockOf(it)].color);
      else if ((it as string) === "seeds") mt.color.set(0xd9c27a);
      else if ((it as string) === "cookedMeat" || (it as string) === "rawMeat") mt.color.set((it as string) === "rawMeat" ? 0xc0645a : 0x8a4a2a);
      else if (it) mt.color.set(0xd8a24a);
    }
    rig.bag.scale.set(0.8 + fill * 0.5, 0.75 + fill * 0.65, 0.7 + fill * 0.8);
    rig.bag.position.z = -0.3 - fill * 0.12;
  };

  // ---- 体力・食べる・倒れる ----
  const damage = (n: number, why: string) => {
    if (free() || dead || n <= 0) return;
    hp = Math.max(0, hp - n);
    hurtFlash = 0.5;
    sound.hurt();
    if (hp <= 0) {
      dead = true;
      closeTrade();
      say(`${why}倒れてしまった`, 999, "dead");
      save();
    }
    emit();
  };
  const handleLife = (e: LifeEvent) => {
    if (e.type === "attack") {
      damage(e.dmg, "スナカゲにおそわれて");
      knockX = e.kx * 8; knockZ = e.kz * 8;
      burst(player.x, player.y + 1.2, player.z, 0x3a2e3c, 18, 0.06);
    } else if (e.type === "growl") sound.growl();
    else {
      burst(e.x, e.y, e.z, 0x7a6a62, 60, 0.08);
      if (Math.hypot(e.x - player.x, e.z - player.z) < 30) sound.crumble();
    }
  };
  const eatItem = (k: ItemId) => {
    if ((stock[k] ?? 0) < 1) return;
    stock[k] = (stock[k] ?? 0) - 1;
    food = Math.min(20, food + (FOOD[k] ?? 0));
    sound.eat();
    say(`${ITEM_NAME[k]}を食べた`, 1.8, "ate" + k);
    tidyBar();
    emit();
  };
  const doEat = () => {
    if (!started || dead) return;
    if (free()) { say("自由に建てるモードでは、おなかはへりません", 2, "eatfree"); return; }
    if (food >= 19.5) { say("おなかはいっぱい", 1.6, "full"); return; }
    const have = (Object.keys(FOOD) as ItemId[]).filter((k) => (stock[k] ?? 0) >= 1);
    if (!have.length) { say("食べものがありません。動物、畑の砂麦、ヤシの木からとれます", 3, "nofood"); return; }
    const need = 20 - food;
    have.sort((a, b) => (FOOD[b] ?? 0) - (FOOD[a] ?? 0));
    const k = have.find((o) => (FOOD[o] ?? 0) <= need + 1) ?? have[have.length - 1];
    stock[k] = (stock[k] ?? 0) - 1;
    food = Math.min(20, food + (FOOD[k] ?? 0));
    sound.eat();
    say(`${ITEM_NAME[k]}を食べた`, 1.8, "ate" + k);
    emit();
  };
  const respawn = () => {
    if (!dead) return;
    const bb = bedBlock();
    if (!bb) bed = null;
    const [x, z] = bb ? [bb.ix + 0.5 + 1.1, bb.iz + 0.5] : SPAWN;
    player = newPlayer(x, heightAt(x, z), z);
    player.y = groundP(x, z);
    hp = 20; food = Math.max(food, 14);
    for (const k of SOIL) delete stock[k];
    dead = false; knockX = 0; knockZ = 0; minVy = 0;
    toast = null; toastT = 0; toastKey = "";
    say(bb ? "寝床で目をさました。バッグの土はなくなった" : "キャンプで目をさました。バッグの土はなくなった", 3.4, "respawn");
    save();
    emit();
  };
  const closeTrade = () => {
    if (!trade) return;
    trade = null;
    menuOpen = false;
    emit();
  };

  const SIM = 1 / 90;
  let simAcc = 0;
  let raf = 0, last = performance.now(), hudT = 0, miniT = 0, saveT = 0, envT = 0, mapT = 0, flowSm = 0, slowT = 0, lightT = 0;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    clock += dt;
    dayT = (dayT + dt / DAY) % 1;
    if (toastCool > 0) toastCool -= dt;
    if (crunchT > 0) crunchT -= dt;

    // 画質が変わったら砂粒の数も変える
    if (grainLevel !== gfx.level) {
      grainLevel = gfx.level;
      scene.remove(grains.points);
      grains.points.geometry.dispose(); (grains.points.material as THREE.Material).dispose();
      grains = new Grains(GRAINS[gfx.level].max);
      scene.add(grains.points);
      resize();
    }

    const pad = readPad();
    let mx = input.mx, mz = input.mz, run = input.run, jump = input.jump, dig = input.dig || mouseDig, pile = input.pile || mousePile;
    if (pad) {
      if (Math.abs(pad.lx) + Math.abs(pad.ly) > 0) { mx = pad.lx; mz = -pad.ly; }
      if (pad.left || pad.right || pad.up || pad.down) { mx = (pad.right ? 1 : 0) - (pad.left ? 1 : 0); mz = (pad.up ? 1 : 0) - (pad.down ? 1 : 0); }
      run = run || pad.b || Math.hypot(pad.lx, pad.ly) > 0.95;
      jump = jump || pad.a;
      dig = dig || pad.rt > 0.3;
      pile = pile || pad.lt > 0.3;
      if (edge("size", pad.x)) size = (size + 1) % SIZES.length;
      if (edge("rb", pad.rb)) setSlot(slot + 1);
      if (edge("lb", pad.lb)) setSlot(slot - 1);
      if (edge("menu", pad.y) && started) opts.onPadMenu?.();
      if (pad.rx || pad.ry) look(-pad.rx * 240 * dt, pad.ry * 150 * dt);
      if (edge("start", pad.start || pad.a) && !started) opts.onPadStart?.();
      if (edge("eat", pad.start) && started && !dead) doEat();
      if (edge("rsp", pad.a) && dead) respawn();
    }
    if (dead) { mx = 0; mz = 0; run = false; jump = false; dig = false; pile = false; }

    if (started) {
      if (!done) playTime += dt;
      const jumpPressed = jump && !prevJump;
      prevJump = jump;
      const busy = dig || pile;
      if (!player.onGround && !player.swimming) minVy = Math.min(minVy, player.vy); else if (player.onGround) minVy = 0;
      const sneak = input.sneak && !player.swimming;
      sneakNow += ((sneak ? 1 : 0) - sneakNow) * Math.min(1, dt * 12);
      const ox = player.x, oz = player.z;
      const ev = stepPlayer(player, { mx, mz, run: run && !sneak, jumpPressed, jumpHeld: jump, camYaw, busy, sneak }, dt, groundP, solids);
      const moved = Math.hypot(player.x - ox, player.z - oz);
      if (moved < 1) guide.walked += moved;
      // 落ちたときのけが
      if (ev === "land" && minVy < -16) damage(Math.ceil((-minVy - 16) / 2), "高いところから落ちて");
      if (ev === "land" || player.swimming) minVy = 0;
      // たたかれて飛ばされる
      if (Math.abs(knockX) + Math.abs(knockZ) > 0.05) {
        const nx = player.x + knockX * dt, nz = player.z + knockZ * dt;
        if (!solids.wall(nx, nz, player.y + 0.05) && groundP(nx, nz) < player.y + 0.6 && Math.abs(nx) < HALF - 3.2 && Math.abs(nz) < HALF - 3.2) { player.x = nx; player.z = nz; }
        knockX *= Math.max(0, 1 - dt * 7); knockZ *= Math.max(0, 1 - dt * 7);
      }
      if (fp) player.yaw = camYaw + Math.PI;
      for (const pl of pillars) {
        if (player.y > pl.top - 0.1) continue;
        const dx = player.x - pl.x, dz = player.z - pl.z, d = Math.hypot(dx, dz), min = pl.r + 0.42;
        if (d < min && d > 1e-6) { player.x = pl.x + (dx / d) * min; player.z = pl.z + (dz / d) * min; }
      }
      for (const t of nearTrees) {
        if (t.chopped || player.y > heightAt(t.d.x, t.d.z) + t.h * 0.5) continue;
        const dx = player.x - t.d.x, dz = player.z - t.d.z, d = Math.hypot(dx, dz), min = 0.22 * t.d.s + PR;
        if (d < min && d > 1e-6) { player.x = t.d.x + (dx / d) * min; player.z = t.d.z + (dz / d) * min; }
      }
      if (ev === "jump") sound.jump();
      if (ev === "splash") sound.splash();
      if (ev === "edge") say("この先は砂嵐で進めない", 2, "edge");
      // 前へ歩くときだけ、カメラをゆっくり背中側へ回す
      const forward = mz > 0.35 && Math.abs(mx) < 0.5 && !busy && !fp;
      if (forward && clock - lastLook > 2.2 && !locked()) {
        let d = player.yaw + Math.PI - camYaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        camYaw += d * Math.min(1, dt * 0.35);
      }
      placeCamera(dt);
      aim = dead ? null : findAim();
      act(dt, dig, pile);
      // 体力とおなか(冒険のときだけ)
      if (!free() && !dead) {
        const working = mode === "dig" || mode === "break" || mode === "chop" || mode === "hit";
        food = Math.max(0, food - dt * (0.022 + (run && player.speed > 1 ? 0.03 : 0) + (working ? 0.025 : 0)));
        if (food >= 16 && hp < 20) { regenT += dt; if (regenT >= 3) { regenT = 0; hp = Math.min(20, hp + 1); food = Math.max(0, food - 0.5); } }
        else regenT = 0;
        if (food <= 0) {
          starveT += dt;
          if (starveT >= 5) { starveT = 0; if (hp > 1) { hp -= 1; hurtFlash = 0.4; sound.hurt(); } say("おなかがすいて力が出ない…何か食べよう", 3, "starve"); }
        } else starveT = 0;
        if (food < 5 && food > 0) say("おなかがすいてきた。Q か「食べる」で食べよう", 3, "hungry");
      }
      if (hurtFlash > 0) hurtFlash -= dt;
      // 生き物
      const inVillage = Math.hypot(player.x - VILLAGE.x, player.z - VILLAGE.z) < VILLAGE.r;
      life.manage(dt, player.x, player.z, nightNow, !free());
      for (const e of life.update(dt, player.x, player.y, player.z, nightNow, !free(), inVillage || dead, clock)) handleLife(e);
      if (trade) {
        const v = life.villager(trade.vi);
        if (!v || Math.hypot(v.x - player.x, v.z - player.z) > 5) closeTrade();
      }
      // 畑
      farm.grow(dt);
      farmT -= dt;
      if (farmT <= 0) { farmT = 0.5; if (farm.crops.length) farm.sync(heightAt); }
      // 屋根の下(地下道や家の中)は暗い
      const roof = blocks.ceilAt(player.x, player.z, 0.05, player.y + 0.2);
      cave += ((roof - player.y < 9 ? 1 : 0) - cave) * Math.min(1, dt * 2.5);
      // まわりの音(昼は鳥、夜は虫)
      birdT -= dt; cricketT -= dt;
      if (birdT <= 0) { birdT = 4 + Math.random() * 7; if (nightNow < 0.2 && cave < 0.5 && !player.swimming) sound.bird(); }
      if (cricketT <= 0) { cricketT = 0.7 + Math.random() * 1.8; if (nightNow > 0.5 && cave < 0.5) sound.cricket(); }
      slowT -= dt;
      if (slowT <= 0) {
        slowT = 0.5;
        nearTrees = trees.filter((t) => !t.chopped && Math.abs(t.d.x - player.x) < 16 && Math.abs(t.d.z - player.z) < 16);
        nearFurnace = lightBlocks.some((b) => BLOCKS[b.t].item === "furnace" && Math.hypot(b.ix + 0.5 - player.x, blockY(b) - player.y, b.iz + 0.5 - player.z) < 5);
        refill();
        updateLod(player.x, player.z);
        checkRegion(false);
        updateGuide();
      }
      for (const [k, p] of picks) { p.t -= dt; if (p.t <= 0) picks.delete(k); }
      // 夜が近づいたら知らせる
      if (!free()) {
        if (dayT > 0.7 && dayT < 0.75 && nightWarn !== 1) { nightWarn = 1; say("もうすぐ夜。たいまつのそばや、かこまれた家の中なら安全", 4, "nightsoon"); }
        else if (dayT > 0.3 && dayT < 0.7) nightWarn = 0;
      }
      // 探知機: いちばん近い、まだ見つけていないお宝との距離
      let best = Infinity;
      for (const o of tobjs) {
        if (o.got) continue;
        const d = Math.hypot(o.t.x - player.x, o.t.y - (player.y + 0.5), o.t.z - player.z);
        if (d < best) best = d;
      }
      signal = done ? 0 : clamp(1 - best / 26, 0, 1) ** 1.4;
      beepT -= dt;
      if (signal > 0.02 && beepT <= 0) { sound.beep(signal); beepT = lerp(1.3, 0.09, signal); }
      // 拾う
      for (const o of tobjs) {
        if (o.got || !o.open) continue;
        const d = Math.hypot(o.t.x - player.x, o.t.y - (player.y + 0.6), o.t.z - player.z);
        if (d < 2.3) {
          const lvBefore = level();
          o.got = true; o.g.visible = false;
          const n = found();
          if (n === tobjs.length) { done = true; sound.fanfare(); say("すべてのお宝を掘り出しました!", 4.5); }
          else {
            sound.chime();
            const lv = level();
            say(lv > lvBefore ? `${o.t.name}を見つけた!シャベルとバッグが強くなった(${n}/${tobjs.length})` : `${o.t.name}を見つけた!(${n}/${tobjs.length})`, 3.4, "got" + o.t.id);
          }
          const c = new THREE.Color(o.t.color).convertSRGBToLinear();
          for (let i = 0; i < 90; i++) {
            const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = 3 + Math.random() * 5, kk = Math.sqrt(1 - u * u);
            grains.spawn(o.t.x, o.t.y + 0.3, o.t.z, Math.cos(a) * kk * s, Math.abs(u) * s + 3, Math.sin(a) * kk * s, i % 3 ? c : new THREE.Color(1.6, 1.5, 1.1), 0.09, 1.6, 0.35);
          }
          save();
        }
      }
      sound.setWind(0.035 + Math.min(0.05, player.y / 500));
    } else {
      aim = null;
      mode = null;
      const a = clock * 0.05;
      camera.position.set(Math.cos(a) * 150, 46, Math.sin(a) * 150);
      camera.lookAt(0, 8, 0);
      slowT -= dt;
      if (slowT <= 0) { slowT = 0.5; updateLod(camera.position.x, camera.position.z); }
    }

    // 崩れる計算(1秒に90回)
    simAcc += dt;
    let n = 0;
    while (simAcc >= SIM && n < 4) { tr.step(); simAcc -= SIM; n++; }
    if (n === 4) simAcc = 0;
    // 流れた土から砂粒を出す
    const fs = GRAINS[gfx.level].flow;
    let budget = Math.round(220 * fs);
    for (const f of tr.flows) {
      if (budget <= 0) break;
      const cnt = Math.min(4, Math.ceil(f.a * 60 * fs));
      const c = colOf(f.mat);
      for (let i = 0; i < cnt && budget > 0; i++, budget--) {
        const x = f.x + (Math.random() - 0.5) * CELL, z = f.z + (Math.random() - 0.5) * CELL;
        grains.spawn(x, heightAt(x, z) + 0.05, z, f.dx * (1.5 + Math.random() * 1.5), 0.6 + Math.random() * 0.8, f.dz * (1.5 + Math.random() * 1.5), c, 0.05 + Math.random() * 0.04, 0.9);
      }
      if (fs >= 1 && Math.random() < 0.04) grains.spawn(f.x, heightAt(f.x, f.z) + 0.2, f.z, f.dx, 0.5, f.dz, c, 0.7 + Math.random() * 0.6, 1.2, 0.03);
    }
    tr.flows.length = 0;
    flowSm += (tr.flowVol / Math.max(dt, 1e-3) - flowSm) * Math.min(1, dt * 6);
    tr.flowVol = 0;
    sound.setFlow(Math.min(0.22, flowSm * 0.05));
    const touched = refreshDirty();
    if (touched.length) {
      const set = new Set(touched);
      for (const d of decos) if (set.has(d.chunk)) placeDeco(d);
      if (started) refreshTreasures();
    }

    // 風で舞う砂(高画質のみ)
    const wind = GRAINS[gfx.level].wind;
    if (wind > 0 && started) {
      const cnt = Math.floor(wind * dt + Math.random());
      const sandC = colOf(MAT.SAND);
      for (let i = 0; i < cnt; i++) {
        const x = player.x + (Math.random() - 0.7) * 50, z = player.z + (Math.random() - 0.5) * 50;
        const m = tr.mat(tr.idx(x, z));
        if (m > MAT.SAND) continue;
        const g = heightAt(x, z);
        if (g < WATER + 0.3) continue;
        grains.spawn(x, g + 0.05, z, 5 + Math.random() * 3, 1 + Math.random() * 2.2, 1.5 + Math.random(), sandC, 0.05, 2.2);
      }
    }

    grains.update(dt, heightAt);
    syncBlocks();
    animate(dt);
    rig.root.visible = !(fp && started);
    drawRing();
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast = null; }

    // 時間と光
    const ang = (dayT - 0.25) * Math.PI * 2;
    const elev = Math.sin(ang);
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.8, elev, 0.5).normalize();
    const mood = moodAt(elev);
    const night = clamp(-elev * 4, 0, 1);
    nightNow = night;
    skyU.top.value.copy(mood.top); skyU.hor.value.copy(mood.hor); skyU.sun.value.copy(sunDir); skyU.night.value = night;
    fog.color.copy(mood.hor);
    renderer.setClearColor(mood.hor);
    envT -= dt;
    if (envT <= 0 && gfx.level !== "low") {
      envT = gfx.level === "mid" ? 6 : 3;
      env = baker.update();
      waterMat.envMap = env;
      for (const o of tobjs) o.mt.envMap = env;
      for (const m of envMats) m.envMap = env;
    }
    hemi.color.copy(mood.amb); hemi.intensity = mood.hemi * (1 - 0.72 * cave);
    const lightDir = elev > -0.05 ? sunDir : sunDir.clone().negate();
    sun.color.copy(mood.light); sun.intensity = mood.li * (1 - 0.92 * cave);
    const focus = started ? new THREE.Vector3(player.x, player.y, player.z) : new THREE.Vector3(0, 8, 0);
    sun.position.copy(focus).addScaledVector(lightDir, 160);
    sun.target.position.copy(focus);
    starMat.opacity = night * 0.9;
    stars.position.copy(camera.position);
    sky.position.copy(camera.position);
    stars.rotation.y = clock * 0.004;
    // 夜はヘッドライト
    const lampOn = Math.max(night, cave);
    headlamp.intensity = started ? lampOn * 70 : 0;
    rig.lamp.updateWorldMatrix(true, false);
    rig.lamp.getWorldPosition(headlamp.position);
    const ax = aim ? aim.x : player.x + Math.sin(player.yaw) * 6, az = aim ? aim.z : player.z + Math.cos(player.yaw) * 6;
    headlamp.target.position.set(ax, heightAt(ax, az), az);
    (rig.lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = lampOn * 3;
    lanternMat.emissiveIntensity = 0.3 + night * 3;
    lanternLight.intensity = night * 14;
    // ブロックの灯り
    for (const m of lampMats) m.emissiveIntensity = 0.45 + Math.max(night, cave) * 2.2;
    for (const m of furnaceMats) m.emissiveIntensity = 0.9 + Math.sin(clock * 9) * 0.12 + Math.sin(clock * 23) * 0.08;
    lightT -= dt;
    if (lightT <= 0) {
      lightT = 0.25;
      const fx = started ? player.x : camera.position.x, fz = started ? player.z : camera.position.z;
      const near = lightBlocks
        .map((b) => ({ b, d: Math.hypot(b.ix + 0.5 - fx, b.iz + 0.5 - fz) }))
        .filter((o) => o.d < 45)
        .sort((p, q) => p.d - q.d);
      blockLights.forEach((l, i) => {
        const o = near[i];
        l.userData.b = o?.b ?? null;
        if (o) l.position.set(o.b.ix + 0.5, blockY(o.b) + (BLOCKS[o.b.t].solid ? 0.5 : 0.85), o.b.iz + 0.5);
      });
    }
    for (const l of blockLights) {
      const b = l.userData.b as Block | null;
      if (!b) { l.intensity = 0; continue; }
      const def = BLOCKS[b.t], torch = def.item === "torch";
      const warm = torch || def.item === "furnace";
      l.color.set(warm ? 0xffa850 : 0x9fe8ff);
      const flick = torch ? 0.85 + Math.sin(clock * 13 + b.ix) * 0.08 + Math.sin(clock * 29 + b.iz) * 0.07 : 1;
      l.intensity = (1.5 + Math.max(night, cave) * 13) * def.light * flick;
    }
    waterMat.color.setRGB(lerp(0.08, 0.17, 1 - night), lerp(0.22, 0.52, 1 - night), lerp(0.3, 0.6, 1 - night));
    waterNorm.offset.set(clock * 0.004, clock * 0.0025);
    water.position.x = Math.round(camera.position.x / 10) * 10;
    water.position.z = Math.round(camera.position.z / 10) * 10;
    flag.position.set(SPAWN[0] + 1.8, heightAt(...SPAWN) + 2.9, SPAWN[1] - 3.2);
    flag.rotation.y = Math.sin(clock * 1.7) * 0.25 + 0.3;
    for (const o of tobjs) {
      if (o.got) continue;
      if (o.open) {
        o.g.children[0].rotation.y = clock * 0.8;
        o.sp.material.opacity = 0.55 + Math.sin(clock * 4 + o.t.id) * 0.3 + night * 0.3;
      }
    }

    gfx.render(dt);

    hudT -= dt; miniT -= dt; saveT -= dt; mapT -= dt;
    if (hudT <= 0) { hudT = 0.1; emit(); }
    if (mapT <= 0 && started) { mapT = 1.2; drawMapImg(); }
    if (miniT <= 0 && started) { miniT = 0.08; drawMini(); }
    if (saveT <= 0 && started) { saveT = 8; save(); }
  };
  raf = requestAnimationFrame(loop);
  placeCamera(0, true);
  emit();

  return {
    input,
    start,
    look,
    setSize: (i) => { size = clamp(i, 0, SIZES.length - 1); emit(); },
    cycleSize: () => { size = (size + 1) % SIZES.length; emit(); },
    setSlot,
    cycleSlot: (d) => setSlot(slot + d),
    craft: (i) => {
      const rc = RECIPES[i];
      if (!rc || (isUpgrade(rc.out) && ups.has(rc.out))) return false;
      if (rc.furnace && !nearFurnace && !free()) { say("炉のそば(5m 以内)で作れます", 2.4, "needFurnace"); return false; }
      if (free()) { if (!isUpgrade(rc.out)) stock[rc.out] = (stock[rc.out] ?? 0) + rc.n; } // 自由に建てるモードは材料がいらない
      else if (!craftItem(stock, rc)) return false;
      if (isUpgrade(rc.out)) ups.add(rc.out);
      else {
        guide.got[rc.out] = (guide.got[rc.out] ?? 0) + rc.n;
        if (holdable(rc.out)) putInBar(rc.out);
        const p = picks.get(rc.out); picks.delete(rc.out); picks.set(rc.out, { n: (p?.n ?? 0) + rc.n, t: 2.6 });
      }
      updateGuide();
      refill();
      sound.clink();
      save();
      emit();
      return true;
    },
    eat: doEat,
    assign: (it) => {
      if (it !== "shovel" && !holdable(it)) return;
      const j = bar.indexOf(it);
      if (j === slot) return;
      if (j >= 0) bar[j] = bar[slot];
      bar[slot] = it;
      heldSlot = undefined;
      emit(); save();
    },
    skipGuide: () => {
      if (guide.step >= STEPS.length) return;
      guide.step++;
      updateGuide();
      emit(); save();
    },
    trade: (i) => {
      if (!trade) return;
      const o = VILLAGERS[trade.vi].offers[i];
      if (!o || !canPay(o.give)) return;
      if (o.get === "hint") { if (!giveHint()) { say("「もう砂の下には何も眠っていないようだ」", 3, "nohint"); return; } }
      else for (const [k, v] of Object.entries(o.get)) add(k as ItemId, v as number);
      if (!free()) for (const [k, v] of Object.entries(o.give)) stock[k as ItemId] = Math.max(0, (stock[k as ItemId] ?? 0) - (v as number));
      refill();
      sound.trade();
      if (o.get !== "hint") say(`${stockText(o.get, ITEM_NAME)}を受けとった`, 2, "traded" + i);
      trade = tradeView(trade.vi);
      save();
      emit();
    },
    closeTrade,
    respawn,
    toggleView: () => {
      fp = !fp;
      if (!fp) camPitch = clamp(camPitch, -0.3, 1.35);
      emit();
    },
    setView: (v) => {
      if (fp !== v) { fp = v; if (!fp) camPitch = clamp(camPitch, -0.3, 1.35); emit(); }
    },
    setLook: (speed, invert) => { lookK = clamp(speed, 0.3, 3); lookInv = invert ? -1 : 1; },
    menu: (open) => {
      menuOpen = open;
      if (open) { mouseDig = false; mousePile = false; if (locked()) document.exitPointerLock(); }
    },
    setMuted: (m) => sound.setMuted(m),
    setQuality: (q) => gfx.setPref(q),
    dispose: () => {
      cancelAnimationFrame(raf);
      if (started) save();
      life.dispose();
      ro.disconnect();
      sound.close();
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointercancel", onUp);
      cv.removeEventListener("wheel", onWheel);
      cv.removeEventListener("contextmenu", onCtx);
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("mouseup", onDocUp);
      document.removeEventListener("mousemove", onLockMove);
      document.removeEventListener("pointerlockchange", onLockChange);
      if (locked()) document.exitPointerLock();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
        for (const x of mats) {
          for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose();
          x.dispose();
        }
      });
      grain.dispose();
      baker.dispose();
      gfx.dispose();
    },
  };
}
