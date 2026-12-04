import * as THREE from 'three';

const canvas = document.getElementById('stage');
const gpuStatsEl = document.getElementById('gpu-stats');
const bounceSlider = document.getElementById('bounce-slider');
const bounceValEl = document.getElementById('bounce-val');
const depthSlider = document.getElementById('depth-slider');
const depthValEl = document.getElementById('depth-val');

// 1. WebGL2 Renderer (Antialiased, exact sRGB — zero halos, zero stray dots!)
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
const camera = new THREE.PerspectiveCamera(26, window.innerWidth / window.innerHeight, 0.1, 30);
const camState = { x: 0, y: 0.04, z: 4.55, tx: 0, ty: 0.04, tz: 4.55, preset: 'full' };
camera.position.set(camState.x, camState.y, camState.z);

function setCameraPreset(preset) {
  camState.preset = preset;
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === preset));
  if (preset === 'full') {
    camState.tx = 0.0; camState.ty = 0.04; camState.tz = 4.55;
  } else if (preset === 'close') {
    camState.tx = 0.0; camState.ty = 0.34; camState.tz = 2.48;
  }
}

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

// Helper: create a clean pivot-offset PlaneGeometry where (pivU, pivV) in [0..1] (top-left origin!) sits at local (0, 0)!
function makePivotedGeo(w, h, pivU, pivV, segX = 1, segY = 1) {
  const g = new THREE.PlaneGeometry(w, h, segX, segY);
  // PlaneGeometry is centered at (0,0), spanning [-w/2..+w/2], [-h/2..+h/2]
  // Top-left (pivU=0, pivV=0) is (-w/2, +h/2) -> translate so (pivU, pivV) moves to (0,0)!
  const dx = (0.5 - pivU) * w;
  const dy = (pivV - 0.5) * h;
  g.translate(dx, dy, 0);
  return g;
}

