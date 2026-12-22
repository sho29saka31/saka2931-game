using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace S29.Sands
{
    // すなの大地に住むもの(夜のスナカゲ、ウサギ、ヤギ、集落の人)と畑の「動き」(app/sands/life.ts の移植)。
    // 見た目は SandsGame 側で作る。UnityEngine を使わない。
    public enum Kind { Shade, Hare, Goat, Villager }

    public class Creature
    {
        public Kind kind;
        public double x, y, z, yaw, hp, tx, tz, think, cool, hurtT, phase;
        /// <summary>吹き飛ばされる速さ</summary>
        public double kx, kz;
        /// <summary>村の人の番号</summary>
        public int vi;
        public bool dead, moved;
        /// <summary>見た目の上下(はね・ゆれ)</summary>
        public double bob;
        public int id;
    }

    public class Offer { public Stock give; public Stock get; public bool hint; }
    public class VillagerDef { public string name; public int robe, scarf; public Offer[] offers; }

    public struct LifeEvent
    {
        public string type; // attack / crumble / growl
        public double dmg, kx, kz, x, y, z;
    }

    public class LifeEnv
    {
        public Func<double, double, double> height;
        /// <summary>乗れる床(地面かブロック)</summary>
        public Func<double, double, double, double, double> floor;
        public Func<double, double, double, double, double, bool> wall;
        /// <summary>近くに明かりがあるか</summary>
        public Func<double, double, double, bool> lit;
    }

    public static class LifeDefs
    {
        public static double BodyR(Kind k) { switch (k) { case Kind.Shade: return 0.55; case Kind.Hare: return 0.35; case Kind.Goat: return 0.55; default: return 0.4; } }
        public static double BodyH(Kind k) { switch (k) { case Kind.Shade: return 1.9; case Kind.Hare: return 0.6; case Kind.Goat: return 1.2; default: return 1.85; } }
        public static string Name(Kind k) { switch (k) { case Kind.Shade: return "スナカゲ"; case Kind.Hare: return "砂ウサギ"; case Kind.Goat: return "岩ヤギ"; default: return "集落の人"; } }
        public static double MaxHp(Kind k) { switch (k) { case Kind.Shade: return 6; case Kind.Hare: return 2; case Kind.Goat: return 4; default: return 99; } }
        public static Stock Drops(Kind k)
        {
            switch (k)
            {
                case Kind.Shade: return Stock.Of("shadeSand", 1);
                case Kind.Hare: return Stock.Of("rawMeat", 1);
                case Kind.Goat: return Stock.Of("rawMeat", 2);
                default: return new Stock();
            }
        }
        static Offer O(Stock give, Stock get) { return new Offer { give = give, get = get }; }
        public static readonly VillagerDef[] Villagers =
        {
            new VillagerDef { name = "畑番のナジャ", robe = 0x3f7f6e, scarf = 0xe9d7a8, offers = new[] {
                O(Stock.Of("gold", 1), Stock.Of("seeds", 4)), O(Stock.Of("wheat", 4), Stock.Of("bread", 2)), O(Stock.Of("dates", 3), Stock.Of("seeds", 2)) } },
            new VillagerDef { name = "鍛冶のバドル", robe = 0x7a4a2e, scarf = 0x2d2d33, offers = new[] {
                O(Stock.Of("shadeSand", 2), Stock.Of("iron", 1)), O(Stock.Of("gold", 2), Stock.Of("iron", 2)), O(Stock.Of("stone", 2), Stock.Of("furnace", 1)) } },
            new VillagerDef { name = "料理番のサイラ", robe = 0xb5523b, scarf = 0xf2c94c, offers = new[] {
                O(Stock.Of("wood", 2), Stock.Of("cookedMeat", 2)), O(Stock.Of("crystal", 1), Stock.Of("bread", 3)), O(Stock.Of("rawMeat", 2), Stock.Of("cookedMeat", 2)) } },
            new VillagerDef { name = "星読みのオルム", robe = 0x34407a, scarf = 0xcfd8ff, offers = new[] {
                new Offer { give = Stock.Of("gold", 3), hint = true }, O(Stock.Of("crystal", 2), Stock.Of("lamp", 1)), O(Stock.Of("wood", 2), Stock.Of("torch", 4)) } },
        };
    }

    public class Life
    {
        public List<Creature> list = new List<Creature>();
        public LifeEnv env;
        double manageT;
        int nextId = 1;
        static readonly Random R = new Random();
        static double rnd() { return R.NextDouble(); }
        /// <summary>生き物が増えた・消えたときに SandsGame が見た目を作る・消す</summary>
        public Action<Creature> onSpawn, onRemove;

        public Life(LifeEnv env)
        {
            this.env = env;
            for (int i = 0; i < LifeDefs.Villagers.Length; i++)
            {
                double a = (double)i / LifeDefs.Villagers.Length * Math.PI * 2 + 0.4;
                Spawn(Kind.Villager, T.VillageX + Math.Cos(a) * 5, T.VillageZ + Math.Sin(a) * 5, i);
            }
        }
        public Creature Spawn(Kind kind, double x, double z, int vi = 0)
        {
            double y = env.floor(x, z, 999, LifeDefs.BodyR(kind) * 0.6);
            var c = new Creature { kind = kind, x = x, y = y, z = z, yaw = rnd() * Math.PI * 2, hp = LifeDefs.MaxHp(kind), tx = x, tz = z, think = rnd() * 2, cool = 1, phase = rnd() * 10, vi = vi, id = nextId++ };
            list.Add(c);
            if (onSpawn != null) onSpawn(c);
            return c;
        }
        public void Remove(Creature c)
        {
            c.dead = true;
            if (onRemove != null) onRemove(c);
            list.Remove(c);
        }
        public int Count(Kind kind) { int n = 0; foreach (var c in list) if (c.kind == kind) n++; return n; }
        public Creature Villager(int i) { return list.FirstOrDefault(c => c.kind == Kind.Villager && c.vi == i); }

        /// <summary>生き物を置ける場所か</summary>
        public bool OkSpot(Kind kind, double x, double z)
        {
            if (Math.Abs(x) > T.HALF - 8 || Math.Abs(z) > T.HALF - 8) return false;
            double h = env.height(x, z);
            if (h < T.WATER + 0.4 || T.MesaAt(x, z) != null) return false;
            double vd = Math.Sqrt((x - T.VillageX) * (x - T.VillageX) + (z - T.VillageZ) * (z - T.VillageZ));
            if (kind == Kind.Goat) return T.MountW(x, z) > 0.45;
            if (kind == Kind.Hare) return T.MountW(x, z) < 0.3 && vd > T.VillageR + 4;
            if (kind == Kind.Shade) return vd > T.VillageR + 10 && !env.lit(x, z, 11);
            return true;
        }

        /// <summary>主人公のまわりに、夜はスナカゲを、いつもはウサギとヤギを出す</summary>
        public void Manage(double dt, double px, double pz, double night, bool enemies)
        {
            manageT -= dt;
            if (manageT > 0) return;
            manageT = 1.2;
            foreach (var c in list.ToArray())
            {
                if (c.kind == Kind.Villager) continue;
                if (Math.Sqrt((c.x - px) * (c.x - px) + (c.z - pz) * (c.z - pz)) > (c.kind == Kind.Shade ? 75 : 100)) Remove(c);
            }
            Func<Kind, double, double, bool> tryAt = (kind, lo, hi) =>
            {
                for (int t = 0; t < 8; t++)
                {
                    double a = rnd() * Math.PI * 2, d = lo + rnd() * (hi - lo);
                    double x = px + Math.Cos(a) * d, z = pz + Math.Sin(a) * d;
                    if (OkSpot(kind, x, z)) { Spawn(kind, x, z); return true; }
                }
                return false;
            };
            if (Count(Kind.Hare) < 7) tryAt(Kind.Hare, 35, 70);
            if (Count(Kind.Goat) < 5 && Math.Sqrt((px - T.Mount.x) * (px - T.Mount.x) + (pz - T.Mount.z) * (pz - T.Mount.z)) < T.Mount.r + 60) tryAt(Kind.Goat, 30, 65);
            if (enemies && night > 0.55 && Count(Kind.Shade) < 3 && Math.Sqrt((px - T.VillageX) * (px - T.VillageX) + (pz - T.VillageZ) * (pz - T.VillageZ)) > T.VillageR + 6 && rnd() < 0.6) tryAt(Kind.Shade, 20, 38);
        }

        /// <summary>明け方にスナカゲは崩れて砂にかえる</summary>
        public void CrumbleAll(List<LifeEvent> ev)
        {
            foreach (var c in list.ToArray()) if (c.kind == Kind.Shade) { ev.Add(new LifeEvent { type = "crumble", x = c.x, y = c.y + 0.9, z = c.z }); Remove(c); }
        }

        /// <summary>1こまぶん動かす。主人公への攻撃などのできごとを返す</summary>
        public List<LifeEvent> Update(double dt, double px, double py, double pz, double night, bool enemies, bool safe, double clock)
        {
            var ev = new List<LifeEvent>();
            if (night < 0.15 || !enemies) { if (Count(Kind.Shade) > 0) CrumbleAll(ev); }
            foreach (var c in list)
            {
                double br = LifeDefs.BodyR(c.kind), bh = LifeDefs.BodyH(c.kind);
                c.think -= dt; c.cool -= dt; c.hurtT -= dt;
                double dx = px - c.x, dz = pz - c.z, dist = Math.Sqrt(dx * dx + dz * dz);
                double speed = 0, gx = c.tx - c.x, gz = c.tz - c.z;
                if (c.kind == Kind.Shade)
                {
                    if (dist < 45 && !safe)
                    {
                        gx = dx; gz = dz; speed = dist > 1.1 ? 3.4 : 0;
                        if (dist < 1.4 && Math.Abs(py - c.y) < 1.6 && c.cool <= 0)
                        {
                            c.cool = 1.4;
                            double dd = dist == 0 ? 1 : dist;
                            ev.Add(new LifeEvent { type = "attack", dmg = 1, kx = dx / dd, kz = dz / dd });
                        }
                        if (c.think <= 0) { c.think = 3 + rnd() * 4; if (dist < 18) ev.Add(new LifeEvent { type = "growl" }); }
                    }
                    else if (c.think <= 0)
                    {
                        c.think = 2 + rnd() * 3; c.tx = c.x + (rnd() - 0.5) * 10; c.tz = c.z + (rnd() - 0.5) * 10;
                        speed = 1.2;
                    }
                    else speed = Math.Sqrt(gx * gx + gz * gz) > 0.5 ? 1.2 : 0;
                }
                else if (c.kind == Kind.Villager)
                {
                    if (dist < 3.2) { speed = 0; c.yaw = Math.Atan2(dx, dz); }
                    else
                    {
                        if (c.think <= 0)
                        {
                            c.think = 3 + rnd() * 5;
                            double a = rnd() * Math.PI * 2, d = rnd() * (T.VillageR - 4);
                            c.tx = T.VillageX + Math.Cos(a) * d; c.tz = T.VillageZ + Math.Sin(a) * d;
                        }
                        speed = Math.Sqrt(gx * gx + gz * gz) > 0.4 ? 1.1 : 0;
                    }
                }
                else
                {
                    double scare = c.kind == Kind.Hare ? 7 : 5;
                    if (dist < scare || c.hurtT > 0) { gx = -dx; gz = -dz; speed = c.kind == Kind.Hare ? 6.2 : 4.2; c.think = 1; }
                    else
                    {
                        if (c.think <= 0) { c.think = 3 + rnd() * 5; c.tx = c.x + (rnd() - 0.5) * 16; c.tz = c.z + (rnd() - 0.5) * 16; }
                        speed = Math.Sqrt(gx * gx + gz * gz) > 0.5 ? (c.kind == Kind.Hare ? 1.6 : 1.1) : 0;
                    }
                }
                // 動く(ブロックの壁や水、登れない崖では止まって、行き先を変える)
                double mx = 0, mz = 0;
                if (speed > 0)
                {
                    double gl = Math.Sqrt(gx * gx + gz * gz); if (gl == 0) gl = 1;
                    mx = gx / gl * speed * dt; mz = gz / gl * speed * dt;
                    c.yaw = Math.Atan2(gx, gz);
                }
                mx += c.kx * dt; mz += c.kz * dt;
                c.kx *= Math.Max(0, 1 - dt * 6); c.kz *= Math.Max(0, 1 - dt * 6);
                var cc = c;
                Func<double, double, bool> tryMove = (nx, nz) =>
                {
                    if (Math.Abs(nx) > T.HALF - 4 || Math.Abs(nz) > T.HALF - 4) return false;
                    double g0 = env.floor(nx, nz, cc.y + 0.6, br * 0.6);
                    if (g0 > cc.y + 0.75) return false;
                    if (cc.kind != Kind.Shade && env.height(nx, nz) < T.WATER + 0.15) return false;
                    if (cc.kind == Kind.Shade && env.lit(nx, nz, 5.5)) return false;
                    if (env.wall(nx, nz, cc.y, br * 0.7, bh)) return false;
                    if (cc.kind == Kind.Villager && Math.Sqrt((nx - T.VillageX) * (nx - T.VillageX) + (nz - T.VillageZ) * (nz - T.VillageZ)) > T.VillageR - 1) return false;
                    return true;
                };
                bool moved = false;
                if (mx != 0 || mz != 0)
                {
                    if (tryMove(c.x + mx, c.z + mz)) { c.x += mx; c.z += mz; moved = true; }
                    else if (tryMove(c.x + mx, c.z)) { c.x += mx; moved = true; }
                    else if (tryMove(c.x, c.z + mz)) { c.z += mz; moved = true; }
                    if (!moved) { c.think = Math.Min(c.think, 0.2); c.tx = c.x + (rnd() - 0.5) * 12; c.tz = c.z + (rnd() - 0.5) * 12; }
                }
                double g = env.floor(c.x, c.z, c.y + 0.6, br * 0.6);
                c.y = g > c.y ? c.y + (g - c.y) * Math.Min(1, dt * 14) : Math.Max(g, c.y - dt * 9);
                c.phase += dt * (moved ? 6 + speed : 1.5);
                c.moved = moved;
                double bob = 0;
                if (c.kind == Kind.Hare) bob = moved ? Math.Abs(Math.Sin(c.phase * 1.4)) * 0.22 : 0;
                if (c.kind == Kind.Shade) bob = 0.12 + Math.Sin(clock * 2.3 + c.phase) * 0.08;
                if (c.kind == Kind.Villager) bob = moved ? Math.Abs(Math.Sin(c.phase)) * 0.04 : 0;
                c.bob = bob;
            }
            return ev;
        }

        /// <summary>たたく。倒れたら true</summary>
        public bool Hurt(Creature c, double dmg, double fromX, double fromZ)
        {
            if (c.kind == Kind.Villager) return false;
            c.hp -= dmg;
            c.hurtT = 0.35;
            double dx = c.x - fromX, dz = c.z - fromZ, d = Math.Sqrt(dx * dx + dz * dz); if (d == 0) d = 1;
            double k = c.kind == Kind.Shade ? 7 : 5;
            c.kx = dx / d * k; c.kz = dz / d * k;
            c.cool = Math.Max(c.cool, 0.6);
            if (c.hp > 0) return false;
            Remove(c);
            return true;
        }

        /// <summary>視線と当たる生き物(いちばん近いもの)。当たらなければ null</summary>
        public Creature Ray(double ox, double oy, double oz, double dx, double dy, double dz, double maxT, out double bestT)
        {
            Creature best = null; bestT = 0;
            foreach (var c in list)
            {
                double r = LifeDefs.BodyR(c.kind), h = LifeDefs.BodyH(c.kind);
                double cx = c.x - ox, cz = c.z - oz;
                double tc = cx * dx + cz * dz;
                if (tc < 0 || tc > maxT + 1) continue;
                foreach (double t in new[] { tc - r * 0.7, tc, tc + r * 0.7 })
                {
                    if (t < 0 || t > maxT) continue;
                    double x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
                    if ((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) > r * r || y < c.y - 0.1 || y > c.y + h) continue;
                    if (best == null || t < bestT) { best = c; bestT = t; }
                    break;
                }
            }
            return best;
        }
        public void Dispose() { foreach (var c in list.ToArray()) Remove(c); }
    }

    // ---- 畑 ----
    public class Crop { public double x, z, g; public bool wet; }

    public class Farm
    {
        public List<Crop> crops = new List<Crop>();
        public const double GROW_TIME = 240;
        public const int CAP = 256;
        public Crop Near(double x, double z, double r)
        {
            Crop best = null; double bd = r;
            foreach (var c in crops) { double d = Math.Sqrt((c.x - x) * (c.x - x) + (c.z - z) * (c.z - z)); if (d < bd) { bd = d; best = c; } }
            return best;
        }
        public Crop Plant(double x, double z, bool wet)
        {
            if (crops.Count >= CAP || Near(x, z, 0.7) != null) return null;
            var c = new Crop { x = x, z = z, g = 0, wet = wet };
            crops.Add(c);
            return c;
        }
        public void Take(Crop c) { crops.Remove(c); }
        public void Grow(double dt) { foreach (var c in crops) if (c.g < 1) c.g = Math.Min(1, c.g + dt / (c.wet ? GROW_TIME / 2 : GROW_TIME)); }
        static string F(double v, int d) { return v.ToString("F" + d, CultureInfo.InvariantCulture); }
        public string Encode() { return string.Join(";", crops.Select(c => F(c.x, 1) + "," + F(c.z, 1) + "," + F(c.g, 2) + "," + (c.wet ? 1 : 0))); }
        public void Decode(string s)
        {
            crops = new List<Crop>();
            foreach (var tok in s.Split(';'))
            {
                var p = tok.Split(',');
                if (p.Length != 4) continue;
                double a, b, g; int w;
                if (!double.TryParse(p[0], NumberStyles.Float, CultureInfo.InvariantCulture, out a) || !double.TryParse(p[1], NumberStyles.Float, CultureInfo.InvariantCulture, out b)
                    || !double.TryParse(p[2], NumberStyles.Float, CultureInfo.InvariantCulture, out g) || !int.TryParse(p[3], out w)) continue;
                crops.Add(new Crop { x = a, z = b, g = Math.Max(0, Math.Min(1, g)), wet = w == 1 });
            }
        }
        /// <summary>畑に向いた土(粘土と岩には植えられない)</summary>
        public static bool Farmable(int mat) { return mat <= 2; }
    }
}
