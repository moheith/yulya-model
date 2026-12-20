/**
 * Chibi Yulya (Unit 7) — Live2D Full-Body Interactive Showcase & Hitbox Playground.
 *
 * Clean modular entry point orchestrating:
 *  - `core/`        : WebGL2 sRGB renderer, custom Live2D/360° shaders, spring physics, math
 *  - `config/`      : Canonical scale/draw-order constants & 14 anime expression definitions
 *  - `rig/`         : 15-layer hierarchical bone rig & 48-angle (7.5°) zero-ghosting 360° turnaround
 *  - `animation/`   : Centralized state, pose machine, hand gestures, talking lip-sync, face & FX
 *  - `interaction/` : Per-part elastic body pulls, 2D physics playground, pointer controls
 *  - `ui/`          : Inspector sidebar bindings, public `window.yulya` SDK & QA debug hooks
 */
import * as THREE from 'three';
import { CAMERA_PRESETS } from './config/constants.js';
import { EXPR_CFG } from './config/expressions.js';
import { createStageRenderer } from './core/renderer.js';
import { createRigShaders } from './core/shaders.js';
import { buildYulyaRig } from './rig/buildRig.js';
import { stepTurnaround } from './rig/turnaround.js';
import { createRigState } from './animation/state.js';
import { YulyaLipSync } from './animation/lipsync.js';
import { YulyaSoundEngine } from './audio/soundEngine.js';
import { computeBasePose, smoothPoseAndPlaceRoot } from './animation/poseController.js';
import { applyGesturesAndPulls, triggerHeadpatAction, triggerAngryTeaseAction } from './animation/gestureController.js';
import { stepBlink, stepFaceAndBones } from './animation/faceController.js';
import { stepIdleLife, triggerIdleBehavior } from './animation/idleLife.js';
import { YulyaBodyPull } from './interaction/bodyPull.js';
import { YulyaPlayground } from './interaction/playground.js';
import { bindPointerControls } from './interaction/pointerController.js';
import { getDomRefs, bindInspectorUI } from './ui/inspector.js';
import { createYulyaSDK } from './ui/sdk.js';

// 1. Mount renderer, shaders, bone rig & interactive subsystems
const dom = getDomRefs();
const { renderer, scene, camera, camState, gpuRenderer, gpuShort, shadowMesh, resize } = createStageRenderer(dom.canvas);
const shaders = createRigShaders(renderer);
const rig = buildYulyaRig(scene, shaders);
const { state, springs } = createRigState();
const bodyPull = new YulyaBodyPull();
const lipSync = new YulyaLipSync();
const sound = new YulyaSoundEngine({
  onAnalyserReady: (analyser) => lipSync.connectAudioAnalyser(analyser),
});
window.addEventListener('pointerdown', () => sound.ensureUnlocked(), { passive: true });
window.addEventListener('keydown', () => sound.ensureUnlocked(), { passive: true });

function isPlaygroundActive() {
  return playground.enabled && camState.preset === 'playground';
}

