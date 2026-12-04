import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';

const canvas = document.getElementById('stage');
const gpuStatsEl = document.getElementById('gpu-stats');
const sunSlider = document.getElementById('sun-slider');
const sunValEl = document.getElementById('sun-val');

// 1. WebGL2 Renderer (Antialiased, sRGB, crisp anime cel clarity)
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const gl = renderer.getContext();
const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
const gpuRenderer = dbgInfo ? gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) : 'Unknown WebGL2';

// 2. Clean Light Architectural Gallery Cyclorama
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xefedf5);
scene.fog = new THREE.Fog(0xefedf5, 6.5, 16.0);

const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.05, 50);
camera.position.set(0.0, 1.02, 3.45);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.0, 0.88, 0.0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.55;
controls.maxDistance = 5.2;
controls.maxPolarAngle = Math.PI * 0.52;
controls.update();

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(6.0, 64),
  new THREE.MeshStandardMaterial({ color: 0xe8e5f0, roughness: 0.92, metalness: 0.0 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const plinth = new THREE.Mesh(
  new THREE.CylinderGeometry(0.68, 0.72, 0.022, 64),
  new THREE.MeshStandardMaterial({ color: 0xf7f6fb, roughness: 0.72, metalness: 0.04 })
);
plinth.position.y = -0.011;
plinth.receiveShadow = true;
scene.add(plinth);

const plinthRing = new THREE.Mesh(
  new THREE.RingGeometry(0.66, 0.685, 64),
  new THREE.MeshBasicMaterial({ color: 0x9b74e8, side: THREE.DoubleSide })
);
plinthRing.rotation.x = -Math.PI / 2;
plinthRing.position.y = 0.001;
scene.add(plinthRing);

// 3. Studio Lights + Shared Uniforms for 16-bit Face SDF & Hair Angel-Ring
const sunLight = new THREE.DirectionalLight(0xfffaf6, 1.55);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 10.0;
sunLight.shadow.camera.left = -1.6;
sunLight.shadow.camera.right = 1.6;
sunLight.shadow.camera.top = 2.2;
sunLight.shadow.camera.bottom = -0.2;
sunLight.shadow.bias = -0.0003;
sunLight.shadow.normalBias = 0.025;
scene.add(sunLight);

const hemiLight = new THREE.HemisphereLight(0xf6f3ff, 0xd8cee6, 0.95);
scene.add(hemiLight);

const rimLight = new THREE.DirectionalLight(0xdcc8ff, 0.55);
rimLight.position.set(0.0, 2.2, -2.5);
scene.add(rimLight);

const sharedUniforms = {
  uSunDir: { value: new THREE.Vector3(0.4, 0.3, 0.86).normalize() },
  uHeadForward: { value: new THREE.Vector3(0, 0, 1) },
  uHeadRight: { value: new THREE.Vector3(1, 0, 0) },
  uFaceSDF: { value: null },
  uHairShift: { value: null },
};

function updateSunAzimuth(deg) {
  const rad = THREE.MathUtils.degToRad(deg);
  const sx = Math.sin(rad);
  const sz = Math.cos(rad);
  sunLight.position.set(sx * 3.0, 2.2, sz * 3.0);
  sharedUniforms.uSunDir.value.set(sx, 0.28, sz).normalize();
  sunValEl.textContent = `${Math.round(deg)}°`;
}
updateSunAzimuth(25);

const texLoader = new THREE.TextureLoader();
const faceSdfTex = texLoader.load('/textures/Face_SDF_16bit.png');
faceSdfTex.flipY = false;
faceSdfTex.colorSpace = THREE.NoColorSpace;
faceSdfTex.wrapS = THREE.ClampToEdgeWrapping;
faceSdfTex.wrapT = THREE.ClampToEdgeWrapping;
sharedUniforms.uFaceSDF.value = faceSdfTex;

const hairShiftTex = texLoader.load('/textures/Hair_Shift.png');
hairShiftTex.flipY = false;
hairShiftTex.colorSpace = THREE.NoColorSpace;
hairShiftTex.wrapS = THREE.RepeatWrapping;
hairShiftTex.wrapT = THREE.RepeatWrapping;
sharedUniforms.uHairShift.value = hairShiftTex;

// 4. Load Yulya_Unit7.vrm via @pixiv/three-vrm + Standalone Clips
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

let currentVrm = null;
let mixer = null;
const clips = {};
let activeAction = null;
let activeAnimName = 'idle';
let jacketOn = true;
let targetExpr = 'relaxed';
const exprNames = ['neutral', 'relaxed', 'winkLeft', 'winkRight', 'happy', 'surprised'];
const exprValues = Object.fromEntries(exprNames.map((n) => [n, n === 'relaxed' ? 1 : 0]));

let jacketNodes = [];
let armStrapNodes = [];
let headBone = null;
let neckBone = null;
let spineBone = null;

// Rest-frame inverse quaternion so Head Forward/Right ALWAYS start at exact (0,0,1)/(1,0,0) regardless of raw bone roll!
const headRestWorldQuatInv = new THREE.Quaternion();
let headRestCaptured = false;

// World-space cursor gaze target for VRM 1.0 LookAt + damped Eye -> Head -> Neck -> Spine lead-and-follow
const gazeTargetObj = new THREE.Object3D();
gazeTargetObj.position.set(0, 1.52, 2.2);
scene.add(gazeTargetObj);
let gazeYaw = 0;
let gazePitch = 0;

// Upgrade Mat_Face (16-bit Face SDF) and Mat_Hair (View-Space Anisotropic Angel-Ring) — skip outline passes!
function upgradeYulyaMaterials(vrmScene) {
  vrmScene.traverse((obj) => {
    if (!obj.isMesh) return;
    // Cast clean shadow onto studio floor/plinth, disable self-shadowing on cel meshes (eliminates 100% of zebra acne!)
    obj.castShadow = true;
    obj.receiveShadow = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((mat) => {
      if (!mat || mat.isOutline) return;
      if (mat.name === 'Mat_Face') {
        const origCompile = mat.onBeforeCompile;
        mat.onBeforeCompile = (shader, r) => {
          if (origCompile) origCompile(shader, r);
          shader.uniforms.uSunDir = sharedUniforms.uSunDir;
          shader.uniforms.uHeadForward = sharedUniforms.uHeadForward;
          shader.uniforms.uHeadRight = sharedUniforms.uHeadRight;
          shader.uniforms.uFaceSDF = sharedUniforms.uFaceSDF;
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
              uniform vec3 uSunDir;
              uniform vec3 uHeadForward;
              uniform vec3 uHeadRight;
              uniform sampler2D uFaceSDF;`
            )
            .replace(
              '#include <tonemapping_fragment>',
              `
              #ifdef USE_MAP
                vec2 fUv = vUv;
                vec4 sdfSample = texture2D(uFaceSDF, fUv);
                vec2 lXZ = normalize(uSunDir.xz + vec2(1e-5, 0.0));
                vec2 fXZ = normalize(uHeadForward.xz + vec2(1e-5, 0.0));
                vec2 rXZ = normalize(uHeadRight.xz + vec2(1e-5, 0.0));
                float fDot = dot(lXZ, fXZ);
                float rDot = dot(lXZ, rXZ);
                float sdfVal = (rDot >= 0.0) ? sdfSample.g : sdfSample.r;
                float thresh = 0.5 - 0.5 * fDot;
                float diff = sdfVal - thresh;
                float lit = smoothstep(-0.032, 0.032, diff);
                float faceMask = sdfSample.b;
                float sss = smoothstep(0.065, 0.0, abs(diff)) * 0.18 * faceMask;
                vec3 baseC = texture2D(map, fUv).rgb;
                vec3 shC = baseC * vec3(0.80, 0.63, 0.69);
                vec3 celFace = mix(shC, baseC, mix(1.0, lit, faceMask));
                celFace = mix(celFace, baseC * vec3(0.95, 0.45, 0.48), sss);
                gl_FragColor.rgb = mix(gl_FragColor.rgb, celFace, 0.94 * faceMask);
              #endif
              #include <tonemapping_fragment>`
            );
        };
        mat.needsUpdate = true;
      } else if (mat.name === 'Mat_Hair') {
        const origCompile = mat.onBeforeCompile;
        mat.onBeforeCompile = (shader, r) => {
          if (origCompile) origCompile(shader, r);
          shader.uniforms.uHairShift = sharedUniforms.uHairShift;
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
              uniform sampler2D uHairShift;`
            )
            .replace(
              '#include <tonemapping_fragment>',
              `
              #ifdef USE_MAP
                float shf = (texture2D(uHairShift, vUv * vec2(2.0, 1.0)).r - 0.5) * 0.22;
                vec3 vn = normalize(vNormal);
                float angelBand = smoothstep(0.11, 0.015, abs((vn.y + shf) - 0.38)) * smoothstep(0.15, 0.55, vn.z);
                gl_FragColor.rgb += vec3(0.28, 0.22, 0.38) * angelBand;
              #endif
              #include <tonemapping_fragment>`
            );
        };
        mat.needsUpdate = true;
      }
    });
  });
}

