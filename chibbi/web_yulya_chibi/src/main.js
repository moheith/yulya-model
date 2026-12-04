import * as THREE from 'three';

const canvas = document.getElementById('stage');
const gpuStatsEl = document.getElementById('gpu-stats');
const bounceSlider = document.getElementById('bounce-slider');
const bounceValEl = document.getElementById('bounce-val');
const depthSlider = document.getElementById('depth-slider');
const depthValEl = document.getElementById('depth-val');

// 1. WebGL2 Renderer (Antialiased, exact sRGB, zero halos, zero stray dots)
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
const gpuShort = (() => {
  const m = gpuRenderer.match(/(RTX|GTX|RX|Arc|Apple M\d|Radeon|UHD|Iris)\s*[A-Za-z0-9]+/i);
  return m ? m[0].trim() : gpuRenderer.slice(0, 18);
})();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, window.innerWidth / window.innerHeight, 0.1, 30);
const camState = { x: 0, y: 0.04, z: 4.55, tx: 0, ty: 0.04, tz: 4.55, preset: 'full' };
camera.position.set(camState.x, camState.y, camState.z);

function setCameraPreset(preset) {
  camState.preset = preset;
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === preset));
  if (preset === 'full') {
    camState.tx = 0.0; camState.ty = 0.04; camState.tz = 4.55;
  } else if (preset === 'close') {
    camState.tx = 0.0; camState.ty = 0.34; camState.tz = 2.42;
  }
}

// Damped 1D harmonic spring for Live2D secondary motion & cascaded hair pendulums
class Spring1D {
  constructor(k = 120, d = 11) {
    this.value = 0; this.vel = 0; this.target = 0;
    this.k = k; this.d = d;
  }
  impulse(dv) { this.vel += dv; }
  step(dt) {
    const a = (this.target - this.value) * this.k - this.vel * this.d;
    this.vel += a * dt;
    this.value += this.vel * dt;
    return this.value;
  }
}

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

// Create a pivot-offset PlaneGeometry where (pivU, pivV) in top-left image coords sits at local (0, 0)
function makePivotedGeo(w, h, pivU, pivV, segX = 1, segY = 1) {
  const g = new THREE.PlaneGeometry(w, h, segX, segY);
  const dx = (0.5 - pivU) * w;
  const dy = (pivV - 0.5) * h;
  g.translate(dx, dy, 0);
  return g;
}

// Basic clean sRGB sprite shader (Arms, Ahoge, Eyebrows, Mouth)
function makeSpriteMat(url, extraUniforms = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: loadTex(url) },
      uOpacity: { value: 1.0 },
      ...extraUniforms,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uTex, vUv);
        c.a *= uOpacity;
        if (c.a < 0.01) discard;
        gl_FragColor = c;
        #include <colorspace_fragment>
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// LIVE2D WARP DEFORMER SHADERS (True Full-Body Bend + Foot-Pin + 2.5D Head!)
// ---------------------------------------------------------------------------

// 1. Foot-Pinned Grounded Leg Warp Deformer:
//    Keeps chunky purple boot soles (uv.y <= 0.24) flat & glued to studio floor while upper thigh
//    shears smoothly to follow contrapposto hip shift during full-body mouse bending!
const legWarpUniforms = {
  uHipShiftX: { value: 0.0 },
  uHipShiftY: { value: 0.0 },
  uGrounded: { value: 1.0 },
};

function makeLegWarpMat(url, sideSign) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: loadTex(url) },
      uHipShiftX: legWarpUniforms.uHipShiftX,
      uHipShiftY: legWarpUniforms.uHipShiftY,
      uGrounded: legWarpUniforms.uGrounded,
      uSide: { value: sideSign },
    },
    vertexShader: `
      uniform float uHipShiftX, uHipShiftY, uGrounded, uSide;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // Boot sole (uv.y <= 0.24) stays planted; hip top (uv.y = 0.96) stays pinned to shifting hipsBone!
        // Because legLBone/legRBone are children of hipsBone (which shifts by +uHipShift),
        // we counter-shift the boot sole by -(1 - t) * uHipShift when grounded!
        float t = smoothstep(0.22, 0.94, uv.y);
        float footPin = (1.0 - t) * uGrounded;
        pos.x -= uHipShiftX * footPin;
        pos.y -= uHipShiftY * footPin;
        // Subtle weight-shift knee flex when leaning onto this leg
        float kneeWeight = sin(t * 3.14159) * uGrounded;
        pos.x += uHipShiftX * 0.18 * kneeWeight;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uTex, vUv);
        if (c.a < 0.01) discard;
        gl_FragColor = c;
        #include <colorspace_fragment>
      }
    `,
  });
}

// 2. Curved Spine C-Bend Hoodie Torso & Collar Warp Deformer (`24x32` mesh):
//    Shared uniforms between `meshTorso` and `meshCollarFront` -> 100% locked collar/drawstrings!
//    Compresses inner bend side, stretches outer bend side, adds 2.5D chest perspective on "7" & pocket!
const torsoWarpUniforms = {
  uBodyX: { value: 0.0 },
  uBodyY: { value: 0.0 },
  uBodyZ: { value: 0.0 },
  uBreath: { value: 0.0 },
};

// Analytical mirror of the torso vertex shader so shoulders & neck sockets stay 100% locked to the bending hoodie!
function evalTorsoWarpOffset(baseX, uvX, uvY, bodyX, bodyY, bodyZ, breath) {
  const v = THREE.MathUtils.clamp((uvY - 0.08) / 0.86, 0.0, 1.0);
  const u = (uvX - 0.5) * 2.0;
  const curve = v * v;
  const centerBulge = Math.cos(THREE.MathUtils.clamp(u * 1.25, -1.57, 1.57));
  const foreshortenDx = baseX * (-Math.abs(bodyX) * 0.045 * v);
  const dx =
    foreshortenDx +
    (bodyX * 0.072 + bodyZ * 0.048) * curve +
    centerBulge * bodyX * 0.022 * (0.25 + 0.75 * v) +
    u * breath * 0.016 * Math.sin(v * Math.PI);
  const dy =
    -u * (bodyX * 0.026 + bodyZ * 0.022) * v +
    bodyY * 0.026 * v -
    Math.abs(bodyX) * 0.014 * curve +
    breath * 0.020 * v;
  return { dx, dy };
}

function makeTorsoWarpMat(url) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: loadTex(url) },
      uBodyX: torsoWarpUniforms.uBodyX,
      uBodyY: torsoWarpUniforms.uBodyY,
      uBodyZ: torsoWarpUniforms.uBodyZ,
      uBreath: torsoWarpUniforms.uBreath,
    },
    vertexShader: `
      uniform float uBodyX, uBodyY, uBodyZ, uBreath;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float v = clamp((uv.y - 0.08) / 0.86, 0.0, 1.0);
        float u = (uv.x - 0.5) * 2.0;
        float curve = v * v;
        float centerBulge = cos(clamp(u * 1.25, -1.57, 1.57));

        // 2.5D horizontal foreshortening on torso silhouette when turning
        pos.x *= (1.0 - abs(uBodyX) * 0.045 * v);
        // Spine C-curve bend + chest 2.5D turn shift + gentle breathing expansion
        pos.x += (uBodyX * 0.072 + uBodyZ * 0.048) * curve;
        pos.x += centerBulge * uBodyX * 0.022 * (0.25 + 0.75 * v);
        pos.x += u * uBreath * 0.016 * sin(v * 3.14159);

        // Inner-side ribcage compression & outer-side stretch + up/down posture tilt
        pos.y += -u * (uBodyX * 0.026 + uBodyZ * 0.022) * v;
        pos.y += uBodyY * 0.026 * v - abs(uBodyX) * 0.014 * curve;
        pos.y += uBreath * 0.020 * v;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uTex, vUv);
        if (c.a < 0.01) discard;
        gl_FragColor = c;
        #include <colorspace_fragment>
      }
    `,
  });
}

