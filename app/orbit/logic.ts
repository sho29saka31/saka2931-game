/** 軌道ジャンプ: 動きと描画。React から切り離して、テストしやすくしている。 */

/** 画面の論理サイズ。実際の表示は横幅に合わせて拡大縮小する。 */
export const W = 360, H = 560;

export type Planet = { x: number; y: number; r: number; orbit: number; hue: number };
export type Rock = { x: number; y: number; r: number; vx: number; rot: number; spin: number; shape: number[] };
export type Gem = { x: number; y: number; taken: boolean };
export type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string };
export type Phase = "idle" | "play" | "over";

export type World = {
  planets: Planet[]; rocks: Rock[]; gems: Gem[]; sparks: Spark[]; trail: { x: number; y: number }[];
  bx: number; by: number; vx: number; vy: number;
  mode: "orbit" | "fly"; cur: number; ang: number; spin: number; fly: number;
  cam: number; score: number; reached: number; gemCount: number; time: number; phase: Phase;
};

const BG_STARS = Array.from({ length: 70 }, (_, i) => ({
  x: (i * 97.3) % W, y: (i * 151.7) % H, d: 0.15 + ((i * 37) % 10) / 25, s: ((i * 13) % 3) * 0.5 + 0.6,
}));

function newPlanet(prev: Planet | null, idx: number): Planet {
  const r = prev ? 16 + Math.random() * 14 - Math.min(idx * 0.15, 5) : 28;
  const gap = 175 + Math.min(idx * 2.5, 70) + Math.random() * 45;
  return {
    x: prev ? 55 + Math.random() * (W - 110) : W / 2,
    y: prev ? prev.y - gap : H - 150,
    r, orbit: r + 22, hue: Math.floor(Math.random() * 360),
  };
}

function rockShape() {
  return Array.from({ length: 7 }, () => 0.75 + Math.random() * 0.4);
}

/** 惑星 idx と idx+1 のあいだに、隕石と星を置く。軌道の上には置かない。 */
function populate(w: World, idx: number) {
  const a = w.planets[idx], b = w.planets[idx + 1];
  const lo = b.y + b.orbit + 26, hi = a.y - a.orbit - 26; // この範囲なら、どちらの軌道にも重ならない
  if (hi <= lo) return;
  const randY = () => lo + Math.random() * (hi - lo);
  const nRocks = idx < 2 ? 0 : (Math.random() < Math.min(0.35 + idx * 0.04, 0.95) ? 1 : 0) + (idx > 10 && hi - lo > 40 && Math.random() < Math.min(0.15 + idx * 0.02, 0.6) ? 1 : 0);
  for (let k = 0; k < nRocks; k++) {
    const dir = Math.random() < 0.5 ? -1 : 1;
    w.rocks.push({
      x: Math.random() * W, y: randY(), r: 9 + Math.random() * 6, vx: dir * Math.min(55 + idx * 4 + Math.random() * 30, 210),
      rot: Math.random() * 6, spin: (Math.random() - 0.5) * 3, shape: rockShape(),
    });
  }
  if (Math.random() < 0.55) w.gems.push({ x: 40 + Math.random() * (W - 80), y: randY(), taken: false });
}

export function initWorld(): World {
  const planets: Planet[] = [newPlanet(null, 0)];
  const w: World = {
    planets, rocks: [], gems: [], sparks: [], trail: [],
    bx: 0, by: 0, vx: 0, vy: 0, mode: "orbit", cur: 0, ang: -Math.PI / 2, spin: 1, fly: 0,
    cam: 0, score: 0, reached: 0, gemCount: 0, time: 0, phase: "idle",
  };
  while (planets.length < 6) { planets.push(newPlanet(planets[planets.length - 1], planets.length)); populate(w, planets.length - 2); }
  w.cam = planets[0].y - H * 0.72;
  w.bx = planets[0].x; w.by = planets[0].y - planets[0].orbit;
  return w;
}

const angSpeed = (w: World) => 2.3 + Math.min(w.score * 0.045, 1.7);
const launchSpeed = (w: World) => Math.min(300 + w.score * 3, 430);

function burst(w: World, x: number, y: number, color: string, n: number, speed: number) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
    w.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.4, color });
  }
}