// 2. High-level rig actions shared across UI, pointer input, playground callbacks & SDK
const actions = {
  setCameraPreset(preset) {
    const p = CAMERA_PRESETS[preset];
    if (!p) return;
    camState.preset = preset;
    camState.tx = p.x;
    camState.ty = p.y;
    camState.tz = p.z;
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === preset));
    playground.setEnabled(state.playgroundWanted && preset === 'playground');
  },

  setExpression(name, tempSec = 0) {
    if (!EXPR_CFG[name]) return;
    state.targetExpr = name;
    state.revertTimer = tempSec;
    state.blushTarget = EXPR_CFG[name].blush;
    if (name === 'starry') springs.eyeShineSpringY.impulse(-0.18 * state.bounceScale);
    document.querySelectorAll('[data-expr]').forEach((b) => b.classList.toggle('active', b.dataset.expr === name));
  },

  setMode(mode) {
    const wasTurn = state.activeMode === 'turn';
    state.activeMode = mode;
    state.autoWaveTimer = 0;
    if (wasTurn && mode !== 'turn') {
      dom.turnSlider.value = String(Math.round(state.manualTurnDeg));
      dom.turnValEl.textContent = `${Math.round(state.manualTurnDeg)}°`;
    }
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    if (mode === 'wave') {
      actions.setExpression('wink_l', 0); state.blushTarget = 0.55; springs.squishSpring.impulse(0.55); springs.ahogeSpring.impulse(3.8);
      sound.playVoice('wave_hi');
    } else if (mode === 'walk') {
      actions.setExpression('relaxed', 0); state.blushTarget = 0.24; springs.squishSpring.impulse(0.45); springs.ahogeSpring.impulse(2.4);
    } else if (mode === 'turn') {
      state.turnSpinDeg = 0;
      state.manualTurnDeg = 0;
      state.smoothTurnDeg = 0;
      state.prevSmoothTurnDeg = 0;
      dom.turnSlider.value = '0';
      dom.turnValEl.textContent = '0°';
      if (playground.state === 'SIT' || playground.state === 'WALK') {
        playground.state = 'IDLE';
        playground.vx = 0;
      }
      actions.setExpression('relaxed', 0); state.blushTarget = 0.20; springs.squishSpring.impulse(0.28); springs.ahogeSpring.impulse(2.0);
      sound.playSfx('whoosh', 0.72);
      sound.playVoice('dizzy_spin');
    } else if (mode === 'hop') {
      actions.setExpression('happy', 0); state.blushTarget = 0.68; rig.burstSparkles(rig.chibiRoot.position.x, rig.chibiRoot.position.y + 0.65);
      sound.playSfx('sparkle', 0.9);
      sound.playVoice('jump_hop');
    } else if (mode === 'dance') {
      state.dancePhase = 0;
      state.danceUserExprLock = false;
      actions.setExpression('relaxed', 0); state.blushTarget = 0.44; springs.squishSpring.impulse(0.85); springs.ahogeSpring.impulse(4.2);
      rig.burstSparkles(rig.chibiRoot.position.x, rig.chibiRoot.position.y + 0.55);
      sound.playSfx('sparkle', 0.95);
      sound.playVoice('dance_yay');
    } else if (mode === 'shy') {
      actions.setExpression('shy', 0); state.blushTarget = 1.0; springs.headTiltSpring.impulse(0.22);
      sound.playVoice('shy_fidget');
    } else if (mode === 'doze') {
      actions.setExpression('sleepy', 0); state.blushTarget = 0.38;
      sound.playVoice('yawn_sleepy');
    } else if (mode === 'sit') {
      state.sitKickPhase = 0;
      state.sitUserExprLock = false;
      actions.setExpression('happy', 0); state.blushTarget = 0.58;
      sound.playSfx('pop', 0.85);
      sound.playVoice('sit_comfy');
      if (playground.enabled) playground.triggerSitNow();
    } else {
      actions.setExpression('relaxed', 0);
      if (playground.state === 'SIT') playground.state = 'IDLE';
    }
  },

  setHandForm(form) {
    const valid = ['auto', 'open', 'fist', 'peace', 'point', 'flipoff', 'catpaw', 'thumbsup', 'shy'];
    const safeForm = valid.includes(form) ? form : 'auto';
    state.handFormOverride = safeForm;
    state.gestureReact.timer = 0;
    state.gestureReact.kind = 'none';
    state.gestureReact.angerVein = false;
    document.querySelectorAll('[data-hand]').forEach((b) => b.classList.toggle('active', b.dataset.hand === safeForm));
    if (safeForm === 'flipoff') {
      actions.setExpression('pouty', 0);
      state.blushTarget = 0.78;
      playground.showEmote('Fuck you! Baka!! 💢', 1.8);
      sound.playVoice('flipoff', { force: true });
      springs.squishSpring.impulse(0.8 * state.bounceScale);
      springs.ahogeSpring.impulse(5.5 * state.bounceScale);
    } else if (safeForm === 'catpaw') {
      actions.setExpression('smug', 0);
      playground.showEmote('Nyaa~ :3', 1.3);
      sound.playVoice('smug_nya', { force: true });
    } else if (safeForm === 'shy') {
      actions.setExpression('shy', 0);
      playground.showEmote('U-um... 👉👈', 1.3);
      sound.playVoice('shy_fidget', { force: true });
    } else if (safeForm === 'thumbsup') {
      actions.setExpression('happy', 0);
      playground.showEmote('Nice!! 👍', 1.3);
      sound.playSfx('sparkle', 0.8);
      sound.playVoice('headpat');
    } else if (safeForm === 'point') {
      actions.setExpression('pouty', 0);
      playground.showEmote('Hmph! Hands off! ☝', 1.3);
      sound.playVoice('tease_warn', { force: true });
    } else if (safeForm === 'peace') {
      actions.setExpression('wink_l', 0);
      playground.showEmote('Peace~ ✌', 1.3);
      sound.playSfx('sparkle', 0.8);
      sound.playVoice('wave_hi');
    }
  },

  setMouthViseme(v) {
    lipSync.setManualViseme(v);
    document.querySelectorAll('[data-viseme]').forEach((b) => b.classList.toggle('active', b.dataset.viseme === v));
    if (dom.btnTalkDemo) dom.btnTalkDemo.classList.toggle('active', lipSync.demoLoop);
  },

  speakLine(text, emoteSec = null) {
    if (lipSync.manualViseme === 'auto') {
      lipSync.speakText(text, { rate: 1.08 });
    }
    playground.showEmote(text, emoteSec !== null ? emoteSec : Math.max(1.4, lipSync.totalDuration + 0.55));
  },

  triggerHeadpat() {
    triggerHeadpatAction({ state, springs, rig, bodyPull, sound, playground, actions });
  },

  triggerAngryTease(level = 1, side = -1, part = 'cheek_l') {
    triggerAngryTeaseAction({ state, springs, sound, playground, actions }, level, side, part);
  },

  resetAll() {
    state.pickedUp = false;
    dom.btnPickup.classList.remove('active');
    bodyPull.resetAll();
    springs.posXSpring.target = 0; springs.posYSpring.target = 0;
    state.mouseTrackEnabled = true; dom.togMouse.classList.add('active');
    state.autoBlinkEnabled = true; dom.togBlink.classList.add('active');
    state.extraBlushEnabled = false; dom.togBlush.classList.remove('active');
    sound.stopVoice();
    sound.setVoiceEnabled(true); if (dom.togVoice) { dom.togVoice.classList.add('active'); dom.togVoice.textContent = 'Voice ON'; }
    sound.setSfxEnabled(true); if (dom.togSfx) { dom.togSfx.classList.add('active'); dom.togSfx.textContent = 'SFX ON'; }
    sound.setVolume(0.85); if (dom.volSlider) { dom.volSlider.value = '85'; } if (dom.volValEl) { dom.volValEl.textContent = '85%'; }
    state.playgroundWanted = true; dom.togPlayground.classList.add('active'); dom.togPlayground.textContent = 'Boxes ON';
    playground.setAutoExplore(true); dom.togAI.classList.add('active');
    playground.setShowHitboxes(false); dom.togHitboxes.classList.remove('active');
    state.manualTurnDeg = 0; dom.turnSlider.value = '0'; dom.turnValEl.textContent = '0°';
    state.manualEyeOpen = 1; dom.eyeOpenSlider.value = '100'; dom.eyeOpenValEl.textContent = '100%';
    state.bounceScale = 1; dom.bounceSlider.value = '100'; dom.bounceValEl.textContent = '100%';
    state.parallaxScale = 1; dom.depthSlider.value = '100'; dom.depthValEl.textContent = '100%';
    state.mouseRaw.set(0, 0);
    state.annoyanceLevel = 0;
    state.gestureReact.timer = 0;
    state.gestureReact.kind = 'none';
    state.gestureReact.angerVein = false;
    lipSync.stopTalk();
    triggerIdleBehavior(state, 'none');
    state.landTimer = 0;
    state.autoWaveTimer = 0;
    actions.setMouthViseme('auto');
    actions.setHandForm('auto');
    actions.setMode('idle');
    actions.setExpression('relaxed', 0);
    actions.setCameraPreset('playground');
    playground.resetLayout();
  },
};

