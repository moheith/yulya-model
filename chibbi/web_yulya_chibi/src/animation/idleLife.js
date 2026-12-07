/**
 * Organic Idle Life Director for Chibi Yulya.
 *
 * Matched to Google Flow `preview_idle_life.mp4`:
 *   - `doubleBlink`: quick cute double-blink + playful ahoge twitch
 *   - `lookAround`:  eye-led curious glance left -> right -> warm center blink
 *   - `stretch`:     cozy two-arm overhead stretch + happy ^^ smile + relaxed sigh exhale
 *   - `yawn`:        gentle cozy anime yawn + sleepy half-lids + wakeful blink
 *
 * Activates ONLY when genuinely idle and yields immediately with zero friction
 * whenever the user moves/drags, talks, switches modes, or moves in Playground.
 */
import * as THREE from 'three';

const BEHAVIOR_DURATIONS = {
  doubleBlink: 0.44,
  lookAround:  3.20,
  stretch:     3.80,
  yawn:        2.95,
};

const AUTO_POOL = ['lookAround', 'doubleBlink', 'stretch', 'lookAround', 'yawn'];

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function triggerIdleBehavior(state, kind) {
  const il = state.idleLife;
  if (!kind || kind === 'stop' || kind === 'none') {
    il.active = 'none';
    il.phase = 0;
    il.duration = 0;
    il.doubleBlinkQueued = false;
    return false;
  }
  const dur = BEHAVIOR_DURATIONS[kind];
  if (!dur) return false;
  il.active = kind;
  il.phase = 0;
  il.duration = dur;
  il.lastKind = kind;
  il.doubleBlinkQueued = false;
  return true;
}

