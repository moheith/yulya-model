/**
 * Expressive hand-form choreography, anger/tease escalation retaliation,
 * headpat combos, and live per-part limb pull overrides.
 */
import * as THREE from 'three';
import { wrapAngle } from '../core/springs.js';

export function triggerHeadpatAction({ state, springs, rig, bodyPull, sound, playground, actions }) {
  const { bounceScale, chibiScale } = state;
  const {
    headSquishSpring, squishSpring, ahogeSpring, bangsSpring,
    eyeShineSpringY, tailL1, tailR1, headTiltSpring,
  } = springs;

  bodyPull.patCombo += 1;
  bodyPull.patResetTimer = 3.2;
  state.annoyanceLevel = 0;
  state.gestureReact.timer = 1.35;
  state.gestureReact.kind = 'thumbsup';
  state.gestureReact.side = Math.random() < 0.5 ? -1 : 1;
  state.gestureReact.angerVein = false;

  const loveMode = bodyPull.patCombo >= 3;
  actions.setExpression(loveMode ? 'hearts' : 'happy', 2.4);
  state.blushTarget = loveMode ? 0.95 : 0.85;
  playground?.showEmote(loveMode ? 'Love!! ♥' : 'Ehehe~ ♪', 1.5);
  sound?.playSfx('sparkle', loveMode ? 1.15 : 0.90);
  sound?.playVoice(loveMode ? 'headpat_love' : 'headpat');

  headSquishSpring.impulse(2.5 * bounceScale);
  squishSpring.impulse(1.25 * bounceScale);
  ahogeSpring.impulse(6.0 * bounceScale);
  bangsSpring.impulse((Math.random() < 0.5 ? 1 : -1) * 1.4 * bounceScale);
  eyeShineSpringY.impulse(-0.22 * bounceScale);
  tailL1.impulse(-0.34 * bounceScale);
  tailR1.impulse(0.34 * bounceScale);
  headTiltSpring.impulse((Math.random() < 0.5 ? 1 : -1) * 0.36);
  rig.burstSparkles(rig.chibiRoot.position.x, rig.chibiRoot.position.y + 0.55 * chibiScale);
}

export function triggerAngryTeaseAction({ state, springs, sound, playground, actions }, level = 1, side = -1, part = 'cheek_l') {
  const { bounceScale, gestureReact } = state;
  const { squishSpring, headSquishSpring, ahogeSpring } = springs;

  state.annoyanceLevel = Math.min(4.0, Math.max(state.annoyanceLevel, level));
  const isHair = part.startsWith('tail') || part === 'ahoge';

  if (level >= 3) {
    gestureReact.kind = 'double_flipoff';
    gestureReact.timer = 2.4;
    gestureReact.side = 0;
    gestureReact.angerVein = true;
    actions.setExpression('panic', 2.4);
    state.blushTarget = 0.92;
    const lines = ['UGH! FUCK YOU!! 💢💢', 'SERIOUSLY?! FUCK OFF!! 💢💢', 'BAKA!! HANDS OFF!! 💢💢'];
    playground?.showEmote(lines[Math.floor(Math.random() * lines.length)], 2.2);
    sound?.playVoice('double_flipoff', { force: true });
  } else if (level >= 2) {
    gestureReact.kind = 'flipoff';
    gestureReact.timer = 2.1;
    gestureReact.side = side;
    gestureReact.angerVein = true;
    actions.setExpression('pouty', 2.1);
    state.blushTarget = 0.84;
    const lines = ['Fuck you! Baka!! 💢', 'Ugh, fuck off!! 💢', isHair ? 'Hands off my hair!! 💢' : 'Hey!! Let go!! 💢'];
    playground?.showEmote(lines[Math.floor(Math.random() * lines.length)], 1.9);
    sound?.playVoice('flipoff', { force: true });
  } else {
    gestureReact.kind = 'point';
    gestureReact.timer = 1.75;
    gestureReact.side = side;
    gestureReact.angerVein = true;
    actions.setExpression('pouty', 1.8);
    state.blushTarget = 0.78;
    playground?.showEmote(isHair ? 'Hmph! Hands off my hair! 💢' : 'Hmph! Hands off! 💢', 1.6);
    sound?.playVoice('tease_warn', { force: true });
  }

  squishSpring.impulse(1.4 * bounceScale);
  headSquishSpring.impulse(1.5 * bounceScale);
  ahogeSpring.impulse(6.2 * bounceScale);
}