// 3. Playground 2D physics world + reactive callbacks
const playground = new YulyaPlayground({
  worldLayer: dom.worldLayer,
  hitboxCanvas: dom.hitboxCanvas,
  emoteBadge: dom.emoteBadge,
  callbacks: {
    onJump: (vel) => {
      springs.squishSpring.impulse(-1.45 * state.bounceScale);
      springs.ahogeSpring.impulse(4.2 * state.bounceScale);
      springs.tailL1.impulse(-0.24 * state.bounceScale);
      springs.tailR1.impulse(0.24 * state.bounceScale);
      rig.burstDustPuffs(playground.x, playground.footY, 0.72);
      sound.playSfx('pop', 0.85);
      sound.playVoice('jump_hop');
      if (vel > 5.0) {
        actions.setExpression('starry', 1.2);
        rig.burstSparkles(playground.x, playground.footY + 0.12);
      } else if (state.targetExpr === 'relaxed') {
        actions.setExpression('happy', 0.85);
      }
    },
    onLand: (impact, lx, ly) => {
      state.landTimer = 0.26;
      state.landImpact = impact;
      springs.squishSpring.impulse(Math.min(2.4, 1.0 + impact * 1.35) * state.bounceScale);
      springs.headSquishSpring.impulse(Math.min(1.6, 0.55 + impact * 0.85) * state.bounceScale);
      springs.ahogeSpring.impulse(3.5 * impact * state.bounceScale);
      springs.tailL1.impulse(-0.26 * impact * state.bounceScale);
      springs.tailR1.impulse(0.26 * impact * state.bounceScale);
      rig.burstDustPuffs(lx, ly, Math.max(0.65, impact));
      sound.playSfx('land', Math.max(0.45, impact));
      if (impact > 0.65) rig.burstSparkles(lx, ly + 0.06);
    },
    onBounce: (bx, by) => {
      springs.squishSpring.impulse(-2.2 * state.bounceScale);
      springs.headSquishSpring.impulse(-1.1 * state.bounceScale);
      springs.ahogeSpring.impulse(6.8 * state.bounceScale);
      springs.eyeShineSpringY.impulse(-0.24 * state.bounceScale);
      actions.setExpression('starry', 1.4);
      state.blushTarget = 0.65;
      rig.burstDustPuffs(bx, by, 1.25);
      rig.burstSparkles(bx, by + 0.10);
      sound.playSfx('bounce', 1.1);
      sound.playVoice('bounce_boing', { force: true });
    },
    onHeadBump: (bx, by) => {
      springs.headSquishSpring.impulse(2.6 * state.bounceScale);
      springs.squishSpring.impulse(1.1 * state.bounceScale);
      springs.ahogeSpring.impulse(5.5 * state.bounceScale);
      actions.setExpression('surprised', 1.0);
      rig.burstSparkles(bx, by - 0.05);
      sound.playSfx('bonk', 1.0);
      sound.playVoice('bonk');
    },
    onSit: () => {
      springs.squishSpring.impulse(1.15 * state.bounceScale);
      springs.ahogeSpring.impulse(2.4 * state.bounceScale);
      if (state.targetExpr === 'relaxed' || state.targetExpr === 'surprised') actions.setExpression('happy', 1.8);
      sound.playSfx('pop', 0.8);
      sound.playVoice('sit_comfy');
    },
    onThrow: (speed) => {
      springs.squishSpring.impulse(-1.9 * state.bounceScale);
      springs.headSquishSpring.impulse(-1.1 * state.bounceScale);
      springs.ahogeSpring.impulse(6.4 * state.bounceScale);
      springs.tailL1.impulse(-0.44 * state.bounceScale);
      springs.tailR1.impulse(0.44 * state.bounceScale);
      actions.setExpression(speed > 5.2 ? 'panic' : 'surprised', 1.3);
      state.blushTarget = 0.85;
      rig.burstSparkles(playground.x, playground.footY + 0.55 * state.chibiScale);
      sound.playSfx('whoosh', Math.min(1.3, 0.7 + speed * 0.12));
      sound.playVoice('fling', { force: true });
    },
    onWallBounce: (wx, wy, dirX, impactSpeed) => {
      springs.squishSpring.impulse(Math.min(2.8, 1.15 + impactSpeed * 0.34) * state.bounceScale);
      springs.headSquishSpring.impulse(Math.min(2.2, 0.9 + impactSpeed * 0.25) * state.bounceScale);
      springs.ahogeSpring.impulse(7.0 * state.bounceScale);
      springs.tailL1.impulse((dirX || -1) * 0.55 * state.bounceScale);
      springs.tailR1.impulse((dirX || 1) * 0.55 * state.bounceScale);
      actions.setExpression('dizzy', 1.35);
      state.blushTarget = 0.82;
      rig.burstSparkles(wx, wy);
      sound.playSfx('bonk', Math.min(1.3, 0.75 + impactSpeed * 0.15));
      sound.playVoice('bonk');
    },
  },
});