function makeSpriteMat(url) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { uTex: { value: loadTex(url) } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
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

// Bendable Twin-Tail Shader (ribbon root at uv.y=0.92 stays 100% locked to headBone; tip bends smoothly like Live2D!)
function makeBendableTailMat(url, sideSign) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: loadTex(url) },
      uTime: { value: 0 },
      uSway: { value: 0 },
      uParallaxX: { value: 0 },
      uParallaxY: { value: 0 },
      uSide: { value: sideSign },
    },
    vertexShader: `
      uniform float uTime, uSway, uParallaxX, uParallaxY, uSide;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // Distance from top ribbon root (uv.y = 0.91 -> 0.0, bottom curled tip uv.y = 0.0 -> 1.0)
        float dist = clamp((0.91 - uv.y) / 0.91, 0.0, 1.0);
        float bend = dist * dist;
        vec3 pos = position;

        float wave = sin(uTime * 2.35 - dist * 3.2 + uSide * 0.6) * 0.032 +
                     cos(uTime * 3.6 - dist * 4.8) * 0.011;
        float dx = (uSway + wave) * bend;
        pos.x += dx + uParallaxX * bend * -0.055;
        pos.y -= abs(dx) * 0.16 - uParallaxY * bend * -0.030;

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

// Head Material: 5 exact-aligned head sprites + Live Clamped Big Violet Chibi Iris Tracking + Auto-Blink + Blush!
const headTextures = {
  relaxed: loadTex('/rig_parts/part_head_relaxed.png'),
  wink_l: loadTex('/rig_parts/part_head_wink_l.png'),
  wink_r: loadTex('/rig_parts/part_head_wink_r.png'),
  happy: loadTex('/rig_parts/part_head_happy.png'),
};
const matHead = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    uExprA: { value: headTextures.relaxed },
    uExprB: { value: headTextures.relaxed },
    uExprMix: { value: 0.0 },
    uEyeMaskA: { value: new THREE.Vector2(1.0, 1.0) },
    uEyeMaskB: { value: new THREE.Vector2(1.0, 1.0) },
    uBlinkTex: { value: loadTex('/rig_parts/part_head_blink.png') },
    uSclera: { value: loadTex('/rig_parts/head_sclera.png') },
    uIrises: { value: loadTex('/rig_parts/head_irises.png') },
    uAperture: { value: loadTex('/rig_parts/head_eye_aperture.png', true) },
    uEyeGaze: { value: new THREE.Vector2(0, 0) },
    uBlink: { value: 0 },
    uBlush: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D uExprA, uExprB, uBlinkTex, uSclera, uIrises, uAperture;
    uniform vec2 uEyeMaskA, uEyeMaskB, uEyeGaze;
    uniform float uExprMix, uBlink, uBlush;
    varying vec2 vUv;

    vec4 evalHead(sampler2D exprTex, vec2 openMask, vec2 uv) {
      vec4 baseH = texture2D(exprTex, uv);
      vec4 ap = texture2D(uAperture, uv);
      float openAp = ap.r * openMask.x + ap.g * openMask.y;
      if (openAp > 0.01) {
        vec4 scl = texture2D(uSclera, uv);
        vec2 irisUv = uv - uEyeGaze * vec2(0.025, 0.016);
        vec4 ir = texture2D(uIrises, irisUv);
        float irA = ir.a * clamp(openAp * 1.55, 0.0, 1.0);
        vec3 liveEye = mix(scl.rgb, ir.rgb, irA);
        baseH.rgb = mix(baseH.rgb, liveEye, clamp(openAp * 1.35, 0.0, 1.0));
      }
      return baseH;
    }

    void main() {
      vec4 hA = evalHead(uExprA, uEyeMaskA, vUv);
      vec4 hB = evalHead(uExprB, uEyeMaskB, vUv);
      vec4 c = mix(hA, hB, uExprMix);
      if (c.a < 0.01) discard;

      float anyOpen = max(max(uEyeMaskA.x, uEyeMaskA.y) * (1.0 - uExprMix), max(uEyeMaskB.x, uEyeMaskB.y) * uExprMix);
      if (uBlink > 0.005 && anyOpen > 0.1) {
        vec4 blk = texture2D(uBlinkTex, vUv);
        float eyeBand = smoothstep(0.30, 0.37, vUv.y) * smoothstep(0.56, 0.48, vUv.y);
        c.rgb = mix(c.rgb, blk.rgb, uBlink * eyeBand * anyOpen);
      }

      if (uBlush > 0.01) {
        float cL = exp(-dot((vUv - vec2(0.32, 0.34)) / vec2(0.09, 0.045), (vUv - vec2(0.32, 0.34)) / vec2(0.09, 0.045)));
        float cR = exp(-dot((vUv - vec2(0.68, 0.34)) / vec2(0.09, 0.045), (vUv - vec2(0.68, 0.34)) / vec2(0.09, 0.045)));
        c.rgb = mix(c.rgb, vec3(1.0, 0.56, 0.64), clamp(cL + cR, 0.0, 1.0) * uBlush * 0.28);
      }

      gl_FragColor = c;
      #include <colorspace_fragment>
    }
  `,
});

// 2. TRUE HIERARCHICAL BONE SCENE GRAPH (Matches exact proportions of qa_chibi_rig_parts_and_assembly.png!)
// Scale conversion: 100 px on the 560x620 reference assembly == 0.3125 world units (chibi total height ~1.72 world units!)
const PX = 0.003125;

const chibiRoot = new THREE.Group();
scene.add(chibiRoot);

// Grounded soft floor shadow beneath purple boots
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

// Ground pivot at boots bottom (-0.84) so squash-and-stretch keeps boots 100% planted on the studio floor!
const groundPivot = new THREE.Group();
groundPivot.position.set(0, -0.84, 0);
chibiRoot.add(groundPivot);

// Hips Bone (above ground pivot -> boots sit at y=0 in groundPivot space!)
const hipsBone = new THREE.Group();
hipsBone.position.set(0, 0.44, 0);
groundPivot.add(hipsBone);

// Legs (children of hipsBone, hip tops tucked cleanly behind hoodie hem!)
const legW = 76 * PX, legH = legW * (545 / 276);
const legLBone = new THREE.Group();
legLBone.position.set(-42 * PX, -24 * PX, 0);
const meshLegL = new THREE.Mesh(makePivotedGeo(legW, legH, 0.52, 0.14), makeSpriteMat('/rig_parts/part_leg_l.png'));
meshLegL.renderOrder = 2;
legLBone.add(meshLegL);
hipsBone.add(legLBone);

