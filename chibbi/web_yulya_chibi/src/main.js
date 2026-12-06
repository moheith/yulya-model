/**
 * Chibi Yulya (Unit 7) — Live2D Full-Body Interactive Showcase & Hitbox Playground.
 *
 * Orchestrates:
 *  1. WebGL2 sRGB renderer, camera framing presets (`playground`, `full`, `close`, `eyes`)
 *  2. 15-layer hierarchical Live2D bone rig + 360° living turnaround views
 *  3. 14 interpolated anime expressions, auto-blink, and reactive comic FX
 *  4. Per-part body pull physics (`YulyaBodyPull`) & 2D platformer playground (`YulyaPlayground`)
 *  5. Pointer/keyboard/Inspector bindings and 60 FPS animation loop
 */
import * as THREE from 'three';
import { Spring1D, wrapAngle } from './springs.js';
import { createRigShaders, evalTorsoWarpOffset, makePivotedGeo } from './shaders.js';
import { EXPR_CFG, createExpressionState } from './expressions.js';
import { YulyaPlayground } from './playground.js';
import { YulyaBodyPull } from './bodyPull.js';
import { YulyaLipSync, VISEMES } from './lipsync.js';

// ---------------------------------------------------------------------------
// 1. DOM REFERENCES, WEBGL2 RENDERER & CAMERA FRAMING
// ---------------------------------------------------------------------------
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

const CAMERA_PRESETS = {
  playground: { x: 0.40, y: 0.22, z: 7.50 },
  full:       { x: 0.00, y: 0.04, z: 4.55 },
  close:      { x: 0.00, y: 0.34, z: 2.42 },
  eyes:       { x: 0.00, y: 0.41, z: 1.32 },
};

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, window.innerWidth / window.innerHeight, 0.1, 30);
const camState = { ...CAMERA_PRESETS.playground, tx: 0.40, ty: 0.22, tz: 7.50, preset: 'playground' };
let chibiScale = 0.66;
camera.position.set(camState.x, camState.y, camState.z);

function setCameraPreset(preset) {
  const p = CAMERA_PRESETS[preset];
  if (!p) return;
  camState.preset = preset;
  camState.tx = p.x;
  camState.ty = p.y;
  camState.tz = p.z;
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === preset));
  if (typeof playground !== 'undefined') {
    playground.setEnabled(playgroundWanted && preset === 'playground');
  }
}

const shaders = createRigShaders(renderer);
const {
  legWarpUniforms,
  torsoWarpUniforms,
  neckBridgeUniforms,
  headWarpUniforms,
  makeSpriteMat,
  makeLegWarpMat,
  makeArmWarpMat,
  makeTorsoWarpMat,
  makeNeckBridgeMat,
  makeFaceBaseMat,
  makeFrontBangsMat,
  makeLive2DEyeMat,
  makeCascadedTailMat,
  makeTurnViewWarpMat,
  makeTurnSideLegWarpMat,
  makeTurnSideArmWarpMat,
} = shaders;

// ---------------------------------------------------------------------------
// 2. HIERARCHICAL LIVE2D BONE RIG & 8-ANGLE 360° LIVING TURNAROUND
// ---------------------------------------------------------------------------
const PX = 0.003125;

/** Canonical back-to-front draw order across every body bone, garment, face & FX layer. */
const Z = {
  SHADOW:        0,  // Studio floor contact shadow beneath boots
  TAILS:         1,  // Giant twin-tails behind boots, legs, arms, torso & head
  LEG_BACK:      2,  // Far leg behind near leg during 3/4 walk
  LEG_FRONT:     3,  // Near leg (both tucked beneath hoodie hem)
  ARM_BACK:      4,  // Resting sleeves & far walking/waving sleeve behind hoodie
  WAVE_HAND:     5,  // Open palm inside waving sleeve cuff
  WAVE_CUFF:     6,  // Ribbed cuff overlapping waving wrist
  TORSO:         7,  // Main purple hoodie torso (overlaps thighs & back arms)
  NECK_BRIDGE:   8,  // Connected collarbone & upper neck bridge
  ARM_NEAR:      9,  // Near walking sleeve in front of torso, tucked UNDER hood collar
  COLLAR_FRONT: 10,  // Draped front hoodie collar overlapping neck & near shoulder cap
  ARM_FRONT:    11,  // Front-of-chest gesture sleeves (Shy 👉👈 & Thumbs Up 👍) over drawstrings, under chin
  FACE_BASE:    12,  // Bare head, jawline, cheek pinch/puff & expression blush shader
  EYES:         13,  // 5-layer eyes, squint, dizzy, sleepy lashes & heart irises
  EYE_OVERLAY:  14,  // Shimmering tear droplets & eyebrows
  MOUTH:        15,  // All 8 expressive mouths
  FRONT_BANGS:  16,  // Parallax lavender front bangs draping over brows & forehead
  AHOGE:        17,  // Bouncing crown ahoge
  FX:           18,  // Sweatdrop, pout puff, floating zZz, hearts, sparkles, music & anger vein
  SPARKLES:     19,  // Interactive burst star particles
  SPRINT_ARM_B:  3,
  SPRINT_LEG_B:  4,
  SPRINT_LEG_F:  5,
  SPRINT_BODY:   6,
  SPRINT_ARM_F:  7,
  TURN_BACK:     6,
  TURN_FRONT:    7,
};

// Canonical normalized face feature anchors (matches `part_face_base.png`)
const FEAT = {
  eye_l:  { cx: 0.307155, cy: 0.588415, w: 0.272251, h: 0.192073 },
  eye_r:  { cx: 0.694590, cy: 0.589939, w: 0.272251, h: 0.192073 },
  brow_l: { cx: 0.324607, cy: 0.503811, w: 0.178010, h: 0.044207 },
  brow_r: { cx: 0.675393, cy: 0.503811, w: 0.178010, h: 0.044207 },
  mouth:  { cx: 0.501745, cy: 0.723323, w: 0.176265, h: 0.108232 },
};

const chibiRoot = new THREE.Group();
scene.add(chibiRoot);

// Soft studio contact shadow beneath boots
const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = 256;
shadowCanvas.height = 128;
const sctx = shadowCanvas.getContext('2d');
const sGrad = sctx.createRadialGradient(128, 64, 14, 128, 64, 118);
sGrad.addColorStop(0, 'rgba(46, 34, 78, 0.24)');
sGrad.addColorStop(0.55, 'rgba(46, 34, 78, 0.09)');
sGrad.addColorStop(1, 'rgba(46, 34, 78, 0.0)');
sctx.fillStyle = sGrad;
sctx.fillRect(0, 0, 256, 128);
const shadowMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(1.12, 0.18),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthTest: false, depthWrite: false }),
);
shadowMesh.position.set(0, -0.84, 0);
shadowMesh.renderOrder = Z.SHADOW;
scene.add(shadowMesh);

// Ground pivot at boots sole (-0.84)
const groundPivot = new THREE.Group();
groundPivot.position.set(0, -0.84, 0);
chibiRoot.add(groundPivot);

// Hips bone
const HIPS_BASE_Y = 0.44;
const hipsBone = new THREE.Group();
hipsBone.position.set(0, HIPS_BASE_Y, 0);
groundPivot.add(hipsBone);

// Legs (canonical standing warp legs + 1:1 boot-matched 4-phase walk legs + sitting legs)
const legW = 76 * PX;
const legH = legW * (545 / 276);
const LEG_L_BASE = { x: -42 * PX, y: -24 * PX };
const LEG_R_BASE = { x:  42 * PX, y: -24 * PX };
const walkContactH = legH * 0.96, walkContactW = walkContactH * 0.4343;
const walkPassingH = legH * 0.89, walkPassingW = walkPassingH * 0.5448;
const walkPushH    = legH * 0.96, walkPushW    = walkPushH    * 0.4386;
const sitLegH      = legH * 0.95, sitLegW      = sitLegH      * (248 / 616);
const danceKickH   = legH * 0.72, danceKickW   = danceKickH   * 1.1765;

function buildLegAttachments(side) {
  const matContact = makeSpriteMat('/rig_parts/part_leg_walk_contact.png');
  const contactMesh = new THREE.Mesh(makePivotedGeo(walkContactW, walkContactH, 0.3454, 0.1113), matContact);
  contactMesh.renderOrder = Z.LEG_FRONT;
  contactMesh.visible = false;

  const matPassing = makeSpriteMat('/rig_parts/part_leg_walk_passing.png');
  const passingMesh = new THREE.Mesh(makePivotedGeo(walkPassingW, walkPassingH, 0.3726, 0.1118), matPassing);
  passingMesh.renderOrder = Z.LEG_FRONT;
  passingMesh.visible = false;

  const matPush = makeSpriteMat('/rig_parts/part_leg_walk_push.png');
  const pushMesh = new THREE.Mesh(makePivotedGeo(walkPushW, walkPushH, 0.3909, 0.1113), matPush);
  pushMesh.renderOrder = Z.LEG_FRONT;
  pushMesh.visible = false;

  const sitMesh = new THREE.Mesh(makePivotedGeo(sitLegW, sitLegH, 0.50, 0.15), makeSpriteMat(`/rig_parts/part_leg_sit_${side}.png`));
  sitMesh.renderOrder = Z.LEG_FRONT;
  sitMesh.visible = false;

  const kickPivU = side === 'l' ? 0.757 : 0.243;
  const danceKickMesh = new THREE.Mesh(
    makePivotedGeo(danceKickW, danceKickH, kickPivU, 0.135),
    makeSpriteMat(`/rig_parts/part_leg_dance_kick_${side}.png`),
  );
  danceKickMesh.renderOrder = Z.LEG_FRONT;
  danceKickMesh.visible = false;

  const setTint = (v) => {
    matContact.uniforms.uTint.value = v;
    matPassing.uniforms.uTint.value = v;
    matPush.uniforms.uTint.value = v;
  };
  return { contactMesh, passingMesh, pushMesh, sitMesh, danceKickMesh, setTint };
}

const matLegL = makeLegWarpMat('/rig_parts/part_leg_l.png', -1, legH);
const legLBone = new THREE.Group();
legLBone.position.set(LEG_L_BASE.x, LEG_L_BASE.y, 0);
const meshLegL = new THREE.Mesh(makePivotedGeo(legW, legH, 0.52, 0.14, 16, 28), matLegL);
meshLegL.renderOrder = Z.LEG_FRONT;
const walkLegL = buildLegAttachments('l');
legLBone.add(meshLegL, walkLegL.contactMesh, walkLegL.passingMesh, walkLegL.pushMesh, walkLegL.sitMesh, walkLegL.danceKickMesh);
hipsBone.add(legLBone);

const matLegR = makeLegWarpMat('/rig_parts/part_leg_r.png', 1, legH);
const legRBone = new THREE.Group();
legRBone.position.set(LEG_R_BASE.x, LEG_R_BASE.y, 0);
const meshLegR = new THREE.Mesh(makePivotedGeo(legW, legH, 0.48, 0.14, 16, 28), matLegR);
meshLegR.renderOrder = Z.LEG_FRONT;
const walkLegR = buildLegAttachments('r');
legRBone.add(meshLegR, walkLegR.contactMesh, walkLegR.passingMesh, walkLegR.pushMesh, walkLegR.sitMesh, walkLegR.danceKickMesh);
hipsBone.add(legRBone);

// Torso + connected neck/collarbone bridge + front collar
const torsoW = 166 * PX;
const torsoH = torsoW * (715 / 536);
const torsoBone = new THREE.Group();
torsoBone.position.set(0, 52 * PX, 0);

const meshTorso = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50, 24, 32), makeTorsoWarpMat('/rig_parts/part_torso.png'));
meshTorso.renderOrder = Z.TORSO;
const meshNeckBridge = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50, 24, 32), makeNeckBridgeMat('/rig_parts/part_neck_body_bridge.png'));
meshNeckBridge.renderOrder = Z.NECK_BRIDGE;
const meshCollarFront = new THREE.Mesh(makePivotedGeo(torsoW, torsoH, 0.50, 0.50, 24, 32), makeTorsoWarpMat('/rig_parts/part_collar_front.png'));
meshCollarFront.renderOrder = Z.COLLAR_FRONT;
torsoBone.add(meshTorso, meshNeckBridge, meshCollarFront);
hipsBone.add(torsoBone);

// Arms (resting dual-joint warp sleeves + curved walking sleeves + waving sleeve / open palm)
const armW = 118 * PX;
const armH = armW * (471 / 480);
const armLen = armW * 1.04;
const ARM_L_BASE = { x: -63 * PX, y: 52 * PX };
const ARM_R_BASE = { x:  63 * PX, y: 52 * PX };
const waveSlvW = 104 * PX, waveSlvH = waveSlvW * (494 / 525);
const waveHandW = 54 * PX, waveHandH = waveHandW * (407 / 372);
const fistHandW = 42 * PX, fistHandH = fistHandW / 0.9060;
const peaceHandW = 41 * PX, peaceHandH = peaceHandW / 0.6619;
const pointHandH = 62 * PX, pointHandW = pointHandH * 0.6548;
const catpawHandW = 50 * PX, catpawHandH = catpawHandW / 1.1351;
const flipoffHandH = 62 * PX, flipoffHandW = flipoffHandH * 0.7095;
const thumbsupHandW = 54 * PX, thumbsupHandH = thumbsupHandW / 0.9591;
const cheerArmW = 134 * PX, cheerArmH = cheerArmW / 1.2355;
const shyArmW = 104 * PX, shyArmH = shyArmW / 1.1963;

function buildWaveArmAttachment(sideSign) {
  const s = sideSign > 0 ? 'r' : 'l';
  const pivU = sideSign > 0 ? 0.20 : 0.80;
  const pivV = 0.24;
  const sockU = sideSign > 0 ? 0.851 : 0.149;
  const sockV = 0.348;

  const grp = new THREE.Group();
  grp.visible = false;

  const slvMesh = new THREE.Mesh(makePivotedGeo(waveSlvW, waveSlvH, pivU, pivV), makeSpriteMat(`/rig_parts/part_arm_${s}_wave.png`));
  slvMesh.renderOrder = Z.ARM_BACK;

  const handBone = new THREE.Group();
  handBone.position.set((sockU - pivU) * waveSlvW, (pivV - sockV) * waveSlvH, 0);
  const handMesh = new THREE.Mesh(makePivotedGeo(waveHandW, waveHandH, 0.50, 0.84), makeSpriteMat(`/rig_parts/part_hand_${s}_wave.png`));
  handMesh.renderOrder = Z.WAVE_HAND;
  const fistMesh = new THREE.Mesh(makePivotedGeo(fistHandW, fistHandH, 0.50, 0.88), makeSpriteMat(`/rig_parts/part_hand_${s}_fist.png`));
  fistMesh.renderOrder = Z.WAVE_HAND;
  fistMesh.visible = false;
  const peaceMesh = new THREE.Mesh(makePivotedGeo(peaceHandW, peaceHandH, sideSign > 0 ? 0.46 : 0.54, 0.88), makeSpriteMat(`/rig_parts/part_hand_${s}_peace.png`));
  peaceMesh.renderOrder = Z.WAVE_HAND;
  peaceMesh.visible = false;
  const pointMesh = new THREE.Mesh(makePivotedGeo(pointHandW, pointHandH, sideSign > 0 ? 0.42 : 0.58, 0.88), makeSpriteMat(`/rig_parts/part_hand_${s}_point.png`));
  pointMesh.renderOrder = Z.WAVE_HAND;
  pointMesh.visible = false;
  const catpawMesh = new THREE.Mesh(makePivotedGeo(catpawHandW, catpawHandH, sideSign > 0 ? 0.32 : 0.68, 0.86), makeSpriteMat(`/rig_parts/part_hand_${s}_catpaw.png`));
  catpawMesh.renderOrder = Z.WAVE_HAND;
  catpawMesh.visible = false;
  const flipoffMesh = new THREE.Mesh(makePivotedGeo(flipoffHandW, flipoffHandH, sideSign > 0 ? 0.46 : 0.54, 0.88), makeSpriteMat(`/rig_parts/part_hand_${s}_flipoff.png`));
  flipoffMesh.renderOrder = Z.WAVE_HAND;
  flipoffMesh.visible = false;
  const thumbsupMesh = new THREE.Mesh(makePivotedGeo(thumbsupHandW, thumbsupHandH, sideSign > 0 ? 0.42 : 0.58, 0.85), makeSpriteMat(`/rig_parts/part_hand_${s}_thumbsup.png`));
  thumbsupMesh.rotation.z = sideSign > 0 ? -0.24 : 0.24;
  thumbsupMesh.renderOrder = Z.WAVE_HAND;
  thumbsupMesh.visible = false;
  handBone.add(handMesh, fistMesh, peaceMesh, pointMesh, catpawMesh, flipoffMesh, thumbsupMesh);

  const cuffMesh = new THREE.Mesh(makePivotedGeo(waveSlvW, waveSlvH, pivU, pivV), makeSpriteMat(`/rig_parts/part_arm_${s}_wave_cuff.png`));
  cuffMesh.renderOrder = Z.WAVE_CUFF;

  grp.add(slvMesh, handBone, cuffMesh);
  const setHandPose = (pose) => {
    handMesh.visible     = pose === 'open';
    fistMesh.visible     = pose === 'fist';
    peaceMesh.visible    = pose === 'peace';
    pointMesh.visible    = pose === 'point';
    catpawMesh.visible   = pose === 'catpaw';
    flipoffMesh.visible  = pose === 'flipoff';
    thumbsupMesh.visible = pose === 'thumbsup';
  };
  return { grp, handBone, setHandPose };
}

