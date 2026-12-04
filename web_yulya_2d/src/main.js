import * as THREE from 'three';

const canvas = document.getElementById('stage');
const gpuStatsEl = document.getElementById('gpu-stats');
const lightSlider = document.getElementById('light-slider');
const lightValEl = document.getElementById('light-val');
const depthSlider = document.getElementById('depth-slider');
const depthValEl = document.getElementById('depth-val');

// 1. WebGL2 Renderer (Antialiased, crisp sRGB — preserves 100% of original 2K anime artwork fidelity!)
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const gl = renderer.getContext();
const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
const gpuRenderer = dbgInfo ? gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) : 'WebGL2';

const scene = new THREE.Scene();

// Perspective camera with mild 26deg FOV for subtle natural 2.5D parallax without distortion
const camera = new THREE.PerspectiveCamera(26, window.innerWidth / window.innerHeight, 0.1, 30);
const camState = {
  x: 0.0, y: 0.40, z: 2.38,
  tx: 0.0, ty: 0.40, tz: 2.38,
  preset: 'bust',
};
camera.position.set(camState.x, camState.y, camState.z);

function setCameraPreset(preset) {
  camState.preset = preset;
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === preset));
  if (preset === 'bust') {
    // Classic Arknights / Blue Archive gacha lobby framing (head -> mid-thigh)
    camState.tx = 0.0; camState.ty = 0.34; camState.tz = 2.48;
  } else if (preset === 'full') {
    camState.tx = 0.0; camState.ty = 0.0; camState.tz = 4.45;
  } else if (preset === 'face') {
    camState.tx = 0.0; camState.ty = 0.60; camState.tz = 1.18;
  }
}

// 2. Damped Harmonic Spring helper for authentic Live2D secondary inertia
class Spring1D {
  constructor(stiffness = 110, damping = 12) {
    this.value = 0;
    this.vel = 0;
    this.target = 0;
    this.k = stiffness;
    this.d = damping;
  }
  impulse(dv) { this.vel += dv; }
  step(dt) {
    const a = (this.target - this.value) * this.k - this.vel * this.d;
    this.vel += a * dt;
    this.value += this.vel * dt;
    return this.value;
  }
}

