using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using UnityEngine;

namespace S29.Sands
{
    /// <summary>
    /// すなの大地(Unity 版)。進行・掘る/盛る/置く・体力・交換・案内・保存・ページとのやりとり。
    /// 計算は app/sands/*.ts と同じ式の C# 版(SandsTerrain/SandsBlocks/SandsWorld/SandsPlayer/SandsLife/SandsGuide)で行い、
    /// 描くのは SandsView.cs。HUD・ミニマップ・セーブの保存はページ側が受け持ち、ここからは "hud" "save" "map" を送る。
    /// 計算は three.js 版と同じ座標で行い、描くときに Sp.U で Unity の座標へ移す。
    /// </summary>
    public partial class SandsGame : MonoBehaviour
    {
        const double DAY = 720; // 1日12分(昼6分、夜6分)
        const double REACH = 6;
        const double PR = 0.32; // 主人公の太さ(ブロックとの当たり)
        static readonly double[] SIZES = { 0.7, 1.2, 1.9 };
        const double ORE_VOL = 0.5;
        static readonly string[] ORE_ITEM = { "stone", "iron", "gold", "crystal" };
        static readonly string[] TREE_NAME = { "ヤシの木", "アカシアの木", "枯れ木" };

        // ---- 世界 ----
        Terrain tr;
        readonly Blocks blocks = new Blocks();
        readonly HashSet<Block> held = new HashSet<Block>();
        Life life;
        Farm farm = new Farm();
        List<Treasure> treasures;
        class TV { public Treasure t; public bool got, open; public GameObject go; public Transform spin; public Material mat; public Transform glow; }
        readonly List<TV> tviews = new List<TV>();
        class Tree { public int id, kind; public double x, z, s, ry, h; public int wood; public bool chopped; public int chunk; }
        readonly List<Tree> trees = new List<Tree>();
        List<Tree> nearTrees = new List<Tree>();
        class Pillar { public double x, z, r, top; }
        readonly List<Pillar> pillars = new List<Pillar>();
        PlayerState player;
        Solids solids;

        // ---- 進行 ----
        bool started, done, fp, menuOpen, dead, built;
        string play = "survival";
        double playTime, clock, dayT = 0.32, nightNow, cave;
        double camYaw = Math.PI * 0.15, camPitch = 0.38, camDist = 7.5, camDistNow = 7.5, camTY, lastLook = -10, lookK = 1, lookInv = 1;
        double[] camPos = new double[3], camDir = new double[3];
        string toast; double toastT, toastCool; string toastKey = "";
        double crunchT, placeCool, hitCool, eatT, progress, signal, beepT, seedAcc, farmT, regenT, starveT, minVy, hurtFlash, birdT = 4, cricketT = 2, slowT, hudT, mapT, saveT, sneakNow;
        int size = 1, slot;
        bool prevJump, prevPile, terrainChanged, reapLock, nearFurnace, nightWarnSoon;
        int nightWarn = -1;
        string mode;
        Stock stock = new Stock();
        string[] bar = new string[Items.BarSize];
        GuideState guide = new GuideState();
        double guideTX = double.NaN, guideTZ = double.NaN;
        HashSet<string> ups = new HashSet<string>();
        readonly List<KeyValuePair<string, double[]>> picks = new List<KeyValuePair<string, double[]>>();
        double hp = 20, food = 20, knockX, knockZ;
        double[] bed;
        Offer[] tradeOffers; int tradeVi = -1;
        readonly HashSet<int> hinted = new HashSet<int>();
        readonly double[] oreAcc = new double[4];
        string lastTerrain = "";
        object progKey;
        List<double[]> rockSpots;
        double inMx, inMz; bool inRun, inJump, inDig, inPile, inSneak;
        string lastRegion = "";

        // ---- 狙い ----
        enum AimKind { Ground, Block, Tree, Mob }
        class Aim { public AimKind kind; public double x, y, z; public Block b; public int[] n; public Tree tree; public Creature c; }
        Aim aim;

        bool Free { get { return play == "free"; } }
        int Found { get { int n = 0; foreach (var o in tviews) if (o.got) n++; return n; } }
        int Level { get { return Math.Min(8, Found / 3); } }
        double Cap { get { return 8 + Level * 3 + (ups.Contains("bigBag") ? 10 : 0) + (Free ? 9000 : 0); } }
        double VolRate { get { return (2.1 + Level * 0.45) * (ups.Contains("ironShovel") ? 1.7 : 1) * (Free ? 2 : 1); } }
        double HeightAt(double x, double z) { return tr.HeightAt(x, z); }
        static double Clamp(double v, double a, double b) { return Math.Max(a, Math.Min(b, v)); }
        static double Lerp(double a, double b, double t) { return a + (b - a) * t; }
        static double Hyp(double a, double b) { return Math.Sqrt(a * a + b * b); }
        static double Hyp(double a, double b, double c) { return Math.Sqrt(a * a + b * b + c * c); }
        string HeldItem() { return bar[slot]; }

        void OnEnable() { Bridge.OnCommand += OnCmd; }
        void OnDisable() { Bridge.OnCommand -= OnCmd; }

        // ====================================================================
        // ページからの命令
        // ====================================================================
        void OnCmd(string[] a)
        {
            switch (a[0])
            {
                case "init":
                    if (!built)
                    {
                        Gfx.Initial = Gfx.Parse(Bridge.S(a, 1, "high"));
                        Build();
                        Gfx.Apply(Gfx.Initial, sun, 120f);
                        sfx.SetMuted(Bridge.B(a, 2));
                        built = true;
                        PlaceCamera(0, true);
                        Bridge.Emit("{\"t\":\"ready\"}");
                        EmitHud();
                    }
                    break;
                case "in":
                    inMx = Clamp(Bridge.F(a, 1), -1, 1); inMz = Clamp(Bridge.F(a, 2), -1, 1);
                    inRun = Bridge.B(a, 3); inJump = Bridge.B(a, 4); inDig = Bridge.B(a, 5); inPile = Bridge.B(a, 6); inSneak = Bridge.B(a, 7);
                    break;
                case "lock": pointerLocked = Bridge.B(a, 1); break;
                case "look": Look(Bridge.F(a, 1), Bridge.F(a, 2)); break;
                case "zoom": camDist = Clamp(camDist * (1 + Math.Sign(Bridge.F(a, 1)) * 0.1), 3, 16); break;
                case "start": if (built) StartGame(a); break;
                case "size": size = (int)Clamp(Bridge.F(a, 1), 0, SIZES.Length - 1); EmitHud(); break;
                case "slot": SetSlot((int)Bridge.F(a, 1)); break;
                case "craft": DoCraft((int)Bridge.F(a, 1)); break;
                case "eat": DoEat(); break;
                case "assign": Assign(Bridge.S(a, 1)); break;
                case "skipGuide": if (guide.step < Guide.Steps.Length) { guide.step++; UpdateGuide(); EmitHud(); Save(); } break;
                case "trade": DoTrade((int)Bridge.F(a, 1)); break;
                case "closeTrade": CloseTrade(); break;
                case "respawn": Respawn(); break;
                case "view": { bool v = Bridge.B(a, 1); if (fp != v) { fp = v; if (!fp) camPitch = Clamp(camPitch, -0.3, 1.35); EmitHud(); } break; }
                case "lookCfg": lookK = Clamp(Bridge.F(a, 1, 1), 0.3, 3); lookInv = Bridge.B(a, 2) ? -1 : 1; break;
                case "menu": menuOpen = Bridge.B(a, 1); break;
                case "mute": if (sfx != null) sfx.SetMuted(Bridge.B(a, 1)); break;
                case "quality": if (built) Gfx.Apply(Gfx.Parse(Bridge.S(a, 1, "high")), sun, 120f); break;
                case "save": if (started) Save(); break;
            }
        }

        void Look(double dx, double dy)
        {
            if (started) guide.looked += (Math.Abs(dx) + Math.Abs(dy)) * 0.01 * lookK;
            camYaw += dx * 0.01 * lookK;
            camPitch = Clamp(camPitch + dy * 0.01 * lookK * lookInv, fp ? -1.35 : -0.3, fp ? 1.45 : 1.35);
            lastLook = clock;
        }

        // ---- 文字列の読み書き(保存の受け渡し) ----
        static double D(string s, double def = 0) { double v; return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out v) && !double.IsNaN(v) && !double.IsInfinity(v) ? v : def; }
        static Stock ParseStock(string s)
        {
            var st = new Stock();
            if (string.IsNullOrEmpty(s)) return st;
            foreach (var kv in s.Split(','))
            {
                var p = kv.Split(':');
                if (p.Length == 2) { double v = D(p[1], -1); if (v > 0) st[p[0]] = v; }
            }
            return st;
        }
        static string StockStr(Stock s)
        {
            return string.Join(",", s.Where(kv => kv.Value > 1e-4).Select(kv => kv.Key + ":" + (Math.Round(kv.Value * 100) / 100).ToString("0.##", CultureInfo.InvariantCulture)));
        }
        static string Num(double v, int d = 3) { return v.ToString("0." + new string('#', d), CultureInfo.InvariantCulture); }
        static string Esc(string s)
        {
            var sb = new StringBuilder();
            foreach (char ch in s)
            {
                if (ch == '"' || ch == '\\') sb.Append('\\').Append(ch);
                else if (ch < 0x20) sb.Append("\\u").Append(((int)ch).ToString("x4"));
                else sb.Append(ch);
            }
            return sb.ToString();
        }