// 3. Bare Face Base Warp Deformer (`24x24` mesh):
//    ONE unchanging skin texture (`part_face_base.png`) -> 0.0 RGB color shift on Wink/Smile/Blink!
//    Applies authentic Live2D 2.5D cheek/jaw spherical turn while keeping neck peg anchored in collar!
const headWarpUniforms = {
  uAngleX: { value: 0.0 },
  uAngleY: { value: 0.0 },
  uBlush: { value: 0.0 },
  uBangsSway: { value: 0.0 },
  uTime: { value: 0.0 },
};

const matFaceBase = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    uTex: { value: loadTex('/rig_parts/part_face_base.png') },
    uAngleX: headWarpUniforms.uAngleX,
    uAngleY: headWarpUniforms.uAngleY,
    uBlush: headWarpUniforms.uBlush,
  },
  vertexShader: `
    uniform float uAngleX, uAngleY;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec3 pos = position;
      // Neck peg lives below uv.y = 0.17 -> smoothly lock bottom of neck inside collar!
      float headMask = smoothstep(0.11, 0.25, uv.y);
      float u = (uv.x - 0.5) * 2.0;
      float v = (uv.y - 0.52) * 2.0;

      // Spherical 2.5D head turn: far cheek compresses inward, near cheek rounds softly
      float farSide = clamp(u * sign(uAngleX), 0.0, 1.0);
      pos.x -= farSide * abs(uAngleX) * 0.022 * headMask;
      pos.x += (1.0 - u * u) * uAngleX * 0.014 * headMask;

      // Angle Y chin/forehead tilt (look up -> chin lifts slightly, look down -> crown tilts forward)
      pos.y += (1.0 - u * u * 0.55) * uAngleY * 0.018 * headMask;
      pos.y += -u * uAngleX * 0.008 * headMask;
      // Subtle vertical jaw roundness
      pos.x += v * uAngleX * -0.009 * headMask;

      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D uTex;
    uniform float uBlush;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(uTex, vUv);
      if (c.a < 0.01) discard;
      // Extra rosy glow ONLY on Headpat / Wave / Pick-Up (0.0 during Relaxed / Wink / Happy expression switches!)
      if (uBlush > 0.01) {
        vec2 dL = (vUv - vec2(0.30, 0.34)) / vec2(0.085, 0.042);
        vec2 dR = (vUv - vec2(0.70, 0.34)) / vec2(0.085, 0.042);
        float blushMask = clamp(exp(-dot(dL, dL)) + exp(-dot(dR, dR)), 0.0, 1.0);
        c.rgb = mix(c.rgb, vec3(1.0, 0.54, 0.63), blushMask * uBlush * 0.26);
      }
      gl_FragColor = c;
      #include <colorspace_fragment>
    }
  `,
});

// 4. Standalone Front Bangs Warp Deformer (`24x24` mesh, strictly ABOVE eyes & eyebrows!):
//    Guarantees ZERO hair cut-off on Wink L, Wink R, Happy, or Blink!
//    Adds proud +1.05x 2.5D forward parallax + delayed pendulum bangs sway across the forehead!
const matFrontBangs = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    uTex: { value: loadTex('/rig_parts/part_front_bangs.png') },
    uAngleX: headWarpUniforms.uAngleX,
    uAngleY: headWarpUniforms.uAngleY,
    uBangsSway: headWarpUniforms.uBangsSway,
    uTime: headWarpUniforms.uTime,
  },
  vertexShader: `
    uniform float uAngleX, uAngleY, uBangsSway, uTime;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec3 pos = position;
      float headMask = smoothstep(0.11, 0.25, uv.y);
      float u = (uv.x - 0.5) * 2.0;
      float v = (uv.y - 0.52) * 2.0;

      // 1. Match matFaceBase's EXACT outer silhouette warp -> 0.0px double-outline at extreme head turns!
      float farSide = clamp(u * sign(uAngleX), 0.0, 1.0);
      pos.x -= farSide * abs(uAngleX) * 0.022 * headMask;
      pos.x += (1.0 - u * u) * uAngleX * 0.014 * headMask;
      pos.y += (1.0 - u * u * 0.55) * uAngleY * 0.018 * headMask;
      pos.y += -u * uAngleX * 0.008 * headMask;
      pos.x += v * uAngleX * -0.009 * headMask;

      // 2. Proud 2.5D forward parallax + silky pendulum sway STRICTLY on inner hanging front bangs!
      float innerBangs = smoothstep(0.78, 0.26, abs(u)) * smoothstep(0.95, 0.70, uv.y);
      float tip = clamp((0.88 - uv.y) / 0.52, 0.0, 1.0);
      float swayCurve = tip * tip * innerBangs;

      pos.x += uAngleX * 0.028 * innerBangs;
      pos.y += uAngleY * 0.016 * innerBangs;

      float breeze = sin(uTime * 2.4 + u * 1.8) * 0.0045;
      pos.x += (uBangsSway * 0.028 + breeze) * swayCurve;
      pos.y -= abs(uBangsSway) * 0.005 * swayCurve;

      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D uTex;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(uTex, vUv);
      if (c.a < 0.01) discard;
      gl_FragColor = c;
      #include <colorspace_fragment>
    }
  `,
});

