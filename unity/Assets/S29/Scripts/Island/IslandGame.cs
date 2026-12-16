using System.Collections.Generic;
using System.Text;
using UnityEngine;
using W = S29.Island.IslandWorld;

namespace S29.Island
{
    /// <summary>
    /// ひかりの島(Unity 版)。地形・置き物・草木・昼と夜・主人公・カメラ・音・ページとのやりとり。
    /// 操作(キーボード・タッチ・ゲームパッド・マウスの視点)はページ側でまとめ、"in" と "look" で受け取る。
    /// HUD・ミニマップ・セーブの保存はページ側の React が受け持つので、ここからは "hud" と "save" を送るだけ。
    /// 計算は three.js 版と同じ座標で行い、描くときに Sp.U で Unity の座標へ移す。
    /// </summary>
    public class IslandGame : MonoBehaviour
    {
        const float DAY = 300f; // 1日の長さ(秒)

        // ---- 時間帯の色(太陽の高さで補間。色は Linear で持つ) ----
        struct Mood { public Color top, hor, light, amb; public float li, hemi; }
        static Mood MkMood(int top, int hor, int light, float li, float hemi, int amb)
        {
            return new Mood { top = Mx.Hex(top).linear, hor = Mx.Hex(hor).linear, light = Mx.Hex(light).linear, li = li, hemi = hemi, amb = Mx.Hex(amb).linear };
        }
        static readonly float[] MoodE = { -0.35f, -0.05f, 0.06f, 0.3f, 1f };
        static readonly Mood[] Moods =
        {
            MkMood(0x040817, 0x0f1a38, 0x7f9cff, 0.45f, 0.35f, 0x2a3a6a),
            MkMood(0x1a1f4a, 0x5a3a6a, 0x9fb0ff, 0.3f, 0.45f, 0x4a4070),
            MkMood(0x3a4690, 0xff9a62, 0xffad70, 1.6f, 0.75f, 0xb07a80),
            MkMood(0x3f7fd6, 0xb6dbf5, 0xfff1dc, 2.7f, 1.05f, 0x9fc2e8),
            MkMood(0x2f6fd0, 0xc4e2f7, 0xfffaf0, 3.0f, 1.1f, 0xa8cdf0),
        };
        static Mood MoodAt(float e)
        {
            for (int i = 0; i < Moods.Length - 1; i++)
            {
                float a = MoodE[i], b = MoodE[i + 1];
                if (e <= b || i == Moods.Length - 2)
                {
                    float t = Mx.Clamp((e - a) / (b - a), 0, 1);
                    Mood A = Moods[i], B = Moods[i + 1];
                    return new Mood
                    {
                        top = Color.Lerp(A.top, B.top, t), hor = Color.Lerp(A.hor, B.hor, t), light = Color.Lerp(A.light, B.light, t),
                        li = Mathf.Lerp(A.li, B.li, t), hemi = Mathf.Lerp(A.hemi, B.hemi, t), amb = Color.Lerp(A.amb, B.amb, t),
                    };
                }
            }
            return Moods[Moods.Length - 1];
        }

        // ---- 世界 ----
        float[] heights;
        W.World worldData;
        ColliderGrid grid, treeGrid;
        Transform world;
        bool built;

        // ---- 場面 ----
        Camera cam;
        PostFx post;
        Light sun;
        Material skyMat, waterMat, windowMat, lampMat, beamMat, crystalMat;
        Transform water;
        ReflectionProbe probe;
        readonly List<Transform> rotors = new List<Transform>();
        Transform beamHolder;
        readonly List<Transform> clouds = new List<Transform>();
        static readonly Color Ground = Mx.Hex(0x5a6a3a).linear;

        // ---- 光のかけら ----
        class CrystalView { public W.Crystal c; public GameObject root; public Transform gem, glow; public bool got; }
        readonly List<CrystalView> crystals = new List<CrystalView>();
        ParticleSystem burst, fireflies;
        ParticleSystem.Particle[] ffParts;
        Vector3[] ffPos;
        float[] ffPh;
        int ffCount;
        bool ffInit;

        // ---- 主人公 ----
        class Rig { public Transform root, body, armL, armR, legL, legR, glider; }
        Rig rig;
        PlayerState player;

        // ---- 進行 ----
        float camYaw = Mathf.PI * 0.25f, camPitch = 0.32f, camDist = 9, camDistNow = 9, lastLook = -10, camTY;
        bool started, done, hintOn, prevJump, pointerLocked;
        float playTime, clock, dayT = 0.3f, toastT, hudT, saveT, envT, animPhase;
        string toast;
        float inMx, inMz;
        bool inRun, inJump;