const legRBone = new THREE.Group();
legRBone.position.set(42 * PX, -24 * PX, 0);
const meshLegR = new THREE.Mesh(makePivotedGeo(legW, legH, 0.48, 0.14), makeSpriteMat('/rig_parts/part_leg_r.png'));
meshLegR.renderOrder = 2;
legRBone.add(meshLegR);
hipsBone.add(legRBone);

// Torso Bone (child of hipsBone!)
const torsoW = 166 * PX, torsoH = torsoW * (715 / 536);
const torsoBone = new THREE.Group();
torsoBone.position.set(0, 52 * PX, 0);
const meshTorso = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50), makeSpriteMat('/rig_parts/part_torso.png'));
meshTorso.renderOrder = 4;
torsoBone.add(meshTorso);
// Front Hood Collar Lip + Drawstrings (renderOrder = 6 -> sits cleanly IN FRONT of the bottom of the skin neck peg!)
const meshCollarFront = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50), makeSpriteMat('/rig_parts/part_collar_front.png'));
meshCollarFront.renderOrder = 6;
torsoBone.add(meshCollarFront);
hipsBone.add(torsoBone);

// Arms (children of torsoBone at exact shoulder sockets -> rounded shoulder balls tucked behind hoodie shoulders!)
const armW = 118 * PX, armH = armW * (471 / 480);
const armLBone = new THREE.Group();
armLBone.position.set(-68 * PX, 50 * PX, 0);
const meshArmL = new THREE.Mesh(makePivotedGeo(armW, armH, 0.82, 0.18), makeSpriteMat('/rig_parts/part_arm_l.png'));
meshArmL.renderOrder = 3;
armLBone.add(meshArmL);
torsoBone.add(armLBone);

const armRBone = new THREE.Group();
armRBone.position.set(68 * PX, 50 * PX, 0);
const meshArmR = new THREE.Mesh(makePivotedGeo(armW, armH, 0.18, 0.18), makeSpriteMat('/rig_parts/part_arm_r.png'));
meshArmR.renderOrder = 3;
armRBone.add(meshArmR);
torsoBone.add(armRBone);

// Head Bone (child of torsoBone at exact neck pivot inside open purple hood bowl!)
const headW = 236 * PX, headH = headW * (656 / 573);
const headBone = new THREE.Group();
headBone.position.set(0, 80 * PX, 0);
const meshHead = new THREE.Mesh(makePivotedGeo(headW, headH, 0.50, 0.88), matHead);
meshHead.renderOrder = 5;
headBone.add(meshHead);
torsoBone.add(headBone);

// Standalone Top Ahoge Bone (child of headBone at skull crown -> NEVER detaches!)
const ahogeW = 54 * PX, ahogeH = ahogeW * (174 / 153);
const ahogeBone = new THREE.Group();
ahogeBone.position.set(-2 * PX, 230 * PX, 0);
const meshAhoge = new THREE.Mesh(makePivotedGeo(ahogeW, ahogeH, 0.45, 0.88), makeSpriteMat('/rig_parts/part_ahoge.png'));
meshAhoge.renderOrder = 7;
ahogeBone.add(meshAhoge);
headBone.add(ahogeBone);

// Giant Bendable Left & Right Twin-Tails (children of headBone at exact ribbon temples -> ZERO detachment ever!)
const tailW = 172 * PX, tailH = tailW * (1027 / 427);
const matTailL = makeBendableTailMat('/rig_parts/part_tail_l.png', -1.0);
const matTailR = makeBendableTailMat('/rig_parts/part_tail_r.png', 1.0);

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

const hitTargets = [meshHead, meshTorso, meshArmL, meshArmR, meshLegL, meshLegR];

// Cute Floating Lavender Star Sparkles for Headpat / Hop / Wave!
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
sparkles.renderOrder = 8;
scene.add(sparkles);

function burstSparkles(cx, cy) {
  for (let i = 0; i < SPARK_N; i++) {
    const ang = (i / SPARK_N) * Math.PI * 2 + Math.random() * 0.4;
    const spd = 0.45 + Math.random() * 0.55;
    spState[i] = { x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd + 0.35, life: 0.75 + Math.random() * 0.35 };
  }
}

// 3. Expressions, Moods & Damped Springs
const EXPR_OPEN = { relaxed: [1, 1], wink_l: [1, 0], wink_r: [0, 1], happy: [0, 0] };
let targetExpr = 'relaxed';
let exprBlend = 1.0;
let activeMode = 'idle';
let bounceScale = 1.0;
let parallaxScale = 1.0;
let blushTarget = 0.0;
let revertTimer = 0;

