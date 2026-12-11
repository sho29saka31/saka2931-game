// すなの大地に住むもの(夜のスナカゲ、ウサギ、ヤギ、集落の人)と畑。engine.ts から使う。
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HALF, MOUNT, VILLAGE, WATER, mesaAt, mountW } from "./terrain";
import type { ItemId, Stock } from "./blocks";

export type Kind = "shade" | "hare" | "goat" | "villager";
export type Creature = {
  kind: Kind; obj: THREE.Group; x: number; y: number; z: number; yaw: number;
  hp: number; tx: number; tz: number; think: number; cool: number; hurtT: number; phase: number;
  /** 吹き飛ばされる速さ */
  kx: number; kz: number;
  /** 村の人の番号 */
  vi: number;
  dead: boolean;
};
/** 当たり判定の半径と高さ */
export const BODY: Record<Kind, { r: number; h: number }> = {
  shade: { r: 0.55, h: 1.9 }, hare: { r: 0.35, h: 0.6 }, goat: { r: 0.55, h: 1.2 }, villager: { r: 0.4, h: 1.85 },
};
export const KIND_NAME: Record<Kind, string> = { shade: "スナカゲ", hare: "砂ウサギ", goat: "岩ヤギ", villager: "集落の人" };
const MAX_HP: Record<Kind, number> = { shade: 6, hare: 2, goat: 4, villager: 99 };
export const DROPS: Record<Kind, Stock> = { shade: { shadeSand: 1 }, hare: { rawMeat: 1 }, goat: { rawMeat: 2 }, villager: {} };

/** 集落の人と、交換できるもの。get が "hint" なら、近くのお宝の場所を教えてくれる */
export type Offer = { give: Stock; get: Stock | "hint" };
export const VILLAGERS: { name: string; robe: number; scarf: number; offers: Offer[] }[] = [
  { name: "畑番のナジャ", robe: 0x3f7f6e, scarf: 0xe9d7a8, offers: [
    { give: { gold: 1 }, get: { seeds: 4 } },
    { give: { wheat: 4 }, get: { bread: 2 } },
    { give: { dates: 3 }, get: { seeds: 2 } },
  ] },
  { name: "鍛冶のバドル", robe: 0x7a4a2e, scarf: 0x2d2d33, offers: [
    { give: { shadeSand: 2 }, get: { iron: 1 } },
    { give: { gold: 2 }, get: { iron: 2 } },
    { give: { stone: 2 }, get: { furnace: 1 } },
  ] },
  { name: "料理番のサイラ", robe: 0xb5523b, scarf: 0xf2c94c, offers: [
    { give: { wood: 2 }, get: { cookedMeat: 2 } },
    { give: { crystal: 1 }, get: { bread: 3 } },
    { give: { rawMeat: 2 }, get: { cookedMeat: 2 } },
  ] },
  { name: "星読みのオルム", robe: 0x34407a, scarf: 0xcfd8ff, offers: [
    { give: { gold: 3 }, get: "hint" },
    { give: { crystal: 2 }, get: { lamp: 1 } },
    { give: { wood: 2 }, get: { torch: 4 } },
  ] },
];

type Env = {
  height: (x: number, z: number) => number;
  /** 乗れる床(地面かブロック) */
  floor: (x: number, z: number, y: number, r: number) => number;
  wall: (x: number, z: number, y: number, r: number, h: number) => boolean;
  /** 近くに明かりがあるか */
  lit: (x: number, z: number, r: number) => boolean;
};
export type LifeEvent =
  | { type: "attack"; dmg: number; kx: number; kz: number }
  | { type: "crumble"; x: number; y: number; z: number }
  | { type: "growl" };

const rnd = Math.random;
const mat = (c: number, r = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra });

