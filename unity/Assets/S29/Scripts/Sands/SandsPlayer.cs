using System;

namespace S29.Sands
{
    // すなの大地の主人公の動き(app/sands/player.ts の移植)。地面は掘ったり盛ったりで変わるので、高さは毎回たずねる。
    // UnityEngine を使わない。
    public class PlayerState
    {
        public double x, y, z, vx, vy, vz, yaw;
        public bool onGround = true, swimming, rising;
        public double speed, airT, jumpBuf;
        /// <summary>足もとの傾き(登れないほど急だと滑る)</summary>
        public double slope;
        public PlayerState(double x, double y, double z) { this.x = x; this.y = y; this.z = z; yaw = Math.PI; }
    }

    public struct PlayerInput
    {
        public double mx, mz; public bool run, jumpPressed, jumpHeld; public double camYaw; public bool busy;
        /// <summary>しゃがむ(ゆっくり歩き、段差から落ちない)</summary>
        public bool sneak;
    }

    /// <summary>置いたブロックとの当たり</summary>
    public class Solids
    {
        /// <summary>壁なら true</summary>
        public Func<double, double, double, bool> wall;
        /// <summary>頭の上の天井の高さ</summary>
        public Func<double, double, double, double> ceil;
        /// <summary>ブロックをのぞいた地面(坂の向きはこれで決める)</summary>
        public Func<double, double, double> terrain;
    }

    public static class Walker
    {
        const double WALK = 5.2, RUN = 8.6, SWIM = 3.2, SNEAK = 1.9;
        const double GRAVITY = 28, JUMP_V = 9.6;
        /// <summary>これより急な坂は登れない(53度くらい。粘土の壁は登れず、砂の坂は登れる)</summary>
        const double MAX_CLIMB = 1.3;
        static readonly double LIM = T.HALF - 3.2;

