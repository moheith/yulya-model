using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UniVRM10;

namespace YulyaShowcase
{
    /// <summary>
    /// Interactive Unity 6 URP AAA Anime Showcase Controller for Yulya (Unit 7):
    /// - Uses Unity 6 Input System (zero legacy Input errors!)
    /// - Keeps Unity Animator ENABLED playing authored AnimationClips (Idle, Walk, Wave) via AnimatorController
    /// - 360° Sun-Angle Slider (drives Directional Light + live 16-bit Face-SDF sweep)
    /// - 6 Hero Expression Switcher (Neutral, Relaxed_Smile, Wink_L, Wink_R, Happy_Laugh, Surprised)
    /// - Deterministic Jacket_ON <-> Jacket_OFF toggle (Outfit_Jacket_Unit7 <-> Outfit_ArmStraps_R)
    /// - Smooth Orbit Camera & Preset Views (Full, Face Macro, Back 360°)
    /// </summary>
    public class YulyaShowcaseController : MonoBehaviour
    {
        public Vrm10Instance vrmInstance;
        public Animator animator;
        public Light sunLight;
        public Camera mainCamera;
        public GameObject[] jacketObjects;
        public GameObject[] armStrapObjects;

        [Header("Live Showcase State")]
        public bool jacketOn = true;
        public float sunAzimuthDeg = 25f;
        public string activeExpression = "Relaxed_Smile";
        public string activeAnim = "Idle";
        public string cameraPreset = "Full";

        private float _orbitYaw = 0f;
        private float _orbitPitch = 4f;
        private float _orbitDist = 3.25f;
        private Vector3 _orbitTarget = new Vector3(0f, 0.89f, 0f);
        private bool _dragging;
        private Vector2 _lastMouse;

        private readonly Dictionary<string, ExpressionKey> _exprKeys = new Dictionary<string, ExpressionKey>();
        private readonly Dictionary<string, float> _exprWeights = new Dictionary<string, float>();
        private static readonly string[] ExprOrder =
            { "Neutral", "Relaxed_Smile", "Wink_L", "Wink_R", "Happy_Laugh", "Surprised" };

        void Awake()
        {
            _exprKeys["Neutral"] = ExpressionKey.Neutral;
            _exprKeys["Relaxed_Smile"] = ExpressionKey.Relaxed;
            _exprKeys["Wink_L"] = ExpressionKey.CreateCustom("winkLeft");
            _exprKeys["Wink_R"] = ExpressionKey.CreateCustom("winkRight");
            _exprKeys["Happy_Laugh"] = ExpressionKey.Happy;
            _exprKeys["Surprised"] = ExpressionKey.Surprised;
            foreach (var k in ExprOrder) _exprWeights[k] = (k == activeExpression) ? 1f : 0f;
        }

        void Start()
        {
            if (mainCamera == null) mainCamera = Camera.main;
            if (animator != null) animator.enabled = true;
            SetJacketMode(jacketOn);
            SetSunAzimuth(sunAzimuthDeg);
            SetCameraPreset(cameraPreset);
            SetAnimation(activeAnim);
            SetExpression(activeExpression, true);
        }

        public void SetJacketMode(bool on)
        {
            jacketOn = on;
            if (jacketObjects != null)
                foreach (var g in jacketObjects) if (g != null) g.SetActive(on);
            if (armStrapObjects != null)
                foreach (var g in armStrapObjects) if (g != null) g.SetActive(!on);
        }

        public void SetSunAzimuth(float deg)
        {
            sunAzimuthDeg = Mathf.Repeat(deg, 360f);
            if (sunLight != null)
            {
                sunLight.transform.rotation = Quaternion.Euler(22f, 180f + sunAzimuthDeg, 0f);
            }
        }

        public void SetExpression(string exprName, bool instant = false)
        {
            activeExpression = exprName;
            if (instant)
            {
                foreach (var k in ExprOrder) _exprWeights[k] = (k == exprName) ? 1f : 0f;
                ApplyExpressionsNow();
            }
        }

        public void SetAnimation(string animName)
        {
            activeAnim = animName;
            if (animator != null && animator.enabled && animator.runtimeAnimatorController != null)
            {
                animator.CrossFadeInFixedTime(animName, 0.15f, 0);
            }
        }

        public void SetCameraPreset(string preset)
        {
            cameraPreset = preset;
            if (preset == "Full")
            {
                _orbitYaw = 0f;
                _orbitPitch = 4f;
                _orbitDist = 3.25f;
                _orbitTarget = new Vector3(0f, 0.89f, 0f);
            }
            else if (preset == "Face")
            {
                _orbitYaw = 0f;
                _orbitPitch = 2f;
                _orbitDist = 0.80f;
                _orbitTarget = new Vector3(0f, 1.52f, 0f);
            }
            else if (preset == "Back")
            {
                _orbitYaw = 180f;
                _orbitPitch = 4f;
                _orbitDist = 3.25f;
                _orbitTarget = new Vector3(0f, 0.89f, 0f);
            }
            UpdateCameraTransform();
        }