export function applyGesturesAndPulls({ dt, t, state, springs, bodyPull, pgState, pose }) {
  const {
    arm_l: pArmL, arm_r: pArmR,
    leg_l: pLegL, leg_r: pLegR,
  } = bodyPull.springs;
  const { squishSpring } = springs;
  const { bounceScale, gestureReact } = state;

  const armLPullMag = Math.hypot(pArmL.x, pArmL.y);
  const armRPullMag = Math.hypot(pArmR.x, pArmR.y);
  const legLPullMag = Math.hypot(pLegL.x, pLegL.y);
  const legRPullMag = Math.hypot(pLegR.x, pLegR.y);

  const teasePullPart = bodyPull.activePart
    && (bodyPull.activePart.startsWith('cheek') || bodyPull.activePart.startsWith('tail') || bodyPull.activePart === 'ahoge')
    ? bodyPull.activePart
    : null;
  const teasePullMag = teasePullPart
    ? Math.hypot(bodyPull.springs[teasePullPart].x, bodyPull.springs[teasePullPart].y)
    : 0;

  if (state.debugTimeOverride === null) {
    state.annoyanceLevel = Math.max(0, state.annoyanceLevel - dt * 0.16);
    if (gestureReact.timer > 0) {
      gestureReact.timer = Math.max(0, gestureReact.timer - dt);
      if (gestureReact.timer === 0) {
        gestureReact.kind = 'none';
        gestureReact.angerVein = false;
      }
    }
  }

  let showAngerVein = false;
  const isBusyArmMode = state.pickedUp
    || state.activeMode === 'dance'
    || state.activeMode === 'wave'
    || state.activeMode === 'hop'
    || (pgState && pgState.state === 'WALK');

  if (teasePullPart && teasePullMag > 0.15) {
    const tremor = Math.sin(t * 36.0) * 0.055;
    const fierce = state.annoyanceLevel >= 1.5 || teasePullMag > 0.27;
    const furious = state.annoyanceLevel >= 2.6;
    showAngerVein = fierce || furious;
    if (furious) {
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = pose.waveHandRPose = 'flipoff';
      pose.armLBaseRot = -0.28 + tremor; pose.armRBaseRot = 0.28 - tremor;
      pose.waveHandLRot = 0.20 + tremor * 1.3; pose.waveHandRRot = -0.20 - tremor * 1.3;
    } else {
      const reactRight = teasePullPart.endsWith('_l');
      const p = fierce ? 'flipoff' : 'point';
      if (reactRight) {
        pose.useWaveArmR = true; pose.waveHandRPose = p;
        pose.armRBaseRot = 0.28 + tremor; pose.waveHandRRot = -0.20 + tremor * 1.3;
      } else {
        pose.useWaveArmL = true; pose.waveHandLPose = p;
        pose.armLBaseRot = -0.28 + tremor; pose.waveHandLRot = 0.20 + tremor * 1.3;
      }
    }
  } else if (gestureReact.timer > 0 && !state.pickedUp && state.activeMode !== 'dance') {
    const tremor = Math.sin(t * 38.0) * 0.05;
    showAngerVein = gestureReact.angerVein;
    if (gestureReact.kind === 'double_flipoff') {
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = pose.waveHandRPose = 'flipoff';
      pose.armLBaseRot = -0.28 + tremor; pose.armRBaseRot = 0.28 - tremor;
      pose.waveHandLRot = 0.20 + tremor * 1.4; pose.waveHandRRot = -0.20 - tremor * 1.4;
      pose.modeTilt += Math.sin(t * 16.0) * 0.04;
      squishSpring.target = (0.06 + Math.sin(t * 20.0) * 0.04) * bounceScale;
    } else if (gestureReact.kind === 'flipoff' || gestureReact.kind === 'point') {
      const p = gestureReact.kind;
      if (gestureReact.side > 0) {
        pose.useWaveArmR = true; pose.waveHandRPose = p;
        pose.armRBaseRot = 0.28 + tremor; pose.waveHandRRot = -0.20 + tremor * 1.3;
        pose.useWaveArmL = true; pose.waveHandLPose = 'fist';
        pose.armLBaseRot = -0.14; pose.waveHandLRot = 0.18;
      } else {
        pose.useWaveArmL = true; pose.waveHandLPose = p;
        pose.armLBaseRot = -0.28 + tremor; pose.waveHandLRot = 0.20 + tremor * 1.3;
        pose.useWaveArmR = true; pose.waveHandRPose = 'fist';
        pose.armRBaseRot = 0.14; pose.waveHandRRot = -0.18;
      }
      pose.modeTilt += (gestureReact.side > 0 ? -0.08 : 0.08) + tremor * 0.5;
    } else if (gestureReact.kind === 'thumbsup') {
      const bounceT = Math.sin(t * 6.0) * 0.06;
      if (gestureReact.side > 0) {
        pose.useWaveArmR = true; pose.waveHandRPose = 'thumbsup';
        pose.armRBaseRot = 0.24 + bounceT; pose.waveHandRRot = -0.20 - bounceT * 0.6;
      } else {
        pose.useWaveArmL = true; pose.waveHandLPose = 'thumbsup';
        pose.armLBaseRot = -0.24 - bounceT; pose.waveHandLRot = 0.20 + bounceT * 0.6;
      }
    }
  } else if (state.handFormOverride !== 'auto' && !state.pickedUp && state.activeMode !== 'dance' && !(pgState && pgState.state === 'WALK')) {
    const bobH = Math.sin(t * 4.2);
    pose.useWaveArmL = pose.useWaveArmR = true;
    pose.waveHandLPose = pose.waveHandRPose = state.handFormOverride;
    if (state.handFormOverride === 'flipoff') {
      const tremor = Math.sin(t * 34.0) * 0.045;
      showAngerVein = true;
      pose.armLBaseRot = -0.28 + tremor; pose.armRBaseRot = 0.28 - tremor;
      pose.waveHandLRot = 0.20 + tremor * 1.3; pose.waveHandRRot = -0.20 - tremor * 1.3;
    } else if (state.handFormOverride === 'shy') {
      const tap = Math.sin(t * 6.0) * 0.045;
      pose.armLBaseRot = 0.03 + tap; pose.armRBaseRot = -0.03 - tap;
    } else if (state.handFormOverride === 'catpaw') {
      pose.armLBaseRot = -0.24 + bobH * 0.08; pose.armRBaseRot = 0.24 - bobH * 0.08;
      pose.waveHandLRot = 0.22 + bobH * 0.12; pose.waveHandRRot = -0.22 - bobH * 0.12;
    } else if (state.handFormOverride === 'thumbsup') {
      const pump = Math.sin(t * 5.6) * 0.065;
      pose.armLBaseRot = -0.24 - pump; pose.armRBaseRot = 0.24 + pump;
      pose.waveHandLRot = 0.20 + pump * 0.6; pose.waveHandRRot = -0.20 - pump * 0.6;
    } else {
      pose.armLBaseRot = -0.26 + bobH * 0.08; pose.armRBaseRot = 0.26 - bobH * 0.08;
      pose.waveHandLRot = 0.20 + bobH * 0.12; pose.waveHandRRot = -0.20 - bobH * 0.12;
    }
  } else if (state.handFormOverride === 'auto' && !isBusyArmMode && state.activeMode !== 'sit' && state.activeMode !== 'doze') {
    const bobE = Math.sin(t * 3.4);
    if (state.activeMode === 'shy' || state.targetExpr === 'shy') {
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = pose.waveHandRPose = 'shy';
      const tap = Math.sin(t * 5.6) * 0.045;
      pose.armLBaseRot =  0.03 + tap;
      pose.armRBaseRot = -0.03 - tap;
    } else if (state.targetExpr === 'smug') {
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = pose.waveHandRPose = 'catpaw';
      pose.armLBaseRot = -0.22 + bobE * 0.08; pose.armRBaseRot = 0.22 - bobE * 0.08;
      pose.waveHandLRot = 0.22 + bobE * 0.12; pose.waveHandRRot = -0.22 - bobE * 0.12;
    } else if (state.targetExpr === 'pouty') {
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = 'point'; pose.waveHandRPose = 'fist';
      pose.armLBaseRot = -0.28 + bobE * 0.05; pose.armRBaseRot = 0.12;
      pose.waveHandLRot = 0.16 + bobE * 0.08; pose.waveHandRRot = -0.18;
    }
  }

  // Balance flail when leg is pulled
  if (legLPullMag > 0.04 || legRPullMag > 0.04) {
    const bAmt = Math.min(1.0, Math.max(legLPullMag, legRPullMag) * 1.8);
    pose.useWaveArmL = pose.useWaveArmR = false;
    pose.armLBaseRot = THREE.MathUtils.lerp(pose.armLBaseRot, -0.92, bAmt);
    pose.armRBaseRot = THREE.MathUtils.lerp(pose.armRBaseRot,  0.92, bAmt);
    pose.elbowLTarget = pose.elbowRTarget = 0.08;
  }

  // Elastic limb stretch overrides
  if (armLPullMag > 0.03) {
    pose.useWaveArmL = false;
    pose.armLBaseRot = THREE.MathUtils.clamp(wrapAngle(Math.atan2(pArmL.y - 0.36, pArmL.x - 0.24) - Math.atan2(-0.83, -0.55)), -2.05, 0.75);
    pose.armLStretch = 1.0 + Math.min(0.34, armLPullMag * 0.36);
    pose.elbowLTarget = 0.04;
    pose.modeBodyX += pArmL.x * 0.55; pose.modeTilt -= pArmL.x * 0.12;
  }
  if (armRPullMag > 0.03) {
    pose.useWaveArmR = false;
    pose.armRBaseRot = THREE.MathUtils.clamp(wrapAngle(Math.atan2(pArmR.y - 0.36, pArmR.x + 0.24) - Math.atan2(-0.83, 0.55)), -0.75, 2.05);
    pose.armRStretch = 1.0 + Math.min(0.34, armRPullMag * 0.36);
    pose.elbowRTarget = 0.04;
    pose.modeBodyX += pArmR.x * 0.55; pose.modeTilt -= pArmR.x * 0.12;
  }

  if (legLPullMag > 0.03) {
    pose.forceUngrounded = true;
    pose.legLMode = 'stand';
    pose.legLRot = THREE.MathUtils.clamp(wrapAngle(Math.atan2(pLegL.y - 0.42, pLegL.x - 0.06) + Math.PI * 0.5), -1.25, 0.45);
    pose.legLScaleY = 1.0 + Math.min(0.28, legLPullMag * 0.30);
    pose.legLLift = Math.max(0, pLegL.y * 0.08);
  }
  if (legRPullMag > 0.03) {
    pose.forceUngrounded = true;
    pose.legRMode = 'stand';
    pose.legRRot = THREE.MathUtils.clamp(wrapAngle(Math.atan2(pLegR.y - 0.42, pLegR.x + 0.06) + Math.PI * 0.5), -0.45, 1.25);
    pose.legRScaleY = 1.0 + Math.min(0.28, legRPullMag * 0.30);
    pose.legRLift = Math.max(0, pLegR.y * 0.08);
  }

  pose.showAngerVein = showAngerVein;
  pose.armLPullMag = armLPullMag;
  pose.armRPullMag = armRPullMag;
}
