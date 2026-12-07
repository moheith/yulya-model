/**
 * Public `window.yulya` companion SDK & backward-compatible `window.__chibiDebug`
 * QA inspection harness.
 */
import * as THREE from 'three';
import { TURN_CONFIG } from '../config/constants.js';
import { triggerIdleBehavior } from '../animation/idleLife.js';

export function createYulyaSDK({
  gpuRenderer, dom, camera, camState, rig, shaders, state, springs,
  playground, bodyPull, lipSync, sound, isPlaygroundActive, actions,
}) {
  const { torsoWarpUniforms, headWarpUniforms } = shaders;
  const { turnSlider, turnValEl } = dom;

  const setTurnDeg = (deg) => {
    state.manualTurnDeg = THREE.MathUtils.clamp(deg, -180, 180);
    turnSlider.value = String(Math.round(state.manualTurnDeg));
    turnValEl.textContent = `${Math.round(state.manualTurnDeg)}°`;
  };

  const getRigState = () => ({
    gpuRenderer,
    fps: Math.round(state.smoothedFps),
    mode: state.activeMode,
    expr: state.targetExpr,
    pickedUp: state.pickedUp,
    pullPart: bodyPull.activePart,
    pgState: playground.state,
    pgOnPlatform: playground.onPlatform ? playground.onPlatform.id : null,
    pgBoxCount: playground.boxes.length,
    pgSprintBlend: +playground.sprintBlend.toFixed(3),
    pgThrown: playground.thrown,
    pgTumbleAngle: +playground.tumbleAngle.toFixed(3),
    showSideSprint: rig.sprintGroup.visible,
    sideFaceState: state.sideFaceState,
    idleBehavior: state.idleLife.active,
    idlePhase: +state.idleLife.phase.toFixed(2),
    landTimer: +state.landTimer.toFixed(3),
    zoneLabels: bodyPull.zones.map((z) => z.label).filter(Boolean),
    showHitboxes: playground.showHitboxes,
    bodyX: +torsoWarpUniforms.uBodyX.value.toFixed(3),
    bodyY: +torsoWarpUniforms.uBodyY.value.toFixed(3),
    headAngleX: +headWarpUniforms.uAngleX.value.toFixed(3),
    headAngleY: +headWarpUniforms.uAngleY.value.toFixed(3),
    hipsX: +rig.hipsBone.position.x.toFixed(4),
    eyeLScaleX: +rig.eyeL.grp.scale.x.toFixed(3),
    eyeRScaleX: +rig.eyeR.grp.scale.x.toFixed(3),
    blush: +headWarpUniforms.uBlush.value.toFixed(3),
    isTalking: lipSync.active || lipSync.demoLoop || lipSync.streamHoldTimer > 0,
    talkHeadTilt: +lipSync.talkHeadTilt.toFixed(4),
    talkHeadYaw: +lipSync.talkHeadYaw.toFixed(4),
    talkHeadPitch: +lipSync.talkHeadPitch.toFixed(4),
    talkGazeX: +lipSync.talkGazeX.toFixed(4),
    talkGazeY: +lipSync.talkGazeY.toFixed(4),
    talkWinkL: +lipSync.talkWinkL.toFixed(3),
    shyVisible: rig.shyForeArmL.visible,
    turnDeg: +state.smoothTurnDeg.toFixed(1),
    turnCell: rig.meshTurn360.visible
      ? (Math.round((((state.smoothTurnDeg % 360) + 360) % 360) / TURN_CONFIG.STEP_DEG) % TURN_CONFIG.ATLAS_COUNT)
      : -1,
    audio: sound ? sound.getStatus() : null,
  });

  /** Clean public SDK for external apps, voice agents, OBS plugins, or scripts. */
  const yulya = {
    say: (text, opts = {}) => {
      if (opts.expr) actions.setExpression(opts.expr, opts.holdSec ?? 0);
      if (opts.hand) actions.setHandForm(opts.hand);
      actions.speakLine(text, opts.emoteSec ?? null);
    },
    stopTalking: () => lipSync.stopTalk(),
    connectAudioAnalyser: (analyserNode) => lipSync.connectAudioAnalyser(analyserNode),
    setViseme: (v, openness = 1.0, holdSec = 0.16) => {
      if (v === 'auto' || holdSec === null) actions.setMouthViseme(v);
      else lipSync.setViseme(v, openness, holdSec);
    },
    setExpression: (expr, holdSec = 0) => actions.setExpression(expr, holdSec),
    setMode: (mode) => actions.setMode(mode),
    setHandForm: (form) => actions.setHandForm(form),
    setCamera: (preset) => actions.setCameraPreset(preset),
    setTurnDeg,
    headpat: () => actions.triggerHeadpat(),
    blink: () => { state.blinkProgress = 0; },
    triggerIdleBehavior: (kind) => triggerIdleBehavior(state, kind),
    playVoice: (groupOrClip, opts) => sound?.playVoice(groupOrClip, { force: true, ...(opts || {}) }),
    playSfx: (kind, intensity = 1.0) => sound?.playSfx(kind, intensity),
    setSound: ({ voice, sfx, volume } = {}) => {
      if (typeof voice === 'boolean') sound?.setVoiceEnabled(voice);
      if (typeof sfx === 'boolean') sound?.setSfxEnabled(sfx);
      if (typeof volume === 'number') sound?.setVolume(volume);
    },
    jump: (vel = 4.7) => {
      if (isPlaygroundActive()) playground.triggerJump(vel);
      else springs.posYSpring.impulse(3.4 * state.bounceScale);
    },
    reset: () => actions.resetAll(),
    getState: getRigState,
  };

  /** Backward-compatible QA & debug harness. */
  const debug = {
    gpuRenderer,
    playground,
    bodyPull,
    lipSync,
    sound,
    setMode: actions.setMode,
    setExpression: actions.setExpression,
    setHandForm: actions.setHandForm,
    setViseme: actions.setMouthViseme,
    speakText: (txt) => actions.speakLine(txt),
    triggerAngryTease: actions.triggerAngryTease,
    setCameraPreset: actions.setCameraPreset,
    triggerHeadpat: actions.triggerHeadpat,
    setBlinkOverride: (val) => { state.debugBlinkOverride = val; },
    setTimeOverride: (val) => { state.debugTimeOverride = val; },
    setIdleBehaviorPhase: (kind, phase = 0) => {
      triggerIdleBehavior(state, kind);
      state.idleLife.phase = phase;
    },
    burstDust: (cx = 0, fy = -0.84, strength = 1.0) => rig.burstDustPuffs(cx, fy, strength),
    setTurnDeg,
    setMouse: (x, y, instant = true) => {
      state.mouseRaw.set(x, y);
      if (instant) {
        state.eyeSmooth.set(x, y); state.eyePrev.set(x, y);
        state.headSmooth.set(x, y); state.headPrev.set(x, y);
        state.bodySmooth.set(x, y);
        springs.bodyBendSpring.value = springs.bodyBendSpring.target = x;
        springs.headTiltSpring.value = springs.headTiltSpring.target = -x * 0.11;
      }
    },
    setPickedUp: (on, x = 0.0, y = 0.28) => {
      state.pickedUp = on;
      springs.posXSpring.target = on ? x : 0;
      springs.posYSpring.target = on ? y : 0;
      if (on) {
        springs.posXSpring.value = x;
        springs.posYSpring.value = y;
        actions.setExpression('wink_r', 0);
      }
    },
    setCameraInstant: (preset) => {
      actions.setCameraPreset(preset);
      camState.x = camState.tx; camState.y = camState.ty; camState.z = camState.tz;
      camera.position.set(camState.x, camState.y, camState.z);
      camera.lookAt(camState.x, camState.y, 0);
    },
    getRigState,
  };

  window.yulya = yulya;
  window.__chibiDebug = debug;
  return { yulya, debug };
}
