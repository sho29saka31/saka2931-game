// セーブを Unity の「start」命令の文字列にする(Scripts/Sands/SandsGame.cs の StartGame と欄の番号が対応)。
import type { Play, Save } from "./engine";

/** セーブを Unity に渡す文字列にする(区切りは「|」。地形・ブロックの符号には「|」は出ない) */
export function packStart(sv: Save | null, play: Play): string {
  if (!sv) return `start|${play}|0`;
  const g = sv.guide;
  const stock = (s?: Record<string, number>) => Object.entries(s ?? {}).map(([k, v]) => `${k}:${v}`).join(",");
  const f: string[] = [];
  f[1] = sv.play ?? "survival";
  f[2] = "1";
  f[3] = (sv.found ?? []).join(",");
  f[4] = sv.terrain ?? "";
  f[6] = sv.pos ? `${sv.pos[0]},${sv.pos[1]}` : "";
  f[7] = stock(sv.stock as Record<string, number> | undefined);
  f[8] = sv.blocks ?? "";
  f[9] = (sv.chopped ?? []).join(",");
  f[10] = (sv.ups ?? []).join(",");
  f[11] = sv.hp != null ? String(sv.hp) : "";
  f[12] = sv.food != null ? String(sv.food) : "";
  f[13] = String(sv.world ?? 0);
  f[14] = sv.day != null ? String(sv.day) : "";
  f[15] = (sv.bar ?? []).map((b) => b ?? "").join(",");
  f[16] = g ? `${g.step},${g.walked},${g.looked},${g.planted}` : "";
  f[17] = g ? stock(g.got as Record<string, number>) : "";
  f[18] = sv.bed ? `${sv.bed[0]},${sv.bed[1]}` : "";
  f[19] = sv.crops ?? "";
  f[20] = String(sv.time ?? 0);
  f[21] = `${sv.up?.shovel ? 1 : 0},${sv.up?.bag ? 1 : 0}`;
  f[22] = g ? stock(g.placed as Record<string, number> | undefined) : "";
  for (let i = 0; i < f.length; i++) f[i] = f[i] ?? "";
  f[0] = "start";
  return f.join("|");
}
