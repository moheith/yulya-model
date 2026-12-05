import * as THREE from 'three';
import { YulyaPlayground } from './playground.js';
import { YulyaBodyPull } from './bodyPull.js';

const canvas = document.getElementById('stage');
const worldLayer = document.getElementById('world-layer');
const hitboxCanvas = document.getElementById('hitbox-canvas');
const emoteBadge = document.getElementById('emote-badge');
const gpuStatsEl = document.getElementById('gpu-stats');
const bounceSlider = document.getElementById('bounce-slider');
const bounceValEl = document.getElementById('bounce-val');
const depthSlider = document.getElementById('depth-slider');
const depthValEl = document.getElementById('depth-val');
const turnSlider = document.getElementById('turn-slider');
const turnValEl = document.getElementById('turn-val');
const eyeOpenSlider = document.getElementById('eyeopen-slider');
const eyeOpenValEl = document.getElementById('eyeopen-val');
const btnPickup = document.getElementById('btn-pickup');
const togMouse = document.getElementById('tog-mouse');
const togBlink = document.getElementById('tog-blink');
const togBlush = document.getElementById('tog-blush');
const togPlayground = document.getElementById('tog-playground');
const togAI = document.getElementById('tog-ai');
const togHitboxes = document.getElementById('tog-hitboxes');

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
const camState = { x: 0.40, y: 0.22, z: 7.50, tx: 0.40, ty: 0.22, tz: 7.50, preset: 'playground' };
let chibiScale = 0.66;
camera.position.set(camState.x, camState.y, camState.z);

function setCameraPreset(preset) {
  camState.preset = preset;
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === preset));
  if (preset === 'playground') {
    camState.tx = 0.40; camState.ty = 0.22; camState.tz = 7.50;
  } else if (preset === 'full') {
    camState.tx = 0.0; camState.ty = 0.04; camState.tz = 4.55;
  } else if (preset === 'close') {
    camState.tx = 0.0; camState.ty = 0.34; camState.tz = 2.42;
  } else if (preset === 'eyes') {
    camState.tx = 0.0; camState.ty = 0.41; camState.tz = 1.32;
  }
  if (typeof playground !== 'undefined') {
    const showBoxes = playgroundWanted && preset === 'playground';
    playground.setEnabled(showBoxes);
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

// Basic clean sRGB sprite shader (Arms, Ahoge, Eyebrows, Mouth, Walk Boots — DoubleSide for clean L/R mirroring!)
function makeSpriteMat(url, extraUniforms = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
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

// 1. Foot-Pinned Grounded + 2-Bone Knee/Ankle Walk Leg Warp Deformer (`16x28` mesh):
//    - Grounded modes: boot soles (uv.y <= 0.24) stay flat & glued to studio floor while upper thigh follows hips!
//    - Walk cycle: true knee bend (`uKneeBend`) + boot/ankle pitch (`uAnklePitch`) + 2.5D stride depth (`uScaleX`)!
const legWarpUniforms = {
  uHipShiftX: { value: 0.0 },
  uHipShiftY: { value: 0.0 },
  uGrounded: { value: 1.0 },
};

function makeLegWarpMat(url, sideSign, legHeight) {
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
      uLegH: { value: legHeight },
      uKneeBend: { value: 0.0 },
      uAnklePitch: { value: 0.0 },
      uScaleX: { value: 1.0 },
    },
    vertexShader: `
      uniform float uHipShiftX, uHipShiftY, uGrounded, uSide, uLegH, uKneeBend, uAnklePitch, uScaleX;
      varying vec2 vUv;

      vec2 rot2(vec2 p, float a) {
        float c = cos(a), s = sin(a);
        return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
      }

      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.x *= uScaleX;

        // 1. Spine-2D Knee Bend (pivots cleanly at mid-legging knee, uv.y ~ 0.56 -> local y ~ -0.30 * uLegH)
        vec2 kneePos = vec2(0.0, -0.30 * uLegH);
        float wKnee = smoothstep(0.68, 0.44, uv.y);
        float aKnee = uKneeBend * -uSide * wKnee;
        vec2 p1 = kneePos + rot2(pos.xy - kneePos, aKnee);

        // 2. Boot / Ankle Pitch (levels chunky purple boot smoothly on stride lift & plant!)
        vec2 ankleBase = vec2(0.0, -0.54 * uLegH);
        vec2 anklePos = kneePos + rot2(ankleBase - kneePos, uKneeBend * -uSide);
        float wAnkle = smoothstep(0.46, 0.24, uv.y);
        vec2 p2 = anklePos + rot2(p1 - anklePos, uAnklePitch * uSide * wAnkle);
        pos.xy = p2;

        // 3. Foot-Pin Ground Anchor when standing/bending (boots glued flat to floor!)
        float t = smoothstep(0.22, 0.94, uv.y);
        float footPin = (1.0 - t) * uGrounded;
        pos.x -= uHipShiftX * footPin;
        pos.y -= uHipShiftY * footPin;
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

// 1b. Spine-2D Dual-Joint Elbow & Wrist Bend Arm Deformer (`20x20` mesh):
//     Shoulder stays 100% locked at local (0, 0) behind hoodie socket; forearm bends smoothly at elbow
//     and chibi hand flutters cleanly at wrist with ZERO tearing or stiff-board rotation!
function makeArmWarpMat(url, sideSign, armLength) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: loadTex(url) },
      uSide: { value: sideSign },        // -1 = viewer's left arm, +1 = viewer's right arm
      uArmLen: { value: armLength },
      uElbowBend: { value: 0.0 },        // positive = curls forearm upward/inward toward face!
      uWristFlex: { value: 0.0 },        // delayed wrist-hand flutter!
      uScaleX: { value: 1.0 },           // 2.5D turn foreshortening
    },
    vertexShader: `
      uniform float uSide, uArmLen, uElbowBend, uWristFlex, uScaleX;
      varying vec2 vUv;

      vec2 rot2(vec2 p, float a) {
        float c = cos(a), s = sin(a);
        return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
      }

      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.x *= uScaleX;

        // Arm bone unit direction in local shoulder-pivoted space (points diagonally down-outward)
        vec2 armDir = normalize(vec2(uSide * 0.71, -0.70));
        float s = clamp(dot(pos.xy, armDir) / max(uArmLen, 0.001), 0.0, 1.0);

        // Joint 1: Smooth Elbow Hinge at s = 0.43 (organic sleeve crease, zero tearing!)
        vec2 elbowPos = armDir * (uArmLen * 0.43);
        float wElbow = smoothstep(0.24, 0.56, s);
        float angElbow = uElbowBend * uSide * wElbow;
        vec2 p1 = elbowPos + rot2(pos.xy - elbowPos, angElbow);

        // Joint 2: Crisp Wrist / Hand Hinge at s = 0.72 (follows bent elbow cleanly!)
        vec2 wristLocal = armDir * (uArmLen * 0.72);
        vec2 wristPos = elbowPos + rot2(wristLocal - elbowPos, uElbowBend * uSide);
        float wWrist = smoothstep(0.62, 0.79, s);
        float angWrist = uWristFlex * uSide * wWrist;
        vec2 p2 = wristPos + rot2(p1 - wristPos, angWrist);

        pos.xy = p2;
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
  uTurnYaw: { value: 0.0 },
  uBreath: { value: 0.0 },
};

// Analytical mirror of the torso vertex shader so shoulders & neck sockets stay 100% locked to the bending & turning hoodie!
function evalTorsoWarpOffset(baseX, uvX, uvY, bodyX, bodyY, bodyZ, turnYaw, breath) {
  const v = THREE.MathUtils.clamp((uvY - 0.08) / 0.86, 0.0, 1.0);
  const u = (uvX - 0.5) * 2.0;
  const curve = v * v;
  const centerBulge = Math.cos(THREE.MathUtils.clamp(u * 1.25, -1.57, 1.57));
  const farSide = Math.max(0, u * Math.sign(turnYaw));
  const foreshortenDx = baseX * (-(Math.abs(bodyX) * 0.045 + Math.abs(turnYaw) * 0.085) * v);
  const dx =
    foreshortenDx -
    farSide * Math.abs(turnYaw) * 0.030 +
    (bodyX * 0.072 + bodyZ * 0.048) * curve +
    centerBulge * (bodyX * 0.022 + turnYaw * 0.044) * (0.25 + 0.75 * v) +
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
      uTurnYaw: torsoWarpUniforms.uTurnYaw,
      uBreath: torsoWarpUniforms.uBreath,
    },
    vertexShader: `
      uniform float uBodyX, uBodyY, uBodyZ, uTurnYaw, uBreath;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float v = clamp((uv.y - 0.08) / 0.86, 0.0, 1.0);
        float u = (uv.x - 0.5) * 2.0;
        float curve = v * v;
        float centerBulge = cos(clamp(u * 1.25, -1.57, 1.57));
        float farSide = clamp(u * sign(uTurnYaw), 0.0, 1.0);

        // 2.5D cylindrical torso yaw foreshortening + far-side depth wrap!
        pos.x *= (1.0 - (abs(uBodyX) * 0.045 + abs(uTurnYaw) * 0.085) * v);
        pos.x -= farSide * abs(uTurnYaw) * 0.030;
        // Spine C-curve bend + spherical 2.5D chest/logo/pocket turn + gentle breathing
        pos.x += (uBodyX * 0.072 + uBodyZ * 0.048) * curve;
        pos.x += centerBulge * (uBodyX * 0.022 + uTurnYaw * 0.044) * (0.25 + 0.75 * v);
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

// 2b. Live2D Bridged Neck + Collarbone/Upper-Chest Deformer (`24x32` mesh):
//     Collarbone/shoulders (`uv.y <= 0.75`) lock 1:1 to `torsoWarpUniforms`;
//     Upper neck (`uv.y > 0.75`, extending behind chin) smoothly tracks `headBone` parallax -> ZERO floating head EVER!
const neckBridgeUniforms = {
  uHeadPullX: { value: 0.0 },
  uHeadPullY: { value: 0.0 },
};

function makeNeckBridgeMat(url) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: loadTex(url) },
      uBodyX: torsoWarpUniforms.uBodyX,
      uBodyY: torsoWarpUniforms.uBodyY,
      uBodyZ: torsoWarpUniforms.uBodyZ,
      uTurnYaw: torsoWarpUniforms.uTurnYaw,
      uBreath: torsoWarpUniforms.uBreath,
      uHeadPullX: neckBridgeUniforms.uHeadPullX,
      uHeadPullY: neckBridgeUniforms.uHeadPullY,
    },
    vertexShader: `
      uniform float uBodyX, uBodyY, uBodyZ, uTurnYaw, uBreath, uHeadPullX, uHeadPullY;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float v = clamp((uv.y - 0.08) / 0.86, 0.0, 1.0);
        float u = (uv.x - 0.5) * 2.0;
        float curve = v * v;
        float centerBulge = cos(clamp(u * 1.25, -1.57, 1.57));
        float farSide = clamp(u * sign(uTurnYaw), 0.0, 1.0);

        // 1. Exact Torso Warp Deformer -> collarbone & shoulders stay 100% locked inside hoodie collar!
        pos.x *= (1.0 - (abs(uBodyX) * 0.045 + abs(uTurnYaw) * 0.085) * v);
        pos.x -= farSide * abs(uTurnYaw) * 0.030;
        pos.x += (uBodyX * 0.072 + uBodyZ * 0.048) * curve;
        pos.x += centerBulge * (uBodyX * 0.022 + uTurnYaw * 0.044) * (0.25 + 0.75 * v);
        pos.x += u * uBreath * 0.016 * sin(v * 3.14159);

        pos.y += -u * (uBodyX * 0.026 + uBodyZ * 0.022) * v;
        pos.y += uBodyY * 0.026 * v - abs(uBodyX) * 0.014 * curve;
        pos.y += uBreath * 0.020 * v;

        // 2. Smooth upper-neck bridge pull toward chin/headBone (uv.y > 0.74) -> neck bends organically with head!
        float neckTop = smoothstep(0.73, 0.90, uv.y);
        pos.x += uHeadPullX * neckTop;
        pos.y += uHeadPullY * neckTop;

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
  uCheekPullL: { value: new THREE.Vector2(0, 0) },
  uCheekPullR: { value: new THREE.Vector2(0, 0) },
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
    uCheekPullL: headWarpUniforms.uCheekPullL,
    uCheekPullR: headWarpUniforms.uCheekPullR,
  },
  vertexShader: `
    uniform float uAngleX, uAngleY;
    uniform vec2 uCheekPullL, uCheekPullR;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec3 pos = position;
      float u = (uv.x - 0.5) * 2.0;
      float v = (uv.y - 0.52) * 2.0;

      // Spherical 2.5D head turn: far cheek compresses inward, near cheek rounds softly
      float farSide = clamp(u * sign(uAngleX), 0.0, 1.0);
      pos.x -= farSide * abs(uAngleX) * 0.022;
      pos.x += (1.0 - u * u) * uAngleX * 0.014;

      // Angle Y chin/forehead tilt (look up -> chin lifts slightly, look down -> crown tilts forward)
      pos.y += (1.0 - u * u * 0.55) * uAngleY * 0.018;
      pos.y += -u * uAngleX * 0.008;
      // Subtle vertical jaw roundness
      pos.x += v * uAngleX * -0.009;

      // Elastic mochi Cheek Pinch deformer (smooth radial pull on soft lower cheek contour!)
      vec2 dL = (uv - vec2(0.28, 0.22)) * vec2(4.4, 4.8);
      vec2 dR = (uv - vec2(0.72, 0.22)) * vec2(4.4, 4.8);
      float cL = exp(-dot(dL, dL));
      float cR = exp(-dot(dR, dR));
      pos.xy += uCheekPullL * cL * 0.30 + uCheekPullR * cR * 0.30;

      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D uTex;
    uniform float uBlush;
    varying vec2 vUv;

    // Anti-aliased anime diagonal blush stroke SDF (smooth rounded pill!)
    float blushStroke(vec2 uv, vec2 center, float tilt) {
      vec2 p = uv - center;
      p.x -= p.y * tilt;
      float d = length(vec2(p.x / 0.0042, max(0.0, abs(p.y) - 0.011) / 0.0042));
      return 1.0 - smoothstep(0.55, 1.15, d);
    }

    void main() {
      vec4 c = texture2D(uTex, vUv);
      if (c.a < 0.01) discard;
      // Perfect anime chibi blush: soft luminous rose glow + cute nose-bridge flush + crisp diagonal /// hatch lines!
      if (uBlush > 0.01) {
        vec2 dL = (vUv - vec2(0.305, 0.305)) / vec2(0.098, 0.048);
        vec2 dR = (vUv - vec2(0.695, 0.305)) / vec2(0.098, 0.048);
        float cheekGlow = clamp(exp(-dot(dL, dL)) + exp(-dot(dR, dR)), 0.0, 1.0);
        // Soft nose-bridge flush at high blush (Shy / Hearts / Panic / Cheek Pinch / Headpat!)
        vec2 dBridge = (vUv - vec2(0.50, 0.312)) / vec2(0.18, 0.032);
        float bridgeGlow = exp(-dot(dBridge, dBridge)) * smoothstep(0.45, 0.95, uBlush) * 0.42;
        float glow = clamp(cheekGlow + bridgeGlow, 0.0, 1.0);
        c.rgb = mix(c.rgb, vec3(1.0, 0.44, 0.56), glow * uBlush * 0.44);

        // Crisp cute anime diagonal blush lines (/// ///) inside the rosy glow!
        float linesL = 0.0;
        linesL = max(linesL, blushStroke(vUv, vec2(0.268, 0.304), 0.38));
        linesL = max(linesL, blushStroke(vUv, vec2(0.296, 0.301), 0.38));
        linesL = max(linesL, blushStroke(vUv, vec2(0.324, 0.298), 0.38));
        float linesR = 0.0;
        linesR = max(linesR, blushStroke(vUv, vec2(0.676, 0.298), 0.38));
        linesR = max(linesR, blushStroke(vUv, vec2(0.704, 0.301), 0.38));
        linesR = max(linesR, blushStroke(vUv, vec2(0.732, 0.304), 0.38));
        float hatch = max(linesL, linesR) * smoothstep(0.22, 0.85, uBlush);
        c.rgb = mix(c.rgb, vec3(0.95, 0.34, 0.48), hatch * 0.58);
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
      pos.x -= farSide * abs(uAngleX) * 0.022;
      pos.x += (1.0 - u * u) * uAngleX * 0.014;
      pos.y += (1.0 - u * u * 0.55) * uAngleY * 0.018;
      pos.y += -u * uAngleX * 0.008;
      pos.x += v * uAngleX * -0.009;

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

// 5. True 5-Layer Live2D Eye Shader (Sclera Clip Mask -> Iris -> 1.16x Pupil -> Jiggling Pure-White Shine -> Top Lashes!)
//    - Top-down eyelid curtain closes naturally over a 100% round iris (ZERO flat cuts, ZERO baked iris ghosts!)
//    - Independent pupil shifts 1.16x faster for authentic corneal depth + subtle excitement dilation!
//    - Independent pure-white catchlights track 0.52x + spring-jiggle softly on gaze shifts, blinks & headpats!
function makeLive2DEyeMat(side) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uScleraTex: { value: loadTex(`/rig_parts/eye_${side}_sclera.png`) },
      uIrisTex: { value: loadTex(`/rig_parts/eye_${side}_iris.png`) },
      uPupilTex: { value: loadTex(`/rig_parts/eye_${side}_pupil.png`) },
      uShineTex: { value: loadTex(`/rig_parts/eye_${side}_shine.png`) },
      uStarTex: { value: loadTex(`/rig_parts/eye_${side}_star.png`) },
      uLashesTex: { value: loadTex(`/rig_parts/eye_${side}_lashes.png`) },
      uWinkTex: { value: loadTex(`/rig_parts/feat_eye_${side}_wink.png`) },
      uHappyTex: { value: loadTex(`/rig_parts/feat_eye_${side}_happy.png`) },
      uGaze: { value: new THREE.Vector2(0, 0) },
      uShineJiggle: { value: new THREE.Vector2(0, 0) },
      uPupilScale: { value: 1.0 },
      uOpenness: { value: 1.0 },   // 1.0 = wide open, 0.0 = closed wink/blink
      uHappyMix: { value: 0.0 },   // 1.0 = ^ ^ happy laughing arc
      uStarMix: { value: 0.0 },    // 1.0 = glowing golden-white 4-point starry eyes!
      uOpacity: { value: 1.0 },    // 0.0 when replaced cleanly by comic `><` or `@@` eyes!
      uIrisCenter: { value: new THREE.Vector2(side === 'l' ? 92.0 / 156.0 : 64.0 / 156.0, 1.0 - 71.0 / 126.0) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uScleraTex, uIrisTex, uPupilTex, uShineTex, uStarTex, uLashesTex, uWinkTex, uHappyTex;
      uniform vec2 uGaze, uShineJiggle, uIrisCenter;
      uniform float uOpenness, uHappyMix, uStarMix, uPupilScale, uOpacity;
      varying vec2 vUv;

      // Helper: clean alpha-over compositing in premultiplied color space (zero dark edge seams!)
      vec4 overPM(vec4 dstPM, vec4 src) {
        vec4 srcPM = vec4(src.rgb * src.a, src.a);
        return srcPM + dstPM * (1.0 - srcPM.a);
      }

      void main() {
        // Closed eye state (Wink / Blink / Happy ^ ^)
        vec4 closedWink = texture2D(uWinkTex, vUv);
        vec4 closedHappy = texture2D(uHappyTex, vUv);
        vec4 closedCol = mix(closedWink, closedHappy, clamp(uHappyMix, 0.0, 1.0));

        // Open eye state with TRUE Top-Down Live2D Eyelid Curtain (pivots at lower-lid baseline uv.y = 0.24!)
        float openScale = max(0.10, uOpenness);
        vec2 lidUv = vec2(vUv.x, (vUv.y - 0.24) / openScale + 0.24);
        vec4 openPM = vec4(0.0);

        if (lidUv.y >= 0.0 && lidUv.y <= 1.0) {
          // L1: Smooth Almond Sclera + Exact Curved Clip Mask!
          vec4 scl = texture2D(uScleraTex, lidUv);
          float clipMask = scl.a;

          // Subtle vertical eyelid drop pushes iris/pupil slightly down only at deep half-blink
          float blinkDrop = (1.0 - clamp(uOpenness, 0.0, 1.0)) * 0.032;

          // L2: Complete Standalone Violet Iris (stays 100% round inside shrinking sclera clip mask!)
          vec2 irisUv = vUv - vec2(uGaze.x * 0.092, uGaze.y * 0.078 - blinkDrop);
          vec4 ir = (irisUv.x >= 0.0 && irisUv.x <= 1.0 && irisUv.y >= 0.0 && irisUv.y <= 1.0)
            ? texture2D(uIrisTex, irisUv) : vec4(0.0);
          ir.a *= clipMask;

          // L3: Independent Center Pupil (1.16x corneal depth parallax + subtle excitement dilation!)
          vec2 pupShift = vec2(uGaze.x * 0.107, uGaze.y * 0.091 - blinkDrop);
          vec2 pupBase = vUv - pupShift;
          vec2 pupUv = (pupBase - uIrisCenter) / max(0.75, uPupilScale) + uIrisCenter;
          vec4 pu = (pupUv.x >= 0.0 && pupUv.x <= 1.0 && pupUv.y >= 0.0 && pupUv.y <= 1.0)
            ? texture2D(uPupilTex, pupUv) : vec4(0.0);
          pu.a *= ir.a;

          // L4: Independent Pure-White Specular Catchlights + Optional Starry-Eyed Sparkle Overlay!
          vec2 shUv = vUv - vec2(uGaze.x * 0.048, uGaze.y * 0.042 - blinkDrop * 0.5) - uShineJiggle;
          vec4 sh = (shUv.x >= 0.0 && shUv.x <= 1.0 && shUv.y >= 0.0 && shUv.y <= 1.0)
            ? texture2D(uShineTex, shUv) : vec4(0.0);
          sh.a *= clipMask;

          vec4 st = vec4(0.0);
          if (uStarMix > 0.01) {
            vec2 stUv = vUv - vec2(uGaze.x * 0.088, uGaze.y * 0.074 - blinkDrop) - uShineJiggle * 0.85;
            if (stUv.x >= 0.0 && stUv.x <= 1.0 && stUv.y >= 0.0 && stUv.y <= 1.0) {
              st = texture2D(uStarTex, stUv);
              st.a *= clipMask * uStarMix;
            }
          }

          // L5: Crisp Dark-Plum Eyelashes + Double-Eyelid Fold + Lower Rim/Ticks (STRICTLY ON TOP!)
          vec4 lash = texture2D(uLashesTex, lidUv);

          // Strict back-to-front Live2D compositing stack: Sclera -> Iris -> Pupil -> Star -> Shine -> Lashes!
          openPM = vec4(scl.rgb * scl.a, scl.a);
          openPM = overPM(openPM, ir);
          openPM = overPM(openPM, pu);
          if (st.a > 0.005) openPM = overPM(openPM, st);
          openPM = overPM(openPM, sh);
          openPM = overPM(openPM, lash);
        }

        // Smooth handoff: top-down eyelid curtain -> crisp closed/wink/happy lash curve!
        float closeMix = 1.0 - smoothstep(0.14, 0.34, uOpenness);
        vec4 closedPM = vec4(closedCol.rgb * closedCol.a, closedCol.a);
        vec4 finalPM = mix(openPM, closedPM, closeMix);
        finalPM *= uOpacity;
        if (finalPM.a < 0.01) discard;
        gl_FragColor = vec4(finalPM.rgb / max(finalPM.a, 0.001), finalPM.a);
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
      uPullVec: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: `
      uniform float uTime, uSway1, uSway2, uAngleX, uAngleY, uSide;
      uniform vec2 uPullVec;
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

        // Silky anchored hair-pull curve: ribbon bow (d=0) stays 100% glued to temple while mid-hair & curl arc cleanly toward hand!
        float pullCurve = smoothstep(0.06, 0.96, d);
        float pullArc = pow(pullCurve, 1.35);
        float pullX = uPullVec.x * pullArc * 0.50;
        float pullY = uPullVec.y * pullArc * 0.36 + abs(uPullVec.x) * sin(pullCurve * 3.14159) * 0.038;

        // Back-hair opposite 2.5D head-turn parallax + subtle far-tail width foreshortening
        float farTail = clamp(uSide * uAngleX, 0.0, 1.0);
        pos.x *= (1.0 - farTail * 0.08);
        pos.x += dx + pullX - uAngleX * 0.068 * bend1;
        pos.y += pullY - abs(dx) * 0.14 - uAngleY * 0.036 * bend1;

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