// 4. Bind pointer controls, Inspector UI & Public SDK
bindPointerControls({
  canvas: dom.canvas, camera, camState, rig, state, springs, bodyPull, playground, sound, isPlaygroundActive, actions,
});
bindInspectorUI({
  dom, state, springs, rig, camState, playground, lipSync, sound, isPlaygroundActive, actions,
});
createYulyaSDK({
  gpuRenderer, dom, camera, camState, rig, shaders, state, springs, playground, bodyPull, lipSync, sound, isPlaygroundActive, actions,
});

// 5. 60 FPS Live2D animation, physics & hitbox loop
const clock = new THREE.Clock();
const _activeMouse = new THREE.Vector2();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (dt > 0) state.smoothedFps = state.smoothedFps * 0.92 + (1 / dt) * 0.08;
  state.frameCount++;
  state.timeAcc += dt;
  const t = state.debugTimeOverride !== null ? state.debugTimeOverride : state.timeAcc;

  if (state.autoWaveTimer > 0) {
    state.autoWaveTimer = Math.max(0, state.autoWaveTimer - dt);
    if (state.autoWaveTimer === 0 && state.activeMode === 'wave') actions.setMode('idle');
  }

  // Smooth camera transition
  const cLerp = Math.min(1, dt * 8.0);
  camState.x += (camState.tx - camState.x) * cLerp;
  camState.y += (camState.ty - camState.y) * cLerp;
  camState.z += (camState.tz - camState.z) * cLerp;
  camera.position.set(camState.x, camState.y, camState.z);
  camera.lookAt(camState.x, camState.y, 0);

  // Staggered mouse tracking + lifelike idle micro-saccades
  if (Math.hypot(state.mouseRaw.x - state.eyeSmooth.x, state.mouseRaw.y - state.eyeSmooth.y) > 0.08) {
    state.lastMouseMoveAt = t;
  }
  const mouseIdle = (t - state.lastMouseMoveAt) > 2.4 && state.mouseTrackEnabled && !state.pickedUp && !bodyPull.activePart;
  if (mouseIdle && state.debugTimeOverride === null && t >= state.nextSaccadeAt) {
    state.nextSaccadeAt = t + 1.8 + Math.random() * 2.6;
    if (Math.random() < 0.42) {
      state.saccadeTargetX = 0; state.saccadeTargetY = 0;
    } else {
      state.saccadeTargetX = (Math.random() - 0.5) * 0.34;
      state.saccadeTargetY = (Math.random() - 0.5) * 0.18;
    }
  } else if (!mouseIdle) {
    state.saccadeTargetX = 0; state.saccadeTargetY = 0;
  }
  const sacLerp = state.debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-7.5 * dt));
  state.saccadeSmoothX += (state.saccadeTargetX - state.saccadeSmoothX) * sacLerp;
  state.saccadeSmoothY += (state.saccadeTargetY - state.saccadeSmoothY) * sacLerp;

  const activeMouse = state.mouseTrackEnabled
    ? _activeMouse.set(
        THREE.MathUtils.clamp(state.mouseRaw.x + state.saccadeSmoothX, -1, 1),
        THREE.MathUtils.clamp(state.mouseRaw.y + state.saccadeSmoothY, -1, 1),
      )
    : _activeMouse.set(state.saccadeSmoothX * 0.6, state.saccadeSmoothY * 0.6);

  state.eyePrev.copy(state.eyeSmooth);
  state.headPrev.copy(state.headSmooth);
  state.eyeSmooth.lerp(activeMouse, 1.0 - Math.exp(-15.0 * dt));
  state.headSmooth.lerp(activeMouse, 1.0 - Math.exp(-8.5 * dt));
  state.bodySmooth.lerp(activeMouse, 1.0 - Math.exp(-4.8 * dt));

  const invDt = 1 / Math.max(dt, 0.008);
  const evx = (state.eyeSmooth.x - state.eyePrev.x) * invDt;
  const evy = (state.eyeSmooth.y - state.eyePrev.y) * invDt;
  const hvx = (state.headSmooth.x - state.headPrev.x) * invDt;
  const hvy = (state.headSmooth.y - state.headPrev.y) * invDt;

  // Decoupled secondary physics impulses
  springs.eyeShineSpringX.impulse(-evx * 0.0045 * state.bounceScale);
  springs.eyeShineSpringY.impulse(-evy * 0.0045 * state.bounceScale);
  springs.bangsSpring.impulse(-hvx * 0.14 * state.bounceScale);
  springs.ahogeSpring.impulse(-hvx * 0.25 * state.bounceScale);
  springs.armLSpring.impulse(-hvx * 0.09 * state.bounceScale);
  springs.armRSpring.impulse(-hvx * 0.09 * state.bounceScale);
  springs.tailL1.impulse((-hvx * 0.032 + hvy * 0.008) * state.bounceScale);
  springs.tailR1.impulse((-hvx * 0.034 - hvy * 0.008) * state.bounceScale);

  // Step Playground 2D physics & elastic Body-Pull springs
  const pgActive = isPlaygroundActive();
  state.chibiScale += ((pgActive ? 0.66 : 1.0) - state.chibiScale) * (state.debugTimeOverride !== null ? 1.0 : Math.min(1, dt * 10.0));
  rig.chibiRoot.scale.setScalar(state.chibiScale);

  const pgState = pgActive
    ? playground.step(dt, camState, {
        pickedUp: state.pickedUp,
        dragWorldX: state.dragWorldX,
        dragWorldFootY: state.dragWorldFootY,
        activeMode: state.activeMode,
        chibiScale: state.chibiScale,
        frozen: state.debugTimeOverride !== null || !!bodyPull.activePart || (state.pointerDown && !state.pickedUp),
      })
    : null;

  bodyPull.step(dt, state.chibiScale, state.debugTimeOverride !== null);

  const rx = pgState ? pgState.x : springs.posXSpring.step(dt);
  const ry = pgState ? pgState.footY : Math.max(0, springs.posYSpring.step(dt));
  const rvx = (rx - state.prevRootX) * invDt;
  const rvy = (ry - state.prevRootY) * invDt;
  state.prevRootX = rx;
  state.prevRootY = ry;

  // Fast torso shake triggers dizzy `@ @` eyes
  if (state.pickedUp && Math.hypot(rvx, rvy) > 6.5) {
    bodyPull.shakeEnergy += dt * 4.5;
    if (bodyPull.shakeEnergy > 1.0 && state.targetExpr !== 'dizzy') {
      actions.setExpression('dizzy', 2.4);
      playground.showEmote('Woooah @_@', 1.8);
    }
  }

  // Organic breathing + idle life director + pose state machine + gestures/pulls + root placement
  const breath = Math.sin(t * 2.15) * 0.72 + Math.sin(t * 4.30 + 0.5) * 0.28;
  const breathLag = Math.sin(t * 2.15 - 0.55);

  const ls = lipSync.step(dt, state.debugTimeOverride !== null);
  const idleLife = stepIdleLife({ dt, t, state, springs, bodyPull, pgState, lipSync, sound });

  const pose = computeBasePose({
    dt, t, breath, breathLag, state, springs, bodyPull, pgState, rvx, rvy, actions, idleLife,
    onTurnUiSync: (deg) => {
      dom.turnSlider.value = String(deg);
      dom.turnValEl.textContent = `${deg}°`;
    },
    onHopLand: () => {
      const fx = pgState ? pgState.x : rx;
      const fy = pgState ? pgState.footY : -0.84;
      rig.burstDustPuffs(fx, fy, 0.85);
      sound.playSfx('land', 0.65);
    },
  });
  applyGesturesAndPulls({ dt, t, state, springs, bodyPull, pgState, pose });
  smoothPoseAndPlaceRoot({ dt, state, rig, shadowMesh, pgState, rx, ry, pose });

  const sq = springs.squishSpring.step(dt);
  const hSq = springs.headSquishSpring.step(dt);

  stepBlink({ dt, t, state, springs, talkBlinkPulse: ls.talkBlinkPulse });
  const turnInfo = stepTurnaround({ dt, t, breath, rig, state, springs, bodyPull, pgState, pose, sound });
  stepFaceAndBones({ dt, t, breath, breathLag, sq, hSq, rig, shaders, state, springs, bodyPull, ls, idleLife, pose, turnInfo, actions });
  rig.stepSparkles(dt);
  rig.stepDustPuffs(dt);

  renderer.render(scene, camera);

  // Update 360° body-part hitboxes & render unified overlay pass
  scene.updateMatrixWorld(true);
  if (rig.hipsBone.visible) {
    bodyPull.updateZones({
      ahogeBone: rig.ahogeBone, headBone: rig.headBone,
      armLBone: rig.armLBone, armRBone: rig.armRBone,
      legLBone: rig.legLBone, legRBone: rig.legRBone,
      tailLBone: rig.tailLBone, tailRBone: rig.tailRBone,
      torsoBone: rig.torsoBone,
    }, state.chibiScale);
  } else {
    bodyPull.updateTurnZones(turnInfo.dominantTurnTag, rig.turnHitAnchor, state.chibiScale);
  }

  playground.clearHitboxCanvas();
  const toScreen = (wx, wy) => playground.worldToScreen(wx, wy, camState);
  if (playground.showHitboxes) {
    if (pgState) playground.drawHitboxes(camState);
    bodyPull.drawOverlay(playground.hctx, toScreen, true);
  } else if (bodyPull.activePart) {
    bodyPull.drawOverlay(playground.hctx, toScreen, false);
  }

  if (state.frameCount === 2 || state.frameCount % 25 === 0) {
    dom.gpuStatsEl.textContent = `${Math.round(state.smoothedFps)} FPS | Live2D Full-Body Rig | ${gpuShort}`;
  }
}

animate();

window.addEventListener('resize', () => {
  resize();
  playground.resize();
});
