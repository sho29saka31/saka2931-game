// 画面の仕上げ(PostFx.cs から使う)。0: 明るいところを取り出して縮小 / 1: 縮小 / 2: 拡大して足す / 3: 仕上げ
Shader "Hidden/S29/Post"
{
    Properties { _MainTex ("", 2D) = "black" {} _BloomTex ("", 2D) = "black" {} }
    CGINCLUDE
    #include "UnityCG.cginc"
    sampler2D _MainTex; float4 _MainTex_TexelSize;
    sampler2D _BloomTex;
    float _Threshold, _Strength, _Vignette, _Blur, _Exposure;

    half3 Box4(float2 uv)
    {
        float4 o = _MainTex_TexelSize.xyxy * float4(-1, -1, 1, 1);
        half3 c = tex2D(_MainTex, uv + o.xy).rgb + tex2D(_MainTex, uv + o.zy).rgb + tex2D(_MainTex, uv + o.xw).rgb + tex2D(_MainTex, uv + o.zw).rgb;
        return c * 0.25;
    }
    half4 FragPrefilter(v2f_img i) : SV_Target
    {
        half3 c = Box4(i.uv);
        half br = max(c.r, max(c.g, c.b));
        half soft = saturate((br - _Threshold * 0.5) / max(0.0001, _Threshold * 0.5));
        half k = max(br - _Threshold, 0) + soft * soft * 0.08;
        c *= k / max(br, 0.0001);
        return half4(min(c, 30), 1);
    }
    half4 FragDown(v2f_img i) : SV_Target { return half4(Box4(i.uv), 1); }
    half4 FragUp(v2f_img i) : SV_Target { return half4(Box4(i.uv) * 0.9, 1); }

    half3 Aces(half3 x)
    {
        // ACES Filmic の近似(Narkowicz)
        x *= 0.6;
        return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
    }
    half4 FragFinal(v2f_img i) : SV_Target
    {
        float2 d = i.uv - 0.5;
        half3 c = tex2D(_MainTex, i.uv).rgb;
        if (_Blur > 0.001)
        {
            // 速く走るほど、画面の端を中心へ向かってぼかす
            half3 acc = c; half w = 1;
            for (int k = 1; k < 8; k++)
            {
                half f = k / 7.0;
                acc += tex2D(_MainTex, i.uv - d * f * _Blur * 0.07).rgb * (1 - f * 0.5);
                w += 1 - f * 0.5;
            }
            c = acc / w;
        }
        c += tex2D(_BloomTex, i.uv).rgb * _Strength;
        c = Aces(c * _Exposure * 1.6);
        c *= 1 - _Vignette * smoothstep(0.35, 0.95, length(d) * 1.35);
        return half4(c, 1);
    }
    ENDCG
    SubShader
    {
        Cull Off ZWrite Off ZTest Always
        Pass { CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment FragPrefilter
            ENDCG }
        Pass { CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment FragDown
            ENDCG }
        Pass { Blend One One
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment FragUp
            ENDCG }
        Pass { CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment FragFinal
            ENDCG }
    }
    Fallback Off
}
