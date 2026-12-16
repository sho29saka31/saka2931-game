using System.Collections.Generic;
using UnityEngine;

namespace S29
{
    /// <summary>
    /// 角ばった(フラットシェーディングの)形をまとめて一つのメッシュにする道具。
    /// 座標はすべて Unity の向き(x 右、y 上、z 前)。M で位置・向き・大きさを変えてから足せる。
    /// 頂点カラーの a は「風でゆれる量の逆」(1 でゆれない、0 でいちばんゆれる)。
    /// </summary>
    public class MeshBuilder
    {
        readonly List<Vector3> vs = new List<Vector3>();
        readonly List<Vector3> ns = new List<Vector3>();
        readonly List<Color> cs = new List<Color>();
        readonly List<Vector2> us = new List<Vector2>();
        readonly List<int> ts = new List<int>();

        public Matrix4x4 M = Matrix4x4.identity;
        public Color color = Color.white;
        public int Count { get { return vs.Count; } }

        public void SetTRS(Vector3 pos, Quaternion rot, Vector3 scale) { M = Matrix4x4.TRS(pos, rot, scale); }
        public void ResetM() { M = Matrix4x4.identity; }

        /// <summary>そのままの頂点を足す(なめらかな面用)。返り値は頂点番号。</summary>
        public int V(Vector3 p, Vector3 n, Vector2 uv, Color c)
        {
            vs.Add(M.MultiplyPoint3x4(p));
            ns.Add(M.MultiplyVector(n).normalized);
            us.Add(uv);
            cs.Add(c);
            return vs.Count - 1;
        }

        /// <summary>三角形を足す。Cross(b-a, c-a) の向きが表になる。</summary>
        public void Index(int a, int b, int c) { ts.Add(a); ts.Add(b); ts.Add(c); }

        /// <summary>平らな三角形。表の向き(face)を渡すと、そちらを向くように並べ直す。</summary>
        public void Tri(Vector3 a, Vector3 b, Vector3 c, Vector2 ua, Vector2 ub, Vector2 uc, Vector3? face = null)
        {
            Vector3 wa = M.MultiplyPoint3x4(a), wb = M.MultiplyPoint3x4(b), wc = M.MultiplyPoint3x4(c);
            Vector3 n = Vector3.Cross(wb - wa, wc - wa);
            if (face.HasValue)
            {
                Vector3 f = M.MultiplyVector(face.Value);
                if (Vector3.Dot(n, f) < 0) { var t = wb; wb = wc; wc = t; var tu = ub; ub = uc; uc = tu; n = -n; }
            }
            if (n.sqrMagnitude < 1e-12f) return;
            n.Normalize();
            int i = vs.Count;
            vs.Add(wa); vs.Add(wb); vs.Add(wc);
            ns.Add(n); ns.Add(n); ns.Add(n);
            us.Add(ua); us.Add(ub); us.Add(uc);
            cs.Add(color); cs.Add(color); cs.Add(color);
            // Unity では、Cross(b-a, c-a) の向きから見て (a, b, c) が表になる
            ts.Add(i); ts.Add(i + 1); ts.Add(i + 2);
        }

        public void Tri(Vector3 a, Vector3 b, Vector3 c, Vector3? face = null)
        {
            Tri(a, b, c, Vector2.zero, Vector2.right, Vector2.up, face);
        }

