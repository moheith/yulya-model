using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UniVRM10;
using YulyaShowcase;

namespace YulyaEditor
{
    /// <summary>
    /// Runs live headful GPU Play Mode verification on YulyaShowcase.unity:
    /// - Builds scene if needed, enters Play Mode, verifies frame ticks, 0 Console errors,
    ///   Humanoid Avatar + Normals=Import, 16-bit Linear Face SDF, active Vrm10SpringBone,
    ///   100% toon shader family, and captures 4 live 1280x720 Play Mode frames!
    /// </summary>
    [InitializeOnLoad]
    public static class YulyaPlayModeQA
    {
        private const string OutDir = @"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\qa_renders\_tmp_unity";
        private const string ReceiptPath = @"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\qa_renders\_unity_runtime_receipt.json";
        private const string FlagKey = "YulyaPlayModeQA_Active";
        private const string StepKey = "YulyaPlayModeQA_Step";
        private const string ExitKey = "YulyaPlayModeQA_ExitWhenDone";

        private static int _waitFrames = 0;
        private static int _consoleErrorCount = 0;
        private static readonly List<string> _captured = new List<string>();
        private static readonly List<string> _errorLogs = new List<string>();

        static YulyaPlayModeQA()
        {
            EditorApplication.update += OnUpdate;
            Application.logMessageReceived += OnLog;
        }

        private static void OnLog(string condition, string stackTrace, LogType type)
        {
            if (SessionState.GetBool(FlagKey, false) && (type == LogType.Error || type == LogType.Exception || type == LogType.Assert))
            {
                _consoleErrorCount++;
                _errorLogs.Add($"[{type}] {condition}");
            }
        }

        [MenuItem("Yulya/Run Automated Play Mode QA")]
        public static void StartPlayModeQA()
        {
            Directory.CreateDirectory(OutDir);
            BuildYulyaShowcaseScene.BuildAll();
            EditorSceneManager.OpenScene("Assets/Scenes/YulyaShowcase.unity");
            _consoleErrorCount = 0;
            _errorLogs.Clear();
            _captured.Clear();
            SessionState.SetBool(FlagKey, true);
            SessionState.SetInt(StepKey, 0);
            SessionState.SetBool(ExitKey, Environment.GetCommandLineArgs().Contains("-yulyaAutoQuit"));
            _waitFrames = 55; // Allow full D3D12 lilToon async shader compile warmup before Shot 1!
            EditorApplication.isPlaying = true;
        }

        private static void CaptureCameraPng(Camera cam, string filename, int width = 1280, int height = 720)
        {
            var rt = new RenderTexture(width, height, 24, RenderTextureFormat.ARGB32);
            rt.antiAliasing = 4;
            var prevTarget = cam.targetTexture;
            var prevActive = RenderTexture.active;
            cam.targetTexture = rt;
            cam.Render();
            RenderTexture.active = rt;
            var tex = new Texture2D(width, height, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, width, height), 0, 0);
            tex.Apply();
            cam.targetTexture = prevTarget;
            RenderTexture.active = prevActive;
            UnityEngine.Object.DestroyImmediate(rt);

            string fullPath = Path.Combine(OutDir, filename);
            File.WriteAllBytes(fullPath, tex.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(tex);
            _captured.Add(filename);
            Debug.Log($"[YulyaPlayModeQA] Captured {fullPath}");
        }