function setJacketMode(on) {
  jacketOn = on;
  jacketNodes.forEach((n) => { n.visible = on; });
  armStrapNodes.forEach((n) => { n.visible = !on; });
  document.getElementById('btn-jacket-on').classList.toggle('active', on);
  document.getElementById('btn-jacket-off').classList.toggle('active', !on);
}

function setExpression(name) {
  targetExpr = name;
  document.querySelectorAll('[data-expr]').forEach((b) => b.classList.toggle('active', b.dataset.expr === name));
}

function playAnimation(name) {
  if (!mixer || !clips[name]) return;
  activeAnimName = name;
  document.querySelectorAll('[data-anim]').forEach((b) => b.classList.toggle('active', b.dataset.anim === name));
  const next = mixer.clipAction(clips[name]);
  next.reset();
  if (name === 'wave') {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = false;
    setExpression('winkLeft');
  } else {
    next.setLoop(THREE.LoopRepeat, Infinity);
  }
  if (activeAction && activeAction !== next) {
    activeAction.crossFadeTo(next, 0.32, false);
  }
  next.play();
  activeAction = next;
}

function setCameraPreset(preset) {
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === preset));
  if (preset === 'full') {
    camera.position.set(0.0, 1.02, 3.45);
    controls.target.set(0.0, 0.88, 0.0);
  } else if (preset === 'face') {
    camera.position.set(0.0, 1.54, 0.82);
    controls.target.set(0.0, 1.51, 0.0);
  } else if (preset === 'back') {
    camera.position.set(0.0, 1.04, -3.45);
    controls.target.set(0.0, 0.88, 0.0);
  }
  controls.update();
}