// 6b. Living 360° Turnaround Mesh Shader for 90° Side-Profile & 180° Back-View (`28x36` mesh):
//     Keeps purple boots 100% grounded on floor (uv.y <= 0.14), adds living breathing,
//     cascaded twin-tail wind/inertia sway, crown ahoge bounce, and subtle 2.5D body sway!
//     modeFlag: 1.0 = Side Right (tail on left uv.x < 0.45), -1.0 = Side Left (tail on right uv.x > 0.55), 0.0 = Back (both tails!)
function makeTurnViewWarpMat(url, modeFlag) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: loadTex(url) },
      uMode: { value: modeFlag },
      uTime: { value: 0 },
      uBreath: { value: 0 },
      uSwayL: { value: 0 },
      uSwayR: { value: 0 },
      uAhoge: { value: 0 },
      uLeanX: { value: 0 },
    },
    vertexShader: `
      uniform float uMode, uTime, uBreath, uSwayL, uSwayR, uAhoge, uLeanX;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;

        // 1. Grounded upper-body breathing & gentle lean (boots below uv.y = 0.15 stay 100% planted!)
        float bodyMask = smoothstep(0.14, 0.42, uv.y);
        float upperMask = smoothstep(0.24, 0.82, uv.y);
        pos.y += uBreath * 0.014 * bodyMask;
        pos.x += uLeanX * 0.036 * upperMask * upperMask;

        // 2. Living Twin-Tail Flow Physics (strictly isolated to outer twin-tail UV regions!)
        float tailDist = clamp((0.76 - uv.y) / 0.62, 0.0, 1.0);
        float tailBend = tailDist * tailDist;
        float breezeL = sin(uTime * 2.2 - tailDist * 3.1 - 0.6) * 0.022;
        float breezeR = sin(uTime * 2.2 - tailDist * 3.1 + 0.6) * 0.022;

        if (uMode > 0.5) {
          // Side Right (90°): giant twin-tail cascades down LEFT side (uv.x < 0.44)
          float tailMask = smoothstep(0.47, 0.30, uv.x) * smoothstep(0.08, 0.22, uv.y) * smoothstep(0.84, 0.72, uv.y);
          float dx = (uSwayL * 0.16 + breezeL) * tailBend * tailMask;
          pos.x += dx;
          pos.y -= abs(dx) * 0.14;
        } else if (uMode < -0.5) {
          // Side Left (-90°): giant twin-tail cascades down RIGHT side (uv.x > 0.56)
          float tailMask = smoothstep(0.53, 0.70, uv.x) * smoothstep(0.08, 0.22, uv.y) * smoothstep(0.84, 0.72, uv.y);
          float dx = (uSwayR * 0.16 + breezeR) * tailBend * tailMask;
          pos.x += dx;
          pos.y -= abs(dx) * 0.14;
        } else {
          // Back View (180°): BOTH giant twin-tails cascade outside shoulders (uv.x < 0.31 & uv.x > 0.69)
          float maskL = smoothstep(0.35, 0.22, uv.x) * smoothstep(0.10, 0.24, uv.y) * smoothstep(0.84, 0.70, uv.y);
          float maskR = smoothstep(0.65, 0.78, uv.x) * smoothstep(0.10, 0.24, uv.y) * smoothstep(0.84, 0.70, uv.y);
          float dxL = (uSwayL * 0.15 + breezeL) * tailBend * maskL;
          float dxR = (uSwayR * 0.15 + breezeR) * tailBend * maskR;
          pos.x += dxL + dxR;
          pos.y -= (abs(dxL) + abs(dxR)) * 0.14;
        }

        // 3. Crown Ahoge Bounce (uv.y > 0.88)
        float ahMask = smoothstep(0.87, 0.96, uv.y);
        pos.x += (uAhoge * 0.025 + sin(uTime * 3.1) * 0.008) * ahMask;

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

// Legs (`16x28` foot-pinned standing legs + dedicated studio-illustrated Bent-Knee Lift & Heel-Strike Walk legs!)
const legW = 76 * PX, legH = legW * (545 / 276);
const LEG_L_BASE = { x: -42 * PX, y: -24 * PX };
const LEG_R_BASE = { x: 42 * PX, y: -24 * PX };

const walkLiftH = legH * 0.96, walkLiftW = walkLiftH * (387 / 646);
const walkStepH = legH * 1.03, walkStepW = walkStepH * (365 / 712);
const sitLegH   = legH * 0.95, sitLegW   = sitLegH * (248 / 616);

function buildWalkLegAttachments(side) {
  // Right-facing 3/4 walk sprites (`_r`) used for cohesive 3/4 right walk cycle!
  const stepMat = makeSpriteMat('/rig_parts/part_leg_walk_step_r.png');
  const stepMesh = new THREE.Mesh(makePivotedGeo(walkStepW, walkStepH, 0.33, 0.14), stepMat);
  stepMesh.renderOrder = 2;
  stepMesh.visible = false;

  const liftMat = makeSpriteMat('/rig_parts/part_leg_walk_lift_r.png');
  const liftMesh = new THREE.Mesh(makePivotedGeo(walkLiftW, walkLiftH, 0.31, 0.14), liftMat);
  liftMesh.renderOrder = 2;
  liftMesh.visible = false;

  // Dedicated chunky front-view Sitting Legs (foreshortened knee dome + forward-pointing purple boot!)
  const sitMat = makeSpriteMat(side === 'l' ? '/rig_parts/part_leg_sit_l.png' : '/rig_parts/part_leg_sit_r.png');
  const sitMesh = new THREE.Mesh(makePivotedGeo(sitLegW, sitLegH, 0.50, 0.15), sitMat);
  sitMesh.renderOrder = 2;
  sitMesh.visible = false;

  // Mirrored lift boot (`_l`) retained for compatibility
  const hopLiftMat = makeSpriteMat(side === 'l' ? '/rig_parts/part_leg_walk_lift_l.png' : '/rig_parts/part_leg_walk_lift_r.png');
  const hopLiftMesh = new THREE.Mesh(makePivotedGeo(walkLiftW, walkLiftH, side === 'l' ? 0.69 : 0.31, 0.14), hopLiftMat);
  hopLiftMesh.renderOrder = 2;
  hopLiftMesh.visible = false;

  return { stepMesh, liftMesh, sitMesh, hopLiftMesh };
}

const matLegL = makeLegWarpMat('/rig_parts/part_leg_l.png', -1, legH);
const legLBone = new THREE.Group();
legLBone.position.set(LEG_L_BASE.x, LEG_L_BASE.y, 0);
const meshLegL = new THREE.Mesh(makePivotedGeo(legW, legH, 0.52, 0.14, 16, 28), matLegL);
meshLegL.renderOrder = 2;
legLBone.add(meshLegL);
const walkLegL = buildWalkLegAttachments('l');
legLBone.add(walkLegL.stepMesh, walkLegL.liftMesh, walkLegL.sitMesh, walkLegL.hopLiftMesh);
hipsBone.add(legLBone);

const matLegR = makeLegWarpMat('/rig_parts/part_leg_r.png', 1, legH);
const legRBone = new THREE.Group();
legRBone.position.set(LEG_R_BASE.x, LEG_R_BASE.y, 0);
const meshLegR = new THREE.Mesh(makePivotedGeo(legW, legH, 0.48, 0.14, 16, 28), matLegR);
meshLegR.renderOrder = 2;
legRBone.add(meshLegR);
const walkLegR = buildWalkLegAttachments('r');
legRBone.add(walkLegR.stepMesh, walkLegR.liftMesh, walkLegR.sitMesh, walkLegR.hopLiftMesh);
hipsBone.add(legRBone);

// Torso Bone (`24x32` Curved Spine C-Bend Warp Deformer: Torso=6 -> Connected Neck/Collarbone=7 -> Front Collar=8!)
const torsoW = 166 * PX, torsoH = torsoW * (715 / 536);
const torsoBone = new THREE.Group();
torsoBone.position.set(0, 52 * PX, 0);
const meshTorso = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50, 24, 32), makeTorsoWarpMat('/rig_parts/part_torso.png'));
meshTorso.renderOrder = 6;
torsoBone.add(meshTorso);

// Connected Neck + Collarbone + Upper Chest/Inner Tee Body Bridge (fills space below & around neck -> ZERO floating head!)
const meshNeckBridge = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50, 24, 32), makeNeckBridgeMat('/rig_parts/part_neck_body_bridge.png'));
meshNeckBridge.renderOrder = 7;
torsoBone.add(meshNeckBridge);

const meshCollarFront = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50, 24, 32), makeTorsoWarpMat('/rig_parts/part_collar_front.png'));
meshCollarFront.renderOrder = 8;
torsoBone.add(meshCollarFront);
hipsBone.add(torsoBone);

// Arms (`20x20` resting dual-joint arms + dedicated studio-illustrated Waving Sleeve / Open Palm swap attachments!)
const armW = 118 * PX, armH = armW * (471 / 480);
const armLen = armW * 1.04;
const ARM_L_BASE = { x: -63 * PX, y: 52 * PX };
const ARM_R_BASE = { x: 63 * PX, y: 52 * PX };

const waveSlvW = 104 * PX, waveSlvH = waveSlvW * (494 / 525);
const waveHandW = 54 * PX, waveHandH = waveHandW * (407 / 372);

function buildWaveArmAttachment(sideSign) {
  const s = sideSign > 0 ? 'r' : 'l';
  const pivU = sideSign > 0 ? 0.20 : 0.80;
  const pivV = 0.24;
  const sockU = sideSign > 0 ? 0.86 : 0.14;
  const sockV = 0.35;

  const grp = new THREE.Group();
  grp.visible = false;

  // Back bent purple waving sleeve (behind torso shoulder & behind wrist stub!)
  const slvMesh = new THREE.Mesh(makePivotedGeo(waveSlvW, waveSlvH, pivU, pivV), makeSpriteMat(`/rig_parts/part_arm_${s}_wave.png`));
  slvMesh.renderOrder = 3;
  grp.add(slvMesh);

  // Independent Wrist-Pivoted Open Front-Facing Chibi Palm (tucked strictly INSIDE purple sleeve cuff!)
  const handBone = new THREE.Group();
  handBone.position.set((sockU - pivU) * waveSlvW, (pivV - sockV) * waveSlvH, 0);
  const handMesh = new THREE.Mesh(makePivotedGeo(waveHandW, waveHandH, 0.50, 0.84), makeSpriteMat(`/rig_parts/part_hand_${s}_wave.png`));
  handMesh.renderOrder = 4;
  handBone.add(handMesh);
  grp.add(handBone);

  // Front ribbed purple cuff lip mask (covers bottom wrist stub cleanly!)
  const cuffMesh = new THREE.Mesh(makePivotedGeo(waveSlvW, waveSlvH, pivU, pivV), makeSpriteMat(`/rig_parts/part_arm_${s}_wave_cuff.png`));
  cuffMesh.renderOrder = 5;
  grp.add(cuffMesh);

  return { grp, handBone };
}

const matArmL = makeArmWarpMat('/rig_parts/part_arm_l.png', -1.0, armLen);
const armLBone = new THREE.Group();
armLBone.position.set(ARM_L_BASE.x, ARM_L_BASE.y, 0);
const meshArmL = new THREE.Mesh(makePivotedGeo(armW, armH, 0.82, 0.18, 20, 20), matArmL);
meshArmL.renderOrder = 3;
armLBone.add(meshArmL);
const waveArmL = buildWaveArmAttachment(-1);
armLBone.add(waveArmL.grp);
torsoBone.add(armLBone);

const matArmR = makeArmWarpMat('/rig_parts/part_arm_r.png', 1.0, armLen);
const armRBone = new THREE.Group();
armRBone.position.set(ARM_R_BASE.x, ARM_R_BASE.y, 0);
const meshArmR = new THREE.Mesh(makePivotedGeo(armW, armH, 0.18, 0.18, 20, 20), matArmR);
meshArmR.renderOrder = 3;
armRBone.add(meshArmR);
const waveArmR = buildWaveArmAttachment(1);
armRBone.add(waveArmR.grp);
torsoBone.add(armRBone);

// Neck-Blended Head Bone (snugly seated right over connected collarbone/neck -> ZERO floating head!)
const headW = 236 * PX, headH = headW * (656 / 573);
const HEAD_BASE_Y = 60 * PX;
const headBone = new THREE.Group();
headBone.position.set(0, HEAD_BASE_Y, 0);
torsoBone.add(headBone);

// L9: Unchanging Clean-Chin Bare Face Base (`24x24` Warp Deformer, glides cleanly OVER connected neck!)
const meshFaceBase = new THREE.Mesh(makePivotedGeo(headW, headH, 0.50, 0.88, 24, 24), matFaceBase);
meshFaceBase.renderOrder = 9;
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

// L10: Independent Left & Right Live2D Eyes + New Comic Reaction Overlays (Panic `><`, Dizzy `@@`, Hearts, Tears — behind Front Bangs!)
const fpEyeL = featPos(FEAT.eye_l);
const matEyeL = makeLive2DEyeMat('l');
const eyeLGroup = new THREE.Group();
eyeLGroup.position.set(fpEyeL.x, fpEyeL.y, 0);
const meshEyeL = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeL.w, fpEyeL.h), matEyeL);
meshEyeL.renderOrder = 10;
eyeLGroup.add(meshEyeL);

const matSquintL = makeSpriteMat('/rig_parts/feat_eye_squint_l.png');
matSquintL.uniforms.uOpacity.value = 0.0;
const meshSquintL = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeL.w * 0.88, fpEyeL.h * 0.96), matSquintL);
meshSquintL.position.set(0.004, -0.004, 0);
meshSquintL.renderOrder = 10;
eyeLGroup.add(meshSquintL);

const matDizzyL = makeSpriteMat('/rig_parts/feat_eye_dizzy.png');
matDizzyL.uniforms.uOpacity.value = 0.0;
const meshDizzyL = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeL.h * 0.96, fpEyeL.h * 0.96), matDizzyL);
meshDizzyL.position.set(0.010, -0.004, 0);
meshDizzyL.renderOrder = 10;
eyeLGroup.add(meshDizzyL);

const matHeartL = makeSpriteMat('/rig_parts/feat_eye_heart.png');
matHeartL.uniforms.uOpacity.value = 0.0;
const meshHeartL = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeL.h * 0.44, fpEyeL.h * 0.40), matHeartL);
meshHeartL.position.set(0.014, -0.006, 0);
meshHeartL.renderOrder = 10;
eyeLGroup.add(meshHeartL);

const matTearL = makeSpriteMat('/rig_parts/feat_eye_tear_l.png');
matTearL.uniforms.uOpacity.value = 0.0;
const meshTearL = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeL.w * 0.64, fpEyeL.h * 0.78), matTearL);
meshTearL.position.set(-0.018, -0.044, 0);
meshTearL.renderOrder = 11;
eyeLGroup.add(meshTearL);
headBone.add(eyeLGroup);

const fpEyeR = featPos(FEAT.eye_r);
const matEyeR = makeLive2DEyeMat('r');
const eyeRGroup = new THREE.Group();
eyeRGroup.position.set(fpEyeR.x, fpEyeR.y, 0);
const meshEyeR = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeR.w, fpEyeR.h), matEyeR);
meshEyeR.renderOrder = 10;
eyeRGroup.add(meshEyeR);

const matSquintR = makeSpriteMat('/rig_parts/feat_eye_squint_r.png');
matSquintR.uniforms.uOpacity.value = 0.0;
const meshSquintR = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeR.w * 0.88, fpEyeR.h * 0.96), matSquintR);
meshSquintR.position.set(-0.004, -0.004, 0);
meshSquintR.renderOrder = 10;
eyeRGroup.add(meshSquintR);

const matDizzyR = makeSpriteMat('/rig_parts/feat_eye_dizzy.png');
matDizzyR.uniforms.uOpacity.value = 0.0;
const meshDizzyR = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeR.h * 0.96, fpEyeR.h * 0.96), matDizzyR);
meshDizzyR.position.set(-0.010, -0.004, 0);
meshDizzyR.renderOrder = 10;
eyeRGroup.add(meshDizzyR);

const matHeartR = makeSpriteMat('/rig_parts/feat_eye_heart.png');
matHeartR.uniforms.uOpacity.value = 0.0;
const meshHeartR = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeR.h * 0.44, fpEyeR.h * 0.40), matHeartR);
meshHeartR.position.set(-0.014, -0.006, 0);
meshHeartR.renderOrder = 10;
eyeRGroup.add(meshHeartR);

const matTearR = makeSpriteMat('/rig_parts/feat_eye_tear_r.png');
matTearR.uniforms.uOpacity.value = 0.0;
const meshTearR = new THREE.Mesh(new THREE.PlaneGeometry(fpEyeR.w * 0.64, fpEyeR.h * 0.78), matTearR);
meshTearR.position.set(0.018, -0.044, 0);
meshTearR.renderOrder = 11;
eyeRGroup.add(meshTearR);
headBone.add(eyeRGroup);

// L14b: Floating Glossy Blue Anime Sweatdrop on upper-right temple (triggered on Cheek Pinch, Arm Pull, Panic, Dizzy!)
const matSweatdrop = makeSpriteMat('/rig_parts/fx_sweatdrop.png');
matSweatdrop.uniforms.uOpacity.value = 0.0;
const sweatdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.128), matSweatdrop);
sweatdropMesh.position.set(0.245, 0.445, 0);
sweatdropMesh.renderOrder = 14;
headBone.add(sweatdropMesh);

// L11: Independent Smooth Eyebrows (behind Front Bangs -> peek naturally at every Angle X/Y!)
const fpBrowL = featPos(FEAT.brow_l);
const browLGroup = new THREE.Group();
browLGroup.position.set(fpBrowL.x, fpBrowL.y, 0);
const meshBrowL = new THREE.Mesh(new THREE.PlaneGeometry(fpBrowL.w, fpBrowL.h), makeSpriteMat('/rig_parts/feat_brow_l.png'));
meshBrowL.renderOrder = 11;
browLGroup.add(meshBrowL);
headBone.add(browLGroup);

const fpBrowR = featPos(FEAT.brow_r);
const browRGroup = new THREE.Group();
browRGroup.position.set(fpBrowR.x, fpBrowR.y, 0);
const meshBrowR = new THREE.Mesh(new THREE.PlaneGeometry(fpBrowR.w, fpBrowR.h), makeSpriteMat('/rig_parts/feat_brow_r.png'));
meshBrowR.renderOrder = 11;
browRGroup.add(meshBrowR);
headBone.add(browRGroup);

// L12: Independent 6-Variant Skin-Free Mouths (Smile, Happy, Surprised O, Pouty, Smug :3, Sleepy -> 0.0 Skin Color Shift!)
const fpMouth = featPos(FEAT.mouth);
const mouthGroup = new THREE.Group();
mouthGroup.position.set(fpMouth.x, fpMouth.y, 0);
const mouthMats = {
  smile:     makeSpriteMat('/rig_parts/feat_mouth_smile.png'),
  happy:     makeSpriteMat('/rig_parts/feat_mouth_happy.png'),
  surprised: makeSpriteMat('/rig_parts/feat_mouth_surprised.png'),
  pout:      makeSpriteMat('/rig_parts/feat_mouth_pout.png'),
  cat:       makeSpriteMat('/rig_parts/feat_mouth_cat.png'),
  sleepy:    makeSpriteMat('/rig_parts/feat_mouth_sleepy.png'),
};
Object.entries(mouthMats).forEach(([k, mat]) => {
  mat.uniforms.uOpacity.value = k === 'smile' ? 1.0 : 0.0;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(fpMouth.w, fpMouth.h), mat);
  m.renderOrder = 12;
  mouthGroup.add(m);
});
headBone.add(mouthGroup);

// L13: Standalone Front Bangs (`24x24` Warp Deformer strictly ABOVE eyes & brows -> ZERO Hair Cut-Off EVER!)
const meshFrontBangs = new THREE.Mesh(makePivotedGeo(headW, headH, 0.50, 0.88, 24, 24), matFrontBangs);
meshFrontBangs.renderOrder = 13;
headBone.add(meshFrontBangs);

// L14: Standalone Crown Ahoge Bone (tracks skull crown + snappy spring!)
const ahogeW = 54 * PX, ahogeH = ahogeW * (174 / 153);
const ahogeBone = new THREE.Group();
ahogeBone.position.set(-2 * PX, 230 * PX, 0);
const meshAhoge = new THREE.Mesh(makePivotedGeo(ahogeW, ahogeH, 0.45, 0.88), makeSpriteMat('/rig_parts/part_ahoge.png'));
meshAhoge.renderOrder = 14;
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

// 360° Living Turnaround Views (Side Right 90°, Side Left -90°, Back 180°) — matched 1:1 to Front standing height & floor boot line!
const TURN_H = 1.715;
const TURN_FLOOR_Y = -0.038;
const matTurnSideR = makeTurnViewWarpMat('/rig_parts/turn_side_r.png', 1.0);
const meshTurnSideR = new THREE.Mesh(makePivotedGeo(TURN_H * 0.5418, TURN_H, 0.6432, 1.0, 28, 36), matTurnSideR);
meshTurnSideR.position.set(0, TURN_FLOOR_Y, 0);
meshTurnSideR.renderOrder = 6;
meshTurnSideR.visible = false;
groundPivot.add(meshTurnSideR);

const matTurnSideL = makeTurnViewWarpMat('/rig_parts/turn_side_l.png', -1.0);
const meshTurnSideL = new THREE.Mesh(makePivotedGeo(TURN_H * 0.5418, TURN_H, 1.0 - 0.6432, 1.0, 28, 36), matTurnSideL);
meshTurnSideL.position.set(0, TURN_FLOOR_Y, 0);
meshTurnSideL.renderOrder = 6;
meshTurnSideL.visible = false;
groundPivot.add(meshTurnSideL);

const matTurnBack = makeTurnViewWarpMat('/rig_parts/turn_back.png', 0.0);
const meshTurnBack = new THREE.Mesh(makePivotedGeo(TURN_H * 0.8657, TURN_H, 0.4996, 1.0, 28, 36), matTurnBack);
meshTurnBack.position.set(0, TURN_FLOOR_Y, 0);
meshTurnBack.renderOrder = 6;
meshTurnBack.visible = false;
groundPivot.add(meshTurnBack);

const hitTargets = [meshFaceBase, meshTorso, meshArmL, meshArmR, meshLegL, meshLegR, meshTurnSideR, meshTurnSideL, meshTurnBack];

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
sparkles.renderOrder = 15;
scene.add(sparkles);

function burstSparkles(cx, cy) {
  for (let i = 0; i < SPARK_N; i++) {
    const ang = (i / SPARK_N) * Math.PI * 2 + Math.random() * 0.4;
    const spd = 0.45 + Math.random() * 0.55;
    spState[i] = { x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd + 0.35, life: 0.75 + Math.random() * 0.35 };
  }
}

// ---------------------------------------------------------------------------
// 3. ALL 14 LIVE2D EXPRESSIONS, 9 FULL-BODY MOTIONS & CASCADED PHYSICS SPRINGS
// ---------------------------------------------------------------------------
// `eyeL` = viewer's left eye (Yulya's anatomical right eye)
// `eyeR` = viewer's right eye (Yulya's anatomical left eye)
const EXPR_CFG = {
  relaxed:   { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'smile',     browLift:  0.00, browTiltL:  0.00, browTiltR:  0.00, pupil: 1.00, blush: 0.00 },
  happy:     { openL: 0.00, openR: 0.00, happy: 1.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'happy',     browLift:  0.45, browTiltL:  0.06, browTiltR: -0.06, pupil: 1.05, blush: 0.40 },
  wink_l:    { openL: 1.00, openR: 0.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'smile',     browLift:  0.15, browTiltL:  0.04, browTiltR: -0.04, pupil: 1.04, blush: 0.25 },
  wink_r:    { openL: 0.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'smile',     browLift:  0.15, browTiltL:  0.04, browTiltR: -0.04, pupil: 1.04, blush: 0.25 },
  starry:    { openL: 1.00, openR: 1.00, happy: 0.0, star: 1.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'happy',     browLift:  0.55, browTiltL:  0.08, browTiltR: -0.08, pupil: 1.14, blush: 0.55 },
  hearts:    { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 1.0, teary: 0.0, sweat: 0.0, mouth: 'happy',     browLift:  0.48, browTiltL:  0.08, browTiltR: -0.08, pupil: 1.12, blush: 0.85 },
  surprised: { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.8, mouth: 'surprised', browLift:  0.85, browTiltL:  0.14, browTiltR: -0.14, pupil: 0.84, blush: 0.35 },
  panic:     { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 1.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 1.0, mouth: 'pout',      browLift:  0.22, browTiltL:  0.22, browTiltR: -0.22, pupil: 1.00, blush: 0.85 },
  teary:     { openL: 0.92, openR: 0.92, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 1.0, sweat: 0.0, mouth: 'pout',      browLift:  0.35, browTiltL:  0.24, browTiltR: -0.24, pupil: 1.08, blush: 0.72 },
  dizzy:     { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 1.0, hearts: 0.0, teary: 0.0, sweat: 0.9, mouth: 'surprised', browLift:  0.30, browTiltL:  0.18, browTiltR: -0.18, pupil: 1.00, blush: 0.70 },
  pouty:     { openL: 0.78, openR: 0.78, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'pout',      browLift: -0.35, browTiltL: -0.22, browTiltR:  0.22, pupil: 0.96, blush: 0.65 },
  shy:       { openL: 0.84, openR: 0.84, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'smile',     browLift:  0.22, browTiltL:  0.18, browTiltR: -0.18, pupil: 1.06, blush: 1.00 },
  smug:      { openL: 0.72, openR: 0.72, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'cat',       browLift:  0.10, browTiltL: -0.10, browTiltR:  0.18, pupil: 0.98, blush: 0.30 },
  sleepy:    { openL: 0.44, openR: 0.44, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'sleepy',    browLift: -0.28, browTiltL:  0.14, browTiltR: -0.14, pupil: 0.94, blush: 0.15 },
};

let targetExpr = 'relaxed';
let activeMode = 'idle';
let bounceScale = 1.0;
let parallaxScale = 1.0;
let manualTurnDeg = 0.0;
let manualEyeOpen = 1.0;
let mouseTrackEnabled = true;
let autoBlinkEnabled = true;
let extraBlushEnabled = false;
let blushTarget = 0.0;
let revertTimer = 0;

// Smooth expression channels (no harsh frame snapping!)
const exprState = {
  openL: 1.0, openR: 1.0, happy: 0.0, star: 0.0,
  squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0,
  browLift: 0.0, browTiltL: 0.0, browTiltR: 0.0, pupil: 1.0,
};

function setExpression(name, tempSec = 0) {
  if (!EXPR_CFG[name]) return;
  targetExpr = name;
  revertTimer = tempSec;
  blushTarget = EXPR_CFG[name].blush;
  if (name === 'starry') eyeShineSpringY.impulse(-0.18 * bounceScale);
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
  } else if (mode === 'walk') {
    setExpression('relaxed', 0);
    blushTarget = 0.25;
    squishSpring.impulse(0.5);
    ahogeSpring.impulse(2.8);
  } else if (mode === 'turn') {
    setExpression('relaxed', 0);
    blushTarget = 0.20;
    squishSpring.impulse(0.35);
    ahogeSpring.impulse(2.4);
  } else if (mode === 'hop') {
    setExpression('happy', 0);
    blushTarget = 0.65;
    burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.65);
  } else if (mode === 'dance') {
    setExpression('starry', 0);
    blushTarget = 0.65;
    squishSpring.impulse(0.9);
    ahogeSpring.impulse(4.5);
    burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.55);
  } else if (mode === 'shy') {
    setExpression('shy', 0);
    blushTarget = 1.0;
    headTiltSpring.impulse(0.25);
  } else if (mode === 'doze') {
    setExpression('sleepy', 0);
    blushTarget = 0.15;
  } else if (mode === 'sit') {
    setExpression('happy', 0);
    blushTarget = 0.35;
    if (playground && playground.enabled) playground.triggerSitNow();
  } else {
    setExpression('relaxed', 0);
    blushTarget = 0.0;
    if (playground && playground.state === 'SIT') playground.state = 'IDLE';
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
// Live2D Eye-Shine Specular Jiggle Springs (soft glassy twinkle on gaze flicks, blinks & headpats!)
const eyeShineSpringX = new Spring1D(190, 9.0);
const eyeShineSpringY = new Spring1D(190, 9.0);
const posXSpring = new Spring1D(75, 9.0);
const posYSpring = new Spring1D(110, 9.5);

function triggerHeadpat() {
  bodyPull.patCombo += 1;
  bodyPull.patResetTimer = 3.2;
  const loveMode = bodyPull.patCombo >= 3;
  setExpression(loveMode ? 'hearts' : 'happy', 2.4);
  blushTarget = loveMode ? 0.95 : 0.85;
  playground.showEmote(loveMode ? 'Love!! ♥' : 'Hehe~ ♪', 1.4);
  headSquishSpring.impulse(2.5 * bounceScale);
  squishSpring.impulse(1.25 * bounceScale);
  ahogeSpring.impulse(6.0 * bounceScale);
  bangsSpring.impulse((Math.random() < 0.5 ? 1 : -1) * 1.4 * bounceScale);
  eyeShineSpringY.impulse(-0.22 * bounceScale);
  tailL1.impulse(-0.34 * bounceScale);
  tailR1.impulse(0.34 * bounceScale);
  headTiltSpring.impulse((Math.random() < 0.5 ? 1 : -1) * 0.36);
  burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.55 * chibiScale);
}

// ---------------------------------------------------------------------------
// 3b. INTERACTIVE ENVIRONMENT + PER-PART BODY HITBOX & PULL PHYSICS!
// ---------------------------------------------------------------------------
const bodyPull = new YulyaBodyPull();
let playgroundWanted = true;
const playground = new YulyaPlayground({
  worldLayer,
  hitboxCanvas,
  emoteBadge,
  callbacks: {
    onJump: (vel) => {
      squishSpring.impulse(-1.45 * bounceScale);
      ahogeSpring.impulse(4.2 * bounceScale);
      tailL1.impulse(-0.24 * bounceScale);
      tailR1.impulse(0.24 * bounceScale);
      if (vel > 5.0) {
        setExpression('starry', 1.2);
        burstSparkles(playground.x, playground.footY + 0.12);
      }
    },
    onLand: (impact, lx, ly) => {
      squishSpring.impulse(Math.min(2.4, 1.0 + impact * 1.35) * bounceScale);
      headSquishSpring.impulse(Math.min(1.6, 0.55 + impact * 0.85) * bounceScale);
      ahogeSpring.impulse(3.5 * impact * bounceScale);
      tailL1.impulse(-0.26 * impact * bounceScale);
      tailR1.impulse(0.26 * impact * bounceScale);
      if (impact > 0.65) burstSparkles(lx, ly + 0.06);
    },
    onBounce: (bx, by) => {
      squishSpring.impulse(-2.2 * bounceScale);
      headSquishSpring.impulse(-1.1 * bounceScale);
      ahogeSpring.impulse(6.8 * bounceScale);
      eyeShineSpringY.impulse(-0.24 * bounceScale);
      setExpression('starry', 1.4);
      blushTarget = 0.65;
      burstSparkles(bx, by + 0.10);
    },
    onHeadBump: (bx, by) => {
      headSquishSpring.impulse(2.6 * bounceScale);
      squishSpring.impulse(1.1 * bounceScale);
      ahogeSpring.impulse(5.5 * bounceScale);
      setExpression('surprised', 1.0);
      burstSparkles(bx, by - 0.05);
    },
    onSit: () => {
      squishSpring.impulse(1.15 * bounceScale);
      ahogeSpring.impulse(2.4 * bounceScale);
      if (targetExpr === 'relaxed' || targetExpr === 'surprised') {
        setExpression('happy', 1.8);
      }
    },
  },
});

// ---------------------------------------------------------------------------
// 4. POINTER TRACKING (STAGGERED EYE -> HEAD -> BODY), CLICKS, PICK-UP & BOX DRAG
// ---------------------------------------------------------------------------
const mouseRaw = new THREE.Vector2(0, 0);
const eyeSmooth = new THREE.Vector2(0, 0);
const eyePrev = new THREE.Vector2(0, 0);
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
let dragWorldX = 0;
let dragWorldFootY = -1.2;
let boxDown = null;
let pullPendingZone = null;
let prevRootX = 0, prevRootY = 0;

window.addEventListener('pointermove', (e) => {
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = -(e.clientY / window.innerHeight) * 2 + 1;
  mouseRaw.set(THREE.MathUtils.clamp(nx, -1, 1), THREE.MathUtils.clamp(ny, -1, 1));

  if (boxDown) {
    const moved = Math.hypot(e.clientX - boxDown.x, e.clientY - boxDown.y);
    if (moved > 5 && !boxDown.dragged) {
      boxDown.dragged = true;
      playground.startDragBox(boxDown.box, boxDown.x, boxDown.y);
    }
    if (boxDown.dragged) {
      playground.moveDragBox(e.clientX, e.clientY);
    }
    return;
  }

  // Active direct per-part pull (Cheek Pinch, Arm Pull, Leg Tug, Twin-Tail Tug, Ahoge Stretch!)
  if (pullPendingZone || bodyPull.activePart) {
    raycaster.setFromCamera(mouseRaw, camera);
    if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
      if (pullPendingZone && !bodyPull.activePart) {
        const moved = Math.hypot(e.clientX - downScreen.x, e.clientY - downScreen.y);
        if (moved > 5) {
          const { meta, emote } = bodyPull.startPull(pullPendingZone, intersectPt.x, intersectPt.y);
          pullPendingZone = null;
          canvas.classList.add('picking');
          if (meta) {
            setExpression(meta.expr, 0);
            blushTarget = Math.max(blushTarget, 0.78);
          }
          if (emote) playground.showEmote(emote, 2.6);
        }
      }
      if (bodyPull.activePart) {
        bodyPull.movePull(intersectPt.x, intersectPt.y);
      }
    }
    return;
  }

  if (pointerDown) {
    const moved = Math.hypot(e.clientX - downScreen.x, e.clientY - downScreen.y);
    raycaster.setFromCamera(mouseRaw, camera);
    if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
      if (moved > 6 && !pickedUp) {
        pickedUp = true;
        // Lock fresh grab offset right at pickup transition so there is ZERO jump/teleport (even from SIT!)
        grabOffset.x = intersectPt.x - chibiRoot.position.x;
        grabOffset.y = intersectPt.y - (playground.enabled && camState.preset === 'playground'
          ? (playground.footY + 0.84 * chibiScale)
          : chibiRoot.position.y);
        canvas.classList.add('picking');
        setExpression('wink_l', 0);
        blushTarget = 0.65;
      }
      if (pickedUp) {
        if (playground.enabled && camState.preset === 'playground') {
          dragWorldX = intersectPt.x - grabOffset.x;
          dragWorldFootY = (intersectPt.y - grabOffset.y) - 0.84 * chibiScale;
        } else {
          posXSpring.target = THREE.MathUtils.clamp(intersectPt.x - grabOffset.x, -1.5, 1.5);
          posYSpring.target = THREE.MathUtils.clamp(intersectPt.y - grabOffset.y, 0.06, 1.05);
        }
      }
    }
    return;
  }

  // Hover detection: prioritize pullable body-part hitboxes, then interactive stage boxes!
  raycaster.setFromCamera(mouseRaw, camera);
  if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
    const bz = hipsBone.visible ? bodyPull.hitTest(intersectPt.x, intersectPt.y) : null;
    bodyPull.hoveredPart = bz ? bz.id : null;
    if (bz) {
      playground.setHoveredBox(null);
      canvas.classList.remove('box-hover');
      return;
    }
  }
  if (playground.enabled && camState.preset === 'playground') {
    const hit = playground.hitTestBox(e.clientX, e.clientY);
    playground.setHoveredBox(hit ? hit.box : null);
    canvas.classList.toggle('box-hover', !!hit);
  } else {
    playground.setHoveredBox(null);
    canvas.classList.remove('box-hover');
  }
});

canvas.addEventListener('pointerdown', (e) => {
  if (playground.editingBox) playground.finishEditBox();
  const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);

  // 1. Check precise pullable body-part hitboxes FIRST (Cheeks, Arms, Legs, Twin-Tails, Ahoge!)
  if (hipsBone.visible && raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
    const bz = bodyPull.hitTest(intersectPt.x, intersectPt.y);
    if (bz && bz.kind === 'pull') {
      pullPendingZone = bz;
      downScreen = { x: e.clientX, y: e.clientY };
      return;
    }
  }

  // 2. Fallback to whole-character Pick-Up / Headpat / Click
  const hits = raycaster.intersectObjects(hitTargets);
  if (hits.length > 0) {
    pointerDown = true;
    pickedUp = false;
    downScreen = { x: e.clientX, y: e.clientY };
    if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
      grabOffset.x = intersectPt.x - chibiRoot.position.x;
      grabOffset.y = intersectPt.y - chibiRoot.position.y;
      dragWorldX = playground.x;
      dragWorldFootY = playground.footY;
    }
    return;
  }

  // 3. Not clicking Yulya -> check interactive environment boxes or floor click-to-move!
  if (playground.enabled && camState.preset === 'playground') {
    const boxHit = playground.hitTestBox(e.clientX, e.clientY);
    if (boxHit) {
      if (boxHit.part === 'delete') {
        playground.removeBox(boxHit.box);
      } else {
        boxDown = { box: boxHit.box, x: e.clientX, y: e.clientY, dragged: false };
      }
      return;
    }
    const wp = playground.screenToWorld(e.clientX, e.clientY, camState);
    playground.commandGoToWorldPoint(wp.x, wp.y);
  }
});

canvas.addEventListener('dblclick', (e) => {
  if (!playground.enabled || camState.preset !== 'playground') return;
  const boxHit = playground.hitTestBox(e.clientX, e.clientY);
  if (boxHit && boxHit.part === 'body') {
    boxDown = null;
    playground.endDragBox();
    playground.startEditBox(boxHit.box);
  }
});

window.addEventListener('pointerup', (e) => {
  if (boxDown) {
    const bd = boxDown;
    boxDown = null;
    if (bd.dragged) {
      playground.endDragBox();
    } else {
      playground.commandGoToBox(bd.box);
    }
    return;
  }

  // Released a pulled body part (or tapped a pullable part!)
  if (bodyPull.activePart || pullPendingZone) {
    const wasPulled = bodyPull.endPull();
    const tappedZone = pullPendingZone;
    pullPendingZone = null;
    canvas.classList.remove('picking');

    if (wasPulled) {
      squishSpring.impulse(1.3 * bounceScale);
      headSquishSpring.impulse(1.4 * bounceScale);
      ahogeSpring.impulse(5.0 * bounceScale);
      if (wasPulled === 'ahoge') {
        burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.65 * chibiScale);
      }
      setExpression(wasPulled.startsWith('cheek') ? 'pouty' : 'shy', 1.6);
      playground.showEmote(wasPulled === 'ahoge' ? 'Twang~! ★' : 'Hmph! 😤', 1.2);
      return;
    }
    if (tappedZone) {
      // Quick tap on cheek / arm / leg / tail / ahoge -> cute instant micro-reaction!
      if (tappedZone.id.startsWith('cheek')) {
        setExpression(tappedZone.id === 'cheek_l' ? 'wink_r' : 'wink_l', 1.6);
        bodyPull.springs[tappedZone.id].impulse(tappedZone.id === 'cheek_l' ? -4.5 : 4.5, 0.8);
        playground.showEmote('Boop! ♪', 1.1);
      } else if (tappedZone.id === 'ahoge') {
        ahogeSpring.impulse(8.0 * bounceScale);
        setExpression('starry', 1.5);
        playground.showEmote('Boing! ★', 1.2);
        burstSparkles(tappedZone.x, tappedZone.y);
      } else if (tappedZone.id.startsWith('tail')) {
        tailL1.impulse(-0.55 * bounceScale);
        tailR1.impulse(0.55 * bounceScale);
        setExpression('surprised', 1.2);
        playground.showEmote('Hey! ♪', 1.0);
      } else if (tappedZone.id.startsWith('leg')) {
        if (playground.enabled && camState.preset === 'playground') playground.triggerJump(4.55);
        setExpression('happy', 1.2);
      } else {
        setMode('wave');
        setTimeout(() => { if (activeMode === 'wave') setMode('idle'); }, 2200);
      }
      return;
    }
  }

  if (!pointerDown) return;
  const wasPicked = pickedUp;
  pointerDown = false;
  pickedUp = false;
  canvas.classList.remove('picking');

  if (wasPicked) {
    if (playground.enabled && camState.preset === 'playground') {
      // Let gravity drop Yulya smoothly onto whichever box or floor is beneath her!
      playground.showEmote('Whee! ✨', 1.0);
      setExpression('surprised', 0.7);
      return;
    }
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
  const localY = (hits[0].point.y - chibiRoot.position.y) / chibiScale;
  const localX = (hits[0].point.x - chibiRoot.position.x) / chibiScale;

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
    if (playground.enabled && camState.preset === 'playground') {
      playground.triggerJump(4.55);
    } else {
      posYSpring.impulse(3.2 * bounceScale);
    }
    squishSpring.impulse(-1.4 * bounceScale);
    tailL1.impulse(-0.34 * bounceScale);
    tailR1.impulse(0.34 * bounceScale);
    setExpression('happy', 1.4);
    burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.25);
  }
});

// UI Wiring (Full Studio Capability Inspector!)
document.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
document.getElementById('btn-headpat').onclick = () => triggerHeadpat();
document.getElementById('btn-blink').onclick = () => {
  blinkProgress = 0;
};
btnPickup.onclick = () => {
  pickedUp = !pickedUp;
  btnPickup.classList.toggle('active', pickedUp);
  if (pickedUp) {
    posXSpring.target = 0.0;
    posYSpring.target = 0.16;
    setExpression('surprised', 0);
    blushTarget = 0.75;
    tailL1.impulse(-0.35 * bounceScale);
    tailR1.impulse(0.35 * bounceScale);
  } else {
    posXSpring.target = 0.0;
    posYSpring.target = 0.0;
    squishSpring.impulse(2.2 * bounceScale);
    headSquishSpring.impulse(1.4 * bounceScale);
    setExpression('happy', 1.2);
    burstSparkles(chibiRoot.position.x, -0.72);
  }
};
document.getElementById('btn-sparkles').onclick = () => {
  posYSpring.impulse(3.0 * bounceScale);
  squishSpring.impulse(-1.2 * bounceScale);
  ahogeSpring.impulse(5.5 * bounceScale);
  eyeShineSpringY.impulse(-0.22 * bounceScale);
  setExpression('starry', 1.8);
  burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.45);
};
document.querySelectorAll('[data-expr]').forEach((b) => { b.onclick = () => setExpression(b.dataset.expr, 0); });
document.querySelectorAll('[data-cam]').forEach((b) => { b.onclick = () => setCameraPreset(b.dataset.cam); });

togMouse.onclick = () => {
  mouseTrackEnabled = !mouseTrackEnabled;
  togMouse.classList.toggle('active', mouseTrackEnabled);
  if (!mouseTrackEnabled) mouseRaw.set(0, 0);
};
togBlink.onclick = () => {
  autoBlinkEnabled = !autoBlinkEnabled;
  togBlink.classList.toggle('active', autoBlinkEnabled);
};
togBlush.onclick = () => {
  extraBlushEnabled = !extraBlushEnabled;
  togBlush.classList.toggle('active', extraBlushEnabled);
};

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
turnSlider.addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  manualTurnDeg = v;
  turnValEl.textContent = `${Math.round(v)}°`;
});
eyeOpenSlider.addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  manualEyeOpen = v / 100.0;
  eyeOpenValEl.textContent = `${Math.round(v)}%`;
});

// Environment & Hitboxes UI Wiring
togPlayground.onclick = () => {
  playgroundWanted = !playgroundWanted;
  togPlayground.classList.toggle('active', playgroundWanted);
  togPlayground.textContent = playgroundWanted ? 'Boxes ON' : 'Boxes OFF';
  if (playgroundWanted && camState.preset !== 'playground') {
    setCameraPreset('playground');
  } else {
    playground.setEnabled(playgroundWanted && camState.preset === 'playground');
  }
};
togAI.onclick = () => {
  const next = !playground.autoExplore;
  playground.setAutoExplore(next);
  togAI.classList.toggle('active', next);
};
togHitboxes.onclick = () => {
  const next = !playground.showHitboxes;
  playground.setShowHitboxes(next);
  togHitboxes.classList.toggle('active', next);
};
document.getElementById('btn-jump-now').onclick = () => {
  if (playground.enabled && camState.preset === 'playground') {
    playground.triggerJump(4.7);
  } else {
    posYSpring.impulse(3.4 * bounceScale);
  }
};
document.getElementById('btn-add-box').onclick = () => {
  if (!playgroundWanted || camState.preset !== 'playground') {
    playgroundWanted = true;
    togPlayground.classList.add('active');
    togPlayground.textContent = 'Boxes ON';
    setCameraPreset('playground');
  }
  playground.spawnBox('solid');
};
document.getElementById('btn-add-text').onclick = () => {
  if (!playgroundWanted || camState.preset !== 'playground') {
    playgroundWanted = true;
    togPlayground.classList.add('active');
    togPlayground.textContent = 'Boxes ON';
    setCameraPreset('playground');
  }
  playground.spawnBox('text');
};
document.getElementById('btn-reset-world').onclick = () => {
  playground.resetLayout();
};

document.getElementById('btn-reset').onclick = () => {
  pickedUp = false;
  btnPickup.classList.remove('active');
  posXSpring.target = 0; posYSpring.target = 0;
  mouseTrackEnabled = true; togMouse.classList.add('active');
  autoBlinkEnabled = true; togBlink.classList.add('active');
  extraBlushEnabled = false; togBlush.classList.remove('active');
  playgroundWanted = true; togPlayground.classList.add('active'); togPlayground.textContent = 'Boxes ON';
  playground.setAutoExplore(true); togAI.classList.add('active');
  playground.setShowHitboxes(false); togHitboxes.classList.remove('active');
  manualTurnDeg = 0; turnSlider.value = '0'; turnValEl.textContent = '0°';
  manualEyeOpen = 1; eyeOpenSlider.value = '100'; eyeOpenValEl.textContent = '100%';
  bounceScale = 1; bounceSlider.value = '100'; bounceValEl.textContent = '100%';
  parallaxScale = 1; depthSlider.value = '100'; depthValEl.textContent = '100%';
  mouseRaw.set(0, 0);
  setMode('idle');
  setExpression('relaxed', 0);
  setCameraPreset('playground');
  playground.resetLayout();
};

let debugBlinkOverride = null;
let debugTimeOverride = null;

// Debug & Automated Visual Stress QA Hooks
window.__chibiDebug = {
  gpuRenderer,
  setMode,
  setExpression,
  setCameraPreset,
  triggerHeadpat,
  setBlinkOverride: (val) => { debugBlinkOverride = val; },
  setTimeOverride: (val) => { debugTimeOverride = val; },
  setTurnDeg: (deg) => {
    manualTurnDeg = THREE.MathUtils.clamp(deg, -180, 180);
    turnSlider.value = String(Math.round(manualTurnDeg));
    turnValEl.textContent = `${Math.round(manualTurnDeg)}°`;
  },
  setTurnYaw: (v) => {
    manualTurnDeg = THREE.MathUtils.clamp(v * 45, -180, 180);
    turnSlider.value = String(Math.round(manualTurnDeg));
    turnValEl.textContent = `${Math.round(manualTurnDeg)}°`;
  },
  setEyeZoom: () => {
    camState.tx = 0.0; camState.ty = 0.41; camState.tz = 1.26;
    camState.x = camState.tx; camState.y = camState.ty; camState.z = camState.tz;
    camera.position.set(camState.x, camState.y, camState.z);
    camera.lookAt(camState.x, camState.y, 0);
  },
  setMouse: (x, y, instant = true) => {
    mouseRaw.set(x, y);
    if (instant) {
      eyeSmooth.set(x, y);
      eyePrev.set(x, y);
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
  playground,
  bodyPull,
  getRigState: () => ({
    gpuRenderer,
    fps: Math.round(smoothedFps),
    mode: activeMode,
    expr: targetExpr,
    pickedUp,
    pullPart: bodyPull.activePart,
    pgState: playground.state,
    pgOnPlatform: playground.onPlatform ? playground.onPlatform.id : null,
    pgBoxCount: playground.boxes.length,
    showHitboxes: playground.showHitboxes,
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
  const t = debugTimeOverride !== null ? debugTimeOverride : timeAcc;

  // Camera smooth framing
  const cLerp = Math.min(1, dt * 8.0);
  camState.x += (camState.tx - camState.x) * cLerp;
  camState.y += (camState.ty - camState.y) * cLerp;
  camState.z += (camState.tz - camState.z) * cLerp;
  camera.position.set(camState.x, camState.y, camState.z);
  camera.lookAt(camState.x, camState.y, 0);

  // Staggered Live2D mouse tracking: Eyes lead -> Head follows -> Full Body bends with weight!
  const activeMouse = mouseTrackEnabled ? mouseRaw : new THREE.Vector2(0, 0);
  eyePrev.copy(eyeSmooth);
  headPrev.copy(headSmooth);
  eyeSmooth.lerp(activeMouse, Math.min(1, dt * 14.0));
  headSmooth.lerp(activeMouse, Math.min(1, dt * 8.2));
  bodySmooth.lerp(activeMouse, Math.min(1, dt * 4.6));

  const evx = (eyeSmooth.x - eyePrev.x) / Math.max(dt, 0.008);
  const evy = (eyeSmooth.y - eyePrev.y) / Math.max(dt, 0.008);
  const hvx = (headSmooth.x - headPrev.x) / Math.max(dt, 0.008);
  const hvy = (headSmooth.y - headPrev.y) / Math.max(dt, 0.008);

  // Decoupled Physics Impulses (Live2D golden rule: hair, bangs, eye-shine & sleeves react to velocity!)
  eyeShineSpringX.impulse(-evx * 0.0045 * bounceScale);
  eyeShineSpringY.impulse(-evy * 0.0045 * bounceScale);
  bangsSpring.impulse(-hvx * 0.14 * bounceScale);
  ahogeSpring.impulse(-hvx * 0.25 * bounceScale);
  armLSpring.impulse(-hvx * 0.09 * bounceScale);
  armRSpring.impulse(-hvx * 0.09 * bounceScale);
  tailL1.impulse((-hvx * 0.032 + hvy * 0.008) * bounceScale);
  tailR1.impulse((-hvx * 0.034 - hvy * 0.008) * bounceScale);

  // Pick-Up / Drop root springs + 2D Hitbox Playground Physics Step!
  const pgActive = playground.enabled && camState.preset === 'playground';
  const targetScale = pgActive ? 0.66 : 1.0;
  chibiScale += (targetScale - chibiScale) * (debugTimeOverride !== null ? 1.0 : Math.min(1, dt * 10.0));
  chibiRoot.scale.setScalar(chibiScale);

  const pgState = pgActive
    ? playground.step(dt, camState, {
        pickedUp,
        dragWorldX,
        dragWorldFootY,
        activeMode,
        chibiScale,
        frozen: debugTimeOverride !== null || !!bodyPull.activePart || (pointerDown && !pickedUp),
      })
    : null;

  // Step elastic per-part pull springs (Cheeks, Arms, Legs, Twin-Tails, Ahoge!)
  bodyPull.step(dt, chibiScale, debugTimeOverride !== null);

  const rx = pgState ? pgState.x : posXSpring.step(dt);
  const ry = pgState ? pgState.footY : Math.max(0, posYSpring.step(dt));
  const rvx = (rx - prevRootX) / Math.max(dt, 0.008);
  const rvy = (ry - prevRootY) / Math.max(dt, 0.008);
  prevRootX = rx; prevRootY = ry;

  // Detect fast shaking while holding torso -> trigger adorable dizzy `@ @` eyes! (AFTER rvx/rvy init!)
  if (pickedUp && Math.hypot(rvx, rvy) > 6.5) {
    bodyPull.shakeEnergy += dt * 4.5;
    if (bodyPull.shakeEnergy > 1.0 && targetExpr !== 'dizzy') {
      setExpression('dizzy', 2.4);
      playground.showEmote('Woooah @_@', 1.8);
    }
  }

  // Compute Action/Mood baseline poses (including true 2-joint elbow/wrist & 2-bone walk knee/ankle!)
  let hopY = 0;
  let sitDropY = 0;
  let legFaceSign = 1;
  let armLBaseRot = Math.sin(t * 2.15) * 0.06;
  let armRBaseRot = -Math.sin(t * 2.15) * 0.06;
  let elbowLTarget = 0.06 + Math.sin(t * 2.15) * 0.04;
  let elbowRTarget = 0.06 - Math.sin(t * 2.15) * 0.04;
  let wristLTarget = Math.sin(t * 2.15 - 0.5) * 0.05;
  let wristRTarget = -Math.sin(t * 2.15 - 0.5) * 0.05;
  let useWaveArmL = false;
  let useWaveArmR = false;
  let waveHandLRot = 0.34;
  let waveHandRRot = -0.34;
  // Leg sprite mode: 'stand' | 'walk_step' | 'walk_lift' | 'hop_lift'
  let legLMode = 'stand';
  let legRMode = 'stand';
  let legLOrder = 2;
  let legROrder = 2;
  let legLRot = 0;
  let legRRot = 0;
  let legLLift = 0;
  let legRLift = 0;
  let legLStrideX = 0;
  let legRStrideX = 0;
  let legLScale = 1.0;
  let legRScale = 1.0;
  let legLScaleY = 1.0;
  let legRScaleY = 1.0;
  let kneeLTarget = 0;
  let kneeRTarget = 0;
  let ankleLTarget = 0;
  let ankleRTarget = 0;
  let modeTilt = 0;
  let modeBodyX = 0;
  let modeBodyZ = Math.sin(t * 1.2) * 0.18;
  let modeTurnYaw = 0;
  let modeTurnDeg = 0;
  let forceUngrounded = false;

  if (pickedUp) {
    forceUngrounded = true;
    legLRot = -0.14 + Math.sin(t * 12.0) * 0.16;
    legRRot = 0.14 - Math.sin(t * 12.0) * 0.16;
    kneeLTarget = 0.16 + Math.sin(t * 12.0) * 0.12;
    kneeRTarget = 0.16 - Math.sin(t * 12.0) * 0.12;
    armLBaseRot = -0.32 + Math.sin(t * 10.5) * 0.22;
    armRBaseRot = 0.32 - Math.sin(t * 10.5) * 0.22;
    elbowLTarget = 0.22 + Math.sin(t * 10.5 - 0.4) * 0.16;
    elbowRTarget = 0.22 - Math.sin(t * 10.5 - 0.4) * 0.16;
    wristLTarget = Math.sin(t * 10.5 - 0.9) * 0.22;
    wristRTarget = -Math.sin(t * 10.5 - 0.9) * 0.22;
    modeBodyZ = THREE.MathUtils.clamp(-rvx * 0.55, -1.0, 1.0);
    modeTilt = THREE.MathUtils.clamp(-rvx * 0.08, -0.18, 0.18);
    tailL1.impulse((-rvx * 0.05 + rvy * 0.015) * bounceScale);
    tailR1.impulse((-rvx * 0.05 - rvy * 0.015) * bounceScale);
  } else if (pgState && (pgState.state === 'JUMP' || pgState.state === 'FALL')) {
    // Clean Chunky-Chibi Mid-Air Jump & Fall Animation (Canonical Boots + Smooth Knee/Ankle Warp — ZERO Crossed Scissors!)
    forceUngrounded = true;
    const rising = pgState.vy > 0.15;
    const f = pgState.facing;
    const movingHoriz = Math.abs(pgState.vx) > 0.35;
    legLMode = 'stand';
    legRMode = 'stand';
    squishSpring.target = rising ? -0.14 * bounceScale : 0.05 * bounceScale;

    useWaveArmL = rising && pgState.vy > 2.4;
    useWaveArmR = rising && pgState.vy > 2.4;
    if (useWaveArmL) {
      armLBaseRot = -0.34;
      armRBaseRot =  0.34;
      waveHandLRot =  0.34;
      waveHandRRot = -0.34;
    } else {
      armLBaseRot = rising ? -0.52 : -0.28 + Math.sin(t * 8.5) * 0.10;
      armRBaseRot = rising ?  0.52 :  0.28 - Math.sin(t * 8.5) * 0.10;
      elbowLTarget = 0.24;
      elbowRTarget = 0.24;
    }

    if (rising) {
      if (movingHoriz) {
        // Directional Anime Running Leap: lead knee lifts cleanly forward-up, back leg trails cleanly behind!
        if (f > 0) {
          legRRot =  0.28; legRLift = 0.052; kneeRTarget = 0.34; ankleRTarget = 0.18; legRScaleY = 0.90;
          legLRot = -0.22; legLLift = 0.012; kneeLTarget = 0.20; ankleLTarget = 0.24; legLScaleY = 0.98;
        } else {
          legLRot = -0.28; legLLift = 0.052; kneeLTarget = 0.34; ankleLTarget = 0.18; legLScaleY = 0.90;
          legRRot =  0.22; legRLift = 0.012; kneeRTarget = 0.20; ankleRTarget = 0.24; legRScaleY = 0.98;
        }
      } else {
        // Straight-Up / Bounce Pad Cheerful Star-Hop: chunky boots angled cleanly OUTWARD in a wide cute V!
        legLRot = -0.24; legRRot = 0.24;
        legLLift = 0.032; legRLift = 0.032;
        kneeLTarget = 0.22; kneeRTarget = 0.22;
        ankleLTarget = 0.22; ankleRTarget = 0.22;
        legLScaleY = 0.93; legRScaleY = 0.93;
      }
    } else {
      // Buoyant Mid-Air Descent: legs smoothly unfold downward with gentle outward balance + tiny flutter!
      const fl = Math.sin(t * 9.5) * 0.045;
      const trail = THREE.MathUtils.clamp(-pgState.vx * 0.07, -0.14, 0.14);
      legLRot = -0.11 + trail + fl;
      legRRot =  0.11 + trail - fl;
      legLLift = 0.014; legRLift = 0.014;
      kneeLTarget = 0.12; kneeRTarget = 0.12;
      ankleLTarget = 0.16; ankleRTarget = 0.16;
    }

    modeTurnYaw = movingHoriz ? f * 0.32 : 0.0;
    modeBodyX = movingHoriz ? f * 0.16 : 0.0;
    modeTilt = movingHoriz ? -f * 0.06 : 0.0;
    tailL1.impulse((-pgState.vx * 0.020 + pgState.vy * 0.013) * bounceScale);
    tailR1.impulse((-pgState.vx * 0.020 - pgState.vy * 0.013) * bounceScale);
  } else if (activeMode === 'sit' || (pgState && pgState.state === 'SIT')) {
    // Dedicated Studio-Illustrated Front-View Sitting Legs Dangling Cleanly Over Box / Text Ledge!
    forceUngrounded = true;
    sitDropY = -0.22;
    const kick = Math.sin(t * 3.4);
    legLMode = 'sit';
    legRMode = 'sit';
    // Natural front-view bench kick: alternating forward/back depth foreshortening + gentle outward sway (ZERO crossing!)
    legLScaleY = 0.94 + kick * 0.08;
    legRScaleY = 0.94 - kick * 0.08;
    legLRot = -0.045 + kick * 0.055;
    legRRot =  0.045 + kick * 0.055;
    legLStrideX =  3 * PX;
    legRStrideX = -3 * PX;
    legLLift = 0.018 + Math.max(0, kick) * 0.022;
    legRLift = 0.018 + Math.max(0, -kick) * 0.022;
    armLBaseRot =  0.15 + Math.sin(t * 2.0) * 0.04;
    armRBaseRot = -0.15 - Math.sin(t * 2.0) * 0.04;
    elbowLTarget = 0.30;
    elbowRTarget = 0.30;
    wristLTarget = 0.10;
    wristRTarget = -0.10;
    squishSpring.target = (0.06 + Math.sin(t * 2.2) * 0.03) * bounceScale;
    modeTilt = Math.sin(t * 1.45) * 0.05;
    modeBodyZ = Math.sin(t * 1.45) * 0.12;
  } else if (pgState && pgState.state === 'WALK') {
    // Live Playground Walking (Left OR Right across Floor, Boxes & Text Cards!)
    forceUngrounded = true;
    const f = pgState.facing;
    legFaceSign = f;
    const wPh = t * 6.2;
    const sL = Math.sin(wPh);
    const cL = Math.cos(wPh);
    const sR = -sL;
    const cR = -cL;
    const bob = Math.abs(cL);
    hopY = bob * 0.044 * bounceScale;
    squishSpring.target = (0.07 - bob * 0.13) * bounceScale;

    legLMode = cL > 0.18 ? 'walk_lift' : 'walk_step';
    legRMode = cR > 0.18 ? 'walk_lift' : 'walk_step';
    legLRot = f * ((legLMode === 'walk_lift') ? (0.04 + sL * 0.26) : (sL * 0.34));
    legRRot = f * ((legRMode === 'walk_lift') ? (0.04 + sR * 0.26) : (sR * 0.34));
    legLLift = Math.max(0, cL) * 0.036;
    legRLift = Math.max(0, cR) * 0.036;
    // Inward hip tuck (+20px on Left, -20px on Right) stays tucked cleanly under hoodie whether walking Right OR Left!
    legLStrideX =  20 * PX + f * sL * 0.030;
    legRStrideX = -20 * PX + f * sR * 0.030;
    legLScale = f > 0 ? 1.02 : 0.94;
    legRScale = f > 0 ? 0.94 : 1.02;
    legLOrder = f > 0 ? 2 : 1;
    legROrder = f > 0 ? 1 : 2;

    armLBaseRot = -0.10 - f * sL * 0.40;
    armRBaseRot =  0.10 - f * sR * 0.36;
    elbowLTarget = 0.24 + Math.max(0, -sL) * 0.30;
    elbowRTarget = 0.24 + Math.max(0, -sR) * 0.30;
    wristLTarget = -f * sL * 0.16;
    wristRTarget = -f * sR * 0.16;

    modeTurnYaw = f * (0.48 + sL * 0.08);
    modeBodyX = f * (0.18 + sL * 0.12);
    modeBodyZ = f * (0.12 + sL * 0.10);
    modeTilt = -f * (0.04 + sL * 0.045);
  } else if (activeMode === 'hop') {
    const ph = (t * 2.6) % 1.0;
    const air = Math.sin(ph * Math.PI);
    hopY = air * 0.22 * bounceScale;
    squishSpring.target = ph < 0.16 ? 0.25 * bounceScale : -0.13 * bounceScale * air;
    useWaveArmL = air > 0.25;
    useWaveArmR = air > 0.25;
    if (useWaveArmL) {
      armLBaseRot = -0.35 - air * 0.28;
      armRBaseRot =  0.35 + air * 0.28;
      waveHandLRot =  0.30 + air * 0.18;
      waveHandRRot = -0.30 - air * 0.18;
    } else {
      armLBaseRot = -0.22 - air * 0.65;
      armRBaseRot =  0.22 + air * 0.65;
    }
    // Clean chunky-chibi outward V-hop legs (ZERO crossed boots!)
    legLMode = 'stand';
    legRMode = 'stand';
    legLRot = -0.05 - air * 0.22;
    legRRot =  0.05 + air * 0.22;
    legLLift = air * 0.032;
    legRLift = air * 0.032;
    kneeLTarget = air * 0.22;
    kneeRTarget = air * 0.22;
    ankleLTarget = air * 0.22;
    ankleRTarget = air * 0.22;
    legLScaleY = 1.0 - air * 0.06;
    legRScaleY = 1.0 - air * 0.06;
    modeTilt = Math.sin(t * 2.6 * Math.PI) * 0.08;
    modeBodyZ = Math.sin(t * 2.6 * Math.PI) * 0.35;
  } else if (activeMode === 'wave') {
    // Dedicated Studio-Illustrated Waving Sleeve + Front-Facing Open Chibi Palm waving cleanly from the Wrist!
    const wPhase = t * 6.8;
    useWaveArmR = true;
    squishSpring.target = Math.sin(wPhase * 0.5) * 0.052 * bounceScale;
    // Bent purple sleeve lifts comfortably at shoulder & rocks smoothly with the wave!
    armRBaseRot = 0.28 + Math.sin(wPhase) * 0.14;
    // Cute front-facing open palm (thumb inward!) waves cheerfully side-to-side around wrist socket inside cuff!
    waveHandRRot = -0.34 + Math.sin(wPhase - 0.45) * 0.38;
    // Left resting arm balances gently in contrapposto!
    armLBaseRot = -0.10 + Math.sin(wPhase * 0.5) * 0.07;
    elbowLTarget = 0.14 + Math.sin(wPhase * 0.5 - 0.3) * 0.06;
    wristLTarget = Math.sin(wPhase * 0.5 - 0.7) * 0.08;
    // Coordinated welcoming contrapposto body lean + cheerful head tilt!
    modeBodyX = -0.22 + Math.sin(wPhase * 0.5) * 0.11;
    modeBodyZ = -0.24 + Math.sin(wPhase * 0.5) * 0.11;
    modeTilt = 0.09 + Math.sin(wPhase * 0.5 - 0.25) * 0.04;
  } else if (activeMode === 'walk') {
    // True Studio-Illustrated 3/4 Chibi Walk Cycle!
    // Uses dedicated Bent-Knee Lifted Boot (`walk_lift`) during swing + Heel-Strike Striding Boot (`walk_step`) during contact/push!
    forceUngrounded = true;
    const wPh = t * 5.0;
    const sL = Math.sin(wPh);                // +1 = left leg forward, -1 = left leg back
    const cL = Math.cos(wPh);                // >0 = left leg swinging & lifting forward!
    const sR = -sL;
    const cR = -cL;

    // Double-frequency vertical chibi walk bob (high on passing lift, soft squash on heel-strike contact!)
    const bob = Math.abs(cL);
    hopY = bob * 0.048 * bounceScale;
    squishSpring.target = (0.08 - bob * 0.14) * bounceScale;

    // Select studio-illustrated Bent-Knee Lift vs Heel-Strike Stride sprite per leg!
    legLMode = cL > 0.18 ? 'walk_lift' : 'walk_step';
    legRMode = cR > 0.18 ? 'walk_lift' : 'walk_step';

    // Crisp scissor-separated hip stride in 3/4 walking perspective (facing right -> positive rotation swings forward!)
    legLRot = (legLMode === 'walk_lift') ? (0.04 + sL * 0.28) : (sL * 0.36);
    legRRot = (legRMode === 'walk_lift') ? (0.04 + sR * 0.28) : (sR * 0.36);
    legLLift = Math.max(0, cL) * 0.038;
    legRLift = Math.max(0, cR) * 0.038;
    // Crisp horizontal stride separation so front heel-strike boot & back push-off boot NEVER tangle!
    legLStrideX = 24 * PX + sL * 0.034;
    legRStrideX = -20 * PX + sR * 0.034;
    legLScale = 1.02;
    legRScale = 0.94;
    legLOrder = 2;
    legROrder = 1;

    // Opposite Arm Counter-Swing (Near left arm swings opposite near left leg!)
    armLBaseRot = -0.10 - sL * 0.42;
    armRBaseRot =  0.10 - sR * 0.38;
    elbowLTarget = 0.26 + Math.max(0, -sL) * 0.34;
    elbowRTarget = 0.26 + Math.max(0, -sR) * 0.34;
    wristLTarget = -sL * 0.18;
    wristRTarget = -sR * 0.18;

    // Cohesive 3/4 Right-Facing Walking Posture + cheerful forward lean + rhythmic head bob!
    modeTurnYaw = 0.56 + sL * 0.08;
    modeBodyX = 0.20 + sL * 0.14;
    modeBodyZ = 0.14 + sL * 0.12;
    modeTilt = -0.05 - sL * 0.055;
  } else if (activeMode === 'turn') {
    // Full 360° Living Chibi Turntable Spin (0° Front -> 90° Side Right -> 180° Back -> -90° Side Left -> 0° Front!)
    const rawDeg = ((t * 62.0) % 360.0);
    modeTurnDeg = rawDeg > 180.0 ? rawDeg - 360.0 : rawDeg;
    squishSpring.target = Math.sin(t * 3.6) * 0.04 * bounceScale;
    // Update slider readout live during auto-spin so user sees exact current degree!
    if (frameCount % 3 === 0) {
      turnValEl.textContent = `${Math.round(modeTurnDeg)}°`;
    }
  } else if (activeMode === 'dance') {
    // Upbeat Idol Chibi Dance: BOTH dedicated front-facing open palms cheer & wave in upbeat rhythm!
    forceUngrounded = true;
    useWaveArmL = true;
    useWaveArmR = true;
    const dPh = t * 5.8;
    const sD = Math.sin(dPh);
    const beat = Math.abs(Math.sin(dPh));
    hopY = beat * 0.068 * bounceScale;
    squishSpring.target = (0.11 - beat * 0.18) * bounceScale;
    // Alternating upbeat dual-arm idol cheer pumps + open-palm wrist pops!
    armLBaseRot = -0.26 - sD * 0.24;
    armRBaseRot =  0.26 - sD * 0.24;
    waveHandLRot =  0.32 + Math.sin(dPh - 0.4) * 0.34;
    waveHandRRot = -0.32 + Math.sin(dPh - 0.4) * 0.34;
    // Cute alternating heel-step knee bends!
    legLLift = Math.max(0, sD) * 0.036;
    legRLift = Math.max(0, -sD) * 0.036;
    kneeLTarget = Math.max(0, sD) * 0.26;
    kneeRTarget = Math.max(0, -sD) * 0.26;
    legLRot = -Math.max(0, sD) * 0.14;
    legRRot =  Math.max(0, -sD) * 0.14;
    modeBodyX = sD * 0.38;
    modeBodyZ = sD * 0.30;
    modeTurnYaw = sD * 0.28;
    modeTilt = -sD * 0.13;
  } else if (activeMode === 'shy') {
    // Bashful Chibi Shy Fidget: arms tucked close with inward bent elbows, timid sway, pigeon-toed stance!
    const shPh = t * 2.8;
    squishSpring.target = Math.sin(shPh) * 0.035 * bounceScale;
    armLBaseRot = 0.16 + Math.sin(shPh) * 0.06;
    armRBaseRot = -0.16 - Math.sin(shPh) * 0.06;
    elbowLTarget = 0.36 + Math.sin(shPh * 2.0) * 0.08;
    elbowRTarget = 0.36 - Math.sin(shPh * 2.0) * 0.08;
    wristLTarget = 0.15 + Math.sin(shPh * 2.0 - 0.5) * 0.10;
    wristRTarget = 0.15 - Math.sin(shPh * 2.0 - 0.5) * 0.10;
    modeBodyX = Math.sin(shPh) * 0.16;
    modeBodyZ = Math.sin(shPh) * 0.14;
    modeTurnYaw = Math.sin(shPh * 0.5) * 0.18;
    modeTilt = 0.08 + Math.sin(shPh) * 0.04;
  } else if (activeMode === 'doze') {
    // Cozy Sleepy Doze: slow dreamy breathing, gentle drooping nod then tiny cute wake-up bob!
    const zPh = (t * 0.55) % 1.0;
    const nod = zPh < 0.78 ? Math.pow(zPh / 0.78, 1.8) : Math.pow(1.0 - (zPh - 0.78) / 0.22, 2.0);
    squishSpring.target = (0.04 + nod * 0.09 + Math.sin(t * 1.4) * 0.03) * bounceScale;
    armLBaseRot = 0.08;
    armRBaseRot = -0.08;
    elbowLTarget = 0.06;
    elbowRTarget = 0.06;
    modeBodyZ = nod * 0.14 + Math.sin(t * 0.9) * 0.08;
    modeTilt = 0.06 + nod * 0.11;
  } else {
    squishSpring.target = Math.sin(t * 2.4) * 0.036 * bounceScale;
    modeTilt = Math.sin(t * 1.2) * 0.025;
  }

  // Direct Interactive Per-Part Pull Overrides (Cheek Pinch, Arm Pull, Leg Tug, Twin-Tail & Ahoge Stretch!)
  const pArmL = bodyPull.springs.arm_l;
  const pArmR = bodyPull.springs.arm_r;
  const pLegL = bodyPull.springs.leg_l;
  const pLegR = bodyPull.springs.leg_r;
  const pCheekL = bodyPull.springs.cheek_l;
  const pCheekR = bodyPull.springs.cheek_r;
  const pTailL = bodyPull.springs.tail_l;
  const pTailR = bodyPull.springs.tail_r;
  const pAhoge = bodyPull.springs.ahoge;

  const armLPullMag = Math.hypot(pArmL.x, pArmL.y);
  const armRPullMag = Math.hypot(pArmR.x, pArmR.y);
  const legLPullMag = Math.hypot(pLegL.x, pLegL.y);
  const legRPullMag = Math.hypot(pLegR.x, pLegR.y);

  // If pulling either LEG -> flare BOTH arms wide out for adorable balance + lean!
  if (legLPullMag > 0.04 || legRPullMag > 0.04) {
    const bAmt = Math.min(1.0, Math.max(legLPullMag, legRPullMag) * 1.8);
    useWaveArmL = false;
    useWaveArmR = false;
    armLBaseRot = THREE.MathUtils.lerp(armLBaseRot, -0.92, bAmt);
    armRBaseRot = THREE.MathUtils.lerp(armRBaseRot,  0.92, bAmt);
    elbowLTarget = 0.08;
    elbowRTarget = 0.08;
    modeTilt += (legLPullMag > legRPullMag ? -0.14 : 0.14) * bAmt;
    modeBodyX += (legLPullMag > legRPullMag ? 0.28 : -0.28) * bAmt;
  }

  // If pulling LEFT or RIGHT ARM -> aim sleeve directly toward pull vector + elastic rubber stretch + lean!
  let armLStretch = 1.0, armRStretch = 1.0;
  if (armLPullMag > 0.03) {
    useWaveArmL = false;
    const tgtAng = Math.atan2(pArmL.y - 0.36, pArmL.x - 0.24) - Math.atan2(-0.83, -0.55);
    let diff = tgtAng;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    armLBaseRot = THREE.MathUtils.clamp(diff, -2.05, 0.75);
    armLStretch = 1.0 + Math.min(0.34, armLPullMag * 0.36);
    elbowLTarget = 0.04;
    modeBodyX += pArmL.x * 0.55;
    modeTilt -= pArmL.x * 0.12;
  }
  if (armRPullMag > 0.03) {
    useWaveArmR = false;
    const tgtAng = Math.atan2(pArmR.y - 0.36, pArmR.x + 0.24) - Math.atan2(-0.83, 0.55);
    let diff = tgtAng;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    armRBaseRot = THREE.MathUtils.clamp(diff, -0.75, 2.05);
    armRStretch = 1.0 + Math.min(0.34, armRPullMag * 0.36);
    elbowRTarget = 0.04;
    modeBodyX += pArmR.x * 0.55;
    modeTilt -= pArmR.x * 0.12;
  }

  // If pulling LEFT or RIGHT LEG -> aim chunky boot toward pull vector + elastic stretch!
  if (legLPullMag > 0.03) {
    forceUngrounded = true;
    legLMode = 'stand';
    const tgtAng = Math.atan2(pLegL.y - 0.42, pLegL.x - 0.06) - (-Math.PI * 0.5);
    let diff = tgtAng;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    legLRot = THREE.MathUtils.clamp(diff, -1.25, 0.45);
    legLScaleY = 1.0 + Math.min(0.28, legLPullMag * 0.30);
    legLLift = Math.max(0, pLegL.y * 0.08);
  }
  if (legRPullMag > 0.03) {
    forceUngrounded = true;
    legRMode = 'stand';
    const tgtAng = Math.atan2(pLegR.y - 0.42, pLegR.x + 0.06) - (-Math.PI * 0.5);
    let diff = tgtAng;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    legRRot = THREE.MathUtils.clamp(diff, -0.45, 1.25);
    legRScaleY = 1.0 + Math.min(0.28, legRPullMag * 0.30);
    legRLift = Math.max(0, pLegR.y * 0.08);
  }

  // Root placement & studio shadow scaling (synced to Playground platform surfaces when active!)
  if (pgState) {
    chibiRoot.position.set(pgState.x, pgState.footY + (0.84 + hopY + sitDropY) * chibiScale, 0);
    shadowMesh.position.set(pgState.x, pgState.shadowY + 0.005, 0);
    const shScale = Math.max(0.36, 1.0 - pgState.heightAboveShadow * 0.46) * chibiScale * (pgState.state === 'SIT' ? 0.86 : 1.0);
    shadowMesh.scale.set(shScale, shScale, 1);
  } else {
    chibiRoot.position.set(rx, ry + hopY + sitDropY, 0);
    const lift = ry + hopY;
    shadowMesh.position.set(rx, -0.84, 0);
    const shScale = Math.max(0.45, 1.0 - lift * 0.42);
    shadowMesh.scale.set(shScale, shScale, 1);
  }

  // Step all springs (2-stage cascaded twin-tails!)
  const sq = squishSpring.step(dt);
  const hSq = headSquishSpring.step(dt);
  const breath = Math.sin(t * 2.4);

  // Combine Manual 360° Turn Slider + Mode 360° Spin into normalized [-180..+180] degrees!
  let totalTurnDeg = manualTurnDeg + modeTurnDeg;
  while (totalTurnDeg > 180) totalTurnDeg -= 360;
  while (totalTurnDeg < -180) totalTurnDeg += 360;
  const absDeg = Math.abs(totalTurnDeg);

  // Select active 360° viewpoint with crisp perspective-foreshortened handoffs (ZERO ghostly double-body bleed!):
  //   Front 15-layer Live2D Rig : |deg| < 56°
  //   Side Right (90°)          : +56° <= deg <= +130°
  //   Side Left  (-90°)         : -130° <= deg <= -56°
  //   Back View  (180°)         : |deg| > 130°
  const showFront = absDeg < 56.0;
  const showSideR = totalTurnDeg >= 56.0 && totalTurnDeg <= 130.0;
  const showSideL = totalTurnDeg <= -56.0 && totalTurnDeg >= -130.0;
  const showBack  = absDeg > 130.0;

  hipsBone.visible = showFront;
  meshTurnSideR.visible = showSideR;
  meshTurnSideL.visible = showSideL;
  meshTurnBack.visible = showBack;

  // Front rig volumetric 2.5D yaw sweeps smoothly across [-1.05..+1.05] over [-56°..+56°]!
  const frontDegYaw = THREE.MathUtils.clamp(totalTurnDeg / 50.0, -1.05, 1.05);
  const turnYaw = THREE.MathUtils.clamp((showFront ? frontDegYaw : 0.0) + modeTurnYaw, -1.05, 1.05);

  // Subtle horizontal perspective foreshortening across each view's sweep window -> silky 3D turntable illusion!
  if (showFront) {
    const fFrac = Math.min(1.0, absDeg / 56.0);
    hipsBone.scale.set(1.0 - fFrac * fFrac * 0.14, 1.0, 1.0);
  } else if (showSideR || showSideL) {
    const sideOff = (absDeg - 90.0) / 38.0; // -1..+1 around 90°
    const sScaleX = 1.0 - Math.min(1.0, sideOff * sideOff) * 0.12;
    const sMesh = showSideR ? meshTurnSideR : meshTurnSideL;
    const sMat  = showSideR ? matTurnSideR : matTurnSideL;
    sMesh.scale.set(sScaleX, 1.0, 1.0);
    sMesh.rotation.z = -sideOff * 0.035 * (showSideR ? 1 : -1);
    sMat.uniforms.uTime.value = t;
    sMat.uniforms.uBreath.value = breath;
    sMat.uniforms.uSwayL.value = tailL1.value + (activeMode === 'turn' ? -0.35 : 0);
    sMat.uniforms.uSwayR.value = tailR1.value + (activeMode === 'turn' ? 0.35 : 0);
    sMat.uniforms.uAhoge.value = ahogeSpring.value;
    sMat.uniforms.uLeanX.value = bodySmooth.x * 0.4 + sideOff * 0.18;
  } else if (showBack) {
    const backOff = (180.0 - absDeg) / 50.0; // 0 at 180°, 1 at ±130°
    const bSign = Math.sign(totalTurnDeg) || 1;
    meshTurnBack.scale.set(1.0 - Math.min(1.0, backOff * backOff) * 0.14, 1.0, 1.0);
    meshTurnBack.rotation.z = bSign * backOff * 0.035;
    matTurnBack.uniforms.uTime.value = t;
    matTurnBack.uniforms.uBreath.value = breath;
    matTurnBack.uniforms.uSwayL.value = tailL1.value + (activeMode === 'turn' ? -0.30 : 0);
    matTurnBack.uniforms.uSwayR.value = tailR1.value + (activeMode === 'turn' ? -0.30 : 0);
    matTurnBack.uniforms.uAhoge.value = ahogeSpring.value;
    matTurnBack.uniforms.uLeanX.value = -bodySmooth.x * 0.45 + bSign * backOff * 0.18;
  }

  bodyBendSpring.target = bodySmooth.x * parallaxScale + modeBodyX + (showFront ? frontDegYaw * 0.25 : 0);
  const bodyX = THREE.MathUtils.clamp(bodyBendSpring.step(dt), -1.35, 1.35);
  const bodyY = THREE.MathUtils.clamp(bodySmooth.y * parallaxScale, -1.2, 1.2);
  const bodyZ = THREE.MathUtils.clamp(bodyX * 0.65 + modeBodyZ, -1.35, 1.35);

  const angleX = THREE.MathUtils.clamp(headSmooth.x * parallaxScale + turnYaw * 0.96, -1.30, 1.30);
  const angleY = THREE.MathUtils.clamp(headSmooth.y * parallaxScale, -1.2, 1.2);

  // Coordinated Spine -> Neck -> Head Z-roll (leaning right gently rolls torso & head right!)
  headTiltSpring.target = -angleX * 0.095 + modeTilt;
  const headZ = headTiltSpring.step(dt);

  const bangsSway = bangsSpring.step(dt);
  const armLSway = armLSpring.step(dt);
  const armRSway = armRSpring.step(dt);
  const ah = ahogeSpring.step(dt);

  // 2-Stage Cascaded Twin-Tail Pendulums (Stage 1 drives Stage 2!)
  tailL1.target = -bodyX * 0.12 - turnYaw * 0.18;
  tailR1.target = -bodyX * 0.12 - turnYaw * 0.18;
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

  // 2. Contrapposto Hips + Foot-Pinned Grounded / 2-Bone Walk Legs!
  const grounded = (!forceUngrounded && !pickedUp && hopY < 0.015) ? 1.0 : 0.0;
  const hipShiftX = bodyX * 0.044 * (grounded > 0.5 ? 1.0 : 0.45);
  const hipShiftY = (-Math.abs(bodyX) * 0.015 + bodyY * 0.016) * grounded;
  hipsBone.position.set(hipShiftX, HIPS_BASE_Y + hipShiftY, 0);
  hipsBone.rotation.z = -bodyX * 0.036;

  const lLerp = Math.min(1, dt * 14.0);
  const jLerp = debugTimeOverride !== null ? 1.0 : lLerp;
  legWarpUniforms.uHipShiftX.value = hipShiftX;
  legWarpUniforms.uHipShiftY.value = hipShiftY;
  legWarpUniforms.uGrounded.value += (grounded - legWarpUniforms.uGrounded.value) * (debugTimeOverride !== null ? 1.0 : Math.min(1, dt * 16.0));

  // Swap cleanly between Grounded Standing Legs, Dedicated Front-Sitting Legs & Walk Legs!
  meshLegL.visible = legLMode === 'stand';
  walkLegL.stepMesh.visible = legLMode === 'walk_step';
  walkLegL.liftMesh.visible = legLMode === 'walk_lift';
  walkLegL.sitMesh.visible = legLMode === 'sit';
  walkLegL.hopLiftMesh.visible = legLMode === 'hop_lift';
  walkLegL.stepMesh.renderOrder = legLOrder;
  walkLegL.liftMesh.renderOrder = legLOrder;

  meshLegR.visible = legRMode === 'stand';
  walkLegR.stepMesh.visible = legRMode === 'walk_step';
  walkLegR.liftMesh.visible = legRMode === 'walk_lift';
  walkLegR.sitMesh.visible = legRMode === 'sit';
  walkLegR.hopLiftMesh.visible = legRMode === 'hop_lift';
  walkLegR.stepMesh.renderOrder = legROrder;
  walkLegR.liftMesh.renderOrder = legROrder;

  // Legs foreshorten subtly on far side & widen cleanly on near side during 2.5D Turning!
  const turnStanceX = activeMode === 'walk' ? 0.0 : turnYaw * 0.018;
  legLBone.position.set(LEG_L_BASE.x + legLStrideX + turnStanceX * (turnYaw > 0 ? 0.5 : 1.1), LEG_L_BASE.y + legLLift, 0);
  legRBone.position.set(LEG_R_BASE.x + legRStrideX + turnStanceX * (turnYaw < 0 ? 0.5 : 1.1), LEG_R_BASE.y + legRLift, 0);
  legLBone.scale.set(legLScale * legFaceSign, legLScale * legLScaleY, 1);
  legRBone.scale.set(legRScale * legFaceSign, legRScale * legRScaleY, 1);
  matLegL.uniforms.uScaleX.value = 1.0 + Math.max(0, turnYaw) * 0.04 - Math.max(0, -turnYaw) * 0.14;
  matLegR.uniforms.uScaleX.value = 1.0 + Math.max(0, -turnYaw) * 0.04 - Math.max(0, turnYaw) * 0.14;
  legLBone.rotation.z += (legLRot - legLBone.rotation.z) * jLerp;
  legRBone.rotation.z += (legRRot - legRBone.rotation.z) * jLerp;
  matLegL.uniforms.uKneeBend.value += (kneeLTarget - matLegL.uniforms.uKneeBend.value) * jLerp;
  matLegR.uniforms.uKneeBend.value += (kneeRTarget - matLegR.uniforms.uKneeBend.value) * jLerp;
  matLegL.uniforms.uAnklePitch.value += (ankleLTarget - matLegL.uniforms.uAnklePitch.value) * jLerp;
  matLegR.uniforms.uAnklePitch.value += (ankleRTarget - matLegR.uniforms.uAnklePitch.value) * jLerp;

  // 3. Curved Spine C-Bend + Cylindrical 2.5D Yaw Hoodie Torso & Collar Warp Deformer!
  torsoWarpUniforms.uBodyX.value = bodyX;
  torsoWarpUniforms.uBodyY.value = bodyY;
  torsoWarpUniforms.uBodyZ.value = bodyZ;
  torsoWarpUniforms.uTurnYaw.value = turnYaw;
  torsoWarpUniforms.uBreath.value = breath;
  // Gentle whole-torso rotation adds to the curved C-bend for natural full-body lean!
  torsoBone.rotation.z = -bodyX * 0.068 - modeBodyZ * 0.04;

  // 4. Analytically Locked Shoulder Sockets + Counter-Shrugging Pendulum Sleeves + 2.5D Turn Foreshortening!
  const shLOff = evalTorsoWarpOffset(ARM_L_BASE.x, 0.14, 0.72, bodyX, bodyY, bodyZ, turnYaw, breath);
  const shROff = evalTorsoWarpOffset(ARM_R_BASE.x, 0.86, 0.72, bodyX, bodyY, bodyZ, turnYaw, breath);
  // Near shoulder glides subtly forward along turned torso; far shoulder tucks neatly behind!
  armLBone.position.set(ARM_L_BASE.x + shLOff.dx + turnYaw * 0.018, ARM_L_BASE.y + shLOff.dy, 0);
  armRBone.position.set(ARM_R_BASE.x + shROff.dx + turnYaw * 0.018, ARM_R_BASE.y + shROff.dy, 0);
  matArmL.uniforms.uScaleX.value = 1.0 + Math.max(0, turnYaw) * 0.04 - Math.max(0, -turnYaw) * 0.18;
  matArmR.uniforms.uScaleX.value = 1.0 + Math.max(0, -turnYaw) * 0.04 - Math.max(0, turnYaw) * 0.18;

  // Swap cleanly between resting sleeves and studio-illustrated bent waving sleeves + open palms!
  meshArmL.visible = !useWaveArmL;
  waveArmL.grp.visible = useWaveArmL;
  meshArmR.visible = !useWaveArmR;
  waveArmR.grp.visible = useWaveArmR;

  // Arms follow body lean with natural weight + delayed pendulum inertia + elastic pull stretch!
  const armLTarget = armLBaseRot + bodyX * 0.13 + armLSway * 0.35;
  const armRTarget = armRBaseRot + bodyX * 0.13 + armRSway * 0.35;
  armLBone.rotation.z += (armLTarget - armLBone.rotation.z) * jLerp;
  armRBone.rotation.z += (armRTarget - armRBone.rotation.z) * jLerp;
  armLBone.scale.set(1.0 + (armLStretch - 1.0) * 0.35, armLStretch, 1.0);
  armRBone.scale.set(1.0 + (armRStretch - 1.0) * 0.35, armRStretch, 1.0);
  waveArmL.handBone.rotation.z += (waveHandLRot - waveArmL.handBone.rotation.z) * jLerp;
  waveArmR.handBone.rotation.z += (waveHandRRot - waveArmR.handBone.rotation.z) * jLerp;
  matArmL.uniforms.uElbowBend.value += (elbowLTarget - matArmL.uniforms.uElbowBend.value) * jLerp;
  matArmR.uniforms.uElbowBend.value += (elbowRTarget - matArmR.uniforms.uElbowBend.value) * jLerp;
  matArmL.uniforms.uWristFlex.value += (wristLTarget - matArmL.uniforms.uWristFlex.value) * jLerp;
  matArmR.uniforms.uWristFlex.value += (wristRTarget - matArmR.uniforms.uWristFlex.value) * jLerp;

  // 5. Analytically Locked 45%-Blended Neck Socket -> Head Bone + Connected Neck Bridge Pull!
  const neckOff = evalTorsoWarpOffset(0.0, 0.50, 0.86, bodyX, bodyY, bodyZ, turnYaw, breath);
  const headPullX = angleX * 0.020;
  const headPullY = angleY * 0.015;
  neckBridgeUniforms.uHeadPullX.value = headPullX;
  neckBridgeUniforms.uHeadPullY.value = headPullY;
  headBone.position.set(
    neckOff.dx + headPullX,
    HEAD_BASE_Y + neckOff.dy + headPullY,
    0
  );
  headBone.rotation.z = headZ;
  headBone.scale.set(1.0 + hSq * 0.11, 1.0 - hSq * 0.10, 1.0);

  // 6. Bare Face Base + Standalone Front Bangs Warp Uniforms + Elastic Cheek Pinch!
  headWarpUniforms.uAngleX.value = angleX;
  headWarpUniforms.uAngleY.value = angleY;
  headWarpUniforms.uBangsSway.value = bangsSway;
  headWarpUniforms.uTime.value = t;
  headWarpUniforms.uCheekPullL.value.set(pCheekL.x, pCheekL.y);
  headWarpUniforms.uCheekPullR.value.set(pCheekR.x, pCheekR.y);
  // Subtle head lean toward pulled cheek or twin-tail!
  headBone.rotation.z += (pCheekL.x + pCheekR.x) * -0.10 + (pTailL.x + pTailR.x) * -0.14;
  const effBlushTarget = extraBlushEnabled ? Math.max(blushTarget, 0.85) : blushTarget;
  headWarpUniforms.uBlush.value += (effBlushTarget - headWarpUniforms.uBlush.value) * Math.min(1, dt * 5.5);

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

  // Smooth all 14 Expression channels (Eyes, Starry, Panic `><`, Dizzy `@@`, Hearts, Teary, Sweatdrop, Brows, 6 Mouths!)
  const cfg = EXPR_CFG[targetExpr];
  const eLerp = debugTimeOverride !== null ? 1.0 : Math.min(1, dt * 15.0);
  exprState.openL += (cfg.openL - exprState.openL) * eLerp;
  exprState.openR += (cfg.openR - exprState.openR) * eLerp;
  exprState.happy += (cfg.happy - exprState.happy) * eLerp;
  exprState.star += (cfg.star - exprState.star) * eLerp;
  exprState.squint += (cfg.squint - exprState.squint) * eLerp;
  exprState.dizzy += (cfg.dizzy - exprState.dizzy) * eLerp;
  exprState.hearts += (cfg.hearts - exprState.hearts) * eLerp;
  exprState.teary += (cfg.teary - exprState.teary) * eLerp;
  const sweatGoal = Math.max(cfg.sweat, bodyPull.activePart && (bodyPull.activePart.startsWith('cheek') || bodyPull.activePart.startsWith('arm')) ? 1.0 : 0.0);
  exprState.sweat += (sweatGoal - exprState.sweat) * eLerp;
  exprState.browLift += (cfg.browLift - exprState.browLift) * eLerp;
  exprState.browTiltL += (cfg.browTiltL - exprState.browTiltL) * eLerp;
  exprState.browTiltR += (cfg.browTiltR - exprState.browTiltR) * eLerp;
  exprState.pupil += (cfg.pupil - exprState.pupil) * eLerp;

  const browParX = angleX * 0.034;
  const browParY = angleY * 0.028 + exprState.browLift * 0.016;
  const winkDipL = (1.0 - exprState.openL) * (1.0 - exprState.happy) * -0.008;
  const winkDipR = (1.0 - exprState.openR) * (1.0 - exprState.happy) * -0.008;
  browLGroup.position.set(fpBrowL.x + browParX, fpBrowL.y + browParY + winkDipL, 0);
  browRGroup.position.set(fpBrowR.x + browParX, fpBrowR.y + browParY + winkDipR, 0);
  browLGroup.rotation.z = exprState.browTiltL;
  browRGroup.rotation.z = exprState.browTiltR;
  browLGroup.scale.set(eyeLScaleX, 1.0, 1.0);
  browRGroup.scale.set(eyeRScaleX, 1.0, 1.0);

  // Mouth shifts proudest (+0.72x) & crossfades cleanly across all 6 skin-free mouths!
  mouthGroup.position.set(fpMouth.x + angleX * 0.038, fpMouth.y + angleY * 0.022, 0);
  mouthGroup.scale.set(1.0 - Math.abs(angleX) * 0.05, 1.0 + breath * 0.025, 1.0);
  Object.entries(mouthMats).forEach(([k, mat]) => {
    const tgt = k === cfg.mouth ? 1.0 : 0.0;
    mat.uniforms.uOpacity.value += (tgt - mat.uniforms.uOpacity.value) * eLerp;
  });

  // Auto-Blink (only blinks eyes that are currently open!)
  if (revertTimer > 0) {
    revertTimer -= dt;
    if (revertTimer <= 0 && !pickedUp && activeMode === 'idle') {
      setExpression('relaxed', 0);
      blushTarget = 0.0;
    }
  }
  if (autoBlinkEnabled && blinkProgress < 0 && t >= nextBlinkAt) blinkProgress = 0;
  if (blinkProgress >= 0) {
    blinkProgress += dt / 0.145;
    if (blinkProgress >= 1.0) {
      blinkProgress = -1;
      currentBlink = 0;
      // Soft Live2D highlight sparkle bounce right as eyelids open!
      eyeShineSpringY.impulse(0.14 * bounceScale);
      nextBlinkAt = t + (Math.random() < 0.22 ? 0.22 : 2.6 + Math.random() * 2.3);
    } else {
      currentBlink = Math.sin(blinkProgress * Math.PI);
    }
  }
  const effectiveBlink = debugBlinkOverride !== null ? debugBlinkOverride : currentBlink;

  // Step Live2D Eye-Shine Jiggle Springs + Expression/Breathing Pupil Dilation!
  const shJigX = THREE.MathUtils.clamp(eyeShineSpringX.step(dt), -0.025, 0.025);
  const shJigY = THREE.MathUtils.clamp(eyeShineSpringY.step(dt), -0.025, 0.025);
  const pupilScale = exprState.pupil + Math.sin(t * 2.4) * 0.02 + headWarpUniforms.uBlush.value * 0.05;

  // Push live iris gaze + 1.16x pupil + jiggling pure-white shine + Starry overlay + top-down eyelid curtain!
  const gx = THREE.MathUtils.clamp(eyeSmooth.x * 0.95 + turnYaw * 0.45, -1, 1);
  const gy = THREE.MathUtils.clamp(eyeSmooth.y * 0.85 + (activeMode === 'shy' ? -0.35 : 0.0), -1, 1);
  matEyeL.uniforms.uGaze.value.set(gx, gy);
  matEyeR.uniforms.uGaze.value.set(gx, gy);
  matEyeL.uniforms.uShineJiggle.value.set(shJigX, shJigY);
  matEyeR.uniforms.uShineJiggle.value.set(shJigX, shJigY);
  matEyeL.uniforms.uPupilScale.value = pupilScale;
  matEyeR.uniforms.uPupilScale.value = pupilScale;
  matEyeL.uniforms.uOpenness.value = Math.max(0.0, exprState.openL * manualEyeOpen * (1.0 - effectiveBlink));
  matEyeR.uniforms.uOpenness.value = Math.max(0.0, exprState.openR * manualEyeOpen * (1.0 - effectiveBlink));
  matEyeL.uniforms.uHappyMix.value = exprState.happy;
  matEyeR.uniforms.uHappyMix.value = exprState.happy;
  matEyeL.uniforms.uStarMix.value = exprState.star;
  matEyeR.uniforms.uStarMix.value = exprState.star;

  // Clean crossfade between normal 5-layer eyes & comic Panic (`><`) / Dizzy (`@@`) eyes + Hearts / Teardrops / Sweatdrop!
  const comicEyeMix = Math.min(1.0, exprState.squint + exprState.dizzy);
  matEyeL.uniforms.uOpacity.value = Math.max(0.0, 1.0 - comicEyeMix);
  matEyeR.uniforms.uOpacity.value = Math.max(0.0, 1.0 - comicEyeMix);
  matSquintL.uniforms.uOpacity.value = exprState.squint;
  matSquintR.uniforms.uOpacity.value = exprState.squint;
  matDizzyL.uniforms.uOpacity.value = exprState.dizzy;
  matDizzyR.uniforms.uOpacity.value = exprState.dizzy;
  meshDizzyL.rotation.z =  t * 4.5;
  meshDizzyR.rotation.z = -t * 4.5;

  const openEyesAlpha = Math.max(0.0, 1.0 - comicEyeMix) * Math.min(1.0, matEyeL.uniforms.uOpenness.value * 2.0);
  matHeartL.uniforms.uOpacity.value = exprState.hearts * openEyesAlpha;
  matHeartR.uniforms.uOpacity.value = exprState.hearts * openEyesAlpha;
  const hPulse = 1.0 + Math.sin(t * 7.5) * 0.08;
  meshHeartL.scale.set(hPulse, hPulse, 1);
  meshHeartR.scale.set(hPulse, hPulse, 1);
  meshHeartL.position.set(0.014 + gx * 0.022, -0.006 + gy * 0.016, 0);
  meshHeartR.position.set(-0.014 + gx * 0.022, -0.006 + gy * 0.016, 0);

  matTearL.uniforms.uOpacity.value = exprState.teary * (1.0 - comicEyeMix);
  matTearR.uniforms.uOpacity.value = exprState.teary * (1.0 - comicEyeMix);
  const tearShiver = Math.sin(t * 14.0) * 0.003;
  meshTearL.position.set(-0.018, -0.044 + tearShiver, 0);
  meshTearR.position.set( 0.018, -0.044 - tearShiver, 0);

  matSweatdrop.uniforms.uOpacity.value = exprState.sweat;
  sweatdropMesh.position.set(0.245 + angleX * 0.025, 0.445 + angleY * 0.015 - (t * 0.035 % 0.028), 0);

  // 8. Crown Ahoge & 2-Stage Cascaded Twin-Tails (including direct elastic Pull / Tug physics!)
  const ahPullMag = Math.hypot(pAhoge.x, pAhoge.y);
  ahogeBone.position.set(-2 * PX + angleX * 0.016, 230 * PX + angleY * 0.010, 0);
  ahogeBone.rotation.z = ah * 0.30 + Math.sin(t * 3.1) * 0.05 - pAhoge.x * 0.85;
  ahogeBone.scale.set(1.0 - Math.min(0.15, ahPullMag * 0.16), 1.0 + Math.min(0.58, ahPullMag * 0.65), 1.0);

  // Twin-tail roots stay 100% locked at temples while the 16x48 vertex shader curves & stretches the silky hair smoothly toward your hand!
  tailLBone.position.set(-102 * PX - angleX * 0.020, 194 * PX - angleY * 0.010, 0);
  tailRBone.position.set(102 * PX - angleX * 0.020, 194 * PX - angleY * 0.010, 0);
  tailLBone.scale.set(1.0 + Math.max(0, turnYaw) * 0.04 - Math.max(0, -turnYaw) * 0.14, 1.0, 1.0);
  tailRBone.scale.set(1.0 + Math.max(0, -turnYaw) * 0.04 - Math.max(0, turnYaw) * 0.14, 1.0, 1.0);
  tailLBone.rotation.z = -headZ * 0.28 + tL1 * 0.24 + THREE.MathUtils.clamp(pTailL.x * 0.15, -0.22, 0.22);
  tailRBone.rotation.z = -headZ * 0.28 + tR1 * 0.24 + THREE.MathUtils.clamp(pTailR.x * 0.15, -0.22, 0.22);

  matTailL.uniforms.uTime.value = t;
  matTailL.uniforms.uSway1.value = tL1;
  matTailL.uniforms.uSway2.value = tL2;
  matTailL.uniforms.uAngleX.value = angleX;
  matTailL.uniforms.uAngleY.value = angleY;
  matTailL.uniforms.uPullVec.value.set(pTailL.x, pTailL.y);

  matTailR.uniforms.uTime.value = t;
  matTailR.uniforms.uSway1.value = tR1;
  matTailR.uniforms.uSway2.value = tR2;
  matTailR.uniforms.uAngleX.value = angleX;
  matTailR.uniforms.uAngleY.value = angleY;
  matTailR.uniforms.uPullVec.value.set(pTailR.x, pTailR.y);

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

  // Sync live body-part hitboxes from final world matrices + render hitbox overlay / rubber-band pull tether!
  scene.updateMatrixWorld(true);
  bodyPull.updateZones({ ahogeBone, headBone, armLBone, armRBone, legLBone, legRBone, tailLBone, tailRBone, torsoBone }, chibiScale);
  // Always clear #hitbox-canvas when Hitboxes are OFF (prevents stuck drag dots after releasing a pull!)
  if (!playground.showHitboxes) {
    playground.hctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
  if (playground.showHitboxes || bodyPull.activePart) {
    bodyPull.drawOverlay(playground.hctx, (wx, wy) => playground.worldToScreen(wx, wy, camState), playground.showHitboxes);
  }

  if (frameCount === 2 || frameCount % 25 === 0) {
    gpuStatsEl.textContent = `${Math.round(smoothedFps)} FPS | Live2D Full-Body Rig | ${gpuShort}`;
  }
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  playground.resize();
});