// 5. Independent Skin-Free Live2D Eye Shader (Open Sclera + Clamped Live Violet Iris + Eyelid Squash Blink + Wink/Happy Arc!)
function makeLive2DEyeMat(side) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uOpenTex: { value: loadTex(`/rig_parts/feat_eye_${side}_open.png`) },
      uIrisTex: { value: loadTex(`/rig_parts/feat_iris_${side}.png`) },
      uApTex: { value: loadTex(`/rig_parts/feat_ap_${side}.png`, true) },
      uWinkTex: { value: loadTex(`/rig_parts/feat_eye_${side}_wink.png`) },
      uHappyTex: { value: loadTex(`/rig_parts/feat_eye_${side}_happy.png`) },
      uGaze: { value: new THREE.Vector2(0, 0) },
      uOpenness: { value: 1.0 },   // 1.0 = wide open, 0.0 = closed wink/blink
      uHappyMix: { value: 0.0 },   // 1.0 = ^ ^ happy laughing arc
      uClosedMode: { value: 0.0 }, // 0 = blink/wink arc, 1 = happy arc when closed
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uOpenTex, uIrisTex, uApTex, uWinkTex, uHappyTex;
      uniform vec2 uGaze;
      uniform float uOpenness, uHappyMix, uClosedMode;
      varying vec2 vUv;

      void main() {
        // Closed eye state (Wink / Blink / Happy ^ ^)
        vec4 closedWink = texture2D(uWinkTex, vUv);
        vec4 closedHappy = texture2D(uHappyTex, vUv);
        vec4 closedCol = mix(closedWink, closedHappy, clamp(uHappyMix + uClosedMode, 0.0, 1.0));

        // Open eye state with vertical eyelid squash (authentic Live2D blink closure!)
        float openScale = max(0.16, uOpenness);
        // Squash UV vertically around the lower-middle eyelid pivot (uv.y = 0.44)
        vec2 eyeUv = vec2(vUv.x, (vUv.y - 0.44) / openScale + 0.44);
        vec4 openCol = vec4(0.0);
        if (eyeUv.y >= 0.0 && eyeUv.y <= 1.0) {
          vec4 frame = texture2D(uOpenTex, eyeUv);
          float ap = texture2D(uApTex, eyeUv).r;
          // Shift standalone violet iris cleanly inside sclera aperture!
          vec2 irisUv = eyeUv - uGaze * vec2(0.095, 0.068);
          vec4 iris = texture2D(uIrisTex, irisUv);
          float irA = iris.a * clamp(ap * 1.45, 0.0, 1.0);
          // Composite iris cleanly over white sclera while preserving crisp dark plum lashes on top!
          float lashDark = 1.0 - smoothstep(0.18, 0.52, dot(frame.rgb, vec3(0.333)));
          float irisMask = irA * (1.0 - lashDark * 0.85);
          vec3 rgb = mix(frame.rgb, iris.rgb, irisMask);
          float a = max(frame.a, irisMask);
          openCol = vec4(rgb, a);
        }

        // Smooth handoff: wide open -> squashing eyelid -> crisp dark-plum closed/wink/happy lash arc!
        float closeMix = 1.0 - smoothstep(0.18, 0.42, uOpenness);
        // Premultiplied-style alpha blend to prevent any dark edge flicker during transitions
        vec3 pmOpen = openCol.rgb * openCol.a;
        vec3 pmClosed = closedCol.rgb * closedCol.a;
        float outA = mix(openCol.a, closedCol.a, closeMix);
        if (outA < 0.01) discard;
        vec3 outRgb = mix(pmOpen, pmClosed, closeMix) / max(outA, 0.001);
        gl_FragColor = vec4(outRgb, outA);
        #include <colorspace_fragment>
      }
    `,
  });
}

// 6. Two-Stage Cascaded Pendulum Bendable Twin-Tails (`16x48` mesh):
//    Upper pendulum (`uSway1`) drives mid-hair arc; secondary tip pendulum (`uSway2`) creates silky whip & settle!
function makeCascadedTailMat(url, sideSign) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: loadTex(url) },
      uTime: { value: 0 },
      uSway1: { value: 0 },
      uSway2: { value: 0 },
      uAngleX: { value: 0 },
      uAngleY: { value: 0 },
      uSide: { value: sideSign },
    },
    vertexShader: `
      uniform float uTime, uSway1, uSway2, uAngleX, uAngleY, uSide;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // Distance from top ribbon root (uv.y = 0.91 -> 0.0, curled tip uv.y = 0.0 -> 1.0)
        float d = clamp((0.91 - uv.y) / 0.91, 0.0, 1.0);
        float bend1 = d * d;
        float bend2 = d * d * d;
        vec3 pos = position;

        // Ambient gentle studio air drift
        float wave = sin(uTime * 2.1 - d * 3.1 + uSide * 0.7) * 0.026 +
                     cos(uTime * 3.4 - d * 4.5) * 0.009;
        // Stage-1 upper sway + Stage-2 delayed tip whip!
        float dx = uSway1 * bend1 + (uSway2 - uSway1) * 0.85 * bend2 + wave * bend1;

        // Back-hair opposite 2.5D head-turn parallax + subtle far-tail width foreshortening
        float farTail = clamp(uSide * uAngleX, 0.0, 1.0);
        pos.x *= (1.0 - farTail * 0.08);
        pos.x += dx - uAngleX * 0.068 * bend1;
        pos.y -= abs(dx) * 0.14 - uAngleY * 0.036 * bend1;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uTex, vUv);
        if (c.a < 0.01) discard;
        gl_FragColor = c;
        #include <colorspace_fragment>
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// 2. TRUE LIVE2D / SPINE 2D HIERARCHICAL BONE RIG + 13-LAYER DRAW ORDER STACK
// ---------------------------------------------------------------------------
const PX = 0.003125;

// Exact canonical v4 feature layout from `face_features_meta.json` (zero async layout pop!)
const FEAT = {
  eye_l:  { cx: 0.307155, cy: 0.588415, w: 0.272251, h: 0.192073 },
  eye_r:  { cx: 0.694590, cy: 0.589939, w: 0.272251, h: 0.192073 },
  brow_l: { cx: 0.324607, cy: 0.503811, w: 0.178010, h: 0.044207 },
  brow_r: { cx: 0.675393, cy: 0.503811, w: 0.178010, h: 0.044207 },
  mouth:  { cx: 0.501745, cy: 0.723323, w: 0.176265, h: 0.108232 },
};

const chibiRoot = new THREE.Group();
scene.add(chibiRoot);

// Soft studio floor contact shadow beneath purple boots
const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = 256; shadowCanvas.height = 128;
const sctx = shadowCanvas.getContext('2d');
const grad = sctx.createRadialGradient(128, 64, 14, 128, 64, 118);
grad.addColorStop(0, 'rgba(46, 34, 78, 0.24)');
grad.addColorStop(0.55, 'rgba(46, 34, 78, 0.09)');
grad.addColorStop(1, 'rgba(46, 34, 78, 0.0)');
sctx.fillStyle = grad; sctx.fillRect(0, 0, 256, 128);
const shadowMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(1.12, 0.18),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthTest: false, depthWrite: false })
);
shadowMesh.position.set(0, -0.84, 0);
shadowMesh.renderOrder = 0;
scene.add(shadowMesh);

// Ground pivot at boots sole (-0.84)
const groundPivot = new THREE.Group();
groundPivot.position.set(0, -0.84, 0);
chibiRoot.add(groundPivot);

// Hips Bone (shifts subtly in contrapposto when bending!)
const HIPS_BASE_Y = 0.44;
const hipsBone = new THREE.Group();
hipsBone.position.set(0, HIPS_BASE_Y, 0);
groundPivot.add(hipsBone);

// Legs (`12x24` foot-pinned meshes, renderOrder = 2)
const legW = 76 * PX, legH = legW * (545 / 276);
const legLBone = new THREE.Group();
legLBone.position.set(-42 * PX, -24 * PX, 0);
const meshLegL = new THREE.Mesh(makePivotedGeo(legW, legH, 0.52, 0.14, 12, 24), makeLegWarpMat('/rig_parts/part_leg_l.png', -1));
meshLegL.renderOrder = 2;
legLBone.add(meshLegL);
hipsBone.add(legLBone);

const legRBone = new THREE.Group();
legRBone.position.set(42 * PX, -24 * PX, 0);
const meshLegR = new THREE.Mesh(makePivotedGeo(legW, legH, 0.48, 0.14, 12, 24), makeLegWarpMat('/rig_parts/part_leg_r.png', 1));
meshLegR.renderOrder = 2;
legRBone.add(meshLegR);
hipsBone.add(legRBone);

// Torso Bone (`24x32` Curved Spine C-Bend Warp Deformer, renderOrder = 4 & Collar = 6!)
const torsoW = 166 * PX, torsoH = torsoW * (715 / 536);
const torsoBone = new THREE.Group();
torsoBone.position.set(0, 52 * PX, 0);
const meshTorso = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50, 24, 32), makeTorsoWarpMat('/rig_parts/part_torso.png'));
meshTorso.renderOrder = 4;
torsoBone.add(meshTorso);

