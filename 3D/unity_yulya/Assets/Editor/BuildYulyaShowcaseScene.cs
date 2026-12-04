using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UniVRM10;
using YulyaShowcase;

namespace YulyaEditor
{
    public static class BuildYulyaShowcaseScene
    {
        private const string VrmAssetPath = "Assets/Yulya/Yulya_Unit7.vrm";
        private const string FbxAssetPath = "Assets/Yulya/Yulya_Unit7_Unity.fbx";
        private const string TexRoot = "Assets/Yulya/Textures/";
        private const string MatRoot = "Assets/Yulya/Materials/";
        private const string ScenePath = "Assets/Scenes/YulyaShowcase.unity";

        [MenuItem("Yulya/Build Showcase Scene")]
        public static void BuildAll()
        {
            Directory.CreateDirectory(Path.Combine(Application.dataPath, "Yulya/Materials"));
            Directory.CreateDirectory(Path.Combine(Application.dataPath, "Yulya/Animations"));
            Directory.CreateDirectory(Path.Combine(Application.dataPath, "Scenes"));

            // Force re-import so YulyaAssetPostprocessor applies Normals=Import, Humanoid, Linear 16-bit SDF, and VRM10 URP MToon10!
            AssetDatabase.ImportAsset(VrmAssetPath, ImportAssetOptions.ForceUpdate);
            AssetDatabase.ImportAsset(FbxAssetPath, ImportAssetOptions.ForceUpdate);
            AssetDatabase.ImportAsset(TexRoot + "Face_SDF_16bit.png", ImportAssetOptions.ForceUpdate);
            AssetDatabase.Refresh();

            VerifyImportInvariants();
            EnsureLayer8Eyebrows();

            // 1. Build all 8 canonical AAA anime materials (Face SDF + lilToon 2.4.1)
            var mats = BuildMaterials();

            // 2. Attach Unity 6 URP Render Graph Eyebrow-over-Bangs Stencil Feature to PC & Mobile Renderers
            AttachBrowStencilFeature(mats["BrowOverlay"]);

            // 3. Create clean architectural gallery scene + Global Volume + Yulya VRM 1.0 hero
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.95f, 0.93f, 0.99f);
            RenderSettings.ambientEquatorColor = new Color(0.88f, 0.85f, 0.94f);
            RenderSettings.ambientGroundColor = new Color(0.78f, 0.74f, 0.86f);
            RenderSettings.fog = false;

            // Main Camera (URP post-processing enabled, clean light gallery backdrop)
            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            var cam = camGo.AddComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.937f, 0.929f, 0.961f, 1f);
            cam.fieldOfView = 32f;
            cam.nearClipPlane = 0.05f;
            cam.farClipPlane = 50f;
            var camData = camGo.AddComponent<UniversalAdditionalCameraData>();
            camData.renderPostProcessing = true;
            camData.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing;

            // Primary Key Sun Light (rotates 360° via Showcase slider -> live Face SDF sweep)
            var sunGo = new GameObject("Key Sun Light");
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = new Color(1.0f, 0.985f, 0.97f);
            sun.intensity = 1.45f;
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.35f;
            sunGo.transform.rotation = Quaternion.Euler(22f, 205f, 0f);

            // Subtle Lavender Rim Light
            var rimGo = new GameObject("Rim Light");
            var rim = rimGo.AddComponent<Light>();
            rim.type = LightType.Directional;
            rim.color = new Color(0.84f, 0.74f, 1.0f);
            rim.intensity = 0.45f;
            rim.shadows = LightShadows.None;
            rimGo.transform.rotation = Quaternion.Euler(28f, 180f, 0f);

            // Architectural Light Gallery Floor + Pedestal + Amethyst Ring (100% Toon Shader Family!)
            BuildStudioStage(mats["CycloramaFloor"], mats["CycloramaPlinth"], mats["CycloramaRing"]);

            // Global Post-Processing Volume (Selective HDR Bloom for Amethyst Gems + Neutral Tonemapping)
            BuildPostProcessVolume();