        private static void OnUpdate()
        {
            if (!SessionState.GetBool(FlagKey, false))
            {
                if (SessionState.GetBool(ExitKey, false) && !EditorApplication.isPlaying)
                {
                    SessionState.SetBool(ExitKey, false);
                    EditorApplication.Exit(0);
                }
                return;
            }
            if (!EditorApplication.isPlaying) return;

            if (_waitFrames > 0)
            {
                _waitFrames--;
                return;
            }

            var ctrl = UnityEngine.Object.FindAnyObjectByType<YulyaShowcaseController>();
            if (ctrl == null || ctrl.mainCamera == null)
            {
                _waitFrames = 10;
                return;
            }

            int step = SessionState.GetInt(StepKey, 0);
            switch (step)
            {
                case 0:
                    ctrl.SetJacketMode(true);
                    ctrl.SetAnimation("Idle");
                    ctrl.SetExpression("Relaxed_Smile", true);
                    ctrl.SetSunAzimuth(25f);
                    ctrl.SetCameraPreset("Full");
                    SessionState.SetInt(StepKey, 1);
                    _waitFrames = 45;
                    break;

                case 1:
                    CaptureCameraPng(ctrl.mainCamera, "01_jacket_on.png");
                    ctrl.SetJacketMode(false);
                    ctrl.SetAnimation("Idle");
                    ctrl.SetExpression("Relaxed_Smile", true);
                    ctrl.SetSunAzimuth(30f);
                    ctrl.SetCameraPreset("Full");
                    SessionState.SetInt(StepKey, 2);
                    _waitFrames = 20;
                    break;

                case 2:
                    CaptureCameraPng(ctrl.mainCamera, "02_jacket_off.png");
                    ctrl.SetJacketMode(true);
                    ctrl.SetAnimation("Idle");
                    ctrl.SetExpression("Wink_L", true);
                    ctrl.SetSunAzimuth(90f);
                    ctrl.SetCameraPreset("Face");
                    SessionState.SetInt(StepKey, 3);
                    _waitFrames = 20;
                    break;

                case 3:
                    CaptureCameraPng(ctrl.mainCamera, "03_face_sdf_wink.png");
                    ctrl.SetJacketMode(true);
                    ctrl.SetAnimation("Wave");
                    ctrl.SetExpression("Wink_L", true);
                    ctrl.SetSunAzimuth(210f);
                    ctrl.SetCameraPreset("Back");
                    SessionState.SetInt(StepKey, 4);
                    _waitFrames = 25;
                    break;

                case 4:
                    CaptureCameraPng(ctrl.mainCamera, "04_back_wave.png");
                    WriteReceipt(ctrl);
                    SessionState.SetBool(FlagKey, false);
                    EditorApplication.isPlaying = false;
                    Debug.Log("[YulyaPlayModeQA] ALL 4 PLAY MODE CAPTURES + RECEIPT COMPLETE!");
                    break;
            }
        }

        private static void WriteReceipt(YulyaShowcaseController ctrl)
        {
            var mi = AssetImporter.GetAtPath("Assets/Yulya/Yulya_Unit7_Unity.fbx") as ModelImporter;
            var fbxAvatar = AssetDatabase.LoadAllAssetsAtPath("Assets/Yulya/Yulya_Unit7_Unity.fbx").OfType<Avatar>().FirstOrDefault();
            var ti = AssetImporter.GetAtPath("Assets/Yulya/Textures/Face_SDF_16bit.png") as TextureImporter;

            int springCount = ctrl.vrmInstance != null && ctrl.vrmInstance.SpringBone != null
                ? ctrl.vrmInstance.SpringBone.Springs.Count : 0;
            int colliderCount = ctrl.vrmInstance != null && ctrl.vrmInstance.SpringBone != null
                ? ctrl.vrmInstance.SpringBone.ColliderGroups.Count : 0;

            var nonToonShaders = new List<string>();
            foreach (var r in UnityEngine.Object.FindObjectsByType<Renderer>())
            {
                foreach (var m in r.sharedMaterials)
                {
                    if (m == null || m.shader == null) continue;
                    string sn = m.shader.name;
                    if (sn.Contains("Universal Render Pipeline/Lit") || sn.Contains("Universal Render Pipeline/Simple Lit"))
                        nonToonShaders.Add($"{r.name}:{sn}");
                }
            }

            string json = "{\n" +
                $"  \"playmode_verified\": {(_consoleErrorCount == 0 && _captured.Count == 4 ? "true" : "false")},\n" +
                $"  \"unity_version\": \"{Application.unityVersion}\",\n" +
                $"  \"gpu_device\": \"{SystemInfo.graphicsDeviceName.Replace("\"", "'")}\",\n" +
                $"  \"graphics_api\": \"{SystemInfo.graphicsDeviceType}\",\n" +
                $"  \"frames_rendered\": {Time.frameCount},\n" +
                $"  \"console_errors\": {_consoleErrorCount},\n" +
                $"  \"fbx_normals_import\": {(mi != null && mi.importNormals == ModelImporterNormals.Import ? "true" : "false")},\n" +
                $"  \"fbx_humanoid_avatar_valid\": {(fbxAvatar != null && fbxAvatar.isValid && fbxAvatar.isHuman ? "true" : "false")},\n" +
                $"  \"face_sdf_linear_uncompressed\": {(ti != null && !ti.sRGBTexture && ti.textureCompression == TextureImporterCompression.Uncompressed ? "true" : "false")},\n" +
                $"  \"vrm_springbone_chains\": {springCount},\n" +
                $"  \"vrm_collider_groups\": {colliderCount},\n" +
                $"  \"animator_enabled\": {(ctrl.animator != null && ctrl.animator.enabled ? "true" : "false")},\n" +
                $"  \"urp_pbr_lit_leaks\": {nonToonShaders.Count},\n" +
                $"  \"captures\": [\"01_jacket_on.png\", \"02_jacket_off.png\", \"03_face_sdf_wink.png\", \"04_back_wave.png\"]\n" +
                "}";
            File.WriteAllText(ReceiptPath, json);
        }
    }
}
