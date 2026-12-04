using UnityEditor;
using UnityEngine;

namespace YulyaEditor
{
    /// <summary>
    /// Enforces AAA anime character import invariants on Yulya_Unit7_Unity.fbx and linear shader maps:
    /// - ModelImporterNormals.Import (preserves Blender custom spherized split face normals)
    /// - Humanoid AnimationType + clean scale (1,1,1)
    /// - Face_SDF_16bit.png: sRGB=false, Uncompressed (RGBA16/R16), Clamp, NoMipMaps
    /// - *_ILM.png, Hair_Shift.png, Outline_WidthMask.png: sRGB=false
    /// </summary>
    public class YulyaAssetPostprocessor : AssetPostprocessor
    {
        void OnPreprocessModel()
        {
            if (!assetPath.Contains("Yulya_Unit7_Unity")) return;
            var mi = (ModelImporter)assetImporter;
            mi.importNormals = ModelImporterNormals.Import;
            mi.importTangents = ModelImporterTangents.CalculateMikk;
            mi.importBlendShapes = true;
            mi.importBlendShapeNormals = ModelImporterNormals.None;
            mi.animationType = ModelImporterAnimationType.Human;
            mi.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel;
            mi.globalScale = 1.0f;
            mi.useFileScale = true;
            mi.importCameras = false;
            mi.importLights = false;
            mi.isReadable = true;
        }

        void OnPreprocessTexture()
        {
            if (!assetPath.Contains("Assets/Yulya/Textures/")) return;
            var ti = (TextureImporter)assetImporter;

            if (assetPath.EndsWith("Face_SDF_16bit.png"))
            {
                ti.sRGBTexture = false;
                ti.textureCompression = TextureImporterCompression.Uncompressed;
                ti.mipmapEnabled = false;
                ti.wrapMode = TextureWrapMode.Clamp;
                ti.filterMode = FilterMode.Bilinear;
                ti.maxTextureSize = 2048;
                var ps = ti.GetPlatformTextureSettings("Standalone");
                ps.overridden = true;
                ps.format = TextureImporterFormat.RGBA64;
                ps.textureCompression = TextureImporterCompression.Uncompressed;
                ti.SetPlatformTextureSettings(ps);
            }
            else if (assetPath.Contains("_ILM.png") || assetPath.EndsWith("Hair_Shift.png") || assetPath.EndsWith("Outline_WidthMask.png"))
            {
                ti.sRGBTexture = false;
                ti.textureCompression = TextureImporterCompression.Uncompressed;
                ti.maxTextureSize = 4096;
            }
            else if (assetPath.EndsWith("Toon_ColorRamp_LUT.png"))
            {
                ti.sRGBTexture = true;
                ti.textureCompression = TextureImporterCompression.Uncompressed;
                ti.mipmapEnabled = false;
                ti.wrapMode = TextureWrapMode.Clamp;
            }
            else
            {
                ti.sRGBTexture = true;
                ti.maxTextureSize = 4096;
            }
        }
    }
}