// 3. Shared Live 2.5D Rig Uniforms
const texLoader = new THREE.TextureLoader();
function loadTex(url, isData = false) {
  const t = texLoader.load(url);
  t.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

const shared = {
  uTime: { value: 0 },
  uMouse: { value: new THREE.Vector2(0, 0) },
  uParallax: { value: 1.0 },
  uBreath: { value: 0 },
  uBodySway: { value: 0 },
  uHeadTilt: { value: 0 },
  uHeadBounce: { value: 0 },
  uTailL: { value: 0 },
  uTailR: { value: 0 },
  uAhoge: { value: 0 },
  uSkirt: { value: 0 },
  uBreeze: { value: 0 },
  uJacketMix: { value: 1.0 },
  uLightDir: { value: new THREE.Vector2(Math.cos(0.61), Math.sin(0.61)) },
  uEyeGaze: { value: new THREE.Vector2(0, 0) },
  uBlink: { value: 0 },
  uBlushBoost: { value: 0 },
  uNeckPivot: { value: new THREE.Vector2(0.5, 0.7695) },
  uTailLPivot: { value: new THREE.Vector2(0.414, 0.882) },
  uTailRPivot: { value: new THREE.Vector2(0.586, 0.882) },
  uAhogePivot: { value: new THREE.Vector2(0.488, 0.903) },
  uFaceRect: { value: new THREE.Vector4(0.41667, 0.74316, 0.58333, 0.86816) },
};

// Soft rim lighting fragment snippet shared across all 3 2.5D layers (exact sRGB fidelity + crisp delicate rim!)
const RIM_GLSL = `
vec3 applyStudioRim(vec3 col, float a, sampler2D tex, vec2 uv, vec2 lightDir, float strength) {
  vec2 px = vec2(1.0 / 1536.0, 1.0 / 2048.0) * 1.4;
  float aL = texture2D(tex, uv + lightDir * px).a;
  float edge = clamp(a - aL, 0.0, 1.0);
  vec3 rimCol = vec3(0.96, 0.93, 1.0);
  col = mix(col, rimCol, edge * strength * 0.28);
  float grad = dot(uv - vec2(0.5, 0.55), lightDir);
  col *= (1.0 + grad * 0.030);
  return col;
}
`;

// --- LAYER 1: BACK TWIN-TAILS (Z = -0.055) ---
const matTails = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    ...shared,
    uTex: { value: loadTex('/assets/layer_back_tails.png') },
    uWeights: { value: loadTex('/assets/rig_weights_tails.png', true) },
  },
  vertexShader: `
    uniform float uTime, uParallax, uBreath, uBodySway, uHeadTilt, uHeadBounce, uTailL, uTailR, uBreeze;
    uniform vec2 uMouse, uNeckPivot, uTailLPivot, uTailRPivot;
    uniform sampler2D uWeights;
    varying vec2 vUv;

    vec2 rot2d(vec2 p, vec2 piv, float ang) {
      vec2 d = p - piv;
      float c = cos(ang), s = sin(ang);
      return piv + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
    }

    void main() {
      vUv = uv;
      vec4 w = texture2D(uWeights, uv);
      float wL = w.r;
      float wR = w.g;
      float wTip = max(wL, wR);
      float phase = w.b * 6.2831;

      vec3 pos = position;
      vec2 pUv = uv;

      // Roots stay 100% locked to skull/hair-ties -> ZERO gap at any cursor angle!
      float rootFollow = 1.0 - smoothstep(0.05, 0.65, wTip) * 0.55;
      pUv = rot2d(pUv, uNeckPivot, uHeadTilt * rootFollow);

      // Independent Left & Right twin-tail spring sway + organic multi-harmonic breeze!
      float waveL = sin(uTime * 1.85 - wL * 3.8) * 0.011 + cos(uTime * 2.9 - wL * 5.2) * 0.0045;
      float waveR = sin(uTime * 1.75 - wR * 3.8 + 1.1) * 0.011 + cos(uTime * 2.75 - wR * 5.0 + 0.7) * 0.0045;
      float gust = uBreeze * (0.022 + 0.012 * sin(uTime * 6.5 - phase));

      float swayL = (uTailL + waveL + gust) * (wL * wL);
      float swayR = (uTailR + waveR + gust) * (wR * wR);

      pos.x = (pUv.x - 0.5) * 1.5 + (swayL + swayR) * 1.45;
      pos.y = (pUv.y - 0.5) * 2.0 + (uBreath * 0.014 + uHeadBounce * 0.022) * rootFollow
              - abs(swayL + swayR) * 0.14;

      // Roots match Head parallax (+0.014) while flowing tips shift smoothly opposite (-0.028) for true 2.5D depth!
      float tailParallax = mix(0.014, -0.028, smoothstep(0.04, 0.55, wTip)) * uParallax;
      pos.x += uMouse.x * tailParallax;
      pos.y += uMouse.y * tailParallax * 0.65;
      pos.x += uBodySway * pow(clamp(uv.y, 0.0, 1.0), 1.2) * 0.018;

      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D uTex;
    uniform vec2 uLightDir;
    varying vec2 vUv;
    ${RIM_GLSL}
    void main() {
      vec4 c = texture2D(uTex, vUv);
      if (c.a < 0.01) discard;
      c.rgb = applyStudioRim(c.rgb, c.a, uTex, vUv, uLightDir, 0.20);
      gl_FragColor = c;
      #include <colorspace_fragment>
    }
  `,
});

