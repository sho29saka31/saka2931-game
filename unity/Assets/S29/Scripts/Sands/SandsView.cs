using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace S29.Sands
{
    /// <summary>すなの大地の見た目(地形・空・置き物・木・お宝・ブロック・生き物・主人公・砂粒・音・カメラ)。</summary>
    public partial class SandsGame
    {
        const int CH = 32; // 地形の描画のかたまり(セル)
        static readonly int NC = (int)Math.Ceiling((T.N - 1) / (double)CH);

        // ---- 時間帯の色 ----
        struct Mood { public Color top, hor, light, amb; public float li, hemi; }
        static Mood MkMood(int top, int hor, int light, float li, float hemi, int amb)
        {
            return new Mood { top = Mx.Hex(top).linear, hor = Mx.Hex(hor).linear, light = Mx.Hex(light).linear, li = li, hemi = hemi, amb = Mx.Hex(amb).linear };
        }
        static readonly float[] MoodE = { -0.35f, -0.05f, 0.07f, 0.3f, 1f };
        static readonly Mood[] Moods =
        {
            MkMood(0x030714, 0x121a34, 0x7f9cff, 0.4f, 0.3f, 0x2a3462),
            MkMood(0x1c1d48, 0x6a3e5e, 0xa3a8ff, 0.3f, 0.42f, 0x4a3c68),
            MkMood(0x3b4a92, 0xff9858, 0xffa866, 1.7f, 0.7f, 0xb47c70),
            MkMood(0x3a7ad0, 0xf2d9b0, 0xfff0d6, 2.9f, 1.0f, 0xb8c8dc),
            MkMood(0x2c6cd0, 0xf6e2bf, 0xfffaf0, 3.2f, 1.05f, 0xc2d2e6),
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
                    return new Mood { top = Color.Lerp(A.top, B.top, t), hor = Color.Lerp(A.hor, B.hor, t), light = Color.Lerp(A.light, B.light, t), li = Mathf.Lerp(A.li, B.li, t), hemi = Mathf.Lerp(A.hemi, B.hemi, t), amb = Color.Lerp(A.amb, B.amb, t) };
                }
            }
            return Moods[Moods.Length - 1];
        }

        // ---- 場面 ----
        Camera cam;
        PostFx post;
        Light sun, headlamp, lantern;
        Material skyMat, waterMat, groundMat;
        Transform world, waterT;
        ReflectionProbe probe;
        Sfx sfx;
        float envT, lightT;
        readonly List<Light> blockLights = new List<Light>();
        readonly List<Block> lightBlocks = new List<Block>();
        static readonly Color GroundCol = Mx.Hex(0x9a7a52).linear;

        // 素材の色(Linear)
        static readonly Color[] MatCol = { Mx.Hex(0xcfa86c).linear, Mx.Hex(0xe4c690).linear, Mx.Hex(0x86583a).linear, Mx.Hex(0xb3653f).linear, Mx.Hex(0x8f877c).linear };
        static readonly Color WetCol = Mx.Hex(0x8a6a48).linear, GrassCol = Mx.Hex(0x7d9a46).linear;
        static readonly Color[] OreCol = { Color.black, Mx.Hex(0xb0643a).linear, Mx.Hex(0xf4cf4a).linear, Mx.Hex(0x8fe6f2).linear };

        // ====================================================================
        // 場面を作る
        // ====================================================================
        void BuildScene()
        {
            world = new GameObject("World").transform;
            cam = Camera.main;
            if (cam == null) { var cgo = new GameObject("Camera"); cgo.tag = "MainCamera"; cam = cgo.AddComponent<Camera>(); cgo.AddComponent<AudioListener>(); }
            cam.nearClipPlane = 0.15f; cam.farClipPlane = 3000f; cam.fieldOfView = 60;
            cam.clearFlags = CameraClearFlags.Skybox;
            post = cam.GetComponent<PostFx>() ?? cam.gameObject.AddComponent<PostFx>();
            post.bloomStrength = 0.5f; post.bloomThreshold = 0.92f; post.vignette = 0.32f; post.exposure = 1f;

            skyMat = Mats.Sky();
            skyMat.SetFloat("_SunSize", 600);
            skyMat.SetColor("_SunColor", new Color(1f, 0.85f, 0.6f));
            RenderSettings.skybox = skyMat;
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogStartDistance = 70; RenderSettings.fogEndDistance = 430;
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;

            var sgo = new GameObject("Sun");
            sun = sgo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.shadowBias = 0.05f; sun.shadowNormalBias = 0.4f;
            RenderSettings.sun = sun;

            var hgo = new GameObject("Headlamp");
            headlamp = hgo.AddComponent<Light>();
            headlamp.type = LightType.Spot; headlamp.range = 34; headlamp.spotAngle = 60; headlamp.color = Mx.Hex(0xffe2b0); headlamp.intensity = 0; headlamp.shadows = LightShadows.None;
            var lgo = new GameObject("Lantern");
            lantern = lgo.AddComponent<Light>();
            lantern.type = LightType.Point; lantern.range = 18; lantern.color = Mx.Hex(0xffb060); lantern.intensity = 0; lantern.shadows = LightShadows.None;
            for (int i = 0; i < 4; i++)
            {
                var g = new GameObject("BlockLight" + i);
                var l = g.AddComponent<Light>();
                l.type = LightType.Point; l.range = 16; l.intensity = 0; l.shadows = LightShadows.None;
                blockLights.Add(l);
            }

            probe = new GameObject("SkyProbe").AddComponent<ReflectionProbe>();
            probe.mode = UnityEngine.Rendering.ReflectionProbeMode.Realtime;
            probe.refreshMode = UnityEngine.Rendering.ReflectionProbeRefreshMode.ViaScripting;
            probe.cullingMask = 0; probe.size = new Vector3(5000, 2000, 5000); probe.resolution = 128;
            probe.clearFlags = UnityEngine.Rendering.ReflectionProbeClearFlags.Skybox;

            var grain = Tex.Noise(Color.white, 0.22f, 7, "sandgrain", 256);
            groundMat = Mats.Lit(0.04f, 0f, grain, "sandground");
            BuildTerrain();
            BuildFarDunes();
            BuildWater();
            BuildDecos();
            BuildTrees();
            BuildCamp();
            BuildPillars();
            BuildTreasures();
            BuildBlocksView();
            BuildRig();
            BuildParticles();
            BuildAimMarks();
            BuildSound();
            UpdateSky(0);
            probe.RenderProbe();
        }

        // ---- 地形(32セルずつのかたまり) ----
        class Chunk { public Mesh mesh; public int i0, j0, ni, nj, lod = 1; public Vector3[] pos; public Vector3[] nor; public Color[] col; public double cx, cz; public GameObject go; }
        readonly List<Chunk> chunks = new List<Chunk>();
        readonly Dictionary<string, int[]> lodCache = new Dictionary<string, int[]>();
        readonly HashSet<int> dirtyChunks = new HashSet<int>();

        int[] LodIndex(int ni, int nj, int st)
        {
            string key = ni + "," + nj + "," + st;
            int[] a;
            if (lodCache.TryGetValue(key, out a)) return a;
            Func<int, List<int>> pts = n => { var o = new List<int>(); for (int v = 0; v < n - 1; v += st) o.Add(v); o.Add(n - 1); return o; };
            var xs = pts(ni); var zs = pts(nj);
            var idx = new List<int>();
            for (int b = 0; b < zs.Count - 1; b++)
                for (int q = 0; q < xs.Count - 1; q++)
                {
                    int p0 = zs[b] * ni + xs[q], p1 = zs[b] * ni + xs[q + 1], p2 = zs[b + 1] * ni + xs[q], p3 = zs[b + 1] * ni + xs[q + 1];
                    // z を反転しているので、three.js 版と逆まわりで並べる(上が表)
                    idx.Add(p0); idx.Add(p1); idx.Add(p2);
                    idx.Add(p1); idx.Add(p3); idx.Add(p2);
                }
            a = idx.ToArray();
            lodCache[key] = a;
            return a;
        }

        void BuildTerrain()
        {
            var parent = new GameObject("Terrain").transform; parent.SetParent(world, false);
            for (int cj = 0; cj < NC; cj++)
                for (int ci = 0; ci < NC; ci++)
                {
                    int i0 = ci * CH, j0 = cj * CH;
                    int ni = Math.Min(CH, T.N - 1 - i0) + 1, nj = Math.Min(CH, T.N - 1 - j0) + 1;
                    var c = new Chunk { i0 = i0, j0 = j0, ni = ni, nj = nj, pos = new Vector3[ni * nj], nor = new Vector3[ni * nj], col = new Color[ni * nj] };
                    var uv = new Vector2[ni * nj];
                    for (int jj = 0; jj < nj; jj++)
                        for (int ii = 0; ii < ni; ii++)
                        {
                            float x = (float)T.CellX(i0 + ii), z = (float)T.CellX(j0 + jj);
                            c.pos[jj * ni + ii] = new Vector3(x, 0, -z);
                            uv[jj * ni + ii] = new Vector2(x * 0.42f, z * 0.42f);
                        }
                    c.mesh = new Mesh { name = "chunk" };
                    c.mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt16;
                    c.mesh.MarkDynamic();
                    c.mesh.vertices = c.pos;
                    c.mesh.uv = uv;
                    c.mesh.triangles = LodIndex(ni, nj, 1);
                    c.cx = (T.CellX(i0) + T.CellX(i0 + ni - 1)) / 2; c.cz = (T.CellX(j0) + T.CellX(j0 + nj - 1)) / 2;
                    c.go = Spawn.Mesh("chunk", c.mesh, groundMat, parent, true, true);
                    FillChunk(c);
                    chunks.Add(c);
                }
        }

        void FillChunk(Chunk c)
        {
            var h = tr.h; var L = tr.L;
            float ymin = float.MaxValue, ymax = float.MinValue;
            for (int jj = 0; jj < c.nj; jj++)
                for (int ii = 0; ii < c.ni; ii++)
                {
                    int i = c.i0 + ii, j = c.j0 + jj, k = j * T.N + i, v = jj * c.ni + ii;
                    float y = h[k];
                    c.pos[v].y = y;
                    if (y < ymin) ymin = y; if (y > ymax) ymax = y;
                    float hl = h[i > 0 ? k - 1 : k], hr = h[i < T.N - 1 ? k + 1 : k], hd = h[j > 0 ? k - T.N : k], hu = h[j < T.N - 1 ? k + T.N : k];
                    float nx = -(hr - hl) / (2 * (float)T.CELL), nz = -(hu - hd) / (2 * (float)T.CELL);
                    float nl = Mathf.Sqrt(nx * nx + 1 + nz * nz);
                    c.nor[v] = new Vector3(nx / nl, 1 / nl, -nz / nl);
                    const int s = 4;
                    float avg = (h[j * T.N + Math.Max(0, i - s)] + h[j * T.N + Math.Min(T.N - 1, i + s)] + h[Math.Max(0, j - s) * T.N + i] + h[Math.Min(T.N - 1, j + s) * T.N + i]) * 0.25f;
                    float cav = avg - y;
                    float ao = Mathf.Clamp(1 - cav * 0.32f, 0.42f, 1.06f);
                    int m = tr.Mat(k);
                    uint nv = (uint)((i * 73856093) ^ (j * 19349663));
                    float jit = 0.95f + (nv % 1000) / 1000f * 0.1f;
                    Color col = MatCol[m];
                    double x = T.CellX(i), z = T.CellX(j);
                    if (m == T.LOOSE)
                    {
                        float top = y - L[k], d = tr.h0[k] - top;
                        int under = d < tr.sandD[k] ? 1 : d < tr.sandD[k] + tr.dirtD[k] ? 2 : 3;
                        if (L[k] < 0.25f && under > 1) col = Color.Lerp(col, MatCol[under], 0.5f - L[k] * 2);
                    }
                    if (m == T.ROCK)
                    {
                        int o = T.OreAt(x, y - 0.15, z);
                        if (o > 0) col = Color.Lerp(col, OreCol[o], o == 1 ? 0.55f : 0.75f);
                        else if (T.MountW(x, z) > 0.2) col *= 1 + ((float)T.Fbm(x * 0.3, y * 0.6 + z * 0.3, 2) - 0.5f) * 0.3f;
                    }
                    else if (m == T.CLAY && T.CanyonW(x, z) > 0.1) col *= 1 + Mathf.Sin(y * 2.6f + (float)T.Fbm(x * 0.05, z * 0.05, 2) * 4) * 0.12f;
                    if ((m == T.SAND || m == T.DIRT) && tr.h0[k] - y < 0.18f && T.Hypot(x - T.Oasis.x, z - T.Oasis.z) < T.Oasis.r * 2.4 + 16)
                    {
                        double gr = T.GreenAt(x, z);
                        if (gr > 0.02) col = Color.Lerp(col, GrassCol, (float)(gr * 0.85 * (0.75 + ((nv >> 10) % 100) / 400.0)));
                    }
                    if (y < T.WATER + 0.5) col = Color.Lerp(col, WetCol, Mathf.Clamp((float)(T.WATER + 0.5 - y) * 1.2f, 0, 0.75f));
                    float f = ao * jit;
                    c.col[v] = new Color(col.r * f, col.g * f, col.b * f, 1);
                }
            c.mesh.vertices = c.pos;
            c.mesh.normals = c.nor;
            c.mesh.colors = c.col;
            float hw = (c.ni - 1) * (float)T.CELL / 2, hh = (ymax - ymin) / 2;
            c.mesh.bounds = new Bounds(new Vector3((float)c.cx, (ymax + ymin) / 2, -(float)c.cz), new Vector3(hw * 2 + 1, hh * 2 + 1, hw * 2 + 1));
        }

        /// <summary>変わったタイルのまわりの地面を描き直す。描き直したかたまりの番号を返す</summary>
        HashSet<int> RefreshDirty()
        {
            foreach (int t in tr.dirty)
            {
                int tx = t % T.NT, tz = t / T.NT;
                int i0 = tx * T.TILE - 5, i1 = tx * T.TILE + T.TILE + 5, j0 = tz * T.TILE - 5, j1 = tz * T.TILE + T.TILE + 5;
                for (int cj = Math.Max(0, (int)Math.Floor(j0 / (double)CH)); cj <= Math.Min(NC - 1, (int)Math.Floor(j1 / (double)CH)); cj++)
                    for (int ci = Math.Max(0, (int)Math.Floor(i0 / (double)CH)); ci <= Math.Min(NC - 1, (int)Math.Floor(i1 / (double)CH)); ci++) dirtyChunks.Add(cj * NC + ci);
            }
            tr.dirty.Clear();
            var touched = new HashSet<int>(dirtyChunks);
            foreach (int c in touched) FillChunk(chunks[c]);
            dirtyChunks.Clear();
            if (touched.Count > 0) foreach (var kind in decoKinds) foreach (var d in kind.list) if (touched.Contains(d.chunk)) kind.dirty = true;
            return touched;
        }

        void UpdateLod(double cx, double cz)
        {
            double near = Gfx.Current == Gfx.Level.Low ? 45 : Gfx.Current == Gfx.Level.Mid ? 70 : 100;
            foreach (var c in chunks)
            {
                double d = Hyp(c.cx - cx, c.cz - cz);
                int st = d < near ? 1 : d < near * 2 ? 2 : 4;
                if (st != c.lod) { c.lod = st; c.mesh.triangles = LodIndex(c.ni, c.nj, st); }
            }
        }

        // ---- 遠くの砂丘 ----
        void BuildFarDunes()
        {
            const float S = 1800; const int seg = 225;
            int n = seg + 1;
            var verts = new Vector3[n * n]; var cols = new Color[n * n];
            Color baseC = MatCol[T.SAND];
            for (int j = 0; j < n; j++)
                for (int i = 0; i < n; i++)
                {
                    double x = -S / 2 + (double)i / seg * S, z = -S / 2 + (double)j / seg * S;
                    bool inside = Math.Abs(x) < T.HALF - 0.5 && Math.Abs(z) < T.HALF - 0.5;
                    double far = Math.Max(Math.Abs(x), Math.Abs(z));
                    double y = inside ? -30 : T.BaseHeight(x, z) + T.Smoothstep(T.HALF + 40, 800, far) * (18 + T.Fbm(x * 0.004, z * 0.004, 3) * 40);
                    verts[j * n + i] = new Vector3((float)x, (float)y, -(float)z);
                    float k = 0.9f + (float)T.Fbm(x * 0.01, z * 0.01, 2) * 0.2f;
                    cols[j * n + i] = new Color(baseC.r * k, baseC.g * k, baseC.b * k, 1);
                }
            var tris = new List<int>();
            for (int j = 0; j < seg; j++)
                for (int i = 0; i < seg; i++)
                {
                    int a = j * n + i, b = (j + 1) * n + i, c = (j + 1) * n + i + 1, d = j * n + i + 1;
                    tris.Add(a); tris.Add(d); tris.Add(b); tris.Add(b); tris.Add(d); tris.Add(c);
                }
            var mesh = new Mesh { name = "far", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            mesh.vertices = verts; mesh.colors = cols; mesh.triangles = tris.ToArray();
            var uv = new Vector2[verts.Length];
            for (int i = 0; i < uv.Length; i++) uv[i] = new Vector2(verts[i].x * 0.42f, -verts[i].z * 0.42f);
            mesh.uv = uv;
            mesh.RecalculateNormals(); mesh.RecalculateBounds();
            Spawn.Mesh("far", mesh, groundMat, world, false, true);
        }

        void BuildWater()
        {
            waterMat = Mats.Water(new Color(0.18f, 0.52f, 0.6f, 0.82f), new Color(0.08f, 0.22f, 0.3f, 0.95f));
            var mb = new MeshBuilder();
            mb.color = Color.white;
            mb.Quad(new Vector3(-450, 0, -450), new Vector3(-450, 0, 450), new Vector3(450, 0, 450), new Vector3(450, 0, -450), Vector3.up);
            var go = Spawn.Mesh("water", mb.Build("water", false), waterMat, world, false, true);
            waterT = go.transform;
            waterT.position = new Vector3(0, (float)T.WATER, 0);
        }

        // ---- 置き物(まとめて描く) ----
        class Deco { public double x, z, s, ry, sink; public int chunk; public Tree tree; }
        class DecoKind { public Mesh mesh; public Material mat; public List<Deco> list = new List<Deco>(); public List<Matrix4x4[]> batches = new List<Matrix4x4[]>(); public bool dirty = true; }
        readonly List<DecoKind> decoKinds = new List<DecoKind>();

        int ChunkOf(double x, double z)
        {
            int i = (int)Clamp(Math.Floor((x + T.HALF) / T.CELL / CH), 0, NC - 1), j = (int)Clamp(Math.Floor((z + T.HALF) / T.CELL / CH), 0, NC - 1);
            return j * NC + i;
        }

        DecoKind AddKind(Mesh mesh, Material mat) { var k = new DecoKind { mesh = mesh, mat = mat }; decoKinds.Add(k); return k; }

        void RebuildKind(DecoKind k)
        {
            k.dirty = false;
            k.batches.Clear();
            int n = k.list.Count;
            for (int s = 0; s < n; s += 1000)
            {
                int cnt = Math.Min(1000, n - s);
                var arr = new Matrix4x4[cnt];
                for (int i = 0; i < cnt; i++)
                {
                    var d = k.list[s + i];
                    float sc = d.tree != null && d.tree.chopped ? 0f : (float)d.s;
                    arr[i] = Matrix4x4.TRS(Sp.U((float)d.x, (float)(HeightAt(d.x, d.z) - d.sink), (float)d.z), Sp.GroupYaw((float)d.ry), new Vector3(sc, sc, sc));
                }
                k.batches.Add(arr);
            }
        }

        void DrawKinds()
        {
            foreach (var k in decoKinds)
            {
                if (k.dirty) RebuildKind(k);
                if (!k.mat.enableInstancing) k.mat.enableInstancing = true;
                foreach (var b in k.batches) Graphics.DrawMeshInstanced(k.mesh, 0, k.mat, b, b.Length, null, UnityEngine.Rendering.ShadowCastingMode.On, true);
            }
        }

        Vector3 ScatterSpot(Rng r, Func<double, double, bool> ok, int tries, out bool found)
        {
            for (int t = 0; t < tries; t++)
            {
                double x = (r.NextD() * 2 - 1) * (T.HALF - 6), z = (r.NextD() * 2 - 1) * (T.HALF - 6);
                if (T.MesaAt(x, z) != null || Hyp(x - T.Spawn[0], z - T.Spawn[1]) < 10 || HeightAt(x, z) < T.WATER + 0.6 || (ok != null && !ok(x, z))) continue;
                found = true; return new Vector3((float)x, 0, (float)z);
            }
            found = false; return Vector3.zero;
        }

        void ScatterKind(DecoKind kind, Rng r, int count, double lo, double hi, double sink, Func<double, double, bool> ok)
        {
            for (int i = 0; i < count; i++)
            {
                bool f; var p = ScatterSpot(r, ok, ok == null ? 50 : 80, out f);
                if (!f) continue;
                kind.list.Add(new Deco { x = p.x, z = p.z, s = Lerp(lo, hi, r.NextD()), ry = r.NextD() * Math.PI * 2, sink = sink, chunk = ChunkOf(p.x, p.z) });
            }
        }

        void BuildDecos()
        {
            float dens = Gfx.Density(Gfx.Initial);
            var r = new Rng(99);
            var lit = Mats.Lit(0.1f, 0f, null, "sandsLit");
            // サボテン
            var mb = new MeshBuilder();
            mb.color = Mx.Hex(0x4f7a3a);
            mb.Cylinder(new Vector3(0, 0, 0), 0.32f, 0.28f, 3f, 10); mb.Ico(new Vector3(0, 3, 0), 0.28f, Vector3.one, 1);
            mb.Cylinder(new Vector3(0.2f, 1.25f, 0), 0.17f, 0.17f, 0.7f, 8);
            mb.Cylinder(new Vector3(0.82f, 1.4f, 0), 0.17f, 0.17f, 1.1f, 8); mb.Ico(new Vector3(0.82f, 2.5f, 0), 0.17f, Vector3.one, 1);
            mb.Cylinder(new Vector3(-0.68f, 1.85f, 0), 0.15f, 0.15f, 0.8f, 8); mb.Ico(new Vector3(-0.68f, 2.65f, 0), 0.15f, Vector3.one, 1);
            ScatterKind(AddKind(mb.Build("cactus"), lit), r, Mathf.RoundToInt(200 * dens), 0.7, 1.3, 0.2, null);
            // 枯れた草むら
            mb = new MeshBuilder(); mb.color = Mx.Hex(0x9a7f4f); mb.Ico(Vector3.zero, 0.5f, new Vector3(1, 0.55f, 1), 1, 0.1f, 5);
            ScatterKind(AddKind(mb.Build("tuft"), lit), r, Mathf.RoundToInt(600 * dens), 0.6, 1.4, 0.1, null);
            // 小石
            mb = new MeshBuilder(); mb.color = Mx.Hex(0x8e8273); mb.Ico(Vector3.zero, 0.4f, new Vector3(1, 0.6f, 1.2f), 0, 0.12f, 8);
            ScatterKind(AddKind(mb.Build("pebble"), lit), r, Mathf.RoundToInt(420 * dens), 0.4, 1.6, 0.12, null);
            // 岩山の大岩
            mb = new MeshBuilder(); mb.color = Mx.Hex(0x8b847a); mb.Ico(Vector3.zero, 1f, new Vector3(1.2f, 0.8f, 1), 1, 0.15f, 3);
            ScatterKind(AddKind(mb.Build("boulder"), lit), r, Mathf.RoundToInt(160 * dens), 0.6, 2.2, 0.4, (x, z) => T.MountW(x, z) > 0.3);
            // オアシスのまわりの草
            mb = new MeshBuilder(); mb.color = Mx.Hex(0x7f9d45); mb.Cylinder(Vector3.zero, 0.22f, 0.01f, 0.7f, 5);
            ScatterKind(AddKind(mb.Build("reed"), lit), r, Mathf.RoundToInt(900 * dens), 0.6, 1.4, 0.05, (x, z) => T.GreenAt(x, z) > 0.3 + r.NextD() * 0.4);
        }

        // ---- 切れる木 ----
        void BuildTrees()
        {
            var rt = new Rng(4242);
            var lit = Mats.Lit(0.1f, 0f, null, "sandsLit");
            var kinds = new List<DecoKind>();
            // ヤシ
            var mb = new MeshBuilder();
            mb.color = Mx.Hex(0x8a6a45); mb.Cylinder(Vector3.zero, 0.32f, 0.2f, 7.2f, 8);
            mb.color = Mx.Hex(0x3f8a3a);
            for (int l = 0; l < 7; l++)
            {
                float a = l / 7f * Mathf.PI * 2;
                mb.SetTRS(new Vector3(0, 7.1f, 0), Quaternion.Euler(0, a * Mathf.Rad2Deg, 0), Vector3.one);
                for (int s = 0; s < 4; s++)
                {
                    float t0 = s / 4f, t1 = (s + 1) / 4f;
                    Vector3 p0 = new Vector3(0, -0.15f * t0 * t0 * 9, t0 * 3.4f), p1 = new Vector3(0, -0.15f * t1 * t1 * 9, t1 * 3.4f);
                    float w0 = 0.35f * (1 - t0), w1 = 0.35f * (1 - t1);
                    mb.Quad(p0 + new Vector3(-w0, 0, 0), p0 + new Vector3(w0, 0, 0), p1 + new Vector3(w1, 0, 0), p1 + new Vector3(-w1, 0, 0), Vector3.up);
                    mb.Quad(p0 + new Vector3(w0, 0, 0), p0 + new Vector3(-w0, 0, 0), p1 + new Vector3(-w1, 0, 0), p1 + new Vector3(w1, 0, 0), Vector3.down);
                }
            }
            mb.ResetM();
            kinds.Add(AddKind(mb.Build("palm"), lit));
            // アカシア
            mb = new MeshBuilder();
            mb.color = Mx.Hex(0x6e5338); mb.Cylinder(Vector3.zero, 0.26f, 0.16f, 3.2f, 7);
            mb.SetTRS(new Vector3(-0.5f, 3.2f, 0), Quaternion.Euler(0, 0, 40), Vector3.one); mb.Cylinder(Vector3.zero, 0.12f, 0.08f, 1.6f, 6);
            mb.SetTRS(new Vector3(0.5f, 3.3f, 0), Quaternion.Euler(0, 0, -35), Vector3.one); mb.Cylinder(Vector3.zero, 0.12f, 0.08f, 1.6f, 6);
            mb.ResetM();
            mb.color = Mx.Hex(0x5f8236); mb.Ico(new Vector3(-0.9f, 3.9f, 0), 1.6f, new Vector3(1.3f, 0.32f, 1.1f), 1, 0.1f, 11);
            mb.color = Mx.Hex(0x66893a); mb.Ico(new Vector3(1f, 4.05f, -0.3f), 1.5f, new Vector3(1.2f, 0.3f, 1.2f), 1, 0.1f, 12);
            mb.color = Mx.Hex(0x58793a); mb.Ico(new Vector3(0, 4.35f, 0.4f), 1.2f, new Vector3(1.2f, 0.3f, 1.1f), 1, 0.1f, 13);
            kinds.Add(AddKind(mb.Build("acacia"), lit));
            // 枯れ木
            mb = new MeshBuilder();
            mb.color = Mx.Hex(0x7a6650); mb.Cylinder(Vector3.zero, 0.2f, 0.1f, 2.8f, 6);
            mb.SetTRS(new Vector3(-0.4f, 2.2f, 0), Quaternion.Euler(0, 0, 45), Vector3.one); mb.Cylinder(Vector3.zero, 0.08f, 0.05f, 1.2f, 5);
            mb.SetTRS(new Vector3(0.35f, 1.8f, 0), Quaternion.Euler(0, 0, -50), Vector3.one); mb.Cylinder(Vector3.zero, 0.08f, 0.05f, 1.0f, 5);
            mb.ResetM();
            kinds.Add(AddKind(mb.Build("dead"), lit));

            Func<Rng, Func<double, double, bool>, Func<double[]>> whereR = (rr, ok) => () =>
            {
                for (int t = 0; t < 80; t++)
                {
                    double x = (rr.NextD() * 2 - 1) * (T.HALF - 6), z = (rr.NextD() * 2 - 1) * (T.HALF - 6);
                    if (T.MesaAt(x, z) != null || Hyp(x - T.Spawn[0], z - T.Spawn[1]) < 10 || HeightAt(x, z) < T.WATER + 0.6 || !ok(x, z)) continue;
                    return new[] { x, z };
                }
                return null;
            };
            var ats = new Func<double[]>[]
            {
                () => { double a = rt.NextD() * Math.PI * 2, d = T.Oasis.r * (0.62 + rt.NextD() * 0.45); return new[] { T.Oasis.x + Math.Cos(a) * d, T.Oasis.z + Math.Sin(a) * d }; },
                whereR(rt, (x, z) => T.GreenAt(x, z) > 0.35 && Hyp(x - T.Oasis.x, z - T.Oasis.z) > T.Oasis.r * 0.9),
                whereR(rt, (x, z) => T.GreenAt(x, z) < 0.1 && T.MountW(x, z) < 0.3),
            };
            int[] ns = { 30, 70, 50 }; double[] hs = { 7.5, 4.4, 2.8 }; int[] woods = { 4, 5, 2 };
            int id = 0;
            for (int kind = 0; kind < 3; kind++)
                for (int i = 0; i < ns[kind]; i++)
                {
                    var p = ats[kind]();
                    if (p == null) continue;
                    double sc = 0.8 + rt.NextD() * 0.45;
                    var d = new Deco { x = p[0], z = p[1], s = sc, ry = rt.NextD() * Math.PI * 2, sink = 0.25, chunk = ChunkOf(p[0], p[1]) };
                    var t = new Tree { id = id++, kind = kind, x = p[0], z = p[1], s = sc, ry = d.ry, h = hs[kind] * sc, wood = woods[kind], chunk = d.chunk };
                    d.tree = t;
                    kinds[kind].list.Add(d);
                    trees.Add(t);
                }
        }

        // ---- キャンプと旗 ----
        Transform flagT;
        Material lanternMat;
        void BuildCamp()
        {
            var lit = Mats.Lit(0.1f, 0f, null, "sandsLit");
            var mb = new MeshBuilder();
            mb.color = Mx.Hex(0xd8c39a); mb.SetTRS(new Vector3(-3, 0, 2), Quaternion.Euler(0, 45, 0), Vector3.one); mb.Cylinder(Vector3.zero, 2.2f * 1.2f, 0.05f, 2.6f, 4);
            mb.ResetM();
            mb.color = Mx.Hex(0x9a6a3a); mb.Box(new Vector3(-0.6f, 0.35f, 3), new Vector3(0.9f, 0.7f, 0.7f));
            mb.color = Mx.Hex(0x6a5040); mb.Cylinder(new Vector3(1.2f, 0, 3.2f), 0.05f, 0.05f, 3.4f, 8);
            var camp = Spawn.Mesh("camp", mb.Build("camp"), lit, world, true, true);
            camp.transform.position = Sp.U((float)T.Spawn[0], (float)HeightAt(T.Spawn[0], T.Spawn[1]) - 0.15f, (float)T.Spawn[1]);
            lanternMat = Mats.Emissive(Mx.Hex(0xffe0a0), Mx.Hex(0xffb050), 0.3f);
            mb = new MeshBuilder(); mb.color = Color.white; mb.Ico(Vector3.zero, 0.16f, Vector3.one, 1);
            var lan = Spawn.Mesh("lantern", mb.Build("lantern"), lanternMat, camp.transform, false, false);
            lan.transform.localPosition = new Vector3(-0.6f, 0.9f, 3);
            lantern.transform.SetParent(camp.transform, false);
            lantern.transform.localPosition = new Vector3(-0.6f, 1.4f, 3);
            mb = new MeshBuilder(); mb.color = Mx.Hex(0xc2410c); mb.Box(new Vector3(0.6f, 0, 0), new Vector3(1.2f, 0.7f, 0.04f));
            var flag = Spawn.Mesh("flag", mb.Build("flag"), lit, world, true, false);
            flagT = flag.transform;
        }

        void BuildPillars()
        {
            var lit = Mats.Lit(0.1f, 0f, null, "sandsLit");
            var r = new Rng(99);
            var mb = new MeshBuilder();
            mb.color = Mx.Hex(0xc8b89a);
            foreach (var m in T.Mesas)
            {
                int n = (int)Math.Round(m.r * 0.7);
                for (int i = 0; i < n; i++)
                {
                    double a = (double)i / n * Math.PI * 2;
                    double x = m.x + Math.Cos(a) * m.r * 0.55, z = m.z + Math.Sin(a) * m.r * 0.55;
                    bool broken = r.NextD() < 0.4;
                    double hgt = broken ? 1 + r.NextD() * 2 : 4.2;
                    double y = HeightAt(x, z);
                    mb.Cylinder(Sp.U((float)x, (float)(y - 0.1), (float)z), 0.62f, 0.55f, (float)hgt, 14);
                    if (!broken) mb.Box(Sp.U((float)x, (float)(y + hgt + 0.1), (float)z), new Vector3(1.5f, 0.4f, 1.5f));
                    pillars.Add(new Pillar { x = x, z = z, r = 0.62, top = y + hgt - 0.1 });
                }
                double yc = HeightAt(m.x, m.z);
                mb.Box(Sp.U((float)m.x, (float)(yc + 1.4), (float)m.z), new Vector3(2.2f, 3f, 0.6f));
                pillars.Add(new Pillar { x = m.x, z = m.z, r = 1.2, top = yc + 2.9 });
            }
            Spawn.Mesh("ruins", mb.Build("ruins"), lit, world, true, true);
        }

        // ---- お宝 ----
        void BuildTreasures()
        {
            var glowMat = Mats.Glow(new Color(1f, 0.85f, 0.5f, 1f), Tex.Dot("glow", 1.4f));
            foreach (var t in treasures)
            {
                bool metal = t.def.kind == "coin" || t.def.kind == "ring" || t.def.kind == "crown" || t.def.kind == "cup" || t.def.kind == "key";
                bool gem = t.def.kind == "gem" || t.def.kind == "orb";
                var mb = new MeshBuilder();
                mb.color = Mx.Hex(t.def.color);
                switch (t.def.kind)
                {
                    case "coin": mb.SetTRS(Vector3.zero, Quaternion.Euler(25, 0, 12), Vector3.one); mb.Cylinder(new Vector3(0, -0.025f, 0), 0.22f, 0.22f, 0.05f, 20); break;
                    case "ring": mb.Cylinder(new Vector3(0, -0.04f, 0), 0.22f, 0.22f, 0.08f, 20, false); mb.Cylinder(new Vector3(0, -0.04f, 0), 0.16f, 0.16f, 0.08f, 20, false); break;
                    case "gem": mb.Ico(Vector3.zero, 0.26f, new Vector3(1, 1.4f, 1), 0); break;
                    case "orb": mb.Ico(Vector3.zero, 0.24f, Vector3.one, 2); break;
                    case "urn": mb.Cylinder(new Vector3(0, -0.3f, 0), 0.2f, 0.3f, 0.3f, 14); mb.Cylinder(new Vector3(0, 0, 0), 0.3f, 0.12f, 0.28f, 14); mb.Cylinder(new Vector3(0, 0.28f, 0), 0.12f, 0.15f, 0.08f, 14); break;
                    case "cup": mb.Cylinder(new Vector3(0, -0.3f, 0), 0.16f, 0.05f, 0.25f, 12); mb.Cylinder(new Vector3(0, -0.05f, 0), 0.05f, 0.24f, 0.37f, 12); break;
                    case "bottle": mb.Cylinder(new Vector3(0, -0.25f, 0), 0.15f, 0.16f, 0.3f, 12); mb.Cylinder(new Vector3(0, 0.05f, 0), 0.16f, 0.05f, 0.1f, 12); mb.Cylinder(new Vector3(0, 0.15f, 0), 0.05f, 0.05f, 0.15f, 8); break;
                    case "bone": { float s = t.def.tier == 2 ? 1.8f : 1f; mb.SetTRS(Vector3.zero, Quaternion.Euler(0, 0, 90), Vector3.one); mb.Cylinder(new Vector3(0, -0.28f * s, 0), 0.07f * s, 0.07f * s, 0.56f * s, 8); mb.ResetM(); mb.Ico(new Vector3(-0.32f * s, 0.04f, 0), 0.11f * s, Vector3.one, 1); mb.Ico(new Vector3(0.32f * s, 0.04f, 0), 0.11f * s, Vector3.one, 1); break; }
                    case "box": mb.SetTRS(Vector3.zero, Quaternion.Euler(17, 0, 28), Vector3.one); mb.Box(Vector3.zero, new Vector3(0.3f, 0.3f, 0.3f)); break;
                    case "tube": mb.SetTRS(Vector3.zero, Quaternion.Euler(0, 0, 78), Vector3.one); mb.Cylinder(new Vector3(0, -0.3f, 0), 0.09f, 0.09f, 0.6f, 10); break;
                    case "shell": mb.Ico(Vector3.zero, 0.16f, new Vector3(1.2f, 0.6f, 1), 1); break;
                    case "key": mb.Cylinder(new Vector3(-0.16f, -0.02f, 0), 0.08f, 0.08f, 0.04f, 10); mb.Box(new Vector3(0.06f, 0, 0), new Vector3(0.3f, 0.04f, 0.04f)); mb.Box(new Vector3(0.17f, 0, 0.05f), new Vector3(0.04f, 0.04f, 0.1f)); break;
                    case "mask": mb.Ico(Vector3.zero, 0.28f, new Vector3(1, 1, 0.5f), 1); break;
                    case "crown":
                        mb.Cylinder(new Vector3(0, -0.08f, 0), 0.26f, 0.24f, 0.16f, 16, false);
                        for (int i = 0; i < 8; i++) { float a = i / 8f * Mathf.PI * 2; mb.Cylinder(new Vector3(Mathf.Cos(a) * 0.25f, 0.07f, Mathf.Sin(a) * 0.25f), 0.05f, 0.01f, 0.16f, 5); }
                        mb.color = Mx.Hex(0xd03040); mb.Ico(new Vector3(0, 0.02f, 0.27f), 0.06f, Vector3.one, 0); break;
                    default: mb.Ico(Vector3.zero, 0.2f, Vector3.one, 1); break;
                }
                mb.ResetM();
                var mat = metal ? Mats.Lit(0.7f, 0.9f, null, "tmetal") : gem ? Mats.Lit(0.9f, 0f, null, "tgem") : Mats.Lit(0.15f, 0f, null, "tstone");
                var go = new GameObject("treasure" + t.id);
                go.transform.SetParent(world, false);
                var body = Spawn.Mesh("body", mb.Build("t"), mat, go.transform, true, true);
                go.transform.position = Sp.U((float)t.x, (float)t.y, (float)t.z);
                body.transform.localRotation = Sp.GroupYaw(t.id);
                var glow = Spawn.Mesh("glow", GlowQuad(), glowMat, go.transform, false, false);
                glow.transform.localScale = new Vector3(2.4f, 2.4f, 1);
                glow.SetActive(false);
                tviews.Add(new TV { t = t, go = go, spin = body.transform, mat = mat, glow = glow.transform });
            }
        }
        static Mesh glowQuadMesh;
        static Mesh GlowQuad()
        {
            if (glowQuadMesh != null) return glowQuadMesh;
            var m = new Mesh { name = "glowquad" };
            m.vertices = new[] { new Vector3(-0.5f, -0.5f, 0), new Vector3(0.5f, -0.5f, 0), new Vector3(0.5f, 0.5f, 0), new Vector3(-0.5f, 0.5f, 0) };
            m.uv = new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1) };
            m.colors = new[] { Color.white, Color.white, Color.white, Color.white };
            m.triangles = new[] { 0, 2, 1, 0, 3, 2 };
            m.RecalculateNormals();
            return glowQuadMesh = m;
        }

        // ---- 置いたブロック ----
        class BKind { public Mesh mesh; public Material mat; public Matrix4x4[] arr = new Matrix4x4[0]; public int n; public bool single; public Vector3 off; }
        BKind[] bkinds;
        int blocksVer = -1;
        readonly List<KeyValuePair<Material, Color>> lampMats = new List<KeyValuePair<Material, Color>>();
        readonly List<Material> furnaceMats = new List<Material>();
        Mesh cubeMesh;

        Texture2D BlockTex(int t)
        {
            const int S = 64;
            var def = Items.Blocks[t];
            var tex = new Texture2D(S, S, TextureFormat.RGBA32, true, false) { name = "blk" + t, wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear };
            Color32[] px = new Color32[S * S];
            Color baseC = Mx.Hex(def.color);
            var r = new Lcg((uint)(31 + t * 17));
            for (int y = 0; y < S; y++)
                for (int x = 0; x < S; x++)
                {
                    float k = 0.88f + r.Next() * 0.24f;
                    Color c = baseC;
                    switch (def.item)
                    {
                        case "brick": { int row = y / 16; int xo = (x + (row % 2) * 16) % 32; bool mortar = y % 16 < 2 || xo < 2; c = mortar ? Mx.Hex(0xd8c6a8) : baseC * (0.85f + ((x / 32 + row * 3) % 3) * 0.1f); break; }
                        case "stoneblock": case "ruin": { int row = y / 21; int xo = (x + (row % 2) * 16) % 32; bool joint = y % 21 < 2 || xo < 2; c = joint ? baseC * 0.5f : baseC * (0.9f + ((x / 32 + row * 5) % 4) * 0.05f); break; }
                        case "plank": { bool joint = y % 16 < 2; c = joint ? baseC * 0.55f : baseC * (0.88f + ((y / 16) % 3) * 0.08f + Mathf.Sin(x * 0.2f + y) * 0.03f); break; }
                        case "glass": c = new Color(0.82f, 0.94f, 0.96f); break;
                        case "lamp": { float d = Mathf.Max(Mathf.Abs(x - S / 2f), Mathf.Abs(y - S / 2f)); c = d > 26 ? Mx.Hex(0x6f7f86) : Color.Lerp(Color.white, baseC, d / 26f); break; }
                        case "furnace": { bool mouth = x > 16 && x < 48 && y < 40; c = mouth ? (y < 16 ? Mx.Hex(0xff8a30) : Mx.Hex(0x1c1410)) : baseC * 0.7f; break; }
                        case "chest": { bool band = y > 20 && y < 28 || x < 8 || x > 56; c = band ? Mx.Hex(0x5a4a2a) : baseC; break; }
                        case "goldblock": c = baseC * (1.1f - Mathf.Abs(x - 32) / 120f); break;
                    }
                    bool edge = x < 2 || y < 2 || x >= S - 2 || y >= S - 2;
                    float f = def.item == "glass" ? 1f : edge ? 0.8f : k;
                    px[y * S + x] = new Color(c.r * f, c.g * f, c.b * f, def.item == "glass" ? (edge ? 0.95f : 0.2f) : 1f);
                }
            tex.SetPixels32(px); tex.Apply(true);
            return tex;
        }

        void BuildBlocksView()
        {
            var cp = GameObject.CreatePrimitive(PrimitiveType.Cube); cubeMesh = cp.GetComponent<MeshFilter>().sharedMesh; Destroy(cp);
            int n = Items.Blocks.Length;
            bkinds = new BKind[n];
            for (int t = 0; t < n; t++)
            {
                var def = Items.Blocks[t];
                var k = new BKind();
                if (def.item == "torch")
                {
                    var mb = new MeshBuilder();
                    mb.color = Mx.Hex(0x6b4a2c); mb.Cylinder(Vector3.zero, 0.065f, 0.05f, 0.62f, 8);
                    mb.color = new Color(2.6f, 1.5f, 0.5f); mb.Ico(new Vector3(0, 0.72f, 0), 0.1f, new Vector3(1, 1.7f, 1), 1);
                    k.mesh = mb.Build("torch", false); k.mat = Mats.Emissive(Color.white, Mx.Hex(0xffa850), 1.6f); k.off = Vector3.zero;
                    lampMats.Add(new KeyValuePair<Material, Color>(k.mat, Mx.Hex(0xffa850)));
                }
                else if (def.item == "bed")
                {
                    var mb = new MeshBuilder();
                    mb.color = Mx.Hex(0x8a6440); mb.Box(new Vector3(0, 0.11f, 0), new Vector3(0.96f, 0.22f, 0.96f));
                    mb.color = Mx.Hex(def.color); mb.Box(new Vector3(0, 0.29f, 0), new Vector3(0.9f, 0.14f, 0.9f));
                    mb.color = Mx.Hex(0xf1e6cf); mb.Box(new Vector3(0, 0.4f, -0.32f), new Vector3(0.62f, 0.1f, 0.24f));
                    k.mesh = mb.Build("bed"); k.mat = Mats.Lit(0.15f, 0f, null, "sandsLit"); k.off = Vector3.zero;
                }
                else if (def.item == "crystalc")
                {
                    var mb = new MeshBuilder(); var rc = new Lcg(5);
                    mb.color = Mx.Hex(def.color);
                    for (int i = 0; i < 6; i++)
                    {
                        float h = 0.35f + rc.Next() * 0.55f, a = rc.Next() * Mathf.PI * 2, d = i > 0 ? 0.12f + rc.Next() * 0.18f : 0;
                        mb.Ico(new Vector3(Mathf.Cos(a) * d, h * 0.55f, Mathf.Sin(a) * d), 0.12f + rc.Next() * 0.06f, new Vector3(1, h / 0.15f, 1), 0);
                    }
                    k.mesh = mb.Build("crystal"); k.mat = Mats.Emissive(Mx.Hex(def.color), Mx.Hex(def.color), 0.8f, 0.9f); k.off = Vector3.zero;
                    lampMats.Add(new KeyValuePair<Material, Color>(k.mat, Mx.Hex(def.color)));
                }
                else
                {
                    var tex = BlockTex(t);
                    if (def.item == "glass") { k.mat = Mats.Soft(Color.white, tex); k.single = true; }
                    else if (def.item == "lamp") { k.mat = Mats.Emissive(Color.white, Color.white, 0.5f, 0.3f); k.mat.SetTexture("_MainTex", tex); lampMats.Add(new KeyValuePair<Material, Color>(k.mat, Color.white)); }
                    else if (def.item == "furnace") { k.mat = Mats.Emissive(Color.white, Mx.Hex(0xff7a2a), 0.9f, 0.1f); k.mat.SetTexture("_MainTex", tex); furnaceMats.Add(k.mat); }
                    else if (def.item == "goldblock") { k.mat = Mats.Lit(0.7f, 0.8f, tex, "blkgold"); }
                    else k.mat = Mats.Lit(0.12f, 0f, tex, "blk" + t);
                    k.mesh = cubeMesh; k.off = new Vector3(0, 0.5f, 0);
                }
                bkinds[t] = k;
            }
        }

        void SyncBlocks()
        {
            if (blocks.version == blocksVer) return;
            blocksVer = blocks.version;
            var lists = new List<Block>[bkinds.Length];
            for (int i = 0; i < lists.Length; i++) lists[i] = new List<Block>();
            foreach (var b in blocks.All()) lists[b.t].Add(b);
            lightBlocks.Clear();
            for (int t = 0; t < lists.Length; t++)
            {
                if (Items.Blocks[t].light > 0) lightBlocks.AddRange(lists[t]);
                var k = bkinds[t];
                k.n = lists[t].Count;
                if (k.arr.Length < k.n) k.arr = new Matrix4x4[Math.Max(16, k.n * 2)];
                for (int i = 0; i < k.n; i++)
                {
                    var b = lists[t][i];
                    k.arr[i] = Matrix4x4.Translate(Sp.U(b.ix + 0.5f, (float)b.Y, b.iz + 0.5f) + k.off);
                }
            }
        }

        readonly Matrix4x4[] scratch = new Matrix4x4[1023];
        void MarkDecosDirty() { foreach (var k in decoKinds) k.dirty = true; }

        void DrawBlocks()
        {
            SyncBlocks();
            foreach (var k in bkinds)
            {
                if (k.n == 0) continue;
                for (int s = 0; s < k.n; s += 1000)
                {
                    int cnt = Math.Min(1000, k.n - s);
                    if (k.single)
                    {
                        for (int i = 0; i < cnt; i++) Graphics.DrawMesh(k.mesh, k.arr[s + i], k.mat, 0, null, 0, null, false, false);
                    }
                    else
                    {
                        Matrix4x4[] arr = k.arr;
                        if (s > 0) { Array.Copy(k.arr, s, scratch, 0, cnt); arr = scratch; }
                        if (!k.mat.enableInstancing) k.mat.enableInstancing = true;
                        Graphics.DrawMeshInstanced(k.mesh, 0, k.mat, arr, cnt, null, UnityEngine.Rendering.ShadowCastingMode.On, true);
                    }
                }
            }
        }

        // ---- 生き物 ----
        readonly Dictionary<int, GameObject> mobViews = new Dictionary<int, GameObject>();
        readonly Dictionary<string, Mesh> mobMeshes = new Dictionary<string, Mesh>();

        Mesh MobMesh(Kind kind, int vi)
        {
            string key = kind + ":" + (kind == Kind.Villager ? vi % 4 : 0);
            Mesh m;
            if (mobMeshes.TryGetValue(key, out m)) return m;
            var mb = new MeshBuilder();
            if (kind == Kind.Shade)
            {
                mb.color = Mx.Hex(0x2a2230);
                mb.Cylinder(new Vector3(0, 0.1f, 0), 0.08f, 0.6f, 1.0f, 12); mb.Cylinder(new Vector3(0, 1.1f, 0), 0.6f, 0.2f, 0.75f, 12);
                mb.color = new Color(2.4f, 1.1f, 0.35f); mb.Ico(new Vector3(-0.15f, 1.38f, 0.4f), 0.075f, new Vector3(1.3f, 0.7f, 1), 0); mb.Ico(new Vector3(0.15f, 1.38f, 0.4f), 0.075f, new Vector3(1.3f, 0.7f, 1), 0);
                mb.color = Mx.Hex(0x3a2e3c);
                mb.SetTRS(new Vector3(-0.48f, 0.95f, 0.12f), Quaternion.Euler(180, 0, 30), Vector3.one); mb.Cylinder(Vector3.zero, 0.01f, 0.12f, 0.9f, 6);
                mb.SetTRS(new Vector3(0.48f, 0.95f, 0.12f), Quaternion.Euler(180, 0, -30), Vector3.one); mb.Cylinder(Vector3.zero, 0.01f, 0.12f, 0.9f, 6);
            }
            else if (kind == Kind.Hare)
            {
                mb.color = Mx.Hex(0xc8a676);
                mb.Ico(new Vector3(0, 0.26f, 0), 0.24f, new Vector3(1, 0.85f, 1.35f), 1); mb.Ico(new Vector3(0, 0.42f, 0.28f), 0.15f, Vector3.one, 1);
                mb.SetTRS(new Vector3(-0.06f, 0.5f, 0.24f), Quaternion.Euler(-20, 0, 9), Vector3.one); mb.Cylinder(Vector3.zero, 0.035f, 0.035f, 0.32f, 6);
                mb.SetTRS(new Vector3(0.06f, 0.5f, 0.24f), Quaternion.Euler(-20, 0, -9), Vector3.one); mb.Cylinder(Vector3.zero, 0.035f, 0.035f, 0.32f, 6);
                mb.ResetM();
                mb.color = Mx.Hex(0xf2e6d0); mb.Ico(new Vector3(0, 0.32f, -0.32f), 0.07f, Vector3.one, 0);
                mb.color = Mx.Hex(0x1b1b1b); mb.Ico(new Vector3(-0.08f, 0.46f, 0.4f), 0.025f, Vector3.one, 0); mb.Ico(new Vector3(0.08f, 0.46f, 0.4f), 0.025f, Vector3.one, 0);
            }
            else if (kind == Kind.Goat)
            {
                mb.color = Mx.Hex(0xe4dccb);
                mb.Ico(new Vector3(0, 0.78f, 0), 0.3f, new Vector3(1, 1, 1.9f), 1); mb.Box(new Vector3(0, 1.05f, 0.5f), new Vector3(0.26f, 0.3f, 0.38f));
                mb.color = Mx.Hex(0x4a4038); mb.Box(new Vector3(0, 0.98f, 0.72f), new Vector3(0.16f, 0.12f, 0.12f));
                foreach (var l in new[] { new Vector2(-0.16f, 0.32f), new Vector2(0.16f, 0.32f), new Vector2(-0.16f, -0.32f), new Vector2(0.16f, -0.32f) })
                    mb.Cylinder(new Vector3(l.x, 0.05f, l.y), 0.045f, 0.05f, 0.5f, 6);
                mb.color = Mx.Hex(0x6b5a48);
                mb.SetTRS(new Vector3(-0.08f, 1.2f, 0.42f), Quaternion.Euler(-35, 0, 0), Vector3.one); mb.Cylinder(Vector3.zero, 0.05f, 0.01f, 0.32f, 6);
                mb.SetTRS(new Vector3(0.08f, 1.2f, 0.42f), Quaternion.Euler(-35, 0, 0), Vector3.one); mb.Cylinder(Vector3.zero, 0.05f, 0.01f, 0.32f, 6);
            }
            else
            {
                var v = LifeDefs.Villagers[vi % LifeDefs.Villagers.Length];
                mb.color = Mx.Hex(v.robe); mb.Cylinder(Vector3.zero, 0.38f, 0.22f, 1.25f, 14);
                mb.color = Mx.Hex(0xc98d62); mb.Ico(new Vector3(0, 1.48f, 0), 0.2f, Vector3.one, 1);
                mb.color = Mx.Hex(v.scarf); mb.Ico(new Vector3(0, 1.5f, -0.02f), 0.23f, new Vector3(1, 0.7f, 1), 1); mb.Cylinder(new Vector3(0, 1.14f, 0), 0.26f, 0.24f, 0.12f, 14);
                mb.color = Mx.Hex(v.robe); mb.Cylinder(new Vector3(-0.3f, 0.65f, 0), 0.06f, 0.06f, 0.5f, 8); mb.Cylinder(new Vector3(0.3f, 0.65f, 0), 0.06f, 0.06f, 0.5f, 8);
                mb.color = Mx.Hex(0x1b1b1b); mb.Ico(new Vector3(-0.07f, 1.5f, 0.18f), 0.025f, Vector3.one, 0); mb.Ico(new Vector3(0.07f, 1.5f, 0.18f), 0.025f, Vector3.one, 0);
            }
            mb.ResetM();
            m = mb.Build("mob" + key, false);
            mobMeshes[key] = m;
            return m;
        }

        void OnCreatureSpawn(Creature c)
        {
            if (world == null) return;
            var mat = c.kind == Kind.Shade ? Mats.Emissive(Mx.Hex(0x2a2230), Mx.Hex(0x160c1e), 0.6f) : Mats.Lit(0.1f, 0f, null, "sandsLit");
            var go = Spawn.Mesh("mob", MobMesh(c.kind, c.vi), mat, world, true, true);
            mobViews[c.id] = go;
        }
        void OnCreatureRemove(Creature c)
        {
            GameObject go;
            if (mobViews.TryGetValue(c.id, out go)) { Destroy(go); mobViews.Remove(c.id); }
        }

        // ---- 主人公 ----
        class Rig { public Transform root, body, armL, armR, legL, legR, bag, shovel, held; public Material heldMat; public MeshRenderer heldR; }
        Rig rig;
        float rAL, rAR, rLL, rLR, rBX, animPhase, digPhase;
        string heldShown = "?";

        Transform Part(Transform parent, string name, Mesh mesh, Material mat, Vector3 pos)
        {
            var go = Spawn.Mesh(name, mesh, mat, parent, true, true);
            go.transform.localPosition = pos;
            return go.transform;
        }
        Transform Pivot(Transform parent, string name, Vector3 pos) { var g = new GameObject(name); g.transform.SetParent(parent, false); g.transform.localPosition = pos; return g.transform; }

        void BuildRig()
        {
            var lit = Mats.Lit(0.12f, 0f, null, "sandsLit");
            rig = new Rig();
            rig.root = Pivot(world, "player", Vector3.zero);
            rig.body = Pivot(rig.root, "body", Vector3.zero);
            Func<Color, Action<MeshBuilder>, Mesh> mk = (c, f) => { var mb = new MeshBuilder(); mb.color = c; f(mb); return mb.Build("p", false); };
            Part(rig.body, "torso", mk(Mx.Hex(0xe9dcc0), m => { m.Cylinder(new Vector3(0, -0.45f, 0), 0.32f, 0.32f, 0.9f, 10); m.Ico(new Vector3(0, 0.45f, 0), 0.32f, Vector3.one, 1); m.Ico(new Vector3(0, -0.45f, 0), 0.32f, Vector3.one, 1); }), lit, new Vector3(0, 1.08f, 0));
            rig.bag = Part(rig.body, "bag", mk(Mx.Hex(0x2f6f6a), m => m.Box(Vector3.zero, new Vector3(0.5f, 0.55f, 0.3f))), lit, new Vector3(0, 1.12f, 0.32f));
            Part(rig.body, "head", mk(Mx.Hex(0xf1c7a0), m => { m.Ico(Vector3.zero, 0.3f, Vector3.one, 2); m.color = Mx.Hex(0x1b1b1b); m.Ico(new Vector3(-0.1f, 0, -0.27f), 0.04f, Vector3.one, 0); m.Ico(new Vector3(0.1f, 0, -0.27f), 0.04f, Vector3.one, 0); m.color = Mx.Hex(0x3b2a20); m.Ico(new Vector3(0, 0.05f, 0.04f), 0.31f, new Vector3(1, 0.7f, 1), 2); }), lit, new Vector3(0, 1.72f, 0));
            Part(rig.body, "hat", mk(Mx.Hex(0xc9a36a), m => { m.Cylinder(Vector3.zero, 0.5f, 0.5f, 0.04f, 20); m.Cylinder(new Vector3(0, 0.04f, 0), 0.31f, 0.26f, 0.24f, 16); }), lit, new Vector3(0, 1.88f, 0));
            Part(rig.body, "lamp", mk(Color.white, m => m.Cylinder(Vector3.zero, 0.07f, 0.06f, 0.08f, 10)), Mats.Emissive(Mx.Hex(0xfff3c4), Mx.Hex(0xffe6a0), 0.5f), new Vector3(0, 1.98f, -0.3f));
            Func<string, float, float, float, Color, bool, Transform> limb = (name, x, y, len, col, foot) =>
            {
                var pv = Pivot(rig.body, name, new Vector3(x, y, 0));
                var mesh = mk(col, m => { m.Cylinder(new Vector3(0, -len - 0.18f, 0), 0.09f, 0.09f, len + 0.18f, 8); if (foot) { m.color = Mx.Hex(0x4a3424); m.Box(new Vector3(0, -len - 0.2f, -0.06f), new Vector3(0.2f, 0.12f, 0.32f)); } else { m.color = Mx.Hex(0xf1c7a0); m.Ico(new Vector3(0, -len - 0.2f, 0), 0.1f, Vector3.one, 1); } });
                Part(pv, name + "m", mesh, lit, Vector3.zero);
                return pv;
            };
            rig.armL = limb("armL", 0.43f, 1.38f, 0.42f, Mx.Hex(0xe9dcc0), false);
            rig.armR = limb("armR", -0.43f, 1.38f, 0.42f, Mx.Hex(0xe9dcc0), false);
            rig.legL = limb("legL", 0.16f, 0.8f, 0.42f, Mx.Hex(0x5b4a36), true);
            rig.legR = limb("legR", -0.16f, 0.8f, 0.42f, Mx.Hex(0x5b4a36), true);
            rig.shovel = Pivot(rig.armR, "shovel", new Vector3(0, -0.68f, -0.05f));
            Part(rig.shovel, "shaft", mk(Mx.Hex(0x8a5a32), m => { m.SetTRS(Vector3.zero, Quaternion.Euler(90, 0, 0), Vector3.one); m.Cylinder(new Vector3(0, -0.62f, 0), 0.035f, 0.035f, 1.25f, 8); }), lit, new Vector3(0, 0, -0.2f));
            Part(rig.shovel, "blade", mk(Mx.Hex(0xb8bcc2), m => m.Box(Vector3.zero, new Vector3(0.28f, 0.03f, 0.34f))), Mats.Lit(0.7f, 0.8f, null, "metal"), new Vector3(0, 0, -0.95f));
            var held = Part(rig.armR, "held", mk(Color.white, m => m.Box(Vector3.zero, new Vector3(0.3f, 0.3f, 0.3f))), Mats.Lit(0.2f, 0f, null, "sandsHeld"), new Vector3(0, -0.8f, -0.16f));
            rig.held = held;
            rig.heldR = held.GetComponent<MeshRenderer>();
            rig.heldMat = new Material(rig.heldR.sharedMaterial);
            rig.heldR.sharedMaterial = rig.heldMat;
            held.gameObject.SetActive(false);
        }

        void AnimateRig(float dt)
        {
            var p = player;
            rig.root.position = Sp.U((float)p.x, (float)p.y, (float)p.z);
            rig.root.rotation = Sp.Yaw((float)p.yaw);
            float sp = (float)p.speed;
            bool moving = sp > 0.6f && p.onGround;
            animPhase += dt * (moving ? 2.2f + sp * 0.9f : 2);
            float sw = moving ? Mathf.Min(1, sp / 8) * 0.9f : 0;
            float al = Mathf.Sin(animPhase) * sw, ar = -al, ll = -al, lr = al;
            float bodyX = moving ? sp * 0.012f : 0, bodyY = moving ? Mathf.Abs(Mathf.Sin(animPhase)) * 0.08f * sw : Mathf.Sin((float)clock * 2) * 0.015f;
            if (mode == "dig" || mode == "break" || mode == "chop" || mode == "hit" || mode == "reap")
            {
                digPhase += dt * (mode == "dig" ? 9 : 12);
                float s = Mathf.Sin(digPhase);
                ar = -0.9f + s * 0.7f; al = -0.7f + s * 0.6f; bodyX = 0.35f + s * 0.15f;
            }
            else if (mode == "eat") { digPhase += dt * 10; ar = -1.9f + Mathf.Sin(digPhase) * 0.25f; bodyX = 0.05f; }
            else if (mode == "pile" || mode == "place" || mode == "plant") { digPhase += dt * 7; float s = Mathf.Sin(digPhase); ar = -1.4f + s * 0.5f; al = -1.2f + s * 0.4f; bodyX = 0.1f; }
            if (!p.onGround && !p.swimming) { al = -2.2f; ar = -2.2f; bodyY = 0; }
            if (p.swimming) { float s = Mathf.Sin(animPhase * 1.2f); al = -1.6f + s * 1.2f; ar = -1.6f - s * 1.2f; bodyX = 1.1f; bodyY = -0.2f; }
            float k = Mathf.Min(1, dt * 14);
            rAL += (al - rAL) * k; rAR += (ar - rAR) * k; rLL += (ll - rLL) * k; rLR += (lr - rLR) * k; rBX += (bodyX - rBX) * k;
            rig.armL.localRotation = Quaternion.Euler(-rAL * Mathf.Rad2Deg, 0, 0);
            rig.armR.localRotation = Quaternion.Euler(-rAR * Mathf.Rad2Deg, 0, 0);
            rig.legL.localRotation = Quaternion.Euler(-rLL * Mathf.Rad2Deg, 0, 0);
            rig.legR.localRotation = Quaternion.Euler(-rLR * Mathf.Rad2Deg, 0, 0);
            rig.body.localRotation = Quaternion.Euler(-rBX * Mathf.Rad2Deg, 0, 0);
            rig.body.localPosition = new Vector3(0, bodyY + (p.swimming ? 0.6f : 0), 0);
            string it = HeldItem();
            rig.shovel.gameObject.SetActive(it == "shovel");
            bool showHeld = !string.IsNullOrEmpty(it) && it != "shovel";
            rig.held.gameObject.SetActive(showHeld);
            if (showHeld && it != heldShown)
            {
                heldShown = it;
                Color c = Items.IsBlockItem(it) ? Mx.Hex(Items.Blocks[Items.BlockOf(it)].color) : it == "seeds" ? Mx.Hex(0xd9c27a) : it == "rawMeat" ? Mx.Hex(0xc0645a) : it == "cookedMeat" ? Mx.Hex(0x8a4a2a) : Mx.Hex(0xd8a24a);
                rig.heldMat.SetColor("_Color", c);
            }
            float fill = (float)Clamp(Items.SoilOf(stock) / Cap, 0, 1);
            rig.bag.localScale = new Vector3(0.8f + fill * 0.5f, 0.75f + fill * 0.65f, 0.7f + fill * 0.8f);
            rig.bag.localPosition = new Vector3(0, 1.12f, 0.3f + fill * 0.12f);
            rig.root.gameObject.SetActive(!(fp && started));
        }

        // ---- 砂粒 ----
        ParticleSystem grains;
        void BuildParticles()
        {
            var go = new GameObject("Grains");
            go.transform.SetParent(world, false);
            grains = go.AddComponent<ParticleSystem>();
            grains.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var m = grains.main;
            m.simulationSpace = ParticleSystemSimulationSpace.World; m.maxParticles = Gfx.Initial == Gfx.Level.Ultra ? 30000 : Gfx.Initial == Gfx.Level.High ? 14000 : Gfx.Initial == Gfx.Level.Mid ? 5000 : 1500;
            m.playOnAwake = false; m.loop = true; m.gravityModifier = 1.8f;
            var em = grains.emission; em.enabled = false;
            var sh = grains.shape; sh.enabled = false;
            var pr = go.GetComponent<ParticleSystemRenderer>();
            pr.sharedMaterial = Mats.Soft(Color.white, Tex.Dot("grain", 1.6f));
            pr.renderMode = ParticleSystemRenderMode.Billboard;
            pr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; pr.receiveShadows = false;
            grains.Play();
        }
        float FlowK { get { return Gfx.Current == Gfx.Level.Low ? 0.3f : Gfx.Current == Gfx.Level.Mid ? 0.6f : Gfx.Current == Gfx.Level.High ? 1f : 1.6f; } }

        void Grain(double x, double y, double z, double vx, double vy, double vz, Color c, float size, float life, float gravity = 1f)
        {
            if (grains == null) return;
            var ep = new ParticleSystem.EmitParams
            {
                position = Sp.U((float)x, (float)y, (float)z), velocity = new Vector3((float)vx, (float)vy, -(float)vz),
                startColor = c, startSize = size * 2f, startLifetime = life,
            };
            grains.Emit(ep, 1);
        }
        static Color Lin(int hex) { return Mx.Hex(hex); }

        void Burst(double x, double y, double z, int color, int n, double size0 = 0.08)
        {
            var c = Lin(color);
            int cnt = Math.Max(4, (int)(n * FlowK));
            for (int i = 0; i < cnt; i++)
                Grain(x + (UnityEngine.Random.value - 0.5) * 0.8, y + (UnityEngine.Random.value - 0.5) * 0.8, z + (UnityEngine.Random.value - 0.5) * 0.8,
                    (UnityEngine.Random.value - 0.5) * 5, 2 + UnityEngine.Random.value * 4, (UnityEngine.Random.value - 0.5) * 5, c, (float)size0 + UnityEngine.Random.value * 0.05f, 1.1f);
        }

        static readonly int[] MatHex = { 0xcfa86c, 0xe4c690, 0x86583a, 0xb3653f, 0x8f877c };
        void DigGrains(Aim a, double rr, double total, int mm, int ore)
        {
            double gs = FlowK;
            int n = Math.Min(60, (int)Math.Round(total * 260 * gs) + 1);
            Color c = ore > 0 ? Lin(ore == 1 ? 0xb0643a : ore == 2 ? 0xf4cf4a : 0x8fe6f2) : Lin(MatHex[mm]);
            double y = HeightAt(a.x, a.z);
            for (int i = 0; i < n; i++)
            {
                double an = UnityEngine.Random.value * Math.PI * 2, s = UnityEngine.Random.value * rr;
                double x = a.x + Math.Cos(an) * s, z = a.z + Math.Sin(an) * s;
                double tx = player.x - x, tz = player.z - z;
                Grain(x, y + 0.1, z, tx * 0.9 + (UnityEngine.Random.value - 0.5) * 2, 4 + UnityEngine.Random.value * 4, tz * 0.9 + (UnityEngine.Random.value - 0.5) * 2, c, 0.06f + UnityEngine.Random.value * 0.05f, 1.2f);
            }
        }
        void PileGrains(Aim a, double rr, double v)
        {
            int n = Math.Min(60, (int)Math.Round(v * 200 * FlowK) + 1);
            Color c = Lin(MatHex[0]);
            double sy = player.y + 1.3;
            for (int i = 0; i < n; i++)
            {
                double an = UnityEngine.Random.value * Math.PI * 2, s = UnityEngine.Random.value * rr;
                double tx = a.x + Math.Cos(an) * s, tz = a.z + Math.Sin(an) * s;
                const double Tm = 0.55;
                double ty = HeightAt(tx, tz);
                double vy = (ty - sy + 9 * 1.8 * Tm * Tm) / Tm;
                Grain(player.x, sy, player.z, (tx - player.x) / Tm, vy, (tz - player.z) / Tm, c, 0.06f + UnityEngine.Random.value * 0.05f, 1.4f);
            }
        }
        void FlowGrains(double dt)
        {
            float fs = FlowK;
            int budget = Mathf.RoundToInt(220 * fs);
            foreach (var f in tr.flows)
            {
                if (budget <= 0) break;
                int cnt = Math.Min(4, (int)Math.Ceiling(f.a * 60 * fs));
                var c = Lin(MatHex[f.mat]);
                for (int i = 0; i < cnt && budget > 0; i++, budget--)
                {
                    double x = f.x + (UnityEngine.Random.value - 0.5) * T.CELL, z = f.z + (UnityEngine.Random.value - 0.5) * T.CELL;
                    Grain(x, HeightAt(x, z) + 0.05, z, f.dx * (1.5 + UnityEngine.Random.value * 1.5), 0.6 + UnityEngine.Random.value * 0.8, f.dz * (1.5 + UnityEngine.Random.value * 1.5), c, 0.05f + UnityEngine.Random.value * 0.04f, 0.9f);
                }
            }
            tr.flows.Clear();
            flowSm += (tr.flowVol / Math.Max(dt, 1e-3) - flowSm) * Math.Min(1, dt * 6);
            tr.flowVol = 0;
            SetFlow((float)Math.Min(0.22, flowSm * 0.05));
        }
        double flowSm;
        void TreasureBurst(TV o)
        {
            var c = Mx.Hex(o.t.def.color);
            for (int i = 0; i < 90; i++)
            {
                double a = UnityEngine.Random.value * Math.PI * 2, u = UnityEngine.Random.value * 2 - 1, s = 3 + UnityEngine.Random.value * 5, kk = Math.Sqrt(1 - u * u);
                Grain(o.t.x, o.t.y + 0.3, o.t.z, Math.Cos(a) * kk * s, Math.Abs(u) * s + 3, Math.Sin(a) * kk * s, i % 3 != 0 ? c : new Color(1.6f, 1.5f, 1.1f), 0.09f, 1.6f, 0.35f);
            }
        }

        // ---- 狙う場所の印 ----
        LineRenderer ringLr, ghostLr;
        void BuildAimMarks()
        {
            var mat = Mats.Soft(Color.white, null);
            mat.SetFloat("_OffsetFactor", -2); mat.SetFloat("_OffsetUnits", -2);
            var go = new GameObject("AimRing"); go.transform.SetParent(world, false);
            ringLr = go.AddComponent<LineRenderer>();
            ringLr.useWorldSpace = true; ringLr.loop = false; ringLr.positionCount = 49; ringLr.widthMultiplier = 0.06f; ringLr.sharedMaterial = mat;
            ringLr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; ringLr.receiveShadows = false;
            var g2 = new GameObject("Ghost"); g2.transform.SetParent(world, false);
            ghostLr = g2.AddComponent<LineRenderer>();
            ghostLr.useWorldSpace = true; ghostLr.loop = false; ghostLr.positionCount = 16; ghostLr.widthMultiplier = 0.05f; ghostLr.sharedMaterial = mat;
            ghostLr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; ghostLr.receiveShadows = false;
            ringLr.enabled = false; ghostLr.enabled = false;
        }
        void SetLine(LineRenderer lr, Color c) { lr.startColor = c; lr.endColor = c; }
        void DrawAim()
        {
            ringLr.enabled = false; ghostLr.enabled = false;
            if (aim == null || !started || menuOpen) return;
            string item = HeldItem();
            PlaceT p;
            if (Items.IsBlockItem(item) && mode != "break" && mode != "chop" && aim.kind != AimKind.Tree && aim.kind != AimKind.Mob)
            {
                if (!PlaceTarget(out p)) return;
                Ghost(p.ix, p.yq * 0.25, p.iz, 1.03f, CanPlace(p, Items.BlockOf(item)) ? Mx.Hex(0x8fd0ff) : Mx.Hex(0xff6b6b));
                return;
            }
            if (aim.kind == AimKind.Block)
            {
                Ghost(aim.b.ix, aim.b.Y, aim.b.iz, 1 - (float)progress * 0.12f, mode == "break" ? Mx.Hex(0xff8a3d) : Mx.Hex(0xffd27a));
                return;
            }
            var crop = CropAt(aim);
            double cx = aim.x, cz = aim.z;
            if (aim.kind == AimKind.Tree) { cx = aim.tree.x; cz = aim.tree.z; }
            else if (aim.kind == AimKind.Mob) { cx = aim.c.x; cz = aim.c.z; }
            else if (crop != null) { cx = crop.x; cz = crop.z; }
            double rr = aim.kind == AimKind.Tree ? 0.75 * (1 - progress * 0.3) : aim.kind == AimKind.Mob ? LifeDefs.BodyR(aim.c.kind) + 0.2 : crop != null ? 0.45 : item == "seeds" ? 0.35 : SIZES[size];
            for (int i = 0; i <= 48; i++)
            {
                double a = i / 48.0 * Math.PI * 2;
                double x = cx + Math.Cos(a) * rr, z = cz + Math.Sin(a) * rr;
                ringLr.SetPosition(i, Sp.U((float)x, (float)HeightAt(x, z) + 0.06f, (float)z));
            }
            int m = tr.Mat(tr.Idx(cx, cz));
            Color col = aim.kind == AimKind.Mob ? (aim.c.kind == Kind.Villager ? Mx.Hex(0x8fd0ff) : Mx.Hex(0xff6b6b)) : crop != null ? Mx.Hex(0xf2d35a) : item == "seeds" ? Mx.Hex(0x9ee26b)
                : aim.kind == AimKind.Tree ? Mx.Hex(0x9ee26b) : mode == "pile" ? Mx.Hex(0x8fd0ff) : m == T.ROCK ? Mx.Hex(0xb8b8b8) : mode == "dig" ? Mx.Hex(0xffb347) : Color.white;
            SetLine(ringLr, col);
            ringLr.enabled = true;
        }
        void Ghost(double ix, double y, double iz, float s, Color col)
        {
            float c = (1 - s) / 2;
            float x0 = (float)ix + c, x1 = (float)ix + 1 - c, y0 = (float)y + c, y1 = (float)y + 1 - c, z0 = (float)iz + c, z1 = (float)iz + 1 - c;
            Vector3[] pts =
            {
                Sp.U(x0, y0, z0), Sp.U(x1, y0, z0), Sp.U(x1, y0, z1), Sp.U(x0, y0, z1), Sp.U(x0, y0, z0),
                Sp.U(x0, y1, z0), Sp.U(x1, y1, z0), Sp.U(x1, y0, z0), Sp.U(x1, y1, z0),
                Sp.U(x1, y1, z1), Sp.U(x1, y0, z1), Sp.U(x1, y1, z1), Sp.U(x0, y1, z1), Sp.U(x0, y0, z1), Sp.U(x0, y1, z1), Sp.U(x0, y1, z0),
            };
            ghostLr.SetPositions(pts);
            SetLine(ghostLr, col);
            ghostLr.enabled = true;
        }

        // ---- 音(波形を作る) ----
        AudioClip cCrunch, cKnock, cChime, cFanfare, cHurt, cHit, cJump, cSplash, cEat, cTrade, cBeep, cClink, cPlace, cCrumble, cSqueak, cGrowl, cSleep, cBird, cCricket;
        AudioSource windSrc, flowSrc;
        static float Env(float t, float len) { if (t < 0) return 0; if (t < 0.01f) return t / 0.01f; return Mathf.Exp(-9.2f * (t - 0.01f) / Mathf.Max(0.02f, len - 0.01f)); }
        static float TriW(float t, float f) { float p = t * f; return 4f * Mathf.Abs(p - Mathf.Floor(p + 0.5f)) - 1f; }
        static float SqW(float t, float f) { return (t * f) % 1f < 0.5f ? 1f : -1f; }
        static float SawW(float t, float f) { float p = t * f; return 2f * (p - Mathf.Floor(p + 0.5f)); }
        AudioClip Noisy(string name, float len, float decay, float lp, uint seed, float vol)
        {
            var r = new Lcg(seed); float y = 0;
            return Synth.Make(name, len, t => { y += ((r.Next() * 2 - 1) - y) * lp; return y * Mathf.Exp(-t * decay) * vol; });
        }
        void BuildSound()
        {
            sfx = new Sfx(gameObject);
            cCrunch = Noisy("crunch", 0.18f, 22f, 0.35f, 5, 1.6f);
            cKnock = Synth.Make("knock", 0.12f, t => (TriW(t, 190f) * 0.6f + (Mathf.Sin(t * 5000f) * 0.2f)) * Env(t, 0.1f));
            float[] cf = { 784f, 988f, 1175f, 1568f };
            cChime = Synth.Make("chime", 0.9f, t => { float s = 0; for (int i = 0; i < 4; i++) { float tt = t - i * 0.07f; if (tt >= 0 && tt < 0.6f) s += Mathf.Sin(2 * Mathf.PI * cf[i] * tt) * Env(tt, 0.6f); } return s * 0.3f; });
            float[] ff = { 523.3f, 659.3f, 784f, 1046.5f, 1318.5f };
            cFanfare = Synth.Make("fanfare", 1.6f, t => { float s = 0; for (int i = 0; i < 5; i++) { float tt = t - i * 0.12f; if (tt >= 0 && tt < 0.9f) s += TriW(tt, ff[i]) * Env(tt, 0.9f); } return s * 0.25f; });
            cHurt = Synth.Make("hurt", 0.3f, t => (SawW(t, 210f) + SawW(t - 0.05f, 150f) * 0.8f) * Env(t, 0.25f) * 0.35f);
            cHit = Synth.Make("hit", 0.14f, t => (SqW(t, 105f) * 0.6f + Mathf.Sin(t * 3000f) * 0.2f) * Env(t, 0.11f) * 0.5f);
            cJump = Synth.Make("jump", 0.15f, t => TriW(t, 330f) * Env(t, 0.12f) * 0.5f);
            cSplash = Synth.Make("splash", 0.3f, t => Mathf.Sin(2 * Mathf.PI * 160f * t) * Env(t, 0.25f) * 0.7f);
            cEat = Noisy("eat", 0.4f, 9f, 0.25f, 9, 1.2f);
            cTrade = Synth.Make("trade", 0.4f, t => (TriW(t, 1800f) * Env(t, 0.12f) + TriW(t - 0.12f, 880f) * Env(t - 0.12f, 0.2f) * (t > 0.12f ? 1 : 0)) * 0.25f);
            cBeep = Synth.Make("beep", 0.08f, t => SqW(t, 440f) * Env(t, 0.07f) * 0.3f);
            cClink = Synth.Make("clink", 0.2f, t => (TriW(t, 1800f) * Env(t, 0.12f) + TriW(t - 0.03f, 2400f) * Env(t - 0.03f, 0.1f) * (t > 0.03f ? 1 : 0)) * 0.3f);
            cPlace = Synth.Make("place", 0.15f, t => (Mathf.Sin(2 * Mathf.PI * 120f * t) * 0.8f) * Env(t, 0.12f) * 0.7f);
            cCrumble = Noisy("crumble", 0.4f, 8f, 0.2f, 11, 1.2f);
            cSqueak = Synth.Make("squeak", 0.18f, t => (TriW(t, 1900f) * Env(t, 0.08f) + TriW(t - 0.06f, 2350f) * Env(t - 0.06f, 0.08f) * (t > 0.06f ? 1 : 0)) * 0.2f);
            cGrowl = Synth.Make("growl", 0.8f, t => (SawW(t, 68f) * Env(t, 0.7f) + SawW(t - 0.08f, 73f) * Env(t - 0.08f, 0.6f) * (t > 0.08f ? 1 : 0)) * 0.2f);
            float[] sf = { 392f, 494f, 587f };
            cSleep = Synth.Make("sleep", 2f, t => { float s = 0; for (int i = 0; i < 3; i++) { float tt = t - i * 0.25f; if (tt >= 0 && tt < 1.4f) s += Mathf.Sin(2 * Mathf.PI * sf[i] * tt) * Env(tt, 1.4f); } return s * 0.2f; });
            cBird = Synth.Make("bird", 0.4f, t => { float s = 0; for (int i = 0; i < 3; i++) { float tt = t - i * 0.1f; if (tt >= 0 && tt < 0.07f) s += Mathf.Sin(2 * Mathf.PI * (2500f + (i % 2) * 380f) * tt) * Env(tt, 0.07f); } return s * 0.1f; });
            cCricket = Synth.Make("cricket", 0.2f, t => { float s = 0; for (int i = 0; i < 3; i++) { float tt = t - i * 0.055f; if (tt >= 0 && tt < 0.03f) s += SqW(tt, 4300f) * Env(tt, 0.03f); } return s * 0.05f; });
            windSrc = sfx.Loop(gameObject, Synth.Noise("wind", 380f, 0.7f, 2f, 17));
            flowSrc = sfx.Loop(gameObject, Synth.Noise("flow", 2600f, 0.6f, 2f, 19));
        }
        float RP { get { return 0.92f + UnityEngine.Random.value * 0.16f; } }
        void S_Crunch(double hard, double vol) { sfx.Play(cCrunch, (float)vol * 2.2f, (0.7f + (float)hard * 0.7f) * RP); }
        void S_Knock(double hard) { sfx.Play(cKnock, 0.6f, (0.8f + (float)hard * 1.2f)); }
        void S_Chime() { sfx.Play(cChime, 0.7f); }
        void S_Fanfare() { sfx.Play(cFanfare, 0.7f); }
        void S_Hurt() { sfx.Play(cHurt, 0.7f); }
        void S_Hit() { sfx.Play(cHit, 0.7f); }
        void S_Jump() { sfx.Play(cJump, 0.5f); }
        void S_Splash() { sfx.Play(cSplash, 0.7f); }
        void S_Eat() { sfx.Play(cEat, 0.7f); }
        void S_Trade() { sfx.Play(cTrade, 0.7f); }
        void S_Beep(double sig) { sfx.Play(cBeep, 0.3f + (float)sig * 0.3f, 1.2f + (float)sig * 2f); }
        void S_Clink() { sfx.Play(cClink, 0.6f); }
        void S_Place() { sfx.Play(cPlace, 0.7f); }
        void S_Crumble() { sfx.Play(cCrumble, 0.7f); }
        void S_Squeak() { sfx.Play(cSqueak, 0.5f); }
        void S_Growl() { sfx.Play(cGrowl, 0.6f); }
        void S_Sleep() { sfx.Play(cSleep, 0.6f); }
        void S_Bird() { sfx.Play(cBird, 0.35f, 0.9f + UnityEngine.Random.value * 0.4f); }
        void S_Cricket() { sfx.Play(cCricket, 0.3f); }
        void SetWind(double v) { if (windSrc != null) windSrc.volume = Mathf.Lerp(windSrc.volume, Mathf.Clamp01((float)v * 6f), 0.05f); }
        void SetFlow(float v) { if (flowSrc != null) flowSrc.volume = Mathf.Lerp(flowSrc.volume, Mathf.Clamp01(v * 3f), 0.2f); }

        // ====================================================================
        // カメラ
        // ====================================================================
        void SetCameraLook(double px, double py, double pz, double tx, double ty, double tz)
        {
            if (cam == null) return;
            cam.transform.position = Sp.U((float)px, (float)py, (float)pz);
            cam.transform.LookAt(Sp.U((float)tx, (float)ty, (float)tz));
        }

        void PlaceCamera(double dt, bool snap = false)
        {
            if (player == null || cam == null) return;
            camTY = snap ? player.y : camTY + (player.y - camTY) * (1 - Math.Exp(-dt * 12));
            double cp = Math.Cos(camPitch), spch = Math.Sin(camPitch);
            if (fp)
            {
                double ey = player.y + (player.swimming ? 1.1 : 1.62 - sneakNow * 0.32);
                camPos[0] = player.x; camPos[1] = ey; camPos[2] = player.z;
                camDir[0] = -Math.Sin(camYaw) * cp; camDir[1] = -spch; camDir[2] = -Math.Cos(camYaw) * cp;
                SetCameraLook(camPos[0], camPos[1], camPos[2], camPos[0] + camDir[0], camPos[1] + camDir[1], camPos[2] + camDir[2]);
                return;
            }
            double tx = player.x, ty = camTY + 1.55, tz = player.z;
            double dist = camDist;
            for (int i = 1; i <= 14; i++)
            {
                double t = (double)i / 14 * camDist;
                double x = tx + Math.Sin(camYaw) * cp * t, z = tz + Math.Cos(camYaw) * cp * t, y = ty + spch * t;
                if (y < HeightAt(x, z) + 0.45 || SolidAt(x, y, z)) { dist = Math.Max(1.1, t - camDist / 14); break; }
            }
            camDistNow = snap || dist < camDistNow ? dist : camDistNow + (dist - camDistNow) * (1 - Math.Exp(-dt * 3));
            double dd = camDistNow;
            double cx = tx + Math.Sin(camYaw) * cp * dd, cy = ty + spch * dd, cz = tz + Math.Cos(camYaw) * cp * dd;
            double gnd = HeightAt(cx, cz);
            cy = Math.Max(cy, Math.Max(gnd + 0.35, gnd < T.WATER ? T.WATER + 0.3 : -99));
            camPos[0] = cx; camPos[1] = cy; camPos[2] = cz;
            double ddx = tx - cx, ddy = ty - cy, ddz = tz - cz, dl = Math.Sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
            camDir[0] = ddx / dl; camDir[1] = ddy / dl; camDir[2] = ddz / dl;
            SetCameraLook(cx, cy, cz, tx, ty, tz);
        }
        bool SolidAt(double x, double y, double z)
        {
            if (blocks.count == 0) return false;
            var b = blocks.At(x, y, z);
            return b != null && Items.Blocks[b.t].solid;
        }

        // ====================================================================
        // 毎フレームの見た目
        // ====================================================================
        void ViewUpdate(double dtd)
        {
            float dt = (float)dtd;
            if (started)
            {
                foreach (var c in life.list)
                {
                    GameObject go;
                    if (!mobViews.TryGetValue(c.id, out go)) continue;
                    go.transform.position = Sp.U((float)c.x, (float)(c.y + c.bob), (float)c.z);
                    go.transform.rotation = Sp.Yaw((float)c.yaw);
                    go.transform.localScale = Vector3.one * (c.hurtT > 0 ? 1f + (float)c.hurtT * 0.3f : 1f);
                }
                AnimateRig(dt);
            }
            else rig.root.gameObject.SetActive(false);
            DrawKinds();
            DrawBlocks();
            DrawAim();
            UpdateSky(dt);
            flagT.position = Sp.U((float)T.Spawn[0] + 1.8f, (float)HeightAt(T.Spawn[0], T.Spawn[1]) + 2.9f, (float)T.Spawn[1] - 3.2f);
            flagT.rotation = Sp.GroupYaw(Mathf.Sin((float)clock * 1.7f) * 0.25f + 0.3f);
            foreach (var o in tviews)
            {
                if (o.got || !o.open) continue;
                o.spin.localRotation = Sp.GroupYaw((float)clock * 0.8f);
                o.glow.rotation = cam.transform.rotation;
                o.glow.position = o.go.transform.position;
            }
        }

        void UpdateSky(float dt)
        {
            float a = ((float)dayT - 0.25f) * Mathf.PI * 2;
            float elev = Mathf.Sin(a);
            Vector3 sunDir = new Vector3(Mathf.Cos(a) * 0.8f, elev, 0.5f).normalized;
            var mood = MoodAt(elev);
            float night = Mx.Clamp(-elev * 4, 0, 1);
            nightNow = night;
            skyMat.SetColor("_Top", mood.top.gamma); skyMat.SetColor("_Horizon", mood.hor.gamma); skyMat.SetColor("_Ground", mood.hor.gamma);
            skyMat.SetVector("_SunDir", Sp.U(sunDir)); skyMat.SetFloat("_Night", night);
            RenderSettings.fogColor = mood.hor.gamma;
            cam.backgroundColor = mood.hor.gamma;
            float caveF = (float)cave;
            float hk = mood.hemi * 0.75f * (1 - 0.72f * caveF);
            RenderSettings.ambientSkyColor = (mood.amb * hk).gamma;
            RenderSettings.ambientEquatorColor = (Color.Lerp(mood.amb, GroundCol, 0.5f) * hk).gamma;
            RenderSettings.ambientGroundColor = (GroundCol * hk).gamma;
            Vector3 lightDir = elev > -0.05f ? sunDir : -sunDir;
            sun.color = mood.light.gamma;
            sun.intensity = mood.li * 0.42f * (1 - 0.92f * caveF);
            sun.transform.rotation = Quaternion.LookRotation(-Sp.U(lightDir));
            envT -= dt;
            if (envT <= 0 && Gfx.Current != Gfx.Level.Low) { envT = Gfx.Current == Gfx.Level.Mid ? 6 : 3; probe.RenderProbe(); }
            // 夜はヘッドライト
            float lampOn = Mathf.Max(night, caveF);
            if (started && player != null)
            {
                headlamp.intensity = lampOn * 4.5f;
                headlamp.transform.position = Sp.U((float)player.x, (float)player.y + 1.98f, (float)player.z);
                double ax = aim != null ? aim.x : player.x + Math.Sin(player.yaw) * 6, az = aim != null ? aim.z : player.z + Math.Cos(player.yaw) * 6;
                headlamp.transform.LookAt(Sp.U((float)ax, (float)HeightAt(ax, az), (float)az));
            }
            else headlamp.intensity = 0;
            Mats.SetEmission(lanternMat, Mx.Hex(0xffb050), 0.3f + night * 3f);
            lantern.intensity = night * 6f;
            foreach (var m in lampMats) Mats.SetEmission(m.Key, m.Value, 0.45f + Mathf.Max(night, caveF) * 2.2f);
            foreach (var m in furnaceMats) Mats.SetEmission(m, Mx.Hex(0xff7a2a), 0.9f + Mathf.Sin((float)clock * 9) * 0.12f + Mathf.Sin((float)clock * 23) * 0.08f);
            lightT -= dt;
            if (lightT <= 0)
            {
                lightT = 0.25f;
                double fx = started ? player.x : camPos[0], fz = started ? player.z : camPos[2];
                var near = lightBlocks.Select(b => new { b, d = Hyp(b.ix + 0.5 - fx, b.iz + 0.5 - fz) }).Where(o => o.d < 45).OrderBy(o => o.d).ToList();
                for (int i = 0; i < blockLights.Count; i++)
                {
                    if (i < near.Count) { var b = near[i].b; blockLights[i].transform.position = Sp.U(b.ix + 0.5f, (float)b.Y + (Items.Blocks[b.t].solid ? 0.5f : 0.85f), b.iz + 0.5f); blockLightRef[i] = b; }
                    else blockLightRef[i] = null;
                }
            }
            for (int i = 0; i < blockLights.Count; i++)
            {
                var b = blockLightRef[i];
                if (b == null) { blockLights[i].intensity = 0; continue; }
                var def = Items.Blocks[b.t]; bool torch = def.item == "torch", warm = torch || def.item == "furnace";
                blockLights[i].color = warm ? Mx.Hex(0xffa850) : Mx.Hex(0x9fe8ff);
                float flick = torch ? 0.85f + Mathf.Sin((float)clock * 13 + b.ix) * 0.08f + Mathf.Sin((float)clock * 29 + b.iz) * 0.07f : 1;
                blockLights[i].intensity = (0.08f + Mathf.Max(night, caveF) * 0.7f) * (float)def.light * flick * 3f;
            }
            Color wc = new Color(Mathf.Lerp(0.08f, 0.17f, 1 - night), Mathf.Lerp(0.22f, 0.52f, 1 - night), Mathf.Lerp(0.3f, 0.6f, 1 - night)).gamma;
            waterMat.SetColor("_Color", new Color(wc.r, wc.g, wc.b, 0.82f));
            waterT.position = new Vector3(Mathf.Round(cam.transform.position.x / 10) * 10, (float)T.WATER, Mathf.Round(cam.transform.position.z / 10) * 10);
            post.blur = 0;
        }
        readonly Block[] blockLightRef = new Block[4];

        // ====================================================================
        // ミニマップの下絵(128×128 を base64 で送る)
        // ====================================================================
        void EmitMap()
        {
            const int N = 128;
            var px = new byte[N * N * 3];
            int st = T.N / N;
            for (int j = 0; j < N; j++)
                for (int i = 0; i < N; i++)
                {
                    int k = (j * st) * T.N + (i * st);
                    float hh = tr.h[k];
                    float r, g, b;
                    if (hh < T.WATER) { r = 60; g = 140; b = 170; }
                    else
                    {
                        int m = tr.Mat(k);
                        Color col = Mx.Hex(MatHex[m]);
                        int k1 = Math.Min(k + T.N + 1, T.N * T.N - 1);
                        float shade = Mathf.Clamp(1 + (tr.h[k] - tr.h[k1]) * 0.35f + (hh - 10) * 0.012f, 0.55f, 1.35f);
                        r = col.r * 255 * shade; g = col.g * 255 * shade; b = col.b * 255 * shade;
                    }
                    int o = (j * N + i) * 3;
                    px[o] = (byte)Mathf.Clamp(r, 0, 255); px[o + 1] = (byte)Mathf.Clamp(g, 0, 255); px[o + 2] = (byte)Mathf.Clamp(b, 0, 255);
                }
            Bridge.Emit("{\"t\":\"map\",\"n\":" + N + ",\"d\":\"" + Convert.ToBase64String(px) + "\"}");
        }
    }
}