        /// <summary>start|play|has|found|terrain|-|px,pz|stock|blocks|chopped|ups|hp|food|world|day|bar|step,walked,looked,planted|got|bed|crops|time|up(s,b)|placed</summary>
        void StartGame(string[] a)
        {
            string pl = Bridge.S(a, 1, "survival");
            bool has = Bridge.B(a, 2);
            string F(int i) { return Bridge.S(a, i, ""); }
            tr.Reset();
            blocks.Clear();
            held.Clear();
            lastTerrain = "";
            if (has && F(4).Length > 0 && tr.Decode(F(4))) lastTerrain = F(4);
            if (has && F(8).Length > 0) foreach (var b in blocks.Decode(F(8))) HoldB(b);
            int world = has ? (int)D(F(13), 0) : 0;
            if (!has || world < World.Version)
                foreach (var w in World.WorldBlocks()) { var b = blocks.Add(w.t, w.ix, w.iz, w.yq); if (b != null) HoldB(b); }
            var chopped = new HashSet<int>();
            if (has && F(9).Length > 0) foreach (var s in F(9).Split(',')) { int v; if (int.TryParse(s, out v)) chopped.Add(v); }
            foreach (var t in trees) t.chopped = chopped.Contains(t.id);
            MarkDecosDirty();
            RefreshDirty();
            map_dirty = true;
            var ids = new HashSet<int>();
            if (has && F(3).Length > 0) foreach (var s in F(3).Split(',')) { int v; if (int.TryParse(s, out v)) ids.Add(v); }
            foreach (var o in tviews) { o.got = ids.Contains(o.t.id); o.go.SetActive(!o.got); }
            hinted.Clear();
            RefreshTreasures();
            playTime = has ? D(F(20), 0) : 0;
            play = has ? (F(1).Length > 0 ? F(1) : "survival") : pl;
            if (play != "free") play = "survival";
            ups = new HashSet<string>();
            if (has && F(10).Length > 0) foreach (var u in F(10).Split(',')) if (Array.IndexOf(Items.Upgrades, u) >= 0) ups.Add(u);
            if (has && F(21).Length > 0) { var up = F(21).Split(','); if (up.Length > 0 && up[0] == "1") ups.Add("ironShovel"); if (up.Length > 1 && up[1] == "1") ups.Add("bigBag"); }
            stock = has ? ParseStock(F(7)) : new Stock();
            if (!has) stock = Stock.Of("dates", 4);
            Refill();
            hp = has ? Clamp(D(F(11), 20), 1, 20) : 20; food = has ? Clamp(D(F(12), 20), 0, 20) : 20;
            dead = false; regenT = 0; starveT = 0; knockX = 0; knockZ = 0; hurtFlash = 0;
            bed = null;
            if (has && F(18).Length > 0) { var b2 = F(18).Split(','); if (b2.Length == 2) bed = new[] { D(b2[0]), D(b2[1]) }; }
            tradeVi = -1; tradeOffers = null;
            if (has && F(14).Length > 0 && !double.IsNaN(D(F(14), double.NaN))) dayT = ((D(F(14)) % 1) + 1) % 1; else dayT = 0.27;
            // 下の列
            bar = new string[Items.BarSize];
            var barS = F(15);
            if (has && barS.Length > 0)
            {
                var bp = barS.Split(',');
                for (int i = 0; i < Items.BarSize && i < bp.Length; i++) if (bp[i] == "shovel" || (bp[i].Length > 0 && Items.Name.ContainsKey(bp[i]) && Items.Holdable(bp[i]))) bar[i] = bp[i];
            }
            else if (Free) { for (int i = 0; i < Items.BarSize; i++) bar[i] = Items.FreeBar[i]; }
            else
            {
                bar[0] = "shovel";
                foreach (var k in stock.Keys.ToArray()) if (Items.Holdable(k)) PutInBar(k);
            }
            TidyBar();
            slot = 0;
            guide = new GuideState();
            if (has && F(16).Length > 0)
            {
                var gp = F(16).Split(',');
                if (gp.Length >= 4) { guide.step = (int)D(gp[0]); guide.walked = D(gp[1]); guide.looked = D(gp[2]); guide.planted = D(gp[3]); }
                guide.got = ParseStock(F(17)); guide.placed = ParseStock(Bridge.S(a, 22, ""));
            }
            else if (has) { guide.got = new Stock(stock); guide.walked = 10; guide.looked = 2; }
            picks.Clear();
            eatT = 0; nightWarn = -1;
            farm.Decode(has ? F(19) : "");
            foreach (var c in life.list.ToArray()) if (c.kind != Kind.Villager) life.Remove(c);
            Array.Clear(oreAcc, 0, oreAcc.Length);
            seedAcc = 0; progress = 0; progKey = null;
            done = tviews.All(o => o.got);
            double px = T.Spawn[0], pz = T.Spawn[1];
            if (has && F(6).Length > 0) { var pp = F(6).Split(','); if (pp.Length == 2) { px = D(pp[0], px); pz = D(pp[1], pz); } }
            player = new PlayerState(px, HeightAt(px, pz), pz);
            player.y = GroundP(px, pz);
            camYaw = Math.PI * 0.15; camPitch = 0.38; camDist = 7.5; camDistNow = 7.5;
            prevJump = true;
            started = true;
            terrainChanged = false;
            lastRegion = "";
            CheckRegion(true);
            if (!has) Say(Free ? "自由に建てるモード。材料は減らず、敵も出ません" : "まずは上の「やること」のとおりに進めてみよう", 5);
            farmDirty = true;
            PlaceCamera(0, true);
            EmitHud();
        }

        void Refill()
        {
            if (!Free) return;
            foreach (var k in Items.All) if (Array.IndexOf(Items.Soil, k) < 0 && stock.Get(k) < 500) stock[k] = 999;
        }

        // ====================================================================
        // 場面・世界を作る(見た目は SandsView.cs)
        // ====================================================================
        void Build()
        {
            tr = new Terrain();
            treasures = Treasures.Place(tr);
            solids = new Solids
            {
                wall = (x, z, y) => blocks.count > 0 && blocks.Hits(x, z, PR, y, 1.75, 0.56),
                ceil = (x, z, y) => blocks.count > 0 ? blocks.CeilAt(x, z, PR, y) : double.PositiveInfinity,
                terrain = HeightAt,
            };
            player = new PlayerState(T.Spawn[0], HeightAt(T.Spawn[0], T.Spawn[1]), T.Spawn[1]);
            BuildScene();
            life = new Life(new LifeEnv
            {
                height = HeightAt,
                floor = (x, z, y, rr) => { double t = HeightAt(x, z), b = blocks.FloorAt(x, z, rr, y); return b > t ? b : t; },
                wall = (x, z, y, rr, hh) => blocks.Hits(x, z, rr, y, hh, 0.6),
                lit = (x, z, rr) =>
                {
                    foreach (var b in lightBlocks) { string it = Items.Blocks[b.t].item; if ((it == "torch" || it == "lamp" || it == "furnace" || it == "crystalc") && Math.Abs(b.ix + 0.5 - x) < rr && Math.Abs(b.iz + 0.5 - z) < rr) return true; }
                    return false;
                },
            });
            life.onSpawn = OnCreatureSpawn;
            life.onRemove = OnCreatureRemove;
            // 村の人はコンストラクタの中で生まれるので、見た目はここで作る
            foreach (var c in life.list) OnCreatureSpawn(c);
        }

        // ====================================================================
        // 毎フレーム
        // ====================================================================
#if UNITY_EDITOR
        void EditorKeys()
        {
            double x = (Input.GetKey(KeyCode.D) ? 1 : 0) - (Input.GetKey(KeyCode.A) ? 1 : 0);
            double z = (Input.GetKey(KeyCode.W) ? 1 : 0) - (Input.GetKey(KeyCode.S) ? 1 : 0);
            bool run = Input.GetKey(KeyCode.LeftShift), jump = Input.GetKey(KeyCode.Space);
            if (x != 0 || z != 0 || run || jump || editorWalking) { editorWalking = true; inMx = x; inMz = z; inRun = run; inJump = jump; inDig = Input.GetMouseButton(0); inPile = Input.GetMouseButton(1) && !Input.GetKey(KeyCode.LeftControl); }
            if (Input.GetMouseButton(1) && Input.GetKey(KeyCode.LeftControl)) Look(-Input.GetAxis("Mouse X") * 8f, Input.GetAxis("Mouse Y") * 5f);
            if (Input.GetKeyDown(KeyCode.Return) && !started) StartGame(new[] { "start", "survival", "0" });
        }
        bool editorWalking;
#endif

