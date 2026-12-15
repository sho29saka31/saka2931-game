// 空(スカイボックス)。上・地平線・下の色、太陽、夜の星を式で描く。
Shader "S29/Sky"
{
    Properties
    {
        _Top ("Top", Color) = (0.23,0.16,0.42,1)
        _Horizon ("Horizon", Color) = (1,0.6,0.35,1)
        _Ground ("Ground", Color) = (0.25,0.2,0.3,1)
        _SunDir ("Sun direction", Vector) = (0,0.2,1,0)
        _SunColor ("Sun color", Color) = (1,0.8,0.55,1)
        _SunSize ("Sun size", Float) = 600
        _Night ("Night", Range(0,1)) = 0
    }
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" }
        Cull Off
        ZWrite Off
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            float4 _Top, _Horizon, _Ground, _SunDir, _SunColor;
            float _SunSize, _Night;

            struct appdata { float4 vertex : POSITION; };
            struct v2f { float4 pos : SV_POSITION; float3 dir : TEXCOORD0; };

            v2f vert (appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.dir = v.vertex.xyz;
                return o;
            }

            fixed4 frag (v2f i) : SV_Target
            {
                float3 d = normalize(i.dir);
                float h = d.y;
                float3 c = h > 0 ? lerp(_Horizon.rgb, _Top.rgb, pow(saturate(h), 0.5)) : lerp(_Horizon.rgb, _Ground.rgb, saturate(-h * 5));
                float3 sd = normalize(_SunDir.xyz);
                float s = max(dot(d, sd), 0);
                c += _SunColor.rgb * (pow(s, 10) * 0.35 + pow(s, _SunSize) * 4.0) * (1 - _Night);
                float m = max(dot(d, -sd), 0);
                c += float3(0.85, 0.9, 1.0) * pow(m, 900) * 2.5 * _Night;
                float3 p = floor(d * 320);
                float n = frac(sin(dot(p, float3(12.9898, 78.233, 37.719))) * 43758.5453);
                c += step(0.9982, n) * _Night * saturate(h * 3) * (0.6 + 0.4 * sin(_Time.y * 3 + n * 50));
                return fixed4(c, 1);
            }
            ENDCG
        }
    }
    FallBack Off
}
