using System.Collections.Generic;
using UnityEngine;

namespace S29.Circuit
{
    /// <summary>
    /// サンセット・サーキット(Unity 版)。場面づくり・進行・カメラ・音・ページとのやりとり。
    /// 操作の合成(キーボードのなめらかさ、ゲームパッド、自動アクセル)はページ側で行い、毎フレーム "in|…" で受け取る。
    /// HUD とミニマップもページ側の React が描くので、ここからは "hud" を送るだけ。
    /// </summary>
    public class CircuitGame : MonoBehaviour
    {
        static readonly int[] CarHex = { 0xc2410c, 0x2563eb, 0x16a34a, 0x9333ea };
        static readonly Color Fog = Mx.Hex(0xe98a6a);
        static readonly Vector3 Sun3 = new Vector3(-0.75f, 0.12f, 0.65f).normalized; // 計算上の座標の太陽の向き

        // ---- 場面 ----
        Camera cam;
        PostFx post;
        Light sun;
        Transform world;
        Transform glint;
        Transform sea;
        bool built;

        // ---- 車 ----
        readonly List<Car> cars = new List<Car>();
        CarView[] views;
        struct Pose { public float x, y, z, h; }
        Pose[] prev, rp;

        // ---- 進行 ----
        string phase = "ready";
        float count = 3, time, clock, shake, wrongT, hudT, orbit, acc;
        float bestLap = -1;
        int place;
        Control input;
        bool braking;
        int view; // 0: うしろ 1: うしろ(遠め) 2: 運転席
        static readonly string[] ViewNames = { "chase", "far", "hood" };
        float camDirX, camDirZ = 1, camY;
        const float STEP = 1f / 120f;

        // ---- 効果 ----
        ParticleSystem smoke, sparks;
        Skids skids;
        readonly Vector3?[] lastMark = new Vector3?[8];

