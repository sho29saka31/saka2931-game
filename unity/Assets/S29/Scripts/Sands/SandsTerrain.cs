using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace S29.Sands
{
    // すなの大地の地形と、土が崩れて流れる計算(app/sands/terrain.ts の移植)。
    // UnityEngine を使わない(単体で動かして three.js 版と数値を突き合わせられる)。
    //
    // 地面は 0.5m ごとの高さの格子。セルごとに次を持つ。
    //   h    いまの地表の高さ
    //   L    上に乗っている「崩れた土(ばらばらの土)」の厚み
    //   h0   もとの地表の高さ(地層の深さはここから測る)
    //   rock 岩盤の高さ(ここより下は掘れない)
    //   bed  これより下はかたすぎて掘れない
    public static class T
    {
        public const double CELL = 0.5;
        public const int N = 768;
        public const double SIZE = N * CELL;
        public const double HALF = SIZE / 2;
        /// <summary>地下水とオアシスの水面の高さ</summary>
        public const double WATER = 1;
        public const int TILE = 16;
        public const int NT = N / TILE;

        public const int LOOSE = 0, SAND = 1, DIRT = 2, CLAY = 3, ROCK = 4;
        public static readonly string[] MatName = { "崩れた土", "砂", "土", "粘土", "岩" };
        /// <summary>隣のセル(0.5m)との高さの差がこれを超えると崩れる</summary>
        static readonly double[] TALUS = { 0.31, 0.31, 0.5, 0.94, double.PositiveInfinity };
        /// <summary>掘りやすさ(岩はツルハシでゆっくり)</summary>
        public static readonly double[] HARD = { 1.15, 1, 0.7, 0.42, 0.22 };

        public static readonly double[] Spawn = { 8, 28 };
        public static readonly Zone Oasis = new Zone(-88, 46, 28);
        public static readonly Zone Mount = new Zone(112, -104, 78);
        public static readonly Zone Canyon = new Zone(92, 118, 70);

        public class Zone { public double x, z, r; public Zone(double x, double z, double r) { this.x = x; this.z = z; this.r = r; } }
        public class Mesa { public double x, z, r, hgt; public string name; public Mesa(double x, double z, double r, double hgt, string name) { this.x = x; this.z = z; this.r = r; this.hgt = hgt; this.name = name; } }
        public static readonly Mesa[] Mesas =
        {
            new Mesa(52, -38, 16, 8, "太陽の台地"),
            new Mesa(-34, -58, 11, 6, "風の台地"),
            new Mesa(40, 70, 10, 7, "月の台地"),
            new Mesa(-120, -120, 14, 9, "星の台地"),
            new Mesa(-40, 150, 12, 7, "砂時計の台地"),
        };
        /// <summary>風の集落(平らにならしてあり、家が建っている)</summary>
        public static readonly double VillageX = -58, VillageZ = 14, VillageR = 15, VillageY = 3.8;

        /// <summary>砂の下の古い地下道。pts の順に掘り進み、rooms は広間(道のりの位置 s と半径)。</summary>
        public class Tunnel
        {
            public string name; public double[][] pts; public double w; public double[][] rooms; // rooms[i] = { s, r }
        }
        public static readonly Tunnel[] Tunnels =
        {
            new Tunnel { name = "砂の下の古道", pts = new[] { new double[] { -26, 12 }, new double[] { -36, 0 }, new double[] { -50, -6 }, new double[] { -60, -18 }, new double[] { -72, -24 } }, w = 1.6, rooms = new[] { new double[] { 30, 3.6 }, new double[] { 999, 4.2 } } },
            new Tunnel { name = "赤い谷の地下道", pts = new[] { new double[] { 58, 92 }, new double[] { 72, 106 }, new double[] { 88, 102 }, new double[] { 102, 114 }, new double[] { 108, 132 } }, w = 1.6, rooms = new[] { new double[] { 26, 3.4 }, new double[] { 999, 4.4 } } },
        };
        /// <summary>地下道の天井より上の、入り口のスロープの長さ</summary>
        public const double RAMP = 7;
        /// <summary>地下道の深さ(天井の上面=もとの地表から床まで)</summary>
        public const double TUNNEL_DEPTH = 3.5;

        static double TunnelLen(Tunnel t)
        {
            double L = 0;
            for (int i = 1; i < t.pts.Length; i++) L += Hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1]);
            return L;
        }

        public static double Hypot(double a, double b) { return Math.Sqrt(a * a + b * b); }
        /// <summary>JavaScript の Math.round(0.5 は上へ丸める)</summary>
        public static double Round(double v) { return Math.Floor(v + 0.5); }
        static double Clamp01(double v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

        public struct TunnelPos { public double d, s, len; }
        /// <summary>地下道のどこにいるか: 道の中心からの距離 d と、入り口からの道のり s</summary>
        public static TunnelPos TunnelAt(Tunnel t, double x, double z)
        {
            double best = double.PositiveInfinity, bs = 0, acc = 0;
            for (int i = 1; i < t.pts.Length; i++)
            {
                double ax = t.pts[i - 1][0], az = t.pts[i - 1][1], bx = t.pts[i][0], bz = t.pts[i][1];
                double dx = bx - ax, dz = bz - az, L = Hypot(dx, dz);
                double u = Math.Max(0, Math.Min(1, ((x - ax) * dx + (z - az) * dz) / (L * L)));
                double d = Hypot(x - (ax + dx * u), z - (az + dz * u));
                if (d < best) { best = d; bs = acc + u * L; }
                acc += L;
            }
            return new TunnelPos { d = best, s = bs, len = acc };
        }

        class Box { public double x0, x1, z0, z1, len; }
        static Box[] tbox;
        static float[][] floors;
        static Box[] Boxes()
        {
            if (tbox != null) return tbox;
            var r = new Box[Tunnels.Length];
            for (int i = 0; i < Tunnels.Length; i++)
            {
                var t = Tunnels[i];
                double minx = double.PositiveInfinity, maxx = double.NegativeInfinity, minz = double.PositiveInfinity, maxz = double.NegativeInfinity;
                foreach (var p in t.pts) { minx = Math.Min(minx, p[0]); maxx = Math.Max(maxx, p[0]); minz = Math.Min(minz, p[1]); maxz = Math.Max(maxz, p[1]); }
                double m = t.w; foreach (var rm in t.rooms) m = Math.Max(m, rm[1]); m += 2;
                r[i] = new Box { x0 = minx - m, x1 = maxx + m, z0 = minz - m, z1 = maxz + m, len = TunnelLen(t) };
            }
            tbox = r;
            return r;
        }

        /// <summary>地下道の床の高さ(道のり 0.5m ごと)。坂は 0.7 までにならす</summary>
        static double FloorAlong(int ti, double s)
        {
            if (floors == null)
            {
                var bx = Boxes();
                floors = new float[Tunnels.Length][];
                for (int i = 0; i < Tunnels.Length; i++)
                {
                    int n = (int)Math.Ceiling(bx[i].len / 0.5) + 1;
                    var f = new float[n];
                    for (int k = 0; k < n; k++)
                    {
                        var p = PointAt(Tunnels[i], k * 0.5);
                        f[k] = (float)(SurfaceHeight(p[0], p[1]) - TUNNEL_DEPTH * Smoothstep(0, RAMP, k * 0.5));
                    }
                    for (int k = 1; k < n; k++) f[k] = (float)Math.Min(f[k], f[k - 1] + 0.35);
                    for (int k = n - 2; k >= 0; k--) f[k] = (float)Math.Min(f[k], f[k + 1] + 0.35);
                    floors[i] = f;
                }
            }
            var ff = floors[ti];
            double u = Math.Max(0, Math.Min(ff.Length - 1.001, s / 0.5));
            int kk = (int)Math.Floor(u);
            return ff[kk] + (ff[kk + 1] - ff[kk]) * (u - kk);
        }

        /// <summary>道のり s の地点</summary>
        public static double[] PointAt(Tunnel t, double s)
        {
            for (int i = 1; i < t.pts.Length; i++)
            {
                double ax = t.pts[i - 1][0], az = t.pts[i - 1][1], bx = t.pts[i][0], bz = t.pts[i][1];
                double L = Hypot(bx - ax, bz - az);
                if (s <= L || i == t.pts.Length - 1)
                {
                    double u = Math.Max(0, Math.Min(1, s / L));
                    return new[] { ax + (bx - ax) * u, az + (bz - az) * u };
                }
                s -= L;
            }
            return t.pts[0];
        }

        public static double TunnelDepth(double x, double z)
        {
            double dep = 0;
            var boxes = Boxes();
            for (int ti = 0; ti < Tunnels.Length; ti++)
            {
                var t = Tunnels[ti]; var bx = boxes[ti];
                if (x < bx.x0 || x > bx.x1 || z < bx.z0 || z > bx.z1) continue;
                var p = TunnelAt(t, x, z);
                double w = t.w;
                foreach (var r in t.rooms)
                {
                    double rs = Math.Min(r[0], bx.len);
                    double k = Smoothstep(r[1] + 3, 0, Math.Abs(p.s - rs));
                    w = Math.Max(w, t.w + (r[1] - t.w) * k);
                }
                if (p.d > w + 0.6) continue;
                double fl = FloorAlong(ti, p.s);
                dep = Math.Max(dep, Math.Max(0, SurfaceHeight(x, z) - fl) * Smoothstep(w + 0.6, w, p.d));
            }
            return dep;
        }

        public class Region { public double x, z; public string name; }
        public static readonly List<Region> Regions = MakeRegions();
        static List<Region> MakeRegions()
        {
            var l = new List<Region> { new Region { x = VillageX, z = VillageZ, name = "風の集落" } };
            foreach (var t in Tunnels) l.Add(new Region { x = t.pts[0][0], z = t.pts[0][1], name = t.name + "の入り口" });
            l.Add(new Region { x = Oasis.x, z = Oasis.z, name = "みどりのオアシス" });
            l.Add(new Region { x = Mount.x, z = Mount.z, name = "けわしい岩山" });
            l.Add(new Region { x = Canyon.x, z = Canyon.z, name = "赤い谷" });
            foreach (var m in Mesas) l.Add(new Region { x = m.x, z = m.z, name = m.name });
            return l;
        }

        // ---- ノイズ ----
        static double Hash(int i, int j)
        {
            int h = unchecked(i * 374761393 + j * 668265263);
            h = unchecked((h ^ (int)((uint)h >> 13)) * 1274126177);
            return (uint)(h ^ (int)((uint)h >> 16)) / 4294967296.0;
        }
        static double Sstep(double t) { return t * t * (3 - 2 * t); }
        public static double Smoothstep(double a, double b, double x) { return Sstep(Math.Max(0, Math.Min(1, (x - a) / (b - a)))); }
        static double Vnoise(double x, double z)
        {
            double fi = Math.Floor(x), fj = Math.Floor(z);
            int i = (int)fi, j = (int)fj;
            double fx = Sstep(x - fi), fz = Sstep(z - fj);
            double a = Hash(i, j), b = Hash(i + 1, j), c = Hash(i, j + 1), d = Hash(i + 1, j + 1);
            return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
        }
        public static double Fbm(double x, double z, int oct = 4)
        {
            double s = 0, a = 0.5, f = 1, n = 0;
            for (int o = 0; o < oct; o++) { s += Vnoise(x * f, z * f) * a; n += a; a *= 0.5; f *= 2.03; }
            return s / n;
        }

        /// <summary>砂丘の形(0〜1)と高さ。風上はゆるく、風下は急。</summary>
        public static void Dune(double x, double z, out double prof, out double amp)
        {
            const double a = 0.6;
            double ca = Math.Cos(a), sa = Math.Sin(a);
            double u = x * ca + z * sa, v = -x * sa + z * ca;
            double warp = (Fbm(v * 0.012, 1.3, 3) - 0.5) * 40 + (Fbm(x * 0.02, z * 0.02, 2) - 0.5) * 8;
            const double wl = 26;
            double p = ((u + warp) / wl) % 1;
            if (p < 0) p += 1;
            prof = p < 0.6 ? Sstep(p / 0.6) : Sstep(1 - (p - 0.6) / 0.4);
            amp = 1 + Fbm(v * 0.02 + 9, u * 0.005, 2) * 2.5;
        }

        /// <summary>岩山の強さ(0〜1)</summary>
        public static double MountW(double x, double z)
        {
            double d = Hypot(x - Mount.x, z - Mount.z) + (Fbm(x * 0.02, z * 0.02 + 40, 2) - 0.5) * 40;
            return Smoothstep(Mount.r, Mount.r * 0.45, d);
        }
        /// <summary>赤い谷の強さ(0〜1)</summary>
        public static double CanyonW(double x, double z)
        {
            double d = Hypot(x - Canyon.x, z - Canyon.z) + (Fbm(x * 0.02 + 70, z * 0.02, 2) - 0.5) * 36;
            return Smoothstep(Canyon.r, Canyon.r * 0.5, d);
        }
        /// <summary>草の生え具合(0〜1)</summary>
        public static double GreenAt(double x, double z)
        {
            double od = Hypot(x - Oasis.x, z - Oasis.z) + (Fbm(x * 0.05, z * 0.05 + 3, 2) - 0.5) * 30;
            return Smoothstep(Oasis.r * 2.4, Oasis.r * 1.1, od);
        }
        static double Ridge(double x, double z)
        {
            double s = 0, a = 0.5, f = 1;
            for (int o = 0; o < 4; o++) { double q = 1 - Math.Abs(Vnoise(x * f, z * f) * 2 - 1); s += q * q * a; a *= 0.5; f *= 2.1; }
            return s;
        }

        /// <summary>世界のどこでも使える地形の高さ(遠くの景色にも使う)。</summary>
        public static double BaseHeight(double x, double z) { return SurfaceHeight(x, z) - TunnelDepth(x, z); }

        /// <summary>地下道を掘る前の地表</summary>
        public static double SurfaceHeight(double x, double z)
        {
            double mt = MountW(x, z), cn = CanyonW(x, z);
            double h = 6 + Fbm(x * 0.008 + 3, z * 0.008 - 7, 4) * 9;
            double prof, amp; Dune(x, z, out prof, out amp);
            h += prof * amp * (1 - mt * 0.85) * (1 - cn * 0.7);
            // 岩山: とがった尾根
            h += mt * (4 + Ridge(x * 0.018, z * 0.018) * 30);
            // 赤い谷: 台地を川の跡がけずる
            if (cn > 0)
            {
                double v = Math.Abs(Fbm(x * 0.011 + 5, z * 0.011 - 2, 3) - 0.5);
                h += cn * (4 - Smoothstep(0.07, 0.015, v) * 9);
            }
            double od = Hypot(x - Oasis.x, z - Oasis.z);
            h += (3.5 - h) * Smoothstep(Oasis.r * 2.2, Oasis.r * 0.9, od);
            h -= Smoothstep(Oasis.r, 0, od) * 5.5;
            foreach (var m in Mesas)
            {
                double k = Smoothstep(m.r + 3, m.r, Hypot(x - m.x, z - m.z));
                h += k * m.hgt;
            }
            h += (VillageY - h) * Smoothstep(VillageR + 12, VillageR, Hypot(x - VillageX, z - VillageZ));
            return h;
        }

        // ---- 鉱石 ----
        static double Hash3(int i, int j, int k)
        {
            int h = unchecked(i * 374761393 + j * 668265263 + k * 2147483647);
            h = unchecked((h ^ (int)((uint)h >> 13)) * 1274126177);
            return (uint)(h ^ (int)((uint)h >> 16)) / 4294967296.0;
        }
        static double Vnoise3(double x, double y, double z)
        {
            double fi = Math.Floor(x), fj = Math.Floor(y), fk = Math.Floor(z);
            int i = (int)fi, j = (int)fj, k = (int)fk;
            double fx = Sstep(x - fi), fy = Sstep(y - fj), fz = Sstep(z - fk);
            Func<double, double, double, double> l = (a, b, t) => a + (b - a) * t;
            Func<int, int, int, double> c = (dx, dy, dz) => Hash3(i + dx, j + dy, k + dz);
            return l(
                l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
                l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
        }
        public const int ORE_NONE = 0, ORE_IRON = 1, ORE_GOLD = 2, ORE_CRYSTAL = 3;
        public static readonly string[] OreName = { "", "鉄", "金", "水晶" };
        /// <summary>岩の中の鉱脈。0 なし、1 鉄、2 金、3 水晶</summary>
        public static int OreAt(double x, double y, double z)
        {
            double a = Vnoise3(x * 0.45, y * 0.45, z * 0.45);
            if (a > 0.8) return ORE_IRON;
            double b = Vnoise3(x * 0.6 + 31, y * 0.6, z * 0.6 - 17);
            if (b > 0.86 && y < 14) return ORE_GOLD;
            double c = Vnoise3(x * 0.7 - 9, y * 0.7 + 5, z * 0.7 + 40);
            if (c > 0.9 && y < 10) return ORE_CRYSTAL;
            return ORE_NONE;
        }
        /// <summary>台地(岩)の上かどうか</summary>
        public static Mesa MesaAt(double x, double z)
        {
            foreach (var m in Mesas) if (Hypot(x - m.x, z - m.z) < m.r + 2.2) return m;
            return null;
        }

        public static double CellX(int i) { return -HALF + (i + 0.5) * CELL; }
    }

    public struct Flow { public double x, z, dx, dz, a; public int mat; }

    public class Terrain
    {
        const int N = T.N, NT = T.NT, TILE = T.TILE;
        const double CELL = T.CELL, HALF = T.HALF;
        static readonly int[][] NB =
        {
            new[] { 1, 0 }, new[] { -1, 0 }, new[] { 0, 1 }, new[] { 0, -1 },
            new[] { 1, 1 }, new[] { -1, 1 }, new[] { 1, -1 }, new[] { -1, -1 },
        };
        static readonly double[] NBD = { 1, 1, 1, 1, Math.Sqrt(2), Math.Sqrt(2), Math.Sqrt(2), Math.Sqrt(2) };
        static readonly double[] TALUS = { 0.31, 0.31, 0.5, 0.94, double.PositiveInfinity };

        public readonly float[] h = new float[N * N];
        public readonly float[] L = new float[N * N];
        public readonly float[] h0 = new float[N * N];
        public readonly float[] rock = new float[N * N];
        public readonly float[] sandD = new float[N * N];
        public readonly float[] dirtD = new float[N * N];
        public readonly float[] bed = new float[N * N];
        public float[] rock0 = new float[0];
        /// <summary>1: 世界のふち(崩れず掘れない)。2: ブロックが乗っている</summary>
        public readonly byte[] lck = new byte[N * N];
        readonly ushort[] holdN = new ushort[N * N];
        readonly byte[] active = new byte[NT * NT];
        List<int> list = new List<int>();
        /// <summary>前に読み出してから地形が変わったタイル</summary>
        public readonly HashSet<int> dirty = new HashSet<int>();
        /// <summary>土が流れた場所(砂の粒を飛ばすのに使う)。読んだ側が空にする</summary>
        public List<Flow> flows = new List<Flow>();
        /// <summary>前に読み出してから流れた土の量(m³)</summary>
        public double flowVol;
        int parity;
        readonly float[] ex = new float[8];

        public Terrain()
        {
            for (int j = 0; j < N; j++)
            {
                for (int i = 0; i < N; i++)
                {
                    double x = T.CellX(i), z = T.CellX(j);
                    int k = j * N + i;
                    double hh = T.BaseHeight(x, z);
                    h[k] = (float)hh;
                    double prof, amp; T.Dune(x, z, out prof, out amp);
                    double mt = T.MountW(x, z), cn = T.CanyonW(x, z);
                    double rd = 2.6 + T.Fbm(x * 0.015 + 20, z * 0.015, 3) * 7;
                    rd += (1.6 - rd) * T.Smoothstep(T.Oasis.r * 1.2, T.Oasis.r * 0.4, T.Hypot(x - T.Oasis.x, z - T.Oasis.z));
                    rd += (Math.Max(0, T.Fbm(x * 0.06, z * 0.06 - 8, 2) * 1.3 - 0.45) - rd) * mt;
                    bool edge = i < 6 || j < 6 || i >= N - 6 || j >= N - 6;
                    if (T.MesaAt(x, z) != null || edge) rd = 0;
                    if (edge) lck[k] = 1;
                    rock[k] = (float)(hh - rd);
                    bed[k] = (float)Math.Max(-6, hh - rd - 9 - T.Fbm(x * 0.03, z * 0.03 + 60, 2) * 6);
                    double sd = 0.7 + prof * amp * 0.8 + T.Fbm(x * 0.05, z * 0.05 + 5, 2) * 0.8;
                    double dd = 1 + T.Fbm(x * 0.04 + 11, z * 0.04, 2) * 1.6;
                    sd += (0.12 - sd) * mt * 0.7;
                    sd += (-0.05 - sd) * cn;
                    dd += ((T.Fbm(x * 0.08, z * 0.08 + 13, 2) - 0.45) * 1.2 - dd) * cn;
                    sandD[k] = (float)sd;
                    dirtD[k] = (float)dd;
                }
            }
            // 地下道の壁は、はじめの崩しで埋まらないように止めておく
            var keep = new List<int>();
            for (int j = 0; j < N; j++) for (int i = 0; i < N; i++)
            {
                double x = T.CellX(i), z = T.CellX(j);
                if (T.TunnelDepth(x, z) > 0.01 || T.TunnelDepth(x + 1, z) > 0.01 || T.TunnelDepth(x - 1, z) > 0.01 || T.TunnelDepth(x, z + 1) > 0.01 || T.TunnelDepth(x, z - 1) > 0.01)
                {
                    int k = j * N + i;
                    if ((lck[k] & 2) == 0) { lck[k] |= 2; keep.Add(k); }
                }
            }
            // 急すぎるところを先に崩しておき、落ち着いた形をもとの地表にする
            ActivateAll();
            for (int it = 0; it < 24 && list.Count > 0; it++) Step(0.5);
            foreach (var k in keep) lck[k] = (byte)(lck[k] & ~2);
            // ここで止める(さわったところだけがまた動く)
            list = new List<int>();
            Array.Clear(active, 0, active.Length);
            dirty.Clear();
            flows = new List<Flow>();
            flowVol = 0;
            for (int k = 0; k < N * N; k++)
            {
                h0[k] = h[k];
                L[k] = 0;
                if (rock[k] > h[k]) rock[k] = h[k];
            }
            rock0 = (float[])rock.Clone();
        }

        public int Idx(double x, double z)
        {
            int i = (int)Math.Max(0, Math.Min(N - 1, T.Round((x + HALF) / CELL - 0.5)));
            int j = (int)Math.Max(0, Math.Min(N - 1, T.Round((z + HALF) / CELL - 0.5)));
            return j * N + i;
        }

        /// <summary>表面の素材</summary>
        public int Mat(int k)
        {
            if (L[k] > 0.03) return T.LOOSE;
            if ((lck[k] & 1) != 0) return T.SAND;
            double top = (double)h[k] - L[k];
            if (top <= rock[k] + 0.02) return T.ROCK;
            double d = h0[k] - top;
            if (d < sandD[k]) return T.SAND;
            if (d < (double)sandD[k] + dirtD[k]) return T.DIRT;
            return T.CLAY;
        }
        /// <summary>その地点の、もとの地表からの深さ(m)</summary>
        public double DepthAt(double x, double z) { int k = Idx(x, z); return (double)h0[k] - h[k]; }

        /// <summary>なめらかにした地表の高さ</summary>
        public double HeightAt(double x, double z)
        {
            double fi = (x + HALF) / CELL - 0.5, fj = (z + HALF) / CELL - 0.5;
            fi = Math.Max(0, Math.Min(N - 1.001, fi));
            fj = Math.Max(0, Math.Min(N - 1.001, fj));
            int i = (int)Math.Floor(fi), j = (int)Math.Floor(fj);
            double tx = fi - i, tz = fj - j;
            int k = j * N + i;
            double a = h[k], b = h[k + 1], c = h[k + N], d = h[k + N + 1];
            return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
        }

        public void ActivateAll()
        {
            list = new List<int>();
            for (int t = 0; t < NT * NT; t++) { active[t] = 1; list.Add(t); }
        }
        void ActivateTile(int tx, int tz)
        {
            if (tx < 0 || tz < 0 || tx >= NT || tz >= NT) return;
            int t = tz * NT + tx;
            if (active[t] == 0) { active[t] = 1; list.Add(t); }
        }
        static int FloorDiv(int a, int b) { return (int)Math.Floor((double)a / b); }
        /// <summary>セルの範囲を含むタイル(と、そのまわり)を動かす</summary>
        public void ActivateCells(int i0, int j0, int i1, int j1)
        {
            int a = FloorDiv(i0 - 1, TILE), b = FloorDiv(i1 + 1, TILE);
            int c = FloorDiv(j0 - 1, TILE), d = FloorDiv(j1 + 1, TILE);
            for (int tz = c; tz <= d; tz++) for (int tx = a; tx <= b; tx++)
            {
                ActivateTile(tx, tz);
                if (tx >= 0 && tz >= 0 && tx < NT && tz < NT) dirty.Add(tz * NT + tx);
            }
        }
        public int Busy { get { return list.Count; } }

        /// <summary>崩れる計算を1歩進める。流れた土の量(m³)を返す。</summary>
        public double Step(double rate = 0.35)
        {
            var cur = list;
            list = new List<int>();
            foreach (var t in cur) active[t] = 0;
            parity ^= 1;
            double total = 0;
            foreach (var t in cur)
            {
                double moved = StepTile(t, rate);
                if (moved > 1e-5)
                {
                    total += moved;
                    int tx = t % NT, tz = t / NT;
                    dirty.Add(t);
                    for (int dz = -1; dz <= 1; dz++) for (int dx = -1; dx <= 1; dx++) ActivateTile(tx + dx, tz + dz);
                }
            }
            double v = total * CELL * CELL;
            flowVol += v;
            return v;
        }

        double StepTile(int t, double rate)
        {
            int tx = t % NT, tz = t / NT;
            double moved = 0;
            bool rev = parity == 1;
            for (int jj = 0; jj < TILE; jj++)
            {
                int j = tz * TILE + (rev ? TILE - 1 - jj : jj);
                for (int ii = 0; ii < TILE; ii++)
                {
                    int i = tx * TILE + (rev ? TILE - 1 - ii : ii);
                    int k = j * N + i;
                    int m = Mat(k);
                    double tal = TALUS[m];
                    if (double.IsPositiveInfinity(tal)) continue;
                    if ((lck[k] & 2) != 0) continue;
                    bool loose = m == T.LOOSE;
                    double avail = lck[k] != 0 ? L[k] : (double)h[k] - rock[k];
                    if (avail <= 1e-4) continue;
                    double hc = h[k];
                    double sum = 0, mx = 0;
                    for (int n = 0; n < 8; n++)
                    {
                        ex[n] = 0;
                        int ni = i + NB[n][0], nj = j + NB[n][1];
                        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
                        int nk = nj * N + ni;
                        if ((lck[nk] & 2) != 0) continue;
                        // 掘られていない地層は、もとの斜面の急さまでは崩れずにいられる
                        double thr = loose ? tal * NBD[n] : Math.Max(tal * NBD[n], (double)h0[k] - h0[nk]);
                        double e = hc - h[nk] - thr;
                        if (e > 0) { ex[n] = (float)e; sum += e; if (e > mx) mx = e; }
                    }
                    if (sum < 2e-4) continue;
                    double mv = Math.Min(mx * 0.5 * rate, avail);
                    if (mv < 1e-4) continue;
                    // 上のばらばらの土から先に流れる
                    double fromL = Math.Min(L[k], mv);
                    L[k] = (float)(L[k] - fromL);
                    h[k] = (float)(h[k] - mv);
                    double fdx = 0, fdz = 0;
                    for (int n = 0; n < 8; n++)
                    {
                        if (ex[n] == 0) continue;
                        double a = (mv * ex[n]) / sum;
                        int nk = (j + NB[n][1]) * N + i + NB[n][0];
                        h[nk] = (float)(h[nk] + a); L[nk] = (float)(L[nk] + a);
                        fdx += NB[n][0] * a; fdz += NB[n][1] * a;
                    }
                    moved += mv;
                    if (mv > 0.012 && flows.Count < 600)
                        flows.Add(new Flow { x = T.CellX(i), z = T.CellX(j), dx = fdx / mv, dz = fdz / mv, a = mv, mat = m });
                }
            }
            return moved;
        }

        void Brush(double x, double z, double r, Action<int, double> fn)
        {
            double ci = (x + HALF) / CELL - 0.5, cj = (z + HALF) / CELL - 0.5, rc = r / CELL;
            int i0 = (int)Math.Max(0, Math.Floor(ci - rc)), i1 = (int)Math.Min(N - 1, Math.Ceiling(ci + rc));
            int j0 = (int)Math.Max(0, Math.Floor(cj - rc)), j1 = (int)Math.Min(N - 1, Math.Ceiling(cj + rc));
            for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++)
            {
                double d2 = ((i - ci) * (i - ci) + (j - cj) * (j - cj)) / (rc * rc);
                if (d2 >= 1) continue;
                fn(j * N + i, 1 - d2);
            }
            ActivateCells(i0, j0, i1, j1);
        }

        /// <summary>
        /// 掘る。中心で amount(m)ほど下げ、まわりはなだらかに。素材ごとの取れた体積(m³)を返す(長さ5)。
        /// maxSoil を超えて土(崩れた土・砂・土・粘土)を取らない(バッグの空き)。岩は別に数える。
        /// </summary>
        public double[] Dig(double x, double z, double r, double amount, double maxSoil)
        {
            var vols = new double[5];
            var cells = new List<double[]>(); // { k, want, mat }
            double soil = 0;
            Brush(x, z, r, (k, w) =>
            {
                if (lck[k] != 0) return;
                int m = Mat(k);
                double floor = m == T.ROCK ? bed[k] : rock[k];
                double want = Math.Min(amount * w * T.HARD[m], (double)h[k] - floor);
                if (want <= 1e-5) return;
                cells.Add(new[] { k, want, m });
                if (m != T.ROCK) soil += want;
            });
            double s = soil * CELL * CELL > maxSoil ? maxSoil / (soil * CELL * CELL) : 1;
            foreach (var c in cells)
            {
                int k = (int)c[0]; double want = c[1]; int m = (int)c[2];
                if (m == T.ROCK)
                {
                    h[k] = (float)(h[k] - want); rock[k] = h[k];
                    vols[m] += want * CELL * CELL;
                    continue;
                }
                double a = want * s;
                if (a <= 0) continue;
                double fromL = Math.Min(L[k], a);
                L[k] = (float)(L[k] - fromL);
                h[k] = (float)(h[k] - a);
                vols[m] += a * CELL * CELL;
            }
            return vols;
        }

        /// <summary>その範囲のセルにブロックが乗る/どく(崩れず、掘れなくなる)</summary>
        public void Hold(double x0, double z0, double x1, double z1, int d)
        {
            int i0 = (int)Math.Max(0, Math.Floor((x0 + HALF) / CELL)), i1 = (int)Math.Min(N - 1, Math.Ceiling((x1 + HALF) / CELL) - 1);
            int j0 = (int)Math.Max(0, Math.Floor((z0 + HALF) / CELL)), j1 = (int)Math.Min(N - 1, Math.Ceiling((z1 + HALF) / CELL) - 1);
            for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++)
            {
                int k = j * N + i;
                holdN[k] = (ushort)Math.Max(0, holdN[k] + d);
                if (holdN[k] != 0) lck[k] |= 2; else lck[k] = (byte)(lck[k] & ~2);
            }
            ActivateCells(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
        }

        /// <summary>盛る。中心で amount(m)ほど上げる。置けた体積(m³)を返す。</summary>
        public double Pile(double x, double z, double r, double amount, double maxVol)
        {
            if (maxVol <= 0) return 0;
            var cells = new List<double[]>();
            double total = 0;
            Brush(x, z, r, (k, w) =>
            {
                if (lck[k] != 0) return;
                cells.Add(new[] { (double)k, amount * w });
                total += amount * w;
            });
            double vol = total * CELL * CELL;
            double s = vol > maxVol ? maxVol / vol : 1;
            foreach (var c in cells) { int k = (int)c[0]; h[k] = (float)(h[k] + c[1] * s); L[k] = (float)(L[k] + c[1] * s); }
            vol *= s;
            return vol;
        }

        // ---- 保存用の文字列(three.js 版と同じ形式。2cm 単位で、変わっていないところはまとめる) ----
        public static string B36(long v)
        {
            if (v == 0) return "0";
            bool neg = v < 0; if (neg) v = -v;
            var sb = new StringBuilder();
            while (v > 0) { int d = (int)(v % 36); sb.Insert(0, (char)(d < 10 ? '0' + d : 'a' + d - 10)); v /= 36; }
            return neg ? "-" + sb : sb.ToString();
        }
        public static bool ParseB36(string s, out long v)
        {
            v = 0; if (string.IsNullOrEmpty(s)) return false;
            bool neg = s[0] == '-'; int i = neg ? 1 : 0;
            if (i >= s.Length) return false;
            for (; i < s.Length; i++)
            {
                char c = s[i]; int d;
                if (c >= '0' && c <= '9') d = c - '0'; else if (c >= 'a' && c <= 'z') d = c - 'a' + 10; else if (c >= 'A' && c <= 'Z') d = c - 'A' + 10; else return false;
                v = v * 36 + d;
            }
            if (neg) v = -v;
            return true;
        }

        public string Encode()
        {
            var sb = new StringBuilder();
            int zeros = 0;
            bool first = true;
            Action<long> push = v =>
            {
                if (v == 0) { zeros++; return; }
                if (zeros != 0) { if (!first) sb.Append(','); first = false; sb.Append('~').Append(B36(zeros)); zeros = 0; }
                if (!first) sb.Append(','); first = false;
                sb.Append(B36(v));
            };
            for (int k = 0; k < N * N; k++) push((long)T.Round(((double)h[k] - h0[k]) * 50));
            for (int k = 0; k < N * N; k++) push((long)T.Round(L[k] * 50.0));
            for (int k = 0; k < N * N; k++) push((long)T.Round(((double)rock0[k] - rock[k]) * 50));
            if (zeros != 0) { if (!first) sb.Append(','); sb.Append('~').Append(B36(zeros)); }
            return sb.ToString();
        }

        public bool Decode(string s)
        {
            var vals = new int[N * N * 3];
            long p = 0;
            foreach (var tok in s.Split(','))
            {
                if (tok.Length == 0) continue;
                long v;
                if (tok[0] == '~') { if (!ParseB36(tok.Substring(1), out v)) return false; p += v; continue; }
                if (!ParseB36(tok, out v)) return false;
                if (p < vals.Length) vals[p++] = (int)v;
            }
            if (p != vals.Length) return false;
            for (int k = 0; k < N * N; k++)
            {
                rock[k] = (float)Math.Max(bed[k], rock0[k] - vals[2 * N * N + k] / 50.0);
                L[k] = (float)Math.Max(0, vals[N * N + k] / 50.0);
                h[k] = (float)Math.Max(rock[k], h0[k] + vals[k] / 50.0);
            }
            ActivateAll();
            for (int t = 0; t < NT * NT; t++) dirty.Add(t);
            return true;
        }

        public void Reset()
        {
            Array.Copy(h0, h, h.Length);
            Array.Copy(rock0, rock, rock.Length);
            Array.Clear(holdN, 0, holdN.Length);
            for (int k = 0; k < N * N; k++) lck[k] = (byte)(lck[k] & 1);
            Array.Clear(L, 0, L.Length);
            list = new List<int>();
            Array.Clear(active, 0, active.Length);
            for (int t = 0; t < NT * NT; t++) dirty.Add(t);
        }
    }
}
