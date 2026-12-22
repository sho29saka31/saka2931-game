using System;
using System.Collections.Generic;

namespace S29.Sands
{
    // はじめから建っているもの(風の集落の家、地下道の天井と宝箱と水晶)と、お宝の置き場所
    // (app/sands/world.ts と treasures.ts の移植)。UnityEngine を使わない。
    public struct Placed { public int t, ix, iz, yq; }

    public static class World
    {
        /// <summary>保存に入れる、はじめから建っているものの版(増えたら上げる)</summary>
        public const int Version = 1;
        static int B(string it) { return Items.BlockOf(it); }

        /// <summary>家(左下の角 ix, iz、ドアの向き 0:北 1:東 2:南 3:西)</summary>
        static void House(List<Placed> o, int ix, int iz, int door, string wall, int size = 5)
        {
            int y0 = (int)T.Round(T.VillageY * 4) - 1;
            int last = size - 1, mid = size / 2;
            Func<int, int, bool> isDoor = (a, b) =>
                (door == 0 && b == 0 && a == mid) || (door == 2 && b == last && a == mid) ||
                (door == 3 && a == 0 && b == mid) || (door == 1 && a == last && b == mid);
            Func<int, int, bool> isWindow = (a, b) =>
                !isDoor(a, b) && ((a == mid && (b == 0 || b == last)) || (b == mid && (a == 0 || a == last)));
            for (int a = 0; a < size; a++) for (int b = 0; b < size; b++)
            {
                bool edge = a == 0 || b == 0 || a == last || b == last;
                if (edge)
                {
                    for (int l = 0; l < 3; l++)
                    {
                        if (isDoor(a, b) && l < 2) continue;
                        int t = l == 1 && isWindow(a, b) ? B("glass") : (a == 0 || a == last) && (b == 0 || b == last) ? B("plank") : B(wall);
                        o.Add(new Placed { t = t, ix = ix + a, iz = iz + b, yq = y0 + l * 4 });
                    }
                }
                o.Add(new Placed { t = B("plank"), ix = ix + a, iz = iz + b, yq = y0 + 12 });
                if (a > 0 && b > 0 && a < last && b < last) o.Add(new Placed { t = B("plank"), ix = ix + a, iz = iz + b, yq = y0 + 16 });
            }
            // 中の明かりと寝床
            o.Add(new Placed { t = B("lamp"), ix = ix + 1, iz = iz + 1, yq = y0 + 1 });
            o.Add(new Placed { t = B("bed"), ix = ix + last - 1, iz = iz + last - 1, yq = y0 + 1 });
        }

        /// <summary>集落の家・井戸・たいまつ</summary>
        static void Village(List<Placed> o)
        {
            int cx = (int)T.Round(T.VillageX), cz = (int)T.Round(T.VillageZ);
            House(o, cx - 11, cz - 11, 2, "sandstone");
            House(o, cx + 6, cz - 11, 2, "brick");
            House(o, cx - 11, cz + 6, 0, "brick");
            House(o, cx + 6, cz + 6, 0, "sandstone", 6);
            // 井戸(まわりを石で囲む)
            int y0 = (int)T.Round(T.VillageY * 4) - 1;
            for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++)
            {
                if (a == 0 && b == 0) continue;
                o.Add(new Placed { t = B("stoneblock"), ix = cx + a, iz = cz + b, yq = y0 });
            }
            // 道の目じるしのたいまつ
            int[][] torches = { new[] { -4, -4 }, new[] { 4, -4 }, new[] { -4, 4 }, new[] { 4, 4 }, new[] { 0, -9 }, new[] { 0, 9 } };
            foreach (var p in torches) o.Add(new Placed { t = B("torch"), ix = cx + p[0], iz = cz + p[1], yq = y0 + 1 });
            // 共同の炉
            o.Add(new Placed { t = B("furnace"), ix = cx + 3, iz = cz, yq = y0 + 1 });
        }

