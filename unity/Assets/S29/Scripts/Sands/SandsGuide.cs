using System;
using System.Collections.Generic;

namespace S29.Sands
{
    // 「やること」の案内の進み具合(app/sands/guide.ts の移植)。文言(title・hint)はページ側が持つ。
    // UnityEngine を使わない。
    public class GuideState
    {
        public int step;
        public double walked, looked;
        /// <summary>手に入れた量の合計(使っても減らない)</summary>
        public Stock got = new Stock();
        /// <summary>置いた数</summary>
        public Stock placed = new Stock();
        public double planted;
    }

    public class GuideCtx
    {
        public GuideState g; public Stock stock; public HashSet<string> ups; public int found, total; public bool inVillage;
    }

    public class GuideStep
    {
        public Func<GuideCtx, bool> done;
        public Func<GuideCtx, string> prog;
        /// <summary>"tree" "rock" "village"(矢印で示すもの)。なければ null</summary>
        public string target;
    }

    public static class Guide
    {
        static double Sum(Stock s) { double a = 0; foreach (var v in s.Values) a += v; return a; }
        static string F1(double v) { return (Math.Round(v * 10 + 1e-9) / 10).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture); }
        static string Fl(double v) { return ((int)Math.Floor(v)).ToString(System.Globalization.CultureInfo.InvariantCulture); }

        public static readonly GuideStep[] Steps =
        {
            new GuideStep { done = c => c.g.walked >= 10 && c.g.looked >= 1.2, prog = c => Math.Min(10, (int)Math.Floor(c.g.walked)) + "/10m" },
            new GuideStep { done = c => c.g.got.Get("wood") >= 3, prog = c => "木 " + Math.Min(3, (int)Math.Floor(c.g.got.Get("wood"))) + "/3", target = "tree" },
            new GuideStep { done = c => c.g.got.Get("plank") >= 4 },
            new GuideStep { done = c => Sum(c.g.placed) >= 3, prog = c => Math.Min(3, Sum(c.g.placed)) + "/3" },
            new GuideStep { done = c => c.g.got.Get("sand") + c.g.got.Get("dirt") + c.g.got.Get("clay") >= 2, prog = c => F1(Math.Min(2, c.g.got.Get("sand") + c.g.got.Get("dirt") + c.g.got.Get("clay"))) + "/2㎥" },
            new GuideStep { done = c => c.g.got.Get("stone") >= 2, prog = c => "石 " + F1(Math.Min(2, c.g.got.Get("stone"))) + "/2", target = "rock" },
            new GuideStep { done = c => c.ups.Contains("stoneSword") || c.ups.Contains("ironSword") },
            new GuideStep { done = c => c.g.placed.Get("torch") + c.g.placed.Get("lamp") >= 1 },
            new GuideStep { done = c => c.inVillage, target = "village" },
            new GuideStep { done = c => c.found >= 1 },
            new GuideStep { done = c => c.g.planted >= 1 },
            new GuideStep { done = c => c.g.placed.Get("bed") >= 1 },
            new GuideStep { done = c => c.found >= c.total, prog = c => c.found + "/" + c.total },
        };

        /// <summary>できている段は飛ばして、いまの段まで進める。進んだら true</summary>
        public static bool Advance(GuideState g, GuideCtx c)
        {
            bool moved = false;
            while (g.step < Steps.Length && Steps[g.step].done(c)) { g.step++; moved = true; }
            return moved;
        }
    }
}
