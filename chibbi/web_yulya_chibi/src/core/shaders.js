/**
 * Custom Live2D / Spine-2D GLSL warp-deformer shaders and geometry helpers.
 *
 * Includes:
 *  - `makePivotedGeo`       : Pivot-offset PlaneGeometry helper
 *  - `makeSpriteMat`        : Clean sRGB alpha-cutout sprite shader (DoubleSide)
 *  - `makeLegWarpMat`       : Foot-pinned standing + 2-bone knee/ankle leg deformer
 *  - `makeArmWarpMat`       : Dual-joint elbow & wrist bend arm deformer
 *  - `makeTorsoWarpMat`     : Curved spine C-bend + 2.5D yaw hoodie deformer
 *  - `evalTorsoWarpOffset`  : Analytical JS mirror of torso warp for locked sockets
 *  - `makeNeckBridgeMat`    : Connected collarbone + upper-neck head-pull bridge
 *  - `makeFaceBaseMat`      : 2.5D head turn + mochi cheek pinch + anime blush/hatch
 *  - `makeFrontBangsMat`    : Parallax front bangs with delayed pendulum sway
 *  - `makeLive2DEyeMat`     : 5-layer clipped iris, 1.16x pupil, shine & eyelid curtain
 *  - `makeCascadedTailMat`  : 2-stage pendulum twin-tail + anchored silky hair-pull curve
 *  - `makeTurnViewWarpMat`  : 360° side/back view breathing, sway & ahoge shader
 */
import * as THREE from 'three';

const SIMPLE_FRAG = `
  uniform sampler2D uTex;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(uTex, vUv);
    if (c.a < 0.01) discard;
    gl_FragColor = c;
    #include <colorspace_fragment>
  }
`;

const TINT_OPACITY_FRAG = `
  uniform sampler2D uTex;
  uniform float uTint;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(uTex, vUv);
    if (c.a < 0.01) discard;
    gl_FragColor = vec4(c.rgb * uTint, c.a * uOpacity);
    #include <colorspace_fragment>
  }
`;

const ROT2_GLSL = `
  vec2 rot2(vec2 p, float a) {
    float c = cos(a), s = sin(a);
    return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  }
`;

/** Create a PlaneGeometry whose top-left normalized pivot `(pivU, pivV)` sits at local `(0, 0)`. */
export function makePivotedGeo(w, h, pivU, pivV, segX = 1, segY = 1) {
  const g = new THREE.PlaneGeometry(w, h, segX, segY);
  g.translate((0.5 - pivU) * w, (pivV - 0.5) * h, 0);
  return g;
}

/**
 * Analytical mirror of the torso vertex shader so shoulder and neck sockets
 * stay locked to the bending and yaw-turning hoodie with zero gap.
 */