// --- LAYER 2: BODY + JACKET ON/OFF MORPH (Z = 0.00) ---
const matBody = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    ...shared,
    uTexOn: { value: loadTex('/assets/layer_body_jacket_on.png') },
    uTexOff: { value: loadTex('/assets/layer_body_jacket_off.png') },
    uWeights: { value: loadTex('/assets/rig_weights_body.png', true) },
  },
  vertexShader: `
    uniform float uTime, uParallax, uBreath, uBodySway, uSkirt, uBreeze, uHeadBounce;
    uniform vec2 uMouse;
    uniform sampler2D uWeights;
    varying vec2 vUv;

    void main() {
      vUv = uv;
      vec4 w = texture2D(uWeights, uv);
      float depth = w.r;
      float breathW = w.g;
      float skirtW = w.b;
      float armW = w.a;

      vec3 pos = position;

      // 1. Living ribcage breathing (feet stay 100% planted!)
      pos.y += uBreath * 0.015 * breathW + uHeadBounce * 0.008 * breathW;
      pos.x += (uv.x - 0.5) * uBreath * 0.014 * breathW;

      // 2. Subtle contrapposto weight shift anchored at feet (uv.y = 0)
      float footAnchor = smoothstep(0.05, 0.72, uv.y);
      pos.x += uBodySway * footAnchor * 0.018;

      // 3. Pleated skirt & hip-chain secondary sway
      float skirtWave = sin(uTime * 2.0 + (uv.x - 0.5) * 7.5) * 0.0045 + uSkirt * 0.025 + uBreeze * 0.018;
      pos.x += skirtWave * skirtW * skirtW;
      pos.y += cos(uTime * 2.0 + (uv.x - 0.5) * 5.0) * 0.002 * skirtW;

      // 4. Subtle relaxed arm / sleeve micro-breath
      float armWave = sin(uTime * 1.45) * 0.005 + uBreath * 0.006;
      pos.y -= armWave * armW;
      pos.x += sign(uv.x - 0.5) * uBreath * 0.005 * armW;

      // 5. 2.5D depth parallax (bust/hands come slightly forward vs torso/legs!)
      float pFactor = (depth - 0.48) * uParallax;
      pos.x += uMouse.x * pFactor * 0.036;
      pos.y += uMouse.y * pFactor * 0.020;

      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D uTexOn, uTexOff;
    uniform float uJacketMix;
    uniform vec2 uLightDir;
    varying vec2 vUv;
    ${RIM_GLSL}
    void main() {
      vec4 cOn = texture2D(uTexOn, vUv);
      vec4 cOff = texture2D(uTexOff, vUv);
      vec4 c = mix(cOff, cOn, uJacketMix);
      if (c.a < 0.01) discard;
      // Compute rim from active outerwear alpha
      vec2 px = vec2(1.0 / 1536.0, 1.0 / 2048.0) * 1.4;
      float aL = mix(texture2D(uTexOff, vUv + uLightDir * px).a, texture2D(uTexOn, vUv + uLightDir * px).a, uJacketMix);
      float edge = clamp(c.a - aL, 0.0, 1.0);
      c.rgb = mix(c.rgb, vec3(0.96, 0.93, 1.0), edge * 0.24);
      float grad = dot(vUv - vec2(0.5, 0.50), uLightDir);
      c.rgb *= (1.0 + grad * 0.032);
      gl_FragColor = c;
      #include <colorspace_fragment>
    }
  `,
});

// --- LAYER 3: RIGID HEAD + SUPERSAMPLED 512x512 EXPRESSIONS + LIVE CLAMPED EYE TRACKING (Z = +0.055) ---
const exprTextures = {
  relaxed: loadTex('/assets/expr_relaxed.png'),
  neutral: loadTex('/assets/expr_neutral.png'),
  wink_l: loadTex('/assets/expr_wink_l.png'),
  wink_r: loadTex('/assets/expr_wink_r.png'),
  happy: loadTex('/assets/expr_happy.png'),
  surprised: loadTex('/assets/expr_surprised.png'),
};

