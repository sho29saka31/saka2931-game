using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using Unity.VectorGraphics;
using UnityEngine;

namespace S29.Escape
{
    /// <summary>
    /// 脱出ゲームの絵を描く。ゲームのしくみ(アイテムや謎)はページの TypeScript にあり、
    /// ページが「いまの場面」の SVG を作って送ってくる。ここではその SVG を読み、GPU で描く。
    /// ページ → Unity: svg|(base64 の SVG)   ・  init|画質|音
    /// Unity → ページ: {"t":"ready"} / {"t":"drawn","ms":…,"tris":…}
    /// </summary>
    public class EscapeGame : MonoBehaviour
    {
        // 脱出ゲームの絵はすべて viewBox 0 0 400 300 で描かれている
        const float W = 400f, H = 300f;

        Camera cam;
        // 場面を切り替えるときは、新しい絵を古い絵の上に重ねてなめらかに出す
        class Layer { public Mesh mesh; public Material mat; public GameObject go; }
        Layer front, back;
        float fade = 1f;
        bool built;
        const float FadeTime = 0.22f;

        void OnEnable() { Bridge.OnCommand += OnCmd; }
        void OnDisable() { Bridge.OnCommand -= OnCmd; }

        // 絵はガンマ値のまま専用のテクスチャに描き(MSAA つき)、最後に画面へ出す
        Camera sceneCam, screenCam;
        RenderTexture rt;
        Material blit;
        Transform quad;
        int rtW, rtH;
        const int SceneLayer = 8, BlitLayer = 9;
        bool msaa = true;

        void Build()
        {
            var camGo = Camera.main != null ? Camera.main.gameObject : new GameObject("Main Camera");
            sceneCam = camGo.GetComponent<Camera>();
            sceneCam.orthographic = true;
            sceneCam.orthographicSize = H / 2;
            sceneCam.clearFlags = CameraClearFlags.SolidColor;
            sceneCam.backgroundColor = new Color(0.04f, 0.04f, 0.05f);
            sceneCam.transform.position = new Vector3(0, 0, -10);
            sceneCam.transform.rotation = Quaternion.identity;
            sceneCam.cullingMask = 1 << SceneLayer;
            sceneCam.depth = -2;
            sceneCam.allowMSAA = false;
            RenderSettings.fog = false;
            QualitySettings.antiAliasing = 0;

            var sg = new GameObject("ScreenCamera");
            screenCam = sg.AddComponent<Camera>();
            screenCam.orthographic = true;
            screenCam.orthographicSize = 1;
            screenCam.clearFlags = CameraClearFlags.SolidColor;
            screenCam.backgroundColor = Color.black;
            screenCam.cullingMask = 1 << BlitLayer;
            screenCam.depth = -1;
            screenCam.allowMSAA = false;
            sg.transform.position = new Vector3(100, 0, -10);

            blit = new Material(Shader.Find("S29/VectorBlit"));
            var q = GameObject.CreatePrimitive(PrimitiveType.Quad);
            Destroy(q.GetComponent<Collider>());
            q.layer = BlitLayer;
            q.GetComponent<MeshRenderer>().sharedMaterial = blit;
            quad = q.transform;
            quad.position = new Vector3(100, 0, 0);

            front = MakeLayer("front", 3000);
            back = MakeLayer("back", 3001);
            front.go.SetActive(false); back.go.SetActive(false);
            Resize();
        }

        // 画面(canvas)の大きさに合わせて、絵を描くテクスチャを作り直す
        void Resize()
        {
            int w = Mathf.Max(16, Screen.width), h = Mathf.Max(16, Screen.height);
            if (rt != null && w == rtW && h == rtH) return;
            rtW = w; rtH = h;
            if (rt != null) { sceneCam.targetTexture = null; rt.Release(); Destroy(rt); }
            rt = new RenderTexture(w, h, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear)
            {
                antiAliasing = msaa ? 4 : 1, filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp, useMipMap = false,
            };
            rt.Create();
            dirty = 3;
            sceneCam.targetTexture = rt;
            sceneCam.aspect = (float)W / H;
            blit.mainTexture = rt;
            // 絵は 4:3。画面の縦横比に関係なく、4:3 の絵を画面いっぱいに出す(ページ側の枠が 4:3)
            screenCam.aspect = (float)w / h;
            quad.localScale = new Vector3(2f * w / h, 2f, 1f);
        }