export function evalTorsoWarpOffset(baseX, uvX, uvY, bodyX, bodyY, bodyZ, turnYaw, breath) {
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

/** Build all rig shaders & shared uniform blocks bound to a WebGLRenderer's texture anisotropy. */
export function createRigShaders(renderer) {
  const texLoader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  function loadTex(url) {
    const t = texLoader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = maxAniso;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  const legWarpUniforms = {
    uHipShiftX: { value: 0.0 },
    uHipShiftY: { value: 0.0 },
    uGrounded: { value: 1.0 },
  };

  const torsoWarpUniforms = {
    uBodyX: { value: 0.0 },
    uBodyY: { value: 0.0 },
    uBodyZ: { value: 0.0 },
    uTurnYaw: { value: 0.0 },
    uBreath: { value: 0.0 },
  };

  const neckBridgeUniforms = {
    uHeadPullX: { value: 0.0 },
    uHeadPullY: { value: 0.0 },
  };

  const headWarpUniforms = {
    uAngleX: { value: 0.0 },
    uAngleY: { value: 0.0 },
    uBlush: { value: 0.14 },
    uBlushBridge: { value: 0.0 },
    uBlushHatch: { value: 0.0 },
    uBlushWarm: { value: 0.85 },
    uCheekPuff: { value: 0.0 },
    uGloom: { value: 0.0 },
    uBangsSway: { value: 0.0 },
    uTime: { value: 0.0 },
    uCheekPullL: { value: new THREE.Vector2(0, 0) },
    uCheekPullR: { value: new THREE.Vector2(0, 0) },
  };

  function makeSpriteMat(url, extraUniforms = {}) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTex: { value: loadTex(url) },
        uOpacity: { value: 1.0 },
        uTint: { value: 1.0 },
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
        uniform float uOpacity, uTint;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uTex, vUv);
          c.a *= uOpacity;
          if (c.a < 0.01) discard;
          gl_FragColor = vec4(c.rgb * uTint, c.a);
          #include <colorspace_fragment>
        }
      `,
    });
  }

  /** Smooth 2.5D seated-leg pendulum shader: knee stays anchored on the seat while shin & boot glide forward/back cleanly. */
  function makeSitLegWarpMat(url, sideSign) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTex: { value: loadTex(url) },
        uSide: { value: sideSign },
        uSwing: { value: 0.0 },
        uTint: { value: 1.0 },
        uOpacity: { value: 1.0 },
      },
      vertexShader: `
        uniform float uSide, uSwing;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          float shin = smoothstep(0.66, 0.10, uv.y);
          float toe  = smoothstep(0.36, 0.02, uv.y);
          float fwd  = max(0.0, uSwing);
          float back = max(0.0, -uSwing);

          float perspScale = 1.0 + fwd * 0.075 * shin - back * 0.068 * shin;
          pos.x *= perspScale;

          pos.y += fwd * 0.044 * shin + fwd * 0.014 * toe;
          pos.y += back * 0.014 * shin;
          pos.x += uSide * (fwd * 0.014 - back * 0.006) * shin;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: TINT_OPACITY_FRAG,
    });
  }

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
        uTint: { value: 1.0 },
        uOpacity: { value: 1.0 },
      },
      vertexShader: `
        uniform float uHipShiftX, uHipShiftY, uGrounded, uSide, uLegH, uKneeBend, uAnklePitch, uScaleX;
        varying vec2 vUv;
        ${ROT2_GLSL}
        void main() {
          vUv = uv;
          vec3 pos = position;
          pos.x *= uScaleX;

          vec2 kneePos = vec2(0.0, -0.30 * uLegH);
          float wKnee = smoothstep(0.68, 0.44, uv.y);
          vec2 p1 = kneePos + rot2(pos.xy - kneePos, uKneeBend * -uSide * wKnee);

          vec2 ankleBase = vec2(0.0, -0.54 * uLegH);
          vec2 anklePos = kneePos + rot2(ankleBase - kneePos, uKneeBend * -uSide);
          float wAnkle = smoothstep(0.46, 0.24, uv.y);
          pos.xy = anklePos + rot2(p1 - anklePos, uAnklePitch * uSide * wAnkle);

          float t = smoothstep(0.22, 0.94, uv.y);
          float footPin = (1.0 - t) * uGrounded;
          pos.x -= uHipShiftX * footPin;
          pos.y -= uHipShiftY * footPin;
          pos.x += uHipShiftX * 0.18 * sin(t * 3.14159) * uGrounded;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: TINT_OPACITY_FRAG,
    });
  }

  function makeArmWarpMat(url, sideSign, armLength) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTex: { value: loadTex(url) },
        uSide: { value: sideSign },
        uArmLen: { value: armLength },
        uElbowBend: { value: 0.0 },
        uWristFlex: { value: 0.0 },
        uScaleX: { value: 1.0 },
        uTint: { value: 1.0 },
        uOpacity: { value: 1.0 },
      },
      vertexShader: `
        uniform float uSide, uArmLen, uElbowBend, uWristFlex, uScaleX;
        varying vec2 vUv;
        ${ROT2_GLSL}
        void main() {
          vUv = uv;
          vec3 pos = position;
          pos.x *= uScaleX;

          vec2 armDir = normalize(vec2(uSide * 0.71, -0.70));
          float s = clamp(dot(pos.xy, armDir) / max(uArmLen, 0.001), 0.0, 1.0);

          vec2 elbowPos = armDir * (uArmLen * 0.43);
          float wElbow = smoothstep(0.24, 0.56, s);
          vec2 p1 = elbowPos + rot2(pos.xy - elbowPos, uElbowBend * uSide * wElbow);

          vec2 wristLocal = armDir * (uArmLen * 0.72);
          vec2 wristPos = elbowPos + rot2(wristLocal - elbowPos, uElbowBend * uSide);
          float wWrist = smoothstep(0.62, 0.79, s);
          pos.xy = wristPos + rot2(p1 - wristPos, uWristFlex * uSide * wWrist);

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: TINT_OPACITY_FRAG,
    });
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

          pos.x *= (1.0 - (abs(uBodyX) * 0.045 + abs(uTurnYaw) * 0.085) * v);
          pos.x -= farSide * abs(uTurnYaw) * 0.030;
          pos.x += (uBodyX * 0.072 + uBodyZ * 0.048) * curve;
          pos.x += centerBulge * (uBodyX * 0.022 + uTurnYaw * 0.044) * (0.25 + 0.75 * v);
          pos.x += u * uBreath * 0.016 * sin(v * 3.14159);

          pos.y += -u * (uBodyX * 0.026 + uBodyZ * 0.022) * v;
          pos.y += uBodyY * 0.026 * v - abs(uBodyX) * 0.014 * curve;
          pos.y += uBreath * 0.020 * v;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: SIMPLE_FRAG,
    });
  }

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

          pos.x *= (1.0 - (abs(uBodyX) * 0.045 + abs(uTurnYaw) * 0.085) * v);
          pos.x -= farSide * abs(uTurnYaw) * 0.030;
          pos.x += (uBodyX * 0.072 + uBodyZ * 0.048) * curve;
          pos.x += centerBulge * (uBodyX * 0.022 + uTurnYaw * 0.044) * (0.25 + 0.75 * v);
          pos.x += u * uBreath * 0.016 * sin(v * 3.14159);

          pos.y += -u * (uBodyX * 0.026 + uBodyZ * 0.022) * v;
          pos.y += uBodyY * 0.026 * v - abs(uBodyX) * 0.014 * curve;
          pos.y += uBreath * 0.020 * v;

          float neckTop = smoothstep(0.73, 0.90, uv.y);
          pos.x += uHeadPullX * neckTop;
          pos.y += uHeadPullY * neckTop;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: SIMPLE_FRAG,
    });
  }

  function makeFaceBaseMat(url) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTex: { value: loadTex(url) },
        uAngleX: headWarpUniforms.uAngleX,
        uAngleY: headWarpUniforms.uAngleY,
        uBlush: headWarpUniforms.uBlush,
        uBlushBridge: headWarpUniforms.uBlushBridge,
        uBlushHatch: headWarpUniforms.uBlushHatch,
        uBlushWarm: headWarpUniforms.uBlushWarm,
        uCheekPuff: headWarpUniforms.uCheekPuff,
        uGloom: headWarpUniforms.uGloom,
        uCheekPullL: headWarpUniforms.uCheekPullL,
        uCheekPullR: headWarpUniforms.uCheekPullR,
      },
      vertexShader: `
        uniform float uAngleX, uAngleY, uCheekPuff;
        uniform vec2 uCheekPullL, uCheekPullR;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          float u = (uv.x - 0.5) * 2.0;
          float v = (uv.y - 0.52) * 2.0;

          float farSide = clamp(u * sign(uAngleX), 0.0, 1.0);
          pos.x -= farSide * abs(uAngleX) * 0.022;
          pos.x += (1.0 - u * u) * uAngleX * 0.014;
          pos.y += (1.0 - u * u * 0.55) * uAngleY * 0.018;
          pos.y += -u * uAngleX * 0.008;
          pos.x += v * uAngleX * -0.009;

          // Elastic mochi Cheek Pinch deformer + Pouty Puffed Cheeks bulge
          vec2 dL = (uv - vec2(0.28, 0.22)) * vec2(4.4, 4.8);
          vec2 dR = (uv - vec2(0.72, 0.22)) * vec2(4.4, 4.8);
          float wL = exp(-dot(dL, dL));
          float wR = exp(-dot(dR, dR));
          pos.xy += uCheekPullL * wL * 0.30 + uCheekPullR * wR * 0.30;

          // Adorable puffed-out lower cheeks when pouty (matches Flow POUTY preview!)
          vec2 pL = (uv - vec2(0.26, 0.24)) * vec2(4.8, 5.4);
          vec2 pR = (uv - vec2(0.74, 0.24)) * vec2(4.8, 5.4);
          float puffL = exp(-dot(pL, pL));
          float puffR = exp(-dot(pR, pR));
          pos.x += (puffR - puffL) * 0.024 * uCheekPuff;
          pos.y -= (puffL + puffR) * 0.009 * uCheekPuff;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uBlush, uBlushBridge, uBlushHatch, uBlushWarm, uGloom;
        varying vec2 vUv;

        float blushStroke(vec2 uv, vec2 center, float tilt, float halfLen) {
          vec2 p = uv - center;
          p.x -= p.y * tilt;
          float d = length(vec2(p.x / 0.0036, max(0.0, abs(p.y) - halfLen) / 0.0036));
          return 1.0 - smoothstep(0.50, 1.15, d);
        }

        void main() {
          vec4 c = texture2D(uTex, vUv);
          if (c.a < 0.01) discard;

          // Expression-tailored anime blush (warm peach vs rosy coral + bridge glow + hatch + glossy sheen)
          if (uBlush > 0.01) {
            vec2 dL = (vUv - vec2(0.305, 0.305)) / vec2(0.102, 0.050);
            vec2 dR = (vUv - vec2(0.695, 0.305)) / vec2(0.102, 0.050);
            float cheekGlow = clamp(exp(-dot(dL, dL)) + exp(-dot(dR, dR)), 0.0, 1.0);

            vec2 dBridge = (vUv - vec2(0.50, 0.312)) / vec2(0.21, 0.042);
            float bridgeGlow = exp(-dot(dBridge, dBridge)) * uBlushBridge * 0.72;
            float glow = clamp(cheekGlow + bridgeGlow, 0.0, 1.0);

            vec3 blushCol = mix(vec3(0.99, 0.40, 0.49), vec3(1.00, 0.62, 0.52), uBlushWarm);
            c.rgb = mix(c.rgb, blushCol, glow * uBlush * 0.48);

            // Cute tiny anime cheek highlight dots on happy / starry / shy expressions
            float glossAmt = smoothstep(0.38, 0.85, uBlush) * (1.0 - uBlushWarm * 0.75) * (1.0 - uGloom * 0.8);
            vec2 gL = (vUv - vec2(0.278, 0.320)) / vec2(0.013, 0.0075);
            vec2 gR = (vUv - vec2(0.722, 0.320)) / vec2(0.013, 0.0075);
            float cheekGloss = clamp(exp(-dot(gL, gL)) + exp(-dot(gR, gR)), 0.0, 1.0) * glossAmt;
            c.rgb = mix(c.rgb, vec3(1.0, 0.95, 0.96), cheekGloss * 0.38);

            // Crisp diagonal anime blush hatch lines on cheeks + optional nose bridge
            if (uBlushHatch > 0.02) {
              float linesL = max(
                blushStroke(vUv, vec2(0.264, 0.304), 0.36, 0.010),
                max(blushStroke(vUv, vec2(0.292, 0.301), 0.36, 0.011), blushStroke(vUv, vec2(0.320, 0.298), 0.36, 0.010))
              );
              float linesR = max(
                blushStroke(vUv, vec2(0.680, 0.298), 0.36, 0.010),
                max(blushStroke(vUv, vec2(0.708, 0.301), 0.36, 0.011), blushStroke(vUv, vec2(0.736, 0.304), 0.36, 0.010))
              );
              float bridgeLines = 0.0;
              if (uBlushBridge > 0.30) {
                bridgeLines = max(
                  max(blushStroke(vUv, vec2(0.452, 0.312), 0.32, 0.0085), blushStroke(vUv, vec2(0.484, 0.313), 0.32, 0.0085)),
                  max(blushStroke(vUv, vec2(0.516, 0.313), 0.32, 0.0085), blushStroke(vUv, vec2(0.548, 0.312), 0.32, 0.0085))
                ) * smoothstep(0.30, 0.85, uBlushBridge);
              }
              float hatch = max(max(linesL, linesR), bridgeLines * 0.85) * uBlushHatch;
              c.rgb = mix(c.rgb, vec3(0.93, 0.30, 0.44), hatch * 0.56);
            }
          }

          // Dramatic indigo-blue anime forehead gloom shadow + vertical dread lines (panic / dizzy!)
          if (uGloom > 0.01) {
            float topGrad = smoothstep(0.38, 0.82, vUv.y);
            float dreadLines = 0.5 + 0.5 * sin(vUv.x * 138.0);
            float lineStr = smoothstep(0.62, 0.96, dreadLines) * smoothstep(0.42, 0.78, vUv.y);
            float gloomMask = clamp(topGrad * 0.58 + lineStr * 0.24, 0.0, 0.85) * uGloom;
            c.rgb = mix(c.rgb, vec3(0.24, 0.28, 0.62), gloomMask);
          }

          gl_FragColor = c;
          #include <colorspace_fragment>
        }
      `,
    });
  }

  function makeFrontBangsMat(url) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTex: { value: loadTex(url) },
        uAngleX: headWarpUniforms.uAngleX,
        uAngleY: headWarpUniforms.uAngleY,
        uBangsSway: headWarpUniforms.uBangsSway,
        uTime: headWarpUniforms.uTime,
        uGloom: headWarpUniforms.uGloom,
      },
      vertexShader: `
        uniform float uAngleX, uAngleY, uBangsSway, uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          float u = (uv.x - 0.5) * 2.0;
          float v = (uv.y - 0.52) * 2.0;

          float farSide = clamp(u * sign(uAngleX), 0.0, 1.0);
          pos.x -= farSide * abs(uAngleX) * 0.022;
          pos.x += (1.0 - u * u) * uAngleX * 0.014;
          pos.y += (1.0 - u * u * 0.55) * uAngleY * 0.018;
          pos.y += -u * uAngleX * 0.008;
          pos.x += v * uAngleX * -0.009;

          float innerBangs = smoothstep(0.78, 0.26, abs(u)) * smoothstep(0.95, 0.70, uv.y);
          float tip = clamp((0.88 - uv.y) / 0.52, 0.0, 1.0);
          float swayCurve = tip * tip * innerBangs;

          pos.x += uAngleX * 0.028 * innerBangs;
          pos.y += uAngleY * 0.016 * innerBangs;
          pos.x += (uBangsSway * 0.028 + sin(uTime * 2.4 + u * 1.8) * 0.0045) * swayCurve;
          pos.y -= abs(uBangsSway) * 0.005 * swayCurve;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uGloom;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uTex, vUv);
          if (c.a < 0.01) discard;
          if (uGloom > 0.01) {
            float topGrad = smoothstep(0.46, 0.90, vUv.y);
            float dreadLines = 0.5 + 0.5 * sin(vUv.x * 138.0);
            float lineStr = smoothstep(0.64, 0.96, dreadLines) * smoothstep(0.50, 0.86, vUv.y);
            float gloomMask = clamp(topGrad * 0.54 + lineStr * 0.22, 0.0, 0.80) * uGloom;
            c.rgb = mix(c.rgb, vec3(0.22, 0.27, 0.60), gloomMask);
          }
          gl_FragColor = c;
          #include <colorspace_fragment>
        }
      `,
    });
  }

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
        uOpenness: { value: 1.0 },
        uHappyMix: { value: 0.0 },
        uStarMix: { value: 0.0 },
        uOpacity: { value: 1.0 },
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

        vec4 overPM(vec4 dstPM, vec4 src) {
          vec4 srcPM = vec4(src.rgb * src.a, src.a);
          return srcPM + dstPM * (1.0 - srcPM.a);
        }

        void main() {
          vec4 closedCol = mix(texture2D(uWinkTex, vUv), texture2D(uHappyTex, vUv), clamp(uHappyMix, 0.0, 1.0));
          float openScale = max(0.10, uOpenness);
          vec2 lidUv = vec2(vUv.x, (vUv.y - 0.24) / openScale + 0.24);
          vec4 openPM = vec4(0.0);

          if (lidUv.y >= 0.0 && lidUv.y <= 1.0) {
            vec4 scl = texture2D(uScleraTex, lidUv);
            float clipMask = scl.a;
            float blinkDrop = (1.0 - clamp(uOpenness, 0.0, 1.0)) * 0.032;

            vec2 irisUv = vUv - vec2(uGaze.x * 0.092, uGaze.y * 0.078 - blinkDrop);
            vec4 ir = (irisUv.x >= 0.0 && irisUv.x <= 1.0 && irisUv.y >= 0.0 && irisUv.y <= 1.0)
              ? texture2D(uIrisTex, irisUv) : vec4(0.0);
            ir.a *= clipMask;

            vec2 pupBase = vUv - vec2(uGaze.x * 0.107, uGaze.y * 0.091 - blinkDrop);
            vec2 pupUv = (pupBase - uIrisCenter) / max(0.75, uPupilScale) + uIrisCenter;
            vec4 pu = (pupUv.x >= 0.0 && pupUv.x <= 1.0 && pupUv.y >= 0.0 && pupUv.y <= 1.0)
              ? texture2D(uPupilTex, pupUv) : vec4(0.0);
            pu.a *= ir.a;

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

            vec4 lash = texture2D(uLashesTex, lidUv);
            openPM = vec4(scl.rgb * scl.a, scl.a);
            openPM = overPM(openPM, ir);
            openPM = overPM(openPM, pu);
            if (st.a > 0.005) openPM = overPM(openPM, st);
            openPM = overPM(openPM, sh);
            openPM = overPM(openPM, lash);
          }

          float closeMix = 1.0 - smoothstep(0.14, 0.34, uOpenness);
          vec4 closedPM = vec4(closedCol.rgb * closedCol.a, closedCol.a);
          vec4 finalPM = mix(openPM, closedPM, closeMix) * uOpacity;
          if (finalPM.a < 0.01) discard;
          gl_FragColor = vec4(finalPM.rgb / max(finalPM.a, 0.001), finalPM.a);
          #include <colorspace_fragment>
        }
      `,
    });
  }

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
          float d = clamp((0.91 - uv.y) / 0.91, 0.0, 1.0);
          float bend1 = d * d;
          float bend2 = d * d * d;
          vec3 pos = position;

          float wave = sin(uTime * 2.1 - d * 3.1 + uSide * 0.7) * 0.026
                     + cos(uTime * 3.4 - d * 4.5) * 0.009;
          float dx = uSway1 * bend1 + (uSway2 - uSway1) * 0.85 * bend2 + wave * bend1;

          // Anchored silky hair-pull curve (ribbon bow stays glued to head!)
          float pullCurve = smoothstep(0.06, 0.96, d);
          float pullArc = pow(pullCurve, 1.35);
          float pullX = uPullVec.x * pullArc * 0.50;
          float pullY = uPullVec.y * pullArc * 0.36 + abs(uPullVec.x) * sin(pullCurve * 3.14159) * 0.038;

          float farTail = clamp(uSide * uAngleX, 0.0, 1.0);
          pos.x *= (1.0 - farTail * 0.08);
          pos.x += dx + pullX - uAngleX * 0.068 * bend1;
          pos.y += pullY - abs(dx) * 0.14 - uAngleY * 0.036 * bend1;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: SIMPLE_FRAG,
    });
  }

  function makeTurnViewWarpMat(url, modeFlag) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTex: { value: loadTex(url) },
        uTime: { value: 0 },
        uBreath: { value: 0 },
        uSwayL: { value: 0 },
        uSwayR: { value: 0 },
        uAhoge: { value: 0 },
        uLeanX: { value: 0 },
        uMode: { value: modeFlag }, // +1 = Side R, -1 = Side L, 0 = Back
        uPullL: { value: new THREE.Vector2(0, 0) },
        uPullR: { value: new THREE.Vector2(0, 0) },
        uPullAhoge: { value: new THREE.Vector2(0, 0) },
        uTint: { value: 1.0 },
        uOpacity: { value: 1.0 },
      },
      vertexShader: `
        uniform float uTime, uBreath, uSwayL, uSwayR, uAhoge, uLeanX, uMode;
        uniform vec2 uPullL, uPullR, uPullAhoge;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;

          float bodyMask = smoothstep(0.14, 0.42, uv.y);
          float upperMask = smoothstep(0.24, 0.82, uv.y);
          pos.y += uBreath * 0.014 * bodyMask;
          pos.x += uLeanX * 0.036 * upperMask * upperMask;

          float tailDist = clamp((0.76 - uv.y) / 0.62, 0.0, 1.0);
          float tailBend = tailDist * tailDist;
          float pullArc = pow(clamp((0.80 - uv.y) / 0.64, 0.0, 1.0), 1.30);
          float breezeL = sin(uTime * 2.2 - tailDist * 3.1 - 0.6) * 0.022;
          float breezeR = sin(uTime * 2.2 - tailDist * 3.1 + 0.6) * 0.022;

          if (uMode > 0.5) {
            float swayMask = smoothstep(0.46, 0.30, uv.x) * smoothstep(0.08, 0.22, uv.y) * smoothstep(0.84, 0.72, uv.y);
            float pullMask = smoothstep(0.46, 0.30, uv.x) * smoothstep(0.81, 0.68, uv.y);
            float dx = (uSwayL * 0.16 + breezeL) * tailBend * swayMask;
            pos.x += dx + uPullL.x * pullArc * 0.52 * pullMask;
            pos.y += uPullL.y * pullArc * 0.38 * pullMask - abs(dx) * 0.14;
          } else if (uMode < -0.5) {
            float swayMask = smoothstep(0.54, 0.70, uv.x) * smoothstep(0.08, 0.22, uv.y) * smoothstep(0.84, 0.72, uv.y);
            float pullMask = smoothstep(0.54, 0.70, uv.x) * smoothstep(0.81, 0.68, uv.y);
            float dx = (uSwayR * 0.16 + breezeR) * tailBend * swayMask;
            pos.x += dx + uPullR.x * pullArc * 0.52 * pullMask;
            pos.y += uPullR.y * pullArc * 0.38 * pullMask - abs(dx) * 0.14;
          } else {
            // Back view (180°): flare clearance cleanly past extended hoodie cuffs/fingertips around uv.y ~ 0.31
            float handClear = 0.068 * exp(-pow((uv.y - 0.31) / 0.09, 2.0));
            float leftEdge  = 0.315 - handClear;
            float rightEdge = 0.685 + handClear;
            float swayL = smoothstep(leftEdge + 0.025, leftEdge - 0.045, uv.x) * smoothstep(0.10, 0.24, uv.y) * smoothstep(0.84, 0.70, uv.y);
            float swayR = smoothstep(rightEdge - 0.025, rightEdge + 0.045, uv.x) * smoothstep(0.10, 0.24, uv.y) * smoothstep(0.84, 0.70, uv.y);
            float pullMaskL = smoothstep(leftEdge + 0.015, leftEdge - 0.045, uv.x) * smoothstep(0.80, 0.66, uv.y);
            float pullMaskR = smoothstep(rightEdge - 0.015, rightEdge + 0.045, uv.x) * smoothstep(0.80, 0.66, uv.y);
            float dxL = (uSwayL * 0.15 + breezeL) * tailBend * swayL;
            float dxR = (uSwayR * 0.15 + breezeR) * tailBend * swayR;
            pos.x += dxL + dxR + uPullL.x * pullArc * 0.50 * pullMaskL + uPullR.x * pullArc * 0.50 * pullMaskR;
            pos.y += uPullL.y * pullArc * 0.36 * pullMaskL + uPullR.y * pullArc * 0.36 * pullMaskR - (abs(dxL) + abs(dxR)) * 0.14;
          }

          float ahMask = smoothstep(0.905, 0.965, uv.y);
          pos.x += (uAhoge * 0.025 + sin(uTime * 3.1) * 0.008 + uPullAhoge.x * 0.28) * ahMask;
          pos.y += uPullAhoge.y * 0.24 * ahMask;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: TINT_OPACITY_FRAG,
    });
  }

  /** Single-frame zero-ghosting 48-angle (8x6) 360° turntable atlas shader with living hair/breath deformation. */
  function makeTurn360AtlasMat(url, cols = 8, rows = 6) {
    const tex = loadTex(url);
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTex: { value: tex },
        uCols: { value: cols },
        uRows: { value: rows },
        uCellCol: { value: 0.0 },
        uCellRow: { value: 0.0 },
        uTime: { value: 0 },
        uBreath: { value: 0 },
        uSwayL: { value: 0 },
        uSwayR: { value: 0 },
        uAhoge: { value: 0 },
        uLeanX: { value: 0 },
        uMode: { value: 0 }, // +1 = Side R, -1 = Side L, 0 = Front/Back/3-4
        uPullL: { value: new THREE.Vector2(0, 0) },
        uPullR: { value: new THREE.Vector2(0, 0) },
        uPullAhoge: { value: new THREE.Vector2(0, 0) },
        uTint: { value: 1.0 },
        uOpacity: { value: 1.0 },
      },
      vertexShader: `
        uniform float uTime, uBreath, uSwayL, uSwayR, uAhoge, uLeanX, uMode;
        uniform vec2 uPullL, uPullR, uPullAhoge;
        varying vec2 vLocalUv;
        void main() {
          vLocalUv = uv;
          vec3 pos = position;

          float bodyMask = smoothstep(0.14, 0.42, uv.y);
          float upperMask = smoothstep(0.24, 0.82, uv.y);
          pos.y += uBreath * 0.012 * bodyMask;
          pos.x += uLeanX * 0.028 * upperMask * upperMask;

          float tailDist = clamp((0.76 - uv.y) / 0.62, 0.0, 1.0);
          float tailBend = tailDist * tailDist;
          float pullArc = pow(clamp((0.80 - uv.y) / 0.64, 0.0, 1.0), 1.30);
          float breezeL = sin(uTime * 2.2 - tailDist * 3.1 - 0.6) * 0.018;
          float breezeR = sin(uTime * 2.2 - tailDist * 3.1 + 0.6) * 0.018;

          if (uMode > 0.5) {
            float swayMask = smoothstep(0.46, 0.30, uv.x) * smoothstep(0.08, 0.22, uv.y) * smoothstep(0.84, 0.72, uv.y);
            float pullMask = smoothstep(0.46, 0.30, uv.x) * smoothstep(0.81, 0.68, uv.y);
            float dx = (uSwayL * 0.14 + breezeL) * tailBend * swayMask;
            pos.x += dx + uPullL.x * pullArc * 0.48 * pullMask;
            pos.y += uPullL.y * pullArc * 0.34 * pullMask - abs(dx) * 0.12;
          } else if (uMode < -0.5) {
            float swayMask = smoothstep(0.54, 0.70, uv.x) * smoothstep(0.08, 0.22, uv.y) * smoothstep(0.84, 0.72, uv.y);
            float pullMask = smoothstep(0.54, 0.70, uv.x) * smoothstep(0.81, 0.68, uv.y);
            float dx = (uSwayR * 0.14 + breezeR) * tailBend * swayMask;
            pos.x += dx + uPullR.x * pullArc * 0.48 * pullMask;
            pos.y += uPullR.y * pullArc * 0.34 * pullMask - abs(dx) * 0.12;
          } else {
            float handClear = 0.068 * exp(-pow((uv.y - 0.31) / 0.09, 2.0));
            float leftEdge  = 0.315 - handClear;
            float rightEdge = 0.685 + handClear;
            float swayL = smoothstep(leftEdge + 0.025, leftEdge - 0.045, uv.x) * smoothstep(0.10, 0.24, uv.y) * smoothstep(0.84, 0.70, uv.y);
            float swayR = smoothstep(rightEdge - 0.025, rightEdge + 0.045, uv.x) * smoothstep(0.10, 0.24, uv.y) * smoothstep(0.84, 0.70, uv.y);
            float pullMaskL = smoothstep(leftEdge + 0.015, leftEdge - 0.045, uv.x) * smoothstep(0.80, 0.66, uv.y);
            float pullMaskR = smoothstep(rightEdge - 0.015, rightEdge + 0.045, uv.x) * smoothstep(0.80, 0.66, uv.y);
            float dxL = (uSwayL * 0.13 + breezeL) * tailBend * swayL;
            float dxR = (uSwayR * 0.13 + breezeR) * tailBend * swayR;
            pos.x += dxL + dxR + uPullL.x * pullArc * 0.46 * pullMaskL + uPullR.x * pullArc * 0.46 * pullMaskR;
            pos.y += uPullL.y * pullArc * 0.34 * pullMaskL + uPullR.y * pullArc * 0.34 * pullMaskR - (abs(dxL) + abs(dxR)) * 0.12;
          }

          float ahMask = smoothstep(0.905, 0.965, uv.y);
          pos.x += (uAhoge * 0.022 + sin(uTime * 3.1) * 0.007 + uPullAhoge.x * 0.26) * ahMask;
          pos.y += uPullAhoge.y * 0.22 * ahMask;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uCols, uRows, uCellCol, uCellRow, uTint, uOpacity;
        varying vec2 vLocalUv;
        void main() {
          vec2 inset = vec2(0.0012, 0.0012);
          vec2 safeUv = clamp(vLocalUv, inset, 1.0 - inset);
          float u = (uCellCol + safeUv.x) / uCols;
          float v = ((uRows - 1.0 - uCellRow) + safeUv.y) / uRows;
          vec4 c = texture2D(uTex, vec2(u, v));
          c.rgb *= uTint;
          c.a *= uOpacity;
          if (c.a < 0.012) discard;
          gl_FragColor = c;
          #include <colorspace_fragment>
        }
      `,
    });
  }

  /** Layered 90° Side-Sprint leg shader with articulated hip pivot + subtle knee kickbend. */
  function makeTurnSideLegWarpMat(url, tint = 1.0) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTex: { value: loadTex(url) },
        uTint: { value: tint },
        uOpacity: { value: 1.0 },
        uKneeBend: { value: 0 },
        uAnklePitch: { value: 0 },
      },
      vertexShader: `
        uniform float uKneeBend, uAnklePitch;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          float shin = smoothstep(0.19, 0.03, uv.y);
          float toe = smoothstep(0.10, 0.02, uv.y);
          pos.x -= uKneeBend * shin * shin * 0.14;
          pos.y += abs(uKneeBend) * shin * 0.045;
          pos.y += uAnklePitch * toe * 0.025;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: TINT_OPACITY_FRAG,
    });
  }

  /** Layered 90° Side-Sprint arm shader with subtle depth tinting for back/front separation. */
  function makeTurnSideArmWarpMat(url, tint = 1.0) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTex: { value: loadTex(url) },
        uTint: { value: tint },
        uOpacity: { value: 1.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: TINT_OPACITY_FRAG,
    });
  }

  return {
    legWarpUniforms,
    torsoWarpUniforms,
    neckBridgeUniforms,
    headWarpUniforms,
    makeSpriteMat,
    makeLegWarpMat,
    makeSitLegWarpMat,
    makeArmWarpMat,
    makeTorsoWarpMat,
    makeNeckBridgeMat,
    makeFaceBaseMat,
    makeFrontBangsMat,
    makeLive2DEyeMat,
    makeCascadedTailMat,
    makeTurnViewWarpMat,
    makeTurn360AtlasMat,
    makeTurnSideLegWarpMat,
    makeTurnSideArmWarpMat,
  };
}
