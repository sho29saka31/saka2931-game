// すなの大地の主人公の動き。地面は掘ったり盛ったりで変わるので、高さは毎回たずねる。
import { HALF, WATER } from "./terrain";

export type Ground = (x: number, z: number) => number;
export type PlayerState = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number;
  onGround: boolean; swimming: boolean; speed: number; airT: number; jumpBuf: number; rising: boolean;
  /** 足もとの傾き(登れないほど急だと滑る) */
  slope: number;
};
export type PlayerInput = { mx: number; mz: number; run: boolean; jumpPressed: boolean; jumpHeld: boolean; camYaw: number; busy: boolean; /** しゃがむ(ゆっくり歩き、段差から落ちない) */ sneak?: boolean };
/** 置いたブロックとの当たり。壁なら true、頭の上の天井の高さ */
export type Solids = {
  wall: (x: number, z: number, y: number) => boolean;
  ceil: (x: number, z: number, y: number) => number;
  /** ブロックをのぞいた地面(坂の向きはこれで決める) */
  terrain?: Ground;
};

const WALK = 5.2, RUN = 8.6, SWIM = 3.2, SNEAK = 1.9;
const GRAVITY = 28, JUMP_V = 9.6;
/** これより急な坂は登れない(53度くらい。粘土の壁は登れず、砂の坂は登れる) */
const MAX_CLIMB = 1.3;
const LIM = HALF - 3.2;

export function newPlayer(x: number, y: number, z: number): PlayerState {
  return { x, y, z, vx: 0, vy: 0, vz: 0, yaw: Math.PI, onGround: true, swimming: false, speed: 0, airT: 0, jumpBuf: 0, rising: false, slope: 0 };
}
const wrap = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** 足もとの勾配(下り方向と傾き) */
export function gradient(g: Ground, x: number, z: number) {
  const e = 0.35;
  const gx = (g(x + e, z) - g(x - e, z)) / (2 * e), gz = (g(x, z + e) - g(x, z - e)) / (2 * e);
  return { gx, gz, s: Math.hypot(gx, gz) };
}

