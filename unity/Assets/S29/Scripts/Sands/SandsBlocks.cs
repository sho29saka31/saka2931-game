using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;

namespace S29.Sands
{
    // 建てるためのブロックと、持ち物・作り方(app/sands/blocks.ts の移植)。UnityEngine を使わない。

    /// <summary>持ち物。土・砂・粘土・石は体積(m³)、ほかは個数。キーは ItemId の文字列(ページと同じ)。</summary>
    public class Stock : Dictionary<string, double>
    {
        public Stock() { }
        public Stock(Stock o) : base(o) { }
        public double Get(string k) { double v; return TryGetValue(k, out v) ? v : 0; }
        public void Add(string k, double v) { this[k] = Get(k) + v; }
        public static Stock Of(params object[] kv)
        {
            var s = new Stock();
            for (int i = 0; i + 1 < kv.Length; i += 2) s[(string)kv[i]] = Convert.ToDouble(kv[i + 1]);
            return s;
        }
    }

    public class BlockDef
    {
        public string item; public bool solid; public double light; public int color; public double hard;
        /// <summary>こわしたときに出るもの(null ならそのブロック1つ)</summary>
        public Stock drop;
        public BlockDef(string item, bool solid, double light, int color, double hard, Stock drop = null)
        { this.item = item; this.solid = solid; this.light = light; this.color = color; this.hard = hard; this.drop = drop; }
    }

    public class Recipe
    {
        public string @out; public int n; public Stock need; public string name, note;
        /// <summary>炉のそば(5m 以内)でしか作れない</summary>
        public bool furnace;
    }

    public class Block { public int t, ix, iz, yq; public double Y { get { return yq * 0.25; } } }

    public static class Items
    {
        public static readonly string[] All =
        {
            "sand", "dirt", "clay", "stone", "wood", "iron", "gold", "crystal",
            "sandstone", "brick", "stoneblock", "plank", "glass", "torch", "goldblock", "lamp", "dirtblock",
            "ruin", "furnace", "bed", "chest", "crystalc",
            "seeds", "wheat", "bread", "dates", "rawMeat", "cookedMeat", "shadeSand",
        };
        public static readonly Dictionary<string, string> Name = new Dictionary<string, string>
        {
            { "sand", "砂" }, { "dirt", "土" }, { "clay", "粘土" }, { "stone", "石" }, { "wood", "木" }, { "iron", "鉄" }, { "gold", "金" }, { "crystal", "水晶" },
            { "sandstone", "砂岩ブロック" }, { "brick", "レンガ" }, { "stoneblock", "石ブロック" }, { "plank", "木の板" }, { "glass", "ガラス" }, { "torch", "たいまつ" },
            { "goldblock", "金ブロック" }, { "lamp", "水晶ランプ" }, { "dirtblock", "土ブロック" },
            { "ruin", "古い石れんが" }, { "furnace", "炉" }, { "bed", "寝床" }, { "chest", "宝箱" }, { "crystalc", "水晶の結晶" },
            { "seeds", "砂麦の種" }, { "wheat", "砂麦" }, { "bread", "パン" }, { "dates", "ナツメヤシの実" }, { "rawMeat", "生の肉" }, { "cookedMeat", "焼いた肉" }, { "shadeSand", "かげの砂" },
        };
        /// <summary>食べもの(ふえる満腹度、20 で満腹)</summary>
        public static readonly Dictionary<string, double> Food = new Dictionary<string, double>
        { { "dates", 3 }, { "rawMeat", 2 }, { "cookedMeat", 7 }, { "bread", 6 }, { "wheat", 1 } };
        public static readonly string[] Soil = { "sand", "dirt", "clay" };

        /// <summary>置けるブロック(番号は保存に使うので、並びを変えない)</summary>
        public static readonly BlockDef[] Blocks =
        {
            new BlockDef("sandstone", true, 0, 0xe0c08a, 0.5),
            new BlockDef("brick", true, 0, 0xb4583a, 0.6),
            new BlockDef("stoneblock", true, 0, 0x9a948a, 0.8),
            new BlockDef("plank", true, 0, 0xb98a52, 0.4),
            new BlockDef("glass", true, 0, 0xcfeef2, 0.3),
            new BlockDef("torch", false, 1, 0xffb85c, 0.1),
            new BlockDef("goldblock", true, 0, 0xf2c94c, 0.8),
            new BlockDef("lamp", true, 1.6, 0x9fe8ff, 0.4),
            new BlockDef("dirtblock", true, 0, 0x8a5d3c, 0.35),
            new BlockDef("ruin", true, 0, 0x8b7d6b, 0.95),
            new BlockDef("furnace", true, 0.5, 0x6f6a64, 0.8),
            new BlockDef("bed", false, 0, 0xc0583e, 0.3),
            new BlockDef("chest", true, 0, 0x9a6b35, 0.6, new Stock()),
            new BlockDef("crystalc", false, 1.2, 0x8fe6f2, 0.35, Stock.Of("crystal", 2)),
        };
        public static int BlockOf(string item) { for (int i = 0; i < Blocks.Length; i++) if (Blocks[i].item == item) return i; return -1; }

