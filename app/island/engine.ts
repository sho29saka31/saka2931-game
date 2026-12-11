// ひかりの島の描画と進行。client.tsx から動的に読み込む。
import * as THREE from "three";
import { buildHeights, buildWorld, fbm, sampleHeights, SEG, SIZE, WATER, type Landmark } from "./world";
import { ColliderGrid, newPlayer, stepPlayer, type PlayerState } from "./player";
import { Gfx, type GfxInfo } from "../components/gfx";
import type { QualityPref } from "../components/quality";
import { edges, readPad } from "../components/pad";

export type Hud = {
  started: boolean; found: number; total: number; time: number; clock: string; part: string;
  hint: { angle: number; dist: number; text: string } | null;
  toast: string | null; done: boolean; swimming: boolean; gliding: boolean;
};
export type Input = { mx: number; mz: number; run: boolean; jump: boolean };
export type Save = { found: number[]; time: number };
export type Handle = {
  input: Input;
  start: (save: Save | null) => void;
  look: (dx: number, dy: number) => void;
  setMuted: (m: boolean) => void;
  setHint: (h: boolean) => void;
  setQuality: (q: QualityPref) => void;
  dispose: () => void;
};

const DAY = 300; // 1日の長さ(秒)

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// 時間帯ごとの色(太陽の高さで補間する)
type Mood = { top: THREE.Color; hor: THREE.Color; light: THREE.Color; li: number; hemi: number; amb: THREE.Color };
const MOODS: [number, Mood][] = [
  [-0.35, { top: new THREE.Color("#040817"), hor: new THREE.Color("#0f1a38"), light: new THREE.Color("#7f9cff"), li: 0.45, hemi: 0.35, amb: new THREE.Color("#2a3a6a") }],
  [-0.05, { top: new THREE.Color("#1a1f4a"), hor: new THREE.Color("#5a3a6a"), light: new THREE.Color("#9fb0ff"), li: 0.3, hemi: 0.45, amb: new THREE.Color("#4a4070") }],
  [0.06, { top: new THREE.Color("#3a4690"), hor: new THREE.Color("#ff9a62"), light: new THREE.Color("#ffad70"), li: 1.6, hemi: 0.75, amb: new THREE.Color("#b07a80") }],
  [0.3, { top: new THREE.Color("#3f7fd6"), hor: new THREE.Color("#b6dbf5"), light: new THREE.Color("#fff1dc"), li: 2.7, hemi: 1.05, amb: new THREE.Color("#9fc2e8") }],
  [1, { top: new THREE.Color("#2f6fd0"), hor: new THREE.Color("#c4e2f7"), light: new THREE.Color("#fffaf0"), li: 3.0, hemi: 1.1, amb: new THREE.Color("#a8cdf0") }],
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

class Sound {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  wind: GainNode | null = null;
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
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 500;
    this.wind = ctx.createGain(); this.wind.gain.value = 0.05;
    src.connect(lp); lp.connect(this.wind); this.wind.connect(this.master); src.start();
  }
  tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = "sine") {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + len + 0.05);
  }
  chime() { [880, 1108.7, 1318.5, 1760].forEach((f, i) => this.tone(f, i * 0.07, 0.6, 0.12)); }
  fanfare() { [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => this.tone(f, i * 0.12, 0.9, 0.12, "triangle")); }
  jump() { this.tone(330, 0, 0.12, 0.05, "triangle"); }
  splash() { this.tone(160, 0, 0.25, 0.08); }
  setWind(v: number) { if (this.wind && this.ctx) this.wind.gain.setTargetAtTime(v, this.ctx.currentTime, 0.3); }
  setMuted(m: boolean) { this.muted = m; if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05); }
  close() { this.ctx?.close().catch(() => {}); }
}

type Rig = {
  root: THREE.Group; body: THREE.Group; armL: THREE.Group; armR: THREE.Group; legL: THREE.Group; legR: THREE.Group; glider: THREE.Group;
};
function makeRig(shadows: boolean): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mat = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const shirt = mat(0xf4efe6), skin = mat(0xf1c7a0, 0.7), hair = mat(0x3b2a20, 0.9), pants = mat(0x2f4a6b), shoe = mat(0x5a3a2a), bag = mat(0xc2410c, 0.6);
  const m = (g: THREE.BufferGeometry, mt: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
    const o = new THREE.Mesh(g, mt);
    o.position.set(x, y, z);
    o.castShadow = shadows;
    parent.add(o);
    return o;
  };
  m(new THREE.CapsuleGeometry(0.32, 0.5, 4, 10), shirt, 0, 1.08, 0);
  m(new THREE.BoxGeometry(0.46, 0.5, 0.22), bag, 0, 1.12, -0.3);
  m(new THREE.SphereGeometry(0.3, 18, 14), skin, 0, 1.72, 0);
  const hr = m(new THREE.SphereGeometry(0.325, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 1.76, -0.03);
  hr.rotation.x = -0.25;
  const eye = mat(0x1b1b1b, 0.4);
  m(new THREE.SphereGeometry(0.04, 8, 6), eye, -0.1, 1.74, 0.27);
  m(new THREE.SphereGeometry(0.04, 8, 6), eye, 0.1, 1.74, 0.27);
  const scarf = m(new THREE.TorusGeometry(0.22, 0.07, 8, 16), bag, 0, 1.46, 0);
  scarf.rotation.x = Math.PI / 2;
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
  const glider = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-1.9, 0); shape.quadraticCurveTo(0, 0.9, 1.9, 0); shape.lineTo(0, -0.5); shape.closePath();
  const wing = new THREE.Mesh(new THREE.ShapeGeometry(shape, 12), new THREE.MeshStandardMaterial({ color: 0xffb347, side: THREE.DoubleSide, roughness: 0.6 }));
  wing.rotation.x = -Math.PI / 2;
  wing.castShadow = shadows;
  glider.add(wing);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x333333 });
  for (const x of [-1.5, 1.5]) {
    glider.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 0, 0.1), new THREE.Vector3(0, -1.2, 0)]), lineMat));
  }
  glider.position.y = 3.1;
  glider.visible = false;
  root.add(glider);
  return { root, body, armL, armR, legL, legR, glider };
}