const matHead = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    ...shared,
    uTex: { value: loadTex('/assets/layer_head.png') },
    uWeights: { value: loadTex('/assets/rig_weights_head.png', true) },
    uFaceSclera: { value: loadTex('/assets/face_base_sclera.png') },
    uFaceIrises: { value: loadTex('/assets/face_irises.png') },
    uEyeAperture: { value: loadTex('/assets/face_eye_aperture.png', true) },
    uExprA: { value: exprTextures.relaxed },
    uExprB: { value: exprTextures.relaxed },
    uExprMix: { value: 0.0 },
    uUseLiveEyesA: { value: 1.0 },
    uUseLiveEyesB: { value: 1.0 },
    uEyeMaskA: { value: new THREE.Vector2(1.0, 1.0) },
    uEyeMaskB: { value: new THREE.Vector2(1.0, 1.0) },
    uExprBlink: { value: loadTex('/assets/expr_blink.png') },
  },
  vertexShader: `
    uniform float uTime, uParallax, uBreath, uBodySway, uHeadTilt, uHeadBounce, uAhoge, uBreeze;
    uniform vec2 uMouse, uNeckPivot, uAhogePivot;
    uniform sampler2D uWeights;
    varying vec2 vUv;

    vec2 rot2d(vec2 p, vec2 piv, float ang) {
      vec2 d = p - piv;
      float c = cos(ang), s = sin(ang);
      return piv + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
    }

    void main() {
      vUv = uv;
      vec4 w = texture2D(uWeights, uv);
      float ahogeW = w.r;
      float bangsW = w.g;
      float earringW = w.b;
      float headD = w.a;

      // 1. Rigid Live2D head pivot around exact neck joint!
      vec2 pUv = rot2d(uv, uNeckPivot, uHeadTilt);

      // 2. Playful bouncy ahoge curl on its own spring pivot!
      if (ahogeW > 0.01) {
        float ahAng = uAhoge * 0.28 + sin(uTime * 2.8) * 0.035 + uBreeze * 0.20;
        pUv = mix(pUv, rot2d(pUv, uAhogePivot, ahAng), ahogeW);
      }

      vec3 pos = vec3((pUv.x - 0.5) * 1.5, (pUv.y - 0.5) * 2.0, position.z);

      // 3. Soft breeze on cheek side-locks & crystal earrings
      float lockSway = (sin(uTime * 2.3 + uv.x * 8.0) * 0.003 + uBreeze * 0.012 - uHeadTilt * 0.05);
      pos.x += lockSway * (bangsW + earringW * 1.35);

      // 4. Breathing lift + headpat bounce + contrapposto body sway
      pos.y += uBreath * 0.016 + uHeadBounce * 0.026;
      pos.x += uBodySway * 0.018;

      // 5. Spherical 2.5D head parallax (aligned cleanly with pinned twin-tail roots!)
      float pMag = (0.38 + (headD - 0.68) * 1.1) * uParallax;
      pos.x += uMouse.x * pMag * 0.034;
      pos.y += uMouse.y * pMag * 0.022;

      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D uTex, uFaceSclera, uFaceIrises, uEyeAperture, uExprA, uExprB, uExprBlink;
    uniform vec4 uFaceRect;
    uniform vec2 uEyeGaze, uLightDir, uEyeMaskA, uEyeMaskB;
    uniform float uExprMix, uUseLiveEyesA, uUseLiveEyesB, uBlink, uBlushBoost;
    varying vec2 vUv;
    ${RIM_GLSL}

    vec4 evalFaceExpr(sampler2D exprTex, float useLiveSclera, vec2 openMask, vec2 fUv) {
      vec4 baseExpr = texture2D(exprTex, fUv);
      vec4 ap = texture2D(uEyeAperture, fUv);
      float eyeAp = ap.r * openMask.x + ap.g * openMask.y;

      // For Relaxed (native): use crisp sclera base + clamped moving iris layer!
      if (useLiveSclera > 0.5) {
        vec4 scl = texture2D(uFaceSclera, fUv);
        vec2 irisUv = fUv - uEyeGaze * vec2(0.024, 0.016);
        vec4 ir = texture2D(uFaceIrises, irisUv);
        // Clamp iris strictly inside sclera aperture so it NEVER bleeds over dark lashes!
        float irAlpha = ir.a * clamp(eyeAp * 1.45, 0.0, 1.0);
        vec3 eyeComp = mix(scl.rgb, ir.rgb, irAlpha);
        return vec4(eyeComp, scl.a);
      }

      // For other open-eyed expressions (Neutral, Surprised, open eye of Wink L/R): subtle UV gaze shift strictly inside eye aperture!
      if (eyeAp > 0.02) {
        vec2 shiftedUv = fUv - uEyeGaze * vec2(0.016, 0.011) * eyeAp;
        vec4 shifted = texture2D(exprTex, shiftedUv);
        baseExpr.rgb = mix(baseExpr.rgb, shifted.rgb, eyeAp * 0.85);
      }
      return baseExpr;
    }

    void main() {
      vec4 c = texture2D(uTex, vUv);
      if (c.a < 0.01) discard;

      // Composite supersampled 512x512 face expression + live eye tracking + auto-blink inside face patch!
      if (vUv.x >= uFaceRect.x && vUv.x <= uFaceRect.z && vUv.y >= uFaceRect.y && vUv.y <= uFaceRect.w) {
        vec2 fUv = vec2(
          (vUv.x - uFaceRect.x) / (uFaceRect.z - uFaceRect.x),
          (vUv.y - uFaceRect.y) / (uFaceRect.w - uFaceRect.y)
        );
        vec4 fA = evalFaceExpr(uExprA, uUseLiveEyesA, uEyeMaskA, fUv);
        vec4 fB = evalFaceExpr(uExprB, uUseLiveEyesB, uEyeMaskB, fUv);
        vec4 faceCol = mix(fA, fB, uExprMix);

        // Smooth natural automatic blinking over upper eye region (only if at least one eye is open!)
        float anyOpen = max(max(uEyeMaskA.x, uEyeMaskA.y) * (1.0 - uExprMix), max(uEyeMaskB.x, uEyeMaskB.y) * uExprMix);
        if (uBlink > 0.005 && anyOpen > 0.1) {
          vec4 blk = texture2D(uExprBlink, fUv);
          // Blend ONLY eye band (fUv.y > 0.45 in WebGL UV = upper face!) so current mouth stays intact!
          float eyeBand = smoothstep(0.42, 0.50, fUv.y);
          faceCol.rgb = mix(faceCol.rgb, blk.rgb, uBlink * eyeBand * anyOpen);
        }

        // Cute interactive blush warmth during Headpat or Wink!
        if (uBlushBoost > 0.01) {
          float cheekL = exp(-dot((fUv - vec2(0.32, 0.44)) / vec2(0.11, 0.07), (fUv - vec2(0.32, 0.44)) / vec2(0.11, 0.07)));
          float cheekR = exp(-dot((fUv - vec2(0.68, 0.44)) / vec2(0.11, 0.07), (fUv - vec2(0.68, 0.44)) / vec2(0.11, 0.07)));
          float cheek = clamp(cheekL + cheekR, 0.0, 1.0) * uBlushBoost * 0.24;
          faceCol.rgb = mix(faceCol.rgb, vec3(0.99, 0.56, 0.62), cheek);
        }

        c.rgb = mix(c.rgb, faceCol.rgb, faceCol.a);
      }

      c.rgb = applyStudioRim(c.rgb, c.a, uTex, vUv, uLightDir, 0.48);
      gl_FragColor = c;
      #include <colorspace_fragment>
    }
  `,
});

