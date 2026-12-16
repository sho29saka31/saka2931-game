using UnityEngine;
using UnityEngine.Rendering;

namespace S29
{
    /// <summary>
    /// 画質(低・中・高・最高)。サイトの app/components/gfx.ts の PRESETS と同じ考え方。
    /// 解像度(devicePixelRatio)と「自動」の上げ下げはページ側で決め、ここでは影・ぼかし・量を切り替える。
    /// </summary>
    public static class Gfx
    {
        public enum Level { Low = 0, Mid = 1, High = 2, Ultra = 3 }

        public static Level Current = Level.High;
        /// <summary>読み込んだときの画質。木や草の量はこれで決める(途中では変えない)。</summary>
        public static Level Initial = Level.High;

        public static Level Parse(string s)
        {
            switch (s)
            {
                case "low": return Level.Low;
                case "mid": return Level.Mid;
                case "ultra": return Level.Ultra;
                default: return Level.High;
            }
        }

        public static float Density(Level l)
        {
            switch (l)
            {
                case Level.Low: return 0.5f;
                case Level.Mid: return 1f;
                case Level.Ultra: return 2.4f;
                default: return 1.6f;
            }
        }

        public static int ShadowSize(Level l)
        {
            switch (l)
            {
                case Level.Low: return 0;
                case Level.Mid: return 1024;
                case Level.Ultra: return 4096;
                default: return 2048;
            }
        }

        public static bool Post(Level l) { return l != Level.Low; }

        /// <summary>画質を当てはめる。sun は影を落とすライト、shadowDistance は影を描く距離。</summary>
        public static void Apply(Level l, Light sun, float shadowDistance)
        {
            Current = l;
            int size = ShadowSize(l);
            if (sun != null)
            {
                sun.shadows = size > 0 ? LightShadows.Soft : LightShadows.None;
                sun.shadowResolution = size >= 4096 ? LightShadowResolution.VeryHigh : size >= 2048 ? LightShadowResolution.High : LightShadowResolution.Medium;
                sun.shadowCustomResolution = size;
            }
            QualitySettings.shadows = size > 0 ? ShadowQuality.All : ShadowQuality.Disable;
            QualitySettings.shadowResolution = size >= 4096 ? ShadowResolution.VeryHigh : size >= 2048 ? ShadowResolution.High : ShadowResolution.Medium;
            QualitySettings.shadowDistance = shadowDistance;
            QualitySettings.shadowCascades = l >= Level.High ? 2 : 1;
            QualitySettings.shadowProjection = ShadowProjection.StableFit;
            QualitySettings.anisotropicFiltering = l == Level.Low ? AnisotropicFiltering.Disable : AnisotropicFiltering.ForceEnable;
            QualitySettings.antiAliasing = l == Level.Low ? 0 : l == Level.Mid ? 2 : l == Level.High ? 4 : 8;
            QualitySettings.softParticles = false;
            QualitySettings.lodBias = l == Level.Low ? 0.6f : l == Level.Mid ? 1f : 1.6f;
            var post = Object.FindObjectOfType<PostFx>();
            if (post != null) post.enabled = Post(l);
            var cam = Camera.main;
            if (cam != null) cam.allowHDR = Post(l);
        }
    }

    /// <summary>
    /// 画面全体の仕上げ: 明るいところのにじみ(ブルーム)、ACES のトーンマップ、四隅を暗く、速いときの放射状のぼかし。
    /// Built-in のパイプラインの OnRenderImage を使う(WebGL でも動く)。
    /// </summary>
    [RequireComponent(typeof(Camera))]
    public class PostFx : MonoBehaviour
    {
        public float bloomStrength = 0.5f;
        public float bloomThreshold = 0.9f;
        public float vignette = 0.4f;
        public float exposure = 1f;
        /// <summary>0〜1.3 ほど。ゲームが毎フレーム入れる。</summary>
        public float blur;

        Material mat;
        const int Levels = 5;
        readonly RenderTexture[] down = new RenderTexture[Levels];

        void OnEnable()
        {
            if (mat == null)
            {
                var sh = Mats.Find("S29Post", "Hidden/S29/Post");
                if (sh == null || !sh.isSupported) { enabled = false; return; }
                mat = new Material(sh) { hideFlags = HideFlags.HideAndDontSave };
            }
        }

        void OnRenderImage(RenderTexture src, RenderTexture dst)
        {
            if (mat == null) { Graphics.Blit(src, dst); return; }
            mat.SetFloat("_Threshold", bloomThreshold);
            mat.SetFloat("_Strength", bloomStrength);
            mat.SetFloat("_Vignette", vignette);
            mat.SetFloat("_Blur", blur);
            mat.SetFloat("_Exposure", exposure);

            var fmt = src.format;
            int w = src.width / 2, h = src.height / 2;
            RenderTexture prev = src;
            int n = 0;
            for (int i = 0; i < Levels; i++)
            {
                if (w < 4 || h < 4) break;
                down[i] = RenderTexture.GetTemporary(w, h, 0, fmt);
                down[i].filterMode = FilterMode.Bilinear;
                Graphics.Blit(prev, down[i], mat, i == 0 ? 0 : 1);
                prev = down[i];
                w /= 2; h /= 2; n++;
            }
            // 小さいものから順に足し戻す
            for (int i = n - 1; i > 0; i--) Graphics.Blit(down[i], down[i - 1], mat, 2);
            if (n > 0) mat.SetTexture("_BloomTex", down[0]);
            else mat.SetTexture("_BloomTex", Texture2D.blackTexture);
            Graphics.Blit(src, dst, mat, 3);
            for (int i = 0; i < n; i++) { RenderTexture.ReleaseTemporary(down[i]); down[i] = null; }
        }

        void OnDestroy() { if (mat != null) Destroy(mat); }
    }
}