/** 見た目(この世界だけの形) */
function build(kind: Kind, vi: number): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = shadow; g.add(o); return o;
  };
  if (kind === "shade") {
    // 砂がよりあつまった影。下がすぼまった雫の形で、目だけが光る
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(Math.sin(t * Math.PI) * (0.18 + t * 0.42) + 0.02, t * 1.75)); }
    const body = add(new THREE.LatheGeometry(pts, 14), mat(0x2a2230, 1, { emissive: 0x160c1e, transparent: true, opacity: 0.92 }), 0, 0.1, 0);
    body.name = "body";
    const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.1, 0.35) });
    add(new THREE.SphereGeometry(0.075, 10, 8).scale(1.3, 0.7, 1), eye, -0.15, 1.38, 0.4, false);
    add(new THREE.SphereGeometry(0.075, 10, 8).scale(1.3, 0.7, 1), eye, 0.15, 1.38, 0.4, false);
    // ほどけていく砂の腕
    const arm = mat(0x3a2e3c, 1, { transparent: true, opacity: 0.85 });
    const a1 = add(new THREE.ConeGeometry(0.12, 0.9, 6).rotateX(Math.PI), arm, -0.48, 0.95, 0.12); a1.rotation.z = -0.5; a1.name = "armL";
    const a2 = add(new THREE.ConeGeometry(0.12, 0.9, 6).rotateX(Math.PI), arm, 0.48, 0.95, 0.12); a2.rotation.z = 0.5; a2.name = "armR";
    return g;
  }
  if (kind === "hare") {
    const fur = mat(0xc8a676), light = mat(0xf2e6d0);
    add(new THREE.SphereGeometry(0.24, 12, 10).scale(1, 0.85, 1.35), fur, 0, 0.26, 0);
    add(new THREE.SphereGeometry(0.15, 12, 10), fur, 0, 0.42, 0.28);
    const e1 = add(new THREE.CapsuleGeometry(0.035, 0.28, 3, 6), fur, -0.06, 0.66, 0.24); e1.rotation.x = -0.35; e1.rotation.z = 0.15;
    const e2 = add(new THREE.CapsuleGeometry(0.035, 0.28, 3, 6), fur, 0.06, 0.66, 0.24); e2.rotation.x = -0.35; e2.rotation.z = -0.15;
    add(new THREE.SphereGeometry(0.07, 8, 6), light, 0, 0.32, -0.32);
    const eye = mat(0x1b1b1b, 0.3);
    add(new THREE.SphereGeometry(0.025, 6, 5), eye, -0.08, 0.46, 0.4, false);
    add(new THREE.SphereGeometry(0.025, 6, 5), eye, 0.08, 0.46, 0.4, false);
    return g;
  }
  if (kind === "goat") {
    const coat = mat(0xe4dccb), dark = mat(0x4a4038), horn = mat(0x6b5a48, 0.6);
    add(new THREE.CapsuleGeometry(0.3, 0.6, 4, 10).rotateX(Math.PI / 2), coat, 0, 0.78, 0);
    add(new THREE.BoxGeometry(0.26, 0.3, 0.38), coat, 0, 1.05, 0.5);
    add(new THREE.BoxGeometry(0.16, 0.12, 0.12), dark, 0, 0.98, 0.72);
    const h1 = add(new THREE.ConeGeometry(0.05, 0.32, 6), horn, -0.08, 1.28, 0.42); h1.rotation.x = -0.6;
    const h2 = add(new THREE.ConeGeometry(0.05, 0.32, 6), horn, 0.08, 1.28, 0.42); h2.rotation.x = -0.6;
    for (const [lx, lz] of [[-0.16, 0.32], [0.16, 0.32], [-0.16, -0.32], [0.16, -0.32]]) {
      const l = add(new THREE.CylinderGeometry(0.05, 0.045, 0.5, 6).translate(0, -0.25, 0), dark, lx, 0.55, lz);
      l.name = "leg";
    }
    add(new THREE.ConeGeometry(0.07, 0.2, 6).rotateX(Math.PI), coat, 0, 0.86, 0.66);
    return g;
  }
  const v = VILLAGERS[vi % VILLAGERS.length];
  const robe = mat(v.robe, 0.9), scarf = mat(v.scarf, 0.9), skin = mat(0xc98d62, 0.7);
  add(new THREE.CylinderGeometry(0.22, 0.38, 1.25, 14).translate(0, 0.62, 0), robe);
  add(new THREE.SphereGeometry(0.2, 14, 12), skin, 0, 1.48, 0);
  add(new THREE.SphereGeometry(0.23, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), scarf, 0, 1.5, -0.02);
  add(new THREE.CylinderGeometry(0.24, 0.26, 0.12, 14), scarf, 0, 1.2, 0);
  const a1 = add(new THREE.CapsuleGeometry(0.06, 0.5, 3, 8).translate(0, -0.25, 0), robe, -0.3, 1.15, 0); a1.name = "armL";
  const a2 = add(new THREE.CapsuleGeometry(0.06, 0.5, 3, 8).translate(0, -0.25, 0), robe, 0.3, 1.15, 0); a2.name = "armR";
  const eye = mat(0x1b1b1b, 0.3);
  add(new THREE.SphereGeometry(0.025, 6, 5), eye, -0.07, 1.5, 0.18, false);
  add(new THREE.SphereGeometry(0.025, 6, 5), eye, 0.07, 1.5, 0.18, false);
  return g;
}