// Build high-density ArtMeshes (96 x 128 quads)
const geo = new THREE.PlaneGeometry(1.5, 2.0, 96, 128);
const meshTails = new THREE.Mesh(geo, matTails);
meshTails.position.z = -0.055;
meshTails.renderOrder = 1;
scene.add(meshTails);

const meshBody = new THREE.Mesh(geo, matBody);
meshBody.position.z = 0.0;
meshBody.renderOrder = 2;
scene.add(meshBody);

const meshHead = new THREE.Mesh(geo, matHead);
meshHead.position.z = 0.055;
meshHead.renderOrder = 3;
scene.add(meshHead);

// Subtle architectural studio floor shadow beneath boots (y = -0.90)
const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = 256; shadowCanvas.height = 128;
const sctx = shadowCanvas.getContext('2d');
const grad = sctx.createRadialGradient(128, 64, 12, 128, 64, 118);
grad.addColorStop(0, 'rgba(38, 28, 62, 0.24)');
grad.addColorStop(0.55, 'rgba(38, 28, 62, 0.09)');
grad.addColorStop(1, 'rgba(38, 28, 62, 0.0)');
sctx.fillStyle = grad;
sctx.fillRect(0, 0, 256, 128);
const shadowTex = new THREE.CanvasTexture(shadowCanvas);
const shadowMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(0.92, 0.16),
  new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
);
shadowMesh.position.set(0, -0.905, -0.08);
shadowMesh.renderOrder = 0;
scene.add(shadowMesh);

// Floating Ambient Lavender Dust Motes + Headpat Sparkles
const PARTICLE_COUNT = 34;
const pPos = new Float32Array(PARTICLE_COUNT * 3);
const pVel = [];
for (let i = 0; i < PARTICLE_COUNT; i++) {
  pPos[i * 3 + 0] = (Math.random() - 0.5) * 2.6;
  pPos[i * 3 + 1] = (Math.random() - 0.5) * 2.2;
  pPos[i * 3 + 2] = (i % 3 === 0 ? 0.18 : -0.25) + (Math.random() - 0.5) * 0.15;
  pVel.push({
    vx: (Math.random() - 0.5) * 0.025,
    vy: 0.015 + Math.random() * 0.028,
    phase: Math.random() * Math.PI * 2,
  });
}
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
const pMat = new THREE.PointsMaterial({
  color: 0x9b7be8,
  size: 0.022,
  transparent: true,
  opacity: 0.36,
  depthWrite: false,
});
const ambientParticles = new THREE.Points(pGeo, pMat);
ambientParticles.renderOrder = 4;
scene.add(ambientParticles);

// Sparkle burst pool for Headpat / Click delight
const SPARKLE_COUNT = 16;
const spPos = new Float32Array(SPARKLE_COUNT * 3);
const spState = Array.from({ length: SPARKLE_COUNT }, () => ({ x: 0, y: 10, vx: 0, vy: 0, life: 0 }));
const spGeo = new THREE.BufferGeometry();
spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
const spMat = new THREE.PointsMaterial({
  color: 0x7c5af0,
  size: 0.036,
  transparent: true,
  opacity: 0.85,
  depthWrite: false,
});
const sparkles = new THREE.Points(spGeo, spMat);
sparkles.renderOrder = 5;
scene.add(sparkles);

