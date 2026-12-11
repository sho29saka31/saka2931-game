// すなの大地の描画と進行。client.tsx から動的に読み込む。
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  CELL, HALF, MAT, MAT_NAME, MESAS, N, NT, OASIS, SIZE, SPAWN, TILE, WATER, Terrain, baseHeight, cellX, fbm, mesaAt, smoothstep,
} from "./terrain";
import { placeTreasures, type Treasure } from "./treasures";
import { gradient, newPlayer, stepPlayer, type PlayerState } from "./player";
import { Gfx, type GfxInfo } from "../components/gfx";
import type { Quality, QualityPref } from "../components/quality";
import { edges, readPad } from "../components/pad";

export type Hud = {
  started: boolean; found: number; total: number; time: number; clock: string; part: string;
  bag: number; cap: number; level: number; size: number; signal: number;
  aim: { mat: string; depth: number; ok: boolean } | null;
  toast: string | null; done: boolean; swimming: boolean; mode: "dig" | "pile" | null;
  foundIds: number[];
};
export type Input = { mx: number; mz: number; run: boolean; jump: boolean; dig: boolean; pile: boolean };
export type Save = { found: number[]; time: number; terrain?: string; bag?: number; pos?: [number, number] };
export type Handle = {
  input: Input;
  start: (save: Save | null) => void;
  look: (dx: number, dy: number) => void;
  setSize: (i: number) => void;
  cycleSize: () => void;
  setMuted: (m: boolean) => void;
  setQuality: (q: QualityPref) => void;
  dispose: () => void;
};