const meshCollarFront = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50, 24, 32), makeTorsoWarpMat('/rig_parts/part_collar_front.png'));
meshCollarFront.renderOrder = 6;
torsoBone.add(meshCollarFront);
hipsBone.add(torsoBone);

// Arms (children of torsoBone, tucked slightly deeper inside hoodie shoulder sockets -> zero seam at ±100% bend!)
const armW = 118 * PX, armH = armW * (471 / 480);
const ARM_L_BASE = { x: -63 * PX, y: 52 * PX };
const ARM_R_BASE = { x: 63 * PX, y: 52 * PX };

const armLBone = new THREE.Group();
armLBone.position.set(ARM_L_BASE.x, ARM_L_BASE.y, 0);
const meshArmL = new THREE.Mesh(makePivotedGeo(armW, armH, 0.82, 0.18), makeSpriteMat('/rig_parts/part_arm_l.png'));
meshArmL.renderOrder = 3;
armLBone.add(meshArmL);
torsoBone.add(armLBone);

const armRBone = new THREE.Group();
armRBone.position.set(ARM_R_BASE.x, ARM_R_BASE.y, 0);
const meshArmR = new THREE.Mesh(makePivotedGeo(armW, armH, 0.18, 0.18), makeSpriteMat('/rig_parts/part_arm_r.png'));
meshArmR.renderOrder = 3;
armRBone.add(meshArmR);
torsoBone.add(armRBone);

// Neck-Blended Head Bone (child of torsoBone, snugly seated inside purple hood collar!)
const headW = 236 * PX, headH = headW * (656 / 573);
const HEAD_BASE_Y = 76 * PX;
const headBone = new THREE.Group();
headBone.position.set(0, HEAD_BASE_Y, 0);
torsoBone.add(headBone);

// L5: Unchanging Bare Face Base (`24x24` Warp Deformer, renderOrder = 5)
const meshFaceBase = new THREE.Mesh(makePivotedGeo(headW, headH, 0.50, 0.88, 24, 24), matFaceBase);
meshFaceBase.renderOrder = 5;
headBone.add(meshFaceBase);

// Helper to convert canonical normalized head coords -> exact local position inside `headBone`
function featPos(f) {
  return {
    x: (f.cx - 0.50) * headW,
    y: (0.88 - f.cy) * headH,
    w: f.w * headW,
    h: f.h * headH,
  };
}

// L7: Independent Left & Right Live2D Eyes (behind Front Bangs! Far-eye foreshortening + smooth blink + live violet iris!)
const fpEyeL = featPos(FEAT.eye_l);
const matEyeL = makeLive2DEyeMat('l');
const eyeLGroup = new THREE.Group();
eyeLGroup.position.set(fpEyeL.x, fpEyeL.y, 0);
const meshEyeL = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeL.w, fpEyeL.h), matEyeL);
meshEyeL.renderOrder = 7;
eyeLGroup.add(meshEyeL);
headBone.add(eyeLGroup);

const fpEyeR = featPos(FEAT.eye_r);
const matEyeR = makeLive2DEyeMat('r');
const eyeRGroup = new THREE.Group();
eyeRGroup.position.set(fpEyeR.x, fpEyeR.y, 0);
const meshEyeR = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeR.w, fpEyeR.h), matEyeR);
meshEyeR.renderOrder = 7;
eyeRGroup.add(meshEyeR);
headBone.add(eyeRGroup);

// L8: Independent Smooth Eyebrows (behind Front Bangs -> peek naturally at every Angle X/Y!)
const fpBrowL = featPos(FEAT.brow_l);
const browLGroup = new THREE.Group();
browLGroup.position.set(fpBrowL.x, fpBrowL.y, 0);
const meshBrowL = new THREE.Mesh(new THREE.PlaneGeometry(fpBrowL.w, fpBrowL.h), makeSpriteMat('/rig_parts/feat_brow_l.png'));
meshBrowL.renderOrder = 8;
browLGroup.add(meshBrowL);
headBone.add(browLGroup);

const fpBrowR = featPos(FEAT.brow_r);
const browRGroup = new THREE.Group();
browRGroup.position.set(fpBrowR.x, fpBrowR.y, 0);
const meshBrowR = new THREE.Mesh(new THREE.PlaneGeometry(fpBrowR.w, fpBrowR.h), makeSpriteMat('/rig_parts/feat_brow_r.png'));
meshBrowR.renderOrder = 8;
browRGroup.add(meshBrowR);
headBone.add(browRGroup);

// L9: Independent Mouth (Skin-Free Smile <-> Skin-Free Happy Open D-Mouth -> 0.0 Skin Color Shift!)
const fpMouth = featPos(FEAT.mouth);
const mouthGroup = new THREE.Group();
mouthGroup.position.set(fpMouth.x, fpMouth.y, 0);
const matMouthSmile = makeSpriteMat('/rig_parts/feat_mouth_smile.png');
const matMouthHappy = makeSpriteMat('/rig_parts/feat_mouth_happy.png');
matMouthHappy.uniforms.uOpacity.value = 0.0;
const meshMouthSmile = new THREE.Mesh(new THREE.PlaneGeometry(fpMouth.w, fpMouth.h), matMouthSmile);
const meshMouthHappy = new THREE.Mesh(new THREE.PlaneGeometry(fpMouth.w, fpMouth.h), matMouthHappy);
meshMouthSmile.renderOrder = 9;
meshMouthHappy.renderOrder = 9;
mouthGroup.add(meshMouthSmile);
mouthGroup.add(meshMouthHappy);
headBone.add(mouthGroup);

// L10: Standalone Front Bangs (`24x24` Warp Deformer strictly ABOVE eyes & brows -> ZERO Hair Cut-Off EVER!)
const meshFrontBangs = new THREE.Mesh(makePivotedGeo(headW, headH, 0.50, 0.88, 24, 24), matFrontBangs);
meshFrontBangs.renderOrder = 10;
headBone.add(meshFrontBangs);

// L11: Standalone Crown Ahoge Bone (tracks skull crown + snappy spring!)
const ahogeW = 54 * PX, ahogeH = ahogeW * (174 / 153);
const ahogeBone = new THREE.Group();
ahogeBone.position.set(-2 * PX, 230 * PX, 0);
const meshAhoge = new THREE.Mesh(makePivotedGeo(ahogeW, ahogeH, 0.45, 0.88), makeSpriteMat('/rig_parts/part_ahoge.png'));
meshAhoge.renderOrder = 11;
ahogeBone.add(meshAhoge);
headBone.add(ahogeBone);

// L1: Giant 2-Stage Cascaded Pendulum Twin-Tails (children of headBone at exact temples!)
const tailW = 172 * PX, tailH = tailW * (1027 / 427);
const matTailL = makeCascadedTailMat('/rig_parts/part_tail_l.png', -1.0);
const matTailR = makeCascadedTailMat('/rig_parts/part_tail_r.png', 1.0);

const tailLBone = new THREE.Group();
tailLBone.position.set(-102 * PX, 194 * PX, 0);
const meshTailL = new THREE.Mesh(makePivotedGeo(tailW, tailH, 0.80, 0.09, 16, 48), matTailL);
meshTailL.renderOrder = 1;
tailLBone.add(meshTailL);
headBone.add(tailLBone);