        void Update()
        {
            float dt = Mathf.Min(Time.deltaTime, 0.05f);

            // Smooth expression blending on Vrm10Instance
            foreach (var k in ExprOrder)
            {
                float goal = (k == activeExpression) ? 1f : 0f;
                _exprWeights[k] = Mathf.MoveTowards(_exprWeights[k], goal, dt * 6f);
            }
            ApplyExpressionsNow();

            // Unity 6 New Input System mouse orbit controls (zero legacy Input exceptions!)
            var mouse = Mouse.current;
            if (mouse != null)
            {
                Vector2 mpos = mouse.position.ReadValue();
                if (mouse.leftButton.wasPressedThisFrame && mpos.x < Screen.width - 280)
                {
                    _dragging = true;
                    _lastMouse = mpos;
                }
                if (mouse.leftButton.wasReleasedThisFrame) _dragging = false;
                if (_dragging)
                {
                    Vector2 delta = mpos - _lastMouse;
                    _lastMouse = mpos;
                    _orbitYaw += delta.x * 0.35f;
                    _orbitPitch = Mathf.Clamp(_orbitPitch - delta.y * 0.25f, -15f, 45f);
                }
                float scrollY = mouse.scroll.ReadValue().y;
                if (Mathf.Abs(scrollY) > 0.01f)
                {
                    _orbitDist = Mathf.Clamp(_orbitDist - Mathf.Sign(scrollY) * 0.22f, 0.55f, 5.0f);
                }
            }
            UpdateCameraTransform();
        }

        private void ApplyExpressionsNow()
        {
            if (vrmInstance == null || vrmInstance.Runtime == null) return;
            var exp = vrmInstance.Runtime.Expression;
            if (exp == null) return;
            foreach (var k in ExprOrder)
            {
                if (_exprKeys.TryGetValue(k, out var key))
                {
                    exp.SetWeight(key, _exprWeights[k]);
                }
            }
        }

        public void UpdateCameraTransform()
        {
            if (mainCamera == null) return;
            Quaternion rot = Quaternion.Euler(_orbitPitch, _orbitYaw, 0f);
            Vector3 offset = rot * new Vector3(0f, 0f, _orbitDist);
            mainCamera.transform.position = _orbitTarget + offset;
            mainCamera.transform.LookAt(_orbitTarget);
        }

        void OnGUI()
        {
            GUI.backgroundColor = new Color(0.96f, 0.95f, 0.99f, 0.92f);
            GUI.contentColor = new Color(0.14f, 0.10f, 0.24f, 1f);

            GUI.Box(new Rect(18, 18, 260, 74), "");
            GUI.Label(new Rect(30, 26, 240, 20), "<b>UNIT 7 // UNITY 6 URP + LILTOON 2.4</b>");
            GUI.Label(new Rect(30, 46, 240, 24), "<size=18><b>YULYA</b></size>");
            GUI.Label(new Rect(30, 68, 240, 20), $"Jacket: {(jacketOn ? "ON" : "OFF")}  |  Sun: {Mathf.RoundToInt(sunAzimuthDeg)}°  |  {activeAnim}");

            float px = Screen.width - 266;
            GUI.Box(new Rect(px, 18, 248, 372), "");
            float y = 28;
            GUI.Label(new Rect(px + 14, y, 220, 20), "<b>OUTERWEAR MODULE</b>"); y += 22;
            if (GUI.Button(new Rect(px + 14, y, 106, 26), jacketOn ? "[Jacket ON]" : "Jacket ON")) SetJacketMode(true);
            if (GUI.Button(new Rect(px + 128, y, 106, 26), !jacketOn ? "[Jacket OFF]" : "Jacket OFF")) SetJacketMode(false);
            y += 34;

            GUI.Label(new Rect(px + 14, y, 220, 20), "<b>HUMANOID ANIMATION</b>"); y += 22;
            if (GUI.Button(new Rect(px + 14, y, 68, 26), "Idle")) SetAnimation("Idle");
            if (GUI.Button(new Rect(px + 88, y, 68, 26), "Walk")) SetAnimation("Walk");
            if (GUI.Button(new Rect(px + 162, y, 72, 26), "Wave")) { SetAnimation("Wave"); SetExpression("Wink_L"); }
            y += 34;

            GUI.Label(new Rect(px + 14, y, 220, 20), "<b>HERO EXPRESSIONS (VRM 1.0)</b>"); y += 22;
            for (int i = 0; i < ExprOrder.Length; i++)
            {
                float bx = px + 14 + (i % 2) * 114;
                float by = y + (i / 2) * 28;
                if (GUI.Button(new Rect(bx, by, 106, 24), ExprOrder[i].Replace("_", " ")))
                    SetExpression(ExprOrder[i]);
            }
            y += 92;

            GUI.Label(new Rect(px + 14, y, 220, 20), $"<b>SUN AZIMUTH (FACE SDF): {Mathf.RoundToInt(sunAzimuthDeg)}°</b>"); y += 22;
            float newSun = GUI.HorizontalSlider(new Rect(px + 14, y, 220, 20), sunAzimuthDeg, 0f, 360f);
            if (Mathf.Abs(newSun - sunAzimuthDeg) > 0.1f) SetSunAzimuth(newSun);
            y += 28;

            GUI.Label(new Rect(px + 14, y, 220, 20), "<b>CAMERA VIEW</b>"); y += 22;
            if (GUI.Button(new Rect(px + 14, y, 68, 26), "Full")) SetCameraPreset("Full");
            if (GUI.Button(new Rect(px + 88, y, 68, 26), "Face")) SetCameraPreset("Face");
            if (GUI.Button(new Rect(px + 162, y, 72, 26), "Back")) SetCameraPreset("Back");
        }
    }
}