const matArmL = makeArmWarpMat('/rig_parts/part_arm_l.png', -1.0, armLen);
const armLBone = new THREE.Group();
armLBone.position.set(ARM_L_BASE.x, ARM_L_BASE.y, 0);
const meshArmL = new THREE.Mesh(makePivotedGeo(armW, armH, 0.82, 0.18, 20, 20), matArmL);
meshArmL.renderOrder = Z.ARM_BACK;
const walkArmH = armH * 0.95, walkArmW = walkArmH * 0.6111;
const matWalkArmL = makeSpriteMat('/rig_parts/part_arm_walk.png');
const walkArmL = new THREE.Mesh(makePivotedGeo(walkArmW, walkArmH, 0.2727, 0.165), matWalkArmL);
walkArmL.position.set(0, -4 * PX, 0);
walkArmL.renderOrder = Z.ARM_NEAR;
walkArmL.visible = false;
const cheerArmL = new THREE.Mesh(makePivotedGeo(cheerArmW, cheerArmH, 0.88, 0.81), makeSpriteMat('/rig_parts/part_arm_cheer_l.png'));
cheerArmL.renderOrder = Z.ARM_BACK;
cheerArmL.visible = false;
const shyUpperArmL = new THREE.Mesh(makePivotedGeo(shyArmW, shyArmH, 0.281, 0.155), makeSpriteMat('/rig_parts/part_arm_shy_upper_l.png'));
shyUpperArmL.position.set(-5 * PX, -11 * PX, 0);
shyUpperArmL.renderOrder = Z.ARM_BACK;
shyUpperArmL.visible = false;
const shyForeArmL = new THREE.Mesh(makePivotedGeo(shyArmW, shyArmH, 0.281, 0.155), makeSpriteMat('/rig_parts/part_arm_shy_fore_l.png'));
shyForeArmL.position.set(-5 * PX, -11 * PX, 0);
shyForeArmL.renderOrder = Z.ARM_FRONT;
shyForeArmL.visible = false;
const waveArmL = buildWaveArmAttachment(-1);
armLBone.add(meshArmL, walkArmL, cheerArmL, shyUpperArmL, shyForeArmL, waveArmL.grp);
torsoBone.add(armLBone);

const matArmR = makeArmWarpMat('/rig_parts/part_arm_r.png', 1.0, armLen);
const armRBone = new THREE.Group();
armRBone.position.set(ARM_R_BASE.x, ARM_R_BASE.y, 0);
const meshArmR = new THREE.Mesh(makePivotedGeo(armW, armH, 0.18, 0.18, 20, 20), matArmR);
meshArmR.renderOrder = Z.ARM_BACK;
const matWalkArmR = makeSpriteMat('/rig_parts/part_arm_walk.png');
const walkArmR = new THREE.Mesh(makePivotedGeo(walkArmW, walkArmH, 0.2727, 0.165), matWalkArmR);
walkArmR.position.set(0, -4 * PX, 0);
walkArmR.renderOrder = Z.ARM_BACK;
walkArmR.visible = false;
const cheerArmR = new THREE.Mesh(makePivotedGeo(cheerArmW, cheerArmH, 0.12, 0.81), makeSpriteMat('/rig_parts/part_arm_cheer_r.png'));
cheerArmR.renderOrder = Z.ARM_BACK;
cheerArmR.visible = false;
const shyUpperArmR = new THREE.Mesh(makePivotedGeo(shyArmW, shyArmH, 0.719, 0.155), makeSpriteMat('/rig_parts/part_arm_shy_upper_r.png'));
shyUpperArmR.position.set(5 * PX, -11 * PX, 0);
shyUpperArmR.renderOrder = Z.ARM_BACK;
shyUpperArmR.visible = false;
const shyForeArmR = new THREE.Mesh(makePivotedGeo(shyArmW, shyArmH, 0.719, 0.155), makeSpriteMat('/rig_parts/part_arm_shy_fore_r.png'));
shyForeArmR.position.set(5 * PX, -11 * PX, 0);
shyForeArmR.renderOrder = Z.ARM_FRONT;
shyForeArmR.visible = false;
const waveArmR = buildWaveArmAttachment(1);
armRBone.add(meshArmR, walkArmR, cheerArmR, shyUpperArmR, shyForeArmR, waveArmR.grp);
torsoBone.add(armRBone);

// Head bone + bare face base + 5-layer eyes + comic overlays + brows + 6 mouths + front bangs + ahoge + twin-tails
const headW = 236 * PX;
const headH = headW * (656 / 573);
const HEAD_BASE_Y = 60 * PX;
const headBone = new THREE.Group();
headBone.position.set(0, HEAD_BASE_Y, 0);
torsoBone.add(headBone);

const meshFaceBase = new THREE.Mesh(makePivotedGeo(headW, headH, 0.50, 0.88, 24, 24), makeFaceBaseMat('/rig_parts/part_face_base.png'));
meshFaceBase.renderOrder = Z.FACE_BASE;
headBone.add(meshFaceBase);

function featPos(f) {
  return {
    x: (f.cx - 0.50) * headW,
    y: (0.88 - f.cy) * headH,
    w: f.w * headW,
    h: f.h * headH,
  };
}

function buildEyeRig(side, fp) {
  const s = side === 'l' ? 1 : -1;
  const grp = new THREE.Group();
  grp.position.set(fp.x, fp.y, 0);

  const eyeMat = makeLive2DEyeMat(side);
  const eyeMesh = new THREE.Mesh(new THREE.PlaneGeometry(fp.w, fp.h), eyeMat);
  eyeMesh.renderOrder = Z.EYES;

  const squintMat = makeSpriteMat(`/rig_parts/feat_eye_squint_${side}.png`);
  squintMat.uniforms.uOpacity.value = 0.0;
  const squintMesh = new THREE.Mesh(new THREE.PlaneGeometry(fp.w * 0.88, fp.h * 0.96), squintMat);
  squintMesh.position.set(0.004 * s, -0.004, 0);
  squintMesh.renderOrder = Z.EYES;

  const dizzyMat = makeSpriteMat('/rig_parts/feat_eye_dizzy.png');
  dizzyMat.uniforms.uOpacity.value = 0.0;
  const dizzyMesh = new THREE.Mesh(new THREE.PlaneGeometry(fp.h * 0.96, fp.h * 0.96), dizzyMat);
  dizzyMesh.position.set(0.010 * s, -0.004, 0);
  dizzyMesh.renderOrder = Z.EYES;

  const heartMat = makeSpriteMat('/rig_parts/feat_eye_heart.png');
  heartMat.uniforms.uOpacity.value = 0.0;
  const heartMesh = new THREE.Mesh(new THREE.PlaneGeometry(fp.h * 0.44, fp.h * 0.40), heartMat);
  heartMesh.position.set(0.014 * s, -0.006, 0);
  heartMesh.renderOrder = Z.EYES;

  const tearMat = makeSpriteMat(`/rig_parts/feat_eye_tear_${side}.png`);
  tearMat.uniforms.uOpacity.value = 0.0;
  const tearMesh = new THREE.Mesh(new THREE.PlaneGeometry(fp.w * 0.64, fp.h * 0.78), tearMat);
  tearMesh.position.set(-0.018 * s, -0.044, 0);
  tearMesh.renderOrder = Z.EYE_OVERLAY;

  const sleepyMat = makeSpriteMat(`/rig_parts/feat_eye_${side}_sleepy.png`);
  sleepyMat.uniforms.uOpacity.value = 0.0;
  const sleepyMesh = new THREE.Mesh(new THREE.PlaneGeometry(fp.w * 1.04, fp.h * 1.04), sleepyMat);
  sleepyMesh.position.set(0.0, -0.006, 0);
  sleepyMesh.renderOrder = Z.EYES;

  grp.add(eyeMesh, squintMesh, dizzyMesh, heartMesh, tearMesh, sleepyMesh);
  headBone.add(grp);
  return { grp, eyeMat, squintMat, dizzyMat, dizzyMesh, heartMat, heartMesh, tearMat, tearMesh, sleepyMat, sleepyMesh };
}

const fpEyeL = featPos(FEAT.eye_l);
const fpEyeR = featPos(FEAT.eye_r);
const eyeL = buildEyeRig('l', fpEyeL);
const eyeR = buildEyeRig('r', fpEyeR);

const fpBrowL = featPos(FEAT.brow_l);
const browLGroup = new THREE.Group();
browLGroup.position.set(fpBrowL.x, fpBrowL.y, 0);
const meshBrowL = new THREE.Mesh(new THREE.PlaneGeometry(fpBrowL.w, fpBrowL.h), makeSpriteMat('/rig_parts/feat_brow_l.png'));
meshBrowL.renderOrder = Z.EYE_OVERLAY;
browLGroup.add(meshBrowL);
headBone.add(browLGroup);

const fpBrowR = featPos(FEAT.brow_r);
const browRGroup = new THREE.Group();
browRGroup.position.set(fpBrowR.x, fpBrowR.y, 0);
const meshBrowR = new THREE.Mesh(new THREE.PlaneGeometry(fpBrowR.w, fpBrowR.h), makeSpriteMat('/rig_parts/feat_brow_r.png'));
meshBrowR.renderOrder = Z.EYE_OVERLAY;
browRGroup.add(meshBrowR);
headBone.add(browRGroup);

const fpMouth = featPos(FEAT.mouth);
const mouthGroup = new THREE.Group();
mouthGroup.position.set(fpMouth.x, fpMouth.y, 0);
const mouthMats = {
  smile:     makeSpriteMat('/rig_parts/feat_mouth_smile.png'),
  happy:     makeSpriteMat('/rig_parts/feat_mouth_happy.png'),
  surprised: makeSpriteMat('/rig_parts/feat_mouth_surprised.png'),
  pout_puff: makeSpriteMat('/rig_parts/feat_mouth_pout_puff.png'),
  wobble:    makeSpriteMat('/rig_parts/feat_mouth_wobble.png'),
  sad:       makeSpriteMat('/rig_parts/feat_mouth_sad.png'),
  cat:       makeSpriteMat('/rig_parts/feat_mouth_cat.png'),
  sleepy:    makeSpriteMat('/rig_parts/feat_mouth_sleepy.png'),
};
Object.entries(mouthMats).forEach(([k, mat]) => {
  mat.uniforms.uOpacity.value = k === 'smile' ? 1.0 : 0.0;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(fpMouth.w, fpMouth.h), mat);
  m.renderOrder = Z.MOUTH;
  mouthGroup.add(m);
});
const visemeMats = {};
VISEMES.forEach((v) => {
  const mat = makeSpriteMat(`/rig_parts/feat_mouth_viseme_${v}.png`);
  mat.uniforms.uOpacity.value = 0.0;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(fpMouth.w, fpMouth.h), mat);
  m.renderOrder = Z.MOUTH;
  mouthGroup.add(m);
  visemeMats[v] = mat;
});
headBone.add(mouthGroup);

const meshFrontBangs = new THREE.Mesh(makePivotedGeo(headW, headH, 0.50, 0.88, 24, 24), makeFrontBangsMat('/rig_parts/part_front_bangs.png'));
meshFrontBangs.renderOrder = Z.FRONT_BANGS;
headBone.add(meshFrontBangs);

const ahogeW = 54 * PX;
const ahogeH = ahogeW * (174 / 153);
const ahogeBone = new THREE.Group();
ahogeBone.position.set(-2 * PX, 230 * PX, 0);
const meshAhoge = new THREE.Mesh(makePivotedGeo(ahogeW, ahogeH, 0.45, 0.88), makeSpriteMat('/rig_parts/part_ahoge.png'));
meshAhoge.renderOrder = Z.AHOGE;
ahogeBone.add(meshAhoge);
headBone.add(ahogeBone);

const matSweatdrop = makeSpriteMat('/rig_parts/fx_sweatdrop.png');
matSweatdrop.uniforms.uOpacity.value = 0.0;
const sweatdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.128), matSweatdrop);
sweatdropMesh.position.set(0.245, 0.445, 0);
sweatdropMesh.renderOrder = Z.FX;
headBone.add(sweatdropMesh);

// Google Flow Studio Anime Comic FX Overlays (clean open-halo positions clear of twin-tail bows!)
const matFxPuff = makeSpriteMat('/rig_parts/fx_pout_puff.png');
matFxPuff.uniforms.uOpacity.value = 0.0;
const fxPuffMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), matFxPuff);
fxPuffMesh.position.set(0.39, 0.08, 0);
fxPuffMesh.renderOrder = Z.FX;
headBone.add(fxPuffMesh);

const matFxZzz = makeSpriteMat('/rig_parts/fx_zzz.png');
matFxZzz.uniforms.uOpacity.value = 0.0;
const fxZzzMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.21), matFxZzz);
fxZzzMesh.position.set(0.49, 0.68, 0);
fxZzzMesh.renderOrder = Z.FX;
headBone.add(fxZzzMesh);

const matFxHearts = makeSpriteMat('/rig_parts/fx_hearts.png');
matFxHearts.uniforms.uOpacity.value = 0.0;
const fxHeartsMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), matFxHearts);
fxHeartsMesh.position.set(-0.50, 0.68, 0);
fxHeartsMesh.renderOrder = Z.FX;
headBone.add(fxHeartsMesh);

const matFxSparkles = makeSpriteMat('/rig_parts/fx_sparkles.png');
matFxSparkles.uniforms.uOpacity.value = 0.0;
const fxSparklesMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.21), matFxSparkles);
fxSparklesMesh.position.set(0.50, 0.68, 0);
fxSparklesMesh.renderOrder = Z.FX;
headBone.add(fxSparklesMesh);

const matFxMusic = makeSpriteMat('/rig_parts/fx_music_notes.png');
matFxMusic.uniforms.uOpacity.value = 0.0;
const fxMusicMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.235, 0.230), matFxMusic);
fxMusicMesh.position.set(-0.50, 0.67, 0);
fxMusicMesh.renderOrder = Z.FX;
headBone.add(fxMusicMesh);

const matFxAnger = makeSpriteMat('/rig_parts/fx_anger_vein.png');
matFxAnger.uniforms.uOpacity.value = 0.0;
const fxAngerMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.185, 0.189), matFxAnger);
fxAngerMesh.position.set(0.49, 0.65, 0);
fxAngerMesh.renderOrder = Z.FX;
headBone.add(fxAngerMesh);

const tailW = 172 * PX;
const tailH = tailW * (1027 / 427);
const matTailL = makeCascadedTailMat('/rig_parts/part_tail_l.png', -1.0);
const matTailR = makeCascadedTailMat('/rig_parts/part_tail_r.png', 1.0);

const tailLBone = new THREE.Group();
tailLBone.position.set(-102 * PX, 194 * PX, 0);
const meshTailL = new THREE.Mesh(makePivotedGeo(tailW, tailH, 0.80, 0.09, 16, 48), matTailL);
meshTailL.renderOrder = Z.TAILS;
tailLBone.add(meshTailL);
headBone.add(tailLBone);

const tailRBone = new THREE.Group();
tailRBone.position.set(102 * PX, 194 * PX, 0);
const meshTailR = new THREE.Mesh(makePivotedGeo(tailW, tailH, 0.20, 0.09, 16, 48), matTailR);
meshTailR.renderOrder = Z.TAILS;
tailRBone.add(meshTailR);
headBone.add(tailRBone);

// 8-Angle 360° Living Turnaround Views (±45°, ±90°, ±135°, 180° — seamless cross-fade!)
const TURN_H = 1.715;
const TURN_FLOOR_Y = -0.038;

const matTurnF45R = makeTurnViewWarpMat('/rig_parts/turn_f45_r.png', 0.0);
const meshTurnF45R = new THREE.Mesh(makePivotedGeo(TURN_H * 0.7980, TURN_H, 0.5397, 1.0, 28, 36), matTurnF45R);
meshTurnF45R.position.set(0, TURN_FLOOR_Y, 0);
meshTurnF45R.renderOrder = Z.TURN_BACK;
meshTurnF45R.visible = false;
groundPivot.add(meshTurnF45R);

const matTurnF45L = makeTurnViewWarpMat('/rig_parts/turn_f45_l.png', 0.0);
const meshTurnF45L = new THREE.Mesh(makePivotedGeo(TURN_H * 0.7980, TURN_H, 1.0 - 0.5397, 1.0, 28, 36), matTurnF45L);
meshTurnF45L.position.set(0, TURN_FLOOR_Y, 0);
meshTurnF45L.renderOrder = Z.TURN_BACK;
meshTurnF45L.visible = false;
groundPivot.add(meshTurnF45L);

const matTurnSideR = makeTurnViewWarpMat('/rig_parts/turn_side_r.png', 1.0);
const meshTurnSideR = new THREE.Mesh(makePivotedGeo(TURN_H * 0.5418, TURN_H, 0.6432, 1.0, 28, 36), matTurnSideR);
meshTurnSideR.position.set(0, TURN_FLOOR_Y, 0);
meshTurnSideR.renderOrder = Z.TURN_BACK;
meshTurnSideR.visible = false;
groundPivot.add(meshTurnSideR);

const matTurnSideL = makeTurnViewWarpMat('/rig_parts/turn_side_l.png', -1.0);
const meshTurnSideL = new THREE.Mesh(makePivotedGeo(TURN_H * 0.5418, TURN_H, 1.0 - 0.6432, 1.0, 28, 36), matTurnSideL);
meshTurnSideL.position.set(0, TURN_FLOOR_Y, 0);
meshTurnSideL.renderOrder = Z.TURN_BACK;
meshTurnSideL.visible = false;
groundPivot.add(meshTurnSideL);

const matTurnB135R = makeTurnViewWarpMat('/rig_parts/turn_b135_r.png', 0.0);
const meshTurnB135R = new THREE.Mesh(makePivotedGeo(TURN_H * 0.7769, TURN_H, 0.5285, 1.0, 28, 36), matTurnB135R);
meshTurnB135R.position.set(0, TURN_FLOOR_Y, 0);
meshTurnB135R.renderOrder = Z.TURN_BACK;
meshTurnB135R.visible = false;
groundPivot.add(meshTurnB135R);

const matTurnB135L = makeTurnViewWarpMat('/rig_parts/turn_b135_l.png', 0.0);
const meshTurnB135L = new THREE.Mesh(makePivotedGeo(TURN_H * 0.7769, TURN_H, 1.0 - 0.5285, 1.0, 28, 36), matTurnB135L);
meshTurnB135L.position.set(0, TURN_FLOOR_Y, 0);
meshTurnB135L.renderOrder = Z.TURN_BACK;
meshTurnB135L.visible = false;
groundPivot.add(meshTurnB135L);

const matTurnBack = makeTurnViewWarpMat('/rig_parts/turn_back.png', 0.0);
const meshTurnBack = new THREE.Mesh(makePivotedGeo(TURN_H * 0.8657, TURN_H, 0.4996, 1.0, 28, 36), matTurnBack);
meshTurnBack.position.set(0, TURN_FLOOR_Y, 0);
meshTurnBack.renderOrder = Z.TURN_BACK;
meshTurnBack.visible = false;
groundPivot.add(meshTurnBack);

// Unflipped turnaround hitbox anchor (local (0,0) = exact boot sole in turn views & sprint)
const turnHitAnchor = new THREE.Group();
turnHitAnchor.position.set(0, TURN_FLOOR_Y, 0);
groundPivot.add(turnHitAnchor);