        // ---- 音 ----
        Sfx sfx;
        AudioSource engine, skidSnd;
        AudioClip beep, beepLong, thud;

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
                        Gfx.Apply(Gfx.Initial, sun, 140f);
                        sfx.SetMuted(Bridge.B(a, 2));
                        built = true;
                        Bridge.Emit("{\"t\":\"ready\"}");
                        Emit();
                    }
                    break;
                case "in":
                    input.throttle = Bridge.F(a, 1);
                    input.brake = Bridge.F(a, 2);
                    input.steer = Mx.Clamp(Bridge.F(a, 3), -1, 1);
                    input.drift = Bridge.B(a, 4);
                    input.boost = Bridge.B(a, 5);
                    break;
                case "start": if (built) StartRace(); break;
                case "view": if (built) CycleView(); break;
                case "mute": if (sfx != null) sfx.SetMuted(Bridge.B(a, 1)); break;
                case "quality": if (built) Gfx.Apply(Gfx.Parse(Bridge.S(a, 1, "high")), sun, 140f); break;
            }
        }

        // ====================================================================
        // 場面を作る
        // ====================================================================
        void Build()
        {
            float dens = Gfx.Density(Gfx.Initial);
            world = new GameObject("World").transform;

            // カメラ
            cam = Camera.main;
            if (cam == null) { var cgo = new GameObject("Camera"); cgo.tag = "MainCamera"; cam = cgo.AddComponent<Camera>(); cgo.AddComponent<AudioListener>(); }
            cam.nearClipPlane = 0.3f; cam.farClipPlane = 3500f; cam.fieldOfView = 62;
            cam.clearFlags = CameraClearFlags.Skybox;
            post = cam.GetComponent<PostFx>() ?? cam.gameObject.AddComponent<PostFx>();
            post.bloomStrength = 0.5f; post.bloomThreshold = 0.9f; post.vignette = 0.42f; post.exposure = 1.05f;

            // 空・霧・光
            var sky = Mats.Sky();
            sky.SetColor("_Top", Mx.Hex(0x3b2a6b));
            sky.SetColor("_Horizon", Mx.Hex(0xff9a5a));
            sky.SetColor("_Ground", new Color(0.35f, 0.2f, 0.35f));
            sky.SetVector("_SunDir", Sp.U(Sun3));
            sky.SetColor("_SunColor", new Color(1f, 0.75f, 0.45f));
            sky.SetFloat("_SunSize", 400);
            RenderSettings.skybox = sky;
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = Fog;
            RenderSettings.fogStartDistance = 140; RenderSettings.fogEndDistance = 950;
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = Mx.Hex(0xffd6b0) * 0.85f;
            RenderSettings.ambientEquatorColor = Mx.Hex(0xc98a7a) * 0.7f;
            RenderSettings.ambientGroundColor = Mx.Hex(0x3b2b52) * 0.8f;

            var sgo = new GameObject("Sun");
            sun = sgo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = Mx.Hex(0xffb27a);
            sun.intensity = 1.35f;
            sun.shadowBias = 0.05f; sun.shadowNormalBias = 0.4f;
            sgo.transform.rotation = Quaternion.LookRotation(-Sp.U(Sun3.x, 0.45f, Sun3.z).normalized);
            RenderSettings.sun = sun;

            // 空を映り込ませる(車の塗装・海)
            var probe = new GameObject("SkyProbe").AddComponent<ReflectionProbe>();
            probe.mode = UnityEngine.Rendering.ReflectionProbeMode.Realtime;
            probe.refreshMode = UnityEngine.Rendering.ReflectionProbeRefreshMode.ViaScripting;
            probe.cullingMask = 0;
            probe.size = new Vector3(5000, 2000, 5000);
            probe.resolution = 128;
            probe.clearFlags = UnityEngine.Rendering.ReflectionProbeClearFlags.Skybox;
            probe.RenderProbe();

            BuildGround();
            BuildTrack();
            BuildScenery(dens);
            BuildCars();
            BuildFx(dens);
            BuildSound();
            ResetCars();
            PlaceCamera(true, 0);
        }

        Vector2 Center()
        {
            float cx = 0, cz = 0;
            foreach (var s in Track.S) { cx += s.p.x; cz += s.p.z; }
            return new Vector2(cx / Track.N, cz / Track.N);
        }

        void BuildGround()
        {
            var c = Center();
            // 芝生の円
            var grass = Tex.Noise(new Color(86 / 255f, 128 / 255f, 62 / 255f), 40, 3, "grass");
            var gm = Mats.Lit(0.05f, 0, grass, "grass");
            gm.mainTextureScale = new Vector2(60, 60);
            Spawn.Mesh("Grass", Disc(420, 0, 72, 60), gm, world, false, true).transform.position = Sp.U(c.x, -0.25f, c.y);
            // 砂浜の輪
            var sandT = Tex.Noise(new Color(222 / 255f, 196 / 255f, 150 / 255f), 30, 5, "sand");
            var sm = Mats.Lit(0.05f, 0, sandT, "sand");
            sm.mainTextureScale = new Vector2(40, 40);
            Spawn.Mesh("Sand", Disc(470, 419, 72, 40), sm, world, false, true).transform.position = Sp.U(c.x, -0.3f, c.y);
            // 海(カメラについてくる、波で揺れる板)
            var wm = Mats.Water(new Color(0.23f, 0.35f, 0.55f, 0.9f), new Color(0.12f, 0.16f, 0.32f, 1f));
            wm.SetFloat("_Wave", 0.6f); wm.SetFloat("_Speed", 0.8f); wm.SetFloat("_Glossiness", 0.95f);
            sea = Spawn.Mesh("Sea", Grid(2600, 110), wm, world, false, false).transform;
            sea.position = Sp.U(c.x, -0.6f, c.y);
            // 海に映る夕日の光の帯
            var gt = new Texture2D(64, 4, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp, name = "glint" };
            var px = new Color[64 * 4];
            for (int y = 0; y < 4; y++)
                for (int x = 0; x < 64; x++)
                {
                    float u = (x + 0.5f) / 64f, a = Mathf.Pow(1 - Mathf.Abs(u - 0.5f) * 2, 1.6f) * 0.55f;
                    px[y * 64 + x] = new Color(1f, 0.75f, 0.45f, a);
                }
            gt.SetPixels(px); gt.Apply();
            var mb = new MeshBuilder();
            mb.Quad(new Vector3(-45, 0, -700), new Vector3(45, 0, -700), new Vector3(45, 0, 700), new Vector3(-45, 0, 700), Vector3.up);
            glint = Spawn.Mesh("Glint", mb.Build("glint"), Mats.Glow(new Color(1.2f, 0.85f, 0.55f, 1f), gt), world, false, false).transform;
        }

        /// <summary>円板(inner > 0 なら輪)。uvRepeat は外径あたりのくり返し数。</summary>
        static Mesh Disc(float outer, float inner, int seg, float uvRepeat)
        {
            var mb = new MeshBuilder();
            for (int i = 0; i < seg; i++)
            {
                float a0 = i * Mathf.PI * 2 / seg, a1 = (i + 1) * Mathf.PI * 2 / seg;
                Vector3 o0 = new Vector3(Mathf.Cos(a0), 0, Mathf.Sin(a0)), o1 = new Vector3(Mathf.Cos(a1), 0, Mathf.Sin(a1));
                System.Func<Vector3, Vector2> U = p => new Vector2(p.x / (outer * 2) + 0.5f, p.z / (outer * 2) + 0.5f);
                Vector3 p0 = o0 * outer, p1 = o1 * outer, q0 = o0 * inner, q1 = o1 * inner;
                if (inner <= 0) mb.Tri(Vector3.zero, p0, p1, U(Vector3.zero), U(p0), U(p1), Vector3.up);
                else
                {
                    mb.Tri(q0, p0, p1, U(q0), U(p0), U(p1), Vector3.up);
                    mb.Tri(q0, p1, q1, U(q0), U(p1), U(q1), Vector3.up);
                }
            }
            return mb.Build("disc");
        }

        /// <summary>真ん中が原点の、細かく分けた板(海)。</summary>
        public static Mesh Grid(float size, int n)
        {
            var mb = new MeshBuilder();
            var idx = new int[(n + 1) * (n + 1)];
            for (int j = 0; j <= n; j++)
                for (int i = 0; i <= n; i++)
                {
                    var p = new Vector3(-size / 2 + size * i / n, 0, -size / 2 + size * j / n);
                    idx[j * (n + 1) + i] = mb.V(p, Vector3.up, new Vector2((float)i / n, (float)j / n), Color.white);
                }
            for (int j = 0; j < n; j++)
                for (int i = 0; i < n; i++)
                {
                    int a = idx[j * (n + 1) + i], b = idx[j * (n + 1) + i + 1], c = idx[(j + 1) * (n + 1) + i], d = idx[(j + 1) * (n + 1) + i + 1];
                    // Cross(c-a, b-a) は上向き
                    mb.Index(a, c, b); mb.Index(b, c, d);
                }
            var m = mb.Build("grid");
            m.bounds = new Bounds(Vector3.zero, new Vector3(size, 20, size));
            return m;
        }

        /// <summary>
        /// コースに沿った帯。a, b は中心からの横位置、ya, yb は路面からの高さ。
        /// face は表にしたい向き(計算上の座標、サンプルごと)。両面にするときは doubleSided。
        /// </summary>
        static Mesh Ribbon(float a, float b, float ya, float yb, float vLen, System.Func<Track.Sample, Vector3> face, bool doubleSided = false, float bottomY = float.NaN)
        {
            var mb = new MeshBuilder();
            int N = Track.N;
            var ia = new int[N + 1];
            var ib = new int[N + 1];
            for (int k = 0; k <= N; k++)
            {
                var s = Track.S[k % N];
                float v = (k == N ? Track.Length : s.s) / vLen;
                Vector3 A = s.p + s.r * a + Vector3.up * ya, B = s.p + s.r * b + Vector3.up * yb;
                if (!float.IsNaN(bottomY)) B = new Vector3(A.x, bottomY, A.z);
                Vector3 n = Vector3.Cross(s.t, B - A).normalized; // 計算上の座標
                Vector3 f = face(s);
                if (Vector3.Dot(n, f) < 0) n = -n;
                ia[k] = mb.V(Sp.U(A), Sp.U(n), new Vector2(0, v), Color.white);
                ib[k] = mb.V(Sp.U(B), Sp.U(n), new Vector2(1, v), Color.white);
            }
            // 並び順は最初の四角形で確かめて、全体をそろえる
            Vector3 a0 = Sp.U(Track.S[0].p + Track.S[0].r * a), b0 = Sp.U(Track.S[0].p + Track.S[0].r * b + Vector3.up * yb), a1 = Sp.U(Track.S[1].p + Track.S[1].r * a);
            if (!float.IsNaN(bottomY)) b0 = new Vector3(a0.x, bottomY, a0.z);
            Vector3 want = Sp.U(face(Track.S[0]));
            bool flip = Vector3.Dot(Vector3.Cross(b0 - a0, a1 - a0), want) < 0;
            for (int k = 0; k < N; k++)
            {
                int p = ia[k], q = ib[k], r = ia[k + 1], t = ib[k + 1];
                if (!flip) { mb.Index(p, q, r); mb.Index(q, t, r); }
                else { mb.Index(p, r, q); mb.Index(q, r, t); }
                if (doubleSided)
                {
                    if (flip) { mb.Index(p, q, r); mb.Index(q, t, r); }
                    else { mb.Index(p, r, q); mb.Index(q, r, t); }
                }
            }
            return mb.Build("ribbon");
        }

        void BuildTrack()
        {
            System.Func<Track.Sample, Vector3> up = s => Vector3.up;
            var road = Mats.Lit(0.15f, 0, Tex.Asphalt(), "road");
            Spawn.Mesh("Road", Ribbon(-Track.RoadHalf, Track.RoadHalf, 0.05f, 0.05f, 18, up), road, world, false, true);
            var curb = Mats.Lit(0.3f, 0, Tex.Stripes(Mx.Hex(0xd63a2f), Mx.Hex(0xf4f1ea), 4, "curb"), "curb");
            Spawn.Mesh("CurbL", Ribbon(-Track.RoadHalf - 1.5f, -Track.RoadHalf, 0.12f, 0.06f, 6, up), curb, world, false, true);
            Spawn.Mesh("CurbR", Ribbon(Track.RoadHalf, Track.RoadHalf + 1.5f, 0.06f, 0.12f, 6, up), curb, world, false, true);
            var shoulder = Mats.Lit(0.05f, 0, Tex.Noise(new Color(120 / 255f, 132 / 255f, 92 / 255f), 30, 9, "shoulder"), "shoulder");
            Spawn.Mesh("ShoulderL", Ribbon(-Track.Wall, -Track.RoadHalf - 1.5f, 0f, 0.1f, 10, up), shoulder, world, false, true);
            Spawn.Mesh("ShoulderR", Ribbon(Track.RoadHalf + 1.5f, Track.Wall, 0.1f, 0f, 10, up), shoulder, world, false, true);
            var wall = Mats.Lit(0.4f, 0, Tex.Stripes(Mx.Hex(0xe9e4dc), Mx.Hex(0xc8402f), 2, "wall"), "wall");
            wall.SetFloat("_Cull", 0);
            foreach (int sg in new[] { -1, 1 })
            {
                int s2 = sg;
                var go = Spawn.Mesh("Wall", Ribbon(sg * Track.Wall, sg * Track.Wall, 1.1f, 0f, 4, s => -s.r * s2, false), wall, world, true, true);
                go.transform.localPosition = Vector3.zero;
            }
            var skirt = Mats.Lit(0.05f, 0, null, "skirt");
            skirt.SetColor("_Color", Mx.Hex(0x8a7f78));
            skirt.SetFloat("_Cull", 0);
            foreach (int sg in new[] { -1, 1 })
            {
                int s2 = sg;
                Spawn.Mesh("Skirt", Ribbon(sg * Track.Wall, sg * Track.Wall, 0, 0, 10, s => s.r * s2, false, -0.3f), skirt, world, false, true);
            }

            // スタートラインとゲート
            var S0 = Track.S[0];
            float h0 = Mathf.Atan2(S0.t.x, S0.t.z);
            var ct = new Texture2D(16, 2, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp, name = "checker" };
            for (int i = 0; i < 16; i++) for (int j = 0; j < 2; j++) ct.SetPixel(i, j, (i + j) % 2 == 1 ? new Color(0.07f, 0.07f, 0.07f) : new Color(0.96f, 0.96f, 0.96f));
            ct.Apply();
            var mb = new MeshBuilder();
            mb.Quad(new Vector3(-Track.RoadHalf, 0, -1.2f), new Vector3(Track.RoadHalf, 0, -1.2f), new Vector3(Track.RoadHalf, 0, 1.2f), new Vector3(-Track.RoadHalf, 0, 1.2f), Vector3.up);
            var chk = Spawn.Mesh("StartLine", mb.Build("start"), Mats.Lit(0.2f, 0, ct, "checker"), world, false, true);
            chk.transform.position = Sp.U(S0.p.x, S0.p.y + 0.08f, S0.p.z);
            chk.transform.rotation = Sp.Yaw(h0);

            var gate = Spawn.Group("Gate", world).transform;
            var gmb = new MeshBuilder();
            gmb.color = Mx.Hex(0x2a2d36);
            foreach (int sg in new[] { -1, 1 }) gmb.Box(new Vector3(sg * (Track.Wall + 0.8f), 4.5f, 0), new Vector3(1.2f, 9, 1.2f));
            gmb.Box(new Vector3(0, 8.6f, 0), new Vector3(Track.Wall * 2 + 3, 2.2f, 0.6f));
            Spawn.Mesh("GateFrame", gmb.Build("gate"), Mats.Lit(0.55f, 0.6f, null, "gate"), gate, true, true);
            // 横断幕の文字(後ろから来る車に読めるように、進む向きと逆を向ける)
            var tgo = new GameObject("Banner");
            tgo.transform.SetParent(gate, false);
            tgo.transform.localPosition = new Vector3(0, 8.6f, -0.32f);
            var tm = tgo.AddComponent<TextMesh>();
            tm.text = "SUNSET  CIRCUIT";
            tm.font = BuiltinFont();
            tm.fontSize = 64; tm.characterSize = 0.1f;
            tm.anchor = TextAnchor.MiddleCenter; tm.alignment = TextAlignment.Center;
            tm.color = new Color(1f, 0.6f, 0.24f);
            var tr = tgo.GetComponent<MeshRenderer>();
            if (tm.font != null) tr.sharedMaterial = tm.font.material;
            gate.position = Sp.U(S0.p);
            gate.rotation = Sp.Yaw(h0);
        }

        public static Font BuiltinFont()
        {
            Font f = null;
            try { f = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); } catch { }
            if (f == null) { try { f = Resources.GetBuiltinResource<Font>("Arial.ttf"); } catch { } }
            return f;
        }

        float DistToTrack(float x, float z)
        {
            var p = Track.S[Track.Nearest(x, z)].p;
            return Mx.Hypot(p.x - x, p.z - z);
        }

        void BuildScenery(float dens)
        {
            var c = Center();
            var r = new Lcg(42);
            // 木(幹と葉をまとめて一つのメッシュに)
            var mb = new MeshBuilder();
            int treeCount = Mathf.RoundToInt(320 * dens), placed = 0, tries = 0;
            while (placed < treeCount && tries < 6000)
            {
                tries++;
                float a = r.Next() * Mathf.PI * 2, d = Mathf.Sqrt(r.Next()) * 400;
                float x = c.x + Mathf.Cos(a) * d, z = c.y + Mathf.Sin(a) * d;
                if (DistToTrack(x, z) < Track.Wall + 7) continue;
                float s = 0.7f + r.Next() * 0.7f;
                float rot = r.Next() * 360f;
                float sy = s * (0.8f + r.Next() * 0.5f);
                mb.SetTRS(Sp.U(x, -0.25f, z), Quaternion.Euler(0, rot, 0), new Vector3(s, sy, s));
                mb.color = Mx.Hex(0x6b4a33);
                mb.Cylinder(Vector3.zero, 0.5f, 0.28f, 8, 6, false);
                var leaf = Mx.Hsl(0.27f + r.Next() * 0.08f, 0.45f, 0.28f + r.Next() * 0.12f);
                leaf.a = 0.6f;
                mb.color = leaf;
                mb.Ico(new Vector3(0, 8.6f, 0), 3, new Vector3(1.25f, 0.75f, 1.25f), 0, 0.12f, (uint)placed + 5);
                placed++;
                if (mb.Count > 60000) { Spawn.Mesh("Trees", mb.Build("trees"), Mats.Lit(0.1f, 0, null, "tree"), world, true, true); mb.Clear(); }
            }
            if (mb.Count > 0) Spawn.Mesh("Trees", mb.Build("trees"), Mats.Lit(0.1f, 0, null, "tree"), world, true, true);
            Shader.SetGlobalFloat("_S29Wind", 0.25f);

            // 遠くの山(夕日の方角は海にあける)
            mb.Clear();
            for (int i = 0; i < 40; i++)
            {
                float a = (float)i / 40 * Mathf.PI * 2 + r.Next() * 0.1f;
                if (Mathf.Cos(a) * Sun3.x + Mathf.Sin(a) * Sun3.z > 0.55f) continue;
                float d = 900 + r.Next() * 250, hgt = 120 + r.Next() * 220, w = 160 + r.Next() * 160;
                mb.SetTRS(Sp.U(c.x + Mathf.Cos(a) * d, -5, c.y + Mathf.Sin(a) * d), Quaternion.Euler(0, r.Next() * 360, 0), new Vector3(w, hgt, w));
                mb.color = Mx.Hex(0x5b4a72);
                mb.Cylinder(Vector3.zero, 0.5f, 0, 1, 7, false);
            }
            Spawn.Mesh("Mountains", mb.Build("mountains"), Mats.Lit(0, 0, null, "mount"), world, false, false);

            // 観客席(計算上の座標で作り、z を反転して置く)
            mb.Clear();
            mb.color = Mx.Hex(0xd9d4cc);
            for (int i = 0; i < 6; i++) mb.Box(new Vector3(0, 0.6f + i * 1.2f, i * 2.4f), new Vector3(60, 1.2f, 2.4f));
            mb.color = Mx.Hex(0xc2410c);
            mb.Box(new Vector3(0, 11, 6), new Vector3(62, 0.5f, 16));
            int crowdN = Mathf.RoundToInt(180 * Mathf.Min(2, dens));
            for (int i = 0; i < crowdN; i++)
            {
                int row = i % 6;
                mb.color = Mx.Hsl(r.Next(), 0.65f, 0.55f);
                mb.Box(new Vector3(-28 + r.Next() * 56, 1.7f + row * 1.2f, row * 2.4f), new Vector3(0.6f, 0.9f, 0.5f));
            }
            var stand = Spawn.Mesh("Stand", mb.Build("stand"), Mats.Lit(0.15f, 0, null, "stand"), world, true, true).transform;
            var sAt = Track.S[Track.N - 40];
            stand.position = Sp.U(sAt.p.x - sAt.r.x * (Track.Wall + 14), sAt.p.y, sAt.p.z - sAt.r.z * (Track.Wall + 14));
            stand.rotation = Sp.GroupYaw(Mathf.Atan2(-sAt.r.x, -sAt.r.z) + Mathf.PI);
        }

        // ====================================================================
        // 車
        // ====================================================================
        class CarView
        {
            public Transform root, body, flame;
            public Transform[] wheels = new Transform[4];
            public Transform[] front = new Transform[2];
            public Material tail, flameMat;
        }

        void BuildCars()
        {
            views = new CarView[4];
            var dark = Mats.Lit(0.3f, 0, null, "car-dark"); dark.SetColor("_Color", Mx.Hex(0x16181d));
            var glass = Mats.Lit(0.92f, 0.9f, null, "car-glass"); glass.SetColor("_Color", Mx.Hex(0x18222e));
            var rim = Mats.Lit(0.75f, 0.85f, null, "car-rim"); rim.SetColor("_Color", Mx.Hex(0x9aa3ad));
            var head = Mats.Emissive(Color.white, Mx.Hex(0xfff3d6), 3f);
            for (int i = 0; i < 4; i++)
            {
                var v = new CarView();
                v.root = Spawn.Group("Car" + i, world).transform;
                v.body = Spawn.Group("Body", v.root).transform;
                var paint = Mats.Lit(0.85f, 0.5f, null, "paint" + i);
                paint.SetColor("_Color", Mx.Hex(CarHex[i]));
                var mb = new MeshBuilder();
                mb.Box(new Vector3(0, 0.62f, 0), new Vector3(2.1f, 0.5f, 4.4f));
                mb.Box(new Vector3(0, 0.55f, 2.4f), new Vector3(1.95f, 0.28f, 0.9f), Quaternion.Euler(-7, 0, 0));
                mb.Box(new Vector3(0, 1.38f, -0.4f), new Vector3(1.5f, 0.07f, 1.5f));
                mb.Box(new Vector3(0, 1.18f, -2.1f), new Vector3(2.1f, 0.08f, 0.5f));
                Spawn.Mesh("Paint", mb.Build("paint"), paint, v.body);
                mb.Clear();
                mb.Box(new Vector3(0, 0.38f, 0), new Vector3(2.16f, 0.18f, 3.0f));
                mb.Box(new Vector3(-0.7f, 1.0f, -2.05f), new Vector3(0.12f, 0.32f, 0.12f));
                mb.Box(new Vector3(0.7f, 1.0f, -2.05f), new Vector3(0.12f, 0.32f, 0.12f));
                Spawn.Mesh("Dark", mb.Build("dark"), dark, v.body);
                mb.Clear();
                mb.Box(new Vector3(0, 1.1f, -0.35f), new Vector3(1.62f, 0.5f, 1.9f));
                Spawn.Mesh("Glass", mb.Build("glass"), glass, v.body);
                mb.Clear();
                mb.Box(new Vector3(-0.62f, 0.7f, 2.82f), new Vector3(0.5f, 0.14f, 0.06f));
                mb.Box(new Vector3(0.62f, 0.7f, 2.82f), new Vector3(0.5f, 0.14f, 0.06f));
                Spawn.Mesh("Head", mb.Build("head"), head, v.body, false, false);
                mb.Clear();
                mb.Box(new Vector3(-0.65f, 0.72f, -2.22f), new Vector3(0.6f, 0.14f, 0.06f));
                mb.Box(new Vector3(0.65f, 0.72f, -2.22f), new Vector3(0.6f, 0.14f, 0.06f));
                v.tail = Mats.Emissive(Mx.Hex(0xff2a2a), Mx.Hex(0xff1a1a), 1.6f);
                Spawn.Mesh("Tail", mb.Build("tail"), v.tail, v.body, false, false);

                // 炎(ブースト・ミニターボ)
                mb.Clear();
                mb.Cylinder(Vector3.zero, 0.26f, 0, 1.6f, 10, false, true);
                var fl = Spawn.Group("Flame", v.body).transform;
                fl.localPosition = new Vector3(0, 0.55f, -2.2f);
                fl.localRotation = Quaternion.Euler(-90, 0, 0);
                v.flameMat = Mats.Glow(new Color(0.7f, 1.9f, 3.4f, 0.9f));
                Spawn.Mesh("Cone", mb.Build("flame"), v.flameMat, fl, false, false);
                v.flame = fl;
                fl.gameObject.SetActive(false);

                // タイヤ
                var tire = new MeshBuilder();
                tire.CylinderX(Vector3.zero, 0.43f, 0.38f, 18);
                var tireMesh = tire.Build("tire");
                var rimB = new MeshBuilder();
                rimB.CylinderX(Vector3.zero, 0.24f, 0.4f, 6);
                var rimMesh = rimB.Build("rim");
                float[,] pos = { { -1.06f, 1.45f }, { 1.06f, 1.45f }, { -1.06f, -1.45f }, { 1.06f, -1.45f } };
                for (int w = 0; w < 4; w++)
                {
                    var pivot = Spawn.Group("Pivot", v.root).transform;
                    pivot.localPosition = new Vector3(pos[w, 0], 0.43f, pos[w, 1]);
                    var wheel = Spawn.Group("Wheel", pivot).transform;
                    Spawn.Mesh("Tire", tireMesh, dark, wheel);
                    Spawn.Mesh("Rim", rimMesh, rim, wheel, false, false);
                    v.wheels[w] = wheel;
                    if (w < 2) v.front[w] = pivot;
                }
                views[i] = v;
            }
        }

        void ResetCars()
        {
            cars.Clear();
            cars.Add(CarSim.Make(1, 1, true));
            cars.Add(CarSim.Make(0, 0, false, -3, 0.985f));
            cars.Add(CarSim.Make(0, 1, false, 2.5f, 0.97f));
            cars.Add(CarSim.Make(1, 0, false, 0, 0.955f));
            prev = new Pose[cars.Count];
            rp = new Pose[cars.Count];
            SavePrev();
            BlendPoses(1);
            for (int k = 0; k < lastMark.Length; k++) lastMark[k] = null;
        }

        void SavePrev()
        {
            for (int i = 0; i < cars.Count; i++) { var c = cars[i]; prev[i] = new Pose { x = c.x, y = c.y, z = c.z, h = c.h }; }
        }

        void BlendPoses(float a)
        {
            for (int i = 0; i < cars.Count; i++)
            {
                var c = cars[i]; var p = prev[i];
                rp[i] = new Pose
                {
                    x = p.x + (c.x - p.x) * a, y = p.y + (c.y - p.y) * a, z = p.z + (c.z - p.z) * a,
                    h = p.h + Mx.WrapAngle(c.h - p.h) * a,
                };
            }
        }

        // ====================================================================
        // 効果と音
        // ====================================================================
        void BuildFx(float dens)
        {
            float k = Mathf.Min(2, dens);
            var dot = Tex.Dot("smoke", 1.6f);
            smoke = MakeParticles("Smoke", Mats.Soft(new Color(0.91f, 0.87f, 0.85f, 1f), dot), Mathf.RoundToInt(60 * k), false);
            var sm = smoke.main;
            sm.startLifetime = 0.9f; sm.startSize = 1.2f;
            var sol = smoke.sizeOverLifetime;
            sol.enabled = true;
            sol.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0, 1, 1, 4.3f));
            var col = smoke.colorOverLifetime;
            col.enabled = true;
            var g = new Gradient();
            g.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) },
                      new[] { new GradientAlphaKey(0.55f, 0), new GradientAlphaKey(0, 1) });
            col.color = g;

            sparks = MakeParticles("Sparks", Mats.Glow(Color.white, Tex.Dot("spark", 1.2f)), Mathf.RoundToInt(240 * k), true);
            var spm = sparks.main;
            spm.startLifetime = new ParticleSystem.MinMaxCurve(0.28f, 0.55f);
            spm.startSize = 0.28f;
            spm.gravityModifier = 22f / 9.81f;
            var spc = sparks.colorOverLifetime;
            spc.enabled = true;
            var sg = new Gradient();
            sg.SetKeys(new[] { new GradientColorKey(new Color(1f, 0.6f, 0.2f), 0), new GradientColorKey(new Color(1f, 0.35f, 0.1f), 1) },
                       new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(0, 1) });
            spc.color = sg;

            skids = new Skids(Mathf.RoundToInt(900 * k), world);
        }

        ParticleSystem MakeParticles(string name, Material mat, int max, bool stretch)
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
            pr.renderMode = stretch ? ParticleSystemRenderMode.Stretch : ParticleSystemRenderMode.Billboard;
            if (stretch) { pr.velocityScale = 0.03f; pr.lengthScale = 1f; }
            pr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            pr.receiveShadows = false;
            ps.Play();
            return ps;
        }

        void Puff(Vector3 p3)
        {
            var e = new ParticleSystem.EmitParams
            {
                position = Sp.U(p3.x, p3.y + 0.4f, p3.z),
                velocity = new Vector3((Random.value - 0.5f) * 2, 1.2f, (Random.value - 0.5f) * 2),
                applyShapeToPosition = false,
            };
            smoke.Emit(e, 1);
        }

        void Spark(Vector3 p3, float vx, float vz, int n)
        {
            for (int i = 0; i < n; i++)
            {
                var e = new ParticleSystem.EmitParams
                {
                    position = Sp.U(p3),
                    velocity = Sp.U(vx * 0.6f + (Random.value - 0.5f) * 8, 2 + Random.value * 6, vz * 0.6f + (Random.value - 0.5f) * 8),
                };
                sparks.Emit(e, 1);
            }
        }

        void BuildSound()
        {
            var host = new GameObject("Sound");
            host.transform.SetParent(transform, false);
            sfx = new Sfx(host);
            engine = sfx.Loop(host, Synth.Engine());
            skidSnd = sfx.Loop(host, Synth.Noise("skid", 1800, 1.2f));
            beep = Synth.Beep(); beepLong = Synth.BeepLong(); thud = Synth.Thud();
        }

        void Beep(float freq, bool longer = false) { sfx.Play(longer ? beepLong : beep, 0.25f, freq / 440f); }

        void UpdateSound(float dt)
        {
            var me = cars[0];
            bool on = phase == "race" || phase == "countdown";
            float f = 42 + Mathf.Abs(me.fwd) * 2.1f + (me.boosting ? 26 : 0);
            engine.pitch = Mathf.Lerp(engine.pitch, f / 50f, 1 - Mathf.Exp(-dt / 0.05f));
            float ev = on ? 0.12f + Mathf.Min(Mathf.Abs(me.fwd), 80) * 0.0016f : 0;
            engine.volume = Mathf.Lerp(engine.volume, ev, 1 - Mathf.Exp(-dt / 0.1f));
            skidSnd.volume = Mathf.Lerp(skidSnd.volume, on && me.drifting ? 0.09f : 0, 1 - Mathf.Exp(-dt / 0.05f));
        }

        // ====================================================================
        // 進行
        // ====================================================================
        void StartRace()
        {
            ResetCars();
            phase = "countdown"; count = 3; time = 0; clock = 0; place = 0; wrongT = 0;
            Beep(440);
            PlaceCamera(true, 0);
            Emit();
        }

        void CycleView()
        {
            view = (view + 1) % 3;
            PlaceCamera(true, 0);
            Bridge.Emit("{\"t\":\"view\",\"view\":\"" + ViewNames[view] + "\"}");
        }

        int Rank()
        {
            var me = cars[0];
            int better = 0;
            foreach (var o in cars)
            {
                if (o == me) continue;
                bool ahead;
                if (o.finished && me.finished) ahead = o.finishTime < me.finishTime;
                else if (o.finished) ahead = true;
                else if (me.finished) ahead = false;
                else ahead = o.raw > me.raw;
                if (ahead) better++;
            }
            return better + 1;
        }

        void Emit()
        {
            var c = cars[0];
            var j = new JsonOut("hud")
                .Str("phase", phase).Num("count", count, 2)
                .Int("lap", Mathf.Min(CarSim.Laps, Mathf.Max(1, Mathf.FloorToInt((float)c.raw / Track.N) + 1)))
                .Int("pos", Rank()).Int("cars", cars.Count).Num("time", time, 3)
                .Int("speed", Mathf.RoundToInt(Mathf.Max(0, c.fwd) * 3.6f)).Num("boost", c.boostMeter, 3)
                .Bool("boosting", c.boosting).Bool("drifting", c.drifting)
                .NumOrNull("lastLap", c.laps.Count > 0 ? c.laps[c.laps.Count - 1] : 0, c.laps.Count > 0)
                .NumOrNull("bestLap", bestLap, bestLap >= 0)
                .Bool("wrong", wrongT > 1.2f).Int("place", place).Num("total", c.finished ? c.finishTime : 0, 3)
                .Bool("turbo", c.turbo > 0 && !c.boosting).Bool("driftReady", c.drifting && c.driftT > 0.7f);
            var xs = new float[cars.Count]; var zs = new float[cars.Count];
            for (int i = 0; i < cars.Count; i++) { xs[i] = cars[i].x; zs[i] = cars[i].z; }
            j.Nums("xs", xs, xs.Length, 1).Nums("zs", zs, zs.Length, 1);
            j.Send();
        }