        void Update()
        {
            if (!built) return;
#if UNITY_EDITOR
            EditorKeys();
#endif
            double dt = Math.Min(Time.deltaTime, 1.0 / 20);
            clock += dt;
            dayT = (dayT + dt / DAY) % 1;
            if (toastCool > 0) toastCool -= dt;
            if (crunchT > 0) crunchT -= dt;
            double mx = inMx, mz = inMz; bool run = inRun, jump = inJump, dig = inDig, pile = inPile;
            if (dead) { mx = 0; mz = 0; run = false; jump = false; dig = false; pile = false; }

            if (started)
            {
                if (!done) playTime += dt;
                bool jumpPressed = jump && !prevJump;
                prevJump = jump;
                bool busy = dig || pile;
                if (!player.onGround && !player.swimming) minVy = Math.Min(minVy, player.vy); else if (player.onGround) minVy = 0;
                bool sneak = inSneak && !player.swimming;
                sneakNow += ((sneak ? 1 : 0) - sneakNow) * Math.Min(1, dt * 12);
                double ox = player.x, oz = player.z;
                string ev = Walker.Step(player, new PlayerInput { mx = mx, mz = mz, run = run && !sneak, jumpPressed = jumpPressed, jumpHeld = jump, camYaw = camYaw, busy = busy, sneak = sneak }, dt, GroundP, solids);
                double moved = Hyp(player.x - ox, player.z - oz);
                if (moved < 1) guide.walked += moved;
                if (ev == "land" && minVy < -16) Damage(Math.Ceiling((-minVy - 16) / 2), "高いところから落ちて");
                if (ev == "land" || player.swimming) minVy = 0;
                if (Math.Abs(knockX) + Math.Abs(knockZ) > 0.05)
                {
                    double nx = player.x + knockX * dt, nz = player.z + knockZ * dt;
                    if (!solids.wall(nx, nz, player.y + 0.05) && GroundP(nx, nz) < player.y + 0.6 && Math.Abs(nx) < T.HALF - 3.2 && Math.Abs(nz) < T.HALF - 3.2) { player.x = nx; player.z = nz; }
                    knockX *= Math.Max(0, 1 - dt * 7); knockZ *= Math.Max(0, 1 - dt * 7);
                }
                if (fp) player.yaw = camYaw + Math.PI;
                foreach (var pl in pillars)
                {
                    if (player.y > pl.top - 0.1) continue;
                    double dx = player.x - pl.x, dz = player.z - pl.z, d = Hyp(dx, dz), min = pl.r + 0.42;
                    if (d < min && d > 1e-6) { player.x = pl.x + dx / d * min; player.z = pl.z + dz / d * min; }
                }
                foreach (var t in nearTrees)
                {
                    if (t.chopped || player.y > HeightAt(t.x, t.z) + t.h * 0.5) continue;
                    double dx = player.x - t.x, dz = player.z - t.z, d = Hyp(dx, dz), min = 0.22 * t.s + PR;
                    if (d < min && d > 1e-6) { player.x = t.x + dx / d * min; player.z = t.z + dz / d * min; }
                }
                if (ev == "jump") S_Jump();
                if (ev == "splash") S_Splash();
                if (ev == "edge") Say("この先は砂嵐で進めない", 2, "edge");
                bool forward = mz > 0.35 && Math.Abs(mx) < 0.5 && !busy && !fp;
                if (forward && clock - lastLook > 2.2 && !pointerLocked)
                {
                    double d = player.yaw + Math.PI - camYaw;
                    while (d > Math.PI) d -= Math.PI * 2;
                    while (d < -Math.PI) d += Math.PI * 2;
                    camYaw += d * Math.Min(1, dt * 0.35);
                }
                PlaceCamera(dt);
                aim = dead ? null : FindAim();
                Act(dt, dig, pile);
                if (!Free && !dead)
                {
                    bool working = mode == "dig" || mode == "break" || mode == "chop" || mode == "hit";
                    food = Math.Max(0, food - dt * (0.022 + (run && player.speed > 1 ? 0.03 : 0) + (working ? 0.025 : 0)));
                    if (food >= 16 && hp < 20) { regenT += dt; if (regenT >= 3) { regenT = 0; hp = Math.Min(20, hp + 1); food = Math.Max(0, food - 0.5); } }
                    else regenT = 0;
                    if (food <= 0)
                    {
                        starveT += dt;
                        if (starveT >= 5) { starveT = 0; if (hp > 1) { hp -= 1; hurtFlash = 0.4; S_Hurt(); } Say("おなかがすいて力が出ない…何か食べよう", 3, "starve"); }
                    }
                    else starveT = 0;
                    if (food < 5 && food > 0) Say("おなかがすいてきた。Q か「食べる」で食べよう", 3, "hungry");
                }
                if (hurtFlash > 0) hurtFlash -= dt;
                bool inVillage = Hyp(player.x - T.VillageX, player.z - T.VillageZ) < T.VillageR;
                life.Manage(dt, player.x, player.z, nightNow, !Free);
                foreach (var e in life.Update(dt, player.x, player.y, player.z, nightNow, !Free, inVillage || dead, clock)) HandleLife(e);
                if (tradeVi >= 0)
                {
                    var v = life.Villager(tradeVi);
                    if (v == null || Hyp(v.x - player.x, v.z - player.z) > 5) CloseTrade();
                }
                farm.Grow(dt);
                farmT -= dt;
                if (farmT <= 0) { farmT = 0.5; if (farm.crops.Count > 0) farmDirty = true; }
                double roof = blocks.CeilAt(player.x, player.z, 0.05, player.y + 0.2);
                cave += ((roof - player.y < 9 ? 1 : 0) - cave) * Math.Min(1, dt * 2.5);
                birdT -= dt; cricketT -= dt;
                if (birdT <= 0) { birdT = 4 + UnityEngine.Random.value * 7; if (nightNow < 0.2 && cave < 0.5 && !player.swimming) S_Bird(); }
                if (cricketT <= 0) { cricketT = 0.7 + UnityEngine.Random.value * 1.8; if (nightNow > 0.5 && cave < 0.5) S_Cricket(); }
                slowT -= dt;
                if (slowT <= 0)
                {
                    slowT = 0.5;
                    nearTrees = trees.Where(t => !t.chopped && Math.Abs(t.x - player.x) < 16 && Math.Abs(t.z - player.z) < 16).ToList();
                    nearFurnace = false;
                    foreach (var b in lightBlocks) if (Items.Blocks[b.t].item == "furnace" && Hyp(b.ix + 0.5 - player.x, b.Y - player.y, b.iz + 0.5 - player.z) < 5) { nearFurnace = true; break; }
                    Refill();
                    UpdateLod(player.x, player.z);
                    CheckRegion(false);
                    UpdateGuide();
                }
                for (int i = picks.Count - 1; i >= 0; i--) { picks[i].Value[1] -= dt; if (picks[i].Value[1] <= 0) picks.RemoveAt(i); }
                if (!Free)
                {
                    if (dayT > 0.7 && dayT < 0.75 && nightWarn != 1) { nightWarn = 1; Say("もうすぐ夜。たいまつのそばや、かこまれた家の中なら安全", 4, "nightsoon"); }
                    else if (dayT > 0.3 && dayT < 0.7) nightWarn = 0;
                }
                double best = double.PositiveInfinity;
                foreach (var o in tviews) { if (o.got) continue; double d = Hyp(o.t.x - player.x, o.t.y - (player.y + 0.5), o.t.z - player.z); if (d < best) best = d; }
                signal = done ? 0 : Math.Pow(Clamp(1 - best / 26, 0, 1), 1.4);
                beepT -= dt;
                if (signal > 0.02 && beepT <= 0) { S_Beep(signal); beepT = Lerp(1.3, 0.09, signal); }
                foreach (var o in tviews)
                {
                    if (o.got || !o.open) continue;
                    double d = Hyp(o.t.x - player.x, o.t.y - (player.y + 0.6), o.t.z - player.z);
                    if (d < 2.3)
                    {
                        int lvBefore = Level;
                        o.got = true; o.go.SetActive(false);
                        int n = Found;
                        if (n == tviews.Count) { done = true; S_Fanfare(); Say("すべてのお宝を掘り出しました!", 4.5); }
                        else
                        {
                            S_Chime();
                            int lv = Level;
                            Say(lv > lvBefore ? o.t.name + "を見つけた!シャベルとバッグが強くなった(" + n + "/" + tviews.Count + ")" : o.t.name + "を見つけた!(" + n + "/" + tviews.Count + ")", 3.4, "got" + o.t.id);
                        }
                        TreasureBurst(o);
                        Save();
                    }
                }
                SetWind(0.035 + Math.Min(0.05, player.y / 500));
            }
            else
            {
                aim = null; mode = null;
                double a = clock * 0.05;
                camPos[0] = Math.Cos(a) * 150; camPos[1] = 46; camPos[2] = Math.Sin(a) * 150;
                SetCameraLook(camPos[0], camPos[1], camPos[2], 0, 8, 0);
                slowT -= dt;
                if (slowT <= 0) { slowT = 0.5; UpdateLod(camPos[0], camPos[2]); }
            }

            // 崩れる計算(1秒に90回)
            simAcc += dt;
            int ns = 0;
            while (simAcc >= 1.0 / 90 && ns < 4) { tr.Step(); simAcc -= 1.0 / 90; ns++; }
            if (ns == 4) simAcc = 0;
            FlowGrains(dt);
            var touched = RefreshDirty();
            if (touched.Count > 0)
            {
                map_dirty = true;
                if (started) RefreshTreasures();
            }
            if (farmDirty) { farmDirty = false; }
            ViewUpdate(dt);
            if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast = null; }

