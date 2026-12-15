using UnityEngine;

namespace S29
{
    /// <summary>
    /// ゲームの計算は、three.js 版と同じ座標(右手系。前は (sin h, cos h))で行い、
    /// 描くときだけ Unity の座標(左手系)へ移す。z を反転すると、見た目が three.js 版と同じになる。
    /// </summary>
    public static class Sp
    {
        public static Vector3 U(float x, float y, float z) { return new Vector3(x, y, -z); }
        public static Vector3 U(Vector3 s) { return new Vector3(s.x, s.y, -s.z); }

        /// <summary>前が +z の模型を、計算上の向き h(ラジアン)へ向ける回転。</summary>
        public static Quaternion Yaw(float h) { return Quaternion.Euler(0f, 180f - h * Mathf.Rad2Deg, 0f); }

        /// <summary>計算上の座標で作った置き物の向き(three.js の rotation.y)。模型の z を反転して作ること。</summary>
        public static Quaternion GroupYaw(float a) { return Quaternion.Euler(0f, -a * Mathf.Rad2Deg, 0f); }
    }

    /// <summary>three.js 版と同じ並びになる乱数(線形合同法)。</summary>
    public class Lcg
    {
        uint s;
        public Lcg(uint seed) { s = seed; }
        public float Next()
        {
            s = (uint)((ulong)s * 1664525UL + 1013904223UL);
            return (float)(s / 4294967296.0);
        }
        public double NextD()
        {
            s = (uint)((ulong)s * 1664525UL + 1013904223UL);
            return s / 4294967296.0;
        }
        public float Range(float a, float b) { return a + (b - a) * Next(); }
    }

    public static class Mx
    {
        public static float Clamp(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
        public static float WrapAngle(float a)
        {
            while (a > Mathf.PI) a -= 2f * Mathf.PI;
            while (a < -Mathf.PI) a += 2f * Mathf.PI;
            return a;
        }
        public static float Hypot(float x, float y) { return Mathf.Sqrt(x * x + y * y); }
        public static float Hypot(float x, float y, float z) { return Mathf.Sqrt(x * x + y * y + z * z); }
        public static float Sign(float v) { return v > 0 ? 1f : v < 0 ? -1f : 0f; }
        /// <summary>HSL(すべて 0〜1)から色を作る(three.js の Color.setHSL と同じ)。</summary>
        public static Color Hsl(float h, float s, float l)
        {
            h = h - Mathf.Floor(h);
            if (s <= 0) return new Color(l, l, l, 1);
            float q = l <= 0.5f ? l * (1 + s) : l + s - l * s;
            float p = 2 * l - q;
            return new Color(Hue(p, q, h + 1f / 3), Hue(p, q, h), Hue(p, q, h - 1f / 3), 1);
        }
        static float Hue(float p, float q, float t)
        {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1f / 6) return p + (q - p) * 6 * t;
            if (t < 0.5f) return q;
            if (t < 2f / 3) return p + (q - p) * 6 * (2f / 3 - t);
            return p;
        }
        /// <summary>色を 0xRRGGBB から作る。</summary>
        public static Color Hex(int rgb)
        {
            return new Color(((rgb >> 16) & 255) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f, 1f);
        }
    }
}
