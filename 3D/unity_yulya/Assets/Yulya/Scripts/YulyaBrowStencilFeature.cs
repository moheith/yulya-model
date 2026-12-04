using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.Universal;

namespace YulyaShowcase
{
    /// <summary>
    /// Unity 6 URP Render Graph ScriptableRendererFeature:
    /// Draws eyebrows on layer `browLayerMask` over hair bangs where Hair wrote Stencil Ref 2.
    /// Follows Unity 6 Render Graph best practices (AddRasterRenderPass, static ExecutePass,
    /// transient PassData reassigned every recording, no global state mutation, no unused inputs).
    /// </summary>
    public class YulyaBrowStencilFeature : ScriptableRendererFeature
    {
        [System.Serializable]
        public class Settings
        {
            public RenderPassEvent passEvent = RenderPassEvent.AfterRenderingOpaques;
            public LayerMask browLayerMask = 1 << 8;
            public Material browOverlayMaterial;
        }

        public Settings settings = new Settings();
        private YulyaBrowStencilPass _pass;

        public override void Create()
        {
            _pass = new YulyaBrowStencilPass(settings);
        }

        public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData renderingData)
        {
            if (settings == null || settings.browOverlayMaterial == null) return;
            if (renderingData.cameraData.cameraType == CameraType.Preview) return;
            _pass.renderPassEvent = settings.passEvent;
            renderer.EnqueuePass(_pass);
        }

        private sealed class YulyaBrowStencilPass : ScriptableRenderPass
        {
            private static readonly ShaderTagId[] ShaderTags =
            {
                new ShaderTagId("UniversalForward"),
                new ShaderTagId("SRPDefaultUnlit"),
            };

            private readonly Settings _settings;

            private sealed class PassData
            {
                public RendererListHandle rendererList;
            }

            public YulyaBrowStencilPass(Settings settings)
            {
                _settings = settings;
                profilingSampler = new ProfilingSampler("YulyaBrowOverHairStencil");
            }

            public override void RecordRenderGraph(RenderGraph renderGraph, ContextContainer frameData)
            {
                var renderingData = frameData.Get<UniversalRenderingData>();
                var cameraData = frameData.Get<UniversalCameraData>();
                var lightData = frameData.Get<UniversalLightData>();
                var resourceData = frameData.Get<UniversalResourceData>();

                if (!resourceData.activeColorTexture.IsValid() || !resourceData.activeDepthTexture.IsValid())
                    return;

                var drawSettings = RenderingUtils.CreateDrawingSettings(
                    ShaderTags[0], renderingData, cameraData, lightData, SortingCriteria.CommonOpaque);
                drawSettings.SetShaderPassName(1, ShaderTags[1]);
                drawSettings.overrideMaterial = _settings.browOverlayMaterial;
                drawSettings.overrideMaterialPassIndex = 0;

                var filterSettings = new FilteringSettings(RenderQueueRange.opaque, _settings.browLayerMask);
                var rlParams = new RendererListParams(renderingData.cullResults, drawSettings, filterSettings);

                using (var builder = renderGraph.AddRasterRenderPass<PassData>("YulyaBrowOverHairStencil", out var passData, profilingSampler))
                {
                    passData.rendererList = renderGraph.CreateRendererList(rlParams);
                    builder.UseRendererList(passData.rendererList);
                    builder.SetRenderAttachment(resourceData.activeColorTexture, 0, AccessFlags.Write);
                    builder.SetRenderAttachmentDepth(resourceData.activeDepthTexture, AccessFlags.Read);
                    builder.SetRenderFunc(static (PassData data, RasterGraphContext ctx) =>
                    {
                        ctx.cmd.DrawRendererList(data.rendererList);
                    });
                }
            }
        }
    }
}
