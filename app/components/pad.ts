// ゲームパッド(Xbox / PlayStation 系の標準配置)を読む。three.js に依存しない。
export type Pad = {
  lx: number; ly: number; rx: number; ry: number; lt: number; rt: number;
  a: boolean; b: boolean; x: boolean; y: boolean; lb: boolean; rb: boolean; start: boolean;
  up: boolean; down: boolean; left: boolean; right: boolean;
};

const dz = (v: number, z = 0.14) => {
  const a = Math.abs(v);
  if (a < z) return 0;
  return Math.sign(v) * ((a - z) / (1 - z));
};

/** つながっている最初の標準ゲームパッドを読む。なければ null。 */
export function readPad(): Pad | null {
  if (typeof navigator === "undefined" || !navigator.getGamepads) return null;
  let pads: (Gamepad | null)[];
  try { pads = navigator.getGamepads(); } catch { return null; }
  const g = pads.find((p) => p && p.connected && p.axes.length >= 2);
  if (!g) return null;
  const b = (i: number) => !!g.buttons[i]?.pressed;
  const v = (i: number) => g.buttons[i]?.value ?? 0;
  return {
    lx: dz(g.axes[0] ?? 0), ly: dz(g.axes[1] ?? 0), rx: dz(g.axes[2] ?? 0), ry: dz(g.axes[3] ?? 0),
    lt: v(6), rt: v(7),
    a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), start: b(9),
    up: b(12), down: b(13), left: b(14), right: b(15),
  };
}

/** ボタンが押された瞬間だけ true を返すための記録。 */
export function edges() {
  const prev: Record<string, boolean> = {};
  return (name: string, now: boolean) => {
    const hit = now && !prev[name];
    prev[name] = now;
    return hit;
  };
}