const tailRBone = new THREE.Group();
tailRBone.position.set(102 * PX, 194 * PX, 0);
const meshTailR = new THREE.Mesh(makePivotedGeo(tailW, tailH, 0.20, 0.09, 16, 48), matTailR);
meshTailR.renderOrder = 1;
tailRBone.add(meshTailR);
headBone.add(tailRBone);

const hitTargets = [meshFaceBase, meshTorso, meshArmL, meshArmR, meshLegL, meshLegR];

// L12: Cute Floating Lavender Star Sparkles for Headpat / Hop / Wave
const SPARK_N = 22;
const spPos = new Float32Array(SPARK_N * 3);
const spState = Array.from({ length: SPARK_N }, () => ({ x: 0, y: 10, vx: 0, vy: 0, life: 0 }));
const spGeo = new THREE.BufferGeometry();
spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
const sparkCanvas = document.createElement('canvas');
sparkCanvas.width = 64; sparkCanvas.height = 64;
const spc = sparkCanvas.getContext('2d');
spc.fillStyle = '#8b62f5';
spc.beginPath();
spc.moveTo(32, 4); spc.quadraticCurveTo(34, 30, 60, 32);
spc.quadraticCurveTo(34, 34, 32, 60); spc.quadraticCurveTo(30, 34, 4, 32);
spc.quadraticCurveTo(30, 30, 32, 4); spc.fill();
const sparkles = new THREE.Points(spGeo, new THREE.PointsMaterial({
  map: new THREE.CanvasTexture(sparkCanvas),
  size: 0.14,
  transparent: true,
  depthTest: false,
  depthWrite: false,
}));
sparkles.renderOrder = 12;
scene.add(sparkles);

function burstSparkles(cx, cy) {
  for (let i = 0; i < SPARK_N; i++) {
    const ang = (i / SPARK_N) * Math.PI * 2 + Math.random() * 0.4;
    const spd = 0.45 + Math.random() * 0.55;
    spState[i] = { x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd + 0.35, life: 0.75 + Math.random() * 0.35 };
  }
}

// ---------------------------------------------------------------------------
// 3. EXPRESSIONS, MOODS & CASCADED PHYSICS SPRINGS
// ---------------------------------------------------------------------------
// `eyeL` = viewer's left eye (Yulya's anatomical right eye)
// `eyeR` = viewer's right eye (Yulya's anatomical left eye)
const EXPR_CFG = {
  relaxed: { openL: 1.0, openR: 1.0, happy: 0.0, browLift: 0.0 },
  wink_l:  { openL: 1.0, openR: 0.0, happy: 0.0, browLift: 0.15 },
  wink_r:  { openL: 0.0, openR: 1.0, happy: 0.0, browLift: 0.15 },
  happy:   { openL: 0.0, openR: 0.0, happy: 1.0, browLift: 0.45 },
};

let targetExpr = 'relaxed';
let activeMode = 'idle';
let bounceScale = 1.0;
let parallaxScale = 1.0;
let blushTarget = 0.0;
let revertTimer = 0;

// Smooth expression channels (no harsh frame snapping!)
const exprState = { openL: 1.0, openR: 1.0, happy: 0.0, browLift: 0.0 };

function setExpression(name, tempSec = 0) {
  if (!EXPR_CFG[name]) return;
  targetExpr = name;
  revertTimer = tempSec;
  document.querySelectorAll('[data-expr]').forEach((b) => b.classList.toggle('active', b.dataset.expr === name));
}

function setMode(mode) {
  activeMode = mode;
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  if (mode === 'wave') {
    setExpression('wink_l', 0);
    blushTarget = 0.55;
    squishSpring.impulse(0.6);
    ahogeSpring.impulse(4.0);
  } else if (mode === 'hop') {
    setExpression('happy', 0);
    blushTarget = 0.65;
    burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.65);
  } else {
    setExpression('relaxed', 0);
    blushTarget = 0.0;
  }
}

// Body, Head, Bangs, Sleeves & 2-Stage Cascaded Twin-Tail Springs!
const headTiltSpring = new Spring1D(88, 9.8);
const bodyBendSpring = new Spring1D(52, 8.2);
const squishSpring = new Spring1D(165, 10.5);
const headSquishSpring = new Spring1D(175, 10.0);
const bangsSpring = new Spring1D(95, 7.8);
const armLSpring = new Spring1D(58, 7.2);
const armRSpring = new Spring1D(60, 7.4);
// Stage 1 (upper tail) -> Stage 2 (lower tail tip cascade!)
const tailL1 = new Spring1D(44, 5.2);
const tailL2 = new Spring1D(30, 4.1);
const tailR1 = new Spring1D(46, 5.4);
const tailR2 = new Spring1D(32, 4.3);
const ahogeSpring = new Spring1D(175, 6.0);
const posXSpring = new Spring1D(75, 9.0);
const posYSpring = new Spring1D(110, 9.5);

function triggerHeadpat() {
  setExpression('happy', 2.2);
  blushTarget = 0.85;
  headSquishSpring.impulse(2.5 * bounceScale);
  squishSpring.impulse(1.25 * bounceScale);
  ahogeSpring.impulse(6.0 * bounceScale);
  bangsSpring.impulse((Math.random() < 0.5 ? 1 : -1) * 1.4 * bounceScale);
  tailL1.impulse(-0.34 * bounceScale);
  tailR1.impulse(0.34 * bounceScale);
  headTiltSpring.impulse((Math.random() < 0.5 ? 1 : -1) * 0.36);
  burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.68);
}

// ---------------------------------------------------------------------------
// 4. POINTER TRACKING (STAGGERED EYE -> HEAD -> BODY), CLICKS & PICK-UP
// ---------------------------------------------------------------------------
const mouseRaw = new THREE.Vector2(0, 0);
const eyeSmooth = new THREE.Vector2(0, 0);
const headSmooth = new THREE.Vector2(0, 0);
const headPrev = new THREE.Vector2(0, 0);
const bodySmooth = new THREE.Vector2(0, 0);

const raycaster = new THREE.Raycaster();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const intersectPt = new THREE.Vector3();

let pointerDown = false;
let pickedUp = false;
let downScreen = { x: 0, y: 0 };
let grabOffset = { x: 0, y: 0 };
let prevRootX = 0, prevRootY = 0;

window.addEventListener('pointermove', (e) => {
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = -(e.clientY / window.innerHeight) * 2 + 1;
  mouseRaw.set(THREE.MathUtils.clamp(nx, -1, 1), THREE.MathUtils.clamp(ny, -1, 1));

  if (pointerDown) {
    const moved = Math.hypot(e.clientX - downScreen.x, e.clientY - downScreen.y);
    if (moved > 8 && !pickedUp) {
      pickedUp = true;
      canvas.classList.add('picking');
      setExpression('wink_l', 0);
      blushTarget = 0.65;
    }
    if (pickedUp) {
      raycaster.setFromCamera(mouseRaw, camera);
      if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
        posXSpring.target = THREE.MathUtils.clamp(intersectPt.x - grabOffset.x, -1.5, 1.5);
        posYSpring.target = THREE.MathUtils.clamp(intersectPt.y - grabOffset.y, 0.06, 1.05);
      }
    }
  }
});

canvas.addEventListener('pointerdown', (e) => {
  const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(hitTargets);
  if (hits.length === 0) return;
  pointerDown = true;
  pickedUp = false;
  downScreen = { x: e.clientX, y: e.clientY };
  if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
    grabOffset.x = intersectPt.x - chibiRoot.position.x;
    grabOffset.y = intersectPt.y - chibiRoot.position.y;
  }
});

