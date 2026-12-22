using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

namespace S29
{
    /// <summary>
    /// 場面(シーン)とビルド設定をコードから作り、WebGL でビルドする。
    /// メニュー「S29 > WebGL でビルド(2つとも)」か、コマンドラインから:
    ///   Unity -batchmode -quit -projectPath unity -buildTarget WebGL -executeMethod S29.BuildScript.BuildAllWebGL
    /// 出力は unity/Builds/WebGL/circuit と unity/Builds/WebGL/island。
    /// そのあとサイト側で `npm run unity:sync` を実行すると public/unity/ へ写される。
    /// </summary>
    public static class BuildScript
    {
        const string SceneDir = "Assets/S29/Scenes";
        static readonly string[] Games = { "circuit", "island", "sands", "escape" };

        [MenuItem("S29/場面を作り直す")]
        public static void MakeScenes()
        {
            Directory.CreateDirectory(SceneDir);
            MakeScene("circuit");
            MakeScene("island");
            MakeScene("sands");
            MakeScene("escape");
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
        }

        static string ScenePath(string game) { return SceneDir + "/" + (game == "circuit" ? "Circuit" : game == "island" ? "Island" : game == "escape" ? "Escape" : "Sands") + ".unity"; }

        static void MakeScene(string game)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            var cam = camGo.AddComponent<Camera>();
            cam.clearFlags = CameraClearFlags.Skybox;
            camGo.AddComponent<AudioListener>();
            camGo.transform.position = new Vector3(0, 60, -200);

            var go = new GameObject("Bridge");
            go.AddComponent<Bridge>();
            if (game == "circuit") go.AddComponent<Circuit.CircuitGame>();
            else if (game == "island") go.AddComponent<Island.IslandGame>();
            else if (game == "escape") go.AddComponent<Escape.EscapeGame>();
            else go.AddComponent<Sands.SandsGame>();

            // 霧の使い方を場面に残しておく(使わない霧のシェーダーがビルドで省かれないように)
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.ambientMode = AmbientMode.Trilight;

            EditorSceneManager.SaveScene(scene, ScenePath(game));
        }

        /// <summary>WebGL 向けの設定(Brotli 圧縮・Linear 色空間・コード削減など)。</summary>
        public static void ApplySettings()
        {
            PlayerSettings.companyName = "saka2931";
            PlayerSettings.productName = "S29";
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.runInBackground = true;
            PlayerSettings.stripEngineCode = true;
            PlayerSettings.SetManagedStrippingLevel(NamedBuildTarget.WebGL, ManagedStrippingLevel.High);
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, new[] { GraphicsDeviceType.OpenGLES3 });

            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Brotli;
            // サイト(Cloudflare Workers)が Content-Encoding: br を付けて返すので、ブラウザ側で解かせない
            PlayerSettings.WebGL.decompressionFallback = false;
            // ファイル名に中身のハッシュを入れる(長くキャッシュできる)
            PlayerSettings.WebGL.nameFilesAsHashes = true;
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.ExplicitlyThrownExceptionsOnly;
#if UNITY_2022_2_OR_NEWER
            PlayerSettings.WebGL.powerPreference = WebGLPowerPreference.HighPerformance;
#endif

            // 霧のシェーダーを省かない
            var assets = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset");
            if (assets != null && assets.Length > 0)
            {
                var so = new SerializedObject(assets[0]);
                SetInt(so, "m_FogStripping", 1);
                SetBool(so, "m_FogKeepLinear", true);
                SetBool(so, "m_FogKeepExp", false);
                SetBool(so, "m_FogKeepExp2", false);
                so.ApplyModifiedPropertiesWithoutUndo();
            }
            AssetDatabase.SaveAssets();
        }

        static void SetInt(SerializedObject so, string name, int v) { var p = so.FindProperty(name); if (p != null) p.intValue = v; }
        static void SetBool(SerializedObject so, string name, bool v) { var p = so.FindProperty(name); if (p != null) p.boolValue = v; }

        [MenuItem("S29/WebGL でビルド(2つとも)")]
        public static void BuildAllWebGLMenu()
        {
            if (!BuildAll()) EditorUtility.DisplayDialog("S29", "ビルドに失敗しました。Console を見てください。", "OK");
            else EditorUtility.RevealInFinder(Path.GetFullPath("Builds/WebGL"));
        }

        /// <summary>コマンドラインから呼ぶ入口。失敗したら終了コード 1 で終わる。</summary>
        public static void BuildAllWebGL()
        {
            bool ok = BuildAll();
            if (Application.isBatchMode) EditorApplication.Exit(ok ? 0 : 1);
        }

        /// <summary>
        /// 1 つのゲームだけをビルドする入口(-game circuit / island / sands / escape)。
        /// Unity 6.7 は同じ起動で続けてビルドすると、前のゲームの Build フォルダを「不要な成果物」として消すため、
        /// 全部を作るときは、ゲームごとに別の起動で呼び、1 本できるたびに Builds/WebGL/<ゲーム> を別の場所へ退避して、最後に戻す。
        /// </summary>
        public static void BuildOneWebGL()
        {
            string game = null;
            var args = System.Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length - 1; i++) if (args[i] == "-game") game = args[i + 1];
            bool ok = game != null && System.Array.IndexOf(Games, game) >= 0 && BuildAll(game);
            if (game == null || System.Array.IndexOf(Games, game) < 0) Debug.LogError("[S29] -game circuit / island / sands / escape のどれかを指定してください");
            if (Application.isBatchMode) EditorApplication.Exit(ok ? 0 : 1);
        }

        static bool BuildAll(string only = null)
        {
            if (EditorUserBuildSettings.activeBuildTarget != BuildTarget.WebGL)
                EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.WebGL, BuildTarget.WebGL);
            ApplySettings();
            MakeScenes();
            foreach (var game in Games)
            {
                if (only != null && game != only) continue;
                string outDir = "Builds/WebGL/" + game;
                if (Directory.Exists(outDir)) Directory.Delete(outDir, true);
                var opts = new BuildPlayerOptions
                {
                    scenes = new[] { ScenePath(game) },
                    locationPathName = outDir,
                    target = BuildTarget.WebGL,
                    options = BuildOptions.None,
                };
                var report = BuildPipeline.BuildPlayer(opts);
                var s = report.summary;
                Debug.Log("[S29] " + game + ": " + s.result + " (" + (s.totalSize / 1024 / 1024) + " MB, " + s.totalTime + ")");
                if (s.result != BuildResult.Succeeded) return false;
            }
            return true;
        }
    }
}