function setExpression(name, tempSec = 0) {
  if (!headTextures[name]) return;
  if (name !== targetExpr) {
    matHead.uniforms.uExprA.value = headTextures[targetExpr];
    matHead.uniforms.uEyeMaskA.value.set(...EXPR_OPEN[targetExpr]);
    matHead.uniforms.uExprB.value = headTextures[name];
    matHead.uniforms.uEyeMaskB.value.set(...EXPR_OPEN[name]);
    targetExpr = name;
    exprBlend = 0.0;
  }
  revertTimer = tempSec;
  document.querySelectorAll('[data-expr]').forEach((b) => b.classList.toggle('active', b.dataset.expr === name));
}

function setMode(mode) {
  activeMode = mode;
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  if (mode === 'wave') {
    setExpression('wink_l', 0);
    blushTarget = 0.65;
    squishSpring.impulse(0.6);
    ahogeSpring.impulse(4.0);
  } else if (mode === 'hop') {
    setExpression('happy', 0);
    blushTarget = 0.85;
    burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.65);
  } else {
    setExpression('relaxed', 0);
    blushTarget = 0.0;
  }
}

const headTiltSpring = new Spring1D(85, 9.5);
const squishSpring = new Spring1D(165, 10.5);
const headSquishSpring = new Spring1D(175, 10.0);
const tailLSpring = new Spring1D(46, 5.5);
const tailRSpring = new Spring1D(48, 5.7);
const ahogeSpring = new Spring1D(175, 6.2);
const posXSpring = new Spring1D(75, 9.0);
const posYSpring = new Spring1D(110, 9.5);

function triggerHeadpat() {
  setExpression('happy', 2.2);
  blushTarget = 1.0;
  headSquishSpring.impulse(2.6 * bounceScale);
  squishSpring.impulse(1.3 * bounceScale);
  ahogeSpring.impulse(6.0 * bounceScale);
  tailLSpring.impulse(-0.32 * bounceScale);
  tailRSpring.impulse(0.32 * bounceScale);
  headTiltSpring.impulse((Math.random() < 0.5 ? 1 : -1) * 0.40);
  burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.68);
}

