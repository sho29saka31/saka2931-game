// ひかりの島の主人公の動き(歩く・走る・跳ぶ・滑空・泳ぐ)と、置き物との当たり判定。
import { LIMIT, sampleHeights, WATER, type Collider } from "./world";

export const JUMP_V = 11.5;
export const GRAVITY = 30;
const RADIUS = 0.45;
const STEP = 0.6; // この高さまでの段差は乗り越える

export type PlayerState = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number;
  onGround: boolean; gliding: boolean; swimming: boolean; speed: number; airT: number;
  /** ジャンプを少し早めに押しても着地した瞬間に跳べるよう、押した記憶を残す時間 */
  jumpBuf: number;
  /** ジャンプで上がっている途中か(ボタンを早く離すと低く跳ぶ) */
  rising: boolean;
};
/** 滑空を始められる、足もとからの高さ */
export const GLIDE_MIN = 2.6;
export type PlayerInput = { mx: number; mz: number; run: boolean; jumpPressed: boolean; jumpHeld: boolean; camYaw: number };

/** 置き物を 16 単位の升目で引けるようにする(近くのものだけ調べるため)。 */
export class ColliderGrid {
  cells = new Map<string, number[]>();
  list: Collider[];
  constructor(list: Collider[]) {
    this.list = list;
    list.forEach((c, i) => {
      const r = c.kind === "cyl" ? c.r : Math.max(c.hw, c.hd) * 1.42;
      for (let gx = Math.floor((c.x - r) / 16); gx <= Math.floor((c.x + r) / 16); gx++)
        for (let gz = Math.floor((c.z - r) / 16); gz <= Math.floor((c.z + r) / 16); gz++) {
          const k = gx + "," + gz;
          const a = this.cells.get(k);
          if (a) a.push(i); else this.cells.set(k, [i]);
        }
    });
  }
  near(x: number, z: number): Collider[] {
    const out: Collider[] = [];
    const seen = new Set<number>();
    for (let gx = Math.floor(x / 16) - 1; gx <= Math.floor(x / 16) + 1; gx++)
      for (let gz = Math.floor(z / 16) - 1; gz <= Math.floor(z / 16) + 1; gz++)
        for (const i of this.cells.get(gx + "," + gz) ?? []) if (!seen.has(i)) { seen.add(i); out.push(this.list[i]); }
    return out;
  }
}

function inside(c: Collider, x: number, z: number, pad: number) {
  if (c.kind === "cyl") return Math.hypot(x - c.x, z - c.z) < c.r + pad;
  return Math.abs(x - c.x) < c.hw + pad && Math.abs(z - c.z) < c.hd + pad;
}

/** 足もとの高さ(地面と、乗れる置き物の上面のうち高いほう)。 */
export function groundAt(h: Float32Array, grid: ColliderGrid, x: number, z: number, feet: number) {
  let g = sampleHeights(h, x, z);
  for (const c of grid.near(x, z)) {
    if (c.top > g && feet >= c.top - STEP && inside(c, x, z, RADIUS * 0.6)) g = c.top;
  }
  return g;
}

export function newPlayer(x: number, y: number, z: number): PlayerState {
  return { x, y, z, vx: 0, vy: 0, vz: 0, yaw: Math.PI, onGround: true, gliding: false, swimming: false, speed: 0, airT: 0, jumpBuf: 0, rising: false };
}