window.addEventListener('pointerup', (e) => {
  if (!pointerDown) return;
  const wasPicked = pickedUp;
  pointerDown = false;
  pickedUp = false;
  canvas.classList.remove('picking');

  if (wasPicked) {
    posXSpring.target = 0;
    posYSpring.target = 0;
    squishSpring.impulse(2.4 * bounceScale);
    headSquishSpring.impulse(1.5 * bounceScale);
    tailL1.impulse(-0.38 * bounceScale);
    tailR1.impulse(0.38 * bounceScale);
    setExpression('happy', 1.2);
    burstSparkles(chibiRoot.position.x, -0.72);
    return;
  }

  const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(hitTargets);
  if (hits.length === 0) return;
  const localY = hits[0].point.y - chibiRoot.position.y;
  const localX = hits[0].point.x - chibiRoot.position.x;

  if (localY > 0.34) {
    triggerHeadpat();
  } else if (localY > 0.04) {
    setExpression(localX < 0 ? 'wink_r' : 'wink_l', 1.8);
    blushTarget = 0.65;
    headTiltSpring.impulse(localX < 0 ? 0.38 : -0.38);
    bangsSpring.impulse(localX < 0 ? -0.9 : 0.9);
    ahogeSpring.impulse(3.8 * bounceScale);
    burstSparkles(hits[0].point.x, hits[0].point.y + 0.1);
  } else {
    posYSpring.impulse(3.2 * bounceScale);
    squishSpring.impulse(-1.4 * bounceScale);
    tailL1.impulse(-0.34 * bounceScale);
    tailR1.impulse(0.34 * bounceScale);
    setExpression('happy', 1.4);
    burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.35);
  }
});

// UI Wiring
document.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
document.getElementById('btn-headpat').onclick = () => triggerHeadpat();
document.querySelectorAll('[data-expr]').forEach((b) => { b.onclick = () => setExpression(b.dataset.expr, 0); });
document.querySelectorAll('[data-cam]').forEach((b) => { b.onclick = () => setCameraPreset(b.dataset.cam); });
bounceSlider.addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  bounceScale = v / 100.0;
  bounceValEl.textContent = `${Math.round(v)}%`;
});
depthSlider.addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  parallaxScale = v / 100.0;
  depthValEl.textContent = `${Math.round(v)}%`;
});

// Debug & Automated Visual Stress QA Hooks
window.__chibiDebug = {
  gpuRenderer,
  setMode,
  setExpression,
  setCameraPreset,
  triggerHeadpat,
  setMouse: (x, y, instant = true) => {
    mouseRaw.set(x, y);
    if (instant) {
      eyeSmooth.set(x, y);
      headSmooth.set(x, y);
      headPrev.set(x, y);
      bodySmooth.set(x, y);
      bodyBendSpring.value = x;
      bodyBendSpring.target = x;
      headTiltSpring.value = -x * 0.11;
      headTiltSpring.target = -x * 0.11;
    }
  },
  setPickedUp: (on, x = 0.0, y = 0.28) => {
    pickedUp = on;
    posXSpring.target = on ? x : 0;
    posYSpring.target = on ? y : 0;
    if (on) { posXSpring.value = x; posYSpring.value = y; setExpression('wink_r', 0); }
  },
  setCameraInstant: (preset) => {
    setCameraPreset(preset);
    camState.x = camState.tx; camState.y = camState.ty; camState.z = camState.tz;
    camera.position.set(camState.x, camState.y, camState.z);
    camera.lookAt(camState.x, camState.y, 0);
  },
  getRigState: () => ({
    gpuRenderer,
    fps: Math.round(smoothedFps),
    mode: activeMode,
    expr: targetExpr,
    pickedUp,
    bodyX: +torsoWarpUniforms.uBodyX.value.toFixed(3),
    bodyY: +torsoWarpUniforms.uBodyY.value.toFixed(3),
    headAngleX: +headWarpUniforms.uAngleX.value.toFixed(3),
    headAngleY: +headWarpUniforms.uAngleY.value.toFixed(3),
    hipsX: +hipsBone.position.x.toFixed(4),
    eyeLScaleX: +eyeLGroup.scale.x.toFixed(3),
    eyeRScaleX: +eyeRGroup.scale.x.toFixed(3),
    blush: +headWarpUniforms.uBlush.value.toFixed(3),
  }),
};