        static double Wrap(double a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

        /// <summary>足もとの勾配(下り方向と傾き)</summary>
        public static void Gradient(Func<double, double, double> g, double x, double z, out double gx, out double gz, out double s)
        {
            const double e = 0.35;
            gx = (g(x + e, z) - g(x - e, z)) / (2 * e); gz = (g(x, z + e) - g(x, z - e)) / (2 * e);
            s = Math.Sqrt(gx * gx + gz * gz);
        }

        /// <summary>1こま進める。できごと: "jump" "land" "splash" "edge"(なければ null)</summary>
        public static string Step(PlayerState p, PlayerInput inp, double dt, Func<double, double, double> ground, Solids solids = null)
        {
            string ev = null;
            double fx = -Math.Sin(inp.camYaw), fz = -Math.Cos(inp.camYaw);
            double rx = -fz, rz = fx;
            double dx = fx * inp.mz + rx * inp.mx, dz = fz * inp.mz + rz * inp.mx;
            double mag = Math.Min(1, Math.Sqrt(dx * dx + dz * dz));
            if (mag > 0.01) { double l = Math.Sqrt(dx * dx + dz * dz); dx /= l; dz /= l; }

            double g0 = ground(p.x, p.z);
            // 地下水やオアシスに入ったら泳ぐ
            bool deep = g0 < T.WATER - 1.2;
            if (deep && p.y < T.WATER - 0.8) { if (!p.swimming) ev = "splash"; p.swimming = true; }
            else if (!deep || p.y > T.WATER - 0.4) p.swimming = false;

            double speed = p.swimming ? SWIM : inp.sneak ? SNEAK : inp.run ? RUN : WALK;
            if (inp.busy && !inp.run) speed *= 0.75; // 掘りながらはゆっくり
            // ブロックの上は平ら。地面の上では地面の傾きをみる
            bool onBlock = solids != null && solids.terrain != null && g0 > solids.terrain(p.x, p.z) + 0.02;
            double gx = 0, gz = 0, gs = 0;
            if (!onBlock) Gradient(solids != null && solids.terrain != null ? solids.terrain : ground, p.x, p.z, out gx, out gz, out gs);
            p.slope = gs;
            // 上り坂では少し遅くなる
            if (p.onGround && mag > 0.01)
            {
                double up = gx * dx + gz * dz;
                if (up > 0) speed *= 1 - Math.Min(up, MAX_CLIMB) * 0.28;
            }
            double tvx = dx * mag * speed, tvz = dz * mag * speed;
            double k = p.onGround || p.swimming ? 16 : 4;
            double a = 1 - Math.Exp(-dt * k);
            p.vx += (tvx - p.vx) * a;
            p.vz += (tvz - p.vz) * a;

            // 急すぎる斜面の上では、下へ滑る
            if (p.onGround && gs > MAX_CLIMB * 0.95)
            {
                double sl = (gs - MAX_CLIMB * 0.9) * 9;
                p.vx -= (gx / gs) * sl * dt * 6;
                p.vz -= (gz / gs) * sl * dt * 6;
            }

            if (mag > 0.05)
            {
                double want = Math.Atan2(dx, dz);
                p.yaw += Wrap(want - p.yaw) * Math.Min(1, dt * 14);
            }

            // ジャンプ(少し早めに押しても、着地の瞬間に跳ぶ)
            p.jumpBuf = inp.jumpPressed ? 0.15 : Math.Max(0, p.jumpBuf - dt);
            if (p.onGround) p.airT = 0; else p.airT += dt;
            if (p.jumpBuf > 0 && (p.airT < 0.1 || p.swimming))
            {
                p.vy = p.swimming ? JUMP_V * 0.75 : JUMP_V;
                p.onGround = false; p.jumpBuf = 0; p.rising = true; p.airT = 1;
                ev = "jump";
            }
            if (p.rising && !inp.jumpHeld && p.vy > 0) { p.vy *= 0.5; p.rising = false; }
            if (p.vy <= 0) p.rising = false;

            // 横の移動。登れない壁は、その向きだけ止める
            Func<double, double, bool> tryMove = (nx0, nz0) =>
            {
                if (solids != null && solids.wall(nx0, nz0, p.y)) return false;
                double g1 = ground(nx0, nz0);
                double d = Math.Sqrt((nx0 - p.x) * (nx0 - p.x) + (nz0 - p.z) * (nz0 - p.z));
                if (d < 1e-6) return true;
                // しゃがんでいるときは、高い段差の手前で止まる
                if (inp.sneak && p.onGround && !p.swimming && g1 < Math.Max(g0, p.y) - 0.6) return false;
                double rise = g1 - Math.Max(g0, p.y);
                if (rise <= 0) return true;
                if (!p.onGround && rise < 0.25) return true;
                // 先をのぞいて、急な壁かどうかをみる
                double ahead = ground(p.x + ((nx0 - p.x) / d) * 0.4, p.z + ((nz0 - p.z) / d) * 0.4);
                return (ahead - Math.Max(g0, p.y)) / 0.4 <= MAX_CLIMB;
            };
            double nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
            double ex = nx, ez = nz;
            nx = Math.Max(-LIM, Math.Min(LIM, nx));
            nz = Math.Max(-LIM, Math.Min(LIM, nz));
            if (nx != ex || nz != ez) ev = ev ?? "edge";
            if (tryMove(nx, nz)) { p.x = nx; p.z = nz; }
            else if (tryMove(nx, p.z)) { p.x = nx; p.vz *= 0.3; }
            else if (tryMove(p.x, nz)) { p.z = nz; p.vx *= 0.3; }
            else { p.vx *= 0.2; p.vz *= 0.2; }

            // 縦の動き
            double g = ground(p.x, p.z);
            if (p.swimming)
            {
                double target = T.WATER - 1.05;
                p.vy += (target - p.y) * 18 * dt - p.vy * 4 * dt;
                if (inp.jumpHeld && p.vy < 3) p.vy += 30 * dt;
                p.y += p.vy * dt;
                if (p.y < g) { p.y = g; p.vy = Math.Max(0, p.vy); }
                p.onGround = p.y <= g + 0.02;
            }
            else
            {
                p.vy -= GRAVITY * dt;
                p.y += p.vy * dt;
                if (solids != null && p.vy > 0)
                {
                    // 天井に頭をぶつけたら止まる
                    double c = solids.ceil(p.x, p.z, p.y - p.vy * dt);
                    if (p.y + 1.8 > c) { p.y = c - 1.8; p.vy = 0; }
                }
                if (p.y <= g)
                {
                    if (!p.onGround && p.vy < -6) ev = ev ?? "land";
                    p.y = g; p.vy = 0; p.onGround = true;
                }
                else if (p.onGround && p.vy <= 0 && p.y - g < 0.5)
                {
                    // 下り坂では地面に吸いつく(足もとの土が崩れて下がったときも)
                    p.y = g; p.vy = 0;
                }
                else
                {
                    p.onGround = false;
                }
            }
            p.speed = Math.Sqrt(p.vx * p.vx + p.vz * p.vz);
            return ev;
        }
    }
}