// 4. Pointer Gaze, Click Reactions & Pick-Up / Dangle!
const mouseRaw = new THREE.Vector2(0, 0);
const mouseSmooth = new THREE.Vector2(0, 0);
const mousePrev = new THREE.Vector2(0, 0);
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
      blushTarget = 0.75;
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
    tailLSpring.impulse(-0.35 * bounceScale);
    tailRSpring.impulse(0.35 * bounceScale);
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
    blushTarget = 0.85;
    headTiltSpring.impulse(localX < 0 ? 0.42 : -0.42);
    ahogeSpring.impulse(3.8 * bounceScale);
    burstSparkles(hits[0].point.x, hits[0].point.y + 0.1);
  } else {
    posYSpring.impulse(3.2 * bounceScale);
    squishSpring.impulse(-1.4 * bounceScale);
    tailLSpring.impulse(-0.32 * bounceScale);
    tailRSpring.impulse(0.32 * bounceScale);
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

window.__chibiDebug = {
  gpuRenderer,
  setMode,
  setExpression,
  setCameraPreset,
  triggerHeadpat,
  setMouse: (x, y) => { mouseRaw.set(x, y); mouseSmooth.set(x, y); },
  setPickedUp: (on, x = 0.0, y = 0.28) => {
    pickedUp = on;
    posXSpring.target = on ? x : 0;
    posYSpring.target = on ? y : 0;
    if (on) { posXSpring.value = x; posYSpring.value = y; setExpression('wink_r', 0); }
  },
  getStats: () => ({ gpuRenderer, fps: Math.round(smoothedFps), mode: activeMode, expr: targetExpr, pickedUp }),
};

// 5. 60 FPS True Hierarchical Bone-Rig Animation Loop
const clock = new THREE.Clock();
let smoothedFps = 60;
let frameCount = 0;
let timeAcc = 0;
let nextBlinkAt = 2.5;
let blinkProgress = -1;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (dt > 0) smoothedFps = smoothedFps * 0.92 + (1 / dt) * 0.08;
  frameCount++;
  timeAcc += dt;
  const t = timeAcc;

  // Camera smoothing
  const cLerp = Math.min(1, dt * 7.5);
  camState.x += (camState.tx - camState.x) * cLerp;
  camState.y += (camState.ty - camState.y) * cLerp;
  camState.z += (camState.tz - camState.z) * cLerp;
  camera.position.set(camState.x, camState.y, camState.z);
  camera.lookAt(camState.x, camState.y, 0);

  // Cursor gaze & velocity spring impulses
  mousePrev.copy(mouseSmooth);
  mouseSmooth.lerp(mouseRaw, Math.min(1, dt * 8.0));
  const mvx = (mouseSmooth.x - mousePrev.x) / Math.max(dt, 0.008);
  matHead.uniforms.uEyeGaze.value.set(
    THREE.MathUtils.clamp(mouseSmooth.x * 0.95, -1, 1),
    THREE.MathUtils.clamp(mouseSmooth.y * 0.85, -1, 1)
  );
  tailLSpring.impulse(-mvx * 0.025 * bounceScale);
  tailRSpring.impulse(-mvx * 0.027 * bounceScale);
  ahogeSpring.impulse(-mvx * 0.24 * bounceScale);

  // Position springs (Pick-Up / Drop)
  const rx = posXSpring.step(dt);
  const ry = Math.max(0, posYSpring.step(dt));
  const rvx = (rx - prevRootX) / Math.max(dt, 0.008);
  const rvy = (ry - prevRootY) / Math.max(dt, 0.008);
  prevRootX = rx; prevRootY = ry;

  // Compute bone rotations cleanly in true bone space!
  let hopY = 0;
  let armLRot = Math.sin(t * 2.2) * 0.07;
  let armRRot = -Math.sin(t * 2.2) * 0.07;
  let legLRot = 0;
  let legRRot = 0;
  let modeTilt = 0;
  let torsoRot = Math.sin(t * 1.25) * 0.022;

  if (pickedUp) {
    legLRot = -0.14 + Math.sin(t * 12.0) * 0.16;
    legRRot = 0.14 - Math.sin(t * 12.0) * 0.16;
    armLRot = -0.32 + Math.sin(t * 10.5) * 0.22;
    armRRot = 0.32 - Math.sin(t * 10.5) * 0.22;
    torsoRot = THREE.MathUtils.clamp(-rvx * 0.07, -0.18, 0.18);
    modeTilt = THREE.MathUtils.clamp(-rvx * 0.08, -0.18, 0.18);
    tailLSpring.impulse((-rvx * 0.045 + rvy * 0.014) * bounceScale);
    tailRSpring.impulse((-rvx * 0.045 - rvy * 0.014) * bounceScale);
  } else if (activeMode === 'hop') {
    const ph = (t * 2.6) % 1.0;
    hopY = Math.sin(ph * Math.PI) * 0.22 * bounceScale;
    squishSpring.target = ph < 0.16 ? 0.26 * bounceScale : -0.13 * bounceScale * Math.sin(ph * Math.PI);
    armLRot = -0.22 - Math.sin(ph * Math.PI) * 0.72;
    armRRot = 0.22 + Math.sin(ph * Math.PI) * 0.72;
    legLRot = -0.10 - Math.sin(ph * Math.PI) * 0.14;
    legRRot = 0.10 + Math.sin(ph * Math.PI) * 0.14;
    modeTilt = Math.sin(t * 2.6 * Math.PI) * 0.08;
  } else if (activeMode === 'wave') {
    squishSpring.target = Math.sin(t * 3.8) * 0.04;
    // Viewer's right arm lifts high & waves smoothly around its rounded shoulder ball -> ZERO cut!
    armRRot = 1.12 + Math.sin(t * 8.5) * 0.30;
    armLRot = 0.08 + Math.sin(t * 2.4) * 0.06;
    legRRot = Math.max(0, Math.sin(t * 4.2)) * 0.07;
    modeTilt = 0.09 + Math.sin(t * 4.25) * 0.035;
  } else {
    squishSpring.target = Math.sin(t * 2.5) * 0.042 * bounceScale;
    modeTilt = Math.sin(t * 1.25) * 0.032;
  }

  // Apply root position & dynamic floor shadow
  chibiRoot.position.set(rx, ry + hopY, 0);
  const lift = ry + hopY;
  shadowMesh.position.x = rx;
  const shScale = Math.max(0.45, 1.0 - lift * 0.42);
  shadowMesh.scale.set(shScale, shScale, 1);

  // Step all springs
  const sq = squishSpring.step(dt);
  const hSq = headSquishSpring.step(dt);
  headTiltSpring.target = -mouseSmooth.x * 0.095 + modeTilt;
  const hTilt = headTiltSpring.step(dt);
  const tL = tailLSpring.step(dt);
  const tR = tailRSpring.step(dt);
  const ah = ahogeSpring.step(dt);
  const breath = Math.sin(t * 2.5) * 0.015;

  // Apply TRUE HIERARCHICAL TRANSFORMS (children inherit parent transforms seamlessly!)
  groundPivot.scale.set(1.0 + sq * 0.09, 1.0 - sq * 0.08, 1.0);
  torsoBone.rotation.z = torsoRot;
  torsoBone.scale.set(1.0 + breath * 0.8, 1.0 + breath * 1.1, 1.0);

  const lLerp = Math.min(1, dt * 14.0);
  armLBone.rotation.z += (armLRot - armLBone.rotation.z) * lLerp;
  armRBone.rotation.z += (armRRot - armRBone.rotation.z) * lLerp;
  legLBone.rotation.z += (legLRot - legLBone.rotation.z) * lLerp;
  legRBone.rotation.z += (legRRot - legRBone.rotation.z) * lLerp;

  // Head Bone + subtle 2.5D parallax offset (ahoge + twin-tail roots follow automatically!)
  headBone.position.set(
    mouseSmooth.x * 0.034 * parallaxScale,
    80 * PX + mouseSmooth.y * 0.024 * parallaxScale,
    0
  );
  headBone.rotation.z = hTilt;
  headBone.scale.set(1.0 + hSq * 0.11, 1.0 - hSq * 0.10, 1.0);

  // Ahoge bounce
  ahogeBone.rotation.z = ah * 0.30 + Math.sin(t * 3.1) * 0.05;

  // Bendable Twin-Tails (roots stay locked to headBone; bodies sway & bend with spring inertia!)
  tailLBone.rotation.z = -hTilt * 0.25 + tL * 0.25;
  tailRBone.rotation.z = -hTilt * 0.25 + tR * 0.25;
  matTailL.uniforms.uTime.value = t;
  matTailL.uniforms.uSway.value = tL;
  matTailL.uniforms.uParallaxX.value = mouseSmooth.x * parallaxScale;
  matTailL.uniforms.uParallaxY.value = mouseSmooth.y * parallaxScale;

  matTailR.uniforms.uTime.value = t;
  matTailR.uniforms.uSway.value = tR;
  matTailR.uniforms.uParallaxX.value = mouseSmooth.x * parallaxScale;
  matTailR.uniforms.uParallaxY.value = mouseSmooth.y * parallaxScale;

  // Expression blending & auto-blink
  if (exprBlend < 1.0) {
    exprBlend = Math.min(1.0, exprBlend + dt * 9.5);
    matHead.uniforms.uExprMix.value = exprBlend;
  }
  if (revertTimer > 0) {
    revertTimer -= dt;
    if (revertTimer <= 0 && !pickedUp && activeMode === 'idle') {
      setExpression('relaxed', 0);
      blushTarget = 0.0;
    }
  }
  matHead.uniforms.uBlush.value += (blushTarget - matHead.uniforms.uBlush.value) * Math.min(1, dt * 5.0);

  if (blinkProgress < 0 && t >= nextBlinkAt) blinkProgress = 0;
  if (blinkProgress >= 0) {
    blinkProgress += dt / 0.145;
    if (blinkProgress >= 1.0) {
      blinkProgress = -1;
      matHead.uniforms.uBlink.value = 0;
      nextBlinkAt = t + (Math.random() < 0.22 ? 0.22 : 2.5 + Math.random() * 2.2);
    } else {
      matHead.uniforms.uBlink.value = Math.sin(blinkProgress * Math.PI);
    }
  }

  // Update sparkles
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
    gpuStatsEl.textContent = `${Math.round(smoothedFps)} FPS | Bone-Rigged Chibi | ${gpuRenderer.slice(0, 20)}`;
  }
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