export class Life {
  list: Creature[] = [];
  scene: THREE.Scene;
  env: Env;
  manageT = 0;
  constructor(scene: THREE.Scene, env: Env) {
    this.scene = scene;
    this.env = env;
    VILLAGERS.forEach((_, i) => {
      const a = (i / VILLAGERS.length) * Math.PI * 2 + 0.4;
      this.spawn("villager", VILLAGE.x + Math.cos(a) * 5, VILLAGE.z + Math.sin(a) * 5, i);
    });
  }
  spawn(kind: Kind, x: number, z: number, vi = 0) {
    const obj = build(kind, vi);
    const y = this.env.floor(x, z, 999, BODY[kind].r * 0.6);
    const c: Creature = { kind, obj, x, y, z, yaw: rnd() * Math.PI * 2, hp: MAX_HP[kind], tx: x, tz: z, think: rnd() * 2, cool: 1, hurtT: 0, phase: rnd() * 10, kx: 0, kz: 0, vi, dead: false };
    obj.position.set(x, y, z);
    this.scene.add(obj);
    this.list.push(c);
    return c;
  }
  remove(c: Creature) {
    c.dead = true;
    this.scene.remove(c.obj);
    c.obj.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); if (m.material) (m.material as THREE.Material).dispose(); });
    this.list = this.list.filter((q) => q !== c);
  }
  count(kind: Kind) { return this.list.reduce((a, c) => a + (c.kind === kind ? 1 : 0), 0); }
  villager(i: number) { return this.list.find((c) => c.kind === "villager" && c.vi === i) ?? null; }

  /** 生き物を置ける場所か */
  okSpot(kind: Kind, x: number, z: number) {
    if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8) return false;
    const h = this.env.height(x, z);
    if (h < WATER + 0.4 || mesaAt(x, z)) return false;
    const vd = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
    if (kind === "goat") return mountW(x, z) > 0.45;
    if (kind === "hare") return mountW(x, z) < 0.3 && vd > VILLAGE.r + 4;
    if (kind === "shade") return vd > VILLAGE.r + 10 && !this.env.lit(x, z, 11);
    return true;
  }
  /** 主人公のまわりに、夜はスナカゲを、いつもはウサギとヤギを出す */
  manage(dt: number, px: number, pz: number, night: number, enemies: boolean) {
    this.manageT -= dt;
    if (this.manageT > 0) return;
    this.manageT = 1.2;
    for (const c of [...this.list]) {
      if (c.kind === "villager") continue;
      if (Math.hypot(c.x - px, c.z - pz) > (c.kind === "shade" ? 75 : 100)) this.remove(c);
    }
    const tryAt = (kind: Kind, lo: number, hi: number) => {
      for (let t = 0; t < 8; t++) {
        const a = rnd() * Math.PI * 2, d = lo + rnd() * (hi - lo);
        const x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
        if (this.okSpot(kind, x, z)) { this.spawn(kind, x, z); return true; }
      }
      return false;
    };
    if (this.count("hare") < 7) tryAt("hare", 35, 70);
    if (this.count("goat") < 5 && Math.hypot(px - MOUNT.x, pz - MOUNT.z) < MOUNT.r + 60) tryAt("goat", 30, 65);
    if (enemies && night > 0.55 && this.count("shade") < 3 && Math.hypot(px - VILLAGE.x, pz - VILLAGE.z) > VILLAGE.r + 6 && rnd() < 0.6) tryAt("shade", 20, 38);
  }
  /** 明け方にスナカゲは崩れて砂にかえる */
  crumbleAll(ev: LifeEvent[]) {
    for (const c of [...this.list]) if (c.kind === "shade") { ev.push({ type: "crumble", x: c.x, y: c.y + 0.9, z: c.z }); this.remove(c); }
  }

  /** 1こまぶん動かす。主人公への攻撃などのできごとを返す */
  update(dt: number, px: number, py: number, pz: number, night: number, enemies: boolean, safe: boolean, clock: number): LifeEvent[] {
    const ev: LifeEvent[] = [];
    if (night < 0.15 || !enemies) { if (this.count("shade")) this.crumbleAll(ev); }
    for (const c of this.list) {
      const b = BODY[c.kind];
      c.think -= dt; c.cool -= dt; c.hurtT -= dt;
      const dx = px - c.x, dz = pz - c.z, dist = Math.hypot(dx, dz);
      let speed = 0, gx = c.tx - c.x, gz = c.tz - c.z;
      if (c.kind === "shade") {
        if (dist < 45 && !safe) {
          gx = dx; gz = dz; speed = dist > 1.1 ? 3.4 : 0;
          if (dist < 1.4 && Math.abs(py - c.y) < 1.6 && c.cool <= 0) {
            c.cool = 1.4;
            ev.push({ type: "attack", dmg: 1, kx: dx / (dist || 1), kz: dz / (dist || 1) });
          }
          if (c.think <= 0) { c.think = 3 + rnd() * 4; if (dist < 18) ev.push({ type: "growl" }); }
        } else if (c.think <= 0) {
          c.think = 2 + rnd() * 3; c.tx = c.x + (rnd() - 0.5) * 10; c.tz = c.z + (rnd() - 0.5) * 10;
          speed = 1.2;
        } else speed = Math.hypot(gx, gz) > 0.5 ? 1.2 : 0;
      } else if (c.kind === "villager") {
        if (dist < 3.2) { speed = 0; c.yaw = Math.atan2(dx, dz); }
        else {
          if (c.think <= 0) {
            c.think = 3 + rnd() * 5;
            const a = rnd() * Math.PI * 2, d = rnd() * (VILLAGE.r - 4);
            c.tx = VILLAGE.x + Math.cos(a) * d; c.tz = VILLAGE.z + Math.sin(a) * d;
          }
          speed = Math.hypot(gx, gz) > 0.4 ? 1.1 : 0;
        }
      } else {
        const scare = c.kind === "hare" ? 7 : 5;
        if (dist < scare || c.hurtT > 0) { gx = -dx; gz = -dz; speed = c.kind === "hare" ? 6.2 : 4.2; c.think = 1; }
        else {
          if (c.think <= 0) { c.think = 3 + rnd() * 5; c.tx = c.x + (rnd() - 0.5) * 16; c.tz = c.z + (rnd() - 0.5) * 16; }
          speed = Math.hypot(gx, gz) > 0.5 ? (c.kind === "hare" ? 1.6 : 1.1) : 0;
        }
      }
      // 動く(ブロックの壁や水、登れない崖では止まって、行き先を変える)
      let mx = 0, mz = 0;
      if (speed > 0) {
        const gl = Math.hypot(gx, gz) || 1;
        mx = (gx / gl) * speed * dt; mz = (gz / gl) * speed * dt;
        c.yaw = Math.atan2(gx, gz);
      }
      mx += c.kx * dt; mz += c.kz * dt;
      c.kx *= Math.max(0, 1 - dt * 6); c.kz *= Math.max(0, 1 - dt * 6);
      const tryMove = (nx: number, nz: number) => {
        if (Math.abs(nx) > HALF - 4 || Math.abs(nz) > HALF - 4) return false;
        const g = this.env.floor(nx, nz, c.y + 0.6, b.r * 0.6);
        if (g > c.y + 0.75) return false;
        if (c.kind !== "shade" && this.env.height(nx, nz) < WATER + 0.15) return false;
        if (c.kind === "shade" && this.env.lit(nx, nz, 5.5)) return false;
        if (this.env.wall(nx, nz, c.y, b.r * 0.7, b.h)) return false;
        if (c.kind === "villager" && Math.hypot(nx - VILLAGE.x, nz - VILLAGE.z) > VILLAGE.r - 1) return false;
        return true;
      };
      let moved = false;
      if (mx || mz) {
        if (tryMove(c.x + mx, c.z + mz)) { c.x += mx; c.z += mz; moved = true; }
        else if (tryMove(c.x + mx, c.z)) { c.x += mx; moved = true; }
        else if (tryMove(c.x, c.z + mz)) { c.z += mz; moved = true; }
        if (!moved) { c.think = Math.min(c.think, 0.2); c.tx = c.x + (rnd() - 0.5) * 12; c.tz = c.z + (rnd() - 0.5) * 12; }
      }
      const g = this.env.floor(c.x, c.z, c.y + 0.6, b.r * 0.6);
      c.y = g > c.y ? c.y + (g - c.y) * Math.min(1, dt * 14) : Math.max(g, c.y - dt * 9);
      // 見た目
      c.phase += dt * (moved ? 6 + speed : 1.5);
      const o = c.obj;
      let bob = 0;
      if (c.kind === "hare") bob = moved ? Math.abs(Math.sin(c.phase * 1.4)) * 0.22 : 0;
      if (c.kind === "shade") bob = 0.12 + Math.sin(clock * 2.3 + c.phase) * 0.08;
      if (c.kind === "villager") bob = moved ? Math.abs(Math.sin(c.phase)) * 0.04 : 0;
      o.position.set(c.x, c.y + bob, c.z);
      o.rotation.y = c.yaw;
      for (const ch of o.children) {
        if (ch.name === "leg") ch.rotation.x = moved ? Math.sin(c.phase + ch.position.x * 9 + ch.position.z * 7) * 0.5 : 0;
        if (ch.name === "armL" || ch.name === "armR") {
          const s = ch.name === "armL" ? 1 : -1;
          if (c.kind === "villager") ch.rotation.x = moved ? Math.sin(c.phase) * 0.5 * s : 0;
          else ch.rotation.x = -0.6 + Math.sin(clock * 3 + c.phase) * 0.35 * s + (c.cool > 0.9 ? -1 : 0);
        }
        if (ch.name === "body" && c.kind === "shade") ch.scale.set(1 + Math.sin(clock * 5 + c.phase) * 0.04, 1, 1 + Math.cos(clock * 4 + c.phase) * 0.04);
      }
      o.scale.setScalar(c.hurtT > 0 ? 1 + c.hurtT * 0.3 : 1);
    }
    return ev;
  }

  /** たたく。倒れたら true */
  hurt(c: Creature, dmg: number, fromX: number, fromZ: number) {
    if (c.kind === "villager") return false;
    c.hp -= dmg;
    c.hurtT = 0.35;
    const dx = c.x - fromX, dz = c.z - fromZ, d = Math.hypot(dx, dz) || 1;
    const k = c.kind === "shade" ? 7 : 5;
    c.kx = (dx / d) * k; c.kz = (dz / d) * k;
    c.cool = Math.max(c.cool, 0.6);
    if (c.hp > 0) return false;
    this.remove(c);
    return true;
  }
  /** 視線と当たる生き物(いちばん近いもの) */
  ray(o: THREE.Vector3, d: THREE.Vector3, maxT: number) {
    let best: { c: Creature; t: number } | null = null;
    for (const c of this.list) {
      const bd = BODY[c.kind];
      const cx = c.x - o.x, cz = c.z - o.z;
      const tc = cx * d.x + cz * d.z;
      if (tc < 0 || tc > maxT + 1) continue;
      for (const t of [tc - bd.r * 0.7, tc, tc + bd.r * 0.7]) {
        if (t < 0 || t > maxT) continue;
        const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
        if ((x - c.x) ** 2 + (z - c.z) ** 2 > bd.r * bd.r || y < c.y - 0.1 || y > c.y + bd.h) continue;
        if (!best || t < best.t) best = { c, t };
        break;
      }
    }
    return best;
  }
  dispose() { for (const c of [...this.list]) this.remove(c); }
}

