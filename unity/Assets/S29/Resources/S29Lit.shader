// 物の基本のシェーダー。頂点カラー × 色 × テクスチャで塗り、影を落として受ける。
// 頂点カラーのアルファが 1 より小さいところは、風で揺れる(木の葉・草など。0 で最大)。
Shader "S29/Lit"
{
    Properties
    {
        _Color ("Color", Color) = (1,1,1,1)
        _MainTex ("Texture", 2D) = "white" {}
        _Glossiness ("Smoothness", Range(0,1)) = 0.25
        _Metallic ("Metallic", Range(0,1)) = 0
        [HDR] _EmissionColor ("Emission", Color) = (0,0,0,0)
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 200
        Cull [_Cull]
        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows vertex:vert addshadow
        #pragma target 3.0
        #pragma multi_compile_instancing

        sampler2D _MainTex;
        fixed4 _Color;
        half _Glossiness;
        half _Metallic;
        half4 _EmissionColor;
        float _S29Wind;

        struct Input
        {
            float2 uv_MainTex;
            float4 color : COLOR;
        };

        void vert (inout appdata_full v)
        {
            float w = 1.0 - v.color.a;
            if (w > 0.001)
            {
                float3 wp = mul(unity_ObjectToWorld, v.vertex).xyz;
                float t = _Time.y;
                float s = (sin(t * 1.7 + wp.x * 0.15 + wp.z * 0.11) + sin(t * 2.9 + wp.z * 0.23) * 0.5) * w * _S29Wind;
                v.vertex.xyz += mul((float3x3)unity_WorldToObject, float3(s, 0, s * 0.6));
            }
        }

        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            fixed4 c = tex2D(_MainTex, IN.uv_MainTex) * _Color;
            o.Albedo = c.rgb * IN.color.rgb;
            o.Metallic = _Metallic;
            o.Smoothness = _Glossiness;
            o.Emission = _EmissionColor.rgb;
            o.Alpha = 1;
        }
        ENDCG
    }
    FallBack Off
}
