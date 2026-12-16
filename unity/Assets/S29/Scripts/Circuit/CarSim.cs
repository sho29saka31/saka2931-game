using System.Collections.Generic;
using UnityEngine;

namespace S29.Circuit
{
    /// <summary>アクセル・ブレーキ・ハンドルなど、1台ぶんの操作。</summary>
    public struct Control
    {
        public float throttle, brake, steer;
        public bool drift, boost;
    }

    /// <summary>1台の車の状態(サイトの app/circuit/physics.ts の CarState と同じ)。</summary>
    public class Car
    {
        public float x, y, z, h, pitch;
        public float vx, vz, fwd, lat;
        public float steer;
        public int idx, raw;
        public bool off, drifting;
        public float driftDir, driftT, turbo;
        public bool boosting;
        public float boostMeter, hit, wall;
        public float lane, skill;
        public bool isPlayer, finished;
        public float finishTime, lapStart;
        public readonly List<float> laps = new List<float>();
    }

    /// <summary>車の動き(アーケード寄り)と CPU の運転。physics.ts をそのまま移したもの。</summary>
    public static class CarSim
    {
        public const int Laps = 3;
        public const float Top = 62f;
        public const float BoostTop = 88f;

        public static Car Make(int row, int col, bool isPlayer, float lane = 0, float skill = 1)
        {
            int N = Track.N;
            int idx = (N - 14 - row * 9 + N) % N;
            var s = Track.S[idx];
            float off = col == 0 ? -3.4f : 3.4f;
            return new Car
            {
                x = s.p.x + s.r.x * off, y = s.p.y, z = s.p.z + s.r.z * off,
                h = Mathf.Atan2(s.t.x, s.t.z), idx = idx, raw = idx - N,
                boostMeter = 0.35f, lane = lane, skill = skill, isPlayer = isPlayer,
            };
        }

        static float Clamp(float v, float a, float b) { return Mx.Clamp(v, a, b); }

        /// <summary>1台を dt 秒すすめる。返り値は壁に当たった強さ(0なら当たっていない)。</summary>
        public static float Step(Car c, Control ctl, float dt)
        {
            float fx = Mathf.Sin(c.h), fz = Mathf.Cos(c.h);
            float rx = -fz, rz = fx;
            float fwd = c.vx * fx + c.vz * fz;
            float lat = c.vx * rx + c.vz * rz;

            c.boosting = ctl.boost && c.boostMeter > 0.01f && fwd > 4 && !c.off;
            c.turbo = Mathf.Max(0, c.turbo - dt);
            bool turbo = c.turbo > 0 && !c.boosting;
            float maxV = c.boosting ? BoostTop : turbo ? Top * 1.16f : c.off ? 36 : Top * c.skill;
            if (ctl.throttle > 0 && fwd < maxV)
            {
                float bas = c.boosting ? 52 : turbo ? 46 : 27;
                float r = Mathf.Max(0, fwd) / maxV;
                fwd += bas * ctl.throttle * Mathf.Max(0.12f, 1 - r * r) * dt;
            }
            if (fwd > maxV) fwd -= (fwd - maxV) * (c.off ? 1.0f : 1.6f) * dt;
            if (ctl.brake > 0)
            {
                if (fwd > 0.5f) fwd -= 58 * ctl.brake * dt;
                else fwd = Mathf.Max(fwd - 16 * ctl.brake * dt, -14);
            }
            fwd -= fwd * (c.off ? 0.7f : 0.18f) * dt;
            if (ctl.throttle == 0 && ctl.brake == 0) fwd -= Mx.Sign(fwd) * Mathf.Min(Mathf.Abs(fwd), 3 * dt);

            c.steer += (ctl.steer - c.steer) * Mathf.Min(1, dt * 12);
            float sf = Clamp(Mathf.Abs(fwd) / 12, 0, 1);
            float hi = 1 - 0.42f * Clamp(Mathf.Abs(fwd) / 70, 0, 1);

            // ドリフト: 曲がっている向きを覚えておき、離したとき長く続いていればミニターボ
            if (!c.drifting && ctl.drift && fwd > 18 && Mathf.Abs(c.steer) > 0.3f)
            {
                c.drifting = true; c.driftDir = Mx.Sign(c.steer); c.driftT = 0;
            }
            else if (c.drifting && (!ctl.drift || fwd < 12 || c.off))
            {
                if (c.driftT > 0.7f && !c.off) c.turbo = Mathf.Min(1.3f, 0.35f + c.driftT * 0.28f);
                c.drifting = false; c.driftT = 0;
            }
            if (c.drifting) c.driftT += dt;
            float eff = c.drifting ? Clamp(c.driftDir * 0.55f + c.steer * 0.5f, -1.05f, 1.05f) : c.steer;
            float sg = fwd == 0 ? 1 : Mx.Sign(fwd);
            float yaw = -eff * 2.05f * sf * hi * (c.drifting ? 1.3f : 1) * sg;

            float vx = fx * fwd + rx * lat, vz = fz * fwd + rz * lat;
            c.h = Mx.WrapAngle(c.h + yaw * dt);
            fx = Mathf.Sin(c.h); fz = Mathf.Cos(c.h); rx = -fz; rz = fx;
            fwd = vx * fx + vz * fz;
            lat = vx * rx + vz * rz;
            float grip = c.drifting ? 3.2f : c.off ? 4 : 10;
            lat *= Mathf.Exp(-grip * dt);
            if (c.drifting)
            {
                fwd -= fwd * 0.1f * dt;
                c.boostMeter = Mathf.Min(1, c.boostMeter + dt * 0.24f * Clamp(Mathf.Abs(lat) / 7, 0.3f, 1));
            }
            if (c.boosting) c.boostMeter = Mathf.Max(0, c.boostMeter - dt * 0.42f);

            vx = fx * fwd + rx * lat; vz = fz * fwd + rz * lat;
            c.x += vx * dt; c.z += vz * dt;

            int idx = Track.Nearest(c.x, c.z, c.idx, 30);
            c.raw += Track.WrapDelta(c.idx, idx);
            c.idx = idx;
            var s = Track.S[idx];
            float d = Track.Lateral(idx, c.x, c.z);
            c.off = Mathf.Abs(d) > Track.RoadHalf + 1.6f;
            float hit = 0;
            float lim = Track.Wall - 1.2f;
            c.wall = 0;
            if (Mathf.Abs(d) > lim)
            {
                float side = Mx.Sign(d);
                c.wall = side;
                float push = d - side * lim;
                c.x -= s.r.x * push; c.z -= s.r.z * push;
                float vr = vx * s.r.x + vz * s.r.z;
                if (Mx.Sign(vr) == side)
                {
                    hit = Mathf.Abs(vr);
                    vx -= s.r.x * vr * 1.12f; vz -= s.r.z * vr * 1.12f;
                    float keep = 1 - Clamp(hit / 90, 0.01f, 0.22f);
                    vx *= keep; vz *= keep;
                }
                float fwdNow = vx * Mathf.Sin(c.h) + vz * Mathf.Cos(c.h);
                if (fwdNow > 3)
                {
                    float th = Mathf.Atan2(s.t.x, s.t.z);
                    c.h = Mx.WrapAngle(c.h + Mx.WrapAngle(th - c.h) * Mathf.Min(1, dt * 3.5f));
                    fx = Mathf.Sin(c.h); fz = Mathf.Cos(c.h); rx = -fz; rz = fx;
                }
                if (c.drifting) { c.drifting = false; c.driftT = 0; }
            }
            c.vx = vx; c.vz = vz;
            c.fwd = vx * fx + vz * fz;
            c.lat = vx * rx + vz * rz;
            c.y = s.p.y;
            c.pitch = -Mathf.Asin(s.t.y);
            c.hit = Mathf.Max(hit, c.hit - dt * 30);
            return hit;
        }

