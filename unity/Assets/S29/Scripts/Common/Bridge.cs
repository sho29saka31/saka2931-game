using System;
using System.Globalization;
using System.Runtime.InteropServices;
using UnityEngine;

namespace S29
{
    /// <summary>
    /// ページ(JavaScript)とゲームのあいだの窓口。
    /// ページ → ゲーム: unityInstance.SendMessage("Bridge", "Cmd", "名前|値|値...")
    /// ゲーム → ページ: Emit(JSON) → Plugins/WebGL/S29Bridge.jslib → window.__s29unity(JSON)
    /// </summary>
    public class Bridge : MonoBehaviour
    {
        public static Bridge Instance { get; private set; }

        /// <summary>命令を受け取ったとき(1つ目が命令の名前、残りが値)。</summary>
        public static event Action<string[]> OnCommand;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")]
        private static extern void S29Emit(string json);
#endif

        /// <summary>エディタで再生したとき(ページが無いとき)に、自分で始めるまでの時間。</summary>
        public float editorAutoInit = 0.3f;
        float sinceStart;
        bool gotCommand;

        void Awake()
        {
            Instance = this;
            gameObject.name = "Bridge";
#if UNITY_WEBGL && !UNITY_EDITOR
            // キーボードはページ側で読み、まとめて渡す(ページの入力欄やスクロールを邪魔しない)
            WebGLInput.captureAllKeyboardInput = false;
#endif
            Application.targetFrameRate = -1;
            QualitySettings.vSyncCount = 0;
        }

        void Start()
        {
            Emit("{\"t\":\"boot\"}");
        }

        int frames;
        float fpsAcc;

        void Update()
        {
            // 速さ(fps)を 1.5 秒ごとにページへ知らせる。ページは「自動」画質の上げ下げに使う
            if (gotCommand)
            {
                float dt = Time.unscaledDeltaTime;
                if (dt > 0.25f) { frames = 0; fpsAcc = 0; }
                else
                {
                    frames++; fpsAcc += dt;
                    if (fpsAcc >= 1.5f)
                    {
                        Emit("{\"t\":\"fps\",\"fps\":" + Mathf.RoundToInt(frames / fpsAcc) + "}");
                        frames = 0; fpsAcc = 0;
                    }
                }
            }

            // ページが無いとき(エディタでの再生や、Unity の「Build And Run」)は、自分で「高」画質で始める
            if (!gotCommand)
            {
                sinceStart += Time.unscaledDeltaTime;
#if UNITY_WEBGL && !UNITY_EDITOR
                float wait = 4f;
#else
                float wait = editorAutoInit;
#endif
                if (sinceStart > wait)
                {
                    gotCommand = true;
                    Cmd("init|high|0|1");
                }
            }
        }

        /// <summary>ページから呼ばれる(SendMessage)。名前で呼ばれるので、コードの削減で消されないようにする。</summary>
        [UnityEngine.Scripting.Preserve]
        public void Cmd(string s)
        {
            gotCommand = true;
            if (string.IsNullOrEmpty(s)) return;
            var parts = s.Split('|');
            try
            {
                if (OnCommand != null) OnCommand(parts);
            }
            catch (Exception e)
            {
                Debug.LogException(e);
            }
        }

        public static void Emit(string json)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            S29Emit(json);
#else
            if (json.StartsWith("{\"t\":\"hud\"")) return; // エディタでは細かい状態は出さない
            Debug.Log("[S29] " + json);
#endif
        }

        void OnDestroy()
        {
            if (Instance == this) Instance = null;
            OnCommand = null;
        }

        // ---- 値の読み取り ----
        public static float F(string[] p, int i, float def = 0f)
        {
            if (p == null || i >= p.Length) return def;
            float v;
            return float.TryParse(p[i], NumberStyles.Float, CultureInfo.InvariantCulture, out v) ? v : def;
        }

        public static bool B(string[] p, int i)
        {
            return p != null && i < p.Length && p[i] == "1";
        }

        public static string S(string[] p, int i, string def = "")
        {
            return p != null && i < p.Length ? p[i] : def;
        }
    }
}
