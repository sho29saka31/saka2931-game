using System.Collections.Generic;
using UnityEngine;
using C = S29.Island.IslandWorld.Collider;

namespace S29.Island
{
    /// <summary>主人公の状態(app/island/player.ts と同じ)。座標は計算上の座標。</summary>
    public class PlayerState
    {
        public float x, y, z, vx, vy, vz, yaw;
        public bool onGround, gliding, swimming, rising;
        public float speed, airT, jumpBuf;
    }

    public struct PlayerInput
    {
        public float mx, mz;
        public bool run, jumpPressed, jumpHeld;
        public float camYaw;
    }

    public enum PlayerEvent { None, Jump, Land, Glide, Splash }

    /// <summary>置き物を 16 単位の升目で引けるようにする。</summary>
    public class ColliderGrid
    {
        readonly Dictionary<long, List<int>> cells = new Dictionary<long, List<int>>();
        readonly List<C> list;
        readonly List<C> outList = new List<C>();
        readonly HashSet<int> seen = new HashSet<int>();

        static long Key(int gx, int gz) { return ((long)gx << 32) ^ (uint)gz; }

        public ColliderGrid(List<C> list)
        {
            this.list = list;
            for (int i = 0; i < list.Count; i++)
            {
                var c = list[i];
                float r = c.cyl ? c.r : Mathf.Max(c.hw, c.hd) * 1.42f;
                for (int gx = Mathf.FloorToInt((c.x - r) / 16); gx <= Mathf.FloorToInt((c.x + r) / 16); gx++)
                    for (int gz = Mathf.FloorToInt((c.z - r) / 16); gz <= Mathf.FloorToInt((c.z + r) / 16); gz++)
                    {
                        List<int> a;
                        long k = Key(gx, gz);
                        if (!cells.TryGetValue(k, out a)) { a = new List<int>(); cells[k] = a; }
                        a.Add(i);
                    }
            }
        }

        /// <summary>近くの置き物(返したリストは次の呼び出しで書きかわる)。</summary>
        public List<C> Near(float x, float z)
        {
            outList.Clear();
            seen.Clear();
            int cx = Mathf.FloorToInt(x / 16), cz = Mathf.FloorToInt(z / 16);
            for (int gx = cx - 1; gx <= cx + 1; gx++)
                for (int gz = cz - 1; gz <= cz + 1; gz++)
                {
                    List<int> a;
                    if (!cells.TryGetValue(Key(gx, gz), out a)) continue;
                    foreach (int i in a) if (seen.Add(i)) outList.Add(list[i]);
                }
            return outList;
        }
    }

    public static class IslandPlayer
    {
        public const float JUMP_V = 11.5f;
        public const float GRAVITY = 30f;
        public const float RADIUS = 0.45f;
        public const float STEP = 0.6f;
        public const float GLIDE_MIN = 2.6f;

        static bool Inside(C c, float x, float z, float pad)
        {
            if (c.cyl) return Mx.Hypot(x - c.x, z - c.z) < c.r + pad;
            return Mathf.Abs(x - c.x) < c.hw + pad && Mathf.Abs(z - c.z) < c.hd + pad;
        }

        /// <summary>足もとの高さ(地面と、乗れる置き物の上面のうち高いほう)。</summary>
        public static float GroundAt(float[] h, ColliderGrid grid, float x, float z, float feet)
        {
            float g = IslandWorld.Sample(h, x, z);
            foreach (var c in grid.Near(x, z))
                if (c.top > g && feet >= c.top - STEP && Inside(c, x, z, RADIUS * 0.6f)) g = c.top;
            return g;
        }

        public static PlayerState New(float x, float y, float z)
        {
            return new PlayerState { x = x, y = y, z = z, yaw = Mathf.PI, onGround = true };
        }

        static float SignOr(float a, float b, float c) { return a != 0 ? Mathf.Sign(a) : b != 0 ? Mathf.Sign(b) : Mathf.Sign(c); }