        /// <summary>下の列のマスの数</summary>
        public const int BarSize = 9;
        /// <summary>自由に建てるモードではじめに並べるもの</summary>
        public static readonly string[] FreeBar = { "shovel", "sandstone", "brick", "stoneblock", "plank", "glass", "torch", "lamp", "goldblock" };
        /// <summary>置けるブロックか("shovel" は含まない)</summary>
        public static bool IsBlockItem(string it) { return !string.IsNullOrEmpty(it) && it != "shovel" && BlockOf(it) >= 0; }
        /// <summary>下の列に並べられるもの(ブロック・種・食べもの)</summary>
        public static bool Holdable(string it) { return IsBlockItem(it) || it == "seeds" || Food.ContainsKey(it); }

        public static readonly string[] Upgrades = { "ironShovel", "bigBag", "stoneSword", "ironSword" };
        public static bool IsUpgrade(string o) { return Array.IndexOf(Upgrades, o) >= 0; }

        static Recipe R(string o, int n, Stock need, string name = null, string note = null, bool furnace = false)
        { return new Recipe { @out = o, n = n, need = need, name = name, note = note, furnace = furnace }; }
        public static readonly Recipe[] Recipes =
        {
            R("sandstone", 2, Stock.Of("sand", 0.5)),
            R("dirtblock", 2, Stock.Of("dirt", 0.5)),
            R("brick", 2, Stock.Of("clay", 0.5)),
            R("stoneblock", 2, Stock.Of("stone", 0.5)),
            R("plank", 4, Stock.Of("wood", 1)),
            R("glass", 2, Stock.Of("sand", 0.5, "wood", 1), note: "砂をとかす", furnace: true),
            R("torch", 4, Stock.Of("wood", 1)),
            R("goldblock", 1, Stock.Of("gold", 3)),
            R("lamp", 1, Stock.Of("crystal", 2, "glass", 1)),
            R("furnace", 1, Stock.Of("stone", 2), note: "そばで焼く・とかすができる"),
            R("bed", 1, Stock.Of("plank", 3, "wheat", 2), note: "夜に使うと朝まで眠れる。目をさます場所になる"),
            R("cookedMeat", 1, Stock.Of("rawMeat", 1, "wood", 0.5), furnace: true),
            R("bread", 1, Stock.Of("wheat", 3), furnace: true),
            R("stoneSword", 1, Stock.Of("stone", 1.5, "wood", 1), "石の剣", "かげを2倍の強さでたたく"),
            R("ironSword", 1, Stock.Of("iron", 3, "wood", 1), "鉄の剣", "かげを3倍の強さでたたく", true),
            R("ironShovel", 1, Stock.Of("iron", 4, "wood", 2), "鉄のシャベル", "掘るのが1.7倍速くなる"),
            R("bigBag", 1, Stock.Of("iron", 2, "wood", 3), "大きなバッグ", "土を10㎥多く運べる"),
        };
        public static string RecipeName(Recipe r) { return r.name ?? Name[r.@out]; }
        public static bool CanCraft(Stock s, Recipe r)
        {
            foreach (var kv in r.need) if (s.Get(kv.Key) < kv.Value - 1e-6) return false;
            return true;
        }
        public static bool Craft(Stock s, Recipe r)
        {
            if (!CanCraft(s, r)) return false;
            foreach (var kv in r.need) s[kv.Key] = Math.Max(0, s.Get(kv.Key) - kv.Value);
            if (!IsUpgrade(r.@out)) s.Add(r.@out, r.n);
            return true;
        }
        public static double SoilOf(Stock s) { double a = 0; foreach (var k in Soil) a += s.Get(k); return a; }
        /// <summary>盛るときに使う土を、いちばん多いものから減らす</summary>
        public static double TakeSoil(Stock s, double v)
        {
            double left = v;
            while (left > 1e-6)
            {
                string k = Soil[0];
                foreach (var b in Soil) if (s.Get(b) > s.Get(k)) k = b;
                double have = s.Get(k);
                if (have <= 1e-6) break;
                double t = Math.Min(have, left);
                s[k] = have - t;
                left -= t;
            }
            return v - left;
        }
    }

    /// <summary>置いたブロック。1m 角。横は 1m の格子、高さは 0.25m 刻み(砂の上に置くため)。</summary>
    public class Blocks
    {
        public readonly Dictionary<int, List<Block>> cols = new Dictionary<int, List<Block>>();
        public int count;
        /// <summary>変わったときに増える(描き直しの合図)</summary>
        public int version;