// Articulated 90° Side-Profile Sprint Group (698x1010 padded seamless Spine-style layers)
const SPRINT_W = TURN_H * (698 / 993);
const SPRINT_H = TURN_H * (1010 / 993);
const SPRINT_BODY_U = (340 + 80) / 698;
const SPRINT_BODY_V = (680 + 8) / 1010;
const SPRINT_HIP_U  = (332 + 80) / 698;
const SPRINT_HIP_V  = (720 + 8) / 1010;
const SPRINT_SH_U   = (324 + 80) / 698;
const SPRINT_SH_V   = (530 + 8) / 1010;
const SPRINT_PIV_U  = (346 + 80) / 698;
const SPRINT_PIV_V  = (993 + 8) / 1010;

const sprintGroup = new THREE.Group();
sprintGroup.position.set(0, TURN_FLOOR_Y, 0);
sprintGroup.visible = false;
groundPivot.add(sprintGroup);

const sprintBodyBone = new THREE.Group();
const bodyLocalX = (SPRINT_BODY_U - SPRINT_PIV_U) * SPRINT_W;
const bodyLocalY = (SPRINT_PIV_V - SPRINT_BODY_V) * SPRINT_H;
sprintBodyBone.position.set(bodyLocalX, bodyLocalY, 0);
sprintGroup.add(sprintBodyBone);

const matSprintBody = makeTurnViewWarpMat('/rig_parts/side_sprint_body.png', 1.0);
const meshSprintBody = new THREE.Mesh(makePivotedGeo(SPRINT_W, SPRINT_H, SPRINT_BODY_U, SPRINT_BODY_V, 28, 36), matSprintBody);
meshSprintBody.renderOrder = Z.SPRINT_BODY;

const matSprintLegB = makeTurnSideLegWarpMat('/rig_parts/side_sprint_leg.png', 0.80);
const matSprintLegF = makeTurnSideLegWarpMat('/rig_parts/side_sprint_leg.png', 1.00);
const sprintLegBBone = new THREE.Group();
const sprintLegFBone = new THREE.Group();
const hipOffX = (SPRINT_HIP_U - SPRINT_BODY_U) * SPRINT_W;
const hipOffY = (SPRINT_BODY_V - SPRINT_HIP_V) * SPRINT_H;
sprintLegBBone.position.set(hipOffX + 0.014, hipOffY, 0);
sprintLegFBone.position.set(hipOffX, hipOffY, 0);
const meshSprintLegB = new THREE.Mesh(makePivotedGeo(SPRINT_W, SPRINT_H, SPRINT_HIP_U, SPRINT_HIP_V, 12, 24), matSprintLegB);
const meshSprintLegF = new THREE.Mesh(makePivotedGeo(SPRINT_W, SPRINT_H, SPRINT_HIP_U, SPRINT_HIP_V, 12, 24), matSprintLegF);
meshSprintLegB.renderOrder = Z.SPRINT_LEG_B;
meshSprintLegF.renderOrder = Z.SPRINT_LEG_F;
sprintLegBBone.add(meshSprintLegB);
sprintLegFBone.add(meshSprintLegF);

const matSprintArmB = makeTurnSideArmWarpMat('/rig_parts/side_sprint_arm.png', 0.78);
const matSprintArmF = makeTurnSideArmWarpMat('/rig_parts/side_sprint_arm.png', 1.00);
const sprintArmBBone = new THREE.Group();
const sprintArmFBone = new THREE.Group();
const shOffX = (SPRINT_SH_U - SPRINT_BODY_U) * SPRINT_W;
const shOffY = (SPRINT_BODY_V - SPRINT_SH_V) * SPRINT_H;
sprintArmBBone.position.set(shOffX + 0.036, shOffY - 0.004, 0);
sprintArmFBone.position.set(shOffX, shOffY, 0);
const meshSprintArmB = new THREE.Mesh(makePivotedGeo(SPRINT_W, SPRINT_H, SPRINT_SH_U, SPRINT_SH_V, 8, 12), matSprintArmB);
const meshSprintArmF = new THREE.Mesh(makePivotedGeo(SPRINT_W, SPRINT_H, SPRINT_SH_U, SPRINT_SH_V, 8, 12), matSprintArmF);
meshSprintArmB.renderOrder = Z.SPRINT_ARM_B;
meshSprintArmF.renderOrder = Z.SPRINT_ARM_F;
sprintArmBBone.add(meshSprintArmB);
sprintArmFBone.add(meshSprintArmF);

sprintBodyBone.add(sprintArmBBone, sprintLegBBone, sprintLegFBone, meshSprintBody, sprintArmFBone);

const hitTargets = [
  meshFaceBase, meshTorso, meshArmL, meshArmR, meshLegL, meshLegR,
  meshTurnF45R, meshTurnF45L, meshTurnSideR, meshTurnSideL, meshTurnB135R, meshTurnB135L, meshTurnBack,
  meshSprintBody, meshSprintLegF, meshSprintArmF,
];

// Floating lavender star sparkles for Headpat / Hop / Bounce / Ahoge twang
const SPARK_N = 22;
const spPos = new Float32Array(SPARK_N * 3);
const spState = Array.from({ length: SPARK_N }, () => ({ x: 0, y: 10, vx: 0, vy: 0, life: 0 }));
const spGeo = new THREE.BufferGeometry();
spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
const sparkCanvas = document.createElement('canvas');
sparkCanvas.width = 64;
sparkCanvas.height = 64;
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
sparkles.renderOrder = Z.SPARKLES;
scene.add(sparkles);

function burstSparkles(cx, cy) {
  for (let i = 0; i < SPARK_N; i++) {
    const ang = (i / SPARK_N) * Math.PI * 2 + Math.random() * 0.4;
    const spd = 0.45 + Math.random() * 0.55;
    spState[i] = { x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd + 0.35, life: 0.75 + Math.random() * 0.35 };
  }
}

// ---------------------------------------------------------------------------
// 3. EXPRESSIONS, MOTIONS, SECONDARY SPRINGS & INTERACTIVE SYSTEMS
// ---------------------------------------------------------------------------
let targetExpr = 'relaxed';
let activeMode = 'idle';
let bounceScale = 1.0;
let parallaxScale = 1.0;
let manualTurnDeg = 0.0;
let manualEyeOpen = 1.0;
let mouseTrackEnabled = true;
let autoBlinkEnabled = true;
let extraBlushEnabled = false;
let blushTarget = EXPR_CFG.relaxed.blush;
let revertTimer = 0;
let playgroundWanted = true;

const exprState = createExpressionState();

// Secondary motion springs
const headTiltSpring = new Spring1D(88, 9.8);
const bodyBendSpring = new Spring1D(52, 8.2);
const squishSpring = new Spring1D(165, 10.5);
const headSquishSpring = new Spring1D(175, 10.0);
const bangsSpring = new Spring1D(95, 7.8);
const armLSpring = new Spring1D(58, 7.2);
const armRSpring = new Spring1D(60, 7.4);
const tailL1 = new Spring1D(44, 5.2);
const tailL2 = new Spring1D(30, 4.1);
const tailR1 = new Spring1D(46, 5.4);
const tailR2 = new Spring1D(32, 4.3);
const ahogeSpring = new Spring1D(175, 6.0);
const eyeShineSpringX = new Spring1D(190, 9.0);
const eyeShineSpringY = new Spring1D(190, 9.0);
const posXSpring = new Spring1D(75, 9.0);
const posYSpring = new Spring1D(110, 9.5);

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
    setExpression('wink_l', 0); blushTarget = 0.55; squishSpring.impulse(0.55); ahogeSpring.impulse(3.8);
  } else if (mode === 'walk') {
    setExpression('relaxed', 0); blushTarget = 0.24; squishSpring.impulse(0.45); ahogeSpring.impulse(2.4);
  } else if (mode === 'turn') {
    setExpression('relaxed', 0); blushTarget = 0.20; squishSpring.impulse(0.32); ahogeSpring.impulse(2.2);
  } else if (mode === 'hop') {
    setExpression('happy', 0); blushTarget = 0.68; burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.65);
  } else if (mode === 'dance') {
    dancePhase = 0;
    danceUserExprLock = false;
    setExpression('relaxed', 0); blushTarget = 0.44; squishSpring.impulse(0.85); ahogeSpring.impulse(4.2);
    burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.55);
  } else if (mode === 'shy') {
    setExpression('shy', 0); blushTarget = 1.0; headTiltSpring.impulse(0.22);
  } else if (mode === 'doze') {
    setExpression('sleepy', 0); blushTarget = 0.38;
  } else if (mode === 'sit') {
    setExpression('happy', 0); blushTarget = 0.58;
    if (playground.enabled) playground.triggerSitNow();
  } else {
    setExpression('relaxed', 0);
    if (playground.state === 'SIT') playground.state = 'IDLE';
  }
}

const bodyPull = new YulyaBodyPull();
const lipSync = new YulyaLipSync();

function setMouthViseme(v) {
  lipSync.setManualViseme(v);
  document.querySelectorAll('[data-viseme]').forEach((b) => b.classList.toggle('active', b.dataset.viseme === v));
  const talkBtn = document.getElementById('btn-talk-demo');
  if (talkBtn) talkBtn.classList.toggle('active', lipSync.demoLoop);
}

function speakLine(text, emoteSec = null) {
  if (lipSync.manualViseme === 'auto') {
    lipSync.speakText(text, { rate: 1.08 });
  }
  playground.showEmote(text, emoteSec !== null ? emoteSec : Math.max(1.4, lipSync.totalDuration + 0.55));
}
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
      if (targetExpr === 'relaxed' || targetExpr === 'surprised') setExpression('happy', 1.8);
    },
    onThrow: (speed) => {
      squishSpring.impulse(-1.9 * bounceScale);
      headSquishSpring.impulse(-1.1 * bounceScale);
      ahogeSpring.impulse(6.4 * bounceScale);
      tailL1.impulse(-0.44 * bounceScale);
      tailR1.impulse(0.44 * bounceScale);
      setExpression(speed > 5.2 ? 'panic' : 'surprised', 1.3);
      blushTarget = 0.85;
      burstSparkles(playground.x, playground.footY + 0.55 * chibiScale);
    },
    onWallBounce: (wx, wy, dirX, impactSpeed) => {
      squishSpring.impulse(Math.min(2.8, 1.15 + impactSpeed * 0.34) * bounceScale);
      headSquishSpring.impulse(Math.min(2.2, 0.9 + impactSpeed * 0.25) * bounceScale);
      ahogeSpring.impulse(7.0 * bounceScale);
      tailL1.impulse((dirX || -1) * 0.55 * bounceScale);
      tailR1.impulse((dirX || 1) * 0.55 * bounceScale);
      setExpression('dizzy', 1.35);
      blushTarget = 0.82;
      burstSparkles(wx, wy);
    },
  },
});

function triggerHeadpat() {
  bodyPull.patCombo += 1;
  bodyPull.patResetTimer = 3.2;
  annoyanceLevel = 0;
  gestureReact.timer = 1.35;
  gestureReact.kind = 'thumbsup';
  gestureReact.side = Math.random() < 0.5 ? -1 : 1;
  gestureReact.angerVein = false;
  const loveMode = bodyPull.patCombo >= 3;
  setExpression(loveMode ? 'hearts' : 'happy', 2.4);
  blushTarget = loveMode ? 0.95 : 0.85;
  speakLine(loveMode ? 'Love!! ♥' : 'Hehe~ ♪', 1.4);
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

function setHandForm(form) {
  handFormOverride = form;
  gestureReact.timer = 0;
  gestureReact.kind = 'none';
  gestureReact.angerVein = false;
  document.querySelectorAll('[data-hand]').forEach((b) => b.classList.toggle('active', b.dataset.hand === form));
  if (form === 'flipoff') {
    setExpression('pouty', 0);
    blushTarget = 0.78;
    playground.showEmote('Hmph!! 💢', 1.6);
    squishSpring.impulse(0.8 * bounceScale);
    ahogeSpring.impulse(5.5 * bounceScale);
  } else if (form === 'catpaw') {
    setExpression('smug', 0);
    playground.showEmote('Nyaa~ :3', 1.3);
  } else if (form === 'shy') {
    setExpression('shy', 0);
    playground.showEmote('U-um... 👉👈', 1.3);
  } else if (form === 'thumbsup') {
    setExpression('happy', 0);
    playground.showEmote('Nice!! 👍', 1.3);
  } else if (form === 'point') {
    setExpression('pouty', 0);
    playground.showEmote('Hey you!! ☝', 1.3);
  } else if (form === 'peace') {
    setExpression('wink_l', 0);
    playground.showEmote('Peace~ ✌', 1.3);
  }
}

function triggerAngryTease(level = 1, side = -1, part = 'cheek_l') {
  annoyanceLevel = Math.min(4.0, Math.max(annoyanceLevel, level));
  const isHair = part.startsWith('tail') || part === 'ahoge';
  if (level >= 3) {
    gestureReact.kind = 'double_flipoff';
    gestureReact.timer = 2.4;
    gestureReact.side = 0;
    gestureReact.angerVein = true;
    setExpression('panic', 2.4);
    blushTarget = 0.92;
    const lines = isHair
      ? ['STOP PULLING MY HAIR!! 💢💢', 'HANDS OFF MY TAILS!! 💢💢', 'YOU ASKED FOR IT!! 💢💢']
      : ['STOP PINCHING ME!! 💢💢', 'THAT\'S IT!! 💢💢', 'BAKA!! HANDS OFF!! 💢💢'];
    speakLine(lines[Math.floor(Math.random() * lines.length)], 2.2);
  } else if (level >= 2) {
    gestureReact.kind = 'flipoff';
    gestureReact.timer = 2.1;
    gestureReact.side = side;
    gestureReact.angerVein = true;
    setExpression('pouty', 2.1);
    blushTarget = 0.84;
    const lines = isHair
      ? ['Hands off my hair!! 💢', 'Excuse me?! 💢', 'Don\'t touch my ahoge!! 💢']
      : ['Hey!! Let go!! 💢', 'Seriously?! Baka!! 💢', 'Mean!! 💢'];
    speakLine(lines[Math.floor(Math.random() * lines.length)], 1.9);
  } else {
    gestureReact.kind = 'point';
    gestureReact.timer = 1.75;
    gestureReact.side = side;
    gestureReact.angerVein = true;
    setExpression('pouty', 1.8);
    blushTarget = 0.78;
    speakLine(isHair ? 'Hey! Stop pulling! 💢' : 'Hey! Don\'t pinch! 💢', 1.6);
  }
  squishSpring.impulse(1.4 * bounceScale);
  headSquishSpring.impulse(1.5 * bounceScale);
  ahogeSpring.impulse(6.2 * bounceScale);
}

// ---------------------------------------------------------------------------
// 4. POINTER INTERACTION (PER-PART PULLS, PICK-UP, HEADPAT, BOX DRAG) & UI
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
let prevRootX = 0;
let prevRootY = 0;

function isPlaygroundActive() {
  return playground.enabled && camState.preset === 'playground';
}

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
    if (boxDown.dragged) playground.moveDragBox(e.clientX, e.clientY);
    return;
  }

  if (pullPendingZone || bodyPull.activePart) {
    raycaster.setFromCamera(mouseRaw, camera);
    if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
      if (pullPendingZone && !bodyPull.activePart && Math.hypot(e.clientX - downScreen.x, e.clientY - downScreen.y) > 5) {
        const { meta, emote } = bodyPull.startPull(pullPendingZone, intersectPt.x, intersectPt.y);
        pullPendingZone = null;
        canvas.classList.add('picking');
        if (meta) {
          setExpression(meta.expr, 0);
          blushTarget = Math.max(blushTarget, 0.82);
        }
        if (emote) playground.showEmote(emote, 2.6);
      }
      if (bodyPull.activePart) bodyPull.movePull(intersectPt.x, intersectPt.y);
    }
    return;
  }

  if (pointerDown) {
    const moved = Math.hypot(e.clientX - downScreen.x, e.clientY - downScreen.y);
    raycaster.setFromCamera(mouseRaw, camera);
    if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
      if (moved > 6 && !pickedUp) {
        pickedUp = true;
        grabOffset.x = intersectPt.x - chibiRoot.position.x;
        grabOffset.y = intersectPt.y - (isPlaygroundActive() ? (playground.footY + 0.84 * chibiScale) : chibiRoot.position.y);
        canvas.classList.add('picking');
        setExpression('wink_l', 0);
        blushTarget = 0.65;
      }
      if (pickedUp) {
        if (isPlaygroundActive()) {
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

  // Hover highlights: pullable body zones take priority over stage boxes (in all 360° views!)
  raycaster.setFromCamera(mouseRaw, camera);
  if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
    const bz = bodyPull.hitTest(intersectPt.x, intersectPt.y);
    bodyPull.hoveredPart = bz ? bz.id : null;
    if (bz) {
      playground.setHoveredBox(null);
      canvas.classList.remove('box-hover');
      return;
    }
  }
  if (isPlaygroundActive()) {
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

  // 1. Check pullable body-part hitboxes first (Front 3/4 + Side ±90° + Back 180°!)
  if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
    const bz = bodyPull.hitTest(intersectPt.x, intersectPt.y);
    if (bz && bz.kind === 'pull') {
      pullPendingZone = bz;
      downScreen = { x: e.clientX, y: e.clientY };
      return;
    }
  }

  // 2. Fallback to torso pick-up / headpat / click
  if (raycaster.intersectObjects(hitTargets).length > 0) {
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

  // 3. Stage boxes or open-floor click-to-move
  if (isPlaygroundActive()) {
    const boxHit = playground.hitTestBox(e.clientX, e.clientY);
    if (boxHit) {
      if (boxHit.part === 'delete') playground.removeBox(boxHit.box);
      else boxDown = { box: boxHit.box, x: e.clientX, y: e.clientY, dragged: false };
      return;
    }
    const wp = playground.screenToWorld(e.clientX, e.clientY, camState);
    playground.commandGoToWorldPoint(wp.x, wp.y);
  }
});

canvas.addEventListener('dblclick', (e) => {
  if (!isPlaygroundActive()) return;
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
    if (bd.dragged) playground.endDragBox();
    else playground.commandGoToBox(bd.box);
    return;
  }

  if (bodyPull.activePart || pullPendingZone) {
    const wasPulled = bodyPull.endPull();
    const tappedZone = pullPendingZone;
    pullPendingZone = null;
    canvas.classList.remove('picking');

    if (wasPulled) {
      squishSpring.impulse(1.3 * bounceScale);
      headSquishSpring.impulse(1.4 * bounceScale);
      ahogeSpring.impulse(5.0 * bounceScale);
      if (wasPulled === 'ahoge') burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.65 * chibiScale);
      const isTeasePart = wasPulled.startsWith('cheek') || wasPulled.startsWith('tail') || wasPulled === 'ahoge';
      if (isTeasePart) {
        annoyanceLevel = Math.min(4.0, annoyanceLevel + 1.15);
        const side = wasPulled.endsWith('_l') ? 1 : wasPulled.endsWith('_r') ? -1 : (Math.random() < 0.5 ? -1 : 1);
        let lvl = 1;
        if (annoyanceLevel >= 2.8) lvl = 3;
        else if (annoyanceLevel >= 1.7 || Math.random() < 0.55) lvl = 2;
        triggerAngryTease(lvl, side, wasPulled);
      } else if (wasPulled.startsWith('leg')) {
        // Leg pull release: playful balance recovery (no 'shy' expression or shy hands!)
        setExpression('surprised', 1.15);
        speakLine('Whoa! Watch my boot!', 1.3);
      } else {
        setExpression('surprised', 1.15);
        speakLine('Hey! Careful~', 1.2);
      }
      return;
    }
    if (tappedZone) {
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
        if (isPlaygroundActive()) playground.triggerJump(4.55);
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
    if (isPlaygroundActive()) {
      if (Math.hypot(playground.throwVx, playground.throwVy) <= 1.85) {
        playground.showEmote('Whee! ✨', 1.0);
        setExpression('surprised', 0.7);
      }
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
    if (isPlaygroundActive()) playground.triggerJump(4.55);
    else posYSpring.impulse(3.2 * bounceScale);
    squishSpring.impulse(-1.4 * bounceScale);
    tailL1.impulse(-0.34 * bounceScale);
    tailR1.impulse(0.34 * bounceScale);
    setExpression('happy', 1.4);
    burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.25);
  }
});