        // ---- 音 ----
        Sfx sfx;
        AudioSource wind;
        float windVol;
        AudioClip chime, fanfare, jumpSnd, splashSnd;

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
                        hintOn = a.Length < 4 || Bridge.B(a, 3);
                        Build();
                        Gfx.Apply(Gfx.Initial, sun, 110f);
                        sfx.SetMuted(Bridge.B(a, 2));
                        built = true;
                        PlaceCamera(0, true);
                        Bridge.Emit("{\"t\":\"ready\"}");
                        EmitHud();
                    }
                    break;
                case "in":
                    inMx = Mx.Clamp(Bridge.F(a, 1), -1, 1);
                    inMz = Mx.Clamp(Bridge.F(a, 2), -1, 1);
                    inRun = Bridge.B(a, 3);
                    inJump = Bridge.B(a, 4);
                    break;
                case "look": Look(Bridge.F(a, 1), Bridge.F(a, 2)); break;
                case "zoom": camDist = Mx.Clamp(camDist * (1 + Mx.Sign(Bridge.F(a, 1)) * 0.1f), 3.5f, 18f); break;
                case "lock": pointerLocked = Bridge.B(a, 1); break;
                case "start": if (built) StartGame(Bridge.S(a, 1), Bridge.F(a, 2)); break;
                case "hint": hintOn = Bridge.B(a, 1); if (built) EmitHud(); break;
                case "mute": if (sfx != null) sfx.SetMuted(Bridge.B(a, 1)); break;
                case "quality": if (built) Gfx.Apply(Gfx.Parse(Bridge.S(a, 1, "high")), sun, 110f); break;
            }
        }

        void Look(float dx, float dy)
        {
            camYaw += dx * 0.01f;
            camPitch = Mx.Clamp(camPitch + dy * 0.01f, -0.25f, 1.25f);
            lastLook = clock;
        }

        void StartGame(string ids, float time)
        {
            var set = new HashSet<int>();
            if (!string.IsNullOrEmpty(ids))
                foreach (var s in ids.Split(','))
                {
                    int v;
                    if (int.TryParse(s, out v)) set.Add(v);
                }
            done = true;
            foreach (var cv in crystals) { cv.got = set.Contains(cv.c.id); cv.root.SetActive(!cv.got); if (!cv.got) done = false; }
            playTime = Mathf.Max(0, time);
            player = IslandPlayer.New(worldData.spawnX, worldData.spawnY, worldData.spawnZ);
            camYaw = Mathf.PI * 0.25f; camPitch = 0.3f; camDist = 9; camDistNow = 9;
            prevJump = true;
            started = true;
            PlaceCamera(0, true);
            EmitHud();
        }

        // ====================================================================
        // 場面を作る
        // ====================================================================
        void Build()
        {
            float dens = Gfx.Density(Gfx.Initial);
            heights = W.BuildHeights();
            worldData = W.Build();
            grid = new ColliderGrid(worldData.colliders);
            world = new GameObject("World").transform;

            cam = Camera.main;
            if (cam == null) { var cgo = new GameObject("Camera"); cgo.tag = "MainCamera"; cam = cgo.AddComponent<Camera>(); cgo.AddComponent<AudioListener>(); }
            cam.nearClipPlane = 0.2f; cam.farClipPlane = 3000f; cam.fieldOfView = 60;
            cam.clearFlags = CameraClearFlags.Skybox;
            post = cam.GetComponent<PostFx>() ?? cam.gameObject.AddComponent<PostFx>();
            post.bloomStrength = 0.55f; post.bloomThreshold = 0.95f; post.vignette = 0.3f; post.exposure = 1f;

            skyMat = Mats.Sky();
            skyMat.SetFloat("_SunSize", 600);
            skyMat.SetColor("_SunColor", new Color(1f, 0.85f, 0.6f));
            RenderSettings.skybox = skyMat;
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogStartDistance = 90; RenderSettings.fogEndDistance = 520;
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;

            var sgo = new GameObject("Sun");
            sun = sgo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.shadowBias = 0.05f; sun.shadowNormalBias = 0.4f;
            RenderSettings.sun = sun;

            probe = new GameObject("SkyProbe").AddComponent<ReflectionProbe>();
            probe.mode = UnityEngine.Rendering.ReflectionProbeMode.Realtime;
            probe.refreshMode = UnityEngine.Rendering.ReflectionProbeRefreshMode.ViaScripting;
            probe.cullingMask = 0;
            probe.size = new Vector3(5000, 2000, 5000);
            probe.resolution = 128;
            probe.clearFlags = UnityEngine.Rendering.ReflectionProbeClearFlags.Skybox;

            BuildTerrain(dens);
            BuildLandmarks();
            BuildScatter(dens);
            BuildCrystals(dens);
            rig = MakeRig();
            player = IslandPlayer.New(worldData.spawnX, worldData.spawnY, worldData.spawnZ);
            BuildSound();
            UpdateSky(0);
            probe.RenderProbe();
        }

        // ---- 地形・海 ----
        void BuildTerrain(float dens)
        {
            int n = W.SEG + 1;
            var verts = new Vector3[n * n];
            for (int j = 0; j < n; j++)
                for (int i = 0; i < n; i++)
                {
                    float x = -W.SIZE / 2 + (float)i / W.SEG * W.SIZE, z = -W.SIZE / 2 + (float)j / W.SEG * W.SIZE;
                    verts[j * n + i] = Sp.U(x, heights[j * n + i], z);
                }
            var tris = new int[W.SEG * W.SEG * 6];
            int k = 0;
            for (int j = 0; j < W.SEG; j++)
                for (int i = 0; i < W.SEG; i++)
                {
                    int a = j * n + i, b = (j + 1) * n + i, c = (j + 1) * n + i + 1, d = j * n + i + 1;
                    // three.js の PlaneGeometry と同じ分け方(a,b,d / b,c,d)。Unity では上が表になる順に並べる
                    tris[k++] = a; tris[k++] = d; tris[k++] = b;
                    tris[k++] = b; tris[k++] = d; tris[k++] = c;
                }
            var mesh = new Mesh { name = "terrain" };
            mesh.vertices = verts;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            var nor = mesh.normals;
            var cols = new Color[verts.Length];
            Color cSand = Mx.Hex(0xe2cf9c).linear, cWet = Mx.Hex(0xa89466).linear, cGrass = Mx.Hex(0x6fa14a).linear, cGrass2 = Mx.Hex(0x4f8a3c).linear;
            Color cForest = Mx.Hex(0x3f6f35).linear, cRock = Mx.Hex(0x8a8580).linear, cRock2 = Mx.Hex(0x6e6a66).linear, cSnow = Mx.Hex(0xf4f6f8).linear;
            for (int i = 0; i < verts.Length; i++)
            {
                float x = verts[i].x, y = verts[i].y, z = -verts[i].z, ny = nor[i].y;
                float v = (float)W.Fbm(x * 0.05, z * 0.05, 2) * 0.5f + 0.5f;
                Color t;
                if (y < W.WATER - 0.5f) t = Color.Lerp(cWet, cSand, Mx.Clamp((y + 6) / 6, 0, 1) * 0.5f);
                else if (y < 2.2f) t = cSand;
                else
                {
                    float forest = (float)W.Fbm(x * 0.012 + 3, z * 0.012, 3);
                    t = Color.Lerp(Color.Lerp(cGrass, cGrass2, v), cForest, Mx.Clamp(forest * 2, 0, 0.8f));
                    if (y < 3.2f) t = Color.LerpUnclamped(t, cSand, 3.2f - y);
                    float rock = Mx.Clamp((0.86f - ny) * 7, 0, 1) + Mx.Clamp((y - 36) / 10, 0, 1);
                    t = Color.Lerp(t, v > 0.5f ? cRock : cRock2, Mx.Clamp(rock, 0, 1));
                    if (y > 50) t = Color.Lerp(t, cSnow, Mx.Clamp((y - 50) / 5, 0, 1) * Mx.Clamp(ny * 1.4f - 0.4f, 0, 1));
                }
                float jj = 0.94f + v * 0.12f;
                cols[i] = new Color(t.r * jj, t.g * jj, t.b * jj, 1);
            }
            mesh.colors = cols;
            mesh.RecalculateBounds();
            var terrainMat = Mats.Lit(0.05f, 0f, null, "terrain");
            Spawn.Mesh("Terrain", mesh, terrainMat, world, true, true);

            // 地形の外側の海底
            var fb = new MeshBuilder { color = Mx.Hex(0x6e6550) };
            fb.Quad(new Vector3(-2000, -16, -2000), new Vector3(2000, -16, -2000), new Vector3(2000, -16, 2000), new Vector3(-2000, -16, 2000), Vector3.up);
            Spawn.Mesh("SeaFloor", fb.Build("floor"), Mats.Lit(0f, 0f, null, "floor"), world, false, true);

            // 海
            int wseg = dens < 1 ? 90 : dens < 2 ? 160 : 220;
            waterMat = Mats.Water(new Color(0.18f, 0.5f, 0.71f, 0.82f), new Color(0.05f, 0.2f, 0.38f, 1f));
            waterMat.SetFloat("_Wave", 1f);
            water = Spawn.Mesh("Water", Grid(1600, wseg), waterMat, world, false, false).transform;
            water.position = new Vector3(0, W.WATER, 0);
        }

        static Mesh Grid(float size, int n)
        {
            var mb = new MeshBuilder();
            var idx = new int[(n + 1) * (n + 1)];
            for (int j = 0; j <= n; j++)
                for (int i = 0; i <= n; i++)
                    idx[j * (n + 1) + i] = mb.V(new Vector3(-size / 2 + size * i / n, 0, -size / 2 + size * j / n), Vector3.up, new Vector2((float)i / n, (float)j / n), Color.white);
            for (int j = 0; j < n; j++)
                for (int i = 0; i < n; i++)
                {
                    int a = idx[j * (n + 1) + i], b = idx[j * (n + 1) + i + 1], c = idx[(j + 1) * (n + 1) + i], d = idx[(j + 1) * (n + 1) + i + 1];
                    mb.Index(a, c, b); mb.Index(b, c, d);
                }
            var m = mb.Build("grid");
            m.bounds = new Bounds(Vector3.zero, new Vector3(size, 20, size));
            return m;
        }

        // ---- なめらかな形(主人公・置き物) ----
        /// <summary>三角形を、outward の向きが表になる順で足す(座標は M をかける前)。</summary>
        static void Face(MeshBuilder mb, int ia, int ib, int ic, Vector3 a, Vector3 b, Vector3 c, Vector3 outward)
        {
            if (Vector3.Dot(Vector3.Cross(b - a, c - a), outward) >= 0) mb.Index(ia, ib, ic);
            else mb.Index(ia, ic, ib);
        }

        /// <summary>球(thetaLen で上から途中まで)。yUp/yDown は上半分・下半分をずらす量(カプセル用)。</summary>
        static void Sphere(MeshBuilder mb, Vector3 c, float r, int ws, int hs, Color col, float thetaLen = Mathf.PI, float yUp = 0, float yDown = 0)
        {
            var rings = new List<float>();
            var offs = new List<float>();
            for (int k = 0; k <= hs; k++)
            {
                float th = thetaLen * k / hs;
                if (yUp != 0 || yDown != 0)
                {
                    // 赤道で上下に分けて、そのあいだを円柱にする
                    if (k == hs / 2) { rings.Add(th); offs.Add(yUp); rings.Add(th); offs.Add(-yDown); continue; }
                }
                rings.Add(th);
                offs.Add(th < Mathf.PI / 2 ? yUp : -yDown);
            }
            int rc = rings.Count;
            var idx = new int[rc * (ws + 1)];
            var pos = new Vector3[rc * (ws + 1)];
            var dirs = new Vector3[rc * (ws + 1)];
            for (int k = 0; k < rc; k++)
                for (int i = 0; i <= ws; i++)
                {
                    float ph = Mathf.PI * 2 * i / ws, th = rings[k];
                    var d = new Vector3(-Mathf.Cos(ph) * Mathf.Sin(th), Mathf.Cos(th), Mathf.Sin(ph) * Mathf.Sin(th));
                    var p = c + d * r + Vector3.up * offs[k];
                    int q = k * (ws + 1) + i;
                    pos[q] = p; dirs[q] = d;
                    idx[q] = mb.V(p, d, new Vector2((float)i / ws, 1f - (float)k / (rc - 1)), col);
                }
            for (int k = 0; k < rc - 1; k++)
                for (int i = 0; i < ws; i++)
                {
                    int a = k * (ws + 1) + i, b = a + 1, d = a + ws + 1, e = d + 1;
                    Vector3 o = dirs[a] + dirs[e];
                    if ((pos[a] - pos[d]).sqrMagnitude > 1e-10f || (pos[b] - pos[e]).sqrMagnitude > 1e-10f)
                    {
                        if ((pos[a] - pos[b]).sqrMagnitude > 1e-10f) Face(mb, idx[a], idx[b], idx[d], pos[a], pos[b], pos[d], o);
                        if ((pos[d] - pos[e]).sqrMagnitude > 1e-10f) Face(mb, idx[b], idx[e], idx[d], pos[b], pos[e], pos[d], o);
                    }
                }
        }

        static void Capsule(MeshBuilder mb, Vector3 c, float r, float len, Color col, int ws = 10, int hs = 8)
        {
            Sphere(mb, c, r, ws, hs, col, Mathf.PI, len / 2, len / 2);
        }

        /// <summary>寝かせた輪(マフラー)。</summary>
        static void Torus(MeshBuilder mb, Vector3 c, float R, float t, int rs, int ts, Color col)
        {
            var idx = new int[(rs + 1) * (ts + 1)];
            var pos = new Vector3[idx.Length];
            var nrm = new Vector3[idx.Length];
            for (int i = 0; i <= ts; i++)
                for (int j = 0; j <= rs; j++)
                {
                    float u = Mathf.PI * 2 * i / ts, v = Mathf.PI * 2 * j / rs;
                    var n = new Vector3(Mathf.Cos(v) * Mathf.Cos(u), Mathf.Sin(v), Mathf.Cos(v) * Mathf.Sin(u));
                    var p = c + new Vector3((R + t * Mathf.Cos(v)) * Mathf.Cos(u), t * Mathf.Sin(v), (R + t * Mathf.Cos(v)) * Mathf.Sin(u));
                    int q = i * (rs + 1) + j;
                    pos[q] = p; nrm[q] = n;
                    idx[q] = mb.V(p, n, new Vector2((float)i / ts, (float)j / rs), col);
                }
            for (int i = 0; i < ts; i++)
                for (int j = 0; j < rs; j++)
                {
                    int a = i * (rs + 1) + j, b = a + 1, d = a + rs + 1, e = d + 1;
                    Face(mb, idx[a], idx[b], idx[d], pos[a], pos[b], pos[d], nrm[a] + nrm[e]);
                    Face(mb, idx[b], idx[e], idx[d], pos[b], pos[e], pos[d], nrm[a] + nrm[e]);
                }
        }

        /// <summary>細い棒(a から b へ)。</summary>
        static void Rod(MeshBuilder mb, Vector3 a, Vector3 b, float w)
        {
            var d = b - a;
            mb.Box((a + b) * 0.5f, new Vector3(w, d.magnitude, w), Quaternion.FromToRotation(Vector3.up, d));
        }

        /// <summary>three.js の置き物の座標(x, y, z)を、Unity の子の座標へ。</summary>
        static Vector3 L(float x, float y, float z) { return new Vector3(x, y, -z); }

        // ---- 置き物(灯台・風車・家・遺跡・桟橋・大きな木) ----
        void BuildLandmarks()
        {
            Color stone = Mx.Hex(0xb9b0a2), stoneDark = Mx.Hex(0x8f877b), wood = Mx.Hex(0x8a5a36);
            var lit = Mats.Lit(0.15f, 0f, null, "landmark");
            var flatLeaf = Mats.Lit(0.1f, 0f, null, "leaf");
            windowMat = Mats.Emissive(Mx.Hex(0x2a3340), Mx.Hex(0xffc46b), 0f);
            lampMat = Mats.Emissive(Mx.Hex(0xfff2c0), Mx.Hex(0xffd36b), 0.4f);
            var parent = Spawn.Group("Landmarks", world).transform;

            foreach (var l in worldData.landmarks)
            {
                var g = Spawn.Group(l.kind.ToString(), parent).transform;
                g.position = Sp.U(l.x, l.y, l.z);
                var mb = new MeshBuilder();
                MeshBuilder glowB = null;
                Material glowMat = null;
                bool leafy = false;
                switch (l.kind)
                {
                    case W.Kind.House:
                    {
                        mb.color = Mx.Hex(0xf3e9d8);
                        mb.Box(L(0, 2.15f, 0), new Vector3(l.w, 4.3f, l.d));
                        mb.color = Mx.Hex(l.color);
                        if (l.flat)
                        {
                            mb.Box(L(0, 4.15f, 0), new Vector3(l.w + 0.4f, 0.3f, l.d + 0.4f));
                            mb.Box(L(0, 4.55f, l.d / 2 + 0.1f), new Vector3(l.w + 0.4f, 0.5f, 0.2f));
                            mb.Box(L(0, 4.55f, -l.d / 2 - 0.1f), new Vector3(l.w + 0.4f, 0.5f, 0.2f));
                            mb.Box(L(-l.w / 2 - 0.1f, 4.55f, 0), new Vector3(0.2f, 0.5f, l.d + 0.4f));
                        }
                        else
                        {
                            float hw = (l.w + 0.8f) / 2, hd = (l.d + 0.8f) / 2;
                            Vector3 p0 = L(-hw, 4.3f, -hd), p1 = L(hw, 4.3f, -hd), p2 = L(hw, 4.3f, hd), p3 = L(-hw, 4.3f, hd), top = L(0, 7.1f, 0);
                            Vector3 mid = L(0, 4.3f, 0);
                            mb.Tri(p0, p1, top, (p0 + p1) * 0.5f - mid + Vector3.up);
                            mb.Tri(p1, p2, top, (p1 + p2) * 0.5f - mid + Vector3.up);
                            mb.Tri(p2, p3, top, (p2 + p3) * 0.5f - mid + Vector3.up);
                            mb.Tri(p3, p0, top, (p3 + p0) * 0.5f - mid + Vector3.up);
                            mb.Quad(p0, p1, p2, p3, Vector3.down);
                        }
                        mb.color = wood;
                        mb.Box(L(0, 1, l.d / 2 + 0.03f), new Vector3(1.1f, 2, 0.1f));
                        glowB = new MeshBuilder();
                        glowMat = windowMat;
                        glowB.Box(L(-l.w / 2 + 1.3f, 2.6f, l.d / 2 + 0.03f), new Vector3(0.9f, 0.9f, 0.1f));
                        glowB.Box(L(l.w / 2 - 1.3f, 2.6f, l.d / 2 + 0.03f), new Vector3(0.9f, 0.9f, 0.1f));
                        break;
                    }
                    case W.Kind.Windmill:
                    {
                        mb.color = stone;
                        mb.Cylinder(Vector3.zero, 3.4f, 2.6f, 14, 12, true, true);
                        mb.color = Mx.Hex(0x8b3a2a);
                        mb.Cylinder(new Vector3(0, 14, 0), 3.0f, 0f, 2.4f, 12, true, false);
                        var hub = Spawn.Group("Hub", g).transform;
                        hub.localPosition = L(0, 12.5f, 3.2f);
                        var bb = new MeshBuilder { color = Mx.Hex(0xf4efe6) };
                        for (int i = 0; i < 4; i++)
                        {
                            bb.M = Matrix4x4.Rotate(Quaternion.Euler(0, 0, -i * 90f));
                            bb.Box(new Vector3(0, 4, 0), new Vector3(1.4f, 7.5f, 0.12f));
                        }
                        Spawn.Mesh("Blades", bb.Build("blades"), lit, hub, true, true);
                        rotors.Add(hub);
                        g.rotation = Sp.GroupYaw(0.8f);
                        break;
                    }
                    case W.Kind.Lighthouse:
                    {
                        for (int k = 0; k < 6; k++)
                        {
                            float y0 = k * 16f / 6, y1 = (k + 1) * 16f / 6;
                            float r0 = Mathf.Lerp(3.2f, 2.3f, y0 / 16), r1 = Mathf.Lerp(3.2f, 2.3f, y1 / 16);
                            mb.color = (5 - k) % 2 == 1 ? Mx.Hex(0xc8402f) : Mx.Hex(0xf6f2ea);
                            mb.Cylinder(new Vector3(0, y0, 0), r0, r1, y1 - y0, 16, k == 0, true);
                        }
                        mb.color = stoneDark;
                        mb.Cylinder(new Vector3(0, 16.0f, 0), 3.2f, 3.2f, 0.4f, 16, true, true);
                        mb.color = Mx.Hex(0xc8402f);
                        mb.Cylinder(new Vector3(0, 17.755f, 0), 3.25f, 3.25f, 0.25f, 16, true, true);
                        glowB = new MeshBuilder();
                        glowMat = lampMat;
                        glowB.Cylinder(new Vector3(0, 16.4f, 0), 1.4f, 1.4f, 1.6f, 12, true, true);
                        // 灯台の光の帯(回る)
                        var holder = Spawn.Group("Beam", g).transform;
                        holder.localPosition = new Vector3(0, 17.2f, 0);
                        var cb = new MeshBuilder();
                        const int seg = 16;
                        for (int i = 0; i < seg; i++)
                        {
                            float a0 = Mathf.PI * 2 * i / seg, a1 = Mathf.PI * 2 * (i + 1) / seg;
                            cb.Tri(Vector3.zero, new Vector3(90, Mathf.Cos(a0) * 6, Mathf.Sin(a0) * 6), new Vector3(90, Mathf.Cos(a1) * 6, Mathf.Sin(a1) * 6));
                        }
                        beamMat = Mats.Glow(new Color(1f, 0.91f, 0.66f, 0f));
                        Spawn.Mesh("Cone", cb.Build("beam"), beamMat, holder, false, false);
                        beamHolder = holder;
                        break;
                    }
                    case W.Kind.Pillar:
                        mb.color = stone;
                        mb.Cylinder(Vector3.zero, l.r * 1.05f, l.r * 0.92f, l.h, 10, true, true);
                        mb.color = stoneDark;
                        mb.Box(new Vector3(0, l.h - 0.17f, 0), new Vector3(l.r * 2.3f, 0.35f, l.r * 2.3f));
                        break;
                    case W.Kind.Block:
                        mb.color = l.h > 1 ? wood : stoneDark;
                        mb.Box(new Vector3(0, l.h / 2, 0), new Vector3(l.w, l.h, l.d));
                        break;
                    case W.Kind.Pier:
                        mb.color = wood;
                        mb.Box(L(0, -0.15f, l.len / 2), new Vector3(4.6f, 0.3f, l.len + 4));
                        for (int i = 0; i <= l.len; i += 5)
                            foreach (float x in new[] { -2.1f, 2.1f })
                                mb.Cylinder(L(x, -5.6f, i), 0.18f, 0.18f, 6, 6, false, true);
                        g.rotation = Sp.GroupYaw(l.angle);
                        break;
                    case W.Kind.TreeBig:
                    {
                        mb.color = Mx.Hex(0x6b4a33);
                        mb.Cylinder(new Vector3(0, -0.5f, 0), 2.4f, 1.4f, 15, 10, true, true);
                        var r = new Lcg(77);
                        var leaf = new MeshBuilder { color = new Color(Mx.Hex(0x3c7a3a).r, Mx.Hex(0x3c7a3a).g, Mx.Hex(0x3c7a3a).b, 0.5f) };
                        for (int i = 0; i < 9; i++)
                        {
                            float rad = 4 + r.Next() * 2.5f;
                            float x = (r.Next() - 0.5f) * 11, y = 15 + r.Next() * 6, z = (r.Next() - 0.5f) * 11;
                            leaf.Ico(L(x, y, z), rad, Vector3.one, 1, 0.05f, (uint)(i + 3));
                        }
                        Spawn.Mesh("Leaves", leaf.Build("bigleaves"), flatLeaf, g, true, true);
                        leafy = true;
                        break;
                    }
                }
                if (mb.Count > 0) Spawn.Mesh("Body", mb.Build(l.kind.ToString()), lit, g, true, true);
                if (glowB != null) Spawn.Mesh("Glow", glowB.Build("glow"), glowMat, g, false, true);
                if (leafy) Shader.SetGlobalFloat("_S29Wind", 0.12f);
            }
        }

        // ---- たくさん置く物を、場所ごとにまとめて一つのメッシュにする ----
        class Batch
        {
            readonly string name; readonly Material mat; readonly Transform parent; readonly bool cast, receive, convert;
            readonly Dictionary<long, MeshBuilder> open = new Dictionary<long, MeshBuilder>();
            int n;
            const float Cell = 96f;
            public Batch(string name, Material mat, Transform parent, bool cast, bool receive, bool convert)
            {
                this.name = name; this.mat = mat; this.parent = parent; this.cast = cast; this.receive = receive; this.convert = convert;
            }
            public MeshBuilder At(Vector3 u)
            {
                long k = ((long)Mathf.FloorToInt(u.x / Cell) << 32) ^ (uint)Mathf.FloorToInt(u.z / Cell);
                MeshBuilder mb;
                if (!open.TryGetValue(k, out mb)) { mb = new MeshBuilder(); open[k] = mb; }
                else if (mb.Count > 60000) { Flush(mb); mb = new MeshBuilder(); open[k] = mb; }
                return mb;
            }
            void Flush(MeshBuilder mb)
            {
                if (mb.Count == 0) return;
                Spawn.Mesh(name, mb.Build(name + (n++), convert), mat, parent, cast, receive);
            }
            public void Done() { foreach (var mb in open.Values) Flush(mb); open.Clear(); }
        }

        float SlopeAt(float x, float z)
        {
            const float e = 1;
            return Mx.Hypot(W.Sample(heights, x + e, z) - W.Sample(heights, x - e, z), W.Sample(heights, x, z + e) - W.Sample(heights, x, z - e)) / 2;
        }

        bool NearLandmark(float x, float z, float d)
        {
            foreach (var l in worldData.landmarks) if (Mx.Hypot(l.x - x, l.z - z) < d) return true;
            foreach (var c in worldData.crystals) if (Mx.Hypot((float)c.x - x, (float)c.z - z) < 4) return true;
            return false;
        }

        // ---- 木・岩・草・花・雲 ----
        void BuildScatter(float dens)
        {
            var r = new Lcg(2024);
            var parent = Spawn.Group("Nature", world).transform;
            var trunkMat = Mats.Lit(0f, 0f, null, "trunk");
            var leafMat = Mats.Lit(0.1f, 0f, null, "leaf");
            var trunks = new Batch("Trunks", trunkMat, parent, true, true, true);
            var leaves = new Batch("Leaves", leafMat, parent, true, true, true);
            var treeCols = new List<W.Collider>();
            Color trunkCol = Mx.Hex(0x6b4a33);

            System.Action<int, float, float, float, bool> placeTrees = (count, minH, maxH, hue, pine) =>
            {
                int k = 0, tries = 0;
                while (k < count && tries++ < count * 30)
                {
                    float x = (r.Next() - 0.5f) * W.SIZE * 0.9f, z = (r.Next() - 0.5f) * W.SIZE * 0.9f;
                    float y = W.Sample(heights, x, z);
                    if (y < minH || y > maxH || SlopeAt(x, z) > 0.7f) continue;
                    float forest = (float)W.Fbm(x * 0.012 + 3, z * 0.012, 3);
                    if (forest < -0.05f && r.Next() > 0.15f) continue;
                    if (Mx.Hypot(x + 70, z - 70) < 48 && r.Next() > 0.1f) continue;
                    if (NearLandmark(x, z, 9)) continue;
                    float s = 0.75f + r.Next() * 0.7f;
                    float ang = r.Next() * 360f;
                    float sy = s * (0.85f + r.Next() * 0.4f);
                    float hh = hue + r.Next() * 0.06f, ss = 0.45f + r.Next() * 0.15f, ll = 0.24f + r.Next() * 0.12f;
                    Color leafC = Mx.Hsl(hh, ss, ll);
                    Vector3 u = Sp.U(x, y - 0.2f, z);
                    var tb = trunks.At(u);
                    tb.SetTRS(u, Quaternion.Euler(0, ang, 0), new Vector3(s, sy, s));
                    tb.color = trunkCol;
                    var lb = leaves.At(u);
                    lb.SetTRS(u, Quaternion.Euler(0, ang, 0), new Vector3(s, sy, s));
                    if (pine)
                    {
                        tb.Cylinder(Vector3.zero, 0.35f, 0.22f, 3, 6, false, true);
                        lb.color = new Color(leafC.r, leafC.g, leafC.b, 0.4f);
                        lb.Cylinder(new Vector3(0, 2.35f, 0), 2.2f, 0f, 4.5f, 7, true, false);
                        lb.color = new Color(leafC.r, leafC.g, leafC.b, 0f);
                        lb.Cylinder(new Vector3(0, 4.9f, 0), 1.6f, 0f, 3.4f, 7, true, false);
                    }
                    else
                    {
                        tb.Cylinder(Vector3.zero, 0.4f, 0.25f, 3.4f, 6, false, true);
                        lb.color = new Color(leafC.r, leafC.g, leafC.b, 0.2f);
                        lb.Ico(new Vector3(0, 4.6f, 0), 2.4f, Vector3.one, 1, 0.06f, (uint)(k + 11));
                    }
                    tb.ResetM(); lb.ResetM();
                    treeCols.Add(new W.Collider { cyl = true, x = x, z = z, r = 0.45f, bottom = y - 2, top = y + 6 });
                    k++;
                }
            };
            placeTrees(Mathf.RoundToInt(1000 * dens), 8, 46, 0.3f, true);
            placeTrees(Mathf.RoundToInt(700 * dens), 2.6f, 26, 0.23f, false);
            trunks.Done(); leaves.Done();
            treeGrid = new ColliderGrid(treeCols);
            Shader.SetGlobalFloat("_S29Wind", 0.12f);

            // 岩
            int rockN = Mathf.RoundToInt(320 * Mathf.Min(1.6f, dens));
            var rocks = new Batch("Rocks", Mats.Lit(0.05f, 0f, null, "rock"), parent, true, true, true);
            for (int i = 0; i < rockN; i++)
            {
                float x = 0, z = 0, y = -99;
                for (int t = 0; t < 20 && (y < 0.5f || NearLandmark(x, z, 8)); t++) { x = (r.Next() - 0.5f) * W.SIZE * 0.85f; z = (r.Next() - 0.5f) * W.SIZE * 0.85f; y = W.Sample(heights, x, z); }
                float s = 0.4f + r.Next() * r.Next() * 2.6f;
                var q = Quaternion.Euler(r.Next() * 172f, r.Next() * 172f, r.Next() * 172f);
                float sy = s * (0.6f + r.Next() * 0.4f);
                Vector3 u = Sp.U(x, y + s * 0.2f, z);
                var mb = rocks.At(u);
                mb.SetTRS(u, q, new Vector3(s, sy, s));
                mb.color = Mx.Hex(0x8d8880);
                mb.Ico(Vector3.zero, 1, Vector3.one, 0, 0.15f, (uint)(i + 5));
                mb.ResetM();
            }
            rocks.Done();

            // 草と花
            int grassN = Mathf.RoundToInt(9000 * dens), flowerN = Mathf.RoundToInt(900 * dens);
            var grassMat = Mats.Lit(0f, 0f, null, "grass");
            grassMat.SetFloat("_Cull", 0);
            var grass = new Batch("Grass", grassMat, parent, false, true, false);
            var flowers = new Batch("Flowers", Mats.Lit(0.4f, 0f, null, "flower"), parent, false, true, true);
            int[] flowerHex = { 0xffffff, 0xffd84a, 0xff7aa8, 0xb48cff, 0xff8a4a };
            // 草の葉 3 枚(three.js 版と同じ形。色は Linear の値)
            var bladeP = new Vector3[9];
            var br = new Lcg(31);
            for (int i = 0; i < 3; i++)
            {
                float a = (i / 3f) * Mathf.PI, ox = Mathf.Cos(a) * 0.12f, oz = Mathf.Sin(a) * 0.12f, tx = (br.Next() - 0.5f) * 0.2f;
                bladeP[i * 3] = new Vector3(-ox, 0, -oz); bladeP[i * 3 + 1] = new Vector3(ox, 0, oz); bladeP[i * 3 + 2] = new Vector3(tx, 0.75f, tx * 0.5f);
            }
            Color gBase = new Color(0.25f, 0.45f, 0.18f, 1f), gTip = new Color(0.62f, 0.8f, 0.35f, 0f);
            int gk = 0, fk = 0, gt = 0;
            while ((gk < grassN || fk < flowerN) && gt++ < 200000)
            {
                float cx = (r.Next() - 0.5f) * W.SIZE * 0.85f, cz = (r.Next() - 0.5f) * W.SIZE * 0.85f;
                float y0 = W.Sample(heights, cx, cz);
                if (y0 < 2.6f || y0 > 34 || SlopeAt(cx, cz) > 0.55f) continue;
                for (int j = 0; j < 14; j++)
                {
                    float x = cx + (r.Next() - 0.5f) * 9, z = cz + (r.Next() - 0.5f) * 9;
                    float y = W.Sample(heights, x, z);
                    if (y < 2.6f) continue;
                    if (gk < grassN)
                    {
                        float ang = r.Next() * 360f, s = 0.7f + r.Next() * 0.9f;
                        Vector3 u = Sp.U(x, y - 0.05f, z);
                        var mb = grass.At(u);
                        mb.SetTRS(u, Quaternion.Euler(0, ang, 0), new Vector3(s, s, s));
                        for (int b = 0; b < 3; b++)
                        {
                            Vector3 p0 = bladeP[b * 3], p1 = bladeP[b * 3 + 1], p2 = bladeP[b * 3 + 2];
                            Vector3 nn = Vector3.Cross(p1 - p0, p2 - p0).normalized;
                            int i0 = mb.V(p0, nn, Vector2.zero, gBase), i1 = mb.V(p1, nn, Vector2.right, gBase), i2 = mb.V(p2, nn, Vector2.up, gTip);
                            mb.Index(i0, i1, i2);
                        }
                        mb.ResetM();
                        gk++;
                    }
                    if (fk < flowerN && r.Next() < 0.08f)
                    {
                        Vector3 u = Sp.U(x, y + 0.35f, z);
                        var mb = flowers.At(u);
                        mb.color = Mx.Hex(flowerHex[Mathf.FloorToInt(r.Next() * flowerHex.Length) % flowerHex.Length]);
                        mb.Ico(u, 0.16f, Vector3.one, 0);
                        fk++;
                    }
                }
            }
            grass.Done(); flowers.Done();

            // 雲
            var cloudMat = Mats.Emissive(Color.white, Mx.Hex(0x888888), 0.25f, 0f);
            for (int i = 0; i < 16; i++)
            {
                var mb = new MeshBuilder { color = Color.white };
                int k = 4 + Mathf.FloorToInt(r.Next() * 4);
                for (int j = 0; j < k; j++)
                {
                    float rad = 6 + r.Next() * 6;
                    float x = (j - k / 2f) * 7 + r.Next() * 4, y = r.Next() * 4, z = (r.Next() - 0.5f) * 8;
                    mb.Ico(L(x, y, z), rad, new Vector3(1, 0.6f, 1), 1, 0.04f, (uint)(i * 10 + j + 1));
                }
                var go = Spawn.Mesh("Cloud", mb.Build("cloud"), cloudMat, world, false, false);
                go.transform.position = Sp.U((r.Next() - 0.5f) * 900, 95 + r.Next() * 40, (r.Next() - 0.5f) * 900);
                clouds.Add(go.transform);
            }
        }

        // ---- 光のかけら・光の粒・ホタル ----
        void BuildCrystals(float dens)
        {
            var parent = Spawn.Group("Crystals", world).transform;
            crystalMat = Mats.Emissive(Mx.Hex(0xbff6ff), Mx.Hex(0x5fd8ff), 1.6f, 0.92f);
            crystalMat.SetFloat("_Metallic", 0.3f);
            var gb = new MeshBuilder { color = Color.white };
            {
                float r = 0.65f, ry = 0.65f * 1.5f;
                Vector3 up = new Vector3(0, ry, 0), dn = new Vector3(0, -ry, 0);
                Vector3[] ring = { new Vector3(r, 0, 0), new Vector3(0, 0, r), new Vector3(-r, 0, 0), new Vector3(0, 0, -r) };
                for (int i = 0; i < 4; i++)
                {
                    Vector3 a = ring[i], b = ring[(i + 1) % 4];
                    gb.Tri(a, b, up, (a + b) * 0.5f + up * 0.5f);
                    gb.Tri(a, b, dn, (a + b) * 0.5f + dn * 0.5f);
                }
            }
            var gemMesh = gb.Build("gem");
            var qb = new MeshBuilder();
            qb.Quad(new Vector3(-0.5f, -0.5f, 0), new Vector3(0.5f, -0.5f, 0), new Vector3(0.5f, 0.5f, 0), new Vector3(-0.5f, 0.5f, 0), Vector3.back);
            var quad = qb.Build("quad");
            var glowMat = Mats.Glow(new Color(0.75f, 0.95f, 1f, 1f), Tex.Dot("glow", 1.6f));
            var pb = new MeshBuilder { color = Color.white };
            pb.Cylinder(Vector3.zero, 0.35f, 0.35f, 60, 6, false, true);
            var pillarMesh = pb.Build("pillar");
            var pillarMat = Mats.Glow(new Color(0.47f, 0.86f, 1f, 0.5f), Tex.Fade("beam"));

            foreach (var c in worldData.crystals)
            {
                var root = Spawn.Group("Crystal" + c.id, parent);
                root.transform.position = Sp.U((float)c.x, (float)c.y, (float)c.z);
                var gem = Spawn.Mesh("Gem", gemMesh, crystalMat, root.transform, true, false).transform;
                var glow = Spawn.Mesh("Glow", quad, glowMat, root.transform, false, false).transform;
                glow.localScale = new Vector3(4, 4, 1);
                Spawn.Mesh("Pillar", pillarMesh, pillarMat, root.transform, false, false);
                crystals.Add(new CrystalView { c = c, root = root, gem = gem, glow = glow });
            }

            burst = MakeParticles("Burst", Mats.Glow(new Color(0.75f, 0.96f, 1f, 1f), Tex.Dot("spark", 1.4f)), 120);
            var bm = burst.main;
            bm.startLifetime = 1.2f; bm.startSize = 0.35f; bm.gravityModifier = 9f / 9.81f;
            var bc = burst.colorOverLifetime;
            bc.enabled = true;
            var g = new Gradient();
            g.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) },
                      new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(0, 1) });
            bc.color = g;

            ffCount = Mathf.RoundToInt(260 * Mathf.Min(2, dens));
            fireflies = MakeParticles("Fireflies", Mats.Glow(new Color(2.2f, 2.2f, 2.2f, 1f), Tex.Dot("firefly", 1.6f)), ffCount);
            ffParts = new ParticleSystem.Particle[ffCount];
            ffPos = new Vector3[ffCount];
            ffPh = new float[ffCount];
        }

        ParticleSystem MakeParticles(string name, Material mat, int max)
        {
            var go = new GameObject(name);
            go.transform.SetParent(world, false);
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var m = ps.main;
            m.simulationSpace = ParticleSystemSimulationSpace.World;
            m.maxParticles = max;
            m.playOnAwake = false;
            m.loop = true;
            var em = ps.emission; em.enabled = false;
            var sh = ps.shape; sh.enabled = false;
            var pr = go.GetComponent<ParticleSystemRenderer>();
            pr.sharedMaterial = mat;
            pr.renderMode = ParticleSystemRenderMode.Billboard;
            pr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            pr.receiveShadows = false;
            ps.Play();
            return ps;
        }

        void PlaceFirefly(int i, float cx, float cz)
        {
            for (int t = 0; t < 6; t++)
            {
                float a = Random.value * Mathf.PI * 2, d = 4 + Random.value * 36;
                float x = cx + Mathf.Cos(a) * d, z = cz + Mathf.Sin(a) * d;
                float y = W.Sample(heights, x, z);
                if (y < 2.4f || y > 34) continue;
                ffPos[i] = new Vector3(x, y + 0.4f + Random.value * 2.2f, z);
                ffPh[i] = Random.value * 100;
                return;
            }
            ffPos[i] = new Vector3(0, -100, 0);
        }

        void UpdateFireflies(float night, float cx, float cz)
        {
            if (night <= 0.05f)
            {
                if (ffInit) { fireflies.Clear(); ffInit = false; }
                return;
            }
            for (int i = 0; i < ffCount; i++)
            {
                float dx = ffPos[i].x - cx, dz = ffPos[i].z - cz;
                if (!ffInit || dx * dx + dz * dz > 44 * 44) PlaceFirefly(i, cx, cz);
                float ph = ffPh[i] + clock;
                ffPos[i] += new Vector3(Mathf.Sin(ph * 0.7f) * 0.012f, Mathf.Sin(ph * 1.3f) * 0.006f, Mathf.Cos(ph * 0.6f) * 0.012f);
                float b = night * Mathf.Pow(Mathf.Max(0, Mathf.Sin(ph * 2.2f)), 3) * 2.6f;
                ffParts[i].position = Sp.U(ffPos[i]);
                ffParts[i].startSize = 0.22f;
                ffParts[i].startColor = new Color(0.73f, 1f, 0.23f, Mathf.Clamp01(b));
                ffParts[i].remainingLifetime = 10;
                ffParts[i].startLifetime = 10;
            }
            ffInit = true;
            fireflies.SetParticles(ffParts, ffCount);
        }

        // ---- 主人公(ローカルは Unity の向き: x 右、z 前) ----
        Rig MakeRig()
        {
            var rg = new Rig();
            var lit = Mats.Lit(0.2f, 0f, null, "rig");
            Color shirt = Mx.Hex(0xf4efe6), skin = Mx.Hex(0xf1c7a0), hair = Mx.Hex(0x3b2a20), pants = Mx.Hex(0x2f4a6b), shoe = Mx.Hex(0x5a3a2a), bag = Mx.Hex(0xc2410c);
            rg.root = Spawn.Group("Player", world).transform;
            rg.body = Spawn.Group("Body", rg.root).transform;
            var mb = new MeshBuilder();
            Capsule(mb, new Vector3(0, 1.08f, 0), 0.32f, 0.5f, shirt);
            mb.color = bag;
            mb.Box(new Vector3(0, 1.12f, -0.3f), new Vector3(0.46f, 0.5f, 0.22f));
            Sphere(mb, new Vector3(0, 1.72f, 0), 0.3f, 18, 14, skin);
            mb.SetTRS(new Vector3(0, 1.76f, -0.03f), Quaternion.Euler(-0.25f * Mathf.Rad2Deg, 0, 0), Vector3.one);
            Sphere(mb, Vector3.zero, 0.325f, 18, 14, hair, Mathf.PI * 0.55f);
            mb.ResetM();
            Sphere(mb, new Vector3(-0.1f, 1.74f, 0.27f), 0.04f, 8, 6, Mx.Hex(0x1b1b1b));
            Sphere(mb, new Vector3(0.1f, 1.74f, 0.27f), 0.04f, 8, 6, Mx.Hex(0x1b1b1b));
            Torus(mb, new Vector3(0, 1.46f, 0), 0.22f, 0.07f, 8, 16, bag);
            Spawn.Mesh("Torso", mb.Build("torso"), lit, rg.body, true, true);

            System.Func<string, float, float, float, float, Color, bool, Transform> limb = (name, x, y, len, rad, col, foot) =>
            {
                var pivot = Spawn.Group(name, rg.body).transform;
                pivot.localPosition = new Vector3(x, y, 0);
                var lb = new MeshBuilder();
                Capsule(lb, new Vector3(0, -len / 2 - rad, 0), rad, len, col, 8, 6);
                if (foot) { lb.color = shoe; lb.Box(new Vector3(0, -len - rad * 2 + 0.02f, 0.06f), new Vector3(0.2f, 0.12f, 0.32f)); }
                else Sphere(lb, new Vector3(0, -len - rad * 2, 0), rad * 1.1f, 8, 6, skin);
                Spawn.Mesh("Limb", lb.Build(name), lit, pivot, true, true);
                return pivot;
            };
            // three.js 版の左腕(x = -0.43)は、Unity のローカルでは x = +0.43 になる
            rg.armL = limb("ArmL", 0.43f, 1.38f, 0.42f, 0.09f, shirt, false);
            rg.armR = limb("ArmR", -0.43f, 1.38f, 0.42f, 0.09f, shirt, false);
            rg.legL = limb("LegL", 0.16f, 0.8f, 0.42f, 0.12f, pants, true);
            rg.legR = limb("LegR", -0.16f, 0.8f, 0.42f, 0.12f, pants, true);

            // 滑空のつばさ
            rg.glider = Spawn.Group("Glider", rg.root).transform;
            rg.glider.localPosition = new Vector3(0, 3.1f, 0);
            var wb = new MeshBuilder { color = Mx.Hex(0xffb347) };
            var pts = new List<Vector3>();
            for (int i = 0; i <= 12; i++)
            {
                float t = i / 12f;
                // 二次ベジェ (-1.9,0) → (0,0.9) → (1.9,0)
                float sx = (1 - t) * (1 - t) * -1.9f + t * t * 1.9f, sy = 2 * (1 - t) * t * 0.9f;
                pts.Add(new Vector3(sx, 0, -sy));
            }
            var tip = new Vector3(0, 0, 0.5f);
            for (int i = 0; i < 12; i++) wb.Tri(tip, pts[i], pts[i + 1], Vector3.up);
            var wingMat = Mats.Lit(0.3f, 0f, null, "wing");
            wingMat.SetFloat("_Cull", 0);
            Spawn.Mesh("Wing", wb.Build("wing"), wingMat, rg.glider, true, true);
            var lnb = new MeshBuilder { color = Mx.Hex(0x333333) };
            Rod(lnb, new Vector3(-1.5f, 0, 0.1f), new Vector3(0, -1.2f, 0), 0.025f);
            Rod(lnb, new Vector3(1.5f, 0, 0.1f), new Vector3(0, -1.2f, 0), 0.025f);
            Spawn.Mesh("Lines", lnb.Build("lines"), lit, rg.glider, false, false);
            rg.glider.gameObject.SetActive(false);
            return rg;
        }

        // ---- 音(ファイルを使わず波形を作る) ----
        static float Env(float t, float len)
        {
            if (t < 0) return 0;
            if (t < 0.01f) return t / 0.01f;
            return Mathf.Exp(-9.2f * (t - 0.01f) / Mathf.Max(0.02f, len - 0.01f));
        }
        static float Tri(float t, float f) { float p = t * f; return 4f * Mathf.Abs(p - Mathf.Floor(p + 0.5f)) - 1f; }

        void BuildSound()
        {
            sfx = new Sfx(gameObject);
            float[] cf = { 880f, 1108.7f, 1318.5f, 1760f };
            chime = Synth.Make("chime", 0.9f, t =>
            {
                float s = 0;
                for (int i = 0; i < 4; i++) { float tt = t - i * 0.07f; if (tt >= 0 && tt < 0.6f) s += Mathf.Sin(2 * Mathf.PI * cf[i] * tt) * Env(tt, 0.6f); }
                return s * 0.3f;
            });
            float[] ff = { 523.3f, 659.3f, 784f, 1046.5f, 1318.5f };
            fanfare = Synth.Make("fanfare", 1.6f, t =>
            {
                float s = 0;
                for (int i = 0; i < 5; i++) { float tt = t - i * 0.12f; if (tt >= 0 && tt < 0.9f) s += Tri(tt, ff[i]) * Env(tt, 0.9f); }
                return s * 0.25f;
            });
            jumpSnd = Synth.Make("jump", 0.15f, t => Tri(t, 330f) * Env(t, 0.12f) * 0.5f);
            splashSnd = Synth.Make("splash", 0.3f, t => Mathf.Sin(2 * Mathf.PI * 160f * t) * Env(t, 0.25f) * 0.7f);
            wind = sfx.Loop(gameObject, Synth.Noise("wind", 380f, 0.35f, 2f, 17));
        }

        // ====================================================================
        // 毎フレーム
        // ====================================================================