function triggerSparkles(cx, cy) {
  for (let i = 0; i < SPARKLE_COUNT; i++) {
    const ang = (i / SPARKLE_COUNT) * Math.PI * 2 + Math.random() * 0.35;
    const spd = 0.25 + Math.random() * 0.35;
    spState[i] = { x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd + 0.22, life: 0.75 + Math.random() * 0.35 };
  }
}

// 4. Expression & Outerwear State Machine
const EXPR_OPEN_MASK = {
  relaxed: [1, 1],
  neutral: [1, 1],
  wink_l: [1, 0],
  wink_r: [0, 1],
  happy: [0, 0],
  surprised: [1, 1],
};

let currentExpr = 'relaxed';
let targetExpr = 'relaxed';
let exprBlend = 1.0;
let targetJacket = 1.0;
let blushTarget = 0.0;
let revertExprTimer = 0;

function setExpression(name, temporarySeconds = 0) {
  if (!exprTextures[name]) return;
  if (name !== targetExpr) {
    matHead.uniforms.uExprA.value = exprTextures[targetExpr];
    matHead.uniforms.uUseLiveEyesA.value = targetExpr === 'relaxed' ? 1.0 : 0.0;
    matHead.uniforms.uEyeMaskA.value.set(...EXPR_OPEN_MASK[targetExpr]);

    matHead.uniforms.uExprB.value = exprTextures[name];
    matHead.uniforms.uUseLiveEyesB.value = name === 'relaxed' ? 1.0 : 0.0;
    matHead.uniforms.uEyeMaskB.value.set(...EXPR_OPEN_MASK[name]);

    currentExpr = targetExpr;
    targetExpr = name;
    exprBlend = 0.0;
  }
  revertExprTimer = temporarySeconds;
  document.querySelectorAll('[data-expr]').forEach((b) => b.classList.toggle('active', b.dataset.expr === name));
}

function setJacketMode(on) {
  targetJacket = on ? 1.0 : 0.0;
  document.getElementById('btn-jacket-on').classList.toggle('active', on);
  document.getElementById('btn-jacket-off').classList.toggle('active', !on);
}

function setLightAngle(deg) {
  const rad = THREE.MathUtils.degToRad(deg);
  shared.uLightDir.value.set(Math.cos(rad), Math.sin(rad));
  lightValEl.textContent = `${Math.round(deg)}°`;
}

// 5. Springs & Reactions
const headTiltSpring = new Spring1D(75, 10);
const headBounceSpring = new Spring1D(130, 11);
const tailLSpring = new Spring1D(42, 6.5);
const tailRSpring = new Spring1D(44, 6.8);
const ahogeSpring = new Spring1D(150, 7.5);
const skirtSpring = new Spring1D(60, 8.5);
const breezeSpring = new Spring1D(35, 5.5);

function triggerHeadpat() {
  setExpression('happy', 2.4);
  blushTarget = 1.0;
  headBounceSpring.impulse(-0.65);
  ahogeSpring.impulse(3.2);
  tailLSpring.impulse(-0.18);
  tailRSpring.impulse(0.18);
  headTiltSpring.impulse(0.28);
  triggerSparkles(0.0, 0.72);
}

function triggerBreeze() {
  breezeSpring.impulse(1.6);
  tailLSpring.impulse(0.32);
  tailRSpring.impulse(0.38);
  skirtSpring.impulse(0.26);
  ahogeSpring.impulse(2.6);
}

// 6. Pointer Tracking, Zoom, Pan & Hit-Zone Click Reactions
const mouseRaw = new THREE.Vector2(0, 0);
const mouseSmooth = new THREE.Vector2(0, 0);
const mousePrev = new THREE.Vector2(0, 0);
let dragging = false;
let dragMoved = 0;
let lastPtr = { x: 0, y: 0 };

window.addEventListener('pointermove', (e) => {
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = -(e.clientY / window.innerHeight) * 2 + 1;
  mouseRaw.set(THREE.MathUtils.clamp(nx, -1, 1), THREE.MathUtils.clamp(ny, -1, 1));
  if (dragging) {
    const dx = (e.clientX - lastPtr.x) / window.innerHeight;
    const dy = (e.clientY - lastPtr.y) / window.innerHeight;
    dragMoved += Math.hypot(dx, dy);
    const panScale = camState.tz * 0.45;
    camState.tx = THREE.MathUtils.clamp(camState.tx - dx * panScale, -0.75, 0.75);
    camState.ty = THREE.MathUtils.clamp(camState.ty + dy * panScale, -0.75, 0.88);
    lastPtr = { x: e.clientX, y: e.clientY };
  }
});

canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  dragMoved = 0;
  lastPtr = { x: e.clientX, y: e.clientY };
});

const raycaster = new THREE.Raycaster();
window.addEventListener('pointerup', (e) => {
  const wasClick = dragging && dragMoved < 0.012;
  dragging = false;
  if (!wasClick || e.target !== canvas) return;

  const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects([meshHead, meshBody]);
  if (hits.length === 0) return;
  const pt = hits[0].point;

  if (pt.y > 0.66) {
    // Top of head -> Headpat!
    triggerHeadpat();
  } else if (pt.y > 0.48) {
    // Face -> Playful Wink + blush!
    setExpression(pt.x < 0 ? 'wink_r' : 'wink_l', 1.8);
    blushTarget = 0.85;
    headTiltSpring.impulse(pt.x < 0 ? 0.32 : -0.32);
    ahogeSpring.impulse(2.1);
    triggerSparkles(pt.x, pt.y + 0.05);
  } else {
    // Body / Jacket -> Energetic bounce & twin-tail wave!
    headBounceSpring.impulse(0.45);
    tailLSpring.impulse(-0.22);
    tailRSpring.impulse(0.22);
    skirtSpring.impulse(0.20);
  }
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camState.tz = THREE.MathUtils.clamp(camState.tz + Math.sign(e.deltaY) * 0.22, 0.92, 5.2);
}, { passive: false });

// Wire UI controls
document.querySelectorAll('[data-cam]').forEach((b) => { b.onclick = () => setCameraPreset(b.dataset.cam); });
document.getElementById('btn-jacket-on').onclick = () => setJacketMode(true);
document.getElementById('btn-jacket-off').onclick = () => setJacketMode(false);
document.querySelectorAll('[data-expr]').forEach((b) => { b.onclick = () => setExpression(b.dataset.expr, 0); });
document.getElementById('btn-headpat').onclick = () => triggerHeadpat();
document.getElementById('btn-breeze').onclick = () => triggerBreeze();
lightSlider.addEventListener('input', (e) => setLightAngle(parseFloat(e.target.value)));
depthSlider.addEventListener('input', (e) => {
  const pct = parseFloat(e.target.value);
  shared.uParallax.value = pct / 100.0;
  depthValEl.textContent = `${Math.round(pct)}%`;
});

// Load rig_meta.json to bind exact measured pivots
fetch('/assets/rig_meta.json')
  .then((r) => r.json())
  .then((m) => {
    shared.uNeckPivot.value.set(...m.neck_pivot_uv);
    shared.uTailLPivot.value.set(...m.tail_left_pivot_uv);
    shared.uTailRPivot.value.set(...m.tail_right_pivot_uv);
    shared.uAhogePivot.value.set(...m.ahoge_pivot_uv);
    shared.uFaceRect.value.set(...m.face_patch_uv);
  })
  .catch(() => {});

// Debug API for deterministic live verification screenshots
window.__yulya2dDebug = {
  gpuRenderer,
  setCameraPreset,
  setJacketMode,
  setExpression,
  setLightAngle,
  triggerHeadpat,
  triggerBreeze,
  setMouse: (x, y) => { mouseRaw.set(x, y); mouseSmooth.set(x, y); },
  getStats: () => ({
    gpuRenderer,
    fps: Math.round(smoothedFps),
    preset: camState.preset,
    jacketOn: targetJacket > 0.5,
    expression: targetExpr,
    parallax: shared.uParallax.value,
  }),
};