export function update(w: World, dt: number, onOver: () => void, onScore: () => void) {
  w.time += dt;
  for (const s of w.sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.96; s.vy *= 0.96; s.life -= dt; }
  w.sparks = w.sparks.filter((s) => s.life > 0);
  for (const r of w.rocks) {
    r.x += r.vx * dt; r.rot += r.spin * dt;
    if (r.x < -30) r.x = W + 30; else if (r.x > W + 30) r.x = -30;
  }
  if (w.phase !== "play") return;

  const over = () => { w.phase = "over"; burst(w, w.bx, w.by, "#fdba74", 28, 160); onOver(); };

  if (w.mode === "orbit") {
    const p = w.planets[w.cur];
    w.ang += w.spin * angSpeed(w) * dt;
    w.bx = p.x + Math.cos(w.ang) * p.orbit;
    w.by = p.y + Math.sin(w.ang) * p.orbit;
  } else {
    w.bx += w.vx * dt; w.by += w.vy * dt; w.fly += dt;
    for (let j = 0; j < w.planets.length; j++) {
      if (j === w.cur && w.fly < 0.6) continue;
      const p = w.planets[j];
      const dx = w.bx - p.x, dy = w.by - p.y;
      if (dx * dx + dy * dy <= p.orbit * p.orbit) {
        // 入ってきた向きのまま回り続ける
        w.spin = dx * w.vy - dy * w.vx > 0 ? 1 : -1;
        w.ang = Math.atan2(dy, dx);
        w.mode = "orbit"; w.cur = j;
        if (j > w.reached) { w.score += j - w.reached; w.reached = j; onScore(); burst(w, w.bx, w.by, `hsl(${p.hue} 90% 70%)`, 14, 90); }
        break;
      }
    }
    if (w.mode === "fly" && (w.bx < -12 || w.bx > W + 12 || w.by > w.cam + H + 20 || w.fly > 3.2)) { over(); return; }
  }

  w.trail.push({ x: w.bx, y: w.by });
  if (w.trail.length > 18) w.trail.shift();

  for (const r of w.rocks) {
    const dx = w.bx - r.x, dy = w.by - r.y, rr = r.r * 0.9 + 5;
    if (dx * dx + dy * dy < rr * rr) { over(); return; }
  }
  for (const g of w.gems) {
    if (g.taken) continue;
    const dx = w.bx - g.x, dy = w.by - g.y;
    if (dx * dx + dy * dy < 16 * 16) { g.taken = true; w.gemCount++; w.score++; onScore(); burst(w, g.x, g.y, "#fde047", 10, 70); }
  }

  // カメラ
  const focus = w.mode === "orbit" ? w.planets[w.cur].y : w.by;
  const target = Math.min(focus - H * 0.68, w.cam);
  w.cam += (target - w.cam) * Math.min(1, dt * 3);

  // 先の惑星を足し、後ろのものを捨てる
  while (w.planets[w.planets.length - 1].y > w.cam - H) {
    const last = w.planets[w.planets.length - 1];
    w.planets.push(newPlanet(last, w.planets.length));
    populate(w, w.planets.length - 2);
  }
  w.rocks = w.rocks.filter((r) => r.y < w.cam + H + 100);
  w.gems = w.gems.filter((g) => g.y < w.cam + H + 100);
}

export function launch(w: World) {
  if (w.phase !== "play" || w.mode !== "orbit") return;
  const s = launchSpeed(w);
  w.vx = -Math.sin(w.ang) * w.spin * s;
  w.vy = Math.cos(w.ang) * w.spin * s;
  w.mode = "fly"; w.fly = 0;
}

export function draw(ctx: CanvasRenderingContext2D, w: World) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0b1023"); g.addColorStop(1, "#1e1b3a");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (const s of BG_STARS) {
    const y = (((s.y - w.cam * s.d) % H) + H) % H;
    ctx.globalAlpha = 0.35 + s.d; ctx.fillStyle = "#e0e7ff";
    ctx.fillRect(s.x, y, s.s, s.s);
  }
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(0, -w.cam);

  // 惑星と軌道
  w.planets.forEach((p, i) => {
    if (p.y < w.cam - 80 || p.y > w.cam + H + 80) return;
    ctx.setLineDash([3, 6]);
    ctx.strokeStyle = i === w.cur && w.mode === "orbit" ? `hsla(${p.hue},90%,75%,0.7)` : "rgba(199,210,254,0.18)";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.orbit, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    const rg = ctx.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.1, p.x, p.y, p.r);
    rg.addColorStop(0, `hsl(${p.hue},85%,72%)`); rg.addColorStop(1, `hsl(${p.hue},60%,32%)`);
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    if (i <= w.reached && i > 0) { ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.font = "bold 11px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillText(String(i), p.x, p.y + 4); }
  });

  // 星
  for (const gm of w.gems) {
    if (gm.taken) continue;
    ctx.save(); ctx.translate(gm.x, gm.y); ctx.rotate(w.time * 1.5);
    ctx.fillStyle = "#fde047"; ctx.beginPath();
    for (let k = 0; k < 10; k++) { const rr = k % 2 ? 3.2 : 7.5, a = (k * Math.PI) / 5; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  // 隕石
  for (const r of w.rocks) {
    ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.rot);
    ctx.fillStyle = "#6b7280"; ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 1.5;
    ctx.beginPath();
    r.shape.forEach((m, k) => { const a = (k / r.shape.length) * Math.PI * 2; ctx.lineTo(Math.cos(a) * r.r * m, Math.sin(a) * r.r * m); });
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  // 狙いの補助線
  if (w.phase === "play" && w.mode === "orbit") {
    const dx = -Math.sin(w.ang) * w.spin, dy = Math.cos(w.ang) * w.spin;
    const lg = ctx.createLinearGradient(w.bx, w.by, w.bx + dx * 90, w.by + dy * 90);
    lg.addColorStop(0, "rgba(255,255,255,0.5)"); lg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.strokeStyle = lg; ctx.lineWidth = 2; ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.moveTo(w.bx, w.by); ctx.lineTo(w.bx + dx * 90, w.by + dy * 90); ctx.stroke(); ctx.setLineDash([]);
  }

  // 軌跡と玉
  if (w.phase !== "over") {
    w.trail.forEach((t, k) => {
      ctx.globalAlpha = (k / w.trail.length) * 0.5; ctx.fillStyle = "#fdba74";
      ctx.beginPath(); ctx.arc(t.x, t.y, 2 + (k / w.trail.length) * 3, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.shadowColor = "#fb923c"; ctx.shadowBlur = 14;
    ctx.fillStyle = "#fff7ed"; ctx.beginPath(); ctx.arc(w.bx, w.by, 6, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  for (const s of w.sparks) {
    ctx.globalAlpha = Math.max(0, s.life * 1.6); ctx.fillStyle = s.color;
    ctx.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

