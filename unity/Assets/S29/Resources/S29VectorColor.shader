// 頂点の色だけで塗る、重ね方がふつう(アルファ)の2D用シェーダー。脱出ゲームの SVG の絵を描くのに使う。
Shader "S29/VectorColor"
{
    Properties { _Fade ("Fade", Range(0,1)) = 1 }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        ZTest Always
        Cull Off
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            float _Fade;
            struct appdata { float4 vertex : POSITION; fixed4 color : COLOR; };
            struct v2f { float4 pos : SV_POSITION; fixed4 color : COLOR; };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.color = v.color;
                return o;
            }
            fixed4 frag(v2f i) : SV_Target
            {
                // 絵は専用のテクスチャに、ガンマ値のまま描いて混ぜる(ブラウザの SVG と同じ混ざり方にするため)
                fixed4 c = i.color;
                c.a *= _Fade;
                return c;
            }
            ENDCG
        }
    }
}