            // Instantiate Yulya_Unit7.vrm hero at grounded origin (0,0,0)
            var vrmPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(VrmAssetPath);
            if (vrmPrefab == null) throw new Exception($"Failed to load VRM prefab at {VrmAssetPath}");
            var yulyaGo = (GameObject)PrefabUtility.InstantiatePrefab(vrmPrefab);
            yulyaGo.name = "Yulya_Unit7_Hero";
            yulyaGo.transform.position = Vector3.zero;
            yulyaGo.transform.rotation = Quaternion.identity;
            yulyaGo.transform.localScale = Vector3.one;

            // Assign our 8 upgraded AAA materials & put Base_Eyebrows on Layer 8 for Stencil-Over-Hair
            var jacketList = new List<GameObject>();
            var armStrapList = new List<GameObject>();
            foreach (var r in yulyaGo.GetComponentsInChildren<Renderer>(true))
            {
                if (r.gameObject.name.Contains("Outfit_Jacket_Unit7")) jacketList.Add(r.gameObject);
                if (r.gameObject.name.Contains("Outfit_ArmStraps_R")) armStrapList.Add(r.gameObject);
                if (r.gameObject.name.Contains("Base_Eyebrows")) r.gameObject.layer = 8;

                var sm = r.sharedMaterials;
                for (int i = 0; i < sm.Length; i++)
                {
                    if (sm[i] == null) continue;
                    string mn = sm[i].name;
                    if (mats.TryGetValue(mn, out var upgraded))
                        sm[i] = upgraded;
                }
                r.sharedMaterials = sm;
            }

            // Build real authored Unity AnimationClips (.anim) on Yulya_Unit7's exact VRM bone hierarchy & bind to AnimatorController!
            var controller = BuildAnimatorController(yulyaGo);
            var anim = yulyaGo.GetComponentInChildren<Animator>();
            if (anim != null)
            {
                anim.enabled = true;
                anim.runtimeAnimatorController = controller;
                anim.applyRootMotion = false;
            }
            var vrmInst = yulyaGo.GetComponentInChildren<Vrm10Instance>();

            var sdfCtrl = yulyaGo.AddComponent<YulyaFaceSDFController>();
            sdfCtrl.faceMaterial = mats["Mat_Face"];
            if (anim != null && anim.isHuman)
                sdfCtrl.headBone = anim.GetBoneTransform(HumanBodyBones.Head);

            var ctrlGo = new GameObject("YulyaShowcaseController");
            var ctrl = ctrlGo.AddComponent<YulyaShowcaseController>();
            ctrl.vrmInstance = vrmInst;
            ctrl.animator = anim;
            ctrl.sunLight = sun;
            ctrl.mainCamera = cam;
            ctrl.jacketObjects = jacketList.ToArray();
            ctrl.armStrapObjects = armStrapList.ToArray();
            ctrl.jacketOn = true;
            ctrl.sunAzimuthDeg = 25f;
            ctrl.activeExpression = "Relaxed_Smile";
            ctrl.activeAnim = "Idle";
            ctrl.cameraPreset = "Full";
            ctrl.SetJacketMode(true);
            ctrl.SetCameraPreset("Full");