// ---- 畑 ----
export type Crop = { x: number; z: number; g: number; wet: boolean };
export const GROW_TIME = 240;
export class Farm {
  crops: Crop[] = [];
  mesh: THREE.InstancedMesh;
  cap = 256;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private young = new THREE.Color(0x5f9a3a);
  private ripe = new THREE.Color(0xe0b64a);
  constructor(scene: THREE.Scene) {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, r = 0.09;
      const blade = new THREE.ConeGeometry(0.035, 0.9, 4).translate(0, 0.45, 0);
      blade.rotateZ(Math.cos(a) * 0.18); blade.rotateX(Math.sin(a) * 0.18);
      parts.push(blade.translate(Math.cos(a) * r, 0, Math.sin(a) * r));
      parts.push(new THREE.SphereGeometry(0.045, 6, 4).scale(0.8, 1.9, 0.8).translate(Math.cos(a) * (r + 0.08), 0.9, Math.sin(a) * (r + 0.08)));
    }
    const geo = mergeGeometries(parts.map((p) => { p.deleteAttribute("uv"); return p.index ? p.toNonIndexed() : p; }))!;
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), this.cap);
    this.mesh.count = 0;
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  near(x: number, z: number, r: number) {
    let best: Crop | null = null, bd = r;
    for (const c of this.crops) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  plant(x: number, z: number, wet: boolean) {
    if (this.crops.length >= this.cap || this.near(x, z, 0.7)) return null;
    const c: Crop = { x, z, g: 0, wet };
    this.crops.push(c);
    return c;
  }
  take(c: Crop) { this.crops = this.crops.filter((q) => q !== c); }
  grow(dt: number) { for (const c of this.crops) if (c.g < 1) c.g = Math.min(1, c.g + dt / (c.wet ? GROW_TIME / 2 : GROW_TIME)); }
  sync(height: (x: number, z: number) => number) {
    this.crops.forEach((c, i) => {
      const sx = 0.75 + c.g * 0.35, sy = 0.22 + c.g * 0.85;
      this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (c.x * 13.1 + c.z * 7.7) % (Math.PI * 2));
      this.m.compose(this.v.set(c.x, height(c.x, c.z) - 0.05, c.z), this.q, this.s.set(sx, sy, sx));
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, this.c.copy(this.young).lerp(this.ripe, c.g >= 1 ? 1 : c.g * 0.6));
    });
    this.mesh.count = this.crops.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  encode() { return this.crops.map((c) => [c.x.toFixed(1), c.z.toFixed(1), c.g.toFixed(2), c.wet ? 1 : 0].join(",")).join(";"); }
  decode(s: string) {
    this.crops = [];
    for (const tok of s.split(";")) {
      const v = tok.split(",").map(Number);
      if (v.length === 4 && v.every(Number.isFinite)) this.crops.push({ x: v[0], z: v[1], g: Math.max(0, Math.min(1, v[2])), wet: v[3] === 1 });
    }
  }
}

/** 畑に向いた土(粘土と岩には植えられない) */
export const farmable = (mat: number) => mat <= 2;
/** 交換の文 */
export const stockText = (s: Stock, name: Record<ItemId, string>) => Object.entries(s).map(([k, v]) => `${name[k as ItemId]}${v}`).join("・");