export function createIsland(
  container: HTMLElement,
  mini: HTMLCanvasElement | null,
  onHud: (h: Hud) => void,
  onSave: (s: Save) => void,
  opts: {
    quality: QualityPref; muted: boolean; hint: boolean;
    onInfo?: (i: GfxInfo) => void;
    /** ゲームパッドのスタートボタンで始めるとき(セーブの読み込みは画面側が受け持つ) */
    onPadStart?: () => void;
    /** マウスで視点を動かせる状態になったか */
    onLock?: (locked: boolean) => void;
  },
): Handle {
  const scene = new THREE.Scene();
  const fog = new THREE.Fog(0xb6dbf5, 90, 520);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 3000);
  const gfx = new Gfx(container, scene, camera, {
    pref: opts.quality, bloom: { strength: 0.55, radius: 0.6, threshold: 0.95 }, vignette: 0.3, onInfo: opts.onInfo,
  });
  const renderer = gfx.renderer;
  const cv = renderer.domElement;
  const dens = gfx.density;

  // 空
  const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, night: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sun; uniform float night; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float h = max(d.y, 0.0);
        vec3 c = mix(hor, top, pow(h, 0.5));
        float s = max(dot(d, sun), 0.0);
        c += vec3(1.0, 0.75, 0.45) * pow(s, 12.0) * 0.35 * (1.0 - night);
        c += vec3(1.0, 0.95, 0.85) * pow(s, 600.0) * 3.0 * (1.0 - night);
        float m = max(dot(d, -sun), 0.0);
        c += vec3(0.85, 0.9, 1.0) * pow(m, 900.0) * 2.0 * night;
        if (d.y < 0.0) c = hor;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -2;
  scene.add(sky);
  const starGeo = new THREE.BufferGeometry();
  {
    const r = rng(5), pts: number[] = [];
    for (let i = 0; i < 1400; i++) {
      const u = r() * 2 - 1, a = r() * Math.PI * 2, y = Math.abs(u);
      const k = Math.sqrt(1 - y * y);
      pts.push(Math.cos(a) * k * 1400, y * 1400, Math.sin(a) * k * 1400);
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  }
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  const hemi = new THREE.HemisphereLight(0xbfdcff, 0x5a6a3a, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  const sc = sun.shadow.camera;
  sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.4;
  scene.add(sun, sun.target);
  gfx.addShadowLight(sun);
  // 空の映り込み(海やかけらに映す)。時間で空が変わるので、ときどき作り直す
  const baker = gfx.envBaker(sky, 1500);
  let env = baker.update();

  // 地形
  const heights = buildHeights();
  const n = SEG + 1;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heights[i]);
  geo.computeVertexNormals();
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color("#e2cf9c"), cWet = new THREE.Color("#a89466"), cGrass = new THREE.Color("#6fa14a"), cGrass2 = new THREE.Color("#4f8a3c");
  const cForest = new THREE.Color("#3f6f35"), cRock = new THREE.Color("#8a8580"), cRock2 = new THREE.Color("#6e6a66"), cSnow = new THREE.Color("#f4f6f8");
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nor.getY(i);
    const v = fbm(x * 0.05, z * 0.05, 2) * 0.5 + 0.5;
    if (y < WATER - 0.5) tmp.copy(cWet).lerp(cSand, clamp((y + 6) / 6, 0, 1) * 0.5);
    else if (y < 2.2) tmp.copy(cSand);
    else {
      const forest = fbm(x * 0.012 + 3, z * 0.012, 3);
      tmp.copy(cGrass).lerp(cGrass2, v).lerp(cForest, clamp(forest * 2, 0, 0.8));
      if (y < 3.2) tmp.lerp(cSand, (3.2 - y));
      const rock = clamp((0.86 - ny) * 7, 0, 1) + clamp((y - 36) / 10, 0, 1);
      tmp.lerp(v > 0.5 ? cRock : cRock2, clamp(rock, 0, 1));
      if (y > 50) tmp.lerp(cSnow, clamp((y - 50) / 5, 0, 1) * clamp(ny * 1.4 - 0.4, 0, 1));
    }
    const j = 0.94 + v * 0.12;
    colors[i * 3] = tmp.r * j; colors[i * 3 + 1] = tmp.g * j; colors[i * 3 + 2] = tmp.b * j;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  terrain.receiveShadow = true;
  scene.add(terrain);
  // 地形の外側の海底
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x6e6550, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -16;
  scene.add(floor);

  // 海(頂点シェーダーで波を立てる)
  const waterU = { uTime: { value: 0 } };
  const wseg = dens < 1 ? 90 : dens < 2 ? 160 : 220;
  const waterGeo = new THREE.PlaneGeometry(1600, 1600, wseg, wseg);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x2f7fb5, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.82, envMap: env, envMapIntensity: 0.9 });
  waterMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = waterU.uTime;
    sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader
      .replace("#include <beginnormal_vertex>", `vec4 wpw = modelMatrix * vec4(position, 1.0);
      float wa = wpw.x * 0.06 + uTime * 1.1, wb = wpw.z * 0.08 + uTime * 0.8, wc = (wpw.x + wpw.z) * 0.15 + uTime * 1.9;
      float wdx = cos(wa) * 0.0132 + cos(wc) * 0.012;
      float wdz = cos(wb) * 0.0144 + cos(wc) * 0.012;
      vec3 objectNormal = normalize(vec3(-wdx, 1.0, -wdz));`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
      transformed.y += sin(wa) * 0.22 + sin(wb) * 0.18 + sin(wc) * 0.08;`);
  };
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = WATER;
  water.renderOrder = 1;
  scene.add(water);

  // 置き物(灯台・風車・家・遺跡・桟橋・大きな木)
  const world = buildWorld();
  const grid = new ColliderGrid(world.colliders);
  const stone = new THREE.MeshStandardMaterial({ color: 0xb9b0a2, roughness: 0.9 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x8f877b, roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.85 });
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x2a3340, emissive: 0xffc46b, emissiveIntensity: 0 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffd36b, emissiveIntensity: 0.4 });
  const add = (o: THREE.Object3D, cast = true) => {
    o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = cast; m.receiveShadow = true; } });
    scene.add(o);
    return o;
  };
  const rotors: THREE.Object3D[] = [];
  let beam: THREE.Mesh | null = null;
  let beamHolder: THREE.Object3D | null = null;
  const build = (l: Landmark) => {
    const g = new THREE.Group();
    g.position.set(l.x, l.y, l.z);
    if (l.kind === "house") {
      const walls = new THREE.Mesh(new THREE.BoxGeometry(l.w, 4.3, l.d), new THREE.MeshStandardMaterial({ color: 0xf3e9d8, roughness: 0.9 }));
      walls.position.y = 2.15; g.add(walls);
      const roofMat = new THREE.MeshStandardMaterial({ color: l.color, roughness: 0.7, flatShading: true });
      if (l.flat) {
        // 屋上に上がれる家: 平らな屋根と低い手すり
        const slab = new THREE.Mesh(new THREE.BoxGeometry(l.w + 0.4, 0.3, l.d + 0.4), roofMat);
        slab.position.y = 4.15; g.add(slab);
        for (const [w, d, x, z] of [[l.w + 0.4, 0.2, 0, l.d / 2 + 0.1], [l.w + 0.4, 0.2, 0, -l.d / 2 - 0.1], [0.2, l.d + 0.4, -l.w / 2 - 0.1, 0]] as const) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), roofMat);
          rail.position.set(x, 4.55, z); g.add(rail);
        }
      } else {
        const rg = new THREE.ConeGeometry(Math.SQRT1_2, 2.8, 4, 1);
        rg.rotateY(Math.PI / 4); // 底面を一辺1の正方形にしてから家の大きさへ伸ばす
        const roof = new THREE.Mesh(rg, roofMat);
        roof.scale.set(l.w + 0.8, 1, l.d + 0.8);
        roof.position.y = 4.3 + 1.4; g.add(roof);
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2, 0.1), wood);
      door.position.set(0, 1, l.d / 2 + 0.03); g.add(door);
      for (const x of [-l.w / 2 + 1.3, l.w / 2 - 1.3]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.1), windowMat);
        w.position.set(x, 2.6, l.d / 2 + 0.03); g.add(w);
      }
    } else if (l.kind === "windmill") {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 14, 12), stone);
      tower.position.y = 7; g.add(tower);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(3.0, 2.4, 12), new THREE.MeshStandardMaterial({ color: 0x8b3a2a, roughness: 0.8 }));
      cap.position.y = 15.2; g.add(cap);
      const hub = new THREE.Group();
      hub.position.set(0, 12.5, 3.2);
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7.5, 0.12), new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.8 }));
        blade.position.y = 4; const arm = new THREE.Group(); arm.rotation.z = (i * Math.PI) / 2; arm.add(blade); hub.add(arm);
      }
      g.add(hub); rotors.push(hub);
      g.rotation.y = 0.8;
    } else if (l.kind === "lighthouse") {
      const c = document.createElement("canvas"); c.width = 16; c.height = 128;
      const cg = c.getContext("2d")!;
      for (let i = 0; i < 6; i++) { cg.fillStyle = i % 2 ? "#c8402f" : "#f6f2ea"; cg.fillRect(0, (i * 128) / 6, 16, 128 / 6); }
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 3.2, 16, 16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
      tower.position.y = 8; g.add(tower);
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.4, 16), stoneDark);
      deck.position.y = 16.2; g.add(deck);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 1.6, 12), lampMat);
      lamp.position.y = 17.2; g.add(lamp);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.25, 0.25, 16), new THREE.MeshStandardMaterial({ color: 0xc8402f }));
      roof.position.y = 18 - 0.12; g.add(roof);
      const b = new THREE.Mesh(new THREE.ConeGeometry(6, 90, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe8a8, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      b.rotation.z = Math.PI / 2; b.position.x = 45;
      const holder = new THREE.Group(); holder.position.y = 17.2; holder.add(b); g.add(holder);
      beam = b; beamHolder = holder;
    } else if (l.kind === "pillar") {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(l.r * 0.92, l.r * 1.05, l.h, 10), stone);
      p.position.y = l.h / 2; g.add(p);
      const capm = new THREE.Mesh(new THREE.BoxGeometry(l.r * 2.3, 0.35, l.r * 2.3), stoneDark);
      capm.position.y = l.h - 0.17; g.add(capm);
    } else if (l.kind === "block") {
      const b = new THREE.Mesh(new THREE.BoxGeometry(l.w, l.h, l.d), l.h > 1 ? wood : stoneDark);
      b.position.y = l.h / 2; g.add(b);
    } else if (l.kind === "pier") {
      g.rotation.y = l.angle;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.3, l.len + 4), wood);
      deck.position.set(0, -0.15, l.len / 2); g.add(deck);
      for (let i = 0; i <= l.len; i += 5) for (const x of [-2.1, 2.1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 6, 6), wood);
        post.position.set(x, -2.6, i); g.add(post);
      }
    } else if (l.kind === "tree-big") {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, 15, 10), new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 1 }));
      trunk.position.y = 7; g.add(trunk);
      const leaf = new THREE.MeshStandardMaterial({ color: 0x3c7a3a, roughness: 0.9, flatShading: true });
      const r = rng(77);
      for (let i = 0; i < 9; i++) {
        const s = new THREE.Mesh(new THREE.IcosahedronGeometry(4 + r() * 2.5, 1), leaf);
        s.position.set((r() - 0.5) * 11, 15 + r() * 6, (r() - 0.5) * 11); g.add(s);
      }
    }
    add(g);
  };
  world.landmarks.forEach(build);

  // 木・岩・草・花
  const r = rng(2024);
  const slopeAt = (x: number, z: number) => {
    const e = 1;
    return Math.hypot(sampleHeights(heights, x + e, z) - sampleHeights(heights, x - e, z), sampleHeights(heights, x, z + e) - sampleHeights(heights, x, z - e)) / 2;
  };
  const nearLandmark = (x: number, z: number, d: number) => world.landmarks.some((l) => Math.hypot(l.x - x, l.z - z) < d) || world.crystals.some((c) => Math.hypot(c.x - x, c.z - z) < 4);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const treeColliders: { x: number; z: number; y: number }[] = [];

  const pineN = Math.round(1000 * dens), roundN = Math.round(700 * dens);
  const pineTrunk = new THREE.CylinderGeometry(0.22, 0.35, 3, 6); pineTrunk.translate(0, 1.5, 0);
  const pineTop = new THREE.ConeGeometry(2.2, 4.5, 7); pineTop.translate(0, 4.6, 0);
  const pineTop2 = new THREE.ConeGeometry(1.6, 3.4, 7); pineTop2.translate(0, 6.6, 0);
  const pineLeaves = new THREE.BufferGeometry();
  {
    // 2段の円すいを1つにまとめる
    const a = pineTop.toNonIndexed(), b = pineTop2.toNonIndexed();
    const pa = a.attributes.position.array as Float32Array, pb = b.attributes.position.array as Float32Array;
    const merged = new Float32Array(pa.length + pb.length); merged.set(pa); merged.set(pb, pa.length);
    pineLeaves.setAttribute("position", new THREE.BufferAttribute(merged, 3));
    pineLeaves.computeVertexNormals();
  }
  const roundTrunk = new THREE.CylinderGeometry(0.25, 0.4, 3.4, 6); roundTrunk.translate(0, 1.7, 0);
  const roundTop = new THREE.IcosahedronGeometry(2.4, 1); roundTop.translate(0, 4.6, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
  const pT = new THREE.InstancedMesh(pineTrunk, trunkMat, pineN), pL = new THREE.InstancedMesh(pineLeaves, leafMat, pineN);
  const rT = new THREE.InstancedMesh(roundTrunk, trunkMat, roundN), rL = new THREE.InstancedMesh(roundTop, leafMat, roundN);
  const placeTrees = (trunk: THREE.InstancedMesh, leaves: THREE.InstancedMesh, count: number, minH: number, maxH: number, hue: number) => {
    let k = 0, tries = 0;
    while (k < count && tries++ < count * 30) {
      const x = (r() - 0.5) * SIZE * 0.9, z = (r() - 0.5) * SIZE * 0.9;
      const y = sampleHeights(heights, x, z);
      if (y < minH || y > maxH || slopeAt(x, z) > 0.7) continue;
      const forest = fbm(x * 0.012 + 3, z * 0.012, 3);
      if (forest < -0.05 && r() > 0.15) continue;
      if (Math.hypot(x + 70, z - 70) < 48 && r() > 0.1) continue; // 村はひらけた場所に
      if (nearLandmark(x, z, 9)) continue;
      const s = 0.75 + r() * 0.7;
      q.setFromAxisAngle(up, r() * 6.28);
      m4.compose(p3.set(x, y - 0.2, z), q, s3.set(s, s * (0.85 + r() * 0.4), s));
      trunk.setMatrixAt(k, m4); leaves.setMatrixAt(k, m4);
      leaves.setColorAt(k, col.setHSL(hue + r() * 0.06, 0.45 + r() * 0.15, 0.24 + r() * 0.12));
      treeColliders.push({ x, z, y });
      k++;
    }
    trunk.count = leaves.count = k;
    trunk.castShadow = leaves.castShadow = true;
    trunk.receiveShadow = leaves.receiveShadow = true;
    scene.add(trunk, leaves);
  };
  placeTrees(pT, pL, pineN, 8, 46, 0.3);
  placeTrees(rT, rL, roundN, 2.6, 26, 0.23);
  // 木の幹にはぶつかる
  const treeGrid = new ColliderGrid(treeColliders.map((t) => ({ kind: "cyl" as const, x: t.x, z: t.z, r: 0.45, bottom: t.y - 2, top: t.y + 6 })));

  const rockN = Math.round(320 * Math.min(1.6, dens));
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x8d8880, roughness: 1, flatShading: true }), rockN);
  for (let i = 0; i < rockN; i++) {
    let x = 0, z = 0, y = -99;
    for (let t = 0; t < 20 && (y < 0.5 || nearLandmark(x, z, 8)); t++) { x = (r() - 0.5) * SIZE * 0.85; z = (r() - 0.5) * SIZE * 0.85; y = sampleHeights(heights, x, z); }
    const s = 0.4 + r() * r() * 2.6;
    q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
    m4.compose(p3.set(x, y + s * 0.2, z), q, s3.set(s, s * (0.6 + r() * 0.4), s));
    rocks.setMatrixAt(i, m4);
  }
  rocks.castShadow = true; rocks.receiveShadow = true;
  scene.add(rocks);

  const grassN = Math.round(9000 * dens);
  const blade = new THREE.BufferGeometry();
  {
    const v: number[] = [], c: number[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI, ox = Math.cos(a) * 0.12, oz = Math.sin(a) * 0.12, tx = (Math.random() - 0.5) * 0.2;
      v.push(-ox, 0, -oz, ox, 0, oz, tx, 0.75, tx * 0.5);
      c.push(0.25, 0.45, 0.18, 0.25, 0.45, 0.18, 0.62, 0.8, 0.35);
    }
    blade.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    blade.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    blade.computeVertexNormals();
  }
  // 草と木の葉は、頂点シェーダーで風にゆらす
  const windU = { uTime: { value: 0 } };
  const sway = (m: THREE.Material, amount: number, from: number) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = windU.uTime;
      sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 wp = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
      #else
        vec2 wp = vec2(0.0);
      #endif
      float wk = max(position.y - ${from.toFixed(2)}, 0.0) * ${amount.toFixed(3)};
      float ws = sin(uTime * 1.6 + wp.x * 0.13 + wp.y * 0.07) + 0.5 * sin(uTime * 3.1 + wp.x * 0.31);
      transformed.x += ws * wk;
      transformed.z += ws * wk * 0.6;`);
    };
  };
  sway(leafMat, 0.035, 3.0);
  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
  sway(grassMat, 0.16, 0.0);
  const grass = new THREE.InstancedMesh(blade, grassMat, grassN);
  const flowerN = Math.round(900 * dens);
  const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), flowerN);
  let gk = 0, fk = 0, gt = 0;
  const flowerColors = [0xffffff, 0xffd84a, 0xff7aa8, 0xb48cff, 0xff8a4a];
  while ((gk < grassN || fk < flowerN) && gt++ < 200000) {
    // 草は群れになるように、近くにまとめて置く
    const cxp = (r() - 0.5) * SIZE * 0.85, czp = (r() - 0.5) * SIZE * 0.85;
    const y0 = sampleHeights(heights, cxp, czp);
    if (y0 < 2.6 || y0 > 34 || slopeAt(cxp, czp) > 0.55) continue;
    for (let j = 0; j < 14; j++) {
      const x = cxp + (r() - 0.5) * 9, z = czp + (r() - 0.5) * 9;
      const y = sampleHeights(heights, x, z);
      if (y < 2.6) continue;
      if (gk < grassN) {
        q.setFromAxisAngle(up, r() * 6.28);
        const s = 0.7 + r() * 0.9;
        m4.compose(p3.set(x, y - 0.05, z), q, s3.set(s, s, s));
        grass.setMatrixAt(gk++, m4);
      }
      if (fk < flowerN && r() < 0.08) {
        m4.makeTranslation(x, y + 0.35, z);
        flowers.setMatrixAt(fk, m4);
        flowers.setColorAt(fk++, col.setHex(flowerColors[Math.floor(r() * flowerColors.length)]));
      }
    }
  }
  grass.count = gk; flowers.count = fk;
  grass.receiveShadow = true;
  scene.add(grass, flowers);

  // 雲
  const clouds: THREE.Group[] = [];
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, emissive: 0x888888, emissiveIntensity: 0.25 });
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Group();
    const k = 4 + Math.floor(r() * 4);
    for (let j = 0; j < k; j++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(6 + r() * 6, 1), cloudMat);
      s.position.set((j - k / 2) * 7 + r() * 4, r() * 4, (r() - 0.5) * 8);
      s.scale.y = 0.6;
      g.add(s);
    }
    g.position.set((r() - 0.5) * 900, 95 + r() * 40, (r() - 0.5) * 900);
    scene.add(g);
    clouds.push(g);
  }

  // 光のかけら
  const crystalGeo = new THREE.OctahedronGeometry(0.65, 0);
  const crystalMat = new THREE.MeshStandardMaterial({ color: 0xbff6ff, emissive: 0x5fd8ff, emissiveIntensity: 1.6, metalness: 0.3, roughness: 0.08, envMap: env });
  const glow = glowTex("rgba(220,250,255,1)", "rgba(80,200,255,0.5)");
  const beamTex = (() => {
    const c = document.createElement("canvas"); c.width = 8; c.height = 128;
    const g = c.getContext("2d")!;
    const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, "rgba(120,220,255,0)"); gr.addColorStop(1, "rgba(120,220,255,0.9)");
    g.fillStyle = gr; g.fillRect(0, 0, 8, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  type Crystal = { id: number; x: number; y: number; z: number; hint: string; g: THREE.Group; got: boolean };
  const crystals: Crystal[] = world.crystals.map((c) => {
    const g = new THREE.Group();
    g.position.set(c.x, c.y, c.z);
    const gem = new THREE.Mesh(crystalGeo, crystalMat);
    gem.scale.y = 1.5;
    g.add(gem);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.scale.set(4, 4, 1);
    g.add(sp);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 60, 6, 1, true), new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0.5 }));
    pillar.position.y = 30;
    g.add(pillar);
    scene.add(g);
    return { ...c, g, got: false };
  });
  // かけらを取ったときの光の粒
  const burst = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xbff6ff, size: 0.35, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  const burstPos = new Float32Array(60 * 3), burstVel = new Float32Array(60 * 3);
  burst.geometry.setAttribute("position", new THREE.BufferAttribute(burstPos, 3));
  burst.visible = false;
  scene.add(burst);
  let burstT = 0;

  // 夜のホタル(主人公のまわりだけに出す)
  const FF = Math.round(260 * Math.min(2, dens));
  const ffPos = new Float32Array(FF * 3), ffCol = new Float32Array(FF * 3), ffPh = new Float32Array(FF);
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute("position", new THREE.BufferAttribute(ffPos, 3));
  ffGeo.setAttribute("color", new THREE.BufferAttribute(ffCol, 3));
  const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({
    size: 0.22, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  fireflies.frustumCulled = false;
  scene.add(fireflies);
  let ffInit = false;
  const placeFirefly = (i: number, cx: number, cz: number) => {
    for (let t = 0; t < 6; t++) {
      const a = Math.random() * Math.PI * 2, d = 4 + Math.random() * 36;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const y = sampleHeights(heights, x, z);
      if (y < 2.4 || y > 34) continue;
      ffPos[i * 3] = x; ffPos[i * 3 + 1] = y + 0.4 + Math.random() * 2.2; ffPos[i * 3 + 2] = z;
      ffPh[i] = Math.random() * 100;
      return;
    }
    ffPos[i * 3 + 1] = -100;
  };
  const updateFireflies = (night: number, cx: number, cz: number) => {
    fireflies.visible = night > 0.05;
    if (!fireflies.visible) { ffInit = false; return; }
    for (let i = 0; i < FF; i++) {
      const dx = ffPos[i * 3] - cx, dz = ffPos[i * 3 + 2] - cz;
      if (!ffInit || dx * dx + dz * dz > 44 * 44) placeFirefly(i, cx, cz);
      const ph = ffPh[i] + clock;
      ffPos[i * 3] += Math.sin(ph * 0.7) * 0.012;
      ffPos[i * 3 + 1] += Math.sin(ph * 1.3) * 0.006;
      ffPos[i * 3 + 2] += Math.cos(ph * 0.6) * 0.012;
      const b = night * Math.max(0, Math.sin(ph * 2.2)) ** 3 * 2.6;
      ffCol[i * 3] = 1.6 * b; ffCol[i * 3 + 1] = 2.2 * b; ffCol[i * 3 + 2] = 0.5 * b;
    }
    ffInit = true;
    ffGeo.attributes.position.needsUpdate = true;
    ffGeo.attributes.color.needsUpdate = true;
  };

  // 主人公
  const rig = makeRig(true);
  scene.add(rig.root);
  let player: PlayerState = newPlayer(...world.spawn);

  // ミニマップの下絵
  const mapImg = document.createElement("canvas");
  mapImg.width = mapImg.height = 200;
  {
    const g = mapImg.getContext("2d")!;
    const img = g.createImageData(200, 200);
    for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++) {
      const x = -SIZE / 2 + (i / 200) * SIZE, z = -SIZE / 2 + (j / 200) * SIZE;
      const hh = sampleHeights(heights, x, z);
      let c: [number, number, number];
      if (hh < WATER) { const d = clamp(-hh / 12, 0, 1); c = [lerp(90, 40, d), lerp(170, 110, d), lerp(205, 170, d)]; }
      else if (hh < 2.2) c = [226, 207, 156];
      else if (hh > 38) c = [150, 145, 140];
      else { const k = hh / 38; c = [lerp(110, 70, k), lerp(160, 110, k), lerp(80, 60, k)]; }
      const o = (j * 200 + i) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 230;
    }
    g.putImageData(img, 0, 0);
  }

  const sound = new Sound();
  sound.muted = opts.muted;

  const input: Input = { mx: 0, mz: 0, run: false, jump: false };
  let camYaw = Math.PI * 0.25, camPitch = 0.32, camDist = 9;
  let lastLook = -10, camDistNow = 9;
  const edge = edges();
  let started = false, done = false, playTime = 0, clock = 0, dayT = 0.3, hintOn = opts.hint;
  let toast: string | null = null, toastT = 0;
  let prevJump = false;

  // マウス・指でカメラを回す(左下の移動パッドは React 側で別に処理する)
  // パソコンでは画面をクリックするとマウスがそのまま視点操作になる(Esc で解除)
  const drags = new Map<number, { x: number; y: number }>();
  const locked = () => document.pointerLockElement === cv;
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.pointerType === "mouse" && started && !locked()) {
      try { const r = cv.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } catch { /* 使えない環境ではドラッグで操作 */ }
    }
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cv.setPointerCapture(e.pointerId);
  };
  const onLockMove = (e: MouseEvent) => {
    if (!locked()) return;
    look(-e.movementX * 0.28, e.movementY * 0.28);
  };
  const onLockChange = () => opts.onLock?.(locked());
  document.addEventListener("mousemove", onLockMove);
  document.addEventListener("pointerlockchange", onLockChange);
  const onMove = (e: PointerEvent) => {
    const d = drags.get(e.pointerId);
    if (!d || (e.pointerType === "mouse" && locked())) return;
    const k = e.pointerType === "mouse" ? 0.005 : 0.007;
    look(-(e.clientX - d.x) * k * 100, (e.clientY - d.y) * k * 100);
    d.x = e.clientX; d.y = e.clientY;
  };
  const onUp = (e: PointerEvent) => { drags.delete(e.pointerId); };
  const onWheel = (e: WheelEvent) => { e.preventDefault(); camDist = clamp(camDist * (1 + Math.sign(e.deltaY) * 0.1), 3.5, 18); };
  cv.addEventListener("pointerdown", onDown);
  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerup", onUp);
  cv.addEventListener("pointercancel", onUp);
  cv.addEventListener("wheel", onWheel, { passive: false });
  function look(dx: number, dy: number) {
    camYaw += dx * 0.01;
    camPitch = clamp(camPitch + dy * 0.01, -0.25, 1.25);
    lastLook = clock;
  }

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    gfx.resize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const save = () => onSave({ found: crystals.filter((c) => c.got).map((c) => c.id), time: Math.round(playTime * 10) / 10 });

  const partOfDay = () => {
    const h = (dayT * 24 + 24) % 24;
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    const part = h < 5 ? "夜" : h < 8 ? "朝" : h < 16 ? "昼" : h < 19 ? "夕方" : "夜";
    return { clock: `${hh}:${String(mm).padStart(2, "0")}`, part };
  };

  const emit = () => {
    let hint: Hud["hint"] = null;
    if (hintOn && started) {
      let best: Crystal | null = null, bd = Infinity;
      for (const c of crystals) if (!c.got) { const d = Math.hypot(c.x - player.x, c.z - player.z); if (d < bd) { bd = d; best = c; } }
      if (best) {
        const a = Math.atan2(best.x - player.x, best.z - player.z);
        const camF = Math.atan2(-Math.sin(camYaw), -Math.cos(camYaw));
        let rel = a - camF;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        hint = { angle: -rel, dist: Math.round(bd), text: best.hint };
      }
    }
    const pd = partOfDay();
    onHud({
      started, found: crystals.filter((c) => c.got).length, total: crystals.length, time: playTime,
      clock: pd.clock, part: pd.part, hint, toast, done, swimming: player.swimming, gliding: player.gliding,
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
    g.fillStyle = "#3a78a8"; g.fillRect(0, 0, W, W);
    // プレイヤーを中心に、半径 120 の範囲を描く
    const R = 120, k = W / (R * 2);
    const sx = ((player.x - R + SIZE / 2) / SIZE) * 200, sz = ((player.z - R + SIZE / 2) / SIZE) * 200, ss = ((R * 2) / SIZE) * 200;
    g.drawImage(mapImg, sx, sz, ss, ss, 0, 0, W, W);
    for (const c of crystals) {
      if (c.got) continue;
      const x = (c.x - player.x) * k + W / 2, z = (c.z - player.z) * k + W / 2;
      if (x < 0 || z < 0 || x > W || z > W) continue;
      g.fillStyle = "#7fe3ff"; g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 1;
      g.beginPath(); g.arc(x, z, 3.2, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.translate(W / 2, W / 2);
    g.rotate(-player.yaw + Math.PI);
    g.fillStyle = "#c2410c"; g.strokeStyle = "#fff"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2.5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();
    g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 2;
    g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#fff"; g.font = "bold 10px sans-serif"; g.textAlign = "center"; g.fillText("N", W / 2, 12);
  };

  const start = (sv: Save | null) => {
    sound.init();
    sound.ctx?.resume().catch(() => {});
    const ids = new Set(sv?.found ?? []);
    crystals.forEach((c) => { c.got = ids.has(c.id); c.g.visible = !c.got; });
    playTime = sv?.time ?? 0;
    done = crystals.every((c) => c.got);
    player = newPlayer(...world.spawn);
    camYaw = Math.PI * 0.25; camPitch = 0.3; camDist = 9; camDistNow = 9;
    prevJump = true;
    started = true;
    emit();
  };

  // カメラは主人公にしっかりついていく(遅れて離れない)。地面にめりこむときだけ近づける
  const camTarget = new THREE.Vector3();
  let camTY = 0;
  const placeCamera = (dt: number, snap = false) => {
    camTY = snap ? player.y : camTY + (player.y - camTY) * (1 - Math.exp(-dt * 12));
    camTarget.set(player.x, camTY + 1.5, player.z);
    const cp = Math.cos(camPitch), spch = Math.sin(camPitch);
    let dist = camDist;
    for (let i = 1; i <= 12; i++) {
      const t = (i / 12) * camDist;
      const x = camTarget.x + Math.sin(camYaw) * cp * t, z = camTarget.z + Math.cos(camYaw) * cp * t, y = camTarget.y + spch * t;
      if (y < sampleHeights(heights, x, z) + 0.5) { dist = Math.max(1.2, t - camDist / 12); break; }
    }
    // ぶつかったらすぐ寄り、離れるときはゆっくり戻す
    camDistNow = snap || dist < camDistNow ? dist : camDistNow + (dist - camDistNow) * (1 - Math.exp(-dt * 3));
    const dd = camDistNow;
    camera.position.set(camTarget.x + Math.sin(camYaw) * cp * dd, camTarget.y + spch * dd, camTarget.z + Math.cos(camYaw) * cp * dd);
    const ground = sampleHeights(heights, camera.position.x, camera.position.z);
    camera.position.y = Math.max(camera.position.y, ground + 0.4, ground < WATER ? WATER + 0.35 : -99);
    camera.lookAt(camTarget);
  };

  let animPhase = 0;
  const animate = (dt: number) => {
    const p = player;
    rig.root.position.set(p.x, p.y, p.z);
    rig.root.rotation.y = p.yaw;
    const sp = p.speed;
    const moving = sp > 0.6 && p.onGround;
    animPhase += dt * (moving ? 2.2 + sp * 0.9 : 2);
    const sw = moving ? Math.min(1, sp / 8) * 0.9 : 0;
    let al = Math.sin(animPhase) * sw, ar = -al, ll = -al, lr = al;
    let bodyX = moving ? sp * 0.012 : 0, bodyY = moving ? Math.abs(Math.sin(animPhase)) * 0.08 * sw : Math.sin(clock * 2) * 0.015;
    if (!p.onGround && !p.swimming && !p.gliding) { al = -2.4; ar = -2.4; ll = 0.5; lr = -0.3; bodyY = 0; }
    if (p.gliding) { al = -2.9; ar = -2.9; ll = 0.15; lr = 0.25; bodyX = 0.25; bodyY = 0; }
    if (p.swimming) { const s = Math.sin(animPhase * 1.2); al = -1.6 + s * 1.2; ar = -1.6 - s * 1.2; ll = s * 0.5; lr = -s * 0.5; bodyX = 1.1; bodyY = -0.2; }
    const k = Math.min(1, dt * 14);
    rig.armL.rotation.x += (al - rig.armL.rotation.x) * k;
    rig.armR.rotation.x += (ar - rig.armR.rotation.x) * k;
    rig.legL.rotation.x += (ll - rig.legL.rotation.x) * k;
    rig.legR.rotation.x += (lr - rig.legR.rotation.x) * k;
    rig.armL.rotation.z = p.gliding ? -0.35 : 0;
    rig.armR.rotation.z = p.gliding ? 0.35 : 0;
    rig.body.rotation.x += (bodyX - rig.body.rotation.x) * k;
    rig.body.position.y = bodyY + (p.swimming ? 0.6 : 0);
    rig.glider.visible = p.gliding;
  };

  let raf = 0, last = performance.now(), hudT = 0, miniT = 0, saveT = 0, envT = 0;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    clock += dt;
    dayT = (dayT + dt / DAY) % 1;

    const pad = readPad();
    let mx = input.mx, mz = input.mz, run = input.run, jump = input.jump;
    if (pad) {
      if (Math.abs(pad.lx) + Math.abs(pad.ly) > 0) { mx = pad.lx; mz = -pad.ly; }
      if (pad.left || pad.right || pad.up || pad.down) { mx = (pad.right ? 1 : 0) - (pad.left ? 1 : 0); mz = (pad.up ? 1 : 0) - (pad.down ? 1 : 0); }
      run = run || pad.b || pad.rt > 0.3 || Math.hypot(pad.lx, pad.ly) > 0.92;
      jump = jump || pad.a;
      if (pad.rx || pad.ry) look(-pad.rx * 240 * dt, pad.ry * 150 * dt);
      if (edge("start", pad.start || pad.a) && !started) opts.onPadStart?.();
    }
    if (started) {
      if (!done) playTime += dt;
      const jumpPressed = jump && !prevJump;
      prevJump = jump;
      const ev = stepPlayer(player, { mx, mz, run, jumpPressed, jumpHeld: jump, camYaw }, dt, heights, grid);
      // 木の幹
      for (const t of treeGrid.near(player.x, player.z)) {
        if (t.kind !== "cyl" || player.y > t.top || player.y + 1.8 < t.bottom) continue;
        const dx = player.x - t.x, dz = player.z - t.z, d = Math.hypot(dx, dz), min = t.r + 0.45;
        if (d < min && d > 1e-6) { player.x = t.x + (dx / d) * min; player.z = t.z + (dz / d) * min; }
      }
      if (ev === "jump") sound.jump();
      if (ev === "splash") sound.splash();
      // 前へ進んでいるときと滑空中だけ、カメラをゆっくり背中側へ回す。
      // 横歩きや手前へ歩くとき、自分で視点を動かした直後は回さない
      const forward = mz > 0.35 && Math.abs(mx) < 0.5;
      if ((forward || player.gliding) && clock - lastLook > 2.2 && !locked()) {
        const behind = player.yaw + Math.PI;
        let d = behind - camYaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        camYaw += d * Math.min(1, dt * (player.gliding ? 1.0 : 0.35));
      }
      // かけらを拾う
      for (const c of crystals) {
        if (c.got) continue;
        if (Math.hypot(c.x - player.x, c.y - (player.y + 0.9), c.z - player.z) < 2.1) {
          c.got = true; c.g.visible = false;
          const got = crystals.filter((x) => x.got).length;
          toast = got === crystals.length ? "すべての光のかけらを集めました!" : `光のかけら ${got}/${crystals.length}(${c.hint})`;
          toastT = 3.2;
          for (let i = 0; i < 60; i++) {
            burstPos[i * 3] = c.x; burstPos[i * 3 + 1] = c.y; burstPos[i * 3 + 2] = c.z;
            const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = 4 + Math.random() * 6, kk = Math.sqrt(1 - u * u);
            burstVel[i * 3] = Math.cos(a) * kk * s; burstVel[i * 3 + 1] = u * s + 3; burstVel[i * 3 + 2] = Math.sin(a) * kk * s;
          }
          burst.visible = true; burstT = 1.2;
          if (got === crystals.length) { done = true; sound.fanfare(); } else sound.chime();
          save();
        }
      }
      placeCamera(dt);
      sound.setWind(player.gliding ? 0.18 : 0.04 + Math.min(0.08, player.y / 600));
    } else {
      // タイトル画面: 島のまわりをゆっくり回る
      const a = clock * 0.06;
      camera.position.set(Math.cos(a) * 230, 80, Math.sin(a) * 230);
      camera.lookAt(0, 10, 0);
    }
    animate(dt);

    if (burstT > 0) {
      burstT -= dt;
      for (let i = 0; i < 60; i++) {
        burstVel[i * 3 + 1] -= 9 * dt;
        burstPos[i * 3] += burstVel[i * 3] * dt; burstPos[i * 3 + 1] += burstVel[i * 3 + 1] * dt; burstPos[i * 3 + 2] += burstVel[i * 3 + 2] * dt;
      }
      burst.geometry.attributes.position.needsUpdate = true;
      (burst.material as THREE.PointsMaterial).opacity = Math.max(0, burstT / 1.2);
      if (burstT <= 0) burst.visible = false;
    }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast = null; }

    // 時間と光
    const a = (dayT - 0.25) * Math.PI * 2;
    const elev = Math.sin(a);
    const sunDir = new THREE.Vector3(Math.cos(a) * 0.85, elev, 0.42).normalize();
    const mood = moodAt(elev);
    const night = clamp(-elev * 4, 0, 1);
    skyU.top.value.copy(mood.top); skyU.hor.value.copy(mood.hor); skyU.sun.value.copy(sunDir); skyU.night.value = night;
    fog.color.copy(mood.hor);
    renderer.setClearColor(mood.hor);
    // 空の色が変わるので、映り込みも数秒ごとに作り直す(低画質では作り直さない)
    envT -= dt;
    if (envT <= 0 && gfx.level !== "low") {
      envT = gfx.level === "mid" ? 6 : 3;
      env = baker.update();
      waterMat.envMap = env; crystalMat.envMap = env;
    }
    hemi.color.copy(mood.amb); hemi.intensity = mood.hemi;
    const lightDir = elev > -0.05 ? sunDir : sunDir.clone().negate();
    sun.color.copy(mood.light); sun.intensity = mood.li;
    const focus = started ? new THREE.Vector3(player.x, player.y, player.z) : new THREE.Vector3(0, 0, 0);
    sun.position.copy(focus).addScaledVector(lightDir, 180);
    sun.target.position.copy(focus);
    starMat.opacity = night * 0.9;
    stars.position.copy(camera.position);
    sky.position.copy(camera.position);
    stars.rotation.y = clock * 0.004;
    windowMat.emissiveIntensity = night * 1.8;
    lampMat.emissiveIntensity = 0.4 + night * 2.5;
    if (beam) (beam.material as THREE.MeshBasicMaterial).opacity = 0.14 * night;
    crystalMat.emissiveIntensity = 1.4 + night * 1.6;
    waterMat.color.setRGB(lerp(0.09, 0.18, 1 - night), lerp(0.2, 0.5, 1 - night), lerp(0.35, 0.71, 1 - night));

    waterU.uTime.value = clock;
    windU.uTime.value = clock;
    updateFireflies(night, started ? player.x : 0, started ? player.z : 0);
    water.position.x = Math.round(camera.position.x / 10) * 10;
    water.position.z = Math.round(camera.position.z / 10) * 10;
    for (const r0 of rotors) r0.rotation.z += dt * 0.8;
    if (beamHolder) beamHolder.rotation.y += dt * 0.9;
    for (const c of crystals) {
      if (c.got) continue;
      c.g.children[0].rotation.y = clock * 1.6;
      c.g.children[0].position.y = Math.sin(clock * 2 + c.id) * 0.25;
    }
    for (const c of clouds) { c.position.x += dt * 2.5; if (c.position.x > 500) c.position.x = -500; }

    gfx.render(dt);

    hudT -= dt; miniT -= dt; saveT -= dt;
    if (hudT <= 0) { hudT = 0.1; emit(); }
    if (miniT <= 0 && started) { miniT = 0.08; drawMini(); }
    if (saveT <= 0 && started) { saveT = 5; save(); }
  };
  raf = requestAnimationFrame(loop);
  placeCamera(0, true);
  emit();

  return {
    input,
    start,
    look,
    setMuted: (m) => sound.setMuted(m),
    setHint: (h) => { hintOn = h; emit(); },
    setQuality: (q) => gfx.setPref(q),
    dispose: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      sound.close();
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointercancel", onUp);
      cv.removeEventListener("wheel", onWheel);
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
      baker.dispose();
      gfx.dispose();
    },
  };
}