        static int ColKey(int ix, int iz) { return (ix + 1024) * 4096 + (iz + 1024); }
        public List<Block> Column(int ix, int iz) { List<Block> c; return cols.TryGetValue(ColKey(ix, iz), out c) ? c : null; }
        static int Fl(double v) { return (int)Math.Floor(v); }

        /// <summary>重ならなければ置く</summary>
        public Block Add(int t, int ix, int iz, int yq)
        {
            int k = ColKey(ix, iz);
            List<Block> col;
            if (!cols.TryGetValue(k, out col)) col = new List<Block>();
            foreach (var b0 in col) if (Math.Abs(b0.yq - yq) < 4) return null;
            var b = new Block { t = t, ix = ix, iz = iz, yq = yq };
            col.Add(b);
            col.Sort((a, c) => a.yq.CompareTo(c.yq));
            cols[k] = col;
            count++; version++;
            return b;
        }
        public void Remove(Block b)
        {
            int k = ColKey(b.ix, b.iz);
            List<Block> col;
            if (!cols.TryGetValue(k, out col)) return;
            if (!col.Remove(b)) return;
            if (col.Count == 0) cols.Remove(k);
            count--; version++;
        }
        /// <summary>その点をふくむブロック</summary>
        public Block At(double x, double y, double z)
        {
            var col = Column(Fl(x), Fl(z));
            if (col == null) return null;
            foreach (var b in col) { double y0 = b.Y; if (y >= y0 && y < y0 + 1) return b; }
            return null;
        }
        /// <summary>足もとの正方形(半径 r)にかかるブロックのうち、上面が maxTop 以下でいちばん高いもの</summary>
        public double FloorAt(double x, double z, double r, double maxTop)
        {
            double best = double.NegativeInfinity;
            for (int ix = Fl(x - r); ix <= Fl(x + r); ix++) for (int iz = Fl(z - r); iz <= Fl(z + r); iz++)
            {
                var col = Column(ix, iz);
                if (col == null) continue;
                foreach (var b in col)
                {
                    if (!Items.Blocks[b.t].solid) continue;
                    double top = b.Y + 1;
                    if (top <= maxTop && top > best) best = top;
                }
            }
            return best;
        }
        /// <summary>体(足もと y から高さ hgt、半径 r)とぶつかる壁があるか。足もとから step までの段は壁にしない</summary>
        public bool Hits(double x, double z, double r, double y, double hgt, double step)
        {
            for (int ix = Fl(x - r); ix <= Fl(x + r); ix++) for (int iz = Fl(z - r); iz <= Fl(z + r); iz++)
            {
                var col = Column(ix, iz);
                if (col == null) continue;
                foreach (var b in col)
                {
                    if (!Items.Blocks[b.t].solid) continue;
                    double y0 = b.Y;
                    if (y0 + 1 > y + step && y0 < y + hgt) return true;
                }
            }
            return false;
        }
        /// <summary>頭の上のブロックの下面(なければ Infinity)</summary>
        public double CeilAt(double x, double z, double r, double y)
        {
            double best = double.PositiveInfinity;
            for (int ix = Fl(x - r); ix <= Fl(x + r); ix++) for (int iz = Fl(z - r); iz <= Fl(z + r); iz++)
            {
                var col = Column(ix, iz);
                if (col == null) continue;
                foreach (var b in col)
                {
                    if (!Items.Blocks[b.t].solid) continue;
                    double y0 = b.Y;
                    if (y0 >= y + 0.5 && y0 < best) best = y0;
                }
            }
            return best;
        }
        public IEnumerable<Block> All() { foreach (var col in cols.Values) foreach (var b in col) yield return b; }
        public void Clear() { cols.Clear(); count = 0; version++; }
        public string Encode()
        {
            var parts = new List<string>();
            foreach (var b in All()) parts.Add(Terrain.B36(b.t) + "." + Terrain.B36(b.ix) + "." + Terrain.B36(b.iz) + "." + Terrain.B36(b.yq));
            return string.Join(";", parts);
        }
        public List<Block> Decode(string s)
        {
            Clear();
            var outl = new List<Block>();
            foreach (var tok in s.Split(';'))
            {
                var p = tok.Split('.');
                if (p.Length != 4) continue;
                var v = new long[4]; bool ok = true;
                for (int i = 0; i < 4; i++) if (!Terrain.ParseB36(p[i], out v[i])) { ok = false; break; }
                if (!ok || v[0] < 0 || v[0] >= Items.Blocks.Length) continue;
                var b = Add((int)v[0], (int)v[1], (int)v[2], (int)v[3]);
                if (b != null) outl.Add(b);
            }
            return outl;
        }
    }
}
