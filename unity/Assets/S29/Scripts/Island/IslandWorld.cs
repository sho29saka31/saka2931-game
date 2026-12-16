using System;
using System.Collections.Generic;

namespace S29.Island
{
    /// <summary>
    /// ひかりの島の地形・置き物・光のかけらの位置(app/island/world.ts をそのまま移したもの)。
    /// 光のかけらの番号と位置はセーブ(localStorage "island-save")とページのミニマップで使うので、
    /// JavaScript と同じ結果になるよう double で計算し、整数の扱いも JavaScript に合わせる。
    /// 座標は three.js 版と同じ(計算上の座標)。
    /// </summary>
    public static class IslandWorld
    {
        public const float SIZE = 560;
        public const int SEG = 200;
        public const float WATER = 0;
        public const float LIMIT = 300;

        // JavaScript の (a + b) | 0 と Math.imul と >>> を再現する
        static int ToInt32(double d)
        {
            double m = d % 4294967296.0;
            if (m < 0) m += 4294967296.0;
            return unchecked((int)(uint)m);
        }

        static double Hash(int x, int y)
        {
            int h = ToInt32((double)x * 374761393.0 + (double)y * 668265263.0);
            h = unchecked((h ^ (int)((uint)h >> 13)) * 1274126177);
            return (uint)(h ^ (int)((uint)h >> 16)) / 4294967296.0;
        }

        static double Smooth(double t) { return t * t * (3 - 2 * t); }

        static double VNoise(double x, double y)
        {
            double fx = Math.Floor(x), fy = Math.Floor(y);
            int xi = (int)fx, yi = (int)fy;
            double xf = Smooth(x - fx), yf = Smooth(y - fy);
            double a = Hash(xi, yi), b = Hash(xi + 1, yi), c = Hash(xi, yi + 1), d = Hash(xi + 1, yi + 1);
            return (a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf) * 2 - 1;
        }

        public static double Fbm(double x, double y, int oct = 5)
        {
            double s = 0, amp = 0.5, f = 1;
            for (int i = 0; i < oct; i++) { s += VNoise(x * f, y * f) * amp; f *= 2.03; amp *= 0.5; }
            return s;
        }

        static double Hyp(double x, double y) { return Math.Sqrt(x * x + y * y); }

        /// <summary>地形の高さ(式)。</summary>
        public static double HeightAt(double x, double z)
        {
            double warp = Fbm(x * 0.004 + 11, z * 0.004 - 7, 3) * 60;
            double d = Hyp(x + warp * 0.6, z - warp * 0.4) / 215;
            double mask = 1 - Smooth(Math.Min(1, Math.Max(0, (d - 0.55) / 0.5)));
            double e = Fbm(x / 150, z / 150) * 0.5 + 0.5;
            double h = Math.Pow(e, 1.7) * 38 * mask + 6 * mask - 14 * (1 - mask) - 1.5;
            double mx = x - 50, mz = z + 40;
            h += 46 * Math.Exp(-(mx * mx + mz * mz) / (2 * 62 * 62)) * mask;
            double ix = x - 232, iz = z - 120;
            h += 26 * Math.Exp(-(ix * ix + iz * iz) / (2 * 18 * 18));
            double vx = x + 70, vz = z - 70;
            double flat = Math.Exp(-(vx * vx + vz * vz) / (2 * 45 * 45));
            h = h * (1 - flat * 0.75) + 5 * flat * 0.75;
            return h;
        }

        /// <summary>地形メッシュと同じ格子の高さ。並びは [j * (SEG+1) + i](x = i、z = j)。</summary>
        public static float[] BuildHeights()
        {
            int n = SEG + 1;
            var a = new float[n * n];
            for (int j = 0; j < n; j++)
                for (int i = 0; i < n; i++)
                    a[j * n + i] = (float)HeightAt(-SIZE / 2.0 + ((double)i / SEG) * SIZE, -SIZE / 2.0 + ((double)j / SEG) * SIZE);
            return a;
        }

        /// <summary>格子の高さを、見た目の三角形と同じ分け方で補間する。</summary>
        public static float Sample(float[] h, double x, double z)
        {
            int n = SEG + 1;
            double fx = ((x + SIZE / 2.0) / SIZE) * SEG, fz = ((z + SIZE / 2.0) / SIZE) * SEG;
            if (fx < 0 || fz < 0 || fx >= SEG || fz >= SEG) return (float)HeightAt(x, z);
            int i = (int)Math.Floor(fx), j = (int)Math.Floor(fz);
            double u = fx - i, v = fz - j;
            double a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
            if (u + v <= 1) return (float)(a + (b - a) * u + (c - a) * v);
            return (float)(d + (c - d) * (1 - u) + (b - d) * (1 - v));
        }

