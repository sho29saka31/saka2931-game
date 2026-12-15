using UnityEngine;

namespace S29
{
    /// <summary>
    /// 音はファイルを使わず、ここで波形を計算して作る(サイトの WebAudio 版と同じ考え方)。
    /// 高さの変化は AudioSource.pitch で付ける。
    /// </summary>
    public static class Synth
    {
        const int Rate = 44100;

        public delegate float Wave(float t);

        public static AudioClip Make(string name, float seconds, Wave f)
        {
            int n = Mathf.Max(1, Mathf.RoundToInt(seconds * Rate));
            var data = new float[n];
            for (int i = 0; i < n; i++) data[i] = Mathf.Clamp(f((float)i / Rate), -1f, 1f);
            var clip = AudioClip.Create(name, n, 1, Rate, false);
            clip.SetData(data, 0);
            return clip;
        }

        static float Saw(float t, float f) { float p = t * f; return 2f * (p - Mathf.Floor(p + 0.5f)); }
        static float Square(float t, float f) { return (t * f) % 1f < 0.5f ? 1f : -1f; }

        /// <summary>エンジン音(50Hz ののこぎり波 + 25Hz の矩形波を低域だけにしたもの)。pitch = 周波数 / 50。</summary>
        public static AudioClip Engine()
        {
            float y = 0;
            float k = 1f - Mathf.Exp(-2f * Mathf.PI * 900f / Rate);
            return Make("engine", 1f, t =>
            {
                float x = Saw(t, 50f) + 0.4f * Square(t, 25f);
                y += (x - y) * k;
                return y * 0.6f;
            });
        }

        /// <summary>帯域を絞ったノイズ(タイヤのきしみ・風・波)。center Hz、q。</summary>
        public static AudioClip Noise(string name, float center, float q, float seconds = 1f, uint seed = 3)
        {
            var r = new Lcg(seed);
            // バイクワッドのバンドパス
            float w0 = 2f * Mathf.PI * center / Rate, alpha = Mathf.Sin(w0) / (2f * q), cw = Mathf.Cos(w0);
            float a0 = 1 + alpha;
            float b0 = alpha / a0, b2 = -alpha / a0, a1 = -2 * cw / a0, a2 = (1 - alpha) / a0;
            float x1 = 0, x2 = 0, y1 = 0, y2 = 0;
            return Make(name, seconds, t =>
            {
                float x = r.Next() * 2f - 1f;
                float y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
                x2 = x1; x1 = x; y2 = y1; y1 = y;
                return y * 2.2f;
            });
        }

        /// <summary>ピッという音(矩形波 440Hz)。pitch = 周波数 / 440。</summary>
        public static AudioClip Beep()
        {
            return Make("beep", 0.6f, t => Square(t, 440f) * 0.5f * (t < 0.08f ? 1f : Mathf.Exp(-(t - 0.08f) / 0.05f)));
        }

        /// <summary>長めのピー。</summary>
        public static AudioClip BeepLong()
        {
            return Make("beep-long", 0.7f, t => Square(t, 440f) * 0.5f * (t < 0.22f ? 1f : Mathf.Exp(-(t - 0.22f) / 0.05f)));
        }

        /// <summary>ぶつかったときのドン。</summary>
        public static AudioClip Thud()
        {
            float ph = 0;
            return Make("thud", 0.4f, t =>
            {
                float f = 40f + 50f * Mathf.Exp(-t / 0.05f);
                ph += 2f * Mathf.PI * f / Rate;
                return Mathf.Sin(ph) * (t < 0.05f ? 1f : Mathf.Exp(-(t - 0.05f) / 0.06f));
            });
        }

        /// <summary>ふわっと上がるきらきら音(光のかけらを拾ったとき)。</summary>
        public static AudioClip Chime()
        {
            return Make("chime", 0.9f, t =>
            {
                float e = Mathf.Exp(-t / 0.25f);
                float a = Mathf.Sin(2 * Mathf.PI * 880f * t) * (t < 0.12f ? 1 : 0.6f);
                float b = t > 0.09f ? Mathf.Sin(2 * Mathf.PI * 1320f * (t - 0.09f)) * Mathf.Exp(-(t - 0.09f) / 0.3f) : 0;
                return (a * e + b) * 0.35f;
            });
        }

        /// <summary>着地・足音のような短い音。</summary>
        public static AudioClip Tap()
        {
            var r = new Lcg(11);
            float y = 0;
            return Make("tap", 0.12f, t =>
            {
                float x = r.Next() * 2 - 1;
                y += (x - y) * 0.15f;
                return y * Mathf.Exp(-t / 0.03f) * 1.5f;
            });
        }
    }

    /// <summary>音をまとめて鳴らす小さな道具。</summary>
    public class Sfx
    {
        readonly AudioSource[] pool = new AudioSource[6];
        int next;
        public bool muted;
        public float volume = 0.6f;

        public Sfx(GameObject host)
        {
            for (int i = 0; i < pool.Length; i++)
            {
                pool[i] = host.AddComponent<AudioSource>();
                pool[i].playOnAwake = false;
                pool[i].spatialBlend = 0;
            }
        }

        public AudioSource Loop(GameObject host, AudioClip clip)
        {
            var s = host.AddComponent<AudioSource>();
            s.clip = clip; s.loop = true; s.playOnAwake = false; s.spatialBlend = 0; s.volume = 0;
            s.Play();
            return s;
        }

        public void Play(AudioClip clip, float vol, float pitch = 1f)
        {
            if (muted || clip == null) return;
            var s = pool[next++ % pool.Length];
            s.Stop();
            s.clip = clip;
            s.pitch = pitch;
            s.volume = Mathf.Clamp01(vol * volume / 0.6f);
            s.Play();
        }

        public void SetMuted(bool m)
        {
            muted = m;
            AudioListener.volume = m ? 0 : 1;
        }
    }
}