// ---------------------------------------------------------------------------
// 5. 60 FPS LIVE2D FULL-BODY BEND + CASCADED PHYSICS ANIMATION LOOP
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
let smoothedFps = 60;
let frameCount = 0;
let timeAcc = 0;
let nextBlinkAt = 2.6;
let blinkProgress = -1;
let currentBlink = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (dt > 0) smoothedFps = smoothedFps * 0.92 + (1 / dt) * 0.08;
  frameCount++;
  timeAcc += dt;
  const t = timeAcc;

  // Camera smooth framing
  const cLerp = Math.min(1, dt * 8.0);
  camState.x += (camState.tx - camState.x) * cLerp;
  camState.y += (camState.ty - camState.y) * cLerp;
  camState.z += (camState.tz - camState.z) * cLerp;
  camera.position.set(camState.x, camState.y, camState.z);
  camera.lookAt(camState.x, camState.y, 0);

  // Staggered Live2D mouse tracking: Eyes lead -> Head follows -> Full Body bends with weight!
  headPrev.copy(headSmooth);
  eyeSmooth.lerp(mouseRaw, Math.min(1, dt * 14.0));
  headSmooth.lerp(mouseRaw, Math.min(1, dt * 8.2));
  bodySmooth.lerp(mouseRaw, Math.min(1, dt * 4.6));

  const hvx = (headSmooth.x - headPrev.x) / Math.max(dt, 0.008);
  const hvy = (headSmooth.y - headPrev.y) / Math.max(dt, 0.008);

  // Decoupled Physics Impulses (Live2D golden rule: hair, bangs & sleeves react to velocity!)
  bangsSpring.impulse(-hvx * 0.14 * bounceScale);
  ahogeSpring.impulse(-hvx * 0.25 * bounceScale);
  armLSpring.impulse(-hvx * 0.09 * bounceScale);
  armRSpring.impulse(-hvx * 0.09 * bounceScale);
  tailL1.impulse((-hvx * 0.032 + hvy * 0.008) * bounceScale);
  tailR1.impulse((-hvx * 0.034 - hvy * 0.008) * bounceScale);

  // Pick-Up / Drop root springs
  const rx = posXSpring.step(dt);
  const ry = Math.max(0, posYSpring.step(dt));
  const rvx = (rx - prevRootX) / Math.max(dt, 0.008);
  const rvy = (ry - prevRootY) / Math.max(dt, 0.008);
  prevRootX = rx; prevRootY = ry;

  // Compute Action/Mood baseline poses
  let hopY = 0;
  let armLBaseRot = Math.sin(t * 2.15) * 0.06;
  let armRBaseRot = -Math.sin(t * 2.15) * 0.06;
  let legLRot = 0;
  let legRRot = 0;
  let modeTilt = 0;
  let modeBodyZ = Math.sin(t * 1.2) * 0.18;

  if (pickedUp) {
    legLRot = -0.14 + Math.sin(t * 12.0) * 0.16;
    legRRot = 0.14 - Math.sin(t * 12.0) * 0.16;
    armLBaseRot = -0.32 + Math.sin(t * 10.5) * 0.22;
    armRBaseRot = 0.32 - Math.sin(t * 10.5) * 0.22;
    modeBodyZ = THREE.MathUtils.clamp(-rvx * 0.55, -1.0, 1.0);
    modeTilt = THREE.MathUtils.clamp(-rvx * 0.08, -0.18, 0.18);
    tailL1.impulse((-rvx * 0.05 + rvy * 0.015) * bounceScale);
    tailR1.impulse((-rvx * 0.05 - rvy * 0.015) * bounceScale);
  } else if (activeMode === 'hop') {
    const ph = (t * 2.6) % 1.0;
    hopY = Math.sin(ph * Math.PI) * 0.22 * bounceScale;
    squishSpring.target = ph < 0.16 ? 0.25 * bounceScale : -0.13 * bounceScale * Math.sin(ph * Math.PI);
    armLBaseRot = -0.22 - Math.sin(ph * Math.PI) * 0.72;
    armRBaseRot = 0.22 + Math.sin(ph * Math.PI) * 0.72;
    legLRot = -0.10 - Math.sin(ph * Math.PI) * 0.14;
    legRRot = 0.10 + Math.sin(ph * Math.PI) * 0.14;
    modeTilt = Math.sin(t * 2.6 * Math.PI) * 0.08;
    modeBodyZ = Math.sin(t * 2.6 * Math.PI) * 0.35;
  } else if (activeMode === 'wave') {
    squishSpring.target = Math.sin(t * 3.8) * 0.038;
    armRBaseRot = 1.12 + Math.sin(t * 8.5) * 0.28;
    armLBaseRot = 0.08 + Math.sin(t * 2.4) * 0.06;
    legRRot = Math.max(0, Math.sin(t * 4.2)) * 0.06;
    modeTilt = 0.08 + Math.sin(t * 4.25) * 0.03;
    modeBodyZ = -0.25 + Math.sin(t * 4.25) * 0.12;
  } else {
    squishSpring.target = Math.sin(t * 2.4) * 0.036 * bounceScale;
    modeTilt = Math.sin(t * 1.2) * 0.025;
  }

  // Root placement & studio shadow scaling
  chibiRoot.position.set(rx, ry + hopY, 0);
  const lift = ry + hopY;
  shadowMesh.position.x = rx;
  const shScale = Math.max(0.45, 1.0 - lift * 0.42);
  shadowMesh.scale.set(shScale, shScale, 1);

  // Step all springs (2-stage cascaded twin-tails!)
  const sq = squishSpring.step(dt);
  const hSq = headSquishSpring.step(dt);
  const breath = Math.sin(t * 2.4);

  bodyBendSpring.target = bodySmooth.x * parallaxScale;
  const bodyX = THREE.MathUtils.clamp(bodyBendSpring.step(dt), -1.35, 1.35);
  const bodyY = THREE.MathUtils.clamp(bodySmooth.y * parallaxScale, -1.2, 1.2);
  const bodyZ = THREE.MathUtils.clamp(bodyX * 0.65 + modeBodyZ, -1.35, 1.35);

  const angleX = THREE.MathUtils.clamp(headSmooth.x * parallaxScale, -1.35, 1.35);
  const angleY = THREE.MathUtils.clamp(headSmooth.y * parallaxScale, -1.2, 1.2);

  // Coordinated Spine -> Neck -> Head Z-roll (leaning right gently rolls torso & head right!)
  headTiltSpring.target = -angleX * 0.105 + modeTilt;
  const headZ = headTiltSpring.step(dt);

  const bangsSway = bangsSpring.step(dt);
  const armLSway = armLSpring.step(dt);
  const armRSway = armRSpring.step(dt);
  const ah = ahogeSpring.step(dt);

  // 2-Stage Cascaded Twin-Tail Pendulums (Stage 1 drives Stage 2!)
  tailL1.target = -bodyX * 0.12;
  tailR1.target = -bodyX * 0.12;
  const tL1 = tailL1.step(dt);
  const tR1 = tailR1.step(dt);
  tailL2.target = tL1 * 1.25;
  tailR2.target = tR1 * 1.25;
  const tL2 = tailL2.step(dt);
  const tR2 = tailR2.step(dt);

  // -------------------------------------------------------------------------
  // APPLY FULL-BODY LIVE2D / SPINE 2D DEFORMATIONS
  // -------------------------------------------------------------------------
  // 1. Grounded Squash & Stretch
  groundPivot.scale.set(1.0 + sq * 0.085, 1.0 - sq * 0.075, 1.0);

  // 2. Contrapposto Hips + Foot-Pinned Grounded Legs!
  const grounded = (!pickedUp && hopY < 0.015) ? 1.0 : 0.0;
  const hipShiftX = bodyX * 0.044 * grounded;
  const hipShiftY = (-Math.abs(bodyX) * 0.015 + bodyY * 0.016) * grounded;
  hipsBone.position.set(hipShiftX, HIPS_BASE_Y + hipShiftY, 0);
  // Subtle hip sway tilt
  hipsBone.rotation.z = -bodyX * 0.032 * grounded;

  legWarpUniforms.uHipShiftX.value = hipShiftX;
  legWarpUniforms.uHipShiftY.value = hipShiftY;
  legWarpUniforms.uGrounded.value += (grounded - legWarpUniforms.uGrounded.value) * Math.min(1, dt * 16.0);

  const lLerp = Math.min(1, dt * 14.0);
  legLBone.rotation.z += (legLRot - legLBone.rotation.z) * lLerp;
  legRBone.rotation.z += (legRRot - legRBone.rotation.z) * lLerp;

  // 3. Curved Spine C-Bend Hoodie Torso & Collar Warp Deformer!
  torsoWarpUniforms.uBodyX.value = bodyX;
  torsoWarpUniforms.uBodyY.value = bodyY;
  torsoWarpUniforms.uBodyZ.value = bodyZ;
  torsoWarpUniforms.uBreath.value = breath;
  // Gentle whole-torso rotation adds to the curved C-bend for natural full-body lean!
  torsoBone.rotation.z = -bodyX * 0.068 - modeBodyZ * 0.04;

  // 4. Analytically Locked Shoulder Sockets + Counter-Shrugging Pendulum Sleeves!
  const shLOff = evalTorsoWarpOffset(ARM_L_BASE.x, 0.14, 0.72, bodyX, bodyY, bodyZ, breath);
  const shROff = evalTorsoWarpOffset(ARM_R_BASE.x, 0.86, 0.72, bodyX, bodyY, bodyZ, breath);
  armLBone.position.set(ARM_L_BASE.x + shLOff.dx, ARM_L_BASE.y + shLOff.dy, 0);
  armRBone.position.set(ARM_R_BASE.x + shROff.dx, ARM_R_BASE.y + shROff.dy, 0);

  // Arms follow body lean with natural weight + delayed pendulum inertia!
  const armLTarget = armLBaseRot + bodyX * 0.13 + armLSway * 0.35;
  const armRTarget = armRBaseRot + bodyX * 0.13 + armRSway * 0.35;
  armLBone.rotation.z += (armLTarget - armLBone.rotation.z) * lLerp;
  armRBone.rotation.z += (armRTarget - armRBone.rotation.z) * lLerp;

  // 5. Analytically Locked 45%-Blended Neck Socket -> Head Bone!
  const neckOff = evalTorsoWarpOffset(0.0, 0.50, 0.88, bodyX, bodyY, bodyZ, breath);
  headBone.position.set(
    neckOff.dx + angleX * 0.022,
    HEAD_BASE_Y + neckOff.dy + angleY * 0.018,
    0
  );
  headBone.rotation.z = headZ;
  headBone.scale.set(1.0 + hSq * 0.11, 1.0 - hSq * 0.10, 1.0);

  // 6. Bare Face Base + Standalone Front Bangs Warp Uniforms
  headWarpUniforms.uAngleX.value = angleX;
  headWarpUniforms.uAngleY.value = angleY;
  headWarpUniforms.uBangsSway.value = bangsSway;
  headWarpUniforms.uTime.value = t;
  headWarpUniforms.uBlush.value += (blushTarget - headWarpUniforms.uBlush.value) * Math.min(1, dt * 5.5);

  // 7. True Live2D Multi-Depth Facial Feature Parallax + Far-Eye Horizontal Foreshortening!
  const eyeParX = angleX * 0.032;
  const eyeParY = angleY * 0.024;
  // Far eye narrows horizontally (`scaleX`), near eye opens slightly -> unmistakable 2.5D head turn!
  const eyeLScaleX = THREE.MathUtils.clamp(1.0 + angleX * 0.065 - Math.max(0, -angleX) * 0.075, 0.84, 1.06);
  const eyeRScaleX = THREE.MathUtils.clamp(1.0 - angleX * 0.065 - Math.max(0, angleX) * 0.075, 0.84, 1.06);

  eyeLGroup.position.set(fpEyeL.x + eyeParX, fpEyeL.y + eyeParY - angleX * 0.005, 0);
  eyeRGroup.position.set(fpEyeR.x + eyeParX, fpEyeR.y + eyeParY + angleX * 0.005, 0);
  eyeLGroup.scale.set(eyeLScaleX, 1.0, 1.0);
  eyeRGroup.scale.set(eyeRScaleX, 1.0, 1.0);

  // Eyebrows shift slightly prouder than eyes & react to expressions + Look-Up/Down!
  const cfg = EXPR_CFG[targetExpr];
  const eLerp = Math.min(1, dt * 15.0);
  exprState.openL += (cfg.openL - exprState.openL) * eLerp;
  exprState.openR += (cfg.openR - exprState.openR) * eLerp;
  exprState.happy += (cfg.happy - exprState.happy) * eLerp;
  exprState.browLift += (cfg.browLift - exprState.browLift) * eLerp;

  const browParX = angleX * 0.034;
  const browParY = angleY * 0.028 + exprState.browLift * 0.014;
  const winkDipL = (1.0 - exprState.openL) * (1.0 - exprState.happy) * -0.008;
  const winkDipR = (1.0 - exprState.openR) * (1.0 - exprState.happy) * -0.008;
  browLGroup.position.set(fpBrowL.x + browParX, fpBrowL.y + browParY + winkDipL, 0);
  browRGroup.position.set(fpBrowR.x + browParX, fpBrowR.y + browParY + winkDipR, 0);
  browLGroup.scale.set(eyeLScaleX, 1.0, 1.0);
  browRGroup.scale.set(eyeRScaleX, 1.0, 1.0);

  // Mouth shifts proudest (+0.72x) & crossfades cleanly between Smile and Happy Open D-Mouth!
  mouthGroup.position.set(fpMouth.x + angleX * 0.038, fpMouth.y + angleY * 0.022, 0);
  mouthGroup.scale.set(1.0 - Math.abs(angleX) * 0.05, 1.0 + breath * 0.025, 1.0);
  matMouthSmile.uniforms.uOpacity.value = 1.0 - exprState.happy;
  matMouthHappy.uniforms.uOpacity.value = exprState.happy;

  // Auto-Blink (only blinks eyes that are currently open!)
  if (revertTimer > 0) {
    revertTimer -= dt;
    if (revertTimer <= 0 && !pickedUp && activeMode === 'idle') {
      setExpression('relaxed', 0);
      blushTarget = 0.0;
    }
  }
  if (blinkProgress < 0 && t >= nextBlinkAt) blinkProgress = 0;
  if (blinkProgress >= 0) {
    blinkProgress += dt / 0.145;
    if (blinkProgress >= 1.0) {
      blinkProgress = -1;
      currentBlink = 0;
      nextBlinkAt = t + (Math.random() < 0.22 ? 0.22 : 2.6 + Math.random() * 2.3);
    } else {
      currentBlink = Math.sin(blinkProgress * Math.PI);
    }
  }

  // Push live iris gaze + blink + expression openness into both independent Eye Shaders!
  const gx = THREE.MathUtils.clamp(eyeSmooth.x * 0.95, -1, 1);
  const gy = THREE.MathUtils.clamp(eyeSmooth.y * 0.85, -1, 1);
  matEyeL.uniforms.uGaze.value.set(gx, gy);
  matEyeR.uniforms.uGaze.value.set(gx, gy);
  matEyeL.uniforms.uOpenness.value = Math.max(0.0, exprState.openL * (1.0 - currentBlink));
  matEyeR.uniforms.uOpenness.value = Math.max(0.0, exprState.openR * (1.0 - currentBlink));
  matEyeL.uniforms.uHappyMix.value = exprState.happy;
  matEyeR.uniforms.uHappyMix.value = exprState.happy;

  // 8. Crown Ahoge & 2-Stage Cascaded Twin-Tails!
  ahogeBone.position.set(-2 * PX + angleX * 0.016, 230 * PX + angleY * 0.010, 0);
  ahogeBone.rotation.z = ah * 0.30 + Math.sin(t * 3.1) * 0.05;

  // Twin-tail roots shift subtly in opposite X parallax behind the head!
  tailLBone.position.set(-102 * PX - angleX * 0.016, 194 * PX - angleY * 0.010, 0);
  tailRBone.position.set(102 * PX - angleX * 0.016, 194 * PX - angleY * 0.010, 0);
  tailLBone.rotation.z = -headZ * 0.28 + tL1 * 0.26;
  tailRBone.rotation.z = -headZ * 0.28 + tR1 * 0.26;

  matTailL.uniforms.uTime.value = t;
  matTailL.uniforms.uSway1.value = tL1;
  matTailL.uniforms.uSway2.value = tL2;
  matTailL.uniforms.uAngleX.value = angleX;
  matTailL.uniforms.uAngleY.value = angleY;

  matTailR.uniforms.uTime.value = t;
  matTailR.uniforms.uSway1.value = tR1;
  matTailR.uniforms.uSway2.value = tR2;
  matTailR.uniforms.uAngleX.value = angleX;
  matTailR.uniforms.uAngleY.value = angleY;

  // 9. Update Floating Sparkles
  const spAttr = spGeo.attributes.position;
  for (let i = 0; i < SPARK_N; i++) {
    const s = spState[i];
    if (s.life > 0) {
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy -= 0.55 * dt;
      spAttr.setXYZ(i, s.x, s.y, 0.25);
    } else {
      spAttr.setXYZ(i, 0, 10, 0);
    }
  }
  spAttr.needsUpdate = true;

  renderer.render(scene, camera);

  if (frameCount === 2 || frameCount % 25 === 0) {
    gpuStatsEl.textContent = `${Math.round(smoothedFps)} FPS | Live2D Full-Body Rig | ${gpuShort}`;
  }
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