        Layer MakeLayer(string name, int queue)
        {
            var l = new Layer();
            l.go = new GameObject(name) { layer = SceneLayer };
            l.mesh = new Mesh { name = name, indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            l.go.AddComponent<MeshFilter>().sharedMesh = l.mesh;
            l.mat = new Material(Shader.Find("S29/VectorColor")) { renderQueue = queue };
            l.go.AddComponent<MeshRenderer>().sharedMaterial = l.mat;
            return l;
        }

        // 絵が変わらない間は、絵を描くカメラを止める(画面に出すカメラだけが動く)。GPU と電池を使わない
        int dirty;

        void Update()
        {
            if (!built) return;
            Resize();
            bool fading = back != null && back.go.activeSelf;
            sceneCam.enabled = fading || dirty > 0;
            if (dirty > 0) dirty--;
            if (!fading) return;
            fade += Time.unscaledDeltaTime / FadeTime;
            if (fade >= 1f)
            {
                // 新しい絵が出そろったので、前と後ろを入れ替える
                var t = front; front = back; back = t;
                front.mat.renderQueue = 3000; back.mat.renderQueue = 3001;
                front.mat.SetFloat("_Fade", 1f);
                back.go.SetActive(false);
                dirty = 3;
            }
            else back.mat.SetFloat("_Fade", fade * fade * (3 - 2 * fade));
        }

        void OnCmd(string[] a)
        {
            switch (a[0])
            {
                case "init":
                    if (!built)
                    {
                        // 画質が低いときは、縁をなめらかにする処理(MSAA)をしない
                        msaa = Gfx.Parse(Bridge.S(a, 1, "high")) != Gfx.Level.Low;
                        Build();
                        built = true;
                        Bridge.Emit("{\"t\":\"ready\"}");
                    }
                    break;
                case "svg":
                    if (built && a.Length > 1) Show(Encoding.UTF8.GetString(Convert.FromBase64String(a[1])));
                    break;
            }
        }

        // ------------------------------------------------------------------
        // SVG → メッシュ
        // ------------------------------------------------------------------
        static readonly VectorUtils.TessellationOptions Tess = new VectorUtils.TessellationOptions
        {
            StepDistance = 2.0f, MaxCordDeviation = 0.25f, MaxTanAngleDeviation = 0.1f, SamplingStepSize = 0.01f,
        };

        void Show(string svg)
        {
            float t0 = Time.realtimeSinceStartup;
            var verts = new List<Vector3>();
            var cols = new List<Color>();
            var idx = new List<int>();
            try
            {
                var info = SVGParser.ImportSVG(new StringReader(svg));
                var geoms = VectorUtils.TessellateScene(info.Scene, Tess, info.NodeOpacity);
                foreach (var g in geoms)
                {
                    if (g.Vertices == null || g.Indices == null || g.Indices.Length == 0) continue;
                    var grad = g.Fill as GradientFill;
                    var pos = new List<Vector2>(g.Vertices);
                    var tri = new List<int>(g.Indices.Length);
                    foreach (var ix in g.Indices) tri.Add(ix);
                    var col = new List<Color>(pos.Count);
                    if (grad == null)
                    {
                        for (int i = 0; i < pos.Count; i++) col.Add(g.Color);
                    }
                    else
                    {
                        // 勾配は頂点ごとに色を決めて、三角形の中は補間する。放射状はなめらかに見えるよう、三角形を細かく分ける
                        var mn = new Vector2(float.MaxValue, float.MaxValue); var mx = new Vector2(float.MinValue, float.MinValue);
                        foreach (var v in g.Vertices) { mn = Vector2.Min(mn, v); mx = Vector2.Max(mx, v); }
                        var size = new Vector2(Mathf.Max(1e-4f, mx.x - mn.x), Mathf.Max(1e-4f, mx.y - mn.y));
                        // 細かく分けた三角形のつなぎ目には隙間ができるので、不透明な勾配は分ける前の三角形を下に敷いておく
                        bool opaque = true;
                        foreach (var stop in grad.Stops) if (stop.Color.a < 0.99f) opaque = false;
                        if (opaque)
                        {
                            for (int i = 0; i < pos.Count; i++)
                            {
                                var n0 = new Vector2((pos[i].x - mn.x) / size.x, (pos[i].y - mn.y) / size.y);
                                var q = g.WorldTransform * pos[i];
                                verts.Add(new Vector3(q.x - W / 2, H / 2 - q.y, 0));
                                cols.Add(GradientColor(grad, g.FillTransform * n0));
                            }
                            int ub = verts.Count - pos.Count;
                            for (int i = 0; i + 2 < tri.Count; i += 3) { idx.Add(ub + tri[i]); idx.Add(ub + tri[i + 2]); idx.Add(ub + tri[i + 1]); }
                        }
                        Subdivide(pos, tri, grad.Type == GradientFillType.Radial ? 10f : 40f);
                        for (int i = 0; i < pos.Count; i++)
                        {
                            var n = new Vector2((pos[i].x - mn.x) / size.x, (pos[i].y - mn.y) / size.y);
                            col.Add(GradientColor(grad, g.FillTransform * n));
                        }
                    }
                    int b0 = verts.Count;
                    for (int i = 0; i < pos.Count; i++)
                    {
                        var p = g.WorldTransform * pos[i];
                        verts.Add(new Vector3(p.x - W / 2, H / 2 - p.y, 0));
                        cols.Add(col[i]);
                    }
                    // y を反転したので、三角形の向きを逆にして残す
                    for (int i = 0; i + 2 < tri.Count; i += 3) { idx.Add(b0 + tri[i]); idx.Add(b0 + tri[i + 2]); idx.Add(b0 + tri[i + 1]); }
                }
            }
            catch (Exception e) { Debug.LogError("[S29] svg: " + e.Message); }
            // 最初の絵と、前の絵がまだ出ていないときはすぐに出す。それ以外は重ねてなめらかに出す
            bool first = !front.go.activeSelf;
            var l = first ? front : back;
            l.mesh.Clear();
            l.mesh.SetVertices(verts);
            l.mesh.SetColors(cols);
            l.mesh.SetTriangles(idx, 0);
            l.mesh.bounds = new Bounds(Vector3.zero, new Vector3(W * 2, H * 2, 20));
            l.mat.SetFloat("_Fade", first ? 1f : 0f);
            l.go.SetActive(true);
            dirty = 3;
            if (!first) fade = 0f;
            Bridge.Emit("{\"t\":\"drawn\",\"ms\":" + ((Time.realtimeSinceStartup - t0) * 1000f).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + ",\"tris\":" + idx.Count / 3 + "}");
        }

        // 勾配の位置(0〜1)から色を決める。uv は FillTransform を通した、図形の外接矩形で正規化した座標
        static Color GradientColor(GradientFill gf, Vector2 uv)
        {
            float t = gf.Type == GradientFillType.Radial ? (uv - new Vector2(0.5f, 0.5f)).magnitude * 2f : uv.x;
            t = Mathf.Clamp01(t);
            var st = gf.Stops;
            if (st == null || st.Length == 0) return Color.white;
            if (t <= st[0].StopPercentage) return st[0].Color;
            for (int i = 1; i < st.Length; i++)
            {
                if (t <= st[i].StopPercentage)
                {
                    float k = (t - st[i - 1].StopPercentage) / Mathf.Max(1e-5f, st[i].StopPercentage - st[i - 1].StopPercentage);
                    return Color.Lerp(st[i - 1].Color, st[i].Color, k);
                }
            }
            return st[st.Length - 1].Color;
        }

        // 三角形の最も長い辺が maxEdge より長ければ、4つに分ける(頂点は共有しない)
        static void Subdivide(List<Vector2> pos, List<int> tri, float maxEdge)
        {
            var np = new List<Vector2>(); var nt = new List<int>();
            for (int i = 0; i + 2 < tri.Count; i += 3) Split(pos[tri[i]], pos[tri[i + 1]], pos[tri[i + 2]], maxEdge, 0, np, nt);
            pos.Clear(); pos.AddRange(np); tri.Clear(); tri.AddRange(nt);
        }
        static void Split(Vector2 a, Vector2 b, Vector2 c, float maxEdge, int depth, List<Vector2> np, List<int> nt)
        {
            float m = Mathf.Max((a - b).magnitude, Mathf.Max((b - c).magnitude, (c - a).magnitude));
            if (m <= maxEdge || depth >= 6)
            {
                int k = np.Count; np.Add(a); np.Add(b); np.Add(c); nt.Add(k); nt.Add(k + 1); nt.Add(k + 2);
                return;
            }
            var ab = (a + b) * 0.5f; var bc = (b + c) * 0.5f; var ca = (c + a) * 0.5f;
            Split(a, ab, ca, maxEdge, depth + 1, np, nt); Split(ab, b, bc, maxEdge, depth + 1, np, nt);
            Split(ca, bc, c, maxEdge, depth + 1, np, nt); Split(ab, bc, ca, maxEdge, depth + 1, np, nt);
        }
    }
}
