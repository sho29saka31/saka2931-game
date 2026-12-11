// サンセット・サーキットの描画と進行。client.tsx から動的に読み込む(three.js を必要なときだけ読む)。
import * as THREE from "three";
import { N, ROAD_HALF, track, WALL, nearest } from "./track";
import { aiControl, BOOST_TOP, collideCars, LAPS, lapCheck, makeCar, stepCar, type CarState, type Control } from "./physics";
import { Gfx, type GfxInfo } from "../components/gfx";
import type { QualityPref } from "../components/quality";
import { edges, readPad } from "../components/pad";

export type Phase = "ready" | "countdown" | "race" | "finish";
export type Hud = {
  phase: Phase; count: number; lap: number; pos: number; cars: number; time: number;
  speed: number; boost: number; boosting: boolean; drifting: boolean; lastLap: number | null; bestLap: number | null;
  wrong: boolean; place: number; total: number; turbo: boolean; driftReady: boolean; pad: boolean;
};
/** steer / gas / brake はスマホの指やゲームパッド以外のアナログ入力(-1〜1、0〜1)。 */
export type Input = {
  up: boolean; down: boolean; left: boolean; right: boolean; drift: boolean; boost: boolean;
  steer: number; gas: number; brake: number;
};
export type CamMode = "chase" | "far" | "hood";
export const CAM_LABEL: Record<CamMode, string> = { chase: "うしろ", far: "うしろ(遠め)", hood: "運転席" };
export type Handle = {
  input: Input;
  start: () => void;
  setMuted: (m: boolean) => void;
  setAutoAccel: (a: boolean) => void;
  setQuality: (q: QualityPref) => void;
  cycleView: () => CamMode;
  dispose: () => void;
};

const SKY_TOP = new THREE.Color("#3b2a6b");
const SKY_HORIZON = new THREE.Color("#ff9a5a");
const FOG = new THREE.Color("#e98a6a");
const SUN_DIR = new THREE.Vector3(-0.75, 0.12, 0.65).normalize();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  return t;
}

function asphalt() {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = "#3b3e46"; g.fillRect(0, 0, 256, 256);
    const r = rng(7);
    for (let i = 0; i < 5000; i++) {
      const v = 40 + r() * 40;
      g.fillStyle = `rgba(${v},${v},${v + 6},0.55)`;
      g.fillRect(r() * 256, r() * 256, 1.5, 1.5);
    }
    g.fillStyle = "#e8e4da";
    g.fillRect(8, 0, 6, 256); g.fillRect(242, 0, 6, 256);
    g.fillStyle = "#f2c14e";
    g.fillRect(125, 0, 6, 110);
  });
}

function stripes(a: string, b: string, n: number, vertical = false) {
  return canvasTex(64, 64, (g) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? a : b;
      if (vertical) g.fillRect((i * 64) / n, 0, 64 / n, 64); else g.fillRect(0, (i * 64) / n, 64, 64 / n);
    }
  });
}

function noiseTex(base: [number, number, number], spread: number, seed: number) {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = `rgb(${base.join(",")})`; g.fillRect(0, 0, 256, 256);
    const r = rng(seed);
    for (let i = 0; i < 7000; i++) {
      const k = (r() - 0.5) * spread;
      g.fillStyle = `rgba(${base[0] + k},${base[1] + k * 1.2},${base[2] + k * 0.6},0.6)`;
      g.fillRect(r() * 256, r() * 256, 2, 2);
    }
  });
}

/** コースに沿った帯を作る。a, b は中心からの横位置、ya, yb は路面からの高さ。 */
function ribbon(a: number, b: number, ya: number, yb: number, vLen: number, mat: THREE.Material) {
  const S = track.samples;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let k = 0; k <= N; k++) {
    const s = S[k % N];
    const v = (k === N ? track.length : s.s) / vLen;
    pos.push(s.p[0] + s.r[0] * a, s.p[1] + ya, s.p[2] + s.r[2] * a);
    pos.push(s.p[0] + s.r[0] * b, s.p[1] + yb, s.p[2] + s.r[2] * b);
    uv.push(0, v, 1, v);
    if (k < N) { const i = k * 2; idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: SKY_TOP }, horizon: { value: SKY_HORIZON }, sun: { value: SUN_DIR } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sun; varying vec3 vDir;
      void main(){ float h = max(vDir.y, 0.0); vec3 c = mix(horizon, top, pow(h, 0.55));
        float s = max(dot(normalize(vDir), sun), 0.0);
        c += vec3(1.0,0.6,0.3) * pow(s, 18.0) * 0.6 + vec3(1.0,0.85,0.6) * pow(s, 400.0) * 2.0;
        if (vDir.y < 0.0) c = mix(horizon, vec3(0.35,0.2,0.35), min(-vDir.y*4.0,1.0));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 16), mat);
  m.renderOrder = -1;
  return m;
}

type CarView = {
  group: THREE.Group; body: THREE.Group; wheels: THREE.Object3D[]; front: THREE.Object3D[];
  flame: THREE.Mesh; tail: THREE.MeshStandardMaterial;
};

