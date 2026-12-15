using System.Collections.Generic;
using UnityEngine;

namespace S29
{
    /// <summary>マテリアルとテクスチャを、コードから作る(シェーダーは Resources に置いたもの)。</summary>
    public static class Mats
    {
        static readonly Dictionary<string, Shader> shaders = new Dictionary<string, Shader>();
        static readonly Dictionary<string, Material> cache = new Dictionary<string, Material>();

        public static Shader Find(string resource, string shaderName)
        {
            Shader sh;
            if (shaders.TryGetValue(resource, out sh) && sh != null) return sh;
            sh = Resources.Load<Shader>(resource);
            if (sh == null) sh = Shader.Find(shaderName);
            if (sh == null)
            {
                Debug.LogError("[S29] shader not found: " + shaderName);
                sh = Shader.Find("Hidden/InternalErrorShader");
            }
            shaders[resource] = sh;
            return sh;
        }

        /// <summary>頂点カラーで塗る、ふつうの物。</summary>
        public static Material Lit(float gloss = 0.25f, float metal = 0f, Texture tex = null, string key = null)
        {
            string k = key ?? ("lit" + gloss + "_" + metal + "_" + (tex != null ? tex.name : ""));
            Material m;
            if (cache.TryGetValue(k, out m)) return m;
            m = new Material(Find("S29Lit", "S29/Lit"));
            m.SetFloat("_Glossiness", gloss);
            m.SetFloat("_Metallic", metal);
            if (tex != null) m.SetTexture("_MainTex", tex);
            m.name = k;
            cache[k] = m;
            return m;
        }

        /// <summary>自分で光る物(窓・ランプ・光のかけら)。強さはあとから変える。</summary>
        public static Material Emissive(Color baseColor, Color emission, float intensity, float gloss = 0.4f)
        {
            var m = new Material(Find("S29Lit", "S29/Lit"));
            m.SetColor("_Color", baseColor);
            m.SetFloat("_Glossiness", gloss);
            SetEmission(m, emission, intensity);
            return m;
        }

        public static void SetEmission(Material m, Color c, float intensity)
        {
            m.SetColor("_EmissionColor", c.linear * intensity);
        }

        public static Material Glow(Color c, Texture tex = null)
        {
            var m = new Material(Find("S29Glow", "S29/Glow"));
            m.SetColor("_Color", c);
            if (tex != null) m.SetTexture("_MainTex", tex);
            return m;
        }

        public static Material Soft(Color c, Texture tex = null)
        {
            var m = new Material(Find("S29Soft", "S29/Soft"));
            m.SetColor("_Color", c);
            if (tex != null) m.SetTexture("_MainTex", tex);
            return m;
        }

        public static Material Water(Color shallow, Color deep)
        {
            var m = new Material(Find("S29Water", "S29/Water"));
            m.SetColor("_Color", shallow);
            m.SetColor("_Deep", deep);
            return m;
        }

        public static Material Sky()
        {
            return new Material(Find("S29Sky", "S29/Sky"));
        }
    }

    /// <summary>コードで描くテクスチャ。</summary>
    public static class Tex
    {
        static Texture2D Make(int w, int h, string name, bool repeat = true)
        {
            var t = new Texture2D(w, h, TextureFormat.RGBA32, true, false);
            t.name = name;
            t.wrapMode = repeat ? TextureWrapMode.Repeat : TextureWrapMode.Clamp;
            t.filterMode = FilterMode.Trilinear;
            t.anisoLevel = 8;
            return t;
        }