const wrap = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** 1フレームすすめる。返り値は着地や跳ねたときのイベント。 */
export function stepPlayer(p: PlayerState, inp: PlayerInput, dt: number, h: Float32Array, grid: ColliderGrid): "jump" | "land" | "glide" | "splash" | null {
  let ev: "jump" | "land" | "glide" | "splash" | null = null;
  // カメラの向きを基準に、入力を世界の向きへ
  const fx = -Math.sin(inp.camYaw), fz = -Math.cos(inp.camYaw);
  const rx = -fz, rz = fx;
  let dx = fx * inp.mz + rx * inp.mx, dz = fz * inp.mz + rz * inp.mx;
  const mag = Math.min(1, Math.hypot(dx, dz));
  if (mag > 0.01) { const l = Math.hypot(dx, dz); dx /= l; dz /= l; }

  const terrain = sampleHeights(h, p.x, p.z);
  const deep = terrain < WATER - 1.3;
  if (deep && p.y < WATER - 0.75) { if (!p.swimming) ev = "splash"; p.swimming = true; p.gliding = false; }
  else if (!deep || p.y > WATER - 0.4) p.swimming = false;

  const speed = p.swimming ? 4.8 : p.gliding ? 13 : inp.run ? 13.5 : 7.5;
  if (p.gliding) {
    // 滑空中は向いている方へ進み続け、入力でゆるやかに曲がる
    if (mag > 0.01) p.yaw += wrap(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 2.2);
    const tx = Math.sin(p.yaw) * speed, tz = Math.cos(p.yaw) * speed;
    p.vx += (tx - p.vx) * Math.min(1, dt * 2.5);
    p.vz += (tz - p.vz) * Math.min(1, dt * 2.5);
  } else {
    const k = p.onGround ? 14 : p.swimming ? 5 : 6;
    p.vx += (dx * speed * mag - p.vx) * Math.min(1, dt * k);
    p.vz += (dz * speed * mag - p.vz) * Math.min(1, dt * k);
    if (mag > 0.05) p.yaw += wrap(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 12);
  }

  if (inp.jumpPressed) p.jumpBuf = 0.15;
  else p.jumpBuf = Math.max(0, p.jumpBuf - dt);
  if (p.swimming) {
    const target = WATER - 1.05;
    p.vy += (target - p.y) * 18 * dt - p.vy * 4 * dt;
    if (p.jumpBuf > 0) { p.vy = 9.5; p.swimming = false; p.jumpBuf = 0; p.rising = true; ev = "jump"; }
  } else {
    p.vy -= GRAVITY * dt;
    if (p.jumpBuf > 0 && (p.onGround || (p.airT < 0.12 && !p.rising && p.vy <= 0.5))) {
      // 地面にいるか、足場から落ちた直後なら跳ぶ
      p.vy = JUMP_V; p.onGround = false; p.airT = 0.13; p.jumpBuf = 0; p.rising = true; ev = "jump";
    } else if (inp.jumpPressed && !p.onGround && p.airT > 0.15) {
      // 空中で押し直したときだけ滑空を切りかえる。地面すれすれでは滑空せず、着地後のジャンプとして覚えておく
      if (p.gliding) { p.gliding = false; p.jumpBuf = 0; }
      else if (p.y - groundAt(h, grid, p.x, p.z, p.y) > GLIDE_MIN) { p.gliding = true; p.rising = false; p.jumpBuf = 0; ev = "glide"; }
    }
    // ボタンを早く離すと低いジャンプになる
    if (p.rising && !inp.jumpHeld && p.vy > 0) { p.vy *= 0.45; p.rising = false; }
    if (p.vy <= 0) p.rising = false;
    if (p.gliding) p.vy = Math.max(p.vy, -2.4);
    if (p.gliding && p.vy > 0) p.vy -= GRAVITY * 0.5 * dt;
  }

  const ox = p.x, oz = p.z;
  p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;

  // 置き物の横から当たったら押し出す
  for (const c of grid.near(p.x, p.z)) {
    if (p.y >= c.top - STEP || p.y + 1.8 <= c.bottom) continue;
    if (c.kind === "cyl") {
      const ddx = p.x - c.x, ddz = p.z - c.z, d = Math.hypot(ddx, ddz), min = c.r + RADIUS;
      if (d < min && d > 1e-6) { p.x = c.x + (ddx / d) * min; p.z = c.z + (ddz / d) * min; }
    } else {
      const ex = c.hw + RADIUS - Math.abs(p.x - c.x), ez = c.hd + RADIUS - Math.abs(p.z - c.z);
      if (ex > 0 && ez > 0) {
        if (ex < ez) p.x += Math.sign(p.x - c.x || ox - c.x || 1) * ex;
        else p.z += Math.sign(p.z - c.z || oz - c.z || 1) * ez;
      }
    }
  }
  // 島の外へは行けない
  const r = Math.hypot(p.x, p.z);
  if (r > LIMIT) { p.x *= LIMIT / r; p.z *= LIMIT / r; }

  // 急な斜面は登れずにすべる
  const e = 0.8;
  const gx = (sampleHeights(h, p.x + e, p.z) - sampleHeights(h, p.x - e, p.z)) / (2 * e);
  const gz = (sampleHeights(h, p.x, p.z + e) - sampleHeights(h, p.x, p.z - e)) / (2 * e);
  const slope = Math.hypot(gx, gz);

  const g = groundAt(h, grid, p.x, p.z, p.y);
  const wasGround = p.onGround;
  if (p.y <= g) {
    p.y = g;
    if (p.vy < 0) p.vy = 0;
    p.onGround = true;
    if (!wasGround && p.airT > 0.25) ev = ev ?? "land";
    p.gliding = false;
    p.airT = 0;
    p.rising = false;
    const onTerrain = g <= sampleHeights(h, p.x, p.z) + 0.01;
    if (onTerrain && slope > 1.5) { p.vx -= gx * 22 * dt; p.vz -= gz * 22 * dt; }
  } else if (p.onGround && p.y - g < STEP && p.vy <= 0 && !p.swimming) {
    // 下り坂や段差を降りるときは地面に吸いつける
    p.y = g; p.vy = 0;
  } else {
    p.onGround = false;
    p.airT += dt;
  }
  if (p.swimming) { p.onGround = false; p.gliding = false; }
  p.speed = Math.hypot(p.vx, p.vz);
  return ev;
}