async function loadClips(vrm) {
  const boneNames = new Set();
  vrm.scene.traverse((o) => { if (o.isBone || o.name) boneNames.add(o.name); });

  for (const cname of ['idle', 'walk', 'wave']) {
    try {
      const gltf = await loader.loadAsync(`/clips/${cname}.glb`);
      if (gltf.animations && gltf.animations.length > 0) {
        const srcClip = gltf.animations.find((a) => a.name.toLowerCase().includes(cname)) || gltf.animations[0];
        const validTracks = srcClip.tracks.filter((tr) => {
          const [nodeName, prop] = tr.name.split('.');
          if (!boneNames.has(nodeName)) return false;
          if (prop === 'position' && !nodeName.includes('Hips')) return false;
          return true;
        });
        clips[cname] = new THREE.AnimationClip(cname, srcClip.duration, validTracks);
      }
    } catch (e) {
      console.warn(`Clip ${cname} load warning:`, e);
    }
  }
}

// Pointer gaze tracking (World-to-Local Eye -> Head -> Neck -> Spine)
const pointerNDC = new THREE.Vector2(0, 0);
window.addEventListener('pointermove', (e) => {
  pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
});

const raycaster = new THREE.Raycaster();
let downPos = { x: 0, y: 0 };
renderer.domElement.addEventListener('pointerdown', (e) => { downPos = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!currentVrm) return;
  if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
  const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObject(currentVrm.scene, true);
  if (hits.length > 0) {
    playAnimation('wave');
  }
});

document.getElementById('btn-jacket-on').onclick = () => setJacketMode(true);
document.getElementById('btn-jacket-off').onclick = () => setJacketMode(false);
document.querySelectorAll('[data-anim]').forEach((b) => { b.onclick = () => playAnimation(b.dataset.anim); });
document.querySelectorAll('[data-expr]').forEach((b) => { b.onclick = () => setExpression(b.dataset.expr); });
document.querySelectorAll('[data-cam]').forEach((b) => { b.onclick = () => setCameraPreset(b.dataset.cam); });
sunSlider.addEventListener('input', (e) => updateSunAzimuth(parseFloat(e.target.value)));