        /// <summary>CPU の運転。先頭との差で少しだけ手加減・追い上げをする。</summary>
        public static Control Ai(Car c, float t, int leaderRaw)
        {
            int N = Track.N;
            int look = Mathf.FloorToInt(9 + Mathf.Max(0, c.fwd) * 0.42f);
            var s = Track.S[(c.idx + look) % N];
            float lane = c.lane + Mathf.Sin(t * 0.3f + c.skill * 40) * 1.4f;
            float tx = s.p.x + s.r.x * lane, tz = s.p.z + s.r.z * lane;
            float want = Mathf.Atan2(tx - c.x, tz - c.z);
            float diff = Mx.WrapAngle(want - c.h);
            float steer = Clamp(-diff * 2.4f, -1, 1);
            float curv = Track.Curvature((c.idx + 6) % N, 70);
            float target = Clamp(Top * c.skill - curv * 21, 25, Top * c.skill);
            int gap = leaderRaw - c.raw;
            if (gap > 50) target *= 1 + Mathf.Min(0.1f, gap / 2500f);
            else if (gap < -120) target *= 0.93f;
            return new Control { throttle = c.fwd < target ? 1 : 0, brake = c.fwd > target + 5 ? 0.7f : 0, steer = steer };
        }

        /// <summary>車どうしがぶつかったら押し返す。返り値はあなたの車が受けた強さ。</summary>
        public static float Collide(List<Car> cars)
        {
            float max = 0;
            for (int i = 0; i < cars.Count; i++)
                for (int j = i + 1; j < cars.Count; j++)
                {
                    Car a = cars[i], b = cars[j];
                    float dx = b.x - a.x, dz = b.z - a.z;
                    float d = Mx.Hypot(dx, dz);
                    const float R = 3.3f;
                    if (d >= R || d == 0) continue;
                    float nx = dx / d, nz = dz / d, push = (R - d) / 2;
                    a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
                    float rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
                    if (rv < 0)
                    {
                        float imp = -rv * 0.65f;
                        a.vx -= nx * imp; a.vz -= nz * imp; b.vx += nx * imp; b.vz += nz * imp;
                        if (a.isPlayer || b.isPlayer) max = Mathf.Max(max, -rv);
                    }
                }
            return max;
        }

        /// <summary>周回の記録。周をまたいだら true。</summary>
        public static bool LapCheck(Car c, float time)
        {
            if (c.finished) return false;
            int done = Mathf.FloorToInt((float)c.raw / Track.N);
            if (done >= 1 && c.laps.Count < done)
            {
                c.laps.Add(time - c.lapStart);
                c.lapStart = time;
                if (done >= Laps) { c.finished = true; c.finishTime = time; }
                return true;
            }
            return false;
        }
    }
}
