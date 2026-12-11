// 3D ゲーム共通の画質設定と描画(three.js を使うので、ゲームの engine.ts からだけ読み込む)。
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { QUALITIES, type Quality, type QualityPref } from "./quality";

type Preset = { ratio: number; shadow: number; post: boolean; msaa: number; density: number };
/** 画質ごとの設定。density は木や草などの量の倍率(読み込んだときに決まる)。 */
export const PRESETS: Record<Quality, Preset> = {
  low: { ratio: 1, shadow: 0, post: false, msaa: 0, density: 0.5 },
  mid: { ratio: 1.5, shadow: 1024, post: true, msaa: 2, density: 1 },
  high: { ratio: 2, shadow: 2048, post: true, msaa: 4, density: 1.6 },
  ultra: { ratio: 3, shadow: 4096, post: true, msaa: 8, density: 2.4 },
};

export type GfxInfo = { fps: number; level: Quality; scale: number; pref: QualityPref };

/** 「自動」で最初に使う画質。スマホやコアの少ない端末は一段下から始める。 */
function startLevel(): Quality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const cores = navigator.hardwareConcurrency || 4;
  if (cores <= 4) return "mid";
  return coarse && cores < 8 ? "mid" : "high";
}

const FxShader = {
  uniforms: { tDiffuse: { value: null }, vignette: { value: 0.35 }, blur: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float vignette; uniform float blur; varying vec2 vUv;
    void main(){
      vec2 d = vUv - 0.5;
      vec4 c = texture2D(tDiffuse, vUv);
      if (blur > 0.001) {
        // 速く走るほど、画面の端を中心へ向かってぼかす
        vec4 acc = c; float w = 1.0;
        for (int i = 1; i < 8; i++) {
          float k = float(i) / 7.0;
          acc += texture2D(tDiffuse, vUv - d * k * blur * 0.07) * (1.0 - k * 0.5);
          w += 1.0 - k * 0.5;
        }
        c = acc / w;
      }
      c.rgb *= 1.0 - vignette * smoothstep(0.35, 0.95, length(d) * 1.35);
      gl_FragColor = c;
    }`,
};

export class Gfx {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  pref: QualityPref;
  level: Quality;
  /** 読み込んだときの画質。木や草の量はこれで決める。 */
  readonly initial: Quality;
  scale = 1;
  composer: EffectComposer | null = null;
  bloom: UnrealBloomPass | null = null;
  fx: ShaderPass | null = null;
  bloomOpts: { strength: number; radius: number; threshold: number };
  vignette: number;
  blur = 0;
  lights: THREE.DirectionalLight[] = [];
  onInfo: (i: GfxInfo) => void;
  private w = 1;
  private h = 1;
  private frames = 0;
  private acc = 0;
  private good = 0;
  private fps = 60;

  constructor(
    container: HTMLElement,
    scene: THREE.Scene,
    camera: THREE.Camera,
    opts: { pref: QualityPref; bloom: { strength: number; radius: number; threshold: number }; vignette?: number; onInfo?: (i: GfxInfo) => void },
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    const cv = r.domElement;
    cv.style.display = "block"; cv.style.width = "100%"; cv.style.height = "100%"; cv.style.touchAction = "none";
    container.appendChild(cv);
    this.scene = scene;
    this.camera = camera;
    this.pref = opts.pref;
    this.level = opts.pref === "auto" ? startLevel() : opts.pref;
    this.initial = this.level;
    this.bloomOpts = opts.bloom;
    this.vignette = opts.vignette ?? 0.35;
    this.onInfo = opts.onInfo ?? (() => {});
  }

  get preset() { return PRESETS[this.level]; }
  get density() { return PRESETS[this.initial].density; }
  get anisotropy() { return Math.min(this.renderer.capabilities.getMaxAnisotropy(), this.level === "low" ? 2 : 8); }

  /** 影を落とすライトを登録する(影の細かさは画質で変わる)。 */
  addShadowLight(l: THREE.DirectionalLight) { this.lights.push(l); this.applyShadows(); }

  setPref(p: QualityPref) {
    this.pref = p;
    const next = p === "auto" ? this.level : p;
    this.scale = 1; this.good = 0;
    this.setLevel(next);
  }

  private setLevel(l: Quality) {
    this.level = l;
    this.applyShadows();
    this.buildComposer();
    this.applySize();
  }

  private applyShadows() {
    const n = this.preset.shadow;
    for (const l of this.lights) {
      l.castShadow = n > 0;
      if (n > 0 && l.shadow.mapSize.x !== n) {
        l.shadow.mapSize.set(n, n);
        l.shadow.map?.dispose();
        (l.shadow as { map: THREE.WebGLRenderTarget | null }).map = null;
      }
    }
  }

  private buildComposer() {
    this.composer?.dispose();
    this.composer = null; this.bloom = null; this.fx = null;
    if (!this.preset.post) return;
    const samples = Math.min(this.preset.msaa, this.renderer.capabilities.maxSamples);
    const rt = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, samples });
    const c = new EffectComposer(this.renderer, rt);
    c.addPass(new RenderPass(this.scene, this.camera));
    const b = this.bloomOpts;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.w, this.h), b.strength, b.radius, b.threshold);
    c.addPass(this.bloom);
    this.fx = new ShaderPass(FxShader);
    c.addPass(this.fx);
    c.addPass(new OutputPass());
    this.composer = c;
  }

  private applySize() {
    const ratio = Math.min(window.devicePixelRatio || 1, this.preset.ratio) * this.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.w, this.h, false);
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(this.w, this.h);
    }
  }

  resize(w: number, h: number) {
    this.w = w; this.h = h;
    if (!this.composer && this.preset.post) this.buildComposer();
    this.applySize();
  }

  /** 描くたびに呼ぶ。「自動」のときは、重ければ解像度と画質を下げ、余裕があれば戻す。 */
  render(dt: number) {
    if (this.fx) {
      this.fx.uniforms.vignette.value = this.vignette;
      this.fx.uniforms.blur.value = this.blur;
    }
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);

    if (dt > 0.25) { this.frames = 0; this.acc = 0; return; } // 裏に回っていた
    this.frames++; this.acc += dt;
    if (this.acc < 1.5) return;
    this.fps = this.frames / this.acc;
    this.frames = 0; this.acc = 0;
    if (this.pref === "auto") {
      if (this.fps < 45) {
        this.good = 0;
        if (this.scale > 0.65) { this.scale = Math.max(0.65, this.scale - 0.15); this.applySize(); }
        else {
          const i = QUALITIES.indexOf(this.level);
          if (i > 0) { this.scale = 0.85; this.setLevel(QUALITIES[i - 1]); }
        }
      } else if (this.fps > 56 && this.scale < 1) {
        if (++this.good >= 3) { this.good = 0; this.scale = Math.min(1, this.scale + 0.1); this.applySize(); }
      }
    }
    this.onInfo({ fps: Math.round(this.fps), level: this.level, scale: this.scale, pref: this.pref });
  }

  /** 空だけを写した環境マップ(車の塗装や水面の映り込みに使う)。 */
  envFromSky(sky: THREE.Mesh, size = 1600): THREE.Texture {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const s = new THREE.Scene();
    const m = new THREE.Mesh(sky.geometry, sky.material);
    s.add(m);
    const rt = pm.fromScene(s, 0, 1, size * 2.2);
    pm.dispose();
    return rt.texture;
  }

  /** 空が変わる場面(朝から夜へなど)で、映り込みを作り直すための道具。 */
  envBaker(sky: THREE.Mesh, size = 1600) {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(sky.geometry, sky.material));
    let rt: THREE.WebGLRenderTarget | null = null;
    return {
      update: () => {
        const next = pm.fromScene(s, 0, 1, size * 2.2);
        const old = rt;
        rt = next;
        old?.dispose();
        return next.texture;
      },
      dispose: () => { rt?.dispose(); pm.dispose(); },
    };
  }

  dispose() {
    this.composer?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
