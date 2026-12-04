Shader "Yulya/URP/FaceSDF"
{
    Properties
    {
        _MainTex ("Face Albedo (sRGB)", 2D) = "white" {}
        _FaceSDFTex ("Face SDF 16-bit Linear", 2D) = "gray" {}
        _OutlineWidthMask ("Outline Width Mask", 2D) = "white" {}
        _ShadowTint ("Shadow Tint", Color) = (0.85, 0.70, 0.75, 1.0)
        _SSSColor ("SSS Edge Color", Color) = (0.92, 0.42, 0.46, 1.0)
        _SDFSoftness ("SDF Smoothness", Range(0.005, 0.08)) = 0.028
        _SSSStrength ("SSS Band Strength", Range(0.0, 0.4)) = 0.16
        _HeadForward ("Head Forward (World)", Vector) = (0, 0, 1, 0)
        _HeadRight ("Head Right (World)", Vector) = (1, 0, 0, 0)
        _OutlineColor ("Outline Color", Color) = (0.20, 0.11, 0.24, 1.0)
        _OutlineWidth ("Outline Width (m)", Range(0.0, 0.004)) = 0.00085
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
            #pragma multi_compile_fog

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
            };

            TEXTURE2D(_MainTex);    SAMPLER(sampler_MainTex);
            TEXTURE2D(_FaceSDFTex); SAMPLER(sampler_FaceSDFTex);

            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST;
                half4 _ShadowTint;
                half4 _SSSColor;
                half _SDFSoftness;
                half _SSSStrength;
                float4 _HeadForward;
                float4 _HeadRight;
                half4 _OutlineColor;
                float _OutlineWidth;
            CBUFFER_END

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                OUT.positionCS = TransformObjectToHClip(IN.positionOS.xyz);
                OUT.uv = TRANSFORM_TEX(IN.uv, _MainTex);
                OUT.normalWS = TransformObjectToWorldNormal(IN.normalOS);
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                half4 alb = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, IN.uv);
                half4 sdf = SAMPLE_TEXTURE2D(_FaceSDFTex, sampler_FaceSDFTex, IN.uv);

                Light mainLight = GetMainLight();
                float2 lXZ = normalize(mainLight.direction.xz + float2(1e-5, 0.0));
                float2 fXZ = normalize(_HeadForward.xz + float2(1e-5, 0.0));
                float2 rXZ = normalize(_HeadRight.xz + float2(1e-5, 0.0));

                float fDot = dot(lXZ, fXZ);
                float rDot = dot(lXZ, rXZ);

                float sdfVal = (rDot >= 0.0) ? sdf.g : sdf.r;
                float threshold = 0.5 - 0.5 * fDot;
                float diff = sdfVal - threshold;

                float lit = smoothstep(-_SDFSoftness, _SDFSoftness, diff);
                float faceMask = sdf.b;
                float litFinal = lerp(1.0, lit, faceMask);

                float sssBand = smoothstep(_SDFSoftness * 2.2, 0.0, abs(diff)) * _SSSStrength * faceMask;
                half3 litCol = alb.rgb * lerp(half3(1.0, 1.0, 1.0), mainLight.color.rgb, 0.25);
                half3 shdCol = alb.rgb * _ShadowTint.rgb;
                half3 col = lerp(shdCol, litCol, litFinal);
                col = lerp(col, _SSSColor.rgb * alb.rgb, sssBand);
                return half4(col, alb.a);
            }
            ENDHLSL
        }

        // Delicate Inverted-Hull Anime Face Outline Pass (masked to 0 on nose/eyes, active cleanly along jaw/chin silhouette!)
        Pass
        {
            Name "FaceOutline"
            Tags { "LightMode"="SRPDefaultUnlit" }
            Cull Front
            ZWrite On
            ZTest LEqual

            HLSLPROGRAM
            #pragma vertex OutlineVert
            #pragma fragment OutlineFrag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
            };

            TEXTURE2D(_OutlineWidthMask); SAMPLER(sampler_OutlineWidthMask);

            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST;
                half4 _ShadowTint;
                half4 _SSSColor;
                half _SDFSoftness;
                half _SSSStrength;
                float4 _HeadForward;
                float4 _HeadRight;
                half4 _OutlineColor;
                float _OutlineWidth;
            CBUFFER_END

            Varyings OutlineVert(Attributes IN)
            {
                Varyings OUT;
                // Keep inner face/sclera/lashes outline == 0.0; smoothly outline jaw/cheek silhouette!
                float mask = SAMPLE_TEXTURE2D_LOD(_OutlineWidthMask, sampler_OutlineWidthMask, IN.uv, 0).r;
                float stripGuard = step(0.16, IN.uv.y);
                float3 posOS = IN.positionOS.xyz + normalize(IN.normalOS) * (_OutlineWidth * mask * stripGuard);
                OUT.positionCS = TransformObjectToHClip(posOS);
                return OUT;
            }

            half4 OutlineFrag(Varyings IN) : SV_Target
            {
                return _OutlineColor;
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On
            ZTest LEqual
            ColorMask 0
            Cull Back

            HLSLPROGRAM
            #pragma vertex ShadowVert
            #pragma fragment ShadowFrag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes { float4 positionOS : POSITION; };
            struct Varyings { float4 positionCS : SV_POSITION; };

            Varyings ShadowVert(Attributes IN)
            {
                Varyings OUT;
                OUT.positionCS = TransformObjectToHClip(IN.positionOS.xyz);
                return OUT;
            }
            half4 ShadowFrag(Varyings IN) : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