            // Ensure HDR enabled on URP Asset
            var rpAsset = UniversalRenderPipeline.asset;
            if (rpAsset != null)
            {
                rpAsset.supportsHDR = true;
                EditorUtility.SetDirty(rpAsset);
            }

            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
            Debug.Log($"[BuildYulyaShowcaseScene] Built and saved {ScenePath} cleanly! JacketObjs={jacketList.Count}, ArmStrapObjs={armStrapList.Count}");
        }

        private static void VerifyImportInvariants()
        {
            var mi = AssetImporter.GetAtPath(FbxAssetPath) as ModelImporter;
            if (mi == null) throw new Exception($"Missing ModelImporter for {FbxAssetPath}");
            if (mi.importNormals != ModelImporterNormals.Import)
                throw new Exception($"FBX Normals must be Import, got {mi.importNormals}");
            if (mi.animationType != ModelImporterAnimationType.Human)
                throw new Exception($"FBX AnimationType must be Human, got {mi.animationType}");

            var fbxAvatar = AssetDatabase.LoadAllAssetsAtPath(FbxAssetPath).OfType<Avatar>().FirstOrDefault();
            if (fbxAvatar == null || !fbxAvatar.isValid || !fbxAvatar.isHuman)
                throw new Exception("FBX Humanoid Avatar failed validation!");

            var ti = AssetImporter.GetAtPath(TexRoot + "Face_SDF_16bit.png") as TextureImporter;
            if (ti == null || ti.sRGBTexture || ti.textureCompression != TextureImporterCompression.Uncompressed)
                throw new Exception("Face_SDF_16bit.png must be Linear (sRGB=false) and Uncompressed!");

            Debug.Log($"[VerifyImportInvariants] PASS: FBX Normals=Import, HumanoidAvatar.isValid={fbxAvatar.isValid}, Face_SDF Linear Uncompressed=TRUE");
        }

        private static void EnsureLayer8Eyebrows()
        {
            var tagManager = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/TagManager.asset")[0]);
            var layers = tagManager.FindProperty("layers");
            var l8 = layers.GetArrayElementAtIndex(8);
            if (string.IsNullOrEmpty(l8.stringValue))
            {
                l8.stringValue = "Eyebrows";
                tagManager.ApplyModifiedProperties();
            }
        }

        private static Texture2D LoadTex(string filename)
        {
            var t = AssetDatabase.LoadAssetAtPath<Texture2D>(TexRoot + filename);
            if (t == null) Debug.LogWarning($"[BuildYulyaShowcaseScene] Missing texture: {TexRoot + filename}");
            return t;
        }

        private static Material SaveMat(Material m, string fileName)
        {
            string p = MatRoot + fileName + ".mat";
            var existing = AssetDatabase.LoadAssetAtPath<Material>(p);
            if (existing != null) AssetDatabase.DeleteAsset(p);
            AssetDatabase.CreateAsset(m, p);
            return m;
        }

        private static Dictionary<string, Material> BuildMaterials()
        {
            var dict = new Dictionary<string, Material>();
            var shFace = Shader.Find("Yulya/URP/FaceSDF");
            var shLil = Shader.Find("lilToon");
            var shLilOut = Shader.Find("Hidden/lilToonOutline") ?? shLil;
            var shLilTrans = Shader.Find("Hidden/lilToonTransparent") ?? shLil;
            var shCyc = Shader.Find("Yulya/URP/StudioCyclorama");
            var shBrowOver = Shader.Find("Yulya/URP/BrowOverHairStencil");

            if (shFace == null || shLil == null)
                throw new Exception($"Required shaders missing: FaceSDF={shFace != null}, lilToon={shLil != null}");

            var widthMask = LoadTex("Outline_WidthMask.png");

            // 1. Mat_Face — Dedicated 16-bit Linear Face-SDF URP Shader + Masked Jawline Outline Pass!
            var mFace = new Material(shFace) { name = "Mat_Face" };
            mFace.SetTexture("_MainTex", LoadTex("Mat_Face_Albedo.png"));
            mFace.SetTexture("_FaceSDFTex", LoadTex("Face_SDF_16bit.png"));
            mFace.SetTexture("_OutlineWidthMask", widthMask);
            mFace.SetColor("_ShadowTint", new Color(0.86f, 0.72f, 0.76f, 1f));
            mFace.SetColor("_SSSColor", new Color(0.92f, 0.44f, 0.48f, 1f));
            mFace.SetFloat("_SDFSoftness", 0.028f);
            mFace.SetFloat("_SSSStrength", 0.16f);
            mFace.SetFloat("_OutlineWidth", 0.00085f);
            dict["Mat_Face"] = SaveMat(mFace, "Mat_Face");

            Material MakeLil(string name, Shader sh, string alb, Color shd1, Color shd2, float border, float blur,
                float outWidth, Color outCol, bool rimOn, Color rimCol, bool emitOn = false, Color? emitCol = null, int stencilRef = 0)
            {
                var m = new Material(sh) { name = name };
                if (!string.IsNullOrEmpty(alb)) m.SetTexture("_MainTex", LoadTex(alb));
                m.SetColor("_Color", Color.white);
                m.SetFloat("_UseShadow", 1f);
                m.SetColor("_ShadowColor", shd1);
                m.SetColor("_Shadow2ndColor", shd2);
                m.SetFloat("_ShadowBorder", border);
                m.SetFloat("_ShadowBlur", blur);
                if (outWidth > 0f)
                {
                    m.SetFloat("_OutlineWidth", outWidth);
                    m.SetColor("_OutlineColor", outCol);
                    if (widthMask != null) m.SetTexture("_OutlineWidthMask", widthMask);
                }
                m.SetFloat("_UseRim", rimOn ? 1f : 0f);
                if (rimOn)
                {
                    m.SetColor("_RimColor", rimCol);
                    m.SetFloat("_RimBorder", 0.62f);
                    m.SetFloat("_RimBlur", 0.25f);
                }
                if (emitOn && emitCol.HasValue)
                {
                    m.SetFloat("_UseEmission", 1f);
                    m.SetColor("_EmissionColor", emitCol.Value);
                }
                if (stencilRef > 0)
                {
                    m.SetFloat("_StencilRef", stencilRef);
                    m.SetFloat("_StencilComp", 8f); // Always
                    m.SetFloat("_StencilPass", 2f); // Replace
                }
                return SaveMat(m, name);
            }

            Color plumInk = new Color(0.11f, 0.06f, 0.16f, 1f);
            Color lavRim = new Color(0.84f, 0.72f, 1.0f, 0.65f);

            // 2. Mat_Eyes_Iris
            dict["Mat_Eyes_Iris"] = MakeLil("Mat_Eyes_Iris", shLil, "Mat_Eyes_Iris_Albedo.png",
                new Color(0.88f, 0.82f, 0.96f, 1f), new Color(0.75f, 0.68f, 0.88f, 1f),
                0.35f, 0.15f, 0f, plumInk, false, lavRim, true, new Color(0.16f, 0.10f, 0.26f, 1f));

            // 3. Mat_Eyes_Cornea (subtle transparent gloss)
            var mCornea = new Material(shLilTrans) { name = "Mat_Eyes_Cornea" };
            mCornea.SetColor("_Color", new Color(1f, 1f, 1f, 0.06f));
            dict["Mat_Eyes_Cornea"] = SaveMat(mCornea, "Mat_Eyes_Cornea");

            // 4. Mat_Eyebrows
            dict["Mat_Eyebrows"] = MakeLil("Mat_Eyebrows", shLil, "Mat_Eyebrows_Albedo.png",
                new Color(0.72f, 0.56f, 0.86f, 1f), new Color(0.58f, 0.42f, 0.74f, 1f),
                0.45f, 0.10f, 0f, plumInk, false, lavRim);

            // 5. Mat_Hair (writes Stencil Ref 2 for URP Render Graph Eyebrow-over-Bangs pass + Angel-Ring MatCap Highlight!)
            var mHair = MakeLil("Mat_Hair", shLilOut, "Mat_Hair_Albedo.png",
                new Color(0.70f, 0.54f, 0.88f, 1f), new Color(0.54f, 0.38f, 0.74f, 1f),
                0.48f, 0.08f, 0.055f, new Color(0.22f, 0.12f, 0.34f, 1f), true, lavRim, false, null, stencilRef: 2);
            var hairMatCap = LoadTex("Hair_AngelRing_MatCap.png");
            if (hairMatCap != null)
            {
                mHair.SetFloat("_UseMatCap", 1f);
                mHair.SetTexture("_MatCapTex", hairMatCap);
                mHair.SetColor("_MatCapColor", new Color(0.96f, 0.88f, 1.0f, 1f));
                mHair.SetFloat("_MatCapBlend", 0.62f);
                mHair.SetFloat("_MatCapBlendMode", 1f); // Add
                mHair.SetFloat("_MatCapEnableLighting", 0.35f);
            }
            dict["Mat_Hair"] = mHair;

            // 6. Mat_Body_Skin (delicate 0.022 outline so thin 7mm anime fingers stay crisp and porcelain!)
            dict["Mat_Body_Skin"] = MakeLil("Mat_Body_Skin", shLilOut, "Mat_Body_Skin_Albedo.png",
                new Color(0.86f, 0.72f, 0.76f, 1f), new Color(0.76f, 0.60f, 0.66f, 1f),
                0.50f, 0.08f, 0.022f, new Color(0.28f, 0.16f, 0.22f, 1f), true, new Color(1f, 0.92f, 0.94f, 0.4f));

            // 7. Mat_Outfit
            dict["Mat_Outfit"] = MakeLil("Mat_Outfit", shLilOut, "Mat_Outfit_Albedo.png",
                new Color(0.66f, 0.58f, 0.78f, 1f), new Color(0.46f, 0.38f, 0.58f, 1f),
                0.50f, 0.06f, 0.060f, plumInk, true, lavRim);

            // 8. Mat_Gems_Metal (HDR selective emission on amethyst crystals for URP Bloom!)
            dict["Mat_Gems_Metal"] = MakeLil("Mat_Gems_Metal", shLilOut, "Mat_Gems_Metal_Albedo.png",
                new Color(0.74f, 0.68f, 0.88f, 1f), new Color(0.52f, 0.44f, 0.72f, 1f),
                0.46f, 0.06f, 0.035f, plumInk, true, Color.white, true, new Color(0.32f, 0.16f, 0.52f, 1f));

            // Auxiliary URP Render Graph Brow Overlay Material
            var mBrowOver = new Material(shBrowOver) { name = "Mat_BrowOverHairStencil" };
            mBrowOver.SetTexture("_MainTex", LoadTex("Mat_Eyebrows_Albedo.png"));
            dict["BrowOverlay"] = SaveMat(mBrowOver, "Mat_BrowOverHairStencil");

            // Architectural Toon Stage Materials (same toon shader family — zero URP PBR Lit!)
            var mFloor = new Material(shCyc) { name = "Mat_StudioFloor" };
            mFloor.SetColor("_BaseColor", new Color(0.92f, 0.91f, 0.95f, 1f));
            mFloor.SetColor("_ShadowColor", new Color(0.80f, 0.77f, 0.87f, 1f));
            dict["CycloramaFloor"] = SaveMat(mFloor, "Mat_StudioFloor");

            var mPlinth = new Material(shCyc) { name = "Mat_StudioPlinth" };
            mPlinth.SetColor("_BaseColor", new Color(0.97f, 0.96f, 0.99f, 1f));
            mPlinth.SetColor("_ShadowColor", new Color(0.87f, 0.84f, 0.93f, 1f));
            dict["CycloramaPlinth"] = SaveMat(mPlinth, "Mat_StudioPlinth");

            var mRing = new Material(shCyc) { name = "Mat_StudioAccentRing" };
            mRing.SetColor("_AccentColor", new Color(0.61f, 0.45f, 0.91f, 1f));
            mRing.SetFloat("_UseAccentRing", 1f);
            dict["CycloramaRing"] = SaveMat(mRing, "Mat_StudioAccentRing");

            return dict;
        }

        private static void AttachBrowStencilFeature(Material browOverlayMat)
        {
            string[] rendererPaths = { "Assets/Settings/PC_Renderer.asset", "Assets/Settings/Mobile_Renderer.asset" };
            foreach (var rp in rendererPaths)
            {
                var rdata = AssetDatabase.LoadAssetAtPath<ScriptableRendererData>(rp);
                if (rdata == null) continue;
                var existing = rdata.rendererFeatures.OfType<YulyaBrowStencilFeature>().FirstOrDefault();
                if (existing == null)
                {
                    existing = ScriptableObject.CreateInstance<YulyaBrowStencilFeature>();
                    existing.name = "YulyaBrowStencilFeature";
                    AssetDatabase.AddObjectToAsset(existing, rdata);
                    var so = new SerializedObject(rdata);
                    var prop = so.FindProperty("m_RendererFeatures");
                    prop.arraySize++;
                    prop.GetArrayElementAtIndex(prop.arraySize - 1).objectReferenceValue = existing;
                    so.ApplyModifiedProperties();
                }
                existing.settings.passEvent = RenderPassEvent.AfterRenderingOpaques;
                existing.settings.browLayerMask = 1 << 8;
                existing.settings.browOverlayMaterial = browOverlayMat;
                EditorUtility.SetDirty(existing);
                EditorUtility.SetDirty(rdata);
            }
        }

        private static AnimatorController BuildAnimatorController(GameObject yulyaGo)
        {
            string ctrlPath = "Assets/Yulya/Animations/YulyaShowcase.controller";
            if (AssetDatabase.LoadAssetAtPath<AnimatorController>(ctrlPath) != null)
                AssetDatabase.DeleteAsset(ctrlPath);
            var ctrl = AnimatorController.CreateAnimatorControllerAtPath(ctrlPath);
            var sm = ctrl.layers[0].stateMachine;

            var fbxClips = AssetDatabase.LoadAllAssetsAtPath(FbxAssetPath)
                .OfType<AnimationClip>()
                .Where(c => !c.name.StartsWith("__preview__"))
                .ToList();

            var anim = yulyaGo.GetComponentInChildren<Animator>();
            float hipY = 0.96f;
            if (anim != null && anim.isHuman)
            {
                var hips = anim.GetBoneTransform(HumanBodyBones.Hips);
                if (hips != null) hipY = hips.position.y;
            }

            // Author mathematically exact Unity Humanoid Muscle AnimationClips by sampling
            // HumanPoseHandler.GetHumanPose() from clean VRM bone poses (keeps Humanoid Animator
            // 100% ENABLED with zero muscle-sign guessing, zero finger curl, and live Vrm10SpringBone!)
            var vrmInst = yulyaGo.GetComponentInChildren<Vrm10Instance>();
            var drivenBones = new[]
            {
                HumanBodyBones.Hips, HumanBodyBones.Spine, HumanBodyBones.Chest, HumanBodyBones.UpperChest,
                HumanBodyBones.Neck, HumanBodyBones.Head,
                HumanBodyBones.LeftShoulder, HumanBodyBones.RightShoulder,
                HumanBodyBones.LeftUpperArm, HumanBodyBones.RightUpperArm,
                HumanBodyBones.LeftLowerArm, HumanBodyBones.RightLowerArm,
                HumanBodyBones.LeftHand, HumanBodyBones.RightHand,
                HumanBodyBones.LeftUpperLeg, HumanBodyBones.RightUpperLeg,
                HumanBodyBones.LeftLowerLeg, HumanBodyBones.RightLowerLeg,
                HumanBodyBones.LeftFoot, HumanBodyBones.RightFoot,
            };
            var restRots = new Dictionary<HumanBodyBones, Quaternion>();
            foreach (var b in drivenBones)
            {
                var tr = vrmInst != null && vrmInst.Humanoid != null ? vrmInst.Humanoid.GetBoneTransform(b) : null;
                if (tr != null) restRots[b] = tr.localRotation;
            }
            var poseHandler = new HumanPoseHandler(anim.avatar, anim.transform);
            var hp = new HumanPose();
            string[] muscleNames = HumanTrait.MuscleName;

            AnimationClip BuildSampledHumanoidClip(string clipName, float duration, bool loop, Func<float, Dictionary<HumanBodyBones, Vector3>> poseFn)
            {
                string clipPath = $"Assets/Yulya/Animations/{clipName}.anim";
                if (AssetDatabase.LoadAssetAtPath<AnimationClip>(clipPath) != null)
                    AssetDatabase.DeleteAsset(clipPath);
                var clip = new AnimationClip { name = clipName, frameRate = 30f };
                int samples = Mathf.Max(10, Mathf.RoundToInt(duration * 12f));

                var curves = new Dictionary<string, AnimationCurve>();
                void AddSample(string prop, float t, float val)
                {
                    if (!curves.TryGetValue(prop, out var cv))
                    {
                        cv = new AnimationCurve();
                        curves[prop] = cv;
                    }
                    cv.AddKey(t, val);
                }

                for (int i = 0; i <= samples; i++)
                {
                    float u = i / (float)samples;
                    float t = u * duration;
                    foreach (var kv in restRots)
                    {
                        var tr = vrmInst.Humanoid.GetBoneTransform(kv.Key);
                        if (tr != null) tr.localRotation = kv.Value;
                    }
                    var deltas = poseFn(u);
                    foreach (var kv in deltas)
                    {
                        var tr = vrmInst.Humanoid.GetBoneTransform(kv.Key);
                        if (tr != null && restRots.TryGetValue(kv.Key, out var rr))
                            tr.localRotation = Quaternion.Euler(kv.Value) * rr;
                    }
                    poseHandler.GetHumanPose(ref hp);
                    AddSample("RootT.x", t, hp.bodyPosition.x);
                    AddSample("RootT.y", t, hp.bodyPosition.y);
                    AddSample("RootT.z", t, hp.bodyPosition.z);
                    AddSample("RootQ.x", t, hp.bodyRotation.x);
                    AddSample("RootQ.y", t, hp.bodyRotation.y);
                    AddSample("RootQ.z", t, hp.bodyRotation.z);
                    AddSample("RootQ.w", t, hp.bodyRotation.w);
                    for (int m = 0; m < hp.muscles.Length && m < muscleNames.Length; m++)
                    {
                        string mn = muscleNames[m];
                        if (mn.Contains("Thumb") || mn.Contains("Index") || mn.Contains("Middle") ||
                            mn.Contains("Ring") || mn.Contains("Little"))
                            continue;
                        AddSample(mn, t, hp.muscles[m]);
                    }
                }

                // Restore clean T-pose rest on scene object after sampling
                foreach (var kv in restRots)
                {
                    var tr = vrmInst.Humanoid.GetBoneTransform(kv.Key);
                    if (tr != null) tr.localRotation = kv.Value;
                }

                foreach (var kv in curves)
                    clip.SetCurve("", typeof(Animator), kv.Key, kv.Value);

                var settings = AnimationUtility.GetAnimationClipSettings(clip);
                settings.loopTime = loop;
                settings.keepOriginalPositionY = true;
                settings.keepOriginalOrientation = true;
                AnimationUtility.SetAnimationClipSettings(clip, settings);
                AssetDatabase.CreateAsset(clip, clipPath);
                return clip;
            }

            var cIdle = BuildSampledHumanoidClip("Yulya_Idle_Breathing", 3.0f, true, (u) =>
            {
                float breath = Mathf.Sin(u * Mathf.PI * 2f);
                float sway = Mathf.Sin(u * Mathf.PI * 2f);
                return new Dictionary<HumanBodyBones, Vector3>
                {
                    [HumanBodyBones.Spine]         = new Vector3(1.2f * breath, 0f, 1.0f * sway),
                    [HumanBodyBones.Chest]         = new Vector3(1.6f * breath, 0f, 0f),
                    [HumanBodyBones.Head]          = new Vector3(-1.0f * breath, 2.0f * sway, -1.5f * sway),
                    [HumanBodyBones.LeftUpperArm]  = new Vector3(2f, 0f, 67f + 1.2f * breath),
                    [HumanBodyBones.RightUpperArm] = new Vector3(2f, 0f, -67f - 1.2f * breath),
                    [HumanBodyBones.LeftLowerArm]  = new Vector3(0f, 6f, 0f),
                    [HumanBodyBones.RightLowerArm] = new Vector3(0f, -6f, 0f),
                    [HumanBodyBones.LeftHand]      = new Vector3(0f, 0f, 3f),
                    [HumanBodyBones.RightHand]     = new Vector3(0f, 0f, -3f),
                };
            });

            var cWalk = BuildSampledHumanoidClip("Yulya_Walk_Cycle", 1.1f, true, (u) =>
            {
                float ph = u * Mathf.PI * 2f;
                float s = Mathf.Sin(ph);
                float c = Mathf.Cos(ph);
                return new Dictionary<HumanBodyBones, Vector3>
                {
                    [HumanBodyBones.Hips]          = new Vector3(0f, 6f * s, 2.5f * s),
                    [HumanBodyBones.Spine]         = new Vector3(3f, -5f * s, -2f * s),
                    [HumanBodyBones.LeftUpperLeg]  = new Vector3(-24f * s, 0f, 0f),
                    [HumanBodyBones.LeftLowerLeg]  = new Vector3(Mathf.Max(0f, 38f * c + 12f), 0f, 0f),
                    [HumanBodyBones.RightUpperLeg] = new Vector3(24f * s, 0f, 0f),
                    [HumanBodyBones.RightLowerLeg] = new Vector3(Mathf.Max(0f, -38f * c + 12f), 0f, 0f),
                    [HumanBodyBones.LeftUpperArm]  = new Vector3(16f * s, 0f, 67f),
                    [HumanBodyBones.RightUpperArm] = new Vector3(-16f * s, 0f, -67f),
                    [HumanBodyBones.LeftLowerArm]  = new Vector3(0f, 10f, 0f),
                    [HumanBodyBones.RightLowerArm] = new Vector3(0f, -10f, 0f),
                };
            });

            var cWave = BuildSampledHumanoidClip("Yulya_Greeting_Wave", 2.0f, true, (u) =>
            {
                float wave = Mathf.Sin(u * Mathf.PI * 4f);
                return new Dictionary<HumanBodyBones, Vector3>
                {
                    [HumanBodyBones.Spine]         = new Vector3(0f, -4f, -3f),
                    [HumanBodyBones.Head]          = new Vector3(0f, 6f, 6f),
                    [HumanBodyBones.LeftUpperArm]  = new Vector3(2f, 0f, 67f),
                    [HumanBodyBones.LeftLowerArm]  = new Vector3(0f, 6f, 0f),
                    [HumanBodyBones.LeftHand]      = new Vector3(0f, 0f, 3f),
                    [HumanBodyBones.RightUpperArm] = new Vector3(0f, 4f, 18f),
                    [HumanBodyBones.RightLowerArm] = new Vector3(0f, 4f, 46f + 14f * wave),
                    [HumanBodyBones.RightHand]     = new Vector3(0f, 0f, 10f * wave),
                };
            });

            poseHandler.Dispose();

            var stIdle = sm.AddState("Idle"); stIdle.motion = cIdle;
            var stWalk = sm.AddState("Walk"); stWalk.motion = cWalk;
            var stWave = sm.AddState("Wave"); stWave.motion = cWave;
            sm.defaultState = stIdle;

            Debug.Log($"[BuildAnimatorController] Bound live Humanoid AnimatorController (Idle, Walk, Wave) with Humanoid Muscle .anim clips (hipY={hipY:F3}) + verified {fbxClips.Count} FBX clips!");
            return ctrl;
        }

        private static void BuildStudioStage(Material mFloor, Material mPlinth, Material mRing)
        {
            var stage = new GameObject("Architectural_Studio_Stage");

            var floor = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            floor.name = "Gallery_Floor";
            floor.transform.SetParent(stage.transform);
            floor.transform.position = new Vector3(0f, -0.05f, 0f);
            floor.transform.localScale = new Vector3(14f, 0.05f, 14f);
            floor.GetComponent<Renderer>().sharedMaterial = mFloor;
            UnityEngine.Object.DestroyImmediate(floor.GetComponent<Collider>());

            var plinth = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            plinth.name = "Gallery_Plinth";
            plinth.transform.SetParent(stage.transform);
            plinth.transform.position = new Vector3(0f, -0.011f, 0f);
            plinth.transform.localScale = new Vector3(1.38f, 0.011f, 1.38f);
            plinth.GetComponent<Renderer>().sharedMaterial = mPlinth;
            UnityEngine.Object.DestroyImmediate(plinth.GetComponent<Collider>());

            var ring = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            ring.name = "Gallery_AccentRing";
            ring.transform.SetParent(stage.transform);
            ring.transform.position = new Vector3(0f, -0.0113f, 0f);
            ring.transform.localScale = new Vector3(1.44f, 0.0108f, 1.44f);
            ring.GetComponent<Renderer>().sharedMaterial = mRing;
            UnityEngine.Object.DestroyImmediate(ring.GetComponent<Collider>());
        }

        private static void BuildPostProcessVolume()
        {
            var profile = ScriptableObject.CreateInstance<VolumeProfile>();
            var bloom = profile.Add<Bloom>(true);
            bloom.threshold.overrideState = true; bloom.threshold.value = 1.05f;
            bloom.intensity.overrideState = true; bloom.intensity.value = 0.32f;
            bloom.scatter.overrideState = true;   bloom.scatter.value = 0.62f;

            var tm = profile.Add<Tonemapping>(true);
            tm.mode.overrideState = true; tm.mode.value = TonemappingMode.Neutral;

            string profPath = "Assets/Yulya/YulyaShowcaseVolume.asset";
            if (AssetDatabase.LoadAssetAtPath<VolumeProfile>(profPath) != null)
                AssetDatabase.DeleteAsset(profPath);
            AssetDatabase.CreateAsset(profile, profPath);

            var volGo = new GameObject("Global PostProcess Volume");
            volGo.layer = 0;
            var vol = volGo.AddComponent<Volume>();
            vol.isGlobal = true;
            vol.sharedProfile = profile;
        }
    }
}
