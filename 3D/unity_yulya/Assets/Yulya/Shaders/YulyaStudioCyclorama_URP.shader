Shader "Yulya/URP/StudioCyclorama"
{
    Properties
    {
        _BaseColor ("Base Color", Color) = (0.93, 0.92, 0.96, 1.0)
        _ShadowColor ("Shadow Color", Color) = (0.78, 0.75, 0.85, 1.0)
        _AccentColor ("Accent Color", Color) = (0.61, 0.45, 0.91, 1.0)
        _UseAccentRing ("Accent Ring Mode", Float) = 0.0
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }
            Cull Back
            ZWrite On
            ZTest LEqual

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile _ _SHADOWS_SOFT

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
            };

            CBUFFER_START(UnityPerMaterial)
                half4 _BaseColor;
                half4 _ShadowColor;
                half4 _AccentColor;
                float _UseAccentRing;
            CBUFFER_END

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                VertexPositionInputs vpi = GetVertexPositionInputs(IN.positionOS.xyz);
                OUT.positionCS = vpi.positionCS;
                OUT.positionWS = vpi.positionWS;
                OUT.normalWS = TransformObjectToWorldNormal(IN.normalOS);
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                if (_UseAccentRing > 0.5)
                {
                    return half4(_AccentColor.rgb, 1.0);
                }
                float4 shadowCoord = TransformWorldToShadowCoord(IN.positionWS);
                Light mainLight = GetMainLight(shadowCoord);
                float ndl = saturate(dot(normalize(IN.normalWS), mainLight.direction));
                float band = smoothstep(0.12, 0.18, ndl * mainLight.shadowAttenuation);
                float radial = saturate(1.0 - length(IN.positionWS.xz) * 0.075);
                half3 litCol = lerp(_BaseColor.rgb * 0.96, _BaseColor.rgb, radial);
                half3 shdCol = lerp(_ShadowColor.rgb * 0.95, _ShadowColor.rgb, radial);
                return half4(lerp(shdCol, litCol, band), 1.0);
            }
            ENDHLSL
        }
    }
}