        /// <summary>地下道の天井(もとの地表の高さ)と、中の宝箱・水晶</summary>
        static void Tunnels(List<Placed> o)
        {
            var seen = new HashSet<string>();
            for (int ti = 0; ti < T.Tunnels.Length; ti++)
            {
                var t = T.Tunnels[ti];
                double minx = double.PositiveInfinity, maxx = double.NegativeInfinity, minz = double.PositiveInfinity, maxz = double.NegativeInfinity;
                foreach (var p in t.pts) { minx = Math.Min(minx, p[0]); maxx = Math.Max(maxx, p[0]); minz = Math.Min(minz, p[1]); maxz = Math.Max(maxz, p[1]); }
                double m = t.w; foreach (var r in t.rooms) m = Math.Max(m, r[1]); m += 2;
                double[][] offs = { new[] { 0.0, 0.0 }, new[] { -0.45, -0.45 }, new[] { 0.45, -0.45 }, new[] { -0.45, 0.45 }, new[] { 0.45, 0.45 } };
                for (int ix = (int)Math.Floor(minx - m); ix <= (int)Math.Ceiling(maxx + m); ix++)
                {
                    for (int iz = (int)Math.Floor(minz - m); iz <= (int)Math.Ceiling(maxz + m); iz++)
                    {
                        double cx = ix + 0.5, cz = iz + 0.5;
                        var p = T.TunnelAt(t, cx, cz);
                        if (p.s < T.RAMP - 0.8) continue;
                        double dep = 0;
                        foreach (var off in offs) dep = Math.Max(dep, T.TunnelDepth(cx + off[0], cz + off[1]));
                        if (dep < 0.4) continue;
                        string key = ix + "," + iz;
                        if (seen.Contains(key)) continue;
                        seen.Add(key);
                        int top = (int)T.Round(T.SurfaceHeight(cx, cz) * 4);
                        o.Add(new Placed { t = B("ruin"), ix = ix, iz = iz, yq = top - 4 });
                    }
                }
                // 宝箱は広間に、水晶は道ぞいの壁ぎわに
                var last = t.pts[t.pts.Length - 1];
                double len = T.TunnelAt(t, last[0], last[1]).len;
                foreach (var r in t.rooms)
                {
                    double s = Math.Min(r[0], len - 1.5);
                    var pt = T.PointAt(t, s);
                    o.Add(new Placed { t = B("chest"), ix = (int)Math.Floor(pt[0]), iz = (int)Math.Floor(pt[1]), yq = (int)T.Round(T.BaseHeight(pt[0], pt[1]) * 4) });
                }
                int side = ti;
                for (double s = T.RAMP + 6; s < len - 2; s += 9, side++)
                {
                    var a = T.PointAt(t, s); var b = T.PointAt(t, s + 0.5);
                    double dx = b[0] - a[0], dz = b[1] - a[1], L = Math.Sqrt(dx * dx + dz * dz); if (L == 0) L = 1;
                    double sg = side % 2 != 0 ? 1 : -1;
                    double x = a[0] + (-dz / L) * (t.w - 0.7) * sg, z = a[1] + (dx / L) * (t.w - 0.7) * sg;
                    o.Add(new Placed { t = B("crystalc"), ix = (int)Math.Floor(x), iz = (int)Math.Floor(z), yq = (int)T.Round(T.BaseHeight(x, z) * 4) });
                }
            }
        }

        /// <summary>はじめから建っているもの全部</summary>
        public static List<Placed> WorldBlocks()
        {
            var o = new List<Placed>();
            Village(o);
            Tunnels(o);
            return o;
        }