// Inspector UI wiring
document.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
document.querySelectorAll('[data-expr]').forEach((b) => {
  b.onclick = () => {
    if (activeMode === 'dance') danceUserExprLock = true;
    setExpression(b.dataset.expr, 0);
  };
});
document.querySelectorAll('[data-hand]').forEach((b) => { b.onclick = () => setHandForm(b.dataset.hand); });
document.querySelectorAll('[data-viseme]').forEach((b) => { b.onclick = () => setMouthViseme(b.dataset.viseme); });
const btnTalkDemo = document.getElementById('btn-talk-demo');
if (btnTalkDemo) {
  btnTalkDemo.onclick = () => {
    if (lipSync.demoLoop) {
      lipSync.stopTalk();
      btnTalkDemo.classList.remove('active');
    } else {
      setMouthViseme('auto');
      btnTalkDemo.classList.add('active');
      lipSync.startDemoTalk((item, dur) => {
        playground.showEmote(item.text, dur + 0.55);
        if (item.expr) setExpression(item.expr, dur + 0.6);
      });
    }
  };
}
document.querySelectorAll('[data-cam]').forEach((b) => { b.onclick = () => setCameraPreset(b.dataset.cam); });
document.getElementById('btn-headpat').onclick = () => triggerHeadpat();
document.getElementById('btn-blink').onclick = () => { blinkProgress = 0; };
btnPickup.onclick = () => {
  pickedUp = !pickedUp;
  btnPickup.classList.toggle('active', pickedUp);
  if (pickedUp) {
    if (isPlaygroundActive()) {
      dragWorldX = playground.x;
      dragWorldFootY = playground.footY + 0.25;
    } else {
      posXSpring.target = 0.0;
      posYSpring.target = 0.16;
    }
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
  if (isPlaygroundActive()) playground.triggerJump(4.8);
  else posYSpring.impulse(3.0 * bounceScale);
  squishSpring.impulse(-1.2 * bounceScale);
  ahogeSpring.impulse(5.5 * bounceScale);
  eyeShineSpringY.impulse(-0.22 * bounceScale);
  setExpression('starry', 1.8);
  burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.45 * chibiScale);
};

togMouse.onclick = () => {
  mouseTrackEnabled = !mouseTrackEnabled;
  togMouse.classList.toggle('active', mouseTrackEnabled);
  if (!mouseTrackEnabled) mouseRaw.set(0, 0);
};
togBlink.onclick = () => { autoBlinkEnabled = !autoBlinkEnabled; togBlink.classList.toggle('active', autoBlinkEnabled); };
togBlush.onclick = () => { extraBlushEnabled = !extraBlushEnabled; togBlush.classList.toggle('active', extraBlushEnabled); };

bounceSlider.addEventListener('input', (e) => { bounceScale = parseFloat(e.target.value) / 100; bounceValEl.textContent = `${Math.round(bounceScale * 100)}%`; });
depthSlider.addEventListener('input', (e) => { parallaxScale = parseFloat(e.target.value) / 100; depthValEl.textContent = `${Math.round(parallaxScale * 100)}%`; });
turnSlider.addEventListener('input', (e) => { manualTurnDeg = parseFloat(e.target.value); turnValEl.textContent = `${Math.round(manualTurnDeg)}°`; });
eyeOpenSlider.addEventListener('input', (e) => { manualEyeOpen = parseFloat(e.target.value) / 100; eyeOpenValEl.textContent = `${Math.round(manualEyeOpen * 100)}%`; });

function ensurePlaygroundView() {
  if (!playgroundWanted || camState.preset !== 'playground') {
    playgroundWanted = true;
    togPlayground.classList.add('active');
    togPlayground.textContent = 'Boxes ON';
    setCameraPreset('playground');
  }
}

togPlayground.onclick = () => {
  playgroundWanted = !playgroundWanted;
  togPlayground.classList.toggle('active', playgroundWanted);
  togPlayground.textContent = playgroundWanted ? 'Boxes ON' : 'Boxes OFF';
  if (playgroundWanted && camState.preset !== 'playground') setCameraPreset('playground');
  else playground.setEnabled(isPlaygroundActive());
};
togAI.onclick = () => { const next = !playground.autoExplore; playground.setAutoExplore(next); togAI.classList.toggle('active', next); };
togHitboxes.onclick = () => { const next = !playground.showHitboxes; playground.setShowHitboxes(next); togHitboxes.classList.toggle('active', next); };
document.getElementById('btn-jump-now').onclick = () => { if (isPlaygroundActive()) playground.triggerJump(4.7); else posYSpring.impulse(3.4 * bounceScale); };
document.getElementById('btn-add-box').onclick = () => { ensurePlaygroundView(); playground.spawnBox('solid'); };
document.getElementById('btn-add-text').onclick = () => { ensurePlaygroundView(); playground.spawnBox('text'); };
document.getElementById('btn-reset-world').onclick = () => playground.resetLayout();

document.getElementById('btn-reset').onclick = () => {
  pickedUp = false;
  btnPickup.classList.remove('active');
  bodyPull.resetAll();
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
  annoyanceLevel = 0;
  gestureReact.timer = 0;
  gestureReact.kind = 'none';
  gestureReact.angerVein = false;
  lipSync.stopTalk();
  setMouthViseme('auto');
  setHandForm('auto');
  setMode('idle');
  setExpression('relaxed', 0);
  setCameraPreset('playground');
  playground.resetLayout();
};

// Debug hooks for automated RTX 2050 visual stress QA
let debugBlinkOverride = null;
let debugTimeOverride = null;

window.__chibiDebug = {
  gpuRenderer,
  playground,
  bodyPull,
  setMode,
  setExpression,
  setHandForm,
  setViseme: setMouthViseme,
  speakText: (txt) => speakLine(txt),
  lipSync,
  triggerAngryTease,
  setCameraPreset,
  triggerHeadpat,
  setBlinkOverride: (val) => { debugBlinkOverride = val; },
  setTimeOverride: (val) => { debugTimeOverride = val; },
  setTurnDeg: (deg) => {
    manualTurnDeg = THREE.MathUtils.clamp(deg, -180, 180);
    turnSlider.value = String(Math.round(manualTurnDeg));
    turnValEl.textContent = `${Math.round(manualTurnDeg)}°`;
  },
  setMouse: (x, y, instant = true) => {
    mouseRaw.set(x, y);
    if (instant) {
      eyeSmooth.set(x, y); eyePrev.set(x, y);
      headSmooth.set(x, y); headPrev.set(x, y);
      bodySmooth.set(x, y);
      bodyBendSpring.value = bodyBendSpring.target = x;
      headTiltSpring.value = headTiltSpring.target = -x * 0.11;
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
    pullPart: bodyPull.activePart,
    pgState: playground.state,
    pgOnPlatform: playground.onPlatform ? playground.onPlatform.id : null,
    pgBoxCount: playground.boxes.length,
    pgSprintBlend: +playground.sprintBlend.toFixed(3),
    pgThrown: playground.thrown,
    pgTumbleAngle: +playground.tumbleAngle.toFixed(3),
    showSideSprint: sprintGroup.visible,
    zoneLabels: bodyPull.zones.map((z) => z.label).filter(Boolean),
    showHitboxes: playground.showHitboxes,
    bodyX: +torsoWarpUniforms.uBodyX.value.toFixed(3),
    bodyY: +torsoWarpUniforms.uBodyY.value.toFixed(3),
    headAngleX: +headWarpUniforms.uAngleX.value.toFixed(3),
    headAngleY: +headWarpUniforms.uAngleY.value.toFixed(3),
    hipsX: +hipsBone.position.x.toFixed(4),
    eyeLScaleX: +eyeL.grp.scale.x.toFixed(3),
    eyeRScaleX: +eyeR.grp.scale.x.toFixed(3),
    blush: +headWarpUniforms.uBlush.value.toFixed(3),
    isTalking: lipSync.active || lipSync.demoLoop || lipSync.streamHoldTimer > 0,
    talkHeadTilt: +lipSync.talkHeadTilt.toFixed(4),
    talkHeadYaw: +lipSync.talkHeadYaw.toFixed(4),
    talkHeadPitch: +lipSync.talkHeadPitch.toFixed(4),
    talkGazeX: +lipSync.talkGazeX.toFixed(4),
    talkGazeY: +lipSync.talkGazeY.toFixed(4),
    talkWinkL: +lipSync.talkWinkL.toFixed(3),
    shyVisible: shyForeArmL.visible,
  }),
};

// ---------------------------------------------------------------------------
// 5. 60 FPS LIVE2D ANIMATION, PHYSICS & HITBOX LOOP
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
let smoothedFps = 60;
let frameCount = 0;
let timeAcc = 0;
let nextBlinkAt = 2.6;
let blinkProgress = -1;
let currentBlink = 0;
let sprintTurnSmooth = 0;
let smoothTurnDeg = 0;
let prevSmoothTurnDeg = 0;

function wrapDeg(d) {
  let a = d;
  while (a > 180) a -= 360;
  while (a < -180) a += 360;
  return a;
}