function makeCarView(color: number, env: THREE.Texture): CarView {
  const shadows = true;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  // クリアコートのある塗装に、夕焼けの空を映り込ませる
  const paint = new THREE.MeshPhysicalMaterial({
    color, metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, envMap: env, envMapIntensity: 1.15,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x18222e, metalness: 0.9, roughness: 0.08, envMap: env, envMapIntensity: 1.5 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadows;
    body.add(m);
    return m;
  };
  add(new THREE.BoxGeometry(2.1, 0.5, 4.4), paint, 0, 0.62, 0);
  add(new THREE.BoxGeometry(1.95, 0.28, 0.9), paint, 0, 0.55, 2.4).rotation.x = 0.12;
  add(new THREE.BoxGeometry(1.62, 0.5, 1.9), glass, 0, 1.1, -0.35);
  add(new THREE.BoxGeometry(1.5, 0.07, 1.5), paint, 0, 1.38, -0.4);
  add(new THREE.BoxGeometry(2.16, 0.18, 3.0), dark, 0, 0.38, 0);
  add(new THREE.BoxGeometry(0.12, 0.32, 0.12), dark, -0.7, 1.0, -2.05);
  add(new THREE.BoxGeometry(0.12, 0.32, 0.12), dark, 0.7, 1.0, -2.05);
  add(new THREE.BoxGeometry(2.1, 0.08, 0.5), paint, 0, 1.18, -2.1);
  const head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d6, emissiveIntensity: 3 });
  const tail = new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff1a1a, emissiveIntensity: 1.6 });
  add(new THREE.BoxGeometry(0.5, 0.14, 0.06), head, -0.62, 0.7, 2.82);
  add(new THREE.BoxGeometry(0.5, 0.14, 0.06), head, 0.62, 0.7, 2.82);
  add(new THREE.BoxGeometry(0.6, 0.14, 0.06), tail, -0.65, 0.72, -2.22);
  add(new THREE.BoxGeometry(0.6, 0.14, 0.06), tail, 0.65, 0.72, -2.22);
  const wheelGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.38, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.85, roughness: 0.25, envMap: env });
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.4, 6);
  rimGeo.rotateZ(Math.PI / 2);
  const wheels: THREE.Object3D[] = [], front: THREE.Object3D[] = [];
  for (const [x, z] of [[-1.06, 1.45], [1.06, 1.45], [-1.06, -1.45], [1.06, -1.45]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.43, z);
    const w = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, dark);
    tire.castShadow = shadows;
    w.add(tire, new THREE.Mesh(rimGeo, rim));
    pivot.add(w);
    group.add(pivot);
    wheels.push(w);
    if (z > 0) front.push(pivot);
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.26, 1.6, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  flame.rotation.x = -Math.PI / 2;
  flame.position.set(0, 0.55, -3.0);
  flame.visible = false;
  body.add(flame);
  return { group, body, wheels, front, flame, tail };
}

/** 夕暮れの音。エンジン音とタイヤの音を WebAudio で作る(ファイルは使わない)。 */
class Sound {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  osc: OscillatorNode | null = null;
  osc2: OscillatorNode | null = null;
  eg: GainNode | null = null;
  skid: GainNode | null = null;
  muted = false;
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(ctx.destination);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 900;
    this.eg = ctx.createGain(); this.eg.gain.value = 0;
    this.osc = ctx.createOscillator(); this.osc.type = "sawtooth"; this.osc.frequency.value = 50;
    this.osc2 = ctx.createOscillator(); this.osc2.type = "square"; this.osc2.frequency.value = 25;
    const g2 = ctx.createGain(); g2.gain.value = 0.4;
    this.osc.connect(lp); this.osc2.connect(g2); g2.connect(lp); lp.connect(this.eg); this.eg.connect(this.master);
    this.osc.start(); this.osc2.start();
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1800; bp.Q.value = 1.2;
    this.skid = ctx.createGain(); this.skid.gain.value = 0;
    noise.connect(bp); bp.connect(this.skid); this.skid.connect(this.master);
    noise.start();
  }
  update(speed: number, boosting: boolean, drifting: boolean, on: boolean) {
    if (!this.ctx || !this.osc || !this.osc2 || !this.eg || !this.skid) return;
    const t = this.ctx.currentTime;
    const f = 42 + Math.abs(speed) * 2.1 + (boosting ? 26 : 0);
    this.osc.frequency.setTargetAtTime(f, t, 0.05);
    this.osc2.frequency.setTargetAtTime(f / 2, t, 0.05);
    this.eg.gain.setTargetAtTime(on ? 0.07 + Math.min(Math.abs(speed), 80) * 0.0009 : 0, t, 0.1);
    this.skid.gain.setTargetAtTime(on && drifting ? 0.05 : 0, t, 0.05);
  }
  beep(freq: number, len = 0.15, vol = 0.15) {
    if (!this.ctx || !this.master) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = "square"; o.frequency.value = freq;
    g.gain.value = vol;
    g.gain.setTargetAtTime(0, this.ctx.currentTime + len * 0.6, 0.03);
    o.connect(g); g.connect(this.master);
    o.start(); o.stop(this.ctx.currentTime + len + 0.2);
  }
  thud(power: number) {
    if (!this.ctx || !this.master) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = "sine"; o.frequency.value = 90;
    o.frequency.setTargetAtTime(40, this.ctx.currentTime, 0.05);
    g.gain.value = Math.min(0.4, power / 60);
    g.gain.setTargetAtTime(0, this.ctx.currentTime + 0.05, 0.06);
    o.connect(g); g.connect(this.master);
    o.start(); o.stop(this.ctx.currentTime + 0.4);
  }
  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }
  close() { this.ctx?.close().catch(() => {}); }
}