export function stepPlayer(p: PlayerState, inp: PlayerInput, dt: number, ground: Ground, solids?: Solids): "jump" | "land" | "splash" | "edge" | null {
  let ev: "jump" | "land" | "splash" | "edge" | null = null;
  const fx = -Math.sin(inp.camYaw), fz = -Math.cos(inp.camYaw);
  const rx = -fz, rz = fx;
  let dx = fx * inp.mz + rx * inp.mx, dz = fz * inp.mz + rz * inp.mx;
  const mag = Math.min(1, Math.hypot(dx, dz));
  if (mag > 0.01) { const l = Math.hypot(dx, dz); dx /= l; dz /= l; }

  const g0 = ground(p.x, p.z);
  // 地下水やオアシスに入ったら泳ぐ
  const deep = g0 < WATER - 1.2;
  if (deep && p.y < WATER - 0.8) { if (!p.swimming) ev = "splash"; p.swimming = true; }
  else if (!deep || p.y > WATER - 0.4) p.swimming = false;

  let speed = p.swimming ? SWIM : inp.sneak ? SNEAK : inp.run ? RUN : WALK;
  if (inp.busy && !inp.run) speed *= 0.75; // 掘りながらはゆっくり
  // ブロックの上は平ら。地面の上では地面の傾きをみる
  const onBlock = !!solids?.terrain && g0 > solids.terrain(p.x, p.z) + 0.02;
  const grad = onBlock ? { gx: 0, gz: 0, s: 0 } : gradient(solids?.terrain ?? ground, p.x, p.z);
  p.slope = grad.s;
  // 上り坂では少し遅くなる
  if (p.onGround && mag > 0.01) {
    const up = grad.gx * dx + grad.gz * dz;
    if (up > 0) speed *= 1 - Math.min(up, MAX_CLIMB) * 0.28;
  }
  const tvx = dx * mag * speed, tvz = dz * mag * speed;
  const k = p.onGround || p.swimming ? 16 : 4;
  const a = 1 - Math.exp(-dt * k);
  p.vx += (tvx - p.vx) * a;
  p.vz += (tvz - p.vz) * a;

  // 急すぎる斜面の上では、下へ滑る
  if (p.onGround && grad.s > MAX_CLIMB * 0.95) {
    const sl = (grad.s - MAX_CLIMB * 0.9) * 9;
    p.vx -= (grad.gx / grad.s) * sl * dt * 6;
    p.vz -= (grad.gz / grad.s) * sl * dt * 6;
  }

  if (mag > 0.05) {
    const want = Math.atan2(dx, dz);
    p.yaw += wrap(want - p.yaw) * Math.min(1, dt * 14);
  }

  // ジャンプ(少し早めに押しても、着地の瞬間に跳ぶ)
  p.jumpBuf = inp.jumpPressed ? 0.15 : Math.max(0, p.jumpBuf - dt);
  if (p.onGround) p.airT = 0; else p.airT += dt;
  if (p.jumpBuf > 0 && (p.airT < 0.1 || p.swimming)) {
    p.vy = p.swimming ? JUMP_V * 0.75 : JUMP_V;
    p.onGround = false; p.jumpBuf = 0; p.rising = true; p.airT = 1;
    ev = "jump";
  }
  if (p.rising && !inp.jumpHeld && p.vy > 0) { p.vy *= 0.5; p.rising = false; }
  if (p.vy <= 0) p.rising = false;

  // 横の移動。登れない壁は、その向きだけ止める
  const tryMove = (nx: number, nz: number) => {
    if (solids?.wall(nx, nz, p.y)) return false;
    const g1 = ground(nx, nz);
    const d = Math.hypot(nx - p.x, nz - p.z);
    if (d < 1e-6) return true;
    // しゃがんでいるときは、高い段差の手前で止まる
    if (inp.sneak && p.onGround && !p.swimming && g1 < Math.max(g0, p.y) - 0.6) return false;
    const rise = g1 - Math.max(g0, p.y);
    if (rise <= 0) return true;
    if (!p.onGround && rise < 0.25) return true;
    // 先をのぞいて、急な壁かどうかをみる
    const ahead = ground(p.x + ((nx - p.x) / d) * 0.4, p.z + ((nz - p.z) / d) * 0.4);
    return (ahead - Math.max(g0, p.y)) / 0.4 <= MAX_CLIMB;
  };
  let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
  const ex = nx, ez = nz;
  nx = Math.max(-LIM, Math.min(LIM, nx));
  nz = Math.max(-LIM, Math.min(LIM, nz));
  if (nx !== ex || nz !== ez) ev = ev ?? "edge";
  if (tryMove(nx, nz)) { p.x = nx; p.z = nz; }
  else if (tryMove(nx, p.z)) { p.x = nx; p.vz *= 0.3; }
  else if (tryMove(p.x, nz)) { p.z = nz; p.vx *= 0.3; }
  else { p.vx *= 0.2; p.vz *= 0.2; }

  // 縦の動き
  const g = ground(p.x, p.z);
  if (p.swimming) {
    const target = WATER - 1.05;
    p.vy += (target - p.y) * 18 * dt - p.vy * 4 * dt;
    if (inp.jumpHeld && p.vy < 3) p.vy += 30 * dt;
    p.y += p.vy * dt;
    if (p.y < g) { p.y = g; p.vy = Math.max(0, p.vy); }
    p.onGround = p.y <= g + 0.02;
  } else {
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;
    if (solids && p.vy > 0) {
      // 天井に頭をぶつけたら止まる
      const c = solids.ceil(p.x, p.z, p.y - p.vy * dt);
      if (p.y + 1.8 > c) { p.y = c - 1.8; p.vy = 0; }
    }
    if (p.y <= g) {
      if (!p.onGround && p.vy < -6) ev = ev ?? "land";
      p.y = g; p.vy = 0; p.onGround = true;
    } else if (p.onGround && p.vy <= 0 && p.y - g < 0.5) {
      // 下り坂では地面に吸いつく(足もとの土が崩れて下がったときも)
      p.y = g; p.vy = 0;
    } else {
      p.onGround = false;
    }
  }
  p.speed = Math.hypot(p.vx, p.vz);
  return ev;
}