        /// <summary>ざらざらしたノイズ(芝生・砂など)。</summary>
        public static Texture2D Noise(Color baseColor, float spread, uint seed, string name, int size = 128)
        {
            var t = Make(size, size, name);
            var px = new Color32[size * size];
            var r = new Lcg(seed);
            for (int i = 0; i < px.Length; i++)
            {
                float v = (r.Next() - 0.5f) * spread / 255f;
                var c = new Color(baseColor.r + v, baseColor.g + v * 1.1f, baseColor.b + v * 0.8f, 1f);
                px[i] = c;
            }
            // 少し大きなむらを重ねる
            for (int k = 0; k < size * 2; k++)
            {
                int cx = (int)(r.Next() * size), cy = (int)(r.Next() * size), rad = 2 + (int)(r.Next() * 6);
                float dv = (r.Next() - 0.5f) * spread / 255f * 0.8f;
                for (int y = -rad; y <= rad; y++)
                    for (int x = -rad; x <= rad; x++)
                    {
                        if (x * x + y * y > rad * rad) continue;
                        int ix = (cx + x + size) % size, iy = (cy + y + size) % size;
                        Color c = px[iy * size + ix];
                        c.r += dv; c.g += dv; c.b += dv;
                        px[iy * size + ix] = c;
                    }
            }
            t.SetPixels32(px);
            t.Apply(true);
            return t;
        }

        /// <summary>道路(アスファルト、両端の白線、中央の黄色い破線)。u が横、v が進む向き。</summary>
        public static Texture2D Asphalt()
        {
            const int S = 256;
            var t = Make(S, S, "asphalt");
            var px = new Color32[S * S];
            var r = new Lcg(7);
            for (int i = 0; i < px.Length; i++)
            {
                float v = 0.22f + r.Next() * 0.08f;
                px[i] = new Color(v, v, v + 0.02f, 1f);
            }
            for (int y = 0; y < S; y++)
                for (int x = 0; x < S; x++)
                {
                    if ((x >= 6 && x < 12) || (x >= S - 12 && x < S - 6)) px[y * S + x] = new Color(0.9f, 0.89f, 0.85f, 1f);
                    if (x >= S / 2 - 3 && x < S / 2 + 3 && y < 110) px[y * S + x] = new Color(0.95f, 0.76f, 0.3f, 1f);
                }
            t.SetPixels32(px);
            t.Apply(true);
            return t;
        }

        /// <summary>しま模様(縁石・壁)。</summary>
        public static Texture2D Stripes(Color a, Color b, int n, string name)
        {
            const int S = 64;
            var t = Make(S, S, name);
            var px = new Color32[S * S];
            for (int y = 0; y < S; y++)
                for (int x = 0; x < S; x++)
                    px[y * S + x] = ((y * n / S) % 2 == 0) ? a : b;
            t.SetPixels32(px);
            t.filterMode = FilterMode.Bilinear;
            t.Apply(true);
            return t;
        }

        /// <summary>まるいぼかし(けむり・光)。</summary>
        public static Texture2D Dot(string name = "dot", float power = 2f)
        {
            const int S = 64;
            var t = Make(S, S, name, false);
            var px = new Color32[S * S];
            for (int y = 0; y < S; y++)
                for (int x = 0; x < S; x++)
                {
                    float dx = (x + 0.5f) / S * 2 - 1, dy = (y + 0.5f) / S * 2 - 1;
                    float d = Mathf.Clamp01(1 - Mathf.Sqrt(dx * dx + dy * dy));
                    float a = Mathf.Pow(d, power);
                    px[y * S + x] = new Color(1, 1, 1, a);
                }
            t.SetPixels32(px);
            t.Apply(true);
            return t;
        }

        /// <summary>縦に色が変わる帯(光の筋など)。</summary>
        public static Texture2D Fade(string name = "fade")
        {
            const int S = 64;
            var t = Make(4, S, name, false);
            var px = new Color32[4 * S];
            for (int y = 0; y < S; y++)
                for (int x = 0; x < 4; x++)
                    px[y * 4 + x] = new Color(1, 1, 1, 1f - (float)y / (S - 1));
            t.SetPixels32(px);
            t.Apply(true);
            return t;
        }
    }

    /// <summary>メッシュを置く小道具。</summary>
    public static class Spawn
    {
        public static GameObject Mesh(string name, Mesh mesh, Material mat, Transform parent, bool cast = true, bool receive = true)
        {
            var go = new GameObject(name);
            if (parent != null) go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = cast ? UnityEngine.Rendering.ShadowCastingMode.On : UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = receive;
            return go;
        }

        public static GameObject Group(string name, Transform parent)
        {
            var go = new GameObject(name);
            if (parent != null) go.transform.SetParent(parent, false);
            return go;
        }
    }
}