// Helper: measure actual rendered left vs right cheek luminance directly from WebGL2 framebuffer (fail-closed Face SDF proof!)
function measureFaceSDFSplit() {
  renderer.render(scene, camera);
  const w = renderer.domElement.width;
  const h = renderer.domElement.height;
  const readAvgLuma = (nx, ny) => {
    const px = Math.floor(nx * w);
    const py = Math.floor((1.0 - ny) * h);
    const buf = new Uint8Array(9 * 9 * 4);
    gl.readPixels(Math.max(0, px - 4), Math.max(0, py - 4), 9, 9, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i += 4) {
      sum += 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
    }
    return sum / (buf.length / 4);
  };
  const leftCheek = readAvgLuma(0.465, 0.56);
  const rightCheek = readAvgLuma(0.555, 0.56);
  const absDelta = Math.abs(leftCheek - rightCheek);
  return {
    leftCheekLuma: Math.round(leftCheek * 10) / 10,
    rightCheekLuma: Math.round(rightCheek * 10) / 10,
    absDelta: Math.round(absDelta * 10) / 10,
    sdfVisiblyActive: absDelta >= 12.0,
    headForward: sharedUniforms.uHeadForward.value.toArray().map((v) => Math.round(v * 1000) / 1000),
    headRight: sharedUniforms.uHeadRight.value.toArray().map((v) => Math.round(v * 1000) / 1000),
  };
}

loader.load('/Yulya_Unit7.vrm', async (gltf) => {
  const vrm = gltf.userData.vrm;
  currentVrm = vrm;
  scene.add(vrm.scene);
  upgradeYulyaMaterials(vrm.scene);

  jacketNodes = [];
  armStrapNodes = [];
  vrm.scene.traverse((o) => {
    if (o.name.includes('Outfit_Jacket_Unit7')) jacketNodes.push(o);
    if (o.name.includes('Outfit_ArmStraps_R')) armStrapNodes.push(o);
  });

  if (vrm.humanoid) {
    vrm.humanoid.autoUpdateHumanBones = false;
  }
  headBone = vrm.humanoid?.getRawBoneNode('head');
  neckBone = vrm.humanoid?.getRawBoneNode('neck');
  spineBone = vrm.humanoid?.getRawBoneNode('spine');

  // Capture exact T-Pose rest world quaternion inverse for Head so Face SDF forward=(0,0,1), right=(1,0,0)!
  vrm.scene.updateMatrixWorld(true);
  if (headBone) {
    headBone.getWorldQuaternion(headRestWorldQuatInv).invert();
    headRestCaptured = true;
  }
  if (vrm.lookAt) {
    vrm.lookAt.target = gazeTargetObj;
  }

  setJacketMode(true);
  setExpression('relaxed');

  mixer = new THREE.AnimationMixer(vrm.scene);
  mixer.addEventListener('finished', () => {
    if (activeAnimName === 'wave') {
      playAnimation('idle');
      setExpression('relaxed');
    }
  });
  await loadClips(vrm);
  playAnimation('idle');

  window.__yulyaDebug = {
    gpuRenderer,
    loaded: true,
    setJacketMode,
    setExpression,
    playAnimation,
    setCameraPreset,
    updateSunAzimuth,
    measureFaceSDFSplit,
    getStats: () => ({
      gpuRenderer,
      jacketOn,
      jacketCount: jacketNodes.length,
      jacketVisible: jacketNodes.every((n) => n.visible),
      armStrapCount: armStrapNodes.length,
      armStrapsVisible: armStrapNodes.every((n) => n.visible),
      activeAnimName,
      targetExpr,
      springBones: vrm.springBoneManager?.joints?.size ?? 0,
      colliderGroups: vrm.springBoneManager?.colliderGroups?.length ?? 0,
      fps: Math.round(smoothedFps),
    }),
  };
  gpuStatsEl.textContent = `Ready · ${gpuRenderer.slice(0, 38)}`;
}, undefined, (err) => {
  console.error('VRM load error:', err);
  gpuStatsEl.textContent = 'Load failed (see console)';
});