function smoothstep01(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 4-phase anime walk leg selector (Contact Heel-Strike -> Toe Push-Off -> Knee Passing Lift). */
function pickWalkLegPose(s, c) {
  if (c > 0.24) return 'walk_passing';
  return s >= 0 ? 'walk_contact' : 'walk_push';
}

// Integrated phase accumulators & smoothed transition channels (prevents all hard pose snaps!)
let walkPhase = 0;
let sprintPhase = 0;
let sitKickPhase = 0;
let dancePhase = 0;
let danceUserExprLock = false;
let fxMusicOpacity = 0;
let fxAngerOpacity = 0;
let handFormOverride = 'auto';
let annoyanceLevel = 0;
const gestureReact = { timer: 0, kind: 'none', side: -1, angerVein: false };
let lastMouseMoveAt = 0;
let saccadeTargetX = 0;
let saccadeTargetY = 0;
let saccadeSmoothX = 0;
let saccadeSmoothY = 0;
let nextSaccadeAt = 2.2;
const poseSmooth = {
  sitDrop: 0,
  hopY: 0,
  legLStride: 0,
  legRStride: 0,
  legLLift: 0,
  legRLift: 0,
  legLScale: 1,
  legRScale: 1,
  legLScaleY: 1,
  legRScaleY: 1,
  armLStretch: 1,
  armRStretch: 1,
  modeTurnYaw: 0,
  modeBodyX: 0,
  modeBodyZ: 0,
  modeTilt: 0,
};

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (dt > 0) smoothedFps = smoothedFps * 0.92 + (1 / dt) * 0.08;
  frameCount++;
  timeAcc += dt;
  const t = debugTimeOverride !== null ? debugTimeOverride : timeAcc;

  // Smooth camera transition
  const cLerp = Math.min(1, dt * 8.0);
  camState.x += (camState.tx - camState.x) * cLerp;
  camState.y += (camState.ty - camState.y) * cLerp;
  camState.z += (camState.tz - camState.z) * cLerp;
  camera.position.set(camState.x, camState.y, camState.z);
  camera.lookAt(camState.x, camState.y, 0);

  // Staggered mouse tracking + subtle lifelike idle micro-saccades when mouse rests
  if (Math.hypot(mouseRaw.x - eyeSmooth.x, mouseRaw.y - eyeSmooth.y) > 0.08) {
    lastMouseMoveAt = t;
  }
  const mouseIdle = (t - lastMouseMoveAt) > 2.4 && mouseTrackEnabled && !pickedUp && !bodyPull.activePart;
  if (mouseIdle && t >= nextSaccadeAt) {
    saccadeTargetX = (Math.random() - 0.5) * 0.28;
    saccadeTargetY = (Math.random() - 0.5) * 0.14;
    nextSaccadeAt = t + 1.8 + Math.random() * 2.6;
  } else if (!mouseIdle) {
    saccadeTargetX = 0;
    saccadeTargetY = 0;
  }
  const sacLerp = 1.0 - Math.exp(-7.5 * dt);
  saccadeSmoothX += (saccadeTargetX - saccadeSmoothX) * sacLerp;
  saccadeSmoothY += (saccadeTargetY - saccadeSmoothY) * sacLerp;

  const activeMouse = mouseTrackEnabled
    ? new THREE.Vector2(
        THREE.MathUtils.clamp(mouseRaw.x + saccadeSmoothX, -1, 1),
        THREE.MathUtils.clamp(mouseRaw.y + saccadeSmoothY, -1, 1),
      )
    : new THREE.Vector2(saccadeSmoothX * 0.6, saccadeSmoothY * 0.6);
  eyePrev.copy(eyeSmooth);
  headPrev.copy(headSmooth);
  eyeSmooth.lerp(activeMouse, 1.0 - Math.exp(-15.0 * dt));
  headSmooth.lerp(activeMouse, 1.0 - Math.exp(-8.5 * dt));
  bodySmooth.lerp(activeMouse, 1.0 - Math.exp(-4.8 * dt));

  const invDt = 1 / Math.max(dt, 0.008);
  const evx = (eyeSmooth.x - eyePrev.x) * invDt;
  const evy = (eyeSmooth.y - eyePrev.y) * invDt;
  const hvx = (headSmooth.x - headPrev.x) * invDt;
  const hvy = (headSmooth.y - headPrev.y) * invDt;

  // Decoupled secondary physics impulses
  eyeShineSpringX.impulse(-evx * 0.0045 * bounceScale);
  eyeShineSpringY.impulse(-evy * 0.0045 * bounceScale);
  bangsSpring.impulse(-hvx * 0.14 * bounceScale);
  ahogeSpring.impulse(-hvx * 0.25 * bounceScale);
  armLSpring.impulse(-hvx * 0.09 * bounceScale);
  armRSpring.impulse(-hvx * 0.09 * bounceScale);
  tailL1.impulse((-hvx * 0.032 + hvy * 0.008) * bounceScale);
  tailR1.impulse((-hvx * 0.034 - hvy * 0.008) * bounceScale);

  // Step Playground 2D physics & elastic Body-Pull springs
  const pgActive = isPlaygroundActive();
  chibiScale += ((pgActive ? 0.66 : 1.0) - chibiScale) * (debugTimeOverride !== null ? 1.0 : Math.min(1, dt * 10.0));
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

  bodyPull.step(dt, chibiScale, debugTimeOverride !== null);

  const rx = pgState ? pgState.x : posXSpring.step(dt);
  const ry = pgState ? pgState.footY : Math.max(0, posYSpring.step(dt));
  const rvx = (rx - prevRootX) * invDt;
  const rvy = (ry - prevRootY) * invDt;
  prevRootX = rx;
  prevRootY = ry;

  // Fast torso shake triggers dizzy `@ @` eyes
  if (pickedUp && Math.hypot(rvx, rvy) > 6.5) {
    bodyPull.shakeEnergy += dt * 4.5;
    if (bodyPull.shakeEnergy > 1.0 && targetExpr !== 'dizzy') {
      setExpression('dizzy', 2.4);
      playground.showEmote('Woooah @_@', 1.8);
    }
  }

  // Baseline pose channels (layered organic breathing with soft shoulder & wrist phase lag)
  const breath = Math.sin(t * 2.15) * 0.72 + Math.sin(t * 4.30 + 0.5) * 0.28;
  const breathLag = Math.sin(t * 2.15 - 0.55);
  let hopY = 0, sitDropY = 0, legFaceSign = 1;
  let armLBaseRot = breathLag * 0.055;
  let armRBaseRot = -breathLag * 0.055;
  let elbowLTarget = 0.065 + breathLag * 0.038;
  let elbowRTarget = 0.065 - breathLag * 0.038;
  let wristLTarget = Math.sin(t * 2.15 - 1.0) * 0.048;
  let wristRTarget = -Math.sin(t * 2.15 - 1.0) * 0.048;
  let useWaveArmL = false, useWaveArmR = false;
  let waveHandLPose = 'open', waveHandRPose = 'open';
  let useCheerArmL = false, useCheerArmR = false;
  let useWalkArms = false, walkArmSign = 1;
  let waveHandLRot = 0.34, waveHandRRot = -0.34;
  let danceTailFlare = 0;
  let legLMode = 'stand', legRMode = 'stand';
  let legLOrder = Z.LEG_FRONT, legROrder = Z.LEG_FRONT;
  let legLRot = 0, legRRot = 0, legLLift = 0, legRLift = 0;
  let legLStrideX = 0, legRStrideX = 0;
  let legLScale = 1.0, legRScale = 1.0, legLScaleY = 1.0, legRScaleY = 1.0;
  let kneeLTarget = 0, kneeRTarget = 0, ankleLTarget = 0, ankleRTarget = 0;
  let modeTilt = 0, modeBodyX = 0, modeBodyZ = Math.sin(t * 1.2) * 0.18;
  let modeTurnYaw = 0, modeTurnDeg = 0;
  let forceUngrounded = false;

  // Pose state machine
  if (pickedUp) {
    forceUngrounded = true;
    legLRot = -0.14 + Math.sin(t * 12.0) * 0.16;
    legRRot =  0.14 - Math.sin(t * 12.0) * 0.16;
    kneeLTarget = 0.16 + Math.sin(t * 12.0) * 0.12;
    kneeRTarget = 0.16 - Math.sin(t * 12.0) * 0.12;
    armLBaseRot = -0.32 + Math.sin(t * 10.5) * 0.22;
    armRBaseRot =  0.32 - Math.sin(t * 10.5) * 0.22;
    elbowLTarget = 0.22 + Math.sin(t * 10.5 - 0.4) * 0.16;
    elbowRTarget = 0.22 - Math.sin(t * 10.5 - 0.4) * 0.16;
    wristLTarget =  Math.sin(t * 10.5 - 0.9) * 0.22;
    wristRTarget = -Math.sin(t * 10.5 - 0.9) * 0.22;
    modeBodyZ = THREE.MathUtils.clamp(-rvx * 0.55, -1.0, 1.0);
    modeTilt = THREE.MathUtils.clamp(-rvx * 0.08, -0.18, 0.18);
    tailL1.impulse((-rvx * 0.05 + rvy * 0.015) * bounceScale);
    tailR1.impulse((-rvx * 0.05 - rvy * 0.015) * bounceScale);
  } else if (pgState && (pgState.state === 'JUMP' || pgState.state === 'FALL')) {
    forceUngrounded = true;
    const rising = pgState.vy > 0.15;
    const f = pgState.facing;
    const movingHoriz = Math.abs(pgState.vx) > 0.35;
    squishSpring.target = rising ? -0.14 * bounceScale : 0.05 * bounceScale;

    useWaveArmL = rising && pgState.vy > 2.4;
    useWaveArmR = rising && pgState.vy > 2.4;
    if (useWaveArmL) {
      armLBaseRot = -0.34; armRBaseRot = 0.34; waveHandLRot = 0.34; waveHandRRot = -0.34;
    } else {
      armLBaseRot = rising ? -0.52 : -0.28 + Math.sin(t * 8.5) * 0.10;
      armRBaseRot = rising ?  0.52 :  0.28 - Math.sin(t * 8.5) * 0.10;
      elbowLTarget = elbowRTarget = 0.24;
    }

    if (rising) {
      if (movingHoriz) {
        if (f > 0) {
          legRRot =  0.28; legRLift = 0.052; kneeRTarget = 0.34; ankleRTarget = 0.18; legRScaleY = 0.90;
          legLRot = -0.22; legLLift = 0.012; kneeLTarget = 0.20; ankleLTarget = 0.24; legLScaleY = 0.98;
        } else {
          legLRot = -0.28; legLLift = 0.052; kneeLTarget = 0.34; ankleLTarget = 0.18; legLScaleY = 0.90;
          legRRot =  0.22; legRLift = 0.012; kneeRTarget = 0.20; ankleRTarget = 0.24; legRScaleY = 0.98;
        }
      } else {
        legLRot = -0.24; legRRot = 0.24;
        legLLift = legRLift = 0.032;
        kneeLTarget = kneeRTarget = 0.22;
        ankleLTarget = ankleRTarget = 0.22;
        legLScaleY = legRScaleY = 0.93;
      }
    } else {
      const fl = Math.sin(t * 9.5) * 0.045;
      const trail = THREE.MathUtils.clamp(-pgState.vx * 0.07, -0.14, 0.14);
      legLRot = -0.11 + trail + fl;
      legRRot =  0.11 + trail - fl;
      legLLift = legRLift = 0.014;
      kneeLTarget = kneeRTarget = 0.12;
      ankleLTarget = ankleRTarget = 0.16;
    }

    modeTurnYaw = movingHoriz ? f * 0.32 : 0.0;
    modeBodyX = movingHoriz ? f * 0.16 : 0.0;
    modeTilt = movingHoriz ? -f * 0.06 : 0.0;
    tailL1.impulse((-pgState.vx * 0.020 + pgState.vy * 0.013) * bounceScale);
    tailR1.impulse((-pgState.vx * 0.020 - pgState.vy * 0.013) * bounceScale);
  } else if (activeMode === 'sit' || (pgState && pgState.state === 'SIT')) {
    forceUngrounded = true;
    // Drop thighs neatly over elevated boxes (-0.22), or keep boots cleanly grounded above hint bar on floor (-0.06)!
    sitDropY = (pgState && pgState.onPlatform) ? -0.22 : -0.06;
    sitKickPhase += dt * 3.2;
    const kick = Math.sin(debugTimeOverride !== null ? t * 3.2 : sitKickPhase);
    legLMode = legRMode = 'sit';
    legLScaleY = 0.94 + kick * 0.075;
    legRScaleY = 0.94 - kick * 0.075;
    legLRot = -0.045 + kick * 0.055;
    legRRot =  0.045 + kick * 0.055;
    legLStrideX =  3 * PX;
    legRStrideX = -3 * PX;
    legLLift = 0.018 + Math.max(0, kick) * 0.022;
    legRLift = 0.018 + Math.max(0, -kick) * 0.022;
    armLBaseRot =  0.15 + breathLag * 0.04;
    armRBaseRot = -0.15 - breathLag * 0.04;
    elbowLTarget = elbowRTarget = 0.30;
    wristLTarget = 0.10; wristRTarget = -0.10;
    squishSpring.target = (0.055 + breath * 0.028) * bounceScale;
    modeTilt = Math.sin(t * 1.35) * 0.048;
    modeBodyZ = Math.sin(t * 1.35) * 0.11;
  } else if (pgState && pgState.state === 'WALK') {
    forceUngrounded = true;
    const f = pgState.facing;
    legFaceSign = f;
    useWalkArms = true;
    walkArmSign = f;
    const spdNorm = THREE.MathUtils.clamp(Math.abs(pgState.vx) / 1.32, 0.25, 1.5);
    walkPhase += dt * (2.2 + spdNorm * 4.4);
    const wPh = debugTimeOverride !== null ? t * 6.2 : walkPhase;
    const sL = Math.sin(wPh), cL = Math.cos(wPh);
    const sR = -sL, cR = -cL;
    // Authentic anime double-bounce walk curve (lowest on contact cushion, highest on passing!)
    const bob = Math.abs(cL);
    const amp = Math.min(1.0, spdNorm);
    hopY = bob * 0.036 * amp * bounceScale;
    squishSpring.target = (0.055 - bob * 0.10 * amp) * bounceScale;

    legLMode = pickWalkLegPose(sL, cL);
    legRMode = pickWalkLegPose(sR, cR);
    legLRot = f * amp * (legLMode === 'walk_passing' ? 0.04 + sL * 0.20 : legLMode === 'walk_contact' ? sL * 0.24 : sL * 0.28);
    legRRot = f * amp * (legRMode === 'walk_passing' ? 0.04 + sR * 0.20 : legRMode === 'walk_contact' ? sR * 0.24 : sR * 0.28);
    legLLift = Math.max(0, cL) * 0.034 * amp;
    legRLift = Math.max(0, cR) * 0.034 * amp;
    legLStrideX =  8 * PX + f * sL * 0.026 * amp;
    legRStrideX = -8 * PX + f * sR * 0.026 * amp;
    // Subtle 2.5D forward-step scale depth (observed in Flow motion preview!)
    legLScale = (f > 0 ? 1.01 : 0.94) + sL * 0.022 * amp;
    legRScale = (f > 0 ? 0.94 : 1.01) + sR * 0.022 * amp;
    legLOrder = f > 0 ? Z.LEG_FRONT : Z.LEG_BACK;
    legROrder = f > 0 ? Z.LEG_BACK  : Z.LEG_FRONT;

    armLBaseRot = -f * sL * 0.36 * amp;
    armRBaseRot = -f * sR * 0.34 * amp;
    modeTurnYaw = f * (0.40 + sL * 0.06) * amp;
    modeBodyX = f * (0.14 + sL * 0.09) * amp;
    modeBodyZ = f * (0.09 + sL * 0.07) * amp;
    modeTilt = -f * (0.032 + sL * 0.034) * amp;
  } else if (activeMode === 'hop') {
    const ph = (t * 2.6) % 1.0;
    const air = Math.sin(ph * Math.PI);
    hopY = air * 0.22 * bounceScale;
    squishSpring.target = ph < 0.16 ? 0.25 * bounceScale : -0.13 * bounceScale * air;
    useWaveArmL = useWaveArmR = air > 0.25;
    if (useWaveArmL) {
      armLBaseRot = -0.35 - air * 0.28; armRBaseRot = 0.35 + air * 0.28;
      waveHandLRot = 0.30 + air * 0.18; waveHandRRot = -0.30 - air * 0.18;
    } else {
      armLBaseRot = -0.22 - air * 0.65; armRBaseRot = 0.22 + air * 0.65;
    }
    legLRot = -0.05 - air * 0.22; legRRot = 0.05 + air * 0.22;
    legLLift = legRLift = air * 0.032;
    kneeLTarget = kneeRTarget = ankleLTarget = ankleRTarget = air * 0.22;
    legLScaleY = legRScaleY = 1.0 - air * 0.06;
    modeTilt = Math.sin(t * 2.6 * Math.PI) * 0.08;
    modeBodyZ = Math.sin(t * 2.6 * Math.PI) * 0.35;
  } else if (activeMode === 'wave') {
    const wPhase = t * 6.8;
    useWaveArmR = true;
    squishSpring.target = Math.sin(wPhase * 0.5) * 0.052 * bounceScale;
    armRBaseRot = 0.28 + Math.sin(wPhase) * 0.14;
    waveHandRRot = -0.34 + Math.sin(wPhase - 0.45) * 0.38;
    armLBaseRot = -0.10 + Math.sin(wPhase * 0.5) * 0.07;
    elbowLTarget = 0.14 + Math.sin(wPhase * 0.5 - 0.3) * 0.06;
    wristLTarget = Math.sin(wPhase * 0.5 - 0.7) * 0.08;
    modeBodyX = -0.22 + Math.sin(wPhase * 0.5) * 0.11;
    modeBodyZ = -0.24 + Math.sin(wPhase * 0.5) * 0.11;
    modeTilt = 0.09 + Math.sin(wPhase * 0.5 - 0.25) * 0.04;
  } else if (activeMode === 'walk') {
    forceUngrounded = true;
    useWalkArms = true;
    walkArmSign = 1;
    walkPhase += dt * 5.2;
    const wPh = debugTimeOverride !== null ? t * 5.2 : walkPhase;
    const sL = Math.sin(wPh), cL = Math.cos(wPh);
    const sR = -sL, cR = -cL;
    const bob = Math.abs(cL);
    hopY = bob * 0.040 * bounceScale;
    squishSpring.target = (0.065 - bob * 0.11) * bounceScale;
    legLMode = pickWalkLegPose(sL, cL);
    legRMode = pickWalkLegPose(sR, cR);
    legLRot = legLMode === 'walk_passing' ? 0.04 + sL * 0.22 : legLMode === 'walk_contact' ? sL * 0.26 : sL * 0.30;
    legRRot = legRMode === 'walk_passing' ? 0.04 + sR * 0.22 : legRMode === 'walk_contact' ? sR * 0.26 : sR * 0.30;
    legLLift = Math.max(0, cL) * 0.036;
    legRLift = Math.max(0, cR) * 0.036;
    legLStrideX =  8 * PX + sL * 0.028;
    legRStrideX = -8 * PX + sR * 0.028;
    legLScale = 1.01 + sL * 0.022; legRScale = 0.94 + sR * 0.022; legLOrder = Z.LEG_FRONT; legROrder = Z.LEG_BACK;
    armLBaseRot = -sL * 0.38; armRBaseRot = -sR * 0.36;
    modeTurnYaw = 0.48 + sL * 0.07;
    modeBodyX = 0.16 + sL * 0.10;
    modeBodyZ = 0.11 + sL * 0.09;
    modeTilt = -0.04 - sL * 0.040;
  } else if (activeMode === 'turn') {
    const rawDeg = (t * 56.0) % 360.0;
    modeTurnDeg = rawDeg > 180.0 ? rawDeg - 360.0 : rawDeg;
    hopY = Math.abs(Math.sin(t * 2.8)) * 0.016 * bounceScale;
    squishSpring.target = Math.sin(t * 3.4) * 0.035 * bounceScale;
    if (frameCount % 3 === 0) turnValEl.textContent = `${Math.round(modeTurnDeg)}°`;
  } else if (activeMode === 'dance') {
    // 8.0-second 4-phrase anime idol dance choreography matched 1:1 to Flow preview (`preview_cute_dance.mp4`)!
    forceUngrounded = true;
    dancePhase = (dancePhase + dt) % 8.0;
    const dT = debugTimeOverride !== null ? ((t % 8.0) + 8.0) % 8.0 : dancePhase;

    // Beat-synced expression choreography (automatically pauses if user clicks a manual expression!)
    if (!danceUserExprLock && !bodyPull.activePart) {
      let dExpr = 'relaxed';
      if (dT >= 2.15 && dT < 2.92) dExpr = 'wink_l';
      else if (dT >= 2.92 && dT < 3.30) dExpr = 'wink_r';
      else if (dT >= 3.30 && dT < 5.20) dExpr = 'starry';
      else if (dT >= 5.20 && dT < 6.46) dExpr = 'happy';
      if (targetExpr !== dExpr) setExpression(dExpr, 0);
      if (dExpr === 'relaxed') blushTarget = 0.44;
    }

    if (dT < 2.00) {
      // Phrase 1 (0.00-2.00s): Cute fist-pump step-touch bounce
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = waveHandRPose = 'fist';
      const b1 = Math.sin(dT * Math.PI * 2.0);
      const hop1 = Math.abs(b1);
      hopY = hop1 * 0.036 * bounceScale;
      squishSpring.target = (0.08 - hop1 * 0.13) * bounceScale;
      armLBaseRot = -0.14 - b1 * 0.22;
      armRBaseRot =  0.14 - b1 * 0.22;
      waveHandLRot =  0.18 + Math.sin(dT * Math.PI * 2.0 - 0.35) * 0.24;
      waveHandRRot = -0.18 + Math.sin(dT * Math.PI * 2.0 - 0.35) * 0.24;
      legLLift = Math.max(0, b1) * 0.042;
      legRLift = Math.max(0, -b1) * 0.042;
      kneeLTarget = Math.max(0, b1) * 0.32;
      kneeRTarget = Math.max(0, -b1) * 0.32;
      legLRot = -Math.max(0, b1) * 0.15;
      legRRot =  Math.max(0, -b1) * 0.15;
      modeBodyX = b1 * 0.30;
      modeBodyZ = b1 * 0.24;
      modeTurnYaw = b1 * 0.20;
      modeTilt = -b1 * 0.095;
    } else if (dT < 3.25) {
      // Phrase 2 (2.00-3.25s): V-peace sign near cheek + playful wink + cute bent back-kick!
      const u2 = (dT - 2.00) / 1.25;
      const bounce2 = Math.abs(Math.sin(u2 * Math.PI * 2.0));
      hopY = bounce2 * 0.026 * bounceScale;
      squishSpring.target = (0.06 - bounce2 * 0.10) * bounceScale;
      if (dT < 2.92) {
        useWaveArmL = true;
        waveHandLPose = 'peace';
        armLBaseRot = -0.34 + Math.sin(dT * 7.5) * 0.06;
        waveHandLRot = 0.22 + Math.sin(dT * 7.5 - 0.3) * 0.14;
        // Graceful extended opposite sleeve
        useWaveArmR = false;
        armRBaseRot = 0.28 + Math.sin(dT * 6.0) * 0.06;
        elbowRTarget = 0.10;
        wristRTarget = -0.20;
      } else {
        // Quick jazzy open-palm transition on opposite wink (t=3.08s)
        useWaveArmL = useWaveArmR = true;
        waveHandLPose = waveHandRPose = 'open';
        armLBaseRot = -0.28;
        armRBaseRot =  0.28;
        waveHandLRot =  0.26;
        waveHandRRot = -0.26;
      }
      if (dT >= 2.22) {
        legLMode = 'dance_kick';
        legLRot = 0.08 + Math.sin(dT * 8.0) * 0.08;
        legLLift = 0.022;
      }
      modeBodyX = -0.24;
      modeBodyZ = -0.18;
      modeTurnYaw = 0.16;
      modeTilt = 0.125 + Math.sin(dT * 7.0) * 0.03;
    } else if (dT < 5.15) {
      // Phrase 3 (3.25-5.15s): Open jazz-palm 3/4 hip-pop sway left & right
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = waveHandRPose = 'open';
      const p3 = (dT - 3.25) / 1.90;
      const s3 = Math.sin(p3 * Math.PI * 3.0);
      const b3 = Math.abs(s3);
      hopY = b3 * 0.048 * bounceScale;
      squishSpring.target = (0.095 - b3 * 0.15) * bounceScale;
      armLBaseRot = -0.24 - s3 * 0.24;
      armRBaseRot =  0.24 - s3 * 0.24;
      waveHandLRot =  0.28 + Math.sin(p3 * Math.PI * 3.0 - 0.45) * 0.36;
      waveHandRRot = -0.28 + Math.sin(p3 * Math.PI * 3.0 - 0.45) * 0.36;
      legLLift = Math.max(0, s3) * 0.034;
      legRLift = Math.max(0, -s3) * 0.034;
      kneeLTarget = Math.max(0, s3) * 0.28;
      kneeRTarget = Math.max(0, -s3) * 0.28;
      legLRot = -Math.max(0, s3) * 0.13;
      legRRot =  Math.max(0, -s3) * 0.13;
      modeBodyX = s3 * 0.44;
      modeBodyZ = s3 * 0.36;
      modeTurnYaw = s3 * 0.30;
      modeTilt = -s3 * 0.14;
    } else if (dT < 5.38) {
      // Phrase 4a (5.15-5.38s): Quick cute anticipation crouch before star-jump
      const u = (dT - 5.15) / 0.23;
      const sqC = Math.sin(u * Math.PI);
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = waveHandRPose = 'fist';
      armLBaseRot = 0.04;
      armRBaseRot = -0.04;
      waveHandLRot = 0.10;
      waveHandRRot = -0.10;
      squishSpring.target = 0.28 * sqC * bounceScale;
      kneeLTarget = kneeRTarget = 0.28 * sqC;
      legLScaleY = legRScaleY = 1.0 - 0.08 * sqC;
    } else if (dT < 6.08) {
      // Phrase 4b (5.38-6.08s): Joyful high star-jump with raised V-cheer sleeves & tucked boots!
      const u = (dT - 5.38) / 0.70;
      const air = Math.sin(u * Math.PI);
      hopY = Math.pow(air, 0.78) * 0.20 * bounceScale;
      squishSpring.target = -0.15 * air * bounceScale;
      useCheerArmL = useCheerArmR = true;
      armLBaseRot = -0.04 - air * 0.14;
      armRBaseRot =  0.04 + air * 0.14;
      legLMode = 'dance_kick';
      legRMode = 'dance_kick';
      legLRot = -0.10 - air * 0.12;
      legRRot =  0.10 + air * 0.12;
      legLLift = legRLift = 0.024 * air;
      danceTailFlare = 0.26 * air;
      modeTilt = Math.sin(u * Math.PI * 2.0) * 0.04;
    } else if (dT < 6.48) {
      // Phrase 4c (6.08-6.48s): Soft cushioned landing with billowing twin-tails
      const u = (dT - 6.08) / 0.40;
      const cush = Math.sin(u * Math.PI);
      squishSpring.target = 0.24 * cush * bounceScale;
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = waveHandRPose = 'open';
      armLBaseRot = -0.16 - cush * 0.12;
      armRBaseRot =  0.16 + cush * 0.12;
      waveHandLRot =  0.22;
      waveHandRRot = -0.22;
      kneeLTarget = kneeRTarget = 0.20 * cush;
      danceTailFlare = 0.34 * cush;
    } else {
      // Phrase 4d (6.48-8.00s): Happy rhythmic fist-pump outro looping smoothly to 0.00s
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = waveHandRPose = 'fist';
      const u = (dT - 6.48) / 1.52;
      const b4 = Math.sin(u * Math.PI * 2.0);
      const hop4 = Math.abs(b4);
      hopY = hop4 * 0.030 * bounceScale;
      squishSpring.target = (0.07 - hop4 * 0.11) * bounceScale;
      armLBaseRot = -0.14 - b4 * 0.16;
      armRBaseRot =  0.14 - b4 * 0.16;
      waveHandLRot =  0.16 + b4 * 0.18;
      waveHandRRot = -0.16 + b4 * 0.18;
      legLLift = Math.max(0, b4) * 0.026;
      legRLift = Math.max(0, -b4) * 0.026;
      kneeLTarget = Math.max(0, b4) * 0.22;
      kneeRTarget = Math.max(0, -b4) * 0.22;
      modeBodyX = b4 * 0.20;
      modeBodyZ = b4 * 0.16;
      modeTilt = -b4 * 0.065;
    }
  } else if (activeMode === 'shy') {
    const shPh = t * 2.8;
    squishSpring.target = Math.sin(shPh) * 0.035 * bounceScale;
    armLBaseRot = 0.16 + Math.sin(shPh) * 0.06; armRBaseRot = -0.16 - Math.sin(shPh) * 0.06;
    elbowLTarget = 0.36 + Math.sin(shPh * 2.0) * 0.08; elbowRTarget = 0.36 - Math.sin(shPh * 2.0) * 0.08;
    wristLTarget = 0.15 + Math.sin(shPh * 2.0 - 0.5) * 0.10; wristRTarget = 0.15 - Math.sin(shPh * 2.0 - 0.5) * 0.10;
    modeBodyX = Math.sin(shPh) * 0.16; modeBodyZ = Math.sin(shPh) * 0.14;
    modeTurnYaw = Math.sin(shPh * 0.5) * 0.18; modeTilt = 0.08 + Math.sin(shPh) * 0.04;
  } else if (activeMode === 'doze') {
    const zPh = (t * 0.55) % 1.0;
    const nod = zPh < 0.78 ? Math.pow(zPh / 0.78, 1.8) : Math.pow(1.0 - (zPh - 0.78) / 0.22, 2.0);
    squishSpring.target = (0.04 + nod * 0.09 + Math.sin(t * 1.4) * 0.03) * bounceScale;
    armLBaseRot = 0.08; armRBaseRot = -0.08; elbowLTarget = elbowRTarget = 0.06;
    modeBodyZ = nod * 0.14 + Math.sin(t * 0.9) * 0.08;
    modeTilt = 0.06 + nod * 0.11;
  } else {
    squishSpring.target = Math.sin(t * 2.4) * 0.036 * bounceScale;
    modeTilt = Math.sin(t * 1.2) * 0.025;
  }

  // Per-part interactive pull overrides (Cheeks, Arms, Legs, Twin-Tails, Ahoge)
  const {
    arm_l: pArmL, arm_r: pArmR,
    leg_l: pLegL, leg_r: pLegR,
    cheek_l: pCheekL, cheek_r: pCheekR,
    tail_l: pTailL, tail_r: pTailR,
    ahoge: pAhoge,
  } = bodyPull.springs;

  const armLPullMag = Math.hypot(pArmL.x, pArmL.y);
  const armRPullMag = Math.hypot(pArmR.x, pArmR.y);
  const legLPullMag = Math.hypot(pLegL.x, pLegL.y);
  const legRPullMag = Math.hypot(pLegR.x, pLegR.y);
  const teasePullPart = bodyPull.activePart && (bodyPull.activePart.startsWith('cheek') || bodyPull.activePart.startsWith('tail') || bodyPull.activePart === 'ahoge')
    ? bodyPull.activePart
    : null;
  const teasePullMag = teasePullPart ? Math.hypot(bodyPull.springs[teasePullPart].x, bodyPull.springs[teasePullPart].y) : 0;

  if (debugTimeOverride === null) {
    annoyanceLevel = Math.max(0, annoyanceLevel - dt * 0.16);
    if (gestureReact.timer > 0) {
      gestureReact.timer = Math.max(0, gestureReact.timer - dt);
      if (gestureReact.timer === 0) {
        gestureReact.kind = 'none';
        gestureReact.angerVein = false;
      }
    }
  }
  let showAngerVein = false;

  // Expressive hand-form choreography: live tease retaliation, angry snap-back, expression auto-hands & manual Hand Forms!
  const isBusyArmMode = pickedUp || activeMode === 'dance' || activeMode === 'wave' || activeMode === 'hop' || (pgState && pgState.state === 'WALK');
  if (teasePullPart && teasePullMag > 0.15) {
    // Immediate angry gesture WHILE being pulled by cheek, twin-tail, or ahoge!
    const tremor = Math.sin(t * 36.0) * 0.055;
    const fierce = annoyanceLevel >= 1.5 || teasePullMag > 0.27;
    const furious = annoyanceLevel >= 2.6;
    showAngerVein = fierce || furious;
    if (furious) {
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = waveHandRPose = 'flipoff';
      armLBaseRot = -0.28 + tremor; armRBaseRot = 0.28 - tremor;
      waveHandLRot = 0.20 + tremor * 1.3; waveHandRRot = -0.20 - tremor * 1.3;
    } else {
      const reactRight = teasePullPart.endsWith('_l');
      const pose = fierce ? 'flipoff' : 'point';
      if (reactRight) {
        useWaveArmR = true; waveHandRPose = pose;
        armRBaseRot = 0.28 + tremor; waveHandRRot = -0.20 + tremor * 1.3;
      } else {
        useWaveArmL = true; waveHandLPose = pose;
        armLBaseRot = -0.28 + tremor; waveHandLRot = 0.20 + tremor * 1.3;
      }
    }
  } else if (gestureReact.timer > 0 && !pickedUp && activeMode !== 'dance') {
    // Post-release comedic reaction (middle finger / double middle fingers / accusing point / headpat thumbs-up!)
    const tremor = Math.sin(t * 38.0) * 0.05;
    showAngerVein = gestureReact.angerVein;
    if (gestureReact.kind === 'double_flipoff') {
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = waveHandRPose = 'flipoff';
      armLBaseRot = -0.28 + tremor; armRBaseRot = 0.28 - tremor;
      waveHandLRot = 0.20 + tremor * 1.4; waveHandRRot = -0.20 - tremor * 1.4;
      modeTilt += Math.sin(t * 16.0) * 0.04;
      squishSpring.target = (0.06 + Math.sin(t * 20.0) * 0.04) * bounceScale;
    } else if (gestureReact.kind === 'flipoff' || gestureReact.kind === 'point') {
      const p = gestureReact.kind;
      if (gestureReact.side > 0) {
        useWaveArmR = true; waveHandRPose = p;
        armRBaseRot = 0.28 + tremor; waveHandRRot = -0.20 + tremor * 1.3;
        useWaveArmL = true; waveHandLPose = 'fist';
        armLBaseRot = -0.14; waveHandLRot = 0.18;
      } else {
        useWaveArmL = true; waveHandLPose = p;
        armLBaseRot = -0.28 + tremor; waveHandLRot = 0.20 + tremor * 1.3;
        useWaveArmR = true; waveHandRPose = 'fist';
        armRBaseRot = 0.14; waveHandRRot = -0.18;
      }
      modeTilt += (gestureReact.side > 0 ? -0.08 : 0.08) + tremor * 0.5;
    } else if (gestureReact.kind === 'thumbsup') {
      const bounceT = Math.sin(t * 6.0) * 0.06;
      if (gestureReact.side > 0) {
        useWaveArmR = true; waveHandRPose = 'thumbsup';
        armRBaseRot = 0.24 + bounceT; waveHandRRot = -0.20 - bounceT * 0.6;
      } else {
        useWaveArmL = true; waveHandLPose = 'thumbsup';
        armLBaseRot = -0.24 - bounceT; waveHandLRot = 0.20 + bounceT * 0.6;
      }
    }
  } else if (handFormOverride !== 'auto' && !pickedUp && activeMode !== 'dance' && !(pgState && pgState.state === 'WALK')) {
    // Manual Hand Forms inspector selector override
    const bobH = Math.sin(t * 4.2);
    useWaveArmL = useWaveArmR = true;
    waveHandLPose = waveHandRPose = handFormOverride;
    if (handFormOverride === 'flipoff') {
      const tremor = Math.sin(t * 34.0) * 0.045;
      showAngerVein = true;
      armLBaseRot = -0.28 + tremor; armRBaseRot = 0.28 - tremor;
      waveHandLRot = 0.20 + tremor * 1.3; waveHandRRot = -0.20 - tremor * 1.3;
    } else if (handFormOverride === 'shy') {
      const tap = Math.sin(t * 6.0) * 0.045;
      armLBaseRot = 0.03 + tap; armRBaseRot = -0.03 - tap;
    } else if (handFormOverride === 'catpaw') {
      armLBaseRot = -0.24 + bobH * 0.08; armRBaseRot = 0.24 - bobH * 0.08;
      waveHandLRot = 0.22 + bobH * 0.12; waveHandRRot = -0.22 - bobH * 0.12;
    } else if (handFormOverride === 'thumbsup') {
      const pump = Math.sin(t * 5.6) * 0.065;
      armLBaseRot = -0.24 - pump; armRBaseRot = 0.24 + pump;
      waveHandLRot = 0.20 + pump * 0.6; waveHandRRot = -0.20 - pump * 0.6;
    } else {
      armLBaseRot = -0.26 + bobH * 0.08; armRBaseRot = 0.26 - bobH * 0.08;
      waveHandLRot = 0.20 + bobH * 0.12; waveHandRRot = -0.20 - bobH * 0.12;
    }
  } else if (handFormOverride === 'auto' && !isBusyArmMode && activeMode !== 'sit' && activeMode !== 'doze') {
    // Expression-driven automatic hand forms when idle / shy!
    const bobE = Math.sin(t * 3.4);
    if (activeMode === 'shy' || targetExpr === 'shy') {
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = waveHandRPose = 'shy';
      const tap = Math.sin(t * 5.6) * 0.045;
      armLBaseRot =  0.03 + tap;
      armRBaseRot = -0.03 - tap;
    } else if (targetExpr === 'smug') {
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = waveHandRPose = 'catpaw';
      armLBaseRot = -0.22 + bobE * 0.08; armRBaseRot = 0.22 - bobE * 0.08;
      waveHandLRot = 0.22 + bobE * 0.12; waveHandRRot = -0.22 - bobE * 0.12;
    } else if (targetExpr === 'pouty') {
      useWaveArmL = useWaveArmR = true;
      waveHandLPose = 'point'; waveHandRPose = 'fist';
      armLBaseRot = -0.28 + bobE * 0.05; armRBaseRot = 0.12;
      waveHandLRot = 0.16 + bobE * 0.08; waveHandRRot = -0.18;
    }
  }

  if (legLPullMag > 0.04 || legRPullMag > 0.04) {
    const bAmt = Math.min(1.0, Math.max(legLPullMag, legRPullMag) * 1.8);
    useWaveArmL = useWaveArmR = false;
    armLBaseRot = THREE.MathUtils.lerp(armLBaseRot, -0.92, bAmt);
    armRBaseRot = THREE.MathUtils.lerp(armRBaseRot,  0.92, bAmt);
    elbowLTarget = elbowRTarget = 0.08;
    modeTilt += (legLPullMag > legRPullMag ? -0.14 : 0.14) * bAmt;
    modeBodyX += (legLPullMag > legRPullMag ? 0.28 : -0.28) * bAmt;
  }

  let armLStretch = 1.0, armRStretch = 1.0;
  if (armLPullMag > 0.03) {
    useWaveArmL = false;
    armLBaseRot = THREE.MathUtils.clamp(wrapAngle(Math.atan2(pArmL.y - 0.36, pArmL.x - 0.24) - Math.atan2(-0.83, -0.55)), -2.05, 0.75);
    armLStretch = 1.0 + Math.min(0.34, armLPullMag * 0.36);
    elbowLTarget = 0.04;
    modeBodyX += pArmL.x * 0.55; modeTilt -= pArmL.x * 0.12;
  }
  if (armRPullMag > 0.03) {
    useWaveArmR = false;
    armRBaseRot = THREE.MathUtils.clamp(wrapAngle(Math.atan2(pArmR.y - 0.36, pArmR.x + 0.24) - Math.atan2(-0.83, 0.55)), -0.75, 2.05);
    armRStretch = 1.0 + Math.min(0.34, armRPullMag * 0.36);
    elbowRTarget = 0.04;
    modeBodyX += pArmR.x * 0.55; modeTilt -= pArmR.x * 0.12;
  }

  if (legLPullMag > 0.03) {
    forceUngrounded = true;
    legLMode = 'stand';
    legLRot = THREE.MathUtils.clamp(wrapAngle(Math.atan2(pLegL.y - 0.42, pLegL.x - 0.06) + Math.PI * 0.5), -1.25, 0.45);
    legLScaleY = 1.0 + Math.min(0.28, legLPullMag * 0.30);
    legLLift = Math.max(0, pLegL.y * 0.08);
  }
  if (legRPullMag > 0.03) {
    forceUngrounded = true;
    legRMode = 'stand';
    legRRot = THREE.MathUtils.clamp(wrapAngle(Math.atan2(pLegR.y - 0.42, pLegR.x + 0.06) + Math.PI * 0.5), -0.45, 1.25);
    legRScaleY = 1.0 + Math.min(0.28, legRPullMag * 0.30);
    legRLift = Math.max(0, pLegR.y * 0.08);
  }

  // 2c. High-speed 90° Side-Profile Sprint transition when racing across playground
  const wantSprintTurn = (pgState && pgState.grounded && pgState.state === 'WALK' && pgState.sprintBlend > 0.28)
    ? pgState.facing * 90.0
    : 0.0;
  const turnRate = wantSprintTurn !== 0 ? 14.5 : 13.0;
  sprintTurnSmooth += (wantSprintTurn - sprintTurnSmooth) * (debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-turnRate * dt)));
  if (Math.abs(sprintTurnSmooth) < 0.25 && wantSprintTurn === 0) sprintTurnSmooth = 0;
  if (Math.abs(sprintTurnSmooth) > 0.01 && manualTurnDeg === 0) {
    modeTurnDeg = sprintTurnSmooth;
  }

  // Smooth exponential pose-channel blending (eliminates all 1-frame sit/walk/mode snaps!)
  const pLerp = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-13.5 * dt));
  const pSlow = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-9.5 * dt));
  poseSmooth.sitDrop += (sitDropY - poseSmooth.sitDrop) * pSlow;
  poseSmooth.hopY += (hopY - poseSmooth.hopY) * (debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-20.0 * dt)));
  poseSmooth.legLStride += (legLStrideX - poseSmooth.legLStride) * pLerp;
  poseSmooth.legRStride += (legRStrideX - poseSmooth.legRStride) * pLerp;
  poseSmooth.legLLift += (legLLift - poseSmooth.legLLift) * pLerp;
  poseSmooth.legRLift += (legRLift - poseSmooth.legRLift) * pLerp;
  poseSmooth.legLScale += (legLScale - poseSmooth.legLScale) * pLerp;
  poseSmooth.legRScale += (legRScale - poseSmooth.legRScale) * pLerp;
  poseSmooth.legLScaleY += (legLScaleY - poseSmooth.legLScaleY) * pLerp;
  poseSmooth.legRScaleY += (legRScaleY - poseSmooth.legRScaleY) * pLerp;
  poseSmooth.armLStretch += (armLStretch - poseSmooth.armLStretch) * pLerp;
  poseSmooth.armRStretch += (armRStretch - poseSmooth.armRStretch) * pLerp;
  poseSmooth.modeTurnYaw += (modeTurnYaw - poseSmooth.modeTurnYaw) * pSlow;
  poseSmooth.modeBodyX += (modeBodyX - poseSmooth.modeBodyX) * pSlow;
  poseSmooth.modeBodyZ += (modeBodyZ - poseSmooth.modeBodyZ) * pSlow;
  poseSmooth.modeTilt += (modeTilt - poseSmooth.modeTilt) * pSlow;

  // Root placement, tumble tilt & platform-aware studio shadow
  if (pgState) {
    chibiRoot.position.set(pgState.x, pgState.footY + (0.84 + poseSmooth.hopY + poseSmooth.sitDrop) * chibiScale, 0);
    chibiRoot.rotation.z = pgState.tumbleAngle || 0;
    shadowMesh.position.set(pgState.x, pgState.shadowY + 0.005, 0);
    const shScale = Math.max(0.36, 1.0 - (pgState.heightAboveShadow + poseSmooth.hopY * chibiScale) * 0.46) * chibiScale * (pgState.state === 'SIT' ? 0.86 : 1.0);
    shadowMesh.scale.set(shScale, shScale, 1);
  } else {
    chibiRoot.position.set(rx, ry + poseSmooth.hopY + poseSmooth.sitDrop, 0);
    chibiRoot.rotation.z = 0;
    shadowMesh.position.set(rx, -0.84, 0);
    const shScale = Math.max(0.45, 1.0 - (ry + poseSmooth.hopY) * 0.42);
    shadowMesh.scale.set(shScale, shScale, 1);
  }

  // Step body/hair springs & smooth 8-angle 360° viewpoint cross-fading!
  const sq = squishSpring.step(dt);
  const hSq = headSquishSpring.step(dt);

  const targetTurnDeg = wrapDeg(manualTurnDeg + modeTurnDeg);
  const turnDelta = wrapDeg(targetTurnDeg - smoothTurnDeg);
  prevSmoothTurnDeg = smoothTurnDeg;
  if (debugTimeOverride !== null) {
    smoothTurnDeg = targetTurnDeg;
  } else {
    smoothTurnDeg = wrapDeg(smoothTurnDeg + turnDelta * (1.0 - Math.exp(-13.5 * dt)));
  }
  const turnVelDeg = wrapDeg(smoothTurnDeg - prevSmoothTurnDeg) / Math.max(dt, 0.008);
  const spinHairWhip = THREE.MathUtils.clamp(-turnVelDeg * 0.0028, -0.55, 0.55);
  if (Math.abs(turnVelDeg) > 12) {
    ahogeSpring.impulse(THREE.MathUtils.clamp(-turnVelDeg * 0.004, -0.6, 0.6) * bounceScale);
  }

  const absDeg = Math.abs(smoothTurnDeg);
  const turnSign = smoothTurnDeg >= 0 ? 1 : -1;

  const showFront = absDeg < 30.0;
  const showSideSprint = !showFront && absDeg >= 52.0 && absDeg <= 130.0 && pgState && pgState.state === 'WALK' && pgState.sprintBlend > 0.26 && manualTurnDeg === 0;

  hipsBone.visible = showFront;
  sprintGroup.visible = showSideSprint;

  // Hide all 7 turnaround meshes first, then light up active cross-fade pair smoothly!
  const turnViews = [
    { mesh: meshTurnF45R,  mat: matTurnF45R,  tag: 'f45_r',  center: 45,  sign:  1 },
    { mesh: meshTurnF45L,  mat: matTurnF45L,  tag: 'f45_l',  center: 45,  sign: -1 },
    { mesh: meshTurnSideR, mat: matTurnSideR, tag: 'side_r', center: 90,  sign:  1 },
    { mesh: meshTurnSideL, mat: matTurnSideL, tag: 'side_l', center: 90,  sign: -1 },
    { mesh: meshTurnB135R, mat: matTurnB135R, tag: 'b135_r', center: 135, sign:  1 },
    { mesh: meshTurnB135L, mat: matTurnB135L, tag: 'b135_l', center: 135, sign: -1 },
    { mesh: meshTurnBack,  mat: matTurnBack,  tag: 'back',   center: 180, sign:  0 },
  ];
  for (const tv of turnViews) {
    tv.mesh.visible = false;
    tv.mat.uniforms.uOpacity.value = 0.0;
  }

  const frontDegYaw = THREE.MathUtils.clamp(smoothTurnDeg / 30.0, -1.05, 1.05);
  const turnYaw = THREE.MathUtils.clamp((showFront ? frontDegYaw : 0.0) + poseSmooth.modeTurnYaw, -1.05, 1.05);
  let dominantTurnTag = 'back';

  if (showFront) {
    const fFrac = Math.min(1.0, absDeg / 30.0);
    hipsBone.scale.set(1.0 - fFrac * fFrac * 0.08, 1.0, 1.0);
  } else if (showSideSprint) {
    // High-energy articulated 90° anime sprint cycle with integrated speed-coupled stride phase!
    const f = pgState.facing >= 0 ? 1 : -1;
    dominantTurnTag = f < 0 ? 'side_l' : 'side_r';
    sprintPhase += dt * (6.8 + Math.abs(pgState.vx) * 2.3);
    const spPh = debugTimeOverride !== null ? t * 11.8 : sprintPhase;
    const sCycle = Math.sin(spPh);
    const cCycle = Math.cos(spPh);
    const dashBob = Math.abs(Math.sin(spPh)) * 0.042;
    const legF = sCycle * 0.56;
    const legB = -sCycle * 0.54;

    sprintGroup.scale.set(f, 1.0, 1.0);
    sprintBodyBone.position.set(bodyLocalX, bodyLocalY + dashBob, 0);
    sprintBodyBone.rotation.z = -0.145 - Math.abs(sCycle) * 0.025;

    sprintLegFBone.rotation.z = legF;
    sprintLegBBone.rotation.z = legB;
    matSprintLegF.uniforms.uKneeBend.value = THREE.MathUtils.clamp(-legF * 0.85 + Math.max(0, cCycle) * 0.45, 0, 1.15);
    matSprintLegB.uniforms.uKneeBend.value = THREE.MathUtils.clamp(-legB * 0.85 + Math.max(0, -cCycle) * 0.45, 0, 1.15);
    matSprintLegF.uniforms.uAnklePitch.value = THREE.MathUtils.clamp(cCycle * 0.55, -0.6, 0.8);
    matSprintLegB.uniforms.uAnklePitch.value = THREE.MathUtils.clamp(-cCycle * 0.55, -0.6, 0.8);

    sprintArmFBone.rotation.z = -legF * 0.96;
    sprintArmBBone.rotation.z = -legB * 0.92;

    const tailActivePull = f > 0 ? pTailL : pTailR;
    matSprintBody.uniforms.uTime.value = t * 1.9;
    matSprintBody.uniforms.uBreath.value = breath;
    matSprintBody.uniforms.uSwayL.value = tailL1.value - 0.58 - Math.sin(spPh - 0.5) * 0.24;
    matSprintBody.uniforms.uSwayR.value = tailR1.value;
    matSprintBody.uniforms.uAhoge.value = ahogeSpring.value + Math.sin(spPh) * 0.6;
    matSprintBody.uniforms.uLeanX.value = -0.15;
    matSprintBody.uniforms.uPullL.value.set(tailActivePull.x * f, tailActivePull.y);
    matSprintBody.uniforms.uPullAhoge.value.set(pAhoge.x * f, pAhoge.y);
  } else {
    // Seamless 8-angle cross-fade weights across 45° <-> 90° <-> 135° <-> 180° (zero hard pop!)
    const FADE = 9.5;
    const b1 = smoothstep01(67.5 - FADE, 67.5 + FADE, absDeg);
    const b2 = smoothstep01(112.5 - FADE, 112.5 + FADE, absDeg);
    const b3 = smoothstep01(157.5 - FADE, 157.5 + FADE, absDeg);
    const w45  = 1.0 - b1;
    const w90  = b1 * (1.0 - b2);
    const w135 = b2 * (1.0 - b3);
    const w180 = b3;

    const weights = [
      { tv: turnSign > 0 ? turnViews[0] : turnViews[1], w: w45 },
      { tv: turnSign > 0 ? turnViews[2] : turnViews[3], w: w90 },
      { tv: turnSign > 0 ? turnViews[4] : turnViews[5], w: w135 },
      { tv: turnViews[6],                               w: w180 },
    ];
    let bestW = -1;
    for (const { tv, w } of weights) {
      if (w > bestW) { bestW = w; dominantTurnTag = tv.tag; }
      if (w < 0.01) continue;
      tv.mesh.visible = true;
      tv.mesh.renderOrder = w >= 0.5 ? Z.TURN_FRONT : Z.TURN_BACK;
      const angOff = (tv.center === 180 ? (180.0 - absDeg) : (absDeg - tv.center)) / 26.0;
      const offSign = tv.center === 180 ? turnSign : -turnSign;
      tv.mesh.scale.set(1.0 - Math.min(1.0, angOff * angOff) * 0.08, 1.0, 1.0);
      tv.mesh.rotation.z = offSign * angOff * 0.024;
      // Gamma-compensated alpha keeps total silhouette crisp & opaque during 50/50 transitions
      tv.mat.uniforms.uOpacity.value = Math.min(1.0, Math.pow(w, 0.62));
      tv.mat.uniforms.uTime.value = t;
      tv.mat.uniforms.uBreath.value = breath;
      tv.mat.uniforms.uSwayL.value = tailL1.value + spinHairWhip;
      tv.mat.uniforms.uSwayR.value = tailR1.value + spinHairWhip;
      tv.mat.uniforms.uAhoge.value = ahogeSpring.value;
      const leanSign = tv.center >= 135 ? -1 : 1;
      tv.mat.uniforms.uLeanX.value = bodySmooth.x * 0.38 * leanSign + angOff * 0.14 * turnSign;
      tv.mat.uniforms.uPullL.value.set(pTailL.x, pTailL.y);
      tv.mat.uniforms.uPullR.value.set(pTailR.x, pTailR.y);
      tv.mat.uniforms.uPullAhoge.value.set(pAhoge.x, pAhoge.y);
    }
  }

  // Step Live2D vowel viseme & expressive talking head/eye engine BEFORE head/body/eye transforms
  const ls = lipSync.step(dt, debugTimeOverride !== null);
  const talkPoseScale = (pickedUp || activeMode === 'dance') ? 0.35 : 1.0;

  bodyBendSpring.target = bodySmooth.x * parallaxScale + poseSmooth.modeBodyX + (showFront ? frontDegYaw * 0.25 : 0) + ls.talkBodySway * talkPoseScale;
  const bodyX = THREE.MathUtils.clamp(bodyBendSpring.step(dt), -1.35, 1.35);
  const bodyY = THREE.MathUtils.clamp(bodySmooth.y * parallaxScale, -1.2, 1.2);
  const bodyZ = THREE.MathUtils.clamp(bodyX * 0.65 + poseSmooth.modeBodyZ, -1.35, 1.35);
  const angleX = THREE.MathUtils.clamp(headSmooth.x * parallaxScale + turnYaw * 0.96 + ls.talkHeadYaw * talkPoseScale, -1.30, 1.30);
  const angleY = THREE.MathUtils.clamp(headSmooth.y * parallaxScale + breathLag * 0.035 + ls.talkHeadPitch * talkPoseScale, -1.2, 1.2);

  headTiltSpring.target = -angleX * 0.095 + poseSmooth.modeTilt + breathLag * 0.012 + ls.talkHeadTilt * talkPoseScale;
  const headZ = headTiltSpring.step(dt);
  const bangsSway = bangsSpring.step(dt);
  const armLSway = armLSpring.step(dt);
  const armRSway = armRSpring.step(dt);
  const ah = ahogeSpring.step(dt);

  tailL1.target = -bodyX * 0.12 - turnYaw * 0.18 - danceTailFlare;
  tailR1.target = -bodyX * 0.12 - turnYaw * 0.18 + danceTailFlare;
  const tL1 = tailL1.step(dt);
  const tR1 = tailR1.step(dt);
  tailL2.target = tL1 * 1.25;
  tailR2.target = tR1 * 1.25;
  const tL2 = tailL2.step(dt);
  const tR2 = tailR2.step(dt);

  // Apply Live2D deformations across bone hierarchy
  groundPivot.scale.set(1.0 + sq * 0.085, 1.0 - sq * 0.075, 1.0);

  const grounded = (!forceUngrounded && !pickedUp && hopY < 0.015) ? 1.0 : 0.0;
  const hipShiftX = bodyX * 0.044 * (grounded > 0.5 ? 1.0 : 0.45);
  const hipShiftY = (-Math.abs(bodyX) * 0.015 + bodyY * 0.016) * grounded;
  hipsBone.position.set(hipShiftX, HIPS_BASE_Y + hipShiftY, 0);
  hipsBone.rotation.z = -bodyX * 0.036;

  const jLerp = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-14.0 * dt));
  legWarpUniforms.uHipShiftX.value = hipShiftX;
  legWarpUniforms.uHipShiftY.value = hipShiftY;
  legWarpUniforms.uGrounded.value += (grounded - legWarpUniforms.uGrounded.value) * (debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-16.0 * dt)));

  meshLegL.visible = legLMode === 'stand';
  walkLegL.contactMesh.visible = legLMode === 'walk_contact';
  walkLegL.passingMesh.visible = legLMode === 'walk_passing';
  walkLegL.pushMesh.visible    = legLMode === 'walk_push';
  walkLegL.sitMesh.visible     = legLMode === 'sit';
  walkLegL.danceKickMesh.visible = legLMode === 'dance_kick';
  walkLegL.contactMesh.renderOrder = walkLegL.passingMesh.renderOrder = walkLegL.pushMesh.renderOrder = legLOrder;
  walkLegL.setTint(legLOrder === Z.LEG_BACK ? 0.84 : 1.0);

  meshLegR.visible = legRMode === 'stand';
  walkLegR.contactMesh.visible = legRMode === 'walk_contact';
  walkLegR.passingMesh.visible = legRMode === 'walk_passing';
  walkLegR.pushMesh.visible    = legRMode === 'walk_push';
  walkLegR.sitMesh.visible     = legRMode === 'sit';
  walkLegR.danceKickMesh.visible = legRMode === 'dance_kick';
  walkLegR.contactMesh.renderOrder = walkLegR.passingMesh.renderOrder = walkLegR.pushMesh.renderOrder = legROrder;
  walkLegR.setTint(legROrder === Z.LEG_BACK ? 0.84 : 1.0);

  const turnStanceX = activeMode === 'walk' ? 0.0 : turnYaw * 0.018;
  legLBone.position.set(LEG_L_BASE.x + poseSmooth.legLStride + turnStanceX * (turnYaw > 0 ? 0.5 : 1.1), LEG_L_BASE.y + poseSmooth.legLLift, 0);
  legRBone.position.set(LEG_R_BASE.x + poseSmooth.legRStride + turnStanceX * (turnYaw < 0 ? 0.5 : 1.1), LEG_R_BASE.y + poseSmooth.legRLift, 0);
  legLBone.scale.set(poseSmooth.legLScale * legFaceSign, poseSmooth.legLScale * poseSmooth.legLScaleY, 1);
  legRBone.scale.set(poseSmooth.legRScale * legFaceSign, poseSmooth.legRScale * poseSmooth.legRScaleY, 1);
  matLegL.uniforms.uScaleX.value = 1.0 + Math.max(0, turnYaw) * 0.04 - Math.max(0, -turnYaw) * 0.14;
  matLegR.uniforms.uScaleX.value = 1.0 + Math.max(0, -turnYaw) * 0.04 - Math.max(0, turnYaw) * 0.14;
  legLBone.rotation.z += (legLRot - legLBone.rotation.z) * jLerp;
  legRBone.rotation.z += (legRRot - legRBone.rotation.z) * jLerp;
  matLegL.uniforms.uKneeBend.value += (kneeLTarget - matLegL.uniforms.uKneeBend.value) * jLerp;
  matLegR.uniforms.uKneeBend.value += (kneeRTarget - matLegR.uniforms.uKneeBend.value) * jLerp;
  matLegL.uniforms.uAnklePitch.value += (ankleLTarget - matLegL.uniforms.uAnklePitch.value) * jLerp;
  matLegR.uniforms.uAnklePitch.value += (ankleRTarget - matLegR.uniforms.uAnklePitch.value) * jLerp;

  torsoWarpUniforms.uBodyX.value = bodyX;
  torsoWarpUniforms.uBodyY.value = bodyY;
  torsoWarpUniforms.uBodyZ.value = bodyZ;
  torsoWarpUniforms.uTurnYaw.value = turnYaw;
  torsoWarpUniforms.uBreath.value = breath;
  torsoBone.rotation.z = -bodyX * 0.068 - poseSmooth.modeBodyZ * 0.04;

  const shLOff = evalTorsoWarpOffset(ARM_L_BASE.x, 0.14, 0.72, bodyX, bodyY, bodyZ, turnYaw, breath);
  const shROff = evalTorsoWarpOffset(ARM_R_BASE.x, 0.86, 0.72, bodyX, bodyY, bodyZ, turnYaw, breath);
  armLBone.position.set(ARM_L_BASE.x + shLOff.dx + turnYaw * 0.018, ARM_L_BASE.y + shLOff.dy + breathLag * 0.004, 0);
  armRBone.position.set(ARM_R_BASE.x + shROff.dx + turnYaw * 0.018, ARM_R_BASE.y + shROff.dy + breathLag * 0.004, 0);
  matArmL.uniforms.uScaleX.value = 1.0 + Math.max(0, turnYaw) * 0.04 - Math.max(0, -turnYaw) * 0.18;
  matArmR.uniforms.uScaleX.value = 1.0 + Math.max(0, -turnYaw) * 0.04 - Math.max(0, turnYaw) * 0.18;

  const showCheerL = useCheerArmL && armLPullMag <= 0.03;
  const showCheerR = useCheerArmR && armRPullMag <= 0.03;
  const showShyL = useWaveArmL && waveHandLPose === 'shy' && !showCheerL && armLPullMag <= 0.03;
  const showShyR = useWaveArmR && waveHandRPose === 'shy' && !showCheerR && armRPullMag <= 0.03;
  const showSpecialL = showCheerL || showShyL;
  const showSpecialR = showCheerR || showShyR;
  const showWalkL = useWalkArms && !useWaveArmL && !showSpecialL && armLPullMag <= 0.03;
  const showWalkR = useWalkArms && !useWaveArmR && !showSpecialR && armRPullMag <= 0.03;
  const showWaveL = useWaveArmL && !showSpecialL && armLPullMag <= 0.03;
  const showWaveR = useWaveArmR && !showSpecialR && armRPullMag <= 0.03;

  meshArmL.visible = !showWaveL && !showWalkL && !showSpecialL;
  walkArmL.visible = showWalkL;
  walkArmL.scale.set(walkArmSign, 1, 1);
  walkArmL.renderOrder = walkArmSign > 0 ? Z.ARM_NEAR : Z.ARM_BACK;
  matWalkArmL.uniforms.uTint.value = walkArmSign > 0 ? 1.0 : 0.85;
  cheerArmL.visible = showCheerL;
  shyUpperArmL.visible = showShyL;
  shyForeArmL.visible = showShyL;
  waveArmL.grp.visible = showWaveL;
  if (showWaveL) waveArmL.setHandPose(waveHandLPose);

  meshArmR.visible = !showWaveR && !showWalkR && !showSpecialR;
  walkArmR.visible = showWalkR;
  walkArmR.scale.set(walkArmSign, 1, 1);
  walkArmR.renderOrder = walkArmSign > 0 ? Z.ARM_BACK : Z.ARM_NEAR;
  matWalkArmR.uniforms.uTint.value = walkArmSign > 0 ? 0.85 : 1.0;
  cheerArmR.visible = showCheerR;
  shyUpperArmR.visible = showShyR;
  shyForeArmR.visible = showShyR;
  waveArmR.grp.visible = showWaveR;
  if (showWaveR) waveArmR.setHandPose(waveHandRPose);

  const shySymmetric = showShyL && showShyR;
  armLBone.rotation.z += ((shySymmetric ? armLBaseRot : armLBaseRot + bodyX * 0.13 + armLSway * 0.35) - armLBone.rotation.z) * jLerp;
  armRBone.rotation.z += ((shySymmetric ? armRBaseRot : armRBaseRot + bodyX * 0.13 + armRSway * 0.35) - armRBone.rotation.z) * jLerp;
  armLBone.scale.set(1.0 + (poseSmooth.armLStretch - 1.0) * 0.35, poseSmooth.armLStretch, 1.0);
  armRBone.scale.set(1.0 + (poseSmooth.armRStretch - 1.0) * 0.35, poseSmooth.armRStretch, 1.0);
  waveArmL.handBone.rotation.z += (waveHandLRot - waveArmL.handBone.rotation.z) * jLerp;
  waveArmR.handBone.rotation.z += (waveHandRRot - waveArmR.handBone.rotation.z) * jLerp;
  matArmL.uniforms.uElbowBend.value += (elbowLTarget - matArmL.uniforms.uElbowBend.value) * jLerp;
  matArmR.uniforms.uElbowBend.value += (elbowRTarget - matArmR.uniforms.uElbowBend.value) * jLerp;
  matArmL.uniforms.uWristFlex.value += (wristLTarget - matArmL.uniforms.uWristFlex.value) * jLerp;
  matArmR.uniforms.uWristFlex.value += (wristRTarget - matArmR.uniforms.uWristFlex.value) * jLerp;

  // Head & neck bridge
  const neckOff = evalTorsoWarpOffset(0, 0.50, 0.85, bodyX, bodyY, bodyZ, turnYaw, breath);
  const headPullX = angleX * 0.020;
  const headPullY = angleY * 0.015;
  neckBridgeUniforms.uHeadPullX.value = headPullX;
  neckBridgeUniforms.uHeadPullY.value = headPullY;
  headBone.position.set(neckOff.dx + headPullX, HEAD_BASE_Y + neckOff.dy + headPullY, 0);
  headBone.rotation.z = headZ + (pCheekL.x + pCheekR.x) * -0.10 + (pTailL.x + pTailR.x) * -0.14;
  headBone.scale.set(1.0 + hSq * 0.11, 1.0 - hSq * 0.10, 1.0);

  headWarpUniforms.uAngleX.value = angleX;
  headWarpUniforms.uAngleY.value = angleY;
  headWarpUniforms.uBangsSway.value = bangsSway;
  headWarpUniforms.uTime.value = t;
  headWarpUniforms.uCheekPullL.value.set(pCheekL.x, pCheekL.y);
  headWarpUniforms.uCheekPullR.value.set(pCheekR.x, pCheekR.y);

  // Facial features & 14 expression interpolation (with per-expression blush styles, cheek puff & forehead gloom!)
  const cfg = EXPR_CFG[targetExpr];
  const eLerp = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-13.5 * dt));
  const bLerp = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-6.2 * dt));
  for (const ch of [
    'openL', 'openR', 'happy', 'star', 'squint', 'dizzy', 'hearts', 'teary', 'sleepyEye',
    'fxPuff', 'fxZzz', 'fxHearts', 'fxSparkles',
    'browLift', 'browTiltL', 'browTiltR', 'pupil',
    'blushBridge', 'blushHatch', 'blushWarm', 'cheekPuff', 'gloom',
  ]) {
    exprState[ch] += (cfg[ch] - exprState[ch]) * (ch.startsWith('blush') || ch === 'gloom' ? bLerp : eLerp);
  }
  const sweatGoal = Math.max(cfg.sweat, bodyPull.activePart && (bodyPull.activePart.startsWith('cheek') || bodyPull.activePart.startsWith('arm')) ? 1.0 : 0.0);
  exprState.sweat += (sweatGoal - exprState.sweat) * eLerp;

  const effBlushTarget = extraBlushEnabled ? Math.max(blushTarget, 0.90) : blushTarget;
  headWarpUniforms.uBlush.value += (effBlushTarget - headWarpUniforms.uBlush.value) * bLerp;
  headWarpUniforms.uBlushBridge.value = extraBlushEnabled ? Math.max(exprState.blushBridge, 0.72) : exprState.blushBridge;
  headWarpUniforms.uBlushHatch.value = extraBlushEnabled ? Math.max(exprState.blushHatch, 0.75) : exprState.blushHatch;
  headWarpUniforms.uBlushWarm.value = extraBlushEnabled ? exprState.blushWarm * 0.25 : exprState.blushWarm;
  headWarpUniforms.uCheekPuff.value = exprState.cheekPuff;
  headWarpUniforms.uGloom.value = exprState.gloom;

  const eyeParX = angleX * 0.032;
  const eyeParY = angleY * 0.024;
  const eyeLScaleX = THREE.MathUtils.clamp(1.0 + angleX * 0.065 - Math.max(0, -angleX) * 0.075, 0.84, 1.06);
  const eyeRScaleX = THREE.MathUtils.clamp(1.0 - angleX * 0.065 - Math.max(0, angleX) * 0.075, 0.84, 1.06);
  eyeL.grp.position.set(fpEyeL.x + eyeParX, fpEyeL.y + eyeParY - angleX * 0.005, 0);
  eyeR.grp.position.set(fpEyeR.x + eyeParX, fpEyeR.y + eyeParY + angleX * 0.005, 0);
  eyeL.grp.scale.set(eyeLScaleX, 1.0, 1.0);
  eyeR.grp.scale.set(eyeRScaleX, 1.0, 1.0);

  const browParX = angleX * 0.034;
  const browParY = angleY * 0.028 + (exprState.browLift + ls.browBounce) * 0.016;
  browLGroup.position.set(fpBrowL.x + browParX, fpBrowL.y + browParY + (1.0 - exprState.openL) * (1.0 - exprState.happy) * -0.006, 0);
  browRGroup.position.set(fpBrowR.x + browParX, fpBrowR.y + browParY + (1.0 - exprState.openR) * (1.0 - exprState.happy) * -0.006, 0);
  browLGroup.rotation.z = exprState.browTiltL;
  browRGroup.rotation.z = exprState.browTiltR;
  browLGroup.scale.set(eyeLScaleX, 1.0, 1.0);
  browRGroup.scale.set(eyeRScaleX, 1.0, 1.0);

  // Upper-lip-anchored talking mouth + subtle organic jaw stretch & expression cross-fade!
  const mouthShiverX = (cfg.mouth === 'wobble' && ls.blend < 0.5 ? Math.sin(t * 38.0) * 0.0028 : 0);
  const puffBreath = exprState.cheekPuff * (1.0 - ls.blend) * (0.04 + breath * 0.025);
  const jawDropY = -ls.openness * ls.blend * 0.0035;
  mouthGroup.position.set(
    fpMouth.x + angleX * 0.038 + mouthShiverX,
    fpMouth.y + angleY * 0.022 - exprState.cheekPuff * (1.0 - ls.blend) * 0.004 + jawDropY,
    0,
  );
  mouthGroup.scale.set(
    (1.0 - Math.abs(angleX) * 0.05 + puffBreath) * ls.jawScaleX,
    (1.0 + breath * 0.025 + puffBreath * 0.5) * ls.jawScaleY,
    1.0,
  );
  Object.entries(mouthMats).forEach(([k, mat]) => {
    const exprGoal = (k === cfg.mouth ? 1.0 : 0.0) * (1.0 - ls.blend);
    mat.uniforms.uOpacity.value += (exprGoal - mat.uniforms.uOpacity.value) * (ls.blend > 0.05 ? Math.min(1.0, eLerp * 1.45) : eLerp);
  });
  VISEMES.forEach((v) => {
    visemeMats[v].uniforms.uOpacity.value = ls.weights[v] * ls.blend;
  });

  if (revertTimer > 0) {
    revertTimer -= dt;
    if (revertTimer <= 0 && !pickedUp && !bodyPull.activePart && activeMode === 'idle') {
      setExpression('relaxed', 0);
    }
  }
  if (ls.talkShinePulse) {
    eyeShineSpringY.impulse(-0.085 * bounceScale);
  }
  if (autoBlinkEnabled && blinkProgress < 0 && (t >= nextBlinkAt || ls.talkBlinkPulse)) blinkProgress = 0;
  if (blinkProgress >= 0) {
    blinkProgress += dt / 0.175;
    if (blinkProgress >= 1.0) {
      blinkProgress = -1;
      currentBlink = 0;
      eyeShineSpringY.impulse(0.14 * bounceScale);
      nextBlinkAt = t + (Math.random() < 0.22 ? 0.24 : 2.6 + Math.random() * 2.4);
    } else if (blinkProgress < 0.34) {
      // Natural fast eyelid close
      currentBlink = Math.pow(blinkProgress / 0.34, 0.78);
    } else if (blinkProgress < 0.48) {
      // Soft closed hold
      currentBlink = 1.0;
    } else {
      // Graceful slow ease-out eyelid open
      const u = (blinkProgress - 0.48) / 0.52;
      currentBlink = Math.cos(u * Math.PI * 0.5);
    }
  }
  const effectiveBlink = debugBlinkOverride !== null ? debugBlinkOverride : currentBlink;

  const shJigX = THREE.MathUtils.clamp(eyeShineSpringX.step(dt), -0.025, 0.025);
  const shJigY = THREE.MathUtils.clamp(eyeShineSpringY.step(dt), -0.025, 0.025);
  const pupilScale = exprState.pupil + Math.sin(t * 2.15) * 0.022 + headWarpUniforms.uBlush.value * 0.045;
  const gx = THREE.MathUtils.clamp(eyeSmooth.x * 0.95 + turnYaw * 0.45 + ls.talkGazeX, -1, 1);
  const gy = THREE.MathUtils.clamp(eyeSmooth.y * 0.85 + (activeMode === 'shy' ? -0.35 : 0.0) + ls.talkGazeY, -1, 1);

  const comicEyeMix = Math.min(1.0, exprState.squint + exprState.dizzy + exprState.sleepyEye);
  const openBaseOpacity = Math.max(0.0, 1.0 - comicEyeMix);
  const hPulse = 1.0 + Math.sin(t * 6.8) * 0.08;
  const tearShiver = Math.sin(t * 14.0) * 0.003;
  const allowTalkEyeSoft = targetExpr === 'relaxed' || targetExpr === 'starry' || targetExpr === 'smug' || targetExpr === 'hearts';
  const allowTalkWink = targetExpr === 'relaxed' || targetExpr === 'starry' || targetExpr === 'smug';

  for (const [eye, openCh, sign] of [[eyeL, exprState.openL, 1], [eyeR, exprState.openR, -1]]) {
    const softLid = (allowTalkEyeSoft && openCh > 0.5) ? (1.0 - ls.talkEyeSoft) : 1.0;
    const talkWink = (sign === 1 && allowTalkWink && openCh > 0.5) ? ls.talkWinkL : 0.0;
    const openVal = Math.max(0.0, openCh * manualEyeOpen * (1.0 - effectiveBlink) * softLid * (1.0 - talkWink));
    eye.eyeMat.uniforms.uGaze.value.set(gx, gy);
    eye.eyeMat.uniforms.uShineJiggle.value.set(shJigX, shJigY);
    eye.eyeMat.uniforms.uPupilScale.value = pupilScale;
    eye.eyeMat.uniforms.uOpenness.value = openVal;
    eye.eyeMat.uniforms.uHappyMix.value = exprState.happy;
    eye.eyeMat.uniforms.uStarMix.value = exprState.star;
    eye.eyeMat.uniforms.uOpacity.value = openBaseOpacity;

    eye.squintMat.uniforms.uOpacity.value = exprState.squint;
    eye.dizzyMat.uniforms.uOpacity.value = exprState.dizzy;
    eye.dizzyMesh.rotation.z = t * 4.5 * sign;

    eye.sleepyMat.uniforms.uOpacity.value = exprState.sleepyEye;
    eye.sleepyMesh.position.set(0.0, -0.006 - breath * 0.003, 0);

    eye.heartMat.uniforms.uOpacity.value = exprState.hearts * openBaseOpacity * Math.min(1.0, openVal * 2.0);
    eye.heartMesh.scale.set(hPulse, hPulse, 1);
    eye.heartMesh.position.set(0.014 * sign + gx * 0.022, -0.006 + gy * 0.016, 0);

    eye.tearMat.uniforms.uOpacity.value = exprState.teary * openBaseOpacity;
    eye.tearMesh.position.set(-0.018 * sign, -0.044 + tearShiver * sign, 0);
  }

  // Animated Google Flow Studio Comic FX Overlays
  matSweatdrop.uniforms.uOpacity.value = exprState.sweat;
  sweatdropMesh.position.set(0.245 + angleX * 0.025, 0.445 + angleY * 0.015 - ((t * 0.035) % 0.028), 0);

  const puffPhase = (t * 1.45) % 1.0;
  matFxPuff.uniforms.uOpacity.value = exprState.fxPuff * (0.90 + 0.10 * Math.sin(t * 4.2));
  fxPuffMesh.position.set(0.45 + angleX * 0.02 + puffPhase * 0.030, 0.36 + angleY * 0.01 + Math.sin(t * 3.8) * 0.010, 0);
  fxPuffMesh.scale.setScalar(0.92 + Math.sin(t * 4.2) * 0.08);

  const zFloat = Math.sin(t * 1.9);
  matFxZzz.uniforms.uOpacity.value = exprState.fxZzz * (0.88 + 0.12 * Math.sin(t * 2.1));
  fxZzzMesh.position.set(0.49 + angleX * 0.015 + zFloat * 0.014, 0.68 + angleY * 0.01 + ((t * 0.04) % 0.055), 0);
  fxZzzMesh.rotation.z = zFloat * 0.06;

  const hBob = Math.sin(t * 3.4);
  matFxHearts.uniforms.uOpacity.value = exprState.fxHearts * (0.92 + 0.08 * Math.sin(t * 4.5));
  fxHeartsMesh.position.set(-0.50 + angleX * 0.018, 0.68 + angleY * 0.015 + hBob * 0.024, 0);
  fxHeartsMesh.scale.setScalar(0.95 + Math.sin(t * 5.2) * 0.07);

  const sTwinkle = Math.sin(t * 5.6);
  matFxSparkles.uniforms.uOpacity.value = exprState.fxSparkles * (0.86 + 0.14 * sTwinkle);
  fxSparklesMesh.position.set(0.50 + angleX * 0.018, 0.68 + angleY * 0.015 + Math.sin(t * 2.9) * 0.018, 0);
  fxSparklesMesh.scale.setScalar(0.93 + sTwinkle * 0.09);

  // Beat-synced floating musical notes FX during Cute Dance (clear of twin-tail bows & hearts!)
  const musicGoal = (activeMode === 'dance' && exprState.fxHearts < 0.25) ? 1.0 : 0.0;
  fxMusicOpacity += (musicGoal - fxMusicOpacity) * eLerp;
  const mBeat = Math.sin(t * 6.283);
  matFxMusic.uniforms.uOpacity.value = fxMusicOpacity * (0.88 + 0.12 * Math.sin(t * 4.8));
  fxMusicMesh.position.set(-0.55 + angleX * 0.018 + Math.sin(t * 3.1) * 0.016, 0.71 + angleY * 0.015 + mBeat * 0.022, 0);
  fxMusicMesh.rotation.z = Math.sin(t * 3.14) * 0.11;
  fxMusicMesh.scale.setScalar(0.94 + Math.abs(mBeat) * 0.09);

  // Pulsing anime red anger vein cross-pop FX (💢) during angry tease reactions & Flip Off mode!
  const angerGoal = showAngerVein ? 1.0 : 0.0;
  fxAngerOpacity += (angerGoal - fxAngerOpacity) * eLerp;
  const aPulse = Math.abs(Math.sin(t * 10.5));
  matFxAnger.uniforms.uOpacity.value = fxAngerOpacity;
  fxAngerMesh.position.set(0.49 + angleX * 0.020, 0.66 + angleY * 0.015 + aPulse * 0.014, 0);
  fxAngerMesh.rotation.z = -0.10 + Math.sin(t * 21.0) * 0.05;
  fxAngerMesh.scale.setScalar(0.88 + aPulse * 0.24);

  // Ahoge & anchored curved twin-tails
  const ahPullMag = Math.hypot(pAhoge.x, pAhoge.y);
  ahogeBone.position.set(-2 * PX + angleX * 0.016, 230 * PX + angleY * 0.010, 0);
  ahogeBone.rotation.z = ah * 0.30 + Math.sin(t * 3.1) * 0.05 - pAhoge.x * 0.85;
  ahogeBone.scale.set(1.0 - Math.min(0.15, ahPullMag * 0.16), 1.0 + Math.min(0.58, ahPullMag * 0.65), 1.0);

  tailLBone.position.set(-102 * PX - angleX * 0.020, 194 * PX - angleY * 0.010, 0);
  tailRBone.position.set( 102 * PX - angleX * 0.020, 194 * PX - angleY * 0.010, 0);
  tailLBone.scale.set(1.0 + Math.max(0, turnYaw) * 0.04 - Math.max(0, -turnYaw) * 0.14, 1.0, 1.0);
  tailRBone.scale.set(1.0 + Math.max(0, -turnYaw) * 0.04 - Math.max(0, turnYaw) * 0.14, 1.0, 1.0);
  tailLBone.rotation.z = -headZ * 0.28 + tL1 * 0.24 + THREE.MathUtils.clamp(pTailL.x * 0.15, -0.22, 0.22);
  tailRBone.rotation.z = -headZ * 0.28 + tR1 * 0.24 + THREE.MathUtils.clamp(pTailR.x * 0.15, -0.22, 0.22);

  for (const [mat, s1, s2, pull] of [[matTailL, tL1, tL2, pTailL], [matTailR, tR1, tR2, pTailR]]) {
    mat.uniforms.uTime.value = t;
    mat.uniforms.uSway1.value = s1;
    mat.uniforms.uSway2.value = s2;
    mat.uniforms.uAngleX.value = angleX;
    mat.uniforms.uAngleY.value = angleY;
    mat.uniforms.uPullVec.value.set(pull.x, pull.y);
  }

  // Floating star sparkles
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

  // Update body-part hitboxes across all 8 angles (360°) & render ONE unified overlay pass per frame
  scene.updateMatrixWorld(true);
  if (hipsBone.visible) {
    bodyPull.updateZones({ ahogeBone, headBone, armLBone, armRBone, legLBone, legRBone, tailLBone, tailRBone, torsoBone }, chibiScale);
  } else {
    bodyPull.updateTurnZones(dominantTurnTag, turnHitAnchor, chibiScale);
  }
  playground.clearHitboxCanvas();
  const toScreen = (wx, wy) => playground.worldToScreen(wx, wy, camState);
  if (playground.showHitboxes) {
    if (pgState) playground.drawHitboxes(camState);
    bodyPull.drawOverlay(playground.hctx, toScreen, true);
  } else if (bodyPull.activePart) {
    bodyPull.drawOverlay(playground.hctx, toScreen, false);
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