            hudT -= dt; mapT -= dt; saveT -= dt;
            if (hudT <= 0) { hudT = 0.1; EmitHud(); }
            if (mapT <= 0 && started && map_dirty) { mapT = 3; map_dirty = false; EmitMap(); }
            if (saveT <= 0 && started) { saveT = 8; Save(); }
        }
        double simAcc;
        bool map_dirty, farmDirty = true, pointerLocked;

        void Say(string text, double t = 2.6, string key = null)
        {
            key = key ?? text;
            if (key == toastKey && toastCool > 0) return;
            toast = text; toastT = t; toastKey = key; toastCool = t + 1.5;
        }

        // 主人公の足もと(地面か、乗れる高さのブロック)
        double GroundP(double x, double z)
        {
            double t = HeightAt(x, z);
            if (blocks.count == 0) return t;
            double b = blocks.FloorAt(x, z, PR, player.y + 0.56);
            return b > t ? b : t;
        }

        void SetSlot(int i) { slot = ((i % Items.BarSize) + Items.BarSize) % Items.BarSize; progress = 0; progKey = null; eatT = 0; EmitHud(); }
        void PutInBar(string k)
        {
            if (Array.IndexOf(bar, k) >= 0) return;
            int i = Array.IndexOf(bar, null);
            if (i >= 0) bar[i] = k;
        }
        void TidyBar()
        {
            if (Free) return;
            for (int i = 0; i < Items.BarSize; i++) { var it = bar[i]; if (it != null && it != "shovel" && stock.Get(it) < 1) bar[i] = null; }
        }
        void Assign(string it)
        {
            if (it != "shovel" && !Items.Holdable(it)) return;
            int j = Array.IndexOf(bar, it);
            if (j == slot) return;
            if (j >= 0) bar[j] = bar[slot];
            bar[slot] = it;
            EmitHud(); Save();
        }

        // ---- 案内 ----
        void UpdateGuide()
        {
            if (Free) { guideTX = double.NaN; return; }
            if (Guide.Advance(guide, GuideCtxNow()))
            {
                S_Chime();
                Say(guide.step < Guide.Steps.Length ? "できた!次の「やること」へ" : "案内はここまで。あとは自由に遊ぼう", 3.4, "guide" + guide.step);
                Save();
            }
            string tg = guide.step < Guide.Steps.Length ? Guide.Steps[guide.step].target : null;
            guideTX = double.NaN; guideTZ = double.NaN;
            if (tg == "village") { guideTX = T.VillageX; guideTZ = T.VillageZ; }
            else if (tg == "tree")
            {
                double bd = double.PositiveInfinity;
                foreach (var t in trees) { if (t.chopped) continue; double d = Hyp(t.x - player.x, t.z - player.z); if (d < bd) { bd = d; guideTX = t.x; guideTZ = t.z; } }
            }
            else if (tg == "rock")
            {
                if (rockSpots == null)
                {
                    rockSpots = new List<double[]>();
                    for (double z = -T.HALF + 6; z < T.HALF - 6; z += 3) for (double x = -T.HALF + 6; x < T.HALF - 6; x += 3)
                        if (tr.Mat(tr.Idx(x, z)) == T.ROCK && HeightAt(x, z) > T.WATER + 0.3) rockSpots.Add(new[] { x, z });
                }
                double bd = double.PositiveInfinity;
                foreach (var s in rockSpots) { double d = Hyp(s[0] - player.x, s[1] - player.z); if (d < bd) { bd = d; guideTX = s[0]; guideTZ = s[1]; } }
            }
        }
        GuideCtx GuideCtxNow()
        {
            return new GuideCtx { g = guide, stock = stock, ups = ups, found = Found, total = tviews.Count, inVillage = Hyp(player.x - T.VillageX, player.z - T.VillageZ) < T.VillageR };
        }

        // ---- 場所の名前 ----
        string NearestRegion(double lim)
        {
            string best = ""; double bd = lim;
            foreach (var g in T.Regions) { double d = Hyp(g.x - player.x, g.z - player.z); if (d < bd) { bd = d; best = g.name; } }
            return best;
        }
        void CheckRegion(bool silent)
        {
            if (lastRegion.Length > 0)
            {
                var g = T.Regions.FirstOrDefault(q => q.name == lastRegion);
                if (g != null && Hyp(g.x - player.x, g.z - player.z) > 58) lastRegion = "";
            }
            if (lastRegion.Length > 0) return;
            string n = NearestRegion(42);
            if (n.Length == 0) return;
            lastRegion = n;
            if (!silent) Say(n, 2.6, "rg" + n);
        }

        void RefreshTreasures()
        {
            foreach (var o in tviews)
            {
                if (o.got) continue;
                bool open = HeightAt(o.t.x, o.t.z) < o.t.y + 0.12;
                if (open && !o.open) Say("何か見えてきた…(" + o.t.name + "?)", 2.2, "open" + o.t.id);
                o.open = open;
                if (o.glow != null) o.glow.gameObject.SetActive(open);
            }
        }

        // ---- ブロックを地面に結ぶ ----
        double GroundHi(int ix, int iz)
        {
            double hi = double.NegativeInfinity;
            for (int a = 0; a <= 2; a++) for (int b = 0; b <= 2; b++) hi = Math.Max(hi, HeightAt(ix + 0.05 + a * 0.45, iz + 0.05 + b * 0.45));
            return hi;
        }
        void HoldB(Block b)
        {
            if (b.Y > GroundHi(b.ix, b.iz) + 0.3) return;
            tr.Hold(b.ix, b.iz, b.ix + 1, b.iz + 1, 1);
            held.Add(b);
        }
        void UnholdB(Block b) { if (held.Remove(b)) tr.Hold(b.ix, b.iz, b.ix + 1, b.iz + 1, -1); }

        // ====================================================================
        // 視点の先にあるもの
        // ====================================================================
        Aim FindAim()
        {
            double ox = camPos[0], oy = camPos[1], oz = camPos[2], dx = camDir[0], dy = camDir[1], dz = camDir[2];
            double ex = player.x, ey = player.y + 1.3, ez = player.z;
            double maxT = (fp ? 0 : camDistNow) + REACH + 1.5;
            const double STEP = 0.06;
            double px = ox, py = oy, pz = oz;
            double hitT;
            var hitC = life.Ray(ox, oy, oz, dx, dy, dz, maxT, out hitT);
            for (double t = STEP; t <= maxT; t += STEP)
            {
                double x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
                if (hitC != null && t >= hitT)
                {
                    if (Hyp(x - ex, y - ey, z - ez) > REACH + 0.8) break;
                    return new Aim { kind = AimKind.Mob, x = x, y = y, z = z, c = hitC };
                }
                var b = blocks.count > 0 ? blocks.At(x, y, z) : null;
                if (b != null)
                {
                    if (Hyp(x - ex, y - ey, z - ez) > REACH + 0.6) break;
                    double y0 = b.Y, best = double.PositiveInfinity;
                    var n = new[] { 0, 1, 0 };
                    Action<bool, double, double, int[]> face = (cross, d, comp, nn) =>
                    {
                        if (!cross) return;
                        double tt = d / Math.Max(1e-6, Math.Abs(comp));
                        if (tt < best) { best = tt; n = nn; }
                    };
                    face(py >= y0 + 1, Math.Abs(y - (y0 + 1)), dy, new[] { 0, 1, 0 });
                    face(py < y0, Math.Abs(y - y0), dy, new[] { 0, -1, 0 });
                    face(px < b.ix, Math.Abs(x - b.ix), dx, new[] { -1, 0, 0 });
                    face(px >= b.ix + 1, Math.Abs(x - b.ix - 1), dx, new[] { 1, 0, 0 });
                    face(pz < b.iz, Math.Abs(z - b.iz), dz, new[] { 0, 0, -1 });
                    face(pz >= b.iz + 1, Math.Abs(z - b.iz - 1), dz, new[] { 0, 0, 1 });
                    return new Aim { kind = AimKind.Block, x = x, y = y, z = z, b = b, n = n };
                }
                foreach (var tree in nearTrees)
                {
                    if (tree.chopped) continue;
                    double tdx = x - tree.x, tdz = z - tree.z;
                    if (tdx * tdx + tdz * tdz > 0.3) continue;
                    double g = HeightAt(tree.x, tree.z);
                    if (y < g - 0.3 || y > g + tree.h) continue;
                    if (Hyp(x - ex, y - ey, z - ez) > REACH + 0.6) { t = maxT; break; }
                    return new Aim { kind = AimKind.Tree, x = x, y = y, z = z, tree = tree };
                }
                if (y < HeightAt(x, z))
                {
                    double a = t - STEP, bb = t;
                    for (int i = 0; i < 6; i++)
                    {
                        double m = (a + bb) / 2;
                        if (oy + dy * m < HeightAt(ox + dx * m, oz + dz * m)) bb = m; else a = m;
                    }
                    double hx = ox + dx * bb, hz = oz + dz * bb, hy = HeightAt(hx, hz);
                    double hd = Hyp(hx - player.x, hz - player.z), vd = Math.Abs(hy - player.y);
                    if (hd <= REACH && vd < 5.5 && hd > (fp ? 0.25 : 0.6)) return new Aim { kind = AimKind.Ground, x = hx, y = hy, z = hz };
                    break;
                }
                px = x; py = y; pz = z;
            }
            double fx = player.x + Math.Sin(player.yaw) * 2.2, fz = player.z + Math.Cos(player.yaw) * 2.2;
            return new Aim { kind = AimKind.Ground, x = fx, y = HeightAt(fx, fz), z = fz };
        }

        Crop CropAt(Aim a) { return a != null && a.kind == AimKind.Ground ? farm.Near(a.x, a.z, 0.6) : null; }

        struct PlaceT { public int ix, iz, yq; }
        bool PlaceTarget(out PlaceT p)
        {
            p = new PlaceT();
            if (aim == null || aim.kind == AimKind.Tree || aim.kind == AimKind.Mob) return false;
            if (aim.kind == AimKind.Block)
            {
                p = new PlaceT { ix = aim.b.ix + aim.n[0], iz = aim.b.iz + aim.n[2], yq = aim.b.yq + aim.n[1] * 4 };
                return true;
            }
            int ix = (int)Math.Floor(aim.x), iz = (int)Math.Floor(aim.z);
            double lo = double.PositiveInfinity, hi = double.NegativeInfinity;
            for (int a = 0; a <= 2; a++) for (int b = 0; b <= 2; b++)
            {
                double hh = HeightAt(ix + 0.05 + a * 0.45, iz + 0.05 + b * 0.45);
                lo = Math.Min(lo, hh); hi = Math.Max(hi, hh);
            }
            int yq = (int)T.Round((lo + hi) / 2 * 4);
            var col = blocks.Column(ix, iz);
            if (col != null) foreach (var b in col) if (Math.Abs(b.yq - yq) < 4) yq = b.yq + 4;
            p = new PlaceT { ix = ix, iz = iz, yq = yq };
            return true;
        }
        bool CanPlace(PlaceT p, int t)
        {
            var col = blocks.Column(p.ix, p.iz);
            if (col != null && col.Any(b => Math.Abs(b.yq - p.yq) < 4)) return false;
            double y0 = p.yq * 0.25;
            if (Items.Blocks[t].solid && player.x + PR > p.ix && player.x - PR < p.ix + 1 && player.z + PR > p.iz && player.z - PR < p.iz + 1 && y0 < player.y + 1.8 && y0 + 1 > player.y) return false;
            double cx = p.ix + 0.5, cy = y0 + 0.5, cz = p.iz + 0.5;
            if (Hyp(cx - player.x, cy - (player.y + 1.2), cz - player.z) > REACH + 1) return false;
            if (Math.Abs(cx) > T.HALF - 4 || Math.Abs(cz) > T.HALF - 4 || y0 > 120 || y0 < -20) return false;
            return true;
        }

        // ====================================================================
        // 掘る・こわす・木を切る・盛る・置く
        // ====================================================================
        void Add(string k, double v)
        {
            stock.Add(k, v);
            if (v <= 0) return;
            guide.got.Add(k, v);
            int i = picks.FindIndex(p => p.Key == k);
            double n = v;
            if (i >= 0) { n += picks[i].Value[0]; picks.RemoveAt(i); }
            picks.Add(new KeyValuePair<string, double[]>(k, new[] { n, 2.6 }));
            if (Items.Holdable(k)) PutInBar(k);
        }

        Block BedBlock()
        {
            if (bed == null) return null;
            var col = blocks.Column((int)Math.Floor(bed[0]), (int)Math.Floor(bed[1]));
            return col == null ? null : col.FirstOrDefault(b => Items.Blocks[b.t].item == "bed");
        }
        void OpenChest(Block b)
        {
            var loot = World.ChestLoot(b.ix, b.iz);
            UnholdB(b);
            blocks.Remove(b);
            foreach (var kv in loot) Add(kv.Key, kv.Value);
            Burst(b.ix + 0.5, b.Y + 0.7, b.iz + 0.5, 0xf2c94c, 50, 0.07);
            S_Chime();
            Say("宝箱をあけた: " + StockText(loot), 4, "chest" + b.ix + "," + b.iz);
            Save();
        }
        void UseBed(Block b)
        {
            bed = new[] { b.ix + 0.5, b.iz + 0.5 };
            if (nightNow > 0.35)
            {
                dayT = 0.27;
                life.CrumbleAll(new List<LifeEvent>());
                if (!Free) hp = Math.Min(20, hp + 6);
                S_Sleep();
                Say("ぐっすり眠って朝になった。ここが目をさます場所になった", 3.6, "sleep");
            }
            else Say("ここを目をさます場所にした(夜に使うと朝まで眠れます)", 3, "bedset");
            Save();
        }
        static string StockText(Stock s) { return string.Join("・", s.Select(kv => Items.Name[kv.Key] + Math.Round(kv.Value))); }
        bool CanPay(Stock g) { return Free || g.All(kv => stock.Get(kv.Key) >= kv.Value - 1e-6); }
        void OpenTrade(int vi)
        {
            tradeVi = vi; tradeOffers = LifeDefs.Villagers[vi].offers;
            menuOpen = true;
            S_Squeak();
            EmitHud();
        }
        void CloseTrade()
        {
            if (tradeVi < 0) return;
            tradeVi = -1; tradeOffers = null; menuOpen = false;
            EmitHud();
        }
        static readonly string[] DIRS = { "北", "北東", "東", "南東", "南", "南西", "西", "北西" };
        bool GiveHint()
        {
            TV best = null; double bd = double.PositiveInfinity;
            foreach (var o in tviews)
            {
                if (o.got || hinted.Contains(o.t.id)) continue;
                double d = Hyp(o.t.x - player.x, o.t.z - player.z);
                if (d < bd) { bd = d; best = o; }
            }
            if (best == null) return false;
            hinted.Add(best.t.id);
            double ang = Math.Atan2(best.t.x - player.x, -(best.t.z - player.z));
            int di = (((int)Math.Round(ang / (Math.PI / 4)) % 8) + 8) % 8;
            Say("「" + DIRS[di] + "へ" + Math.Round(bd) + "mほどの砂の下に、何かが眠っている」地図に印をつけた", 5, "hint");
            return true;
        }
        void DoTrade(int i)
        {
            if (tradeVi < 0) return;
            var offs = LifeDefs.Villagers[tradeVi].offers;
            if (i < 0 || i >= offs.Length) return;
            var o = offs[i];
            if (o == null || !CanPay(o.give)) return;
            if (o.hint) { if (!GiveHint()) { Say("「もう砂の下には何も眠っていないようだ」", 3, "nohint"); return; } }
            else foreach (var kv in o.get) Add(kv.Key, kv.Value);
            if (!Free) foreach (var kv in o.give) stock[kv.Key] = Math.Max(0, stock.Get(kv.Key) - kv.Value);
            Refill();
            S_Trade();
            if (!o.hint) Say(StockText(o.get) + "を受けとった", 2, "traded" + i);
            Save(); EmitHud();
        }

        void Act(double dt, bool dig, bool pile)
        {
            mode = null;
            if (placeCool > 0) placeCool -= dt;
            if (hitCool > 0) hitCool -= dt;
            bool press = pile && !prevPile;
            prevPile = pile;
            if (!dig) reapLock = false;
            if (aim == null || menuOpen) { progress = 0; progKey = null; return; }
            // 生き物: たたく、集落の人とは話す
            if (aim.kind == AimKind.Mob)
            {
                progress = 0; progKey = null;
                var c = aim.c;
                if (dig)
                {
                    mode = "hit";
                    if (c.kind == Kind.Villager) { Say(LifeDefs.Villagers[c.vi].name + "です。右クリック(置く)で話しかけよう", 2.4, "vtalk"); return; }
                    if (hitCool > 0) return;
                    hitCool = 0.45;
                    double dmg = ups.Contains("ironSword") ? 3 : ups.Contains("stoneSword") ? 2 : 1;
                    S_Hit();
                    Burst(c.x, c.y + LifeDefs.BodyH(c.kind) * 0.6, c.z, c.kind == Kind.Shade ? 0x3a2e3c : 0xc8a676, 14, 0.06);
                    if (c.kind != Kind.Shade) S_Squeak();
                    if (life.Hurt(c, dmg, player.x, player.z))
                    {
                        var drop = LifeDefs.Drops(c.kind);
                        foreach (var kv in drop) Add(kv.Key, kv.Value);
                        Burst(c.x, c.y + 0.8, c.z, c.kind == Kind.Shade ? 0x4a3a50 : 0xd8c39a, c.kind == Kind.Shade ? 70 : 30, 0.09);
                        if (c.kind == Kind.Shade) S_Crumble();
                        Say(LifeDefs.Name(c.kind) + "をたおした(" + StockText(drop) + ")", 2.4, "kill" + c.kind);
                        Save();
                    }
                    return;
                }
                if (press && c.kind == Kind.Villager) OpenTrade(c.vi);
                return;
            }
            if (press && aim.kind == AimKind.Block)
            {
                string it = Items.Blocks[aim.b.t].item;
                if (it == "bed") { UseBed(aim.b); return; }
                if (it == "chest") { OpenChest(aim.b); return; }
            }
            if (dig && aim.kind == AimKind.Block && Items.Blocks[aim.b.t].item == "chest") { OpenChest(aim.b); return; }
            if (dig && aim.kind == AimKind.Block)
            {
                mode = "break";
                var b = aim.b; var def = Items.Blocks[b.t];
                if (progKey != b) { progKey = b; progress = 0; }
                progress += dt * (ups.Contains("ironShovel") ? 1.6 : 1) * (Free ? 3 : 1) / (0.2 + def.hard * 1.1);
                if (crunchT <= 0) { S_Knock(def.hard); crunchT = 0.22; }
                if (progress >= 1)
                {
                    progress = 0; progKey = null;
                    if (def.item == "bed" && bed != null && Math.Floor(bed[0]) == b.ix && Math.Floor(bed[1]) == b.iz) bed = null;
                    UnholdB(b);
                    blocks.Remove(b);
                    if (def.drop != null) foreach (var kv in def.drop) Add(kv.Key, kv.Value);
                    else Add(def.item, 1);
                    if (def.item == "crystalc") { S_Clink(); Say("水晶を2個手に入れた", 1.8, "crystalc"); }
                    Burst(b.ix + 0.5, b.Y + 0.5, b.iz + 0.5, def.color, 40);
                    S_Crunch(1, 0.3);
                }
                return;
            }
            if (dig && aim.kind == AimKind.Tree)
            {
                mode = "chop";
                var tree = aim.tree;
                if (progKey != tree) { progKey = tree; progress = 0; }
                progress += dt * (ups.Contains("ironShovel") ? 1.5 : 1) / (0.6 + tree.wood * 0.18);
                if (crunchT <= 0) { S_Knock(0.45); crunchT = 0.3; Burst(aim.x, aim.y, aim.z, 0x8a6a45, 8, 0.05); }
                if (progress >= 1)
                {
                    progress = 0; progKey = null;
                    tree.chopped = true;
                    MarkDecosDirty();
                    Add("wood", tree.wood);
                    if (tree.kind == 0) Add("dates", 2);
                    double g = HeightAt(tree.x, tree.z);
                    Burst(tree.x, g + tree.h * 0.6, tree.z, tree.kind == 2 ? 0x7a6650 : 0x5f8236, 70, 0.1);
                    S_Crunch(0.4, 0.3);
                    Say(tree.kind == 0 ? "木を" + tree.wood + "本と、ナツメヤシの実を2個手に入れた" : "木を" + tree.wood + "本手に入れた(持ち物 " + Math.Round(stock.Get("wood")) + "本)", 2.2, "wood");
                    Save();
                }
                return;
            }
            progress = 0; progKey = null;
            if (dig)
            {
                if (aim.kind != AimKind.Ground || reapLock) return;
                var crop = CropAt(aim);
                if (crop != null)
                {
                    mode = "reap"; reapLock = true;
                    farm.Take(crop);
                    farmDirty = true;
                    if (crop.g >= 1)
                    {
                        int sd = 1 + (UnityEngine.Random.value < 0.5f ? 1 : 0);
                        Add("wheat", 2); Add("seeds", sd);
                        Say("砂麦を2つ、種を" + sd + "つ手に入れた", 2, "reap");
                    }
                    else { Add("seeds", 1); Say("まだ育っていなかった(種が1つもどった)", 2, "reap0"); }
                    Burst(crop.x, HeightAt(crop.x, crop.z) + 0.5, crop.z, crop.g >= 1 ? 0xe0b64a : 0x6f9a3a, 20, 0.05);
                    S_Crunch(0.3, 0.2);
                    Save();
                    return;
                }
                mode = "dig";
                double rr = SIZES[size], area = Math.PI * rr * rr / 2;
                double room = Math.Max(0, Cap - Items.SoilOf(stock));
                int k = tr.Idx(aim.x, aim.z), m0 = tr.Mat(k);
                int ore = m0 == T.ROCK ? T.OreAt(aim.x, tr.h[k] - 0.15, aim.z) : 0;
                var vols = tr.Dig(aim.x, aim.z, rr, VolRate / area * dt, room);
                double soil = vols[0] + vols[1] + vols[2] + vols[3], total = soil + vols[4];
                if (total <= 1e-5)
                {
                    if (m0 == T.ROCK)
                    {
                        Say("ここから下はかたい岩盤で掘れません", 1.8, "bed");
                        if (crunchT <= 0) { S_Clink(); crunchT = 0.3; }
                    }
                    else if (room <= 0.01) Say("バッグがいっぱい。右クリックで土を盛るか、持ち物(E)でブロックにしよう", 3, "full");
                    return;
                }
                Add("sand", vols[0] + vols[1]); Add("dirt", vols[2]); Add("clay", vols[3]); Add("stone", vols[4]);
                seedAcc += vols[2];
                if (seedAcc >= 1.4) { seedAcc -= 1.4; Add("seeds", 1); Say("土の中から砂麦の種が出てきた", 2, "seed"); }
                if (ore > 0 && vols[4] > 0)
                {
                    oreAcc[ore] += vols[4];
                    while (oreAcc[ore] >= ORE_VOL)
                    {
                        oreAcc[ore] -= ORE_VOL;
                        Add(ORE_ITEM[ore], 1);
                        S_Clink();
                        Say(T.OreName[ore] + "を手に入れた!(" + Math.Round(stock.Get(ORE_ITEM[ore])) + "個)", 2, "ore" + ore);
                    }
                }
                terrainChanged = true;
                int mm = 0;
                for (int i = 1; i < 5; i++) if (vols[i] > vols[mm]) mm = i;
                DigGrains(aim, rr, total, mm, ore > 0 && vols[4] > soil ? ore : 0);
                if (crunchT <= 0) { if (mm == T.ROCK) S_Knock(0.9); else S_Crunch(mm >= 2 ? 1 : 0, 0.22); crunchT = 0.24; }
                return;
            }
            if (!pile) { eatT = 0; return; }
            string item = HeldItem();
            if (item != null && item != "shovel" && Items.Food.ContainsKey(item))
            {
                mode = "eat";
                if (Free) { Say("自由に建てるモードでは、おなかはへりません", 2, "eatfree"); return; }
                if (food >= 19.5) { Say("おなかはいっぱい", 1.6, "full"); return; }
                eatT += dt;
                progress = Math.Min(1, eatT / 0.9);
                if (crunchT <= 0) { S_Crunch(0.2, 0.12); crunchT = 0.22; }
                if (eatT >= 0.9) { eatT = 0; progress = 0; EatItem(item); }
                return;
            }
            if (item == null) return;
            if (item == "seeds")
            {
                mode = "plant";
                if (placeCool > 0 || aim.kind != AimKind.Ground) return;
                if (stock.Get("seeds") < 1) { Say("砂麦の種がありません。土を掘るか、集落の人と交換しよう", 2.6, "noseed"); return; }
                int k = tr.Idx(aim.x, aim.z);
                if (!Farm.Farmable(tr.Mat(k)) || HeightAt(aim.x, aim.z) < T.WATER + 0.05) { Say("種は砂か土の上に植えられます", 2, "nofarm"); return; }
                bool wet = false;
                for (int i = 0; i < 8 && !wet; i++) { double an = i / 8.0 * Math.PI * 2; if (HeightAt(aim.x + Math.Cos(an) * 4, aim.z + Math.Sin(an) * 4) < T.WATER) wet = true; }
                if (farm.Plant(aim.x, aim.z, wet) == null) return;
                if (!Free) stock["seeds"] = stock.Get("seeds") - 1;
                guide.planted++;
                farmDirty = true;
                placeCool = 0.25;
                S_Place();
                Burst(aim.x, aim.y + 0.1, aim.z, 0x86583a, 8, 0.04);
                if (wet) Say("水べの畑は早く育つ", 2, "wet");
                return;
            }
            if (item != "shovel")
            {
                if (!Items.IsBlockItem(item)) return;
                mode = "place";
                if (placeCool > 0) return;
                if (stock.Get(item) < 1) { Say(Items.Name[item] + "がありません。持ち物(E)で作れます", 2.4, "none" + item); return; }
                int t = Items.BlockOf(item);
                PlaceT p;
                if (!PlaceTarget(out p) || !CanPlace(p, t)) return;
                var b = blocks.Add(t, p.ix, p.iz, p.yq);
                if (b == null) return;
                if (!Free) stock[item] = stock.Get(item) - 1;
                guide.placed.Add(item, 1);
                HoldB(b);
                placeCool = 0.22;
                S_Place();
                Burst(p.ix + 0.5, p.yq * 0.25, p.iz + 0.5, 0xd8c39a, 10, 0.05);
                return;
            }
            if (aim.kind != AimKind.Ground) { Say("土はブロックの上には盛れません", 1.6, "noPile"); return; }
            mode = "pile";
            double have = Free ? 50 : Items.SoilOf(stock);
            if (have <= 0.01) { Say("バッグが空です。まず掘ろう", 2, "empty"); return; }
            double r2 = SIZES[size], area2 = Math.PI * r2 * r2 / 2;
            double v = tr.Pile(aim.x, aim.z, r2, VolRate * 1.5 / area2 * dt, have);
            if (v <= 1e-5) return;
            if (!Free) Items.TakeSoil(stock, v);
            terrainChanged = true;
            PileGrains(aim, r2, v);
            if (crunchT <= 0) { S_Crunch(0, 0.12); crunchT = 0.2; }
        }

        // ---- 体力・食べる・倒れる ----
        void Damage(double n, string why)
        {
            if (Free || dead || n <= 0) return;
            hp = Math.Max(0, hp - n);
            hurtFlash = 0.5;
            S_Hurt();
            if (hp <= 0)
            {
                dead = true;
                CloseTrade();
                Say(why + "倒れてしまった", 999, "dead");
                Save();
            }
            EmitHud();
        }
        void HandleLife(LifeEvent e)
        {
            if (e.type == "attack")
            {
                Damage(e.dmg, "スナカゲにおそわれて");
                knockX = e.kx * 8; knockZ = e.kz * 8;
                Burst(player.x, player.y + 1.2, player.z, 0x3a2e3c, 18, 0.06);
            }
            else if (e.type == "growl") S_Growl();
            else
            {
                Burst(e.x, e.y, e.z, 0x7a6a62, 60, 0.08);
                if (Hyp(e.x - player.x, e.z - player.z) < 30) S_Crumble();
            }
        }
        void EatItem(string k)
        {
            if (stock.Get(k) < 1) return;
            stock[k] = stock.Get(k) - 1;
            food = Math.Min(20, food + Items.Food[k]);
            S_Eat();
            Say(Items.Name[k] + "を食べた", 1.8, "ate" + k);
            TidyBar();
            EmitHud();
        }
        void DoEat()
        {
            if (!started || dead) return;
            if (Free) { Say("自由に建てるモードでは、おなかはへりません", 2, "eatfree"); return; }
            if (food >= 19.5) { Say("おなかはいっぱい", 1.6, "full"); return; }
            var have = Items.Food.Keys.Where(k => stock.Get(k) >= 1).ToList();
            if (have.Count == 0) { Say("食べものがありません。動物、畑の砂麦、ヤシの木からとれます", 3, "nofood"); return; }
            double need = 20 - food;
            have.Sort((a, b) => Items.Food[b].CompareTo(Items.Food[a]));
            string k2 = have.FirstOrDefault(o => Items.Food[o] <= need + 1) ?? have[have.Count - 1];
            stock[k2] = stock.Get(k2) - 1;
            food = Math.Min(20, food + Items.Food[k2]);
            S_Eat();
            Say(Items.Name[k2] + "を食べた", 1.8, "ate" + k2);
            EmitHud();
        }
        void Respawn()
        {
            if (!dead) return;
            var bb = BedBlock();
            if (bb == null) bed = null;
            double x = bb != null ? bb.ix + 0.5 + 1.1 : T.Spawn[0], z = bb != null ? bb.iz + 0.5 : T.Spawn[1];
            player = new PlayerState(x, HeightAt(x, z), z);
            player.y = GroundP(x, z);
            hp = 20; food = Math.Max(food, 14);
            foreach (var k in Items.Soil) stock.Remove(k);
            dead = false; knockX = 0; knockZ = 0; minVy = 0;
            toast = null; toastT = 0; toastKey = "";
            Say(bb != null ? "寝床で目をさました。バッグの土はなくなった" : "キャンプで目をさました。バッグの土はなくなった", 3.4, "respawn");
            Save(); EmitHud();
        }
        void DoCraft(int i)
        {
            bool ok = false;
            if (i >= 0 && i < Items.Recipes.Length)
            {
                var rc = Items.Recipes[i];
                if (!(Items.IsUpgrade(rc.@out) && ups.Contains(rc.@out)))
                {
                    if (rc.furnace && !nearFurnace && !Free) Say("炉のそば(5m 以内)で作れます", 2.4, "needFurnace");
                    else
                    {
                        if (Free) { if (!Items.IsUpgrade(rc.@out)) stock.Add(rc.@out, rc.n); }
                        else if (!Items.Craft(stock, rc)) { Bridge.Emit("{\"t\":\"craft\",\"ok\":false}"); return; }
                        if (Items.IsUpgrade(rc.@out)) ups.Add(rc.@out);
                        else
                        {
                            guide.got.Add(rc.@out, rc.n);
                            if (Items.Holdable(rc.@out)) PutInBar(rc.@out);
                            int j = picks.FindIndex(p => p.Key == rc.@out);
                            double n = rc.n;
                            if (j >= 0) { n += picks[j].Value[0]; picks.RemoveAt(j); }
                            picks.Add(new KeyValuePair<string, double[]>(rc.@out, new[] { n, 2.6 }));
                        }
                        UpdateGuide(); Refill(); S_Clink(); Save();
                        ok = true;
                    }
                }
            }
            Bridge.Emit("{\"t\":\"craft\",\"ok\":" + (ok ? "true" : "false") + "}");
            EmitHud();
        }

        // ====================================================================
        // ページへ送る
        // ====================================================================
        void EmitHud()
        {
            if (!built) return;
            double h = (dayT * 24 + 24) % 24;
            int hh = (int)Math.Floor(h), mm = (int)Math.Floor((h - hh) * 60);
            string part = h < 5 ? "夜" : h < 8 ? "朝" : h < 16 ? "昼" : h < 19 ? "夕方" : "夜";
            TidyBar();
            var sb = new StringBuilder("{\"t\":\"hud\"");
            sb.Append(",\"started\":").Append(started ? "true" : "false");
            sb.Append(",\"found\":").Append(Found).Append(",\"total\":").Append(tviews.Count);
            sb.Append(",\"time\":").Append(Num(playTime, 2));
            sb.Append(",\"clock\":\"").Append(hh).Append(':').Append(mm.ToString("00")).Append("\",\"part\":\"").Append(part).Append('"');
            sb.Append(",\"bag\":").Append(Num(Items.SoilOf(stock), 3)).Append(",\"cap\":").Append(Num(Cap, 1)).Append(",\"level\":").Append(Level);
            sb.Append(",\"size\":").Append(size).Append(",\"signal\":").Append(Num(signal, 3));
            sb.Append(",\"aim\":").Append(AimJson());
            sb.Append(",\"toast\":").Append(toast != null ? "\"" + Esc(toast) + "\"" : "null");
            sb.Append(",\"done\":").Append(done ? "true" : "false").Append(",\"swimming\":").Append(player != null && player.swimming ? "true" : "false");
            sb.Append(",\"mode\":").Append(mode != null ? "\"" + mode + "\"" : "null");
            sb.Append(",\"foundIds\":[").Append(string.Join(",", tviews.Where(o => o.got).Select(o => o.t.id.ToString()))).Append(']');
            sb.Append(",\"slot\":").Append(slot).Append(",\"stock\":").Append(StockJson(stock));
            sb.Append(",\"fp\":").Append(fp ? "true" : "false").Append(",\"progress\":").Append(Num(progress, 3));
            sb.Append(",\"ironShovel\":").Append(ups.Contains("ironShovel") ? "true" : "false").Append(",\"bigBag\":").Append(ups.Contains("bigBag") ? "true" : "false");
            sb.Append(",\"blocks\":").Append(blocks.count);
            sb.Append(",\"play\":\"").Append(play).Append("\",\"hp\":").Append(Num(hp, 1)).Append(",\"food\":").Append(Num(food, 1));
            sb.Append(",\"dead\":").Append(dead ? "true" : "false").Append(",\"nearFurnace\":").Append(nearFurnace ? "true" : "false");
            sb.Append(",\"trade\":").Append(TradeJson());
            sb.Append(",\"ups\":[").Append(string.Join(",", ups.Select(u => "\"" + u + "\""))).Append(']');
            sb.Append(",\"cave\":").Append(cave > 0.5 ? "true" : "false").Append(",\"night\":").Append(nightNow > 0.4 ? "true" : "false");
            sb.Append(",\"bar\":[").Append(string.Join(",", bar.Select(b => b == null ? "null" : "\"" + b + "\""))).Append(']');
            sb.Append(",\"picks\":[").Append(string.Join(",", picks.Select(p => "{\"item\":\"" + p.Key + "\",\"n\":" + Num(p.Value[0], 3) + "}"))).Append(']');
            // 「やること」
            string g = "null";
            if (!Free && started && guide.step < Guide.Steps.Length)
            {
                string prog = Guide.Steps[guide.step].prog != null ? Guide.Steps[guide.step].prog(GuideCtxNow()) : null;
                string dirS = "null", distS = "null";
                if (!double.IsNaN(guideTX))
                {
                    double dx = guideTX - player.x, dz = guideTZ - player.z, dist = Hyp(dx, dz);
                    distS = Num(dist, 1);
                    if (dist >= 4) { double ang = Math.Atan2(-dx, -dz) - camYaw; while (ang > Math.PI) ang -= Math.PI * 2; while (ang < -Math.PI) ang += Math.PI * 2; dirS = Num(ang, 3); }
                }
                g = "{\"i\":" + guide.step + ",\"prog\":" + (prog != null ? "\"" + Esc(prog) + "\"" : "null") + ",\"dir\":" + dirS + ",\"dist\":" + distS + "}";
            }
            sb.Append(",\"guide\":").Append(g);
            // ミニマップ用
            if (player != null) sb.Append(",\"px\":").Append(Num(player.x, 2)).Append(",\"pz\":").Append(Num(player.z, 2)).Append(",\"yaw\":").Append(Num(player.yaw, 3));
            sb.Append(",\"mobs\":[").Append(string.Join(",", life.list.Select(c => "[" + Num(c.x, 1) + "," + Num(c.z, 1) + "," + (int)c.kind + "]"))).Append(']');
            sb.Append(",\"opens\":[").Append(string.Join(",", tviews.Where(o => !o.got && o.open).Select(o => "[" + Num(o.t.x, 1) + "," + Num(o.t.z, 1) + "]"))).Append(']');
            sb.Append(",\"hints\":[").Append(string.Join(",", tviews.Where(o => !o.got && hinted.Contains(o.t.id)).Select(o => "[" + Num(o.t.x, 1) + "," + Num(o.t.z, 1) + "]"))).Append(']');
            sb.Append(",\"gt\":").Append(double.IsNaN(guideTX) ? "null" : "[" + Num(guideTX, 1) + "," + Num(guideTZ, 1) + "]");
            sb.Append(",\"hurt\":").Append(Num(Math.Max(0, hurtFlash), 2));
            sb.Append('}');
            Bridge.Emit(sb.ToString());
        }
        static string StockJson(Stock s)
        {
            return "{" + string.Join(",", s.Where(kv => kv.Value > 1e-6).Select(kv => "\"" + kv.Key + "\":" + Num(kv.Value, 3))) + "}";
        }
        string AimJson()
        {
            if (aim == null || !started) return "null";
            string what; double depth = 0;
            if (aim.kind == AimKind.Block) what = Items.Name[Items.Blocks[aim.b.t].item];
            else if (aim.kind == AimKind.Tree) what = TREE_NAME[aim.tree.kind];
            else if (aim.kind == AimKind.Mob) what = aim.c.kind == Kind.Villager ? LifeDefs.Villagers[aim.c.vi].name : LifeDefs.Name(aim.c.kind);
            else
            {
                var crop = CropAt(aim);
                if (crop != null) what = crop.g >= 1 ? "砂麦(実った)" : "砂麦(育ち " + Math.Floor(crop.g * 100) + "%)";
                else
                {
                    int k = tr.Idx(aim.x, aim.z), m = tr.Mat(k);
                    what = T.MatName[m];
                    if (m == T.ROCK) { int o = T.OreAt(aim.x, tr.h[k] - 0.15, aim.z); if (o > 0) what = T.OreName[o] + "の鉱脈"; }
                    depth = Math.Max(0, Math.Round((tr.h0[k] - tr.h[k]) * 10) / 10);
                }
            }
            return "{\"what\":\"" + Esc(what) + "\",\"depth\":" + Num(depth, 1) + "}";
        }
        string TradeJson()
        {
            if (tradeVi < 0) return "null";
            var offers = tradeOffers.Select(o => "{\"give\":\"" + Esc(StockText(o.give)) + "\",\"get\":\"" + Esc(o.hint ? "お宝のありか" : StockText(o.get)) + "\",\"ok\":" + (CanPay(o.give) ? "true" : "false") + "}");
            return "{\"vi\":" + tradeVi + ",\"name\":\"" + Esc(LifeDefs.Villagers[tradeVi].name) + "\",\"offers\":[" + string.Join(",", offers) + "]}";
        }

        void Save()
        {
            if (!started) return;
            var sb = new StringBuilder("{\"t\":\"save\"");
            sb.Append(",\"found\":[").Append(string.Join(",", tviews.Where(o => o.got).Select(o => o.t.id.ToString()))).Append(']');
            sb.Append(",\"time\":").Append(Num(Math.Round(playTime * 10) / 10, 1));
            sb.Append(",\"pos\":[").Append(Num(Math.Round(player.x * 10) / 10, 1)).Append(',').Append(Num(Math.Round(player.z * 10) / 10, 1)).Append(']');
            var st = new Stock();
            foreach (var kv in stock) if (kv.Value > 1e-4) st[kv.Key] = Math.Round(kv.Value * 100) / 100;
            sb.Append(",\"stock\":").Append(StockJson(st));
            sb.Append(",\"chopped\":[").Append(string.Join(",", trees.Where(t => t.chopped).Select(t => t.id.ToString()))).Append(']');
            sb.Append(",\"up\":{\"shovel\":").Append(ups.Contains("ironShovel") ? "true" : "false").Append(",\"bag\":").Append(ups.Contains("bigBag") ? "true" : "false").Append('}');
            sb.Append(",\"ups\":[").Append(string.Join(",", ups.Select(u => "\"" + u + "\""))).Append(']');
            sb.Append(",\"play\":\"").Append(play).Append("\",\"hp\":").Append(Num(Math.Round(hp * 10) / 10, 1)).Append(",\"food\":").Append(Num(Math.Round(food * 10) / 10, 1));
            sb.Append(",\"world\":").Append(World.Version);
            sb.Append(",\"day\":").Append(Num(Math.Round(dayT * 1000) / 1000, 3));
            sb.Append(",\"bar\":[").Append(string.Join(",", bar.Select(b => b == null ? "null" : "\"" + b + "\""))).Append(']');
            sb.Append(",\"guide\":{\"step\":").Append(guide.step).Append(",\"walked\":").Append(Math.Round(guide.walked)).Append(",\"looked\":").Append(Num(Math.Round(guide.looked * 10) / 10, 1))
              .Append(",\"got\":").Append(StockJson(guide.got)).Append(",\"placed\":").Append(StockJson(guide.placed)).Append(",\"planted\":").Append(Num(guide.planted, 0)).Append('}');
            if (blocks.count > 0) sb.Append(",\"blocks\":\"").Append(Esc(blocks.Encode())).Append('"');
            if (bed != null) sb.Append(",\"bed\":[").Append(Num(bed[0], 2)).Append(',').Append(Num(bed[1], 2)).Append(']');
            if (farm.crops.Count > 0) sb.Append(",\"crops\":\"").Append(Esc(farm.Encode())).Append('"');
            if (terrainChanged || lastTerrain.Length > 0)
            {
                if (terrainChanged) { lastTerrain = tr.Encode(); terrainChanged = false; }
                sb.Append(",\"terrain\":\"").Append(Esc(lastTerrain)).Append('"');
            }
            sb.Append('}');
            Bridge.Emit(sb.ToString());
        }
    }
}