export const SIZES = [0.7, 1.2, 1.9];
export const SIZE_NAME = ["小", "中", "大"];
const DAY = 360;
const REACH = 6;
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
  crunch(hard: number, vol = 0.22) {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime;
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
  root: THREE.Group; body: THREE.Group; armL: THREE.Group; armR: THREE.Group; legL: THREE.Group; legR: THREE.Group; bag: THREE.Mesh; shovel: THREE.Group; lamp: THREE.Mesh;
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
  return { root, body, armL, armR, legL, legR, bag, shovel, lamp };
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
  type Chunk = { mesh: THREE.Mesh; i0: number; j0: number; ni: number; nj: number; pos: Float32Array; nor: Float32Array; col: Float32Array };
  const chunks: Chunk[] = [];
  const tmpC = new THREE.Color();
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
      tmpC.copy(MAT_COL[m]);
      if (m === MAT.LOOSE) {
        // 崩れた土は、下の地層の色が少しまざる
        const top = y - L[k], d = tr.h0[k] - top;
        const under = d < tr.sandD[k] ? 1 : d < tr.sandD[k] + tr.dirtD[k] ? 2 : 3;
        if (L[k] < 0.25 && under > 1) tmpC.lerp(MAT_COL[under], 0.5 - L[k] * 2);
      }
      const nv = ((i * 73856093) ^ (j * 19349663)) >>> 0;
      const jit = 0.95 + ((nv % 1000) / 1000) * 0.1;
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
    const idx: number[] = [];
    for (let jj = 0; jj < nj - 1; jj++) for (let ii = 0; ii < ni - 1; ii++) {
      const a = jj * ni + ii, b = a + 1, c = a + ni, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, gMat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);
    const c: Chunk = { mesh, i0, j0, ni, nj, pos, nor, col };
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
  type Deco = { obj: THREE.Object3D | null; inst: THREE.InstancedMesh | null; i: number; x: number; z: number; s: number; ry: number; sink: number; chunk: number };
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
      dm.compose(dv.set(d.x, y, d.z), dq, ds.set(d.s, d.s, d.s));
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
    instanced(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.8 }), Math.round(70 * dens), 0.7, 1.3, 0.2);
  }
  // 枯れた草むら
  instanced(new THREE.IcosahedronGeometry(0.5, 1).scale(1, 0.55, 1), new THREE.MeshStandardMaterial({ color: 0x9a7f4f, roughness: 1, flatShading: true }), Math.round(220 * dens), 0.6, 1.4, 0.1);
  // 小石
  instanced(new THREE.DodecahedronGeometry(0.4, 0).scale(1, 0.6, 1.2), new THREE.MeshStandardMaterial({ color: 0x8e8273, roughness: 0.9, flatShading: true }), Math.round(160 * dens), 0.4, 1.6, 0.12);
  // オアシスのヤシ
  {
    const trunkM = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.95 });
    const leafM = new THREE.MeshStandardMaterial({ color: 0x3f8a3a, roughness: 0.75, side: THREE.DoubleSide });
    const leafGeo = new THREE.PlaneGeometry(0.7, 3.2, 1, 6);
    {
      const p = leafGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 1.6; p.setXYZ(i, p.getX(i) * (1 - y / 3.6), -0.15 * y * y, y); }
      leafGeo.computeVertexNormals();
    }
    for (let n = 0; n < 16; n++) {
      const a = (n / 16) * Math.PI * 2 + r() * 0.3, d = OASIS.r * (0.62 + r() * 0.3);
      const x = OASIS.x + Math.cos(a) * d, z = OASIS.z + Math.sin(a) * d;
      const palm = new THREE.Group();
      const hgt = 6 + r() * 3, lean = (r() - 0.5) * 0.4;
      const tr0 = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, hgt, 8), trunkM);
      tr0.position.y = hgt / 2; tr0.castShadow = true;
      const top = new THREE.Group();
      top.position.y = hgt;
      for (let l = 0; l < 7; l++) {
        const lf = new THREE.Mesh(leafGeo, leafM);
        lf.rotation.y = (l / 7) * Math.PI * 2;
        lf.castShadow = true;
        top.add(lf);
      }
      const holder = new THREE.Group();
      holder.add(tr0, top);
      holder.rotation.z = lean;
      palm.add(holder);
      scene.add(palm);
      const dd: Deco = { obj: palm, inst: null, i: 0, x, z, s: 1, ry: 0, sink: 0.2, chunk: chunkOf(x, z) };
      decos.push(dd);
      placeDeco(dd);
    }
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

  // ---- 砂粒 ----
  let grains = new Grains(GRAINS[gfx.level].max);
  scene.add(grains.points);
  let grainLevel = gfx.level;

  // ---- 主人公 ----
  const rig = makeRig();
  scene.add(rig.root);
  let player: PlayerState = newPlayer(SPAWN[0], heightAt(...SPAWN), SPAWN[1]);

  // ---- ミニマップ ----
  const MAPN = 192;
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

  const input: Input = { mx: 0, mz: 0, run: false, jump: false, dig: false, pile: false };
  let camYaw = Math.PI * 0.15, camPitch = 0.38, camDist = 7.5, camDistNow = 7.5, lastLook = -10;
  const edge = edges();
  let started = false, done = false, playTime = 0, clock = 0, dayT = 0.32;
  let toast: string | null = null, toastT = 0, toastKey = "", toastCool = 0;
  let prevJump = false, size = 1, bag = 0, mode: Hud["mode"] = null, signal = 0, beepT = 0, crunchT = 0, terrainChanged = false;
  let mouseDig = false, mousePile = false;
  const found = () => tobjs.filter((o) => o.got).length;
  const level = () => Math.min(8, Math.floor(found() / 3));
  const cap = () => 8 + level() * 3;
  const volRate = () => 2.1 + level() * 0.45;
  let aim: { x: number; z: number; ok: boolean } | null = null;

  const say = (text: string, t = 2.6, key = text) => {
    if (key === toastKey && toastCool > 0) return;
    toast = text; toastT = t; toastKey = key; toastCool = t + 1.5;
  };

  // ---- 視点の操作(island と同じ) ----
  const drags = new Map<number, { x: number; y: number }>();
  const locked = () => document.pointerLockElement === cv;
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse") {
      if (!started) return;
      if (!locked()) {
        try { const p = cv.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* 使えない環境ではドラッグで視点を動かす */ }
        // 視点を固定できない環境でも掘れるように、押している間は掘る/盛る
        if (e.button === 0) mouseDig = true;
        if (e.button === 2) mousePile = true;
      }
      if (e.button !== 0 && e.button !== 2) return;
    }
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { cv.setPointerCapture(e.pointerId); } catch { /* 何もしない */ }
  };
  const onDocDown = (e: MouseEvent) => {
    if (!locked()) return;
    if (e.button === 0) mouseDig = true;
    if (e.button === 2) mousePile = true;
  };
  const onDocUp = (e: MouseEvent) => {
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
  const onWheel = (e: WheelEvent) => { e.preventDefault(); camDist = clamp(camDist * (1 + Math.sign(e.deltaY) * 0.1), 3, 16); };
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
  function look(dx: number, dy: number) {
    camYaw += dx * 0.01;
    camPitch = clamp(camPitch + dy * 0.01, -0.3, 1.35);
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
    const s: Save = {
      found: tobjs.filter((o) => o.got).map((o) => o.t.id), time: Math.round(playTime * 10) / 10,
      bag: Math.round(bag * 100) / 100, pos: [Math.round(player.x * 10) / 10, Math.round(player.z * 10) / 10],
    };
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

  const emit = () => {
    const pd = partOfDay();
    let a: Hud["aim"] = null;
    if (aim && started) {
      const k = tr.idx(aim.x, aim.z);
      a = { mat: MAT_NAME[tr.mat(k)], depth: Math.max(0, Math.round((tr.h0[k] - tr.h[k]) * 10) / 10), ok: aim.ok };
    }
    onHud({
      started, found: found(), total: tobjs.length, time: playTime, clock: pd.clock, part: pd.part,
      bag, cap: cap(), level: level(), size, signal, aim: a, toast, done, swimming: player.swimming, mode,
      foundIds: tobjs.filter((o) => o.got).map((o) => o.t.id),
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
    const R = 55, k = W / (R * 2), px = MAPN / SIZE;
    g.imageSmoothingEnabled = true;
    g.drawImage(mapImg, (player.x - R + HALF) * px, (player.z - R + HALF) * px, R * 2 * px, R * 2 * px, 0, 0, W, W);
    // キャンプ
    const cx = (SPAWN[0] - player.x) * k + W / 2, cz = (SPAWN[1] - player.z) * k + W / 2;
    g.fillStyle = "#c2410c"; g.fillRect(cx - 3, cz - 3, 6, 6);
    // 掘り出したけれど拾っていないお宝
    for (const o of tobjs) {
      if (o.got || !o.open) continue;
      const x = (o.t.x - player.x) * k + W / 2, z = (o.t.z - player.z) * k + W / 2;
      g.fillStyle = "#ffe27a"; g.beginPath(); g.arc(x, z, 3, 0, Math.PI * 2); g.fill();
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

  const start = (sv: Save | null) => {
    sound.init();
    sound.ctx?.resume().catch(() => {});
    tr.reset();
    lastTerrain = "";
    if (sv?.terrain && tr.decode(sv.terrain)) lastTerrain = sv.terrain;
    refreshDirty();
    drawMapImg();
    for (const d of decos) placeDeco(d);
    const ids = new Set(sv?.found ?? []);
    tobjs.forEach((o) => { o.got = ids.has(o.t.id); o.g.visible = !o.got; });
    refreshTreasures();
    playTime = sv?.time ?? 0;
    bag = clamp(sv?.bag ?? 0, 0, cap());
    done = tobjs.every((o) => o.got);
    const [px, pz] = sv?.pos ?? SPAWN;
    player = newPlayer(px, heightAt(px, pz), pz);
    camYaw = Math.PI * 0.15; camPitch = 0.38; camDist = 7.5; camDistNow = 7.5;
    prevJump = true;
    started = true;
    terrainChanged = false;
    if (!sv || sv.found.length === 0) say("探知機の音が速くなるところを掘ってみよう", 4.5);
    emit();
  };

  // カメラは主人公にしっかりついていく。地面にめりこむときだけ近づける
  const camTarget = new THREE.Vector3();
  let camTY = 0;
  const placeCamera = (dt: number, snap = false) => {
    camTY = snap ? player.y : camTY + (player.y - camTY) * (1 - Math.exp(-dt * 12));
    camTarget.set(player.x, camTY + 1.55, player.z);
    const cp = Math.cos(camPitch), spch = Math.sin(camPitch);
    let dist = camDist;
    for (let i = 1; i <= 14; i++) {
      const t = (i / 14) * camDist;
      const x = camTarget.x + Math.sin(camYaw) * cp * t, z = camTarget.z + Math.cos(camYaw) * cp * t, y = camTarget.y + spch * t;
      if (y < heightAt(x, z) + 0.45) { dist = Math.max(1.1, t - camDist / 14); break; }
    }
    camDistNow = snap || dist < camDistNow ? dist : camDistNow + (dist - camDistNow) * (1 - Math.exp(-dt * 3));
    const dd = camDistNow;
    camera.position.set(camTarget.x + Math.sin(camYaw) * cp * dd, camTarget.y + spch * dd, camTarget.z + Math.cos(camYaw) * cp * dd);
    const gnd = heightAt(camera.position.x, camera.position.z);
    camera.position.y = Math.max(camera.position.y, gnd + 0.35, gnd < WATER ? WATER + 0.3 : -99);
    camera.lookAt(camTarget);
  };

  /** 画面の真ん中が指す地面。遠すぎるときは足もとの少し前 */
  const dir = new THREE.Vector3();
  const findAim = () => {
    camera.getWorldDirection(dir);
    const o = camera.position;
    let prev = 0, hit = -1;
    for (let t = 0.5; t < 40; t += 0.35) {
      if (o.y + dir.y * t < heightAt(o.x + dir.x * t, o.z + dir.z * t)) { hit = t; break; }
      prev = t;
    }
    if (hit > 0) {
      let a = prev, b = hit;
      for (let i = 0; i < 7; i++) {
        const m = (a + b) / 2;
        if (o.y + dir.y * m < heightAt(o.x + dir.x * m, o.z + dir.z * m)) b = m; else a = m;
      }
      const x = o.x + dir.x * b, z = o.z + dir.z * b;
      const hd = Math.hypot(x - player.x, z - player.z), vd = Math.abs(heightAt(x, z) - player.y);
      if (hd <= REACH && vd < 5.5 && hd > 0.6) return { x, z, ok: true };
    }
    const fx = player.x + Math.sin(player.yaw) * 2.2, fz = player.z + Math.cos(player.yaw) * 2.2;
    return { x: fx, z: fz, ok: true };
  };

  const drawRing = () => {
    if (!aim || !started) { ring.visible = false; dot.visible = false; return; }
    ring.visible = true; dot.visible = true;
    const rr = SIZES[size];
    const p = ringGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i <= RING; i++) {
      const a = (i / RING) * Math.PI * 2;
      const x = aim.x + Math.cos(a) * rr, z = aim.z + Math.sin(a) * rr;
      p.setXYZ(i, x, heightAt(x, z) + 0.06, z);
    }
    p.needsUpdate = true;
    dot.position.set(aim.x, heightAt(aim.x, aim.z) + 0.06, aim.z);
    const m = tr.mat(tr.idx(aim.x, aim.z));
    ringMat.color.set(mode === "pile" ? 0x8fd0ff : m === MAT.ROCK ? 0x9a9a9a : mode === "dig" ? 0xffb347 : 0xffffff);
  };

  const tmpCol = new THREE.Color();
  const colOf = (m: number) => tmpCol.copy(MAT_COL[m]).convertSRGBToLinear();

  // ---- 掘る・盛る ----
  const act = (dt: number, dig: boolean, pile: boolean) => {
    mode = null;
    if (!aim || done && false) return;
    const rr = SIZES[size], area = (Math.PI * rr * rr) / 2;
    const gs = GRAINS[gfx.level].flow;
    if (dig) {
      mode = "dig";
      const room = cap() - bag;
      if (room <= 0.01) { say("バッグがいっぱい。右クリック(盛る)で土を置こう", 2.6, "full"); return; }
      const res = tr.dig(aim.x, aim.z, rr, (volRate() / area) * dt, room);
      if (res.vol <= 1e-5) {
        if (tr.mat(tr.idx(aim.x, aim.z)) === MAT.ROCK) {
          say("岩盤は掘れません", 1.6, "rock");
          if (crunchT <= 0) { sound.clink(); crunchT = 0.3; }
        }
        return;
      }
      bag += res.vol;
      terrainChanged = true;
      // 土をすくって背中のバッグへ投げ入れる
      const n = Math.min(60, Math.round(res.vol * 260 * gs) + 1);
      const c = colOf(Math.max(0, res.mat));
      const y = heightAt(aim.x, aim.z);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = Math.random() * rr;
        const x = aim.x + Math.cos(a) * s, z = aim.z + Math.sin(a) * s;
        const tx = player.x - x, tz = player.z - z;
        grains.spawn(x, y + 0.1, z, tx * 0.9 + (Math.random() - 0.5) * 2, 4 + Math.random() * 4, tz * 0.9 + (Math.random() - 0.5) * 2, c, 0.06 + Math.random() * 0.05, 1.2);
      }
      if (Math.random() < 0.35 * gs) grains.spawn(aim.x, y + 0.3, aim.z, (Math.random() - 0.5) * 1.5, 0.8, (Math.random() - 0.5) * 1.5, colOf(Math.max(0, res.mat)), 0.9 + Math.random() * 0.8, 1.4, 0.03);
      if (crunchT <= 0) { sound.crunch(res.mat >= 2 ? 1 : 0); crunchT = 0.24; }
    } else if (pile) {
      mode = "pile";
      if (bag <= 0.01) { say("バッグが空です。まず掘ろう", 2, "empty"); return; }
      const v = tr.pile(aim.x, aim.z, rr, ((volRate() * 1.5) / area) * dt, bag);
      if (v <= 1e-5) return;
      bag = Math.max(0, bag - v);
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
    }
  };

  let animPhase = 0, digPhase = 0;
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
    if (mode === "dig") {
      digPhase += dt * 9;
      const s = Math.sin(digPhase);
      ar = -0.9 + s * 0.7; al = -0.7 + s * 0.6; bodyX = 0.35 + s * 0.15;
    } else if (mode === "pile") {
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
    const fill = bag / cap();
    rig.bag.scale.set(0.8 + fill * 0.5, 0.75 + fill * 0.65, 0.7 + fill * 0.8);
    rig.bag.position.z = -0.3 - fill * 0.12;
  };

  const SIM = 1 / 90;
  let simAcc = 0;
  let raf = 0, last = performance.now(), hudT = 0, miniT = 0, saveT = 0, envT = 0, mapT = 0, flowSm = 0;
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
      if (edge("size", pad.x || pad.rb)) size = (size + 1) % SIZES.length;
      if (edge("sizeb", pad.lb)) size = (size + SIZES.length - 1) % SIZES.length;
      if (pad.rx || pad.ry) look(-pad.rx * 240 * dt, pad.ry * 150 * dt);
      if (edge("start", pad.start || pad.a) && !started) opts.onPadStart?.();
    }

    if (started) {
      if (!done) playTime += dt;
      const jumpPressed = jump && !prevJump;
      prevJump = jump;
      const busy = dig || pile;
      const ev = stepPlayer(player, { mx, mz, run, jumpPressed, jumpHeld: jump, camYaw, busy }, dt, heightAt);
      for (const pl of pillars) {
        if (player.y > pl.top - 0.1) continue;
        const dx = player.x - pl.x, dz = player.z - pl.z, d = Math.hypot(dx, dz), min = pl.r + 0.42;
        if (d < min && d > 1e-6) { player.x = pl.x + (dx / d) * min; player.z = pl.z + (dz / d) * min; }
      }
      if (ev === "jump") sound.jump();
      if (ev === "splash") sound.splash();
      if (ev === "edge") say("この先は砂嵐で進めない", 2, "edge");
      // 前へ歩くときだけ、カメラをゆっくり背中側へ回す
      const forward = mz > 0.35 && Math.abs(mx) < 0.5 && !busy;
      if (forward && clock - lastLook > 2.2 && !locked()) {
        let d = player.yaw + Math.PI - camYaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        camYaw += d * Math.min(1, dt * 0.35);
      }
      placeCamera(dt);
      aim = findAim();
      act(dt, dig, pile);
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
    animate(dt);
    drawRing();
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast = null; }

    // 時間と光
    const ang = (dayT - 0.25) * Math.PI * 2;
    const elev = Math.sin(ang);
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.8, elev, 0.5).normalize();
    const mood = moodAt(elev);
    const night = clamp(-elev * 4, 0, 1);
    skyU.top.value.copy(mood.top); skyU.hor.value.copy(mood.hor); skyU.sun.value.copy(sunDir); skyU.night.value = night;
    fog.color.copy(mood.hor);
    renderer.setClearColor(mood.hor);
    envT -= dt;
    if (envT <= 0 && gfx.level !== "low") {
      envT = gfx.level === "mid" ? 6 : 3;
      env = baker.update();
      waterMat.envMap = env;
      for (const o of tobjs) o.mt.envMap = env;
    }
    hemi.color.copy(mood.amb); hemi.intensity = mood.hemi;
    const lightDir = elev > -0.05 ? sunDir : sunDir.clone().negate();
    sun.color.copy(mood.light); sun.intensity = mood.li;
    const focus = started ? new THREE.Vector3(player.x, player.y, player.z) : new THREE.Vector3(0, 8, 0);
    sun.position.copy(focus).addScaledVector(lightDir, 160);
    sun.target.position.copy(focus);
    starMat.opacity = night * 0.9;
    stars.position.copy(camera.position);
    sky.position.copy(camera.position);
    stars.rotation.y = clock * 0.004;
    // 夜はヘッドライト
    headlamp.intensity = started ? night * 70 : 0;
    rig.lamp.updateWorldMatrix(true, false);
    rig.lamp.getWorldPosition(headlamp.position);
    const ax = aim ? aim.x : player.x + Math.sin(player.yaw) * 6, az = aim ? aim.z : player.z + Math.cos(player.yaw) * 6;
    headlamp.target.position.set(ax, heightAt(ax, az), az);
    (rig.lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = night * 3;
    lanternMat.emissiveIntensity = 0.3 + night * 3;
    lanternLight.intensity = night * 14;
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
    setMuted: (m) => sound.setMuted(m),
    setQuality: (q) => gfx.setPref(q),
    dispose: () => {
      cancelAnimationFrame(raf);
      if (started) save();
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