        /// <summary>四角形(a→b→c→d の順にまわる)。</summary>
        public void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector3? face = null)
        {
            Tri(a, b, c, new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), face);
            Tri(a, c, d, new Vector2(0, 0), new Vector2(1, 1), new Vector2(0, 1), face);
        }

        /// <summary>中心 c、大きさ s の箱。</summary>
        public void Box(Vector3 c, Vector3 s)
        {
            Vector3 h = s * 0.5f;
            Vector3[] p =
            {
                c + new Vector3(-h.x, -h.y, -h.z), c + new Vector3(h.x, -h.y, -h.z), c + new Vector3(h.x, h.y, -h.z), c + new Vector3(-h.x, h.y, -h.z),
                c + new Vector3(-h.x, -h.y, h.z), c + new Vector3(h.x, -h.y, h.z), c + new Vector3(h.x, h.y, h.z), c + new Vector3(-h.x, h.y, h.z),
            };
            Quad(p[0], p[1], p[2], p[3], Vector3.back);
            Quad(p[5], p[4], p[7], p[6], Vector3.forward);
            Quad(p[4], p[0], p[3], p[7], Vector3.left);
            Quad(p[1], p[5], p[6], p[2], Vector3.right);
            Quad(p[3], p[2], p[6], p[7], Vector3.up);
            Quad(p[4], p[5], p[1], p[0], Vector3.down);
        }

        /// <summary>回した箱。</summary>
        public void Box(Vector3 c, Vector3 s, Quaternion rot)
        {
            var keep = M;
            M = keep * Matrix4x4.TRS(c, rot, Vector3.one);
            Box(Vector3.zero, s);
            M = keep;
        }

        /// <summary>y 方向に立つ円柱・円すい台。base は底の中心。smooth で側面をなめらかに。</summary>
        public void Cylinder(Vector3 bottom, float rBottom, float rTop, float height, int seg, bool caps = true, bool smooth = false)
        {
            for (int i = 0; i < seg; i++)
            {
                float a0 = i * Mathf.PI * 2 / seg, a1 = (i + 1) * Mathf.PI * 2 / seg;
                Vector3 d0 = new Vector3(Mathf.Cos(a0), 0, Mathf.Sin(a0)), d1 = new Vector3(Mathf.Cos(a1), 0, Mathf.Sin(a1));
                Vector3 b0 = bottom + d0 * rBottom, b1 = bottom + d1 * rBottom;
                Vector3 t0 = bottom + Vector3.up * height + d0 * rTop, t1 = bottom + Vector3.up * height + d1 * rTop;
                Vector3 mid = (d0 + d1) * 0.5f;
                if (smooth)
                {
                    float slope = (rBottom - rTop) / Mathf.Max(0.001f, height);
                    Vector3 n0 = (d0 + Vector3.up * slope).normalized, n1 = (d1 + Vector3.up * slope).normalized;
                    int ib0 = V(b0, n0, new Vector2((float)i / seg, 0), color), ib1 = V(b1, n1, new Vector2((float)(i + 1) / seg, 0), color);
                    int it0 = V(t0, n0, new Vector2((float)i / seg, 1), color), it1 = V(t1, n1, new Vector2((float)(i + 1) / seg, 1), color);
                    // 外向きが表になるよう並べる(Cross(b-a, c-a) が外を向く順)
                    Index(ib0, it1, ib1); Index(ib0, it0, it1);
                }
                else
                {
                    if (rTop > 0.0001f) Quad(b0, b1, t1, t0, mid);
                    else Tri(b0, b1, t0, mid + Vector3.up * 0.3f);
                }
                if (caps)
                {
                    Tri(bottom, b0, b1, Vector3.down);
                    if (rTop > 0.0001f) Tri(bottom + Vector3.up * height, t0, t1, Vector3.up);
                }
            }
        }

        /// <summary>x 方向に寝た円柱(タイヤ)。</summary>
        public void CylinderX(Vector3 center, float r, float width, int seg)
        {
            var keep = M;
            M = keep * Matrix4x4.TRS(center, Quaternion.Euler(0, 0, 90), Vector3.one);
            Cylinder(new Vector3(0, -width * 0.5f, 0), r, r, width, seg, true, true);
            M = keep;
        }

        /// <summary>角ばった球(正二十面体、detail で細かく)。scale で楕円に。</summary>
        public void Ico(Vector3 c, float r, Vector3 scale, int detail = 0, float jitter = 0f, uint seed = 1)
        {
            var verts = new List<Vector3>(IcoV);
            var faces = new List<int>(IcoF);
            for (int d = 0; d < detail; d++)
            {
                var nf = new List<int>();
                var cache = new Dictionary<long, int>();
                for (int i = 0; i < faces.Count; i += 3)
                {
                    int a = faces[i], b = faces[i + 1], cc = faces[i + 2];
                    int ab = Mid(verts, cache, a, b), bc = Mid(verts, cache, b, cc), ca = Mid(verts, cache, cc, a);
                    nf.AddRange(new[] { a, ab, ca, b, bc, ab, cc, ca, bc, ab, bc, ca });
                }
                faces = nf;
            }
            var rng = new Lcg(seed);
            var pts = new Vector3[verts.Count];
            for (int i = 0; i < verts.Count; i++)
            {
                float j = jitter > 0 ? 1 + (rng.Next() - 0.5f) * 2 * jitter : 1;
                Vector3 v = verts[i].normalized * r * j;
                pts[i] = c + Vector3.Scale(v, scale);
            }
            for (int i = 0; i < faces.Count; i += 3)
            {
                Vector3 a = pts[faces[i]], b = pts[faces[i + 1]], cc = pts[faces[i + 2]];
                Tri(a, b, cc, (a + b + cc) / 3 - c);
            }
        }

        static int Mid(List<Vector3> verts, Dictionary<long, int> cache, int a, int b)
        {
            long key = a < b ? ((long)a << 32) | (uint)b : ((long)b << 32) | (uint)a;
            int idx;
            if (cache.TryGetValue(key, out idx)) return idx;
            verts.Add(((verts[a] + verts[b]) * 0.5f).normalized);
            idx = verts.Count - 1;
            cache[key] = idx;
            return idx;
        }

        static readonly float T = (1f + Mathf.Sqrt(5f)) / 2f;
        static readonly Vector3[] IcoV =
        {
            new Vector3(-1, T, 0), new Vector3(1, T, 0), new Vector3(-1, -T, 0), new Vector3(1, -T, 0),
            new Vector3(0, -1, T), new Vector3(0, 1, T), new Vector3(0, -1, -T), new Vector3(0, 1, -T),
            new Vector3(T, 0, -1), new Vector3(T, 0, 1), new Vector3(-T, 0, -1), new Vector3(-T, 0, 1),
        };
        static readonly int[] IcoF =
        {
            0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
            3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
        };

        /// <summary>メッシュにする。色は Linear の色空間に合わせて変換する。</summary>
        public Mesh Build(string name = "mesh", bool convertColors = true)
        {
            var m = new Mesh { name = name };
            if (vs.Count > 65000) m.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            m.SetVertices(vs);
            m.SetNormals(ns);
            m.SetUVs(0, us);
            if (convertColors && QualitySettings.activeColorSpace == ColorSpace.Linear)
            {
                var lin = new List<Color>(cs.Count);
                for (int i = 0; i < cs.Count; i++) { var c = cs[i]; var l = c.linear; l.a = c.a; lin.Add(l); }
                m.SetColors(lin);
            }
            else m.SetColors(cs);
            m.SetTriangles(ts, 0, true);
            m.RecalculateBounds();
            return m;
        }

        public void Clear() { vs.Clear(); ns.Clear(); cs.Clear(); us.Clear(); ts.Clear(); M = Matrix4x4.identity; color = Color.white; }
    }
}
