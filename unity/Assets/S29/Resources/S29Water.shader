// 海。頂点を波で揺らし、見る角度で透け具合と映り込みを変える。
Shader "S29/Water"
{
    Properties
    {
        _Color ("Shallow", Color) = (0.18,0.5,0.71,0.78)
        _Deep ("Deep", Color) = (0.05,0.2,0.38,1)
        _Glossiness ("Smoothness", Range(0,1)) = 0.93
        _Wave ("Wave height", Float) = 1
        _Speed ("Wave speed", Float) = 1
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        LOD 200
        CGPROGRAM
        #pragma surface surf Standard alpha:premul vertex:vert
        #pragma target 3.0

        fixed4 _Color;
        fixed4 _Deep;
        half _Glossiness;
        float _Wave;
        float _Speed;

        struct Input
        {
            float3 viewDir;
            float3 worldNormal;
        };

        void vert (inout appdata_full v)
        {
            float3 wp = mul(unity_ObjectToWorld, v.vertex).xyz;
            float t = _Time.y * _Speed;
            float wa = wp.x * 0.06 + t * 1.1;
            float wb = wp.z * 0.08 + t * 0.8;
            float wc = (wp.x + wp.z) * 0.15 + t * 1.9;
            v.vertex.y += (sin(wa) * 0.22 + sin(wb) * 0.18 + sin(wc) * 0.08) * _Wave;
            float dx = (cos(wa) * 0.0132 + cos(wc) * 0.012) * _Wave;
            float dz = (cos(wb) * 0.0144 + cos(wc) * 0.012) * _Wave;
            v.normal = normalize(float3(-dx, 1.0, -dz));
        }

        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            float f = 1.0 - saturate(dot(normalize(IN.viewDir), normalize(IN.worldNormal)));
            float fres = f * f * f;
            fixed4 c = lerp(_Color, _Deep, saturate(fres * 1.6));
            float a = lerp(c.a, 1.0, fres);
            o.Albedo = c.rgb;
            o.Smoothness = _Glossiness;
            o.Metallic = 0.1;
            o.Alpha = a;
        }
        ENDCG
    }
    FallBack Off
}