export function createRace(
  container: HTMLElement,
  mini: HTMLCanvasElement | null,
  onHud: (h: Hud) => void,
  opts: { quality: QualityPref; muted: boolean; onInfo?: (i: GfxInfo) => void },
): Handle {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG, 140, 950);
  scene.background = FOG.clone();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 3500);
  const gfx = new Gfx(container, scene, camera, {
    pref: opts.quality, bloom: { strength: 0.5, radius: 0.55, threshold: 0.9 }, vignette: 0.42, onInfo: opts.onInfo,
  });
  const renderer = gfx.renderer;
  renderer.toneMappingExposure = 1.05;
  const dens = gfx.density;
  const sky = makeSky();
  scene.add(sky);
  const env = gfx.envFromSky(sky);

  const hemi = new THREE.HemisphereLight(0xffd6b0, 0x3b2b52, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb27a, 2.6);
  sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 260;
  sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target);
  gfx.addShadowLight(sun);

  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: canvasTex(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, "rgba(255,250,220,1)"); gr.addColorStop(0.25, "rgba(255,210,140,0.9)"); gr.addColorStop(1, "rgba(255,140,80,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }, false),
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true,
  }));
  sunSprite.scale.set(260, 260, 1);
  scene.add(sunSprite);

  // 地面・砂浜・海
  let cx = 0, cz = 0;
  for (const s of track.samples) { cx += s.p[0]; cz += s.p[2]; }
  cx /= N; cz /= N;
  const grassTex = noiseTex([86, 128, 62], 40, 3);
  grassTex.repeat.set(60, 60);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(420, 72), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(cx, -0.25, cz); ground.receiveShadow = true;
  scene.add(ground);
  const sandTex = noiseTex([222, 196, 150], 30, 5);
  sandTex.repeat.set(40, 40);
  const sand = new THREE.Mesh(new THREE.RingGeometry(419, 470, 72), new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 }));
  sand.rotation.x = -Math.PI / 2; sand.position.set(cx, -0.3, cz);
  scene.add(sand);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ color: 0x3a5a8c, roughness: 0.12, metalness: 0.5, envMap: env, envMapIntensity: 0.9 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(cx, -0.6, cz);
  scene.add(sea);
  // 海に映る夕日の光の帯
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(90, 1400), new THREE.MeshBasicMaterial({
    map: canvasTex(64, 256, (g) => {
      const gr = g.createLinearGradient(0, 0, 64, 0);
      gr.addColorStop(0, "rgba(255,170,90,0)"); gr.addColorStop(0.5, "rgba(255,190,110,0.55)"); gr.addColorStop(1, "rgba(255,170,90,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
    }, false),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  glint.rotation.x = -Math.PI / 2;
  scene.add(glint);

  // コース
  const roadTex = asphalt();
  roadTex.repeat.set(1, 1);
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85 });
  scene.add(ribbon(-ROAD_HALF, ROAD_HALF, 0.05, 0.05, 18, roadMat));
  const curbMat = new THREE.MeshStandardMaterial({ map: stripes("#d63a2f", "#f4f1ea", 4), roughness: 0.7 });
  scene.add(ribbon(-ROAD_HALF - 1.5, -ROAD_HALF, 0.12, 0.06, 6, curbMat));
  scene.add(ribbon(ROAD_HALF, ROAD_HALF + 1.5, 0.06, 0.12, 6, curbMat));
  const shoulderTex = noiseTex([120, 132, 92], 30, 9);
  const shoulder = new THREE.MeshStandardMaterial({ map: shoulderTex, roughness: 1 });
  scene.add(ribbon(-WALL, -ROAD_HALF - 1.5, 0.0, 0.1, 10, shoulder));
  scene.add(ribbon(ROAD_HALF + 1.5, WALL, 0.1, 0.0, 10, shoulder));
  const wallMat = new THREE.MeshStandardMaterial({ map: stripes("#e9e4dc", "#c8402f", 2, false), roughness: 0.6, side: THREE.DoubleSide });
  wallMat.map!.repeat.set(1, 1);
  for (const sgn of [-1, 1]) {
    const w = ribbon(sgn * WALL, sgn * WALL, sgn < 0 ? 1.1 : 0, sgn < 0 ? 0 : 1.1, 4, wallMat);
    w.castShadow = true;
    scene.add(w);
  }
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x8a7f78, roughness: 0.95, side: THREE.DoubleSide });
  for (const sgn of [-1, 1]) {
    // 高くなっている区間の土台(路面から地面まで)
    const S = track.samples;
    const pos: number[] = [], idx: number[] = [];
    for (let k = 0; k <= N; k++) {
      const s = S[k % N];
      const x = s.p[0] + s.r[0] * sgn * WALL, z = s.p[2] + s.r[2] * sgn * WALL;
      pos.push(x, s.p[1], z, x, -0.3, z);
      if (k < N) { const i = k * 2; idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, skirtMat));
  }

  // スタートライン・ゲート
  const S0 = track.samples[0];
  const h0 = Math.atan2(S0.t[0], S0.t[2]);
  const checker = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, 2.4), new THREE.MeshStandardMaterial({
    map: canvasTex(128, 16, (g) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? "#111" : "#f5f5f5"; g.fillRect(i * 8, j * 8, 8, 8); } }, false),
    roughness: 0.8,
  }));
  checker.rotation.order = "YXZ";
  checker.rotation.set(-Math.PI / 2, h0, 0);
  checker.position.set(S0.p[0], S0.p[1] + 0.08, S0.p[2]);
  checker.receiveShadow = true;
  scene.add(checker);
  const gate = new THREE.Group();
  const gateMat = new THREE.MeshStandardMaterial({ color: 0x2a2d36, metalness: 0.6, roughness: 0.4 });
  for (const sgn of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 9, 1.2), gateMat);
    pillar.position.set(sgn * (WALL + 0.8), 4.5, 0);
    pillar.castShadow = true;
    gate.add(pillar);
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(WALL * 2 + 3, 2.2, 0.6), [
    gateMat, gateMat, gateMat, gateMat,
    new THREE.MeshStandardMaterial({
      emissive: 0xffffff, emissiveIntensity: 0.9,
      emissiveMap: canvasTex(512, 64, (g) => {
        g.fillStyle = "#1b1d24"; g.fillRect(0, 0, 512, 64);
        g.fillStyle = "#ff9a3c"; g.font = "bold 38px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText("SUNSET  CIRCUIT", 256, 34);
      }, false),
      color: 0x111111,
    }),
    gateMat,
  ]);
  banner.position.set(0, 8.6, 0);
  gate.add(banner);
  gate.position.set(S0.p[0], S0.p[1], S0.p[2]);
  gate.rotation.y = h0 + Math.PI;
  scene.add(gate);

  // 木・岩・山・観客席
  const r = rng(42);
  const distToTrack = (x: number, z: number) => {
    const i = nearest(x, z);
    const p = track.samples[i].p;
    return Math.hypot(p[0] - x, p[2] - z);
  };
  const treeCount = Math.round(320 * dens);
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.5, 8, 6); trunkGeo.translate(0, 4, 0);
  const crownGeo = new THREE.IcosahedronGeometry(3, 0); crownGeo.scale(1.25, 0.75, 1.25); crownGeo.translate(0, 8.6, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 1 }), treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.9, flatShading: true }), treeCount);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  const col = new THREE.Color();
  let placed = 0, tries = 0;
  while (placed < treeCount && tries < 6000) {
    tries++;
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 400;
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (distToTrack(x, z) < WALL + 7) continue;
    const s = 0.7 + r() * 0.7;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
    m4.compose(p3.set(x, -0.25, z), q, sc.set(s, s * (0.8 + r() * 0.5), s));
    trunks.setMatrixAt(placed, m4); crowns.setMatrixAt(placed, m4);
    crowns.setColorAt(placed, col.setHSL(0.27 + r() * 0.08, 0.45, 0.28 + r() * 0.12));
    placed++;
  }
  trunks.count = crowns.count = placed;
  trunks.castShadow = crowns.castShadow = true;
  scene.add(trunks, crowns);

  const mountGeo = new THREE.ConeGeometry(1, 1, 7);
  const mounts = new THREE.InstancedMesh(mountGeo, new THREE.MeshStandardMaterial({ color: 0x5b4a72, roughness: 1, flatShading: true }), 40);
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2 + r() * 0.1;
    if (Math.cos(a) * -0.75 + Math.sin(a) * 0.65 > 0.55) { mounts.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; } // 夕日の方角は海にあける
    const d = 900 + r() * 250, hgt = 120 + r() * 220, w = 160 + r() * 160;
    m4.compose(p3.set(cx + Math.cos(a) * d, hgt / 2 - 5, cz + Math.sin(a) * d), q.identity(), sc.set(w, hgt, w));
    mounts.setMatrixAt(i, m4);
  }
  scene.add(mounts);

  const stand = new THREE.Group();
  const standMat = new THREE.MeshStandardMaterial({ color: 0xd9d4cc, roughness: 0.8 });
  for (let i = 0; i < 6; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(60, 1.2, 2.4), standMat);
    step.position.set(0, 0.6 + i * 1.2, -i * 2.4);
    step.castShadow = true; step.receiveShadow = true;
    stand.add(step);
  }
  const crowdGeo = new THREE.BoxGeometry(0.6, 0.9, 0.5);
  const crowdN = Math.round(180 * Math.min(2, dens));
  const crowd = new THREE.InstancedMesh(crowdGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), crowdN);
  for (let i = 0; i < crowdN; i++) {
    const row = i % 6;
    m4.makeTranslation(-28 + r() * 56, 1.7 + row * 1.2, -row * 2.4);
    crowd.setMatrixAt(i, m4);
    crowd.setColorAt(i, col.setHSL(r(), 0.65, 0.55));
  }
  stand.add(crowd);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(62, 0.5, 16), new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.6 }));
  roof.position.set(0, 11, -6);
  roof.castShadow = true;
  stand.add(roof);
  const sAt = track.samples[N - 40];
  stand.position.set(sAt.p[0] - sAt.r[0] * (WALL + 14), sAt.p[1], sAt.p[2] - sAt.r[2] * (WALL + 14));
  stand.rotation.y = Math.atan2(-sAt.r[0], -sAt.r[2]) + Math.PI;
  scene.add(stand);

  // 車
  const colors = [0xc2410c, 0x2563eb, 0x16a34a, 0x9333ea];
  const cars: CarState[] = [];
  const views: CarView[] = [];
  const reset = () => {
    cars.length = 0;
    cars.push(makeCar(1, 1, true), makeCar(0, 0, false, -3, 0.985), makeCar(0, 1, false, 2.5, 0.97), makeCar(1, 0, false, 0, 0.955));
  };
  reset();
  for (let i = 0; i < 4; i++) { const v = makeCarView(colors[i], env); views.push(v); scene.add(v.group); }
  /** 描画用の位置。物理は 1/120 秒きざみで進め、描くときは前後の状態をなめらかにつなぐ。 */
  type Pose = { x: number; y: number; z: number; h: number };
  const prev: Pose[] = cars.map((c) => ({ x: c.x, y: c.y, z: c.z, h: c.h }));
  const rp: Pose[] = cars.map((c) => ({ x: c.x, y: c.y, z: c.z, h: c.h }));
  const savePrev = () => cars.forEach((c, i) => { prev[i].x = c.x; prev[i].y = c.y; prev[i].z = c.z; prev[i].h = c.h; });
  const blendPoses = (a: number) => cars.forEach((c, i) => {
    const p = prev[i], o = rp[i];
    o.x = p.x + (c.x - p.x) * a; o.y = p.y + (c.y - p.y) * a; o.z = p.z + (c.z - p.z) * a;
    let dh = c.h - p.h;
    if (dh > Math.PI) dh -= Math.PI * 2; else if (dh < -Math.PI) dh += Math.PI * 2;
    o.h = p.h + dh * a;
  });

  // タイヤの煙
  const smokeTex = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,0.8)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }, false);
  const smoke: { s: THREE.Sprite; life: number; vx: number; vz: number }[] = [];
  const smokeN = Math.round(60 * Math.min(2, dens));
  for (let i = 0; i < smokeN; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, color: 0xe8ddd8 }));
    s.visible = false;
    scene.add(s);
    smoke.push({ s, life: 0, vx: 0, vz: 0 });
  }
  let smokeNext = 0;
  const puff = (x: number, y: number, z: number) => {
    const p = smoke[smokeNext++ % smoke.length];
    p.life = 1; p.s.visible = true;
    p.s.position.set(x, y + 0.4, z);
    p.vx = (Math.random() - 0.5) * 2; p.vz = (Math.random() - 0.5) * 2;
  };

  // タイヤの跡(ドリフト中に後輪から路面へ残す)
  const SK = Math.round(900 * Math.min(2, dens));
  const skidGeo = new THREE.PlaneGeometry(0.34, 1);
  skidGeo.rotateX(-Math.PI / 2);
  const skids = new THREE.InstancedMesh(skidGeo, new THREE.MeshBasicMaterial({
    color: 0x0b0b0d, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }), SK);
  skids.frustumCulled = false;
  {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < SK; i++) skids.setMatrixAt(i, zero);
  }
  scene.add(skids);
  let skidNext = 0;
  const lastMark: (THREE.Vector3 | null)[] = new Array(cars.length * 2).fill(null);
  const UP = new THREE.Vector3(0, 1, 0);
  const mark = (k: number, x: number, y: number, z: number) => {
    const pm = lastMark[k];
    if (!pm) { lastMark[k] = new THREE.Vector3(x, y, z); return; }
    const dx = x - pm.x, dz = z - pm.z, len = Math.hypot(dx, dz);
    if (len < 0.3) return;
    if (len < 4) {
      m4.compose(p3.set((x + pm.x) / 2, y, (z + pm.z) / 2), q.setFromAxisAngle(UP, Math.atan2(dx, dz)), sc.set(1, 1, len + 0.05));
      skids.setMatrixAt(skidNext++ % SK, m4);
      skids.instanceMatrix.needsUpdate = true;
    }
    pm.set(x, y, z);
  };

  // 壁をこすったときの火花
  const SPN = Math.round(240 * Math.min(2, dens));
  const spPos = new Float32Array(SPN * 3), spCol = new Float32Array(SPN * 3), spVel = new Float32Array(SPN * 3), spLife = new Float32Array(SPN);
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  spGeo.setAttribute("color", new THREE.BufferAttribute(spCol, 3));
  const sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({
    size: 0.28, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  let spNext = 0;
  const spark = (x: number, y: number, z: number, vx: number, vz: number, n: number) => {
    for (let k = 0; k < n; k++) {
      const i = spNext++ % SPN;
      spPos[i * 3] = x; spPos[i * 3 + 1] = y; spPos[i * 3 + 2] = z;
      spVel[i * 3] = vx * 0.6 + (Math.random() - 0.5) * 8;
      spVel[i * 3 + 1] = 2 + Math.random() * 6;
      spVel[i * 3 + 2] = vz * 0.6 + (Math.random() - 0.5) * 8;
      spLife[i] = 0.5 + Math.random() * 0.5;
    }
  };
  const updateSparks = (dt: number) => {
    for (let i = 0; i < SPN; i++) {
      if (spLife[i] <= 0) { spCol[i * 3] = spCol[i * 3 + 1] = spCol[i * 3 + 2] = 0; continue; }
      spLife[i] -= dt * 1.8;
      spVel[i * 3 + 1] -= 22 * dt;
      spPos[i * 3] += spVel[i * 3] * dt; spPos[i * 3 + 1] += spVel[i * 3 + 1] * dt; spPos[i * 3 + 2] += spVel[i * 3 + 2] * dt;
      const l = Math.max(0, spLife[i]);
      spCol[i * 3] = 3.4 * l; spCol[i * 3 + 1] = 1.5 * l; spCol[i * 3 + 2] = 0.4 * l;
    }
    spGeo.attributes.position.needsUpdate = true;
    spGeo.attributes.color.needsUpdate = true;
  };

  const sound = new Sound();
  sound.muted = opts.muted;

  const input: Input = { up: false, down: false, left: false, right: false, drift: false, boost: false, steer: 0, gas: 0, brake: 0 };
  const edge = edges();
  let padOn = false;
  let autoAccel = false;
  let phase: Phase = "ready";
  let count = 3, time = 0, clock = 0, shake = 0, wrongT = 0, hudT = 0, miniT = 0;
  let bestLap: number | null = null;
  let place = 0;
  let kbSteer = 0, braking = false, blur = 0;
  let view: CamMode = "chase";
  const VIEWS: CamMode[] = ["chase", "far", "hood"];
  const cycleView = () => {
    view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    views[0].group.visible = view !== "hood";
    placeCamera(true, 0);
    return view;
  };

  // カメラは車にしっかりついていき、向きだけをなめらかに追いかける(速いほど遅れて離れる、ということがない)
  const camDir = new THREE.Vector2(0, 1), camLook = new THREE.Vector3();
  let camY = 0;
  const placeCamera = (snap: boolean, dt: number) => {
    const c = cars[0], p = rp[0];
    const fx = Math.sin(p.h), fz = Math.cos(p.h);
    const sp = Math.hypot(c.vx, c.vz);
    const vx = sp > 4 ? c.vx / sp : fx, vz = sp > 4 ? c.vz / sp : fz;
    const wv = c.drifting ? 0.6 : 0.3;
    let dx = fx * (1 - wv) + vx * wv, dz = fz * (1 - wv) + vz * wv;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    if (snap) { camDir.set(dx, dz); camY = p.y; }
    else {
      const k = 1 - Math.exp(-dt * (view === "hood" ? 30 : 7));
      camDir.x += (dx - camDir.x) * k; camDir.y += (dz - camDir.y) * k;
      camDir.normalize();
      camY += (p.y - camY) * (1 - Math.exp(-dt * 8));
    }
    let fov: number;
    if (view === "hood") {
      camera.position.set(p.x + fx * 0.3, p.y + 1.28, p.z + fz * 0.3);
      camLook.set(p.x + camDir.x * 30, p.y + 1.0, p.z + camDir.y * 30);
      fov = 68 + Math.min(sp, 90) * 0.12 + (c.boosting ? 6 : 0);
    } else {
      const far = view === "far";
      const back = far ? 11.5 + Math.min(sp, 90) * 0.03 : 6.8 + Math.min(sp, 90) * 0.022;
      const up = far ? 4.6 : 2.6;
      camera.position.set(p.x - camDir.x * back, camY + up, p.z - camDir.y * back);
      const lx = camDir.x * 0.5 + fx * 0.5, lz = camDir.y * 0.5 + fz * 0.5;
      camLook.set(p.x + lx * 6, p.y + (far ? 1.4 : 1.2), p.z + lz * 6);
      fov = (far ? 58 : 62) + Math.min(sp, 90) * 0.17 + (c.boosting ? 7 : c.turbo > 0 ? 4 : 0);
    }
    if (shake > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake));
    camera.lookAt(camLook);
    camera.fov = snap ? fov : camera.fov + (fov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  };

  const syncViews = (dt: number) => {
    cars.forEach((c, i) => {
      const v = views[i], p = rp[i];
      v.group.position.set(p.x, p.y, p.z);
      v.group.rotation.set(0, p.h, 0);
      v.body.rotation.set(c.pitch * 0.6, 0, Math.max(-0.08, Math.min(0.08, -c.lat * 0.006 + c.steer * c.fwd * 0.0008)));
      for (const w of v.wheels) w.rotation.x += (c.fwd / 0.43) * dt;
      for (const f of v.front) f.rotation.y = -c.steer * 0.45;
      const turbo = c.turbo > 0 && !c.boosting;
      v.flame.visible = c.boosting || turbo;
      if (v.flame.visible) {
        (v.flame.material as THREE.MeshBasicMaterial).color.setRGB(...(c.boosting ? [0.7, 1.9, 3.4] : [3.4, 1.5, 0.35]) as [number, number, number]);
        v.flame.scale.set(1, (c.boosting ? 0.8 : 0.6) + Math.random() * 0.6, 1);
      }
      v.tail.emissiveIntensity = i === 0 && braking ? 5 : 1.6;
      const fx = Math.sin(p.h), fz = Math.cos(p.h);
      const sliding = c.drifting || (!c.off && Math.abs(c.lat) > 5 && Math.abs(c.fwd) > 10);
      for (const side of [-1, 1]) {
        const k = i * 2 + (side > 0 ? 1 : 0);
        if (sliding) mark(k, p.x - fx * 1.45 + fz * side * 0.95, p.y + 0.07, p.z - fz * 1.45 - fx * side * 0.95);
        else lastMark[k] = null;
      }
      if ((c.drifting || (c.off && Math.abs(c.fwd) > 15)) && Math.random() < 0.7) {
        const bx = p.x - fx * 1.6, bz = p.z - fz * 1.6;
        const side = Math.random() < 0.5 ? -1 : 1;
        puff(bx - Math.cos(p.h) * side, p.y, bz + Math.sin(p.h) * side);
      }
      if (c.wall !== 0 && Math.abs(c.fwd) > 8) {
        const s = track.samples[c.idx];
        spark(p.x + s.r[0] * c.wall * 1.1, p.y + 0.5, p.z + s.r[2] * c.wall * 1.1, c.vx, c.vz, Math.min(6, 1 + Math.floor(Math.abs(c.fwd) / 15)));
      }
    });
    for (const p of smoke) {
      if (p.life <= 0) continue;
      p.life -= dt * 1.1;
      p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y += dt * 1.2;
      const k = 1 - p.life;
      p.s.scale.setScalar(1.2 + k * 4);
      (p.s.material as THREE.SpriteMaterial).opacity = Math.max(0, p.life * 0.55);
      if (p.life <= 0) p.s.visible = false;
    }
    updateSparks(dt);
  };

  // ミニマップ
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of track.samples) { minX = Math.min(minX, s.p[0]); maxX = Math.max(maxX, s.p[0]); minZ = Math.min(minZ, s.p[2]); maxZ = Math.max(maxZ, s.p[2]); }
  const drawMini = () => {
    if (!mini) return;
    const g = mini.getContext("2d");
    if (!g) return;
    const W = mini.width, H = mini.height, pad = 10;
    const k = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
    const ox = (W - (maxX - minX) * k) / 2, oz = (H - (maxZ - minZ) * k) / 2;
    const X = (x: number) => ox + (x - minX) * k, Z = (z: number) => oz + (z - minZ) * k;
    g.clearRect(0, 0, W, H);
    g.lineJoin = "round";
    g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 7;
    g.beginPath();
    track.samples.forEach((s, i) => (i ? g.lineTo(X(s.p[0]), Z(s.p[2])) : g.moveTo(X(s.p[0]), Z(s.p[2]))));
    g.closePath(); g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 3; g.stroke();
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      g.fillStyle = "#" + colors[i].toString(16).padStart(6, "0");
      g.beginPath(); g.arc(X(c.x), Z(c.z), i === 0 ? 5 : 3.5, 0, Math.PI * 2); g.fill();
      if (i === 0) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); }
    }
  };

  const rank = () => {
    const order = [...cars].sort((a, b) => (a.finished && b.finished ? a.finishTime - b.finishTime : a.finished ? -1 : b.finished ? 1 : b.raw - a.raw));
    return order.indexOf(cars[0]) + 1;
  };

  const emit = () => {
    const c = cars[0];
    onHud({
      phase, count, lap: Math.min(LAPS, Math.max(1, Math.floor(c.raw / N) + 1)), pos: rank(), cars: cars.length,
      time, speed: Math.round(Math.max(0, c.fwd) * 3.6), boost: c.boostMeter, boosting: c.boosting, drifting: c.drifting,
      lastLap: c.laps.length ? c.laps[c.laps.length - 1] : null, bestLap, wrong: wrongT > 1.2, place, total: c.finished ? c.finishTime : 0,
      turbo: c.turbo > 0 && !c.boosting, driftReady: c.drifting && c.driftT > 0.7, pad: padOn,
    });
  };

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

  const start = () => {
    sound.init();
    sound.ctx?.resume().catch(() => {});
    reset();
    savePrev(); blendPoses(1);
    for (let k = 0; k < lastMark.length; k++) lastMark[k] = null;
    phase = "countdown"; count = 3; time = 0; clock = 0; place = 0; wrongT = 0; kbSteer = 0;
    sound.beep(440);
    placeCamera(true, 0);
    emit();
  };

  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  /** スティックの細かい動きでふらつかないよう、中央付近をおだやかにする。 */
  const curve = (x: number) => Math.sign(x) * (0.4 * Math.abs(x) + 0.6 * x * x);

  const STEP = 1 / 120;
  let acc = 0;
  let raf = 0, last = performance.now(), orbit = 0;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 1 / 15);
    last = now;
    clock += dt;
    const me = cars[0];

    // 入力: キーボードは押した長さで少しずつ切れ、離すとすばやく戻る
    const pad = readPad();
    padOn = !!pad;
    const kb = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const rate = kb === 0 || (kbSteer !== 0 && Math.sign(kb) !== Math.sign(kbSteer)) ? 8 : 3.4;
    kbSteer += clamp(kb - kbSteer, -rate * dt, rate * dt);
    const padSteer = pad ? curve(pad.lx) + (pad.right ? 1 : 0) - (pad.left ? 1 : 0) : 0;
    const steer = clamp(kbSteer + input.steer + padSteer, -1, 1);
    const brake = Math.max(input.down ? 1 : 0, input.brake, pad ? pad.lt : 0, pad?.down ? 1 : 0);
    const gas = Math.max(input.up ? 1 : 0, input.gas, pad ? pad.rt : 0, pad?.up ? 1 : 0, autoAccel && brake < 0.1 ? 1 : 0);
    const drift = input.drift || !!pad?.a || !!pad?.rb;
    const boost = input.boost || !!pad?.b || !!pad?.x || !!pad?.lb;
    braking = brake > 0.1 && me.fwd > 1;
    if (pad) {
      if (edge("start", pad.start) && (phase === "ready" || phase === "finish")) start();
      if (edge("view", pad.y)) cycleView();
    }

    if (phase === "countdown") {
      const prevC = Math.ceil(count);
      count -= dt;
      if (Math.ceil(count) !== prevC && count > 0) sound.beep(440);
      if (count <= 0) { phase = "race"; count = 0; sound.beep(880, 0.35); }
    }
    if (phase === "race" || phase === "finish") {
      if (phase === "race") time += dt;
      const lead = me.raw;
      const pc: Control = me.finished
        ? aiControl(me, clock, lead)
        : { throttle: gas, brake, steer, drift, boost };
      acc = Math.min(acc + dt, 0.1);
      while (acc >= STEP) {
        acc -= STEP;
        savePrev();
        const h = stepCar(me, pc, STEP);
        if (h > 6) { shake = Math.min(1.2, h / 30); sound.thud(h); }
        for (let i = 1; i < cars.length; i++) stepCar(cars[i], aiControl(cars[i], clock, lead), STEP);
        const bump = collideCars(cars);
        if (bump > 4) { shake = Math.max(shake, Math.min(0.8, bump / 25)); sound.thud(bump); }
      }
      blendPoses(acc / STEP);
      for (const c of cars) {
        if (lapCheck(c, time) && c === me) {
          const l = c.laps[c.laps.length - 1];
          if (bestLap === null || l < bestLap) bestLap = l;
          if (c.finished) {
            place = cars.filter((o) => o.finished && o.finishTime <= c.finishTime).length;
            phase = "finish";
            sound.beep(660, 0.2); setTimeout(() => sound.beep(990, 0.4), 180);
          } else sound.beep(760, 0.12);
        }
      }
      const s = track.samples[me.idx];
      const dot = Math.sin(me.h) * s.t[0] + Math.cos(me.h) * s.t[2];
      wrongT = dot < -0.35 && me.fwd > 3 ? wrongT + dt : 0;
      placeCamera(false, dt);
    } else if (phase === "ready") {
      orbit += dt * 0.12;
      const c = cars[0];
      camera.position.set(c.x + Math.cos(orbit) * 26, c.y + 7 + Math.sin(orbit * 0.7) * 2, c.z + Math.sin(orbit) * 26);
      camera.lookAt(c.x, c.y + 1, c.z);
      camera.fov = 55; camera.updateProjectionMatrix();
    } else {
      placeCamera(false, dt);
    }
    views[0].group.visible = view !== "hood" || phase === "ready";
    shake = Math.max(0, shake - dt * 2.5);
    sound.update(me.fwd, me.boosting, me.drifting, phase === "race" || phase === "countdown");

    // 速さに合わせて画面の端を流す
    const sp = Math.hypot(me.vx, me.vz);
    const wantBlur = phase === "race" ? clamp((sp - 45) / 45, 0, 1) * 0.7 + (me.boosting ? 0.55 : me.turbo > 0 ? 0.3 : 0) : 0;
    blur += (wantBlur - blur) * Math.min(1, dt * 5);
    gfx.blur = blur;

    // 影・夕日を車に合わせて動かす
    sun.position.set(me.x + SUN_DIR.x * 120, me.y + 60, me.z + SUN_DIR.z * 120);
    sun.target.position.set(me.x, me.y, me.z);
    sunSprite.position.copy(camera.position).addScaledVector(SUN_DIR, 1200);
    glint.position.set(camera.position.x + SUN_DIR.x * 700, -0.55, camera.position.z + SUN_DIR.z * 700);
    glint.rotation.z = Math.atan2(SUN_DIR.x, SUN_DIR.z);

    syncViews(dt);
    gfx.render(dt);

    hudT -= dt; miniT -= dt;
    if (hudT <= 0) { hudT = 0.08; emit(); }
    if (miniT <= 0) { miniT = 0.05; drawMini(); }
  };
  placeCamera(true, 0);
  raf = requestAnimationFrame(loop);
  emit();

  return {
    input,
    start,
    setMuted: (m) => sound.setMuted(m),
    setAutoAccel: (a) => { autoAccel = a; },
    setQuality: (q) => gfx.setPref(q),
    cycleView,
    dispose: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      sound.close();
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
      env.dispose();
      gfx.dispose();
    },
  };
}

export const NAMES = ["あなた", "ブルー", "グリーン", "パープル"];
export { LAPS, BOOST_TOP };