export function stepIdleLife({
  dt, t, state, springs, bodyPull, pgState, lipSync, sound,
}) {
  const il = state.idleLife;
  const result = {
    active: 'none',
    gazeX: 0,
    gazeY: 0,
    headYaw: 0,
    headPitch: 0,
    headTilt: 0,
    bodyX: 0,
    bodyZ: 0,
    squishTarget: 0,
    useCheerArms: false,
    armLRot: 0,
    armRRot: 0,
    tailFlare: 0,
    happyEyeMix: 0,
    sleepyEyeMix: 0,
    softEyeClose: 0,
    blushBoost: 0,
    mouthOverride: null, // 'happy' | 'surprised' | 'sleepy' | null
    forceBlink: false,
  };

  const canRun = state.activeMode === 'idle'
    && !state.pickedUp
    && !bodyPull.activePart
    && !(lipSync.active || lipSync.demoLoop || lipSync.streamHoldTimer > 0)
    && state.handFormOverride === 'auto'
    && Math.abs(state.manualTurnDeg) < 2.0
    && (!pgState || pgState.state === 'IDLE')
    && state.targetExpr === 'relaxed';

  const userActive = state.pointerDown || (t - state.lastMouseMoveAt) < 1.8;

  if (!canRun) {
    if (il.active !== 'none') {
      il.active = 'none';
      il.phase = 0;
    }
    return result;
  }

  // Cancel spontaneous lookAround if user starts waving cursor, but allow manual triggers or calm stretch/yawn to finish smoothly
  if (userActive && il.active === 'lookAround' && state.debugTimeOverride === null) {
    il.active = 'none';
    il.phase = 0;
    il.nextAt = t + 4.8;
    return result;
  }

  // Auto-schedule next organic idle behavior when calm
  if (il.active === 'none' && !userActive && state.debugTimeOverride === null && t >= il.nextAt) {
    const candidates = AUTO_POOL.filter((k) => k !== il.lastKind);
    const pick = candidates[Math.floor(Math.random() * candidates.length)] || 'lookAround';
    triggerIdleBehavior(state, pick);
    il.nextAt = t + il.duration + 5.2 + Math.random() * 4.4;
  }

  if (il.active === 'none') return result;

  const prevPhase = il.phase;
  if (state.debugTimeOverride === null) {
    il.phase += dt;
    if (il.phase >= il.duration) {
      il.active = 'none';
      il.phase = 0;
      return result;
    }
  }

  // Trigger cozy idle voice cues cleanly on behavior entry
  if (prevPhase < 0.08 && il.phase >= 0.08 && sound) {
    if (il.active === 'stretch') sound.playVoice('stretch_ah');
    else if (il.active === 'yawn') sound.playVoice('yawn_sleepy');
  }

  const p = il.phase;
  const d = Math.max(0.01, il.duration);
  result.active = il.active;

  if (il.active === 'doubleBlink') {
    // Two crisp blinks spaced 0.21s apart + playful ahoge bounce
    if (p < 0.04 && state.blinkProgress < 0) {
      state.blinkProgress = 0;
      springs.ahogeSpring.impulse(1.6 * state.bounceScale);
    } else if (p >= 0.21 && !il.doubleBlinkQueued) {
      il.doubleBlinkQueued = true;
      state.blinkProgress = 0;
    }
    result.headTilt = Math.sin((p / d) * Math.PI) * 0.045;
  } else if (il.active === 'lookAround') {
    // Eye-led curious glance left (0.0-1.05s) -> right (1.05-2.25s) -> warm return (2.25-3.20s)
    const leftEye = smoothstep(0.0, 0.22, p) * (1.0 - smoothstep(0.95, 1.18, p));
    const rightEye = smoothstep(1.05, 1.32, p) * (1.0 - smoothstep(2.18, 2.48, p));
    // Head follows eyes with a natural ~130ms lag
    const leftHead = smoothstep(0.13, 0.42, p) * (1.0 - smoothstep(1.02, 1.30, p));
    const rightHead = smoothstep(1.18, 1.50, p) * (1.0 - smoothstep(2.26, 2.62, p));

    result.gazeX = -leftEye * 0.78 + rightEye * 0.80;
    result.gazeY = leftEye * 0.20 + rightEye * 0.14;
    result.headYaw = -leftHead * 0.40 + rightHead * 0.42;
    result.headPitch = (leftHead + rightHead) * 0.10;
    result.headTilt = leftHead * 0.088 - rightHead * 0.088;
    result.bodyX = -leftHead * 0.14 + rightHead * 0.15;
    result.bodyZ = -leftHead * 0.12 + rightHead * 0.12;

    // Natural curious blink right as she glances back to center
    if (p >= 2.38 && !il.doubleBlinkQueued) {
      il.doubleBlinkQueued = true;
      state.blinkProgress = 0;
      springs.ahogeSpring.impulse(1.8 * state.bounceScale);
    }
  } else if (il.active === 'stretch') {
    // Matched 1:1 to Flow `preview_idle_life.mp4` Row 2 Col 4 -> Row 4 Col 3:
    //   0.00-0.62s: arms lift smoothly overhead into cozy stretch
    //   0.62-2.25s: joyful peak stretch with happy ^^ eyes, open smile, warm blush & deep inhale
    //   2.25-3.80s: arms lower back down, soft contented closed-eye sigh & relaxed shoulder drop
    const upEnv = smoothstep(0.0, 0.58, p) * (1.0 - smoothstep(2.22, 2.82, p));
    const peakEnv = smoothstep(0.42, 0.78, p) * (1.0 - smoothstep(2.05, 2.45, p));
    const sighEnv = smoothstep(2.38, 2.75, p) * (1.0 - smoothstep(3.32, 3.76, p));

    if (upEnv > 0.28) {
      result.useCheerArms = true;
      const shimmer = Math.sin(p * 11.5) * 0.022 * peakEnv;
      result.armLRot = -0.05 - upEnv * 0.08 + shimmer;
      result.armRRot =  0.05 + upEnv * 0.08 - shimmer;
    } else {
      // Smoothly lift resting sleeves outward before & after overhead cheer arms
      const liftPhase = smoothstep(0.0, 0.35, p) * (1.0 - smoothstep(2.55, 3.15, p));
      result.armLRot = -liftPhase * 0.52;
      result.armRRot =  liftPhase * 0.52;
    }

    result.squishTarget = (-0.105 * upEnv + 0.068 * sighEnv) * state.bounceScale;
    result.headPitch = 0.16 * upEnv - 0.08 * sighEnv;
    result.headTilt = Math.sin(p * 2.4) * 0.042 * peakEnv;
    result.tailFlare = 0.16 * upEnv;
    result.happyEyeMix = peakEnv;
    result.softEyeClose = sighEnv * 0.88;
    result.blushBoost = 0.36 * peakEnv + 0.16 * sighEnv;
    result.mouthOverride = peakEnv > 0.38 ? 'happy' : null;
  } else if (il.active === 'yawn') {
    // Gentle cozy anime yawn (0.0-1.85s) -> sleepy blink & warm settle (1.85-2.95s)
    const yawnEnv = smoothstep(0.10, 0.65, p) * (1.0 - smoothstep(1.48, 2.05, p));
    const wakeEnv = smoothstep(1.90, 2.25, p) * (1.0 - smoothstep(2.55, 2.90, p));
    result.sleepyEyeMix = Math.min(1.0, yawnEnv * 1.15);
    result.softEyeClose = yawnEnv * 0.45 + wakeEnv * 0.35;
    result.headPitch = 0.18 * yawnEnv - 0.06 * wakeEnv;
    result.headTilt = 0.065 * yawnEnv;
    result.squishTarget = (-0.075 * yawnEnv + 0.055 * wakeEnv) * state.bounceScale;
    result.armLRot = -0.14 * yawnEnv;
    result.armRRot =  0.14 * yawnEnv;
    result.blushBoost = 0.24 * yawnEnv;
    result.mouthOverride = yawnEnv > 0.42 ? 'surprised' : (yawnEnv > 0.15 ? 'sleepy' : null);

    if (p >= 2.22 && !il.doubleBlinkQueued) {
      il.doubleBlinkQueued = true;
      state.blinkProgress = 0;
    }
  }

  return result;
}
