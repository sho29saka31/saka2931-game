// 車の動き(アーケード寄りの物理)と CPU の運転。three.js に依存しない。
import { curvature, lateral, N, nearest, ROAD_HALF, track, WALL, wrapDelta } from "./track";

export const LAPS = 3;
export const TOP = 62; // ふつうの最高速度
export const BOOST_TOP = 88;

export type Control = { throttle: number; brake: number; steer: number; drift: boolean; boost: boolean };

export type CarState = {
  x: number; y: number; z: number; h: number; pitch: number;
  vx: number; vz: number; fwd: number; lat: number;
  steer: number; idx: number; raw: number;
  off: boolean; drifting: boolean; driftDir: number; driftT: number; turbo: number; boosting: boolean; boostMeter: number; hit: number; wall: number;
  lane: number; skill: number; isPlayer: boolean;
  finished: boolean; finishTime: number; laps: number[]; lapStart: number;
};

export function makeCar(row: number, col: number, isPlayer: boolean, lane = 0, skill = 1): CarState {
  const idx = (N - 14 - row * 9 + N) % N;
  const s = track.samples[idx];
  const off = col === 0 ? -3.4 : 3.4;
  return {
    x: s.p[0] + s.r[0] * off, y: s.p[1], z: s.p[2] + s.r[2] * off,
    h: Math.atan2(s.t[0], s.t[2]), pitch: 0,
    vx: 0, vz: 0, fwd: 0, lat: 0, steer: 0, idx, raw: idx - N,
    off: false, drifting: false, driftDir: 0, driftT: 0, turbo: 0, boosting: false, boostMeter: 0.35, hit: 0, wall: 0,
    lane, skill, isPlayer, finished: false, finishTime: 0, laps: [], lapStart: 0,
  };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

/** 1台を dt 秒すすめる。返り値は壁に当たった強さ(0なら当たっていない)。 */
export function stepCar(c: CarState, ctl: Control, dt: number): number {
  let fx = Math.sin(c.h), fz = Math.cos(c.h);
  let rx = -fz, rz = fx;
  let fwd = c.vx * fx + c.vz * fz;
  let lat = c.vx * rx + c.vz * rz;

  c.boosting = ctl.boost && c.boostMeter > 0.01 && fwd > 4 && !c.off;
  c.turbo = Math.max(0, c.turbo - dt);
  const turbo = c.turbo > 0 && !c.boosting;
  // 芝生では遅くなるが、止まりそうなほどにはしない
  const maxV = c.boosting ? BOOST_TOP : turbo ? TOP * 1.16 : c.off ? 36 : TOP * c.skill;
  if (ctl.throttle > 0 && fwd < maxV) {
    const base = c.boosting ? 52 : turbo ? 46 : 27;
    fwd += base * ctl.throttle * Math.max(0.12, 1 - (Math.max(0, fwd) / maxV) ** 2) * dt;
  }
  if (fwd > maxV) fwd -= (fwd - maxV) * (c.off ? 1.0 : 1.6) * dt;
  if (ctl.brake > 0) {
    if (fwd > 0.5) fwd -= 58 * ctl.brake * dt;
    else fwd = Math.max(fwd - 16 * ctl.brake * dt, -14);
  }
  fwd -= fwd * (c.off ? 0.7 : 0.18) * dt;
  if (ctl.throttle === 0 && ctl.brake === 0) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), 3 * dt);

  // ハンドルは急に切れすぎないよう、少しだけ遅らせて追いかける
  c.steer += (ctl.steer - c.steer) * Math.min(1, dt * 12);
  const sf = clamp(Math.abs(fwd) / 12, 0, 1);
  const hi = 1 - 0.42 * clamp(Math.abs(fwd) / 70, 0, 1);

  // ドリフト: 曲がっている向きを覚えておき、ハンドルを戻しても同じ向きに回り続ける。
  // 内側へ切ると鋭く、外側へ切ると大回りになる。離したとき長く続いていればミニターボ。
  if (!c.drifting && ctl.drift && fwd > 18 && Math.abs(c.steer) > 0.3) {
    c.drifting = true; c.driftDir = Math.sign(c.steer); c.driftT = 0;
  } else if (c.drifting && (!ctl.drift || fwd < 12 || c.off)) {
    if (c.driftT > 0.7 && !c.off) c.turbo = Math.min(1.3, 0.35 + c.driftT * 0.28);
    c.drifting = false; c.driftT = 0;
  }
  if (c.drifting) c.driftT += dt;
  const eff = c.drifting ? clamp(c.driftDir * 0.55 + c.steer * 0.5, -1.05, 1.05) : c.steer;
  const yaw = -eff * 2.05 * sf * hi * (c.drifting ? 1.3 : 1) * Math.sign(fwd || 1);

  // いまの向きで速度を作り、向きを変えてから分け直す(これで横すべりが生まれる)
  let vx = fx * fwd + rx * lat, vz = fz * fwd + rz * lat;
  c.h = wrapAngle(c.h + yaw * dt);
  fx = Math.sin(c.h); fz = Math.cos(c.h); rx = -fz; rz = fx;
  fwd = vx * fx + vz * fz;
  lat = vx * rx + vz * rz;
  const grip = c.drifting ? 3.2 : c.off ? 4 : 10;
  lat *= Math.exp(-grip * dt);
  if (c.drifting) {
    fwd -= fwd * 0.1 * dt;
    c.boostMeter = Math.min(1, c.boostMeter + dt * 0.24 * clamp(Math.abs(lat) / 7, 0.3, 1));
  }
  if (c.boosting) c.boostMeter = Math.max(0, c.boostMeter - dt * 0.42);

  vx = fx * fwd + rx * lat; vz = fz * fwd + rz * lat;
  c.x += vx * dt; c.z += vz * dt;

  // コースとの関係
  const idx = nearest(c.x, c.z, c.idx, 30);
  c.raw += wrapDelta(c.idx, idx);
  c.idx = idx;
  const s = track.samples[idx];
  const d = lateral(idx, c.x, c.z);
  c.off = Math.abs(d) > ROAD_HALF + 1.6;
  let hit = 0;
  const lim = WALL - 1.2;
  c.wall = 0;
  if (Math.abs(d) > lim) {
    const sg = Math.sign(d);
    c.wall = sg;
    const push = d - sg * lim;
    c.x -= s.r[0] * push; c.z -= s.r[2] * push;
    const vr = vx * s.r[0] + vz * s.r[2];
    if (Math.sign(vr) === sg) {
      // 壁に向かう速さだけを消し、少しだけ跳ね返す。正面から当たったときほど遅くなる
      hit = Math.abs(vr);
      vx -= s.r[0] * vr * 1.12; vz -= s.r[2] * vr * 1.12;
      const keep = 1 - clamp(hit / 90, 0.01, 0.22);
      vx *= keep; vz *= keep;
    }
    // 壁ぞいでは車の向きをコースの向きへ少し戻し、こすりながら走り抜けられるようにする
    const fwdNow = vx * Math.sin(c.h) + vz * Math.cos(c.h);
    if (fwdNow > 3) {
      const th = Math.atan2(s.t[0], s.t[2]);
      c.h = wrapAngle(c.h + wrapAngle(th - c.h) * Math.min(1, dt * 3.5));
      fx = Math.sin(c.h); fz = Math.cos(c.h); rx = -fz; rz = fx;
    }
    if (c.drifting) { c.drifting = false; c.driftT = 0; }
  }
  c.vx = vx; c.vz = vz;
  c.fwd = vx * fx + vz * fz;
  c.lat = vx * rx + vz * rz;
  c.y = s.p[1];
  c.pitch = -Math.asin(s.t[1]);
  c.hit = Math.max(hit, c.hit - dt * 30);
  return hit;
}

