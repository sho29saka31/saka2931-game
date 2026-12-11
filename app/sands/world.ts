// はじめから建っているもの(風の集落の家、地下道の天井と宝箱と水晶)。three.js を使わないので Node でも動く。
import { blockOf, type ItemId, type Stock } from "./blocks";
import { RAMP, TUNNELS, VILLAGE, baseHeight, pointAt, surfaceHeight, tunnelAt, tunnelDepth } from "./terrain";

export type Placed = { t: number; ix: number; iz: number; yq: number };
/** 保存に入れる、はじめから建っているものの版(増えたら上げる) */
export const WORLD_VERSION = 1;

const B = (it: ItemId) => blockOf(it);

/** 家(左下の角 ix, iz、ドアの向き 0:北 1:東 2:南 3:西) */
function house(out: Placed[], ix: number, iz: number, door: number, wall: ItemId, size = 5) {
  const y0 = Math.round(VILLAGE.y * 4) - 1;
  const last = size - 1, mid = Math.floor(size / 2);
  const isDoor = (a: number, b: number) =>
    (door === 0 && b === 0 && a === mid) || (door === 2 && b === last && a === mid) ||
    (door === 3 && a === 0 && b === mid) || (door === 1 && a === last && b === mid);
  const isWindow = (a: number, b: number) =>
    !isDoor(a, b) && ((a === mid && (b === 0 || b === last)) || (b === mid && (a === 0 || a === last)));
  for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) {
    const edge = a === 0 || b === 0 || a === last || b === last;
    if (edge) {
      for (let l = 0; l < 3; l++) {
        if (isDoor(a, b) && l < 2) continue;
        const t = l === 1 && isWindow(a, b) ? B("glass") : (a === 0 || a === last) && (b === 0 || b === last) ? B("plank") : B(wall);
        out.push({ t, ix: ix + a, iz: iz + b, yq: y0 + l * 4 });
      }
    }
    out.push({ t: B("plank"), ix: ix + a, iz: iz + b, yq: y0 + 12 });
    if (a > 0 && b > 0 && a < last && b < last) out.push({ t: B("plank"), ix: ix + a, iz: iz + b, yq: y0 + 16 });
  }
  // 中の明かりと寝床
  out.push({ t: B("lamp"), ix: ix + 1, iz: iz + 1, yq: y0 + 1 });
  out.push({ t: B("bed"), ix: ix + last - 1, iz: iz + last - 1, yq: y0 + 1 });
}

/** 集落の家・井戸・たいまつ */
function village(out: Placed[]) {
  const cx = Math.round(VILLAGE.x), cz = Math.round(VILLAGE.z);
  house(out, cx - 11, cz - 11, 2, "sandstone");
  house(out, cx + 6, cz - 11, 2, "brick");
  house(out, cx - 11, cz + 6, 0, "brick");
  house(out, cx + 6, cz + 6, 0, "sandstone", 6);
  // 井戸(まわりを石で囲む)
  const y0 = Math.round(VILLAGE.y * 4) - 1;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    if (a === 0 && b === 0) continue;
    out.push({ t: B("stoneblock"), ix: cx + a, iz: cz + b, yq: y0 });
  }
  // 道の目じるしのたいまつ
  for (const [a, b] of [[-4, -4], [4, -4], [-4, 4], [4, 4], [0, -9], [0, 9]]) out.push({ t: B("torch"), ix: cx + a, iz: cz + b, yq: y0 + 1 });
  // 共同の炉
  out.push({ t: B("furnace"), ix: cx + 3, iz: cz, yq: y0 + 1 });
}

/** 地下道の天井(もとの地表の高さ)と、中の宝箱・水晶 */
function tunnels(out: Placed[]) {
  const seen = new Set<string>();
  TUNNELS.forEach((t, ti) => {
    const xs = t.pts.map((p) => p[0]), zs = t.pts.map((p) => p[1]);
    const m = Math.max(...t.rooms.map((r) => r.r), t.w) + 2;
    for (let ix = Math.floor(Math.min(...xs) - m); ix <= Math.ceil(Math.max(...xs) + m); ix++) {
      for (let iz = Math.floor(Math.min(...zs) - m); iz <= Math.ceil(Math.max(...zs) + m); iz++) {
        const cx = ix + 0.5, cz = iz + 0.5;
        const p = tunnelAt(t, cx, cz);
        if (p.s < RAMP - 0.8) continue;
        let dep = 0;
        for (const [ox, oz] of [[0, 0], [-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) dep = Math.max(dep, tunnelDepth(cx + ox, cz + oz));
        if (dep < 0.4) continue;
        const key = `${ix},${iz}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const top = Math.round(surfaceHeight(cx, cz) * 4);
        out.push({ t: B("ruin"), ix, iz, yq: top - 4 });
      }
    }
    // 宝箱は広間に、水晶は道ぞいの壁ぎわに
    const len = tunnelAt(t, t.pts[t.pts.length - 1][0], t.pts[t.pts.length - 1][1]).len;
    t.rooms.forEach((r, ri) => {
      const s = Math.min(r.s, len - 1.5);
      const [x, z] = pointAt(t, s);
      out.push({ t: B("chest"), ix: Math.floor(x), iz: Math.floor(z), yq: Math.round(baseHeight(x, z) * 4) });
      void ri;
    });
    for (let s = RAMP + 6, side = ti; s < len - 2; s += 9, side++) {
      const [x0, z0] = pointAt(t, s), [x1, z1] = pointAt(t, s + 0.5);
      const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1;
      const sg = side % 2 ? 1 : -1;
      const x = x0 + (-dz / L) * (t.w - 0.7) * sg, z = z0 + (dx / L) * (t.w - 0.7) * sg;
      out.push({ t: B("crystalc"), ix: Math.floor(x), iz: Math.floor(z), yq: Math.round(baseHeight(x, z) * 4) });
    }
  });
}

/** はじめから建っているもの全部 */
export function worldBlocks(): Placed[] {
  const out: Placed[] = [];
  village(out);
  tunnels(out);
  return out;
}

/** 宝箱の中身(場所で決まる) */
export function chestLoot(ix: number, iz: number): Stock {
  const r = Math.abs((ix * 73856093) ^ (iz * 19349663)) % 4;
  const base: Stock = { gold: 3, crystal: 2, seeds: 4, dates: 3 };
  if (r === 0) return { ...base, iron: 4 };
  if (r === 1) return { ...base, gold: 6 };
  if (r === 2) return { ...base, crystal: 4, bread: 2 };
  return { ...base, iron: 2, cookedMeat: 3 };
}
