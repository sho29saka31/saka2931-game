using UnityEngine;

namespace S29.Circuit
{
    /// <summary>
    /// サンセット・サーキットのコース形状(サイトの app/circuit/track.ts をそのまま移したもの)。
    /// 座標は three.js の向き(右手系)のまま持ち、描くときに Sp.U で Unity の向きへ直す。
    /// </summary>
    public static class Track
    {
        static readonly float[,] Ctrl =
        {
            { 0, 0, 0 }, { 90, 0, 4 }, { 170, 1, -6 }, { 240, 3, -34 }, { 280, 6, -96 }, { 262, 9, -160 },
            { 196, 11, -196 }, { 128, 9, -168 }, { 84, 6, -132 }, { 30, 4, -150 }, { -16, 3, -214 },
            { -96, 2, -236 }, { -168, 3, -196 }, { -186, 5, -128 }, { -150, 6, -84 }, { -196, 4, -36 },
            { -178, 2, 26 }, { -118, 0, 40 }, { -58, 0, 22 },
        };

        public const float RoadHalf = 8f;
        public const float Wall = RoadHalf + 6f;
        public const int N = 1200;

        public struct Sample { public Vector3 p, t, r; public float s; }

        public static readonly Sample[] S;
        public static readonly float Length;

        static Vector3 Catmull(Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3, float u)
        {
            float u2 = u * u, u3 = u2 * u;
            return 0.5f * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
        }

        static Track()
        {
            int n = Ctrl.GetLength(0);
            var c = new Vector3[n];
            for (int i = 0; i < n; i++) c[i] = new Vector3(Ctrl[i, 0], Ctrl[i, 1], Ctrl[i, 2]);
            const int SUB = 80;
            var fine = new Vector3[n * SUB];
            for (int i = 0; i < n; i++)
            {
                Vector3 p0 = c[(i - 1 + n) % n], p1 = c[i], p2 = c[(i + 1) % n], p3 = c[(i + 2) % n];
                for (int k = 0; k < SUB; k++) fine[i * SUB + k] = Catmull(p0, p1, p2, p3, (float)k / SUB);
            }
            var cum = new double[fine.Length + 1];
            for (int i = 1; i <= fine.Length; i++) cum[i] = cum[i - 1] + (fine[i % fine.Length] - fine[i - 1]).magnitude;
            double length = cum[fine.Length];
            var pts = new Vector3[N];
            int j = 0;
            for (int k = 0; k < N; k++)
            {
                double d = (double)k / N * length;
                while (cum[j + 1] < d) j++;
                double den = cum[j + 1] - cum[j];
                float f = (float)((d - cum[j]) / (den == 0 ? 1 : den));
                pts[k] = Vector3.Lerp(fine[j], fine[(j + 1) % fine.Length], f);
            }
            S = new Sample[N];
            for (int k = 0; k < N; k++)
            {
                Vector3 t = (pts[(k + 1) % N] - pts[(k - 1 + N) % N]).normalized;
                float h = Mathf.Sqrt(t.x * t.x + t.z * t.z);
                S[k] = new Sample { p = pts[k], t = t, r = new Vector3(-t.z / h, 0, t.x / h), s = (float)((double)k / N * length) };
            }
            Length = (float)length;
        }

        /// <summary>idx 付近から一番近い点を探す。idx &lt; 0 なら全体から探す。</summary>
        public static int Nearest(float x, float z, int idx = -1, int window = 40)
        {
            int best = 0; float bd = float.MaxValue;
            int from = idx < 0 ? 0 : idx - window, to = idx < 0 ? N - 1 : idx + window;
            for (int k = from; k <= to; k++)
            {
                int i = ((k % N) + N) % N;
                Vector3 p = S[i].p;
                float d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
                if (d < bd) { bd = d; best = i; }
            }
            return best;
        }

        /// <summary>点 i での横のずれ(右が正)。</summary>
        public static float Lateral(int i, float x, float z)
        {
            var s = S[i];
            return (x - s.p.x) * s.r.x + (z - s.p.z) * s.r.z;
        }

        public static int WrapDelta(int a, int b)
        {
            int d = b - a;
            if (d > N / 2) d -= N;
            if (d < -N / 2) d += N;
            return d;
        }

        /// <summary>i から先 ahead 点ぶんの曲がり具合(向きの変化の合計、ラジアン)。</summary>
        public static float Curvature(int i, int ahead)
        {
            float sum = 0;
            for (int k = 0; k < ahead; k += 4)
            {
                Vector3 a = S[(i + k) % N].t, b = S[(i + k + 4) % N].t;
                float d = Mx.WrapAngle(Mathf.Atan2(b.x, b.z) - Mathf.Atan2(a.x, a.z));
                sum += Mathf.Abs(d);
            }
            return sum;
        }
    }
}