        /// <summary>1フレームすすめる。</summary>
        public static PlayerEvent Step(PlayerState p, PlayerInput inp, float dt, float[] h, ColliderGrid grid)
        {
            var ev = PlayerEvent.None;
            float fx = -Mathf.Sin(inp.camYaw), fz = -Mathf.Cos(inp.camYaw);
            float rx = -fz, rz = fx;
            float dx = fx * inp.mz + rx * inp.mx, dz = fz * inp.mz + rz * inp.mx;
            float mag = Mathf.Min(1, Mx.Hypot(dx, dz));
            if (mag > 0.01f) { float l = Mx.Hypot(dx, dz); dx /= l; dz /= l; }

            float terrain = IslandWorld.Sample(h, p.x, p.z);
            bool deep = terrain < IslandWorld.WATER - 1.3f;
            if (deep && p.y < IslandWorld.WATER - 0.75f) { if (!p.swimming) ev = PlayerEvent.Splash; p.swimming = true; p.gliding = false; }
            else if (!deep || p.y > IslandWorld.WATER - 0.4f) p.swimming = false;

            float speed = p.swimming ? 4.8f : p.gliding ? 13f : inp.run ? 13.5f : 7.5f;
            if (p.gliding)
            {
                if (mag > 0.01f) p.yaw += Mx.WrapAngle(Mathf.Atan2(dx, dz) - p.yaw) * Mathf.Min(1, dt * 2.2f);
                float tx = Mathf.Sin(p.yaw) * speed, tz = Mathf.Cos(p.yaw) * speed;
                p.vx += (tx - p.vx) * Mathf.Min(1, dt * 2.5f);
                p.vz += (tz - p.vz) * Mathf.Min(1, dt * 2.5f);
            }
            else
            {
                float k = p.onGround ? 14 : p.swimming ? 5 : 6;
                p.vx += (dx * speed * mag - p.vx) * Mathf.Min(1, dt * k);
                p.vz += (dz * speed * mag - p.vz) * Mathf.Min(1, dt * k);
                if (mag > 0.05f) p.yaw += Mx.WrapAngle(Mathf.Atan2(dx, dz) - p.yaw) * Mathf.Min(1, dt * 12);
            }

            if (inp.jumpPressed) p.jumpBuf = 0.15f;
            else p.jumpBuf = Mathf.Max(0, p.jumpBuf - dt);
            if (p.swimming)
            {
                float target = IslandWorld.WATER - 1.05f;
                p.vy += (target - p.y) * 18 * dt - p.vy * 4 * dt;
                if (p.jumpBuf > 0) { p.vy = 9.5f; p.swimming = false; p.jumpBuf = 0; p.rising = true; ev = PlayerEvent.Jump; }
            }
            else
            {
                p.vy -= GRAVITY * dt;
                if (p.jumpBuf > 0 && (p.onGround || (p.airT < 0.12f && !p.rising && p.vy <= 0.5f)))
                {
                    p.vy = JUMP_V; p.onGround = false; p.airT = 0.13f; p.jumpBuf = 0; p.rising = true; ev = PlayerEvent.Jump;
                }
                else if (inp.jumpPressed && !p.onGround && p.airT > 0.15f)
                {
                    if (p.gliding) { p.gliding = false; p.jumpBuf = 0; }
                    else if (p.y - GroundAt(h, grid, p.x, p.z, p.y) > GLIDE_MIN) { p.gliding = true; p.rising = false; p.jumpBuf = 0; ev = PlayerEvent.Glide; }
                }
                if (p.rising && !inp.jumpHeld && p.vy > 0) { p.vy *= 0.45f; p.rising = false; }
                if (p.vy <= 0) p.rising = false;
                if (p.gliding) p.vy = Mathf.Max(p.vy, -2.4f);
                if (p.gliding && p.vy > 0) p.vy -= GRAVITY * 0.5f * dt;
            }

            float ox = p.x, oz = p.z;
            p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;

            foreach (var c in grid.Near(p.x, p.z))
            {
                if (p.y >= c.top - STEP || p.y + 1.8f <= c.bottom) continue;
                if (c.cyl)
                {
                    float ddx = p.x - c.x, ddz = p.z - c.z, d = Mx.Hypot(ddx, ddz), min = c.r + RADIUS;
                    if (d < min && d > 1e-6f) { p.x = c.x + (ddx / d) * min; p.z = c.z + (ddz / d) * min; }
                }
                else
                {
                    float ex = c.hw + RADIUS - Mathf.Abs(p.x - c.x), ez = c.hd + RADIUS - Mathf.Abs(p.z - c.z);
                    if (ex > 0 && ez > 0)
                    {
                        if (ex < ez) p.x += SignOr(p.x - c.x, ox - c.x, 1) * ex;
                        else p.z += SignOr(p.z - c.z, oz - c.z, 1) * ez;
                    }
                }
            }
            float r = Mx.Hypot(p.x, p.z);
            if (r > IslandWorld.LIMIT) { p.x *= IslandWorld.LIMIT / r; p.z *= IslandWorld.LIMIT / r; }

            const float e = 0.8f;
            float gx = (IslandWorld.Sample(h, p.x + e, p.z) - IslandWorld.Sample(h, p.x - e, p.z)) / (2 * e);
            float gz = (IslandWorld.Sample(h, p.x, p.z + e) - IslandWorld.Sample(h, p.x, p.z - e)) / (2 * e);
            float slope = Mx.Hypot(gx, gz);

            float g = GroundAt(h, grid, p.x, p.z, p.y);
            bool wasGround = p.onGround;
            if (p.y <= g)
            {
                p.y = g;
                if (p.vy < 0) p.vy = 0;
                p.onGround = true;
                if (!wasGround && p.airT > 0.25f && ev == PlayerEvent.None) ev = PlayerEvent.Land;
                p.gliding = false;
                p.airT = 0;
                p.rising = false;
                bool onTerrain = g <= IslandWorld.Sample(h, p.x, p.z) + 0.01f;
                if (onTerrain && slope > 1.5f) { p.vx -= gx * 22 * dt; p.vz -= gz * 22 * dt; }
            }
            else if (p.onGround && p.y - g < STEP && p.vy <= 0 && !p.swimming)
            {
                p.y = g; p.vy = 0;
            }
            else
            {
                p.onGround = false;
                p.airT += dt;
            }
            if (p.swimming) { p.onGround = false; p.gliding = false; }
            p.speed = Mx.Hypot(p.vx, p.vz);
            return ev;
        }
    }
}