// Zero-allocation animation, gaze, Face-SDF & SpringBone update loop
const clock = new THREE.Clock();
const tmpQuat = new THREE.Quaternion();
const tmpDeltaQuat = new THREE.Quaternion();
const tmpFwd = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpGazeWorld = new THREE.Vector3();
const tmpParentInv = new THREE.Quaternion();
const tmpWorldAxisY = new THREE.Vector3(0, 1, 0);
const tmpWorldAxisX = new THREE.Vector3(1, 0, 0);
const tmpLocalAxis = new THREE.Vector3();
const tmpRotYaw = new THREE.Quaternion();
const tmpRotPitch = new THREE.Quaternion();

function applyWorldDeltaToBone(bone, yawRad, pitchRad) {
  if (!bone || !bone.parent) return;
  bone.parent.getWorldQuaternion(tmpParentInv).invert();
  tmpLocalAxis.copy(tmpWorldAxisY).applyQuaternion(tmpParentInv).normalize();
  tmpRotYaw.setFromAxisAngle(tmpLocalAxis, yawRad);
  tmpLocalAxis.copy(tmpWorldAxisX).applyQuaternion(tmpParentInv).normalize();
  tmpRotPitch.setFromAxisAngle(tmpLocalAxis, pitchRad);
  bone.quaternion.premultiply(tmpRotYaw).premultiply(tmpRotPitch);
}

let smoothedFps = 60;
let frameCount = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (dt > 0) smoothedFps = smoothedFps * 0.92 + (1 / dt) * 0.08;
  frameCount++;

  if (mixer) mixer.update(dt);

  if (currentVrm) {
    // 1. Smoothly blend active VRM 1.0 expression
    const em = currentVrm.expressionManager;
    if (em) {
      for (const n of exprNames) {
        const goal = (n === targetExpr) ? 1.0 : 0.0;
        exprValues[n] += (goal - exprValues[n]) * Math.min(1.0, dt * 9.0);
        em.setValue(n, exprValues[n]);
      }
    }

    // 2. World-to-Local damped human cursor gaze: Eye (LookAt) -> Head (55%) -> Neck (30%) -> Spine (15%)
    const targetYaw = THREE.MathUtils.clamp(pointerNDC.x * 0.34, -0.36, 0.36);
    const targetPitch = THREE.MathUtils.clamp(-pointerNDC.y * 0.20, -0.22, 0.22);
    const damp = Math.min(1.0, dt * 5.0);
    gazeYaw += (targetYaw - gazeYaw) * damp;
    gazePitch += (targetPitch - gazePitch) * damp;
    tmpGazeWorld.set(Math.sin(gazeYaw) * 2.2, 1.52 - Math.sin(gazePitch) * 1.4, Math.cos(gazeYaw) * 2.2);
    gazeTargetObj.position.copy(tmpGazeWorld);

    if (activeAnimName === 'idle') {
      currentVrm.scene.updateMatrixWorld(true);
      applyWorldDeltaToBone(spineBone, gazeYaw * 0.15, gazePitch * 0.12);
      applyWorldDeltaToBone(neckBone, gazeYaw * 0.30, gazePitch * 0.28);
      applyWorldDeltaToBone(headBone, gazeYaw * 0.55, gazePitch * 0.50);
    }

    // 3. Compute exact rest-corrected Head Forward & Right vectors for Genshin Face SDF!
    if (headBone && headRestCaptured) {
      currentVrm.scene.updateMatrixWorld(true);
      headBone.getWorldQuaternion(tmpQuat);
      tmpDeltaQuat.copy(tmpQuat).multiply(headRestWorldQuatInv);
      tmpFwd.set(0, 0, 1).applyQuaternion(tmpDeltaQuat).normalize();
      tmpRight.set(1, 0, 0).applyQuaternion(tmpDeltaQuat).normalize();
      sharedUniforms.uHeadForward.value.copy(tmpFwd);
      sharedUniforms.uHeadRight.value.copy(tmpRight);
    }

    currentVrm.update(dt);
  }

  controls.update();
  renderer.render(scene, camera);

  if (frameCount % 30 === 0 && currentVrm) {
    gpuStatsEl.textContent = `${Math.round(smoothedFps)} FPS · ${gpuRenderer.slice(0, 32)}`;
  }
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