// 7. 60 FPS Animation & Spring Physics Loop
const clock = new THREE.Clock();
let smoothedFps = 60;
let frameCount = 0;
let nextBlinkAt = 2.6;
let blinkProgress = -1;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (dt > 0) smoothedFps = smoothedFps * 0.92 + (1 / dt) * 0.08;
  frameCount++;
  const t = shared.uTime.value + dt;
  shared.uTime.value = t;

  // Smooth camera framing interpolation
  const camLerp = Math.min(1, dt * 7.5);
  camState.x += (camState.tx - camState.x) * camLerp;
  camState.y += (camState.ty - camState.y) * camLerp;
  camState.z += (camState.tz - camState.z) * camLerp;
  camera.position.set(camState.x, camState.y, camState.z);
  camera.lookAt(camState.x, camState.y, 0);

  // Smooth cursor tracking & velocity-driven spring impulses!
  mousePrev.copy(mouseSmooth);
  mouseSmooth.lerp(mouseRaw, Math.min(1, dt * 7.0));
  const mvx = (mouseSmooth.x - mousePrev.x) / Math.max(dt, 0.008);
  shared.uMouse.value.copy(mouseSmooth);
  shared.uEyeGaze.value.set(
    THREE.MathUtils.clamp(mouseSmooth.x * 0.92, -1, 1),
    THREE.MathUtils.clamp(mouseSmooth.y * 0.85, -1, 1)
  );

  // Inject real horizontal inertia into twin-tails, ahoge & skirt when moving cursor!
  tailLSpring.impulse(-mvx * 0.018);
  tailRSpring.impulse(-mvx * 0.020);
  ahogeSpring.impulse(-mvx * 0.14);
  skirtSpring.impulse(-mvx * 0.012);

  // Living breathing + gentle contrapposto sway
  shared.uBreath.value = Math.sin(t * 1.95) * 0.72 + Math.sin(t * 0.975) * 0.28;
  shared.uBodySway.value = Math.sin(t * 0.78) * 0.75 + Math.cos(t * 0.39) * 0.25;

  headTiltSpring.target = -mouseSmooth.x * 0.065 + Math.sin(t * 0.85) * 0.012;
  shared.uHeadTilt.value = headTiltSpring.step(dt);
  shared.uHeadBounce.value = headBounceSpring.step(dt);
  shared.uTailL.value = tailLSpring.step(dt);
  shared.uTailR.value = tailRSpring.step(dt);
  shared.uAhoge.value = ahogeSpring.step(dt);
  shared.uSkirt.value = skirtSpring.step(dt);
  shared.uBreeze.value = breezeSpring.step(dt);

  // Jacket & expression crossfades
  shared.uJacketMix.value += (targetJacket - shared.uJacketMix.value) * Math.min(1, dt * 11.0);
  if (exprBlend < 1.0) {
    exprBlend = Math.min(1.0, exprBlend + dt * 8.5);
    matHead.uniforms.uExprMix.value = exprBlend;
  }
  if (revertExprTimer > 0) {
    revertExprTimer -= dt;
    if (revertExprTimer <= 0) {
      setExpression('relaxed', 0);
      blushTarget = 0.0;
    }
  }
  shared.uBlushBoost.value += (blushTarget - shared.uBlushBoost.value) * Math.min(1, dt * 4.5);

  // Natural automatic blinking (150ms crisp blink every 2.8-5.0s!)
  if (blinkProgress < 0 && t >= nextBlinkAt) {
    blinkProgress = 0;
  }
  if (blinkProgress >= 0) {
    blinkProgress += dt / 0.155;
    if (blinkProgress >= 1.0) {
      blinkProgress = -1;
      shared.uBlink.value = 0;
      nextBlinkAt = t + (Math.random() < 0.2 ? 0.24 : 2.8 + Math.random() * 2.4);
    } else {
      shared.uBlink.value = Math.sin(blinkProgress * Math.PI);
    }
  }

  // Update floating dust motes & sparkles
  const posAttr = pGeo.attributes.position;
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const pv = pVel[i];
    let x = posAttr.getX(i) + (pv.vx + shared.uBreeze.value * 0.18) * dt;
    let y = posAttr.getY(i) + pv.vy * dt;
    if (y > 1.15) { y = -1.15; x = (Math.random() - 0.5) * 2.6; }
    if (x > 1.4) x = -1.4;
    if (x < -1.4) x = 1.4;
    posAttr.setXY(i, x, y);
  }
  posAttr.needsUpdate = true;

  const spAttr = spGeo.attributes.position;
  for (let i = 0; i < SPARKLE_COUNT; i++) {
    const s = spState[i];
    if (s.life > 0) {
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy -= 0.45 * dt;
      spAttr.setXYZ(i, s.x, s.y, 0.22);
    } else {
      spAttr.setXYZ(i, 0, 10, 0);
    }
  }
  spAttr.needsUpdate = true;

  renderer.render(scene, camera);

  if (frameCount === 2 || frameCount % 25 === 0) {
    gpuStatsEl.textContent = `${Math.round(smoothedFps)} FPS | 2K 2.5D WebGL2 | ${gpuRenderer.slice(0, 26)}`;
  }
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