/** CPU の運転。player との差で少しだけ手加減・追い上げをする。 */
export function aiControl(c: CarState, t: number, leaderRaw: number): Control {
  const S = track.samples;
  const look = Math.floor(9 + Math.max(0, c.fwd) * 0.42);
  const s = S[(c.idx + look) % N];
  const lane = c.lane + Math.sin(t * 0.3 + c.skill * 40) * 1.4;
  const tx = s.p[0] + s.r[0] * lane, tz = s.p[2] + s.r[2] * lane;
  const want = Math.atan2(tx - c.x, tz - c.z);
  const diff = wrapAngle(want - c.h);
  const steer = clamp(-diff * 2.4, -1, 1);
  const curv = curvature((c.idx + 6) % N, 70);
  let target = clamp(TOP * c.skill - curv * 21, 25, TOP * c.skill);
  const gap = leaderRaw - c.raw;
  if (gap > 50) target *= 1 + Math.min(0.1, gap / 2500);
  else if (gap < -120) target *= 0.93;
  return {
    throttle: c.fwd < target ? 1 : 0,
    brake: c.fwd > target + 5 ? 0.7 : 0,
    steer, drift: false, boost: false,
  };
}

/** 車どうしがぶつかったら押し返す。 */
export function collideCars(cars: CarState[]): number {
  let max = 0;
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j];
    const dx = b.x - a.x, dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    const R = 3.3;
    if (d >= R || d === 0) continue;
    const nx = dx / d, nz = dz / d, push = (R - d) / 2;
    a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
    const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
    if (rv < 0) {
      const imp = -rv * 0.65;
      a.vx -= nx * imp; a.vz -= nz * imp; b.vx += nx * imp; b.vz += nz * imp;
      if (a.isPlayer || b.isPlayer) max = Math.max(max, -rv);
    }
  }
  return max;
}

/** 周回の記録。周をまたいだら true。 */
export function lapCheck(c: CarState, time: number): boolean {
  if (c.finished) return false;
  const done = Math.floor(c.raw / N);
  if (done > c.laps.length - 0 && done >= 1 && c.laps.length < done) {
    c.laps.push(time - c.lapStart);
    c.lapStart = time;
    if (done >= LAPS) { c.finished = true; c.finishTime = time; }
    return true;
  }
  return false;
}