        /// <summary>宝箱の中身(場所で決まる)</summary>
        public static Stock ChestLoot(int ix, int iz)
        {
            long a = unchecked((int)((long)ix * 73856093)), b = unchecked((int)((long)iz * 19349663));
            long r = Math.Abs((int)(a ^ b)) % 4;
            var s = Stock.Of("gold", 3, "crystal", 2, "seeds", 4, "dates", 3);
            if (r == 0) s["iron"] = 4;
            else if (r == 1) s["gold"] = 6;
            else if (r == 2) { s["crystal"] = 4; s["bread"] = 2; }
            else { s["iron"] = 2; s["cookedMeat"] = 3; }
            return s;
        }
    }

    /// <summary>three.js 版と同じ並びになる乱数(線形合同法)。</summary>
    public class Rng
    {
        uint s;
        public Rng(uint seed) { s = seed; }
        public double NextD() { s = (uint)((ulong)s * 1664525UL + 1013904223UL); return s / 4294967296.0; }
    }

    // ---- 砂の下に埋まっているお宝。置き場所は毎回同じ(種から決める) ----
    public class TreasureDef
    {
        public string name, kind; public int color, tier;
        public TreasureDef(string n, string k, int c, int t) { name = n; kind = k; color = c; tier = t; }
    }
    public class Treasure
    {
        public TreasureDef def; public int id; public double x, y, z, depth;
        public string name { get { return def.name; } }
    }

    public static class Treasures
    {
        /// <summary>tier 0 は浅い(砂の中)、1 は土の中、2 は深い粘土の中</summary>
        public static readonly TreasureDef[] Defs =
        {
            new TreasureDef("ガラスの小びん", "bottle", 0x7fd6c9, 0),
            new TreasureDef("古い銅貨", "coin", 0xc07a45, 0),
            new TreasureDef("さびた鍵", "key", 0x8a6a52, 0),
            new TreasureDef("貝の化石", "shell", 0xe7dcc6, 0),
            new TreasureDef("青いビーズの首かざり", "ring", 0x3f7fd0, 0),
            new TreasureDef("土器のかけら", "urn", 0xb4683e, 0),
            new TreasureDef("銀の指輪", "ring", 0xdfe6ee, 0),
            new TreasureDef("方位磁針", "coin", 0xb8a070, 0),
            new TreasureDef("金の腕輪", "ring", 0xf2c14e, 1),
            new TreasureDef("恐竜の歯", "bone", 0xeee2c8, 1),
            new TreasureDef("素焼きのつぼ", "urn", 0xc4733f, 1),
            new TreasureDef("石のお面", "mask", 0x9a948a, 1),
            new TreasureDef("琥珀", "gem", 0xe89a2c, 1),
            new TreasureDef("ラピスラズリ", "gem", 0x2f4fb8, 1),
            new TreasureDef("古代のさいころ", "box", 0xe9e2cf, 1),
            new TreasureDef("ブロンズの鈴", "orb", 0xb88a3c, 1),
            new TreasureDef("アンモナイト", "shell", 0xa88c6a, 1),
            new TreasureDef("古い地図の筒", "tube", 0x7a4a2a, 1),
            new TreasureDef("王さまの金貨", "coin", 0xffd34d, 2),
            new TreasureDef("水晶の玉", "orb", 0xd8f4ff, 2),
            new TreasureDef("星のかけら(隕石)", "gem", 0x5a4f6a, 2),
            new TreasureDef("黄金のさかずき", "cup", 0xffc83d, 2),
            new TreasureDef("恐竜の頭の骨", "bone", 0xddd0b0, 2),
            new TreasureDef("太陽の王冠", "crown", 0xffd760, 2),
        };

        /// <summary>お宝を地形に合わせて埋める</summary>
        public static List<Treasure> Place(Terrain t)
        {
            var r = new Rng(20261211u);
            var outl = new List<Treasure>();
            double lim = T.HALF - 10;
            for (int id = 0; id < Defs.Length; id++)
            {
                var d = Defs[id];
                for (int tries = 0; tries < 4000; tries++)
                {
                    double x, z;
                    if (id < 2)
                    {
                        // 最初の2つはキャンプのすぐ近く(遊び方を覚えるため)
                        double a = r.NextD() * Math.PI * 2, dist = 9 + r.NextD() * 9;
                        x = T.Spawn[0] + Math.Cos(a) * dist; z = T.Spawn[1] + Math.Sin(a) * dist;
                    }
                    else
                    {
                        x = (r.NextD() * 2 - 1) * lim; z = (r.NextD() * 2 - 1) * lim;
                    }
                    if (T.MesaAt(x, z) != null || T.Hypot(x - T.Spawn[0], z - T.Spawn[1]) < 7) continue;
                    if (T.Hypot(x - T.Oasis.x, z - T.Oasis.z) < T.Oasis.r * 0.75) continue;
                    int k = t.Idx(x, z);
                    double h0 = t.h0[k], room = h0 - t.rock[k];
                    if (h0 < T.WATER + 1.5) continue;
                    double sd = t.sandD[k], dd = t.dirtD[k];
                    double lo = d.tier == 0 ? 0.45 : d.tier == 1 ? sd + 0.15 : sd + dd + 0.2;
                    double hi = d.tier == 0 ? Math.Min(1.2, sd - 0.1) : d.tier == 1 ? sd + dd - 0.1 : Math.Min(room - 0.45, lo + 1.3);
                    if (hi < lo || hi > room - 0.4) continue;
                    bool near = false;
                    double minD = id < 2 ? 6 : 16;
                    foreach (var o in outl) if (T.Hypot(o.x - x, o.z - z) < minD) { near = true; break; }
                    if (near) continue;
                    double depth = lo + r.NextD() * (hi - lo);
                    outl.Add(new Treasure { def = d, id = id, x = x, z = z, depth = depth, y = h0 - depth });
                    break;
                }
            }
            return outl;
        }
    }
}