#if UNITY_EDITOR
        // エディタで再生したときだけ、キーボードとマウス(右ボタンを押しながら動かす)でも遊べるようにする
        void EditorKeys()
        {
            float x = (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow) ? 1f : 0f) - (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow) ? 1f : 0f);
            float z = (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow) ? 1f : 0f) - (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow) ? 1f : 0f);
            bool run = Input.GetKey(KeyCode.LeftShift), jump = Input.GetKey(KeyCode.Space);
            if (x != 0 || z != 0 || run || jump || editorWalking)
            {
                editorWalking = true;
                inMx = x; inMz = z; inRun = run; inJump = jump;
            }
            if (Input.GetMouseButton(1)) Look(-Input.GetAxis("Mouse X") * 8f, Input.GetAxis("Mouse Y") * 5f);
            if (Input.mouseScrollDelta.y != 0) camDist = Mx.Clamp(camDist * (1 - Mx.Sign(Input.mouseScrollDelta.y) * 0.1f), 3.5f, 18f);
            if (Input.GetKeyDown(KeyCode.Return) && !started) StartGame("", 0);
        }
        bool editorWalking;
#endif

        void Update()
        {
            if (!built) return;
#if UNITY_EDITOR
            EditorKeys();
#endif
            float dt = Mathf.Min(Time.deltaTime, 1f / 20f);
            clock += dt;
            dayT = (dayT + dt / DAY) % 1f;

            if (started)
            {
                if (!done) playTime += dt;
                bool jumpPressed = inJump && !prevJump;
                prevJump = inJump;
                var ev = IslandPlayer.Step(player, new PlayerInput { mx = inMx, mz = inMz, run = inRun, jumpPressed = jumpPressed, jumpHeld = inJump, camYaw = camYaw }, dt, heights, grid);
                // 木の幹
                foreach (var t in treeGrid.Near(player.x, player.z))
                {
                    if (player.y > t.top || player.y + 1.8f < t.bottom) continue;
                    float dx = player.x - t.x, dz = player.z - t.z, d = Mx.Hypot(dx, dz), min = t.r + 0.45f;
                    if (d < min && d > 1e-6f) { player.x = t.x + dx / d * min; player.z = t.z + dz / d * min; }
                }
                if (ev == PlayerEvent.Jump) sfx.Play(jumpSnd, 0.5f);
                if (ev == PlayerEvent.Splash) sfx.Play(splashSnd, 0.7f);
                // 前へ進んでいるときと滑空中だけ、カメラをゆっくり背中側へ回す
                bool forward = inMz > 0.35f && Mathf.Abs(inMx) < 0.5f;
                if ((forward || player.gliding) && clock - lastLook > 2.2f && !pointerLocked)
                {
                    float d = Mx.WrapAngle(player.yaw + Mathf.PI - camYaw);
                    camYaw += d * Mathf.Min(1, dt * (player.gliding ? 1.0f : 0.35f));
                }
                PickCrystals();
                PlaceCamera(dt);
                windVol = player.gliding ? 0.18f : 0.04f + Mathf.Min(0.08f, player.y / 600f);
            }
            else
            {
                // タイトル画面: 島のまわりをゆっくり回る
                float a = clock * 0.06f;
                cam.transform.position = Sp.U(Mathf.Cos(a) * 230, 80, Mathf.Sin(a) * 230);
                cam.transform.LookAt(Sp.U(0, 10, 0));
                windVol = 0.05f;
            }
            wind.volume += (windVol * 3f - wind.volume) * Mathf.Min(1, dt * 3);
            Animate(dt);
            if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast = null; }

            UpdateSky(dt);

            water.position = new Vector3(Mathf.Round(cam.transform.position.x / 10) * 10, W.WATER, Mathf.Round(cam.transform.position.z / 10) * 10);
            foreach (var r0 in rotors) r0.localRotation *= Quaternion.Euler(0, 0, -dt * 0.8f * Mathf.Rad2Deg);
            if (beamHolder != null) beamHolder.localRotation *= Quaternion.Euler(0, -dt * 0.9f * Mathf.Rad2Deg, 0);
            var camRot = cam.transform.rotation;
            foreach (var cv in crystals)
            {
                if (cv.got) continue;
                cv.gem.localRotation = Quaternion.Euler(0, -clock * 1.6f * Mathf.Rad2Deg, 0);
                cv.gem.localPosition = new Vector3(0, Mathf.Sin(clock * 2 + cv.c.id) * 0.25f, 0);
                cv.glow.rotation = camRot;
            }
            foreach (var c in clouds)
            {
                var p = c.position;
                p.x += dt * 2.5f;
                if (p.x > 500) p.x = -500;
                c.position = p;
            }

            hudT -= dt; saveT -= dt;
            if (hudT <= 0) { hudT = 0.1f; EmitHud(); }
            if (saveT <= 0 && started) { saveT = 5; EmitSave(); }
        }

        void PickCrystals()
        {
            foreach (var cv in crystals)
            {
                if (cv.got) continue;
                var c = cv.c;
                if (Mx.Hypot((float)c.x - player.x, (float)c.y - (player.y + 0.9f), (float)c.z - player.z) >= 2.1f) continue;
                cv.got = true;
                cv.root.SetActive(false);
                int got = 0;
                foreach (var x in crystals) if (x.got) got++;
                toast = got == crystals.Count ? "すべての光のかけらを集めました!" : "光のかけら " + got + "/" + crystals.Count + "(" + c.hint + ")";
                toastT = 3.2f;
                for (int i = 0; i < 60; i++)
                {
                    float a = Random.value * Mathf.PI * 2, u = Random.value * 2 - 1, s = 4 + Random.value * 6, kk = Mathf.Sqrt(1 - u * u);
                    var e = new ParticleSystem.EmitParams
                    {
                        position = Sp.U((float)c.x, (float)c.y, (float)c.z),
                        velocity = Sp.U(Mathf.Cos(a) * kk * s, u * s + 3, Mathf.Sin(a) * kk * s),
                    };
                    burst.Emit(e, 1);
                }
                if (got == crystals.Count) { done = true; sfx.Play(fanfare, 0.8f); }
                else sfx.Play(chime, 0.7f);
                EmitSave();
            }
        }

        // カメラは主人公にしっかりついていく。地面にめりこむときだけ近づける
        void PlaceCamera(float dt, bool snap = false)
        {
            if (player == null || cam == null) return;
            camTY = snap ? player.y : camTY + (player.y - camTY) * (1 - Mathf.Exp(-dt * 12));
            float tx = player.x, ty = camTY + 1.5f, tz = player.z;
            float cp = Mathf.Cos(camPitch), spch = Mathf.Sin(camPitch);
            float dist = camDist;
            for (int i = 1; i <= 12; i++)
            {
                float t = i / 12f * camDist;
                float x = tx + Mathf.Sin(camYaw) * cp * t, z = tz + Mathf.Cos(camYaw) * cp * t, y = ty + spch * t;
                if (y < W.Sample(heights, x, z) + 0.5f) { dist = Mathf.Max(1.2f, t - camDist / 12); break; }
            }
            camDistNow = snap || dist < camDistNow ? dist : camDistNow + (dist - camDistNow) * (1 - Mathf.Exp(-dt * 3));
            float dd = camDistNow;
            float px = tx + Mathf.Sin(camYaw) * cp * dd, py = ty + spch * dd, pz = tz + Mathf.Cos(camYaw) * cp * dd;
            float ground = W.Sample(heights, px, pz);
            py = Mathf.Max(py, ground + 0.4f, ground < W.WATER ? W.WATER + 0.35f : -99);
            if (!started) return;
            cam.transform.position = Sp.U(px, py, pz);
            cam.transform.LookAt(Sp.U(tx, ty, tz));
        }

        void Animate(float dt)
        {
            var p = player;
            rig.root.position = Sp.U(p.x, p.y, p.z);
            rig.root.rotation = Sp.Yaw(p.yaw);
            float sp = p.speed;
            bool moving = sp > 0.6f && p.onGround;
            animPhase += dt * (moving ? 2.2f + sp * 0.9f : 2);
            float sw = moving ? Mathf.Min(1, sp / 8) * 0.9f : 0;
            float al = Mathf.Sin(animPhase) * sw, ar = -al, ll = -al, lr = al;
            float bodyX = moving ? sp * 0.012f : 0, bodyY = moving ? Mathf.Abs(Mathf.Sin(animPhase)) * 0.08f * sw : Mathf.Sin(clock * 2) * 0.015f;
            if (!p.onGround && !p.swimming && !p.gliding) { al = -2.4f; ar = -2.4f; ll = 0.5f; lr = -0.3f; bodyY = 0; }
            if (p.gliding) { al = -2.9f; ar = -2.9f; ll = 0.15f; lr = 0.25f; bodyX = 0.25f; bodyY = 0; }
            if (p.swimming) { float s = Mathf.Sin(animPhase * 1.2f); al = -1.6f + s * 1.2f; ar = -1.6f - s * 1.2f; ll = s * 0.5f; lr = -s * 0.5f; bodyX = 1.1f; bodyY = -0.2f; }
            float k = Mathf.Min(1, dt * 14);
            rAL += (al - rAL) * k; rAR += (ar - rAR) * k; rLL += (ll - rLL) * k; rLR += (lr - rLR) * k; rBX += (bodyX - rBX) * k;
            float z = p.gliding ? 0.35f : 0;
            // 左右を入れかえたので、z の回転は向きが逆になる
            rig.armL.localRotation = Quaternion.Euler(rAL * Mathf.Rad2Deg, 0, z * Mathf.Rad2Deg);
            rig.armR.localRotation = Quaternion.Euler(rAR * Mathf.Rad2Deg, 0, -z * Mathf.Rad2Deg);
            rig.legL.localRotation = Quaternion.Euler(rLL * Mathf.Rad2Deg, 0, 0);
            rig.legR.localRotation = Quaternion.Euler(rLR * Mathf.Rad2Deg, 0, 0);
            rig.body.localRotation = Quaternion.Euler(rBX * Mathf.Rad2Deg, 0, 0);
            rig.body.localPosition = new Vector3(0, bodyY + (p.swimming ? 0.6f : 0), 0);
            if (rig.glider.gameObject.activeSelf != p.gliding) rig.glider.gameObject.SetActive(p.gliding);
            rig.root.gameObject.SetActive(started);
        }
        float rAL, rAR, rLL, rLR, rBX;

        // ---- 時間と光 ----
        void UpdateSky(float dt)
        {
            float a = (dayT - 0.25f) * Mathf.PI * 2;
            float elev = Mathf.Sin(a);
            Vector3 sunDir = new Vector3(Mathf.Cos(a) * 0.85f, elev, 0.42f).normalized;
            var mood = MoodAt(elev);
            float night = Mx.Clamp(-elev * 4, 0, 1);
            skyMat.SetColor("_Top", mood.top.gamma);
            skyMat.SetColor("_Horizon", mood.hor.gamma);
            skyMat.SetColor("_Ground", mood.hor.gamma);
            skyMat.SetVector("_SunDir", Sp.U(sunDir));
            skyMat.SetFloat("_Night", night);
            RenderSettings.fogColor = mood.hor.gamma;
            cam.backgroundColor = mood.hor.gamma;
            float hk = mood.hemi * 0.75f;
            RenderSettings.ambientSkyColor = (mood.amb * hk).gamma;
            RenderSettings.ambientEquatorColor = (Color.Lerp(mood.amb, Ground, 0.5f) * hk).gamma;
            RenderSettings.ambientGroundColor = (Ground * hk).gamma;
            Vector3 lightDir = elev > -0.05f ? sunDir : -sunDir;
            sun.color = mood.light.gamma;
            sun.intensity = mood.li * 0.42f;
            sun.transform.rotation = Quaternion.LookRotation(-Sp.U(lightDir));
            // 空の色が変わるので、映り込みもときどき作り直す(低画質では作り直さない)
            envT -= dt;
            if (envT <= 0 && Gfx.Current != Gfx.Level.Low)
            {
                envT = Gfx.Current == Gfx.Level.Mid ? 6 : 3;
                probe.RenderProbe();
            }
            Mats.SetEmission(windowMat, Mx.Hex(0xffc46b), night * 1.8f);
            Mats.SetEmission(lampMat, Mx.Hex(0xffd36b), 0.4f + night * 2.5f);
            if (beamMat != null) beamMat.SetColor("_Color", new Color(1f, 0.91f, 0.66f, 0.14f * night));
            Mats.SetEmission(crystalMat, Mx.Hex(0x5fd8ff), 1.4f + night * 1.6f);
            var wc = new Color(Mathf.Lerp(0.09f, 0.18f, 1 - night), Mathf.Lerp(0.2f, 0.5f, 1 - night), Mathf.Lerp(0.35f, 0.71f, 1 - night)).gamma;
            waterMat.SetColor("_Color", new Color(wc.r, wc.g, wc.b, 0.82f));
            UpdateFireflies(night, started ? player.x : 0, started ? player.z : 0);
        }

        // ====================================================================
        // ページへ送る
        // ====================================================================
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

        void EmitHud()
        {
            if (!built) return;
            string hint = null;
            if (hintOn && started)
            {
                CrystalView best = null;
                float bd = float.MaxValue;
                foreach (var cv in crystals)
                    if (!cv.got)
                    {
                        float d = Mx.Hypot((float)cv.c.x - player.x, (float)cv.c.z - player.z);
                        if (d < bd) { bd = d; best = cv; }
                    }
                if (best != null)
                {
                    float a = Mathf.Atan2((float)best.c.x - player.x, (float)best.c.z - player.z);
                    float camF = Mathf.Atan2(-Mathf.Sin(camYaw), -Mathf.Cos(camYaw));
                    float rel = Mx.WrapAngle(a - camF);
                    hint = "{\"angle\":" + (-rel).ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) +
                           ",\"dist\":" + Mathf.RoundToInt(bd) + ",\"text\":\"" + Esc(best.c.hint) + "\"}";
                }
            }
            float h = (dayT * 24 + 24) % 24;
            int hh = Mathf.FloorToInt(h), mm = Mathf.FloorToInt((h - hh) * 60);
            string part = h < 5 ? "夜" : h < 8 ? "朝" : h < 16 ? "昼" : h < 19 ? "夕方" : "夜";
            var got = new List<int>();
            foreach (var cv in crystals) if (cv.got) got.Add(cv.c.id);
            var j = new JsonOut("hud")
                .Bool("started", started).Int("found", got.Count).Int("total", crystals.Count).Num("time", playTime, 2)
                .Str("clock", hh + ":" + mm.ToString("00")).Str("part", part);
            if (hint != null) j.Raw("hint", hint); else j.Null("hint");
            if (toast != null) j.Str("toast", toast); else j.Null("toast");
            j.Bool("done", done).Bool("swimming", player.swimming).Bool("gliding", player.gliding)
             .Num("px", player.x, 2).Num("pz", player.z, 2).Num("yaw", player.yaw, 3).Ints("got", got);
            j.Send();
        }

        void EmitSave()
        {
            var got = new List<int>();
            foreach (var cv in crystals) if (cv.got) got.Add(cv.c.id);
            new JsonOut("save").Ints("found", got).Num("time", Mathf.Round(playTime * 10) / 10, 1).Send();
        }
    }
}