#if UNITY_EDITOR
        // エディタで再生したときだけ、キーボードでも走れるようにする(サイトではページが入力を送る)
        void EditorKeys()
        {
            float steer = (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow) ? 1f : 0f) - (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow) ? 1f : 0f);
            float gas = Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow) ? 1f : 0f;
            float brk = Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow) ? 1f : 0f;
            bool drift = Input.GetKey(KeyCode.Space), boost = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.X);
            if (steer != 0 || gas != 0 || brk != 0 || drift || boost || editorDriving)
            {
                editorDriving = true;
                input.throttle = gas; input.brake = brk; input.steer = steer; input.drift = drift; input.boost = boost;
            }
            if (Input.GetKeyDown(KeyCode.Return) && (phase == "ready" || phase == "finish")) StartRace();
            if (Input.GetKeyDown(KeyCode.C)) CycleView();
        }
        bool editorDriving;
#endif

        void Update()
        {
            if (!built) return;
#if UNITY_EDITOR
            EditorKeys();
#endif
            float dt = Mathf.Min(Time.deltaTime, 1f / 15f);
            clock += dt;
            var me = cars[0];
            braking = input.brake > 0.1f && me.fwd > 1;

            if (phase == "countdown")
            {
                int prevC = Mathf.CeilToInt(count);
                count -= dt;
                if (Mathf.CeilToInt(count) != prevC && count > 0) Beep(440);
                if (count <= 0) { phase = "race"; count = 0; Beep(880, true); }
            }
            if (phase == "race" || phase == "finish")
            {
                if (phase == "race") time += dt;
                int lead = me.raw;
                Control pc = me.finished ? CarSim.Ai(me, clock, lead) : input;
                acc = Mathf.Min(acc + dt, 0.1f);
                while (acc >= STEP)
                {
                    acc -= STEP;
                    SavePrev();
                    float h = CarSim.Step(me, pc, STEP);
                    if (h > 6) { shake = Mathf.Min(1.2f, h / 30); sfx.Play(thud, Mathf.Min(0.4f, h / 60f) * 1.5f); }
                    for (int i = 1; i < cars.Count; i++) CarSim.Step(cars[i], CarSim.Ai(cars[i], clock, lead), STEP);
                    float bump = CarSim.Collide(cars);
                    if (bump > 4) { shake = Mathf.Max(shake, Mathf.Min(0.8f, bump / 25)); sfx.Play(thud, Mathf.Min(0.4f, bump / 60f) * 1.5f); }
                }
                BlendPoses(acc / STEP);
                foreach (var c in cars)
                {
                    if (CarSim.LapCheck(c, time) && c == me)
                    {
                        float l = c.laps[c.laps.Count - 1];
                        if (bestLap < 0 || l < bestLap) bestLap = l;
                        if (c.finished)
                        {
                            place = 0;
                            foreach (var o in cars) if (o.finished && o.finishTime <= c.finishTime) place++;
                            phase = "finish";
                            Beep(660); Invoke("FinishBeep", 0.18f);
                        }
                        else Beep(760);
                    }
                }
                var s = Track.S[me.idx];
                float dot = Mathf.Sin(me.h) * s.t.x + Mathf.Cos(me.h) * s.t.z;
                wrongT = dot < -0.35f && me.fwd > 3 ? wrongT + dt : 0;
                PlaceCamera(false, dt);
            }
            else if (phase == "ready")
            {
                orbit += dt * 0.12f;
                var c = cars[0];
                cam.transform.position = Sp.U(c.x + Mathf.Cos(orbit) * 26, c.y + 7 + Mathf.Sin(orbit * 0.7f) * 2, c.z + Mathf.Sin(orbit) * 26);
                cam.transform.LookAt(Sp.U(c.x, c.y + 1, c.z));
                cam.fieldOfView = 55;
            }
            else PlaceCamera(false, dt);

            views[0].root.gameObject.SetActive(view != 2 || phase == "ready");
            shake = Mathf.Max(0, shake - dt * 2.5f);
            UpdateSound(dt);

            // 速さに合わせて画面の端を流す
            float sp = Mx.Hypot(me.vx, me.vz);
            float wantBlur = phase == "race" ? Mx.Clamp((sp - 45) / 45, 0, 1) * 0.7f + (me.boosting ? 0.55f : me.turbo > 0 ? 0.3f : 0) : 0;
            post.blur += (wantBlur - post.blur) * Mathf.Min(1, dt * 5);

            // 海と光の帯をカメラについてこさせる
            var cp = cam.transform.position;
            sea.position = new Vector3(Mathf.Round(cp.x / 24) * 24, -0.6f, Mathf.Round(cp.z / 24) * 24);
            glint.position = new Vector3(cp.x, -0.55f, cp.z) + Sp.U(Sun3.x, 0, Sun3.z).normalized * 700;
            glint.rotation = Quaternion.LookRotation(Sp.U(Sun3.x, 0, Sun3.z).normalized);

            SyncViews(dt);

            hudT -= dt;
            if (hudT <= 0) { hudT = 0.08f; Emit(); }
        }

        void FinishBeep() { Beep(990, true); }

        void PlaceCamera(bool snap, float dt)
        {
            var c = cars[0]; var p = rp[0];
            float fx = Mathf.Sin(p.h), fz = Mathf.Cos(p.h);
            float sp = Mx.Hypot(c.vx, c.vz);
            float vx = sp > 4 ? c.vx / sp : fx, vz = sp > 4 ? c.vz / sp : fz;
            float wv = c.drifting ? 0.6f : 0.3f;
            float dx = fx * (1 - wv) + vx * wv, dz = fz * (1 - wv) + vz * wv;
            float dl = Mx.Hypot(dx, dz); if (dl == 0) dl = 1;
            dx /= dl; dz /= dl;
            if (snap) { camDirX = dx; camDirZ = dz; camY = p.y; }
            else
            {
                float k = 1 - Mathf.Exp(-dt * (view == 2 ? 30 : 7));
                camDirX += (dx - camDirX) * k; camDirZ += (dz - camDirZ) * k;
                float l = Mx.Hypot(camDirX, camDirZ); if (l > 0) { camDirX /= l; camDirZ /= l; }
                camY += (p.y - camY) * (1 - Mathf.Exp(-dt * 8));
            }
            Vector3 pos, look; float fov;
            if (view == 2)
            {
                pos = new Vector3(p.x + fx * 0.3f, p.y + 1.28f, p.z + fz * 0.3f);
                look = new Vector3(p.x + camDirX * 30, p.y + 1.0f, p.z + camDirZ * 30);
                fov = 68 + Mathf.Min(sp, 90) * 0.12f + (c.boosting ? 6 : 0);
            }
            else
            {
                bool far = view == 1;
                float back = far ? 11.5f + Mathf.Min(sp, 90) * 0.03f : 6.8f + Mathf.Min(sp, 90) * 0.022f;
                float up = far ? 4.6f : 2.6f;
                pos = new Vector3(p.x - camDirX * back, camY + up, p.z - camDirZ * back);
                float lx = camDirX * 0.5f + fx * 0.5f, lz = camDirZ * 0.5f + fz * 0.5f;
                look = new Vector3(p.x + lx * 6, p.y + (far ? 1.4f : 1.2f), p.z + lz * 6);
                fov = (far ? 58 : 62) + Mathf.Min(sp, 90) * 0.17f + (c.boosting ? 7 : c.turbo > 0 ? 4 : 0);
            }
            if (shake > 0) pos += new Vector3((Random.value - 0.5f) * shake, (Random.value - 0.5f) * shake, (Random.value - 0.5f) * shake);
            cam.transform.position = Sp.U(pos);
            cam.transform.LookAt(Sp.U(look));
            cam.fieldOfView = snap ? fov : cam.fieldOfView + (fov - cam.fieldOfView) * Mathf.Min(1, dt * 4);
        }

        void SyncViews(float dt)
        {
            for (int i = 0; i < cars.Count; i++)
            {
                var c = cars[i]; var v = views[i]; var p = rp[i];
                v.root.position = Sp.U(p.x, p.y, p.z);
                v.root.rotation = Sp.Yaw(p.h);
                float roll = Mx.Clamp(-c.lat * 0.006f + c.steer * c.fwd * 0.0008f, -0.08f, 0.08f);
                v.body.localRotation = Quaternion.Euler(c.pitch * 0.6f * Mathf.Rad2Deg, 0, -roll * Mathf.Rad2Deg);
                float spin = c.fwd / 0.43f * dt * Mathf.Rad2Deg;
                foreach (var w in v.wheels) w.localRotation *= Quaternion.Euler(spin, 0, 0);
                foreach (var f in v.front) f.localRotation = Quaternion.Euler(0, c.steer * 0.45f * Mathf.Rad2Deg, 0);
                bool turbo = c.turbo > 0 && !c.boosting;
                bool fl = c.boosting || turbo;
                if (v.flame.gameObject.activeSelf != fl) v.flame.gameObject.SetActive(fl);
                if (fl)
                {
                    v.flameMat.SetColor("_Color", c.boosting ? new Color(0.7f, 1.9f, 3.4f, 0.9f) : new Color(3.4f, 1.5f, 0.35f, 0.9f));
                    v.flame.localScale = new Vector3(1, (c.boosting ? 0.8f : 0.6f) + Random.value * 0.6f, 1);
                }
                Mats.SetEmission(v.tail, Mx.Hex(0xff1a1a), i == 0 && braking ? 5f : 1.6f);

                float fx = Mathf.Sin(p.h), fz = Mathf.Cos(p.h);
                bool sliding = c.drifting || (!c.off && Mathf.Abs(c.lat) > 5 && Mathf.Abs(c.fwd) > 10);
                for (int side = -1; side <= 1; side += 2)
                {
                    int k = i * 2 + (side > 0 ? 1 : 0);
                    if (sliding) Mark(k, new Vector3(p.x - fx * 1.45f + fz * side * 0.95f, p.y + 0.07f, p.z - fz * 1.45f - fx * side * 0.95f));
                    else lastMark[k] = null;
                }
                if ((c.drifting || (c.off && Mathf.Abs(c.fwd) > 15)) && Random.value < 0.7f)
                {
                    float bx = p.x - fx * 1.6f, bz = p.z - fz * 1.6f;
                    float side = Random.value < 0.5f ? -1 : 1;
                    Puff(new Vector3(bx - Mathf.Cos(p.h) * side, p.y, bz + Mathf.Sin(p.h) * side));
                }
                if (c.wall != 0 && Mathf.Abs(c.fwd) > 8)
                {
                    var s = Track.S[c.idx];
                    Spark(new Vector3(p.x + s.r.x * c.wall * 1.1f, p.y + 0.5f, p.z + s.r.z * c.wall * 1.1f), c.vx, c.vz, Mathf.Min(6, 1 + Mathf.FloorToInt(Mathf.Abs(c.fwd) / 15)));
                }
            }
            skids.Flush();
        }

        void Mark(int k, Vector3 p3)
        {
            var pm = lastMark[k];
            if (!pm.HasValue) { lastMark[k] = p3; return; }
            Vector3 q = pm.Value;
            float dx = p3.x - q.x, dz = p3.z - q.z, len = Mx.Hypot(dx, dz);
            if (len < 0.3f) return;
            if (len < 4) skids.Add(Sp.U(q), Sp.U(p3), 0.34f);
            lastMark[k] = p3;
        }

        /// <summary>タイヤの跡(四角形を輪にためて、古いものから上書きする)。</summary>
        class Skids
        {
            readonly Mesh mesh;
            readonly Vector3[] v;
            readonly int max;
            int next;
            bool dirty;

            public Skids(int max, Transform parent)
            {
                this.max = max;
                v = new Vector3[max * 4];
                var uv = new Vector2[max * 4];
                var col = new Color[max * 4];
                var tri = new int[max * 6];
                for (int i = 0; i < max; i++)
                {
                    for (int k = 0; k < 4; k++) col[i * 4 + k] = Color.white;
                    uv[i * 4] = new Vector2(0, 0); uv[i * 4 + 1] = new Vector2(1, 0); uv[i * 4 + 2] = new Vector2(1, 1); uv[i * 4 + 3] = new Vector2(0, 1);
                    tri[i * 6] = i * 4; tri[i * 6 + 1] = i * 4 + 2; tri[i * 6 + 2] = i * 4 + 1;
                    tri[i * 6 + 3] = i * 4; tri[i * 6 + 4] = i * 4 + 3; tri[i * 6 + 5] = i * 4 + 2;
                }
                mesh = new Mesh { name = "skids" };
                mesh.MarkDynamic();
                mesh.vertices = v; mesh.uv = uv; mesh.colors = col; mesh.triangles = tri;
                mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 5000);
                var m = Mats.Soft(new Color(0.043f, 0.043f, 0.05f, 0.45f));
                m.SetFloat("_OffsetFactor", -2); m.SetFloat("_OffsetUnits", -2);
                Spawn.Mesh("Skids", mesh, m, parent, false, false);
            }

            public void Add(Vector3 a, Vector3 b, float w)
            {
                Vector3 d = b - a; d.y = 0;
                Vector3 side = Vector3.Cross(Vector3.up, d.normalized) * (w * 0.5f);
                int i = (next++ % max) * 4;
                v[i] = a - side; v[i + 1] = a + side; v[i + 2] = b + side; v[i + 3] = b - side;
                dirty = true;
            }

            public void Flush()
            {
                if (!dirty) return;
                dirty = false;
                mesh.vertices = v;
            }
        }
    }
}