        // ---- 置き物 ----
        public enum Kind { Lighthouse, Windmill, House, Pillar, Block, Pier, TreeBig }

        public class Landmark
        {
            public Kind kind;
            public float x, y, z;
            public float w, d, h, r, len, angle;
            public int color;
            public bool flat;
        }

        /// <summary>足場になる置き物。円柱(cyl)か回転なしの箱。</summary>
        public class Collider
        {
            public bool cyl;
            public float x, z, r, hw, hd, bottom, top;
        }

        public class Crystal
        {
            public int id;
            public double x, y, z;
            public string hint;
        }

        public class World
        {
            public readonly List<Landmark> landmarks = new List<Landmark>();
            public readonly List<Collider> colliders = new List<Collider>();
            public readonly List<Crystal> crystals = new List<Crystal>();
            public float spawnX, spawnY, spawnZ;
        }

        public static World Build()
        {
            var w = new World();
            Func<double, double, double> H = HeightAt;
            Action<double, double, double?, string> addCrystal = (x, z, y, hint) =>
            {
                double yy = (y.HasValue ? y.Value : Math.Max(H(x, z), WATER)) + 1.6;
                w.crystals.Add(new Crystal { id = w.crystals.Count, x = x, z = z, y = yy, hint = hint });
            };
            Action<double, double, double, double, double, double> block = (x, z, top, bw, bd, bh) =>
            {
                w.landmarks.Add(new Landmark { kind = Kind.Block, x = (float)x, z = (float)z, y = (float)(top - bh), w = (float)bw, h = (float)bh, d = (float)bd });
                w.colliders.Add(new Collider { cyl = false, x = (float)x, z = (float)z, hw = (float)(bw / 2), hd = (float)(bd / 2), bottom = (float)(top - bh), top = (float)top });
            };
            Action<double, double, double, double, int, double> spiral = (cx, cz, bse, radius, count, a0) =>
            {
                for (int i = 0; i < count; i++)
                {
                    double a = a0 + i * 0.62;
                    block(cx + Math.Cos(a) * radius, cz + Math.Sin(a) * radius, bse + 1.4 + i * 1.45, 2.2, 2.2, 0.6);
                }
            };

            // 村(家と風車)
            int[,] village = { { -90, 60, 7, 6, 0xd97757 }, { -62, 48, 6, 7, 0x6b8fd6 }, { -48, 78, 8, 6, 0xe2b04a }, { -80, 92, 6, 6, 0x7cb08a }, { -104, 84, 7, 5, 0xc57fb0 } };
            for (int k = 0; k < village.GetLength(0); k++)
            {
                double x = village[k, 0], z = village[k, 1], hw = village[k, 2], hd = village[k, 3];
                double y = H(x, z) - 0.3;
                w.landmarks.Add(new Landmark { kind = Kind.House, x = (float)x, z = (float)z, y = (float)y, w = (float)hw, d = (float)hd, color = village[k, 4], flat = village[k, 0] == -62 });
                w.colliders.Add(new Collider { cyl = false, x = (float)x, z = (float)z, hw = (float)(hw / 2), hd = (float)(hd / 2), bottom = (float)(y - 2), top = (float)(y + 4.3) });
            }
            double bh0 = H(-62, 48) - 0.3;
            block(-62 + 4.6, 48 + 1, bh0 + 1.3, 2, 2, 1.6);
            block(-62 + 4.6, 48 - 1.4, bh0 + 2.7, 2, 2, 3);
            addCrystal(-62, 48, bh0 + 4.3, "村の青い屋根の上");
            double wmx = -30, wmz = 100, wmy = H(wmx, wmz) - 0.5;
            w.landmarks.Add(new Landmark { kind = Kind.Windmill, x = (float)wmx, z = (float)wmz, y = (float)wmy });
            w.colliders.Add(new Collider { cyl = true, x = (float)wmx, z = (float)wmz, r = 3.4f, bottom = (float)(wmy - 2), top = (float)(wmy + 14) });
            spiral(wmx, wmz, wmy, 4.6, 9, 1.2);
            addCrystal(wmx, wmz, wmy + 14.2, "風車のてっぺん");

            // 灯台
            double lx = -150, lz = -150;
            for (int k = 0; k < 40 && H(lx, lz) < 3; k++) { lx *= 0.97; lz *= 0.97; }
            double ly = H(lx, lz) - 0.5;
            w.landmarks.Add(new Landmark { kind = Kind.Lighthouse, x = (float)lx, z = (float)lz, y = (float)ly });
            w.colliders.Add(new Collider { cyl = true, x = (float)lx, z = (float)lz, r = 3.2f, bottom = (float)(ly - 2), top = (float)(ly + 18) });
            spiral(lx, lz, ly, 4.6, 12, 0);
            addCrystal(lx, lz, ly + 18.2, "灯台のてっぺん");

            // 遺跡
            double rx = 90, rz = 40, ry = H(rx, rz);
            for (int i = 0; i < 10; i++)
            {
                double a = ((double)i / 10) * Math.PI * 2;
                double px = rx + Math.Cos(a) * 14, pz = rz + Math.Sin(a) * 14;
                double py = H(px, pz) - 0.5;
                double ph = i % 3 == 0 ? 3 : 6;
                w.landmarks.Add(new Landmark { kind = Kind.Pillar, x = (float)px, z = (float)pz, y = (float)py, h = (float)ph, r = 1.2f });
                w.colliders.Add(new Collider { cyl = true, x = (float)px, z = (float)pz, r = 1.2f, bottom = (float)py, top = (float)(py + ph) });
            }
            double[] steps = { 1.6, 3.2, 4.8, 6.4, 8.0, 9.6 };
            double bse0 = ry - 0.3;
            for (int i = 0; i < steps.Length; i++)
            {
                double px = rx + (i - 2.5) * 3.2, pz = rz + Math.Sin(i) * 1.5;
                double py = Math.Min(H(px, pz), bse0) - 1;
                double top = bse0 + steps[i];
                w.landmarks.Add(new Landmark { kind = Kind.Pillar, x = (float)px, z = (float)pz, y = (float)py, h = (float)(top - py), r = 1.0f });
                w.colliders.Add(new Collider { cyl = true, x = (float)px, z = (float)pz, r = 1.0f, bottom = (float)py, top = (float)top });
                if (i == steps.Length - 1) addCrystal(px, pz, top, "遺跡の一番高い柱の上");
            }
            addCrystal(rx, rz + 8, H(rx, rz + 8), "遺跡の石の輪の中");

            // 桟橋
            double pierX = -55, pierZ = 90;
            while (H(pierX, pierZ) > 0.6 && pierZ < 280) { pierX += 0.35; pierZ += 1; }
            pierX -= 0.35 * 4; pierZ -= 4;
            w.landmarks.Add(new Landmark { kind = Kind.Pier, x = (float)pierX, z = (float)pierZ, y = 1.1f, len = 40, angle = 0.35f });
            double ca = Math.Cos(0.35), sa = Math.Sin(0.35);
            for (int i = 0; i < 9; i++)
            {
                double t = i * 5;
                w.colliders.Add(new Collider { cyl = false, x = (float)(pierX + sa * t), z = (float)(pierZ + ca * t), hw = 2.4f, hd = 2.4f, bottom = -3, top = 1.1f });
            }
            addCrystal(pierX + sa * 40, pierZ + ca * 40, 1.1, "桟橋の先");

            // 大きな木
            double tx = -120, tz = -30;
            w.landmarks.Add(new Landmark { kind = Kind.TreeBig, x = (float)tx, z = (float)tz, y = (float)H(tx, tz) });
            w.colliders.Add(new Collider { cyl = true, x = (float)tx, z = (float)tz, r = 2.2f, bottom = (float)(H(tx, tz) - 1), top = (float)(H(tx, tz) + 14) });
            addCrystal(tx + 5, tz, null, "森の大きな木の根もと");

            // 決まった場所
            addCrystal(50, -40, H(50, -40) + 0.2, "島でいちばん高い山の頂上");
            addCrystal(232, 120, null, "東の小島");
            double bx = 100;
            while (H(bx, -55) > 1.8 && bx < 260) bx += 1;
            addCrystal(bx - 3, -55, null, "東の浜辺");

            // 残りは島じゅうに
            var rnd = new Lcg(9);
            string[] hints = { "草原", "森の中", "浜辺", "山の斜面", "丘の上", "岩場" };
            int guard = 0;
            while (w.crystals.Count < 30 && guard++ < 20000)
            {
                double x = (rnd.NextD() - 0.5) * 460, z = (rnd.NextD() - 0.5) * 460;
                double h = H(x, z);
                if (h < 0.8 || h > 70) continue;
                bool near = false;
                foreach (var c in w.crystals) if (Hyp(c.x - x, c.z - z) < 42) { near = true; break; }
                if (near) continue;
                if (Hyp(x - 50, z + 40) < 30) continue;
                int kind = h < 3 ? 2 : h > 30 ? 3 : (int)Math.Floor(rnd.NextD() * 6);
                addCrystal(x, z, null, hints[kind]);
            }

            w.spawnX = -70; w.spawnY = (float)(H(-70, 70) + 1); w.spawnZ = 70;
            return w;
        }
    }
}
