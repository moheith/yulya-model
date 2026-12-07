/**
 * Full-body pose state machine for Chibi Yulya:
 *   pickedUp -> JUMP/FALL -> 360° Spin -> SIT -> WALK -> hop -> wave -> walk -> dance -> shy -> doze -> idle
 * Plus smooth exponential pose-channel blending & root/shadow grounding.
 */
import * as THREE from 'three';
import { PX, Z, TURN_CONFIG } from '../config/constants.js';
import { pickWalkLegPose } from '../core/math.js';

export function computeBasePose({
  dt, t, breath, breathLag, state, springs, bodyPull, pgState, rvx, rvy, actions, onTurnUiSync,
}) {
  const { bounceScale } = state;
  const { squishSpring, tailL1, tailR1 } = springs;

  const pose = {
    hopY: 0,
    sitDropY: 0,
    legFaceSign: 1,
    armLBaseRot: breathLag * 0.055,
    armRBaseRot: -breathLag * 0.055,
    elbowLTarget: 0.065 + breathLag * 0.038,
    elbowRTarget: 0.065 - breathLag * 0.038,
    wristLTarget: Math.sin(t * 2.15 - 1.0) * 0.048,
    wristRTarget: -Math.sin(t * 2.15 - 1.0) * 0.048,
    useWaveArmL: false,
    useWaveArmR: false,
    waveHandLPose: 'open',
    waveHandRPose: 'open',
    useCheerArmL: false,
    useCheerArmR: false,
    useSitArms: false,
    useWalkArms: false,
    walkArmSign: 1,
    waveHandLRot: 0.34,
    waveHandRRot: -0.34,
    danceTailFlare: 0,
    legLMode: 'stand',
    legRMode: 'stand',
    legLOrder: Z.LEG_FRONT,
    legROrder: Z.LEG_FRONT,
    legLRot: 0,
    legRRot: 0,
    legLLift: 0,
    legRLift: 0,
    legLStrideX: 0,
    legRStrideX: 0,
    legLScale: 1.0,
    legRScale: 1.0,
    legLScaleY: 1.0,
    legRScaleY: 1.0,
    legLTint: 1.0,
    legRTint: 1.0,
    armLStretch: 1.0,
    armRStretch: 1.0,
    kneeLTarget: 0,
    kneeRTarget: 0,
    ankleLTarget: 0,
    ankleRTarget: 0,
    modeTilt: 0,
    modeBodyX: 0,
    modeBodyZ: Math.sin(t * 1.2) * 0.18,
    modeTurnYaw: 0,
    modeTurnDeg: 0,
    forceUngrounded: false,
    showAngerVein: false,
  };

  if (state.pickedUp) {
    pose.forceUngrounded = true;
    pose.legLRot = -0.14 + Math.sin(t * 12.0) * 0.16;
    pose.legRRot =  0.14 - Math.sin(t * 12.0) * 0.16;
    pose.kneeLTarget = 0.16 + Math.sin(t * 12.0) * 0.12;
    pose.kneeRTarget = 0.16 - Math.sin(t * 12.0) * 0.12;
    pose.armLBaseRot = -0.32 + Math.sin(t * 10.5) * 0.22;
    pose.armRBaseRot =  0.32 - Math.sin(t * 10.5) * 0.22;
    pose.elbowLTarget = 0.22 + Math.sin(t * 10.5 - 0.4) * 0.16;
    pose.elbowRTarget = 0.22 - Math.sin(t * 10.5 - 0.4) * 0.16;
    pose.wristLTarget =  Math.sin(t * 10.5 - 0.9) * 0.22;
    pose.wristRTarget = -Math.sin(t * 10.5 - 0.9) * 0.22;
    pose.modeBodyZ = THREE.MathUtils.clamp(-rvx * 0.55, -1.0, 1.0);
    pose.modeTilt = THREE.MathUtils.clamp(-rvx * 0.08, -0.18, 0.18);
    tailL1.impulse((-rvx * 0.05 + rvy * 0.015) * bounceScale);
    tailR1.impulse((-rvx * 0.05 - rvy * 0.015) * bounceScale);
  } else if (pgState && (pgState.state === 'JUMP' || pgState.state === 'FALL')) {
    pose.forceUngrounded = true;
    const rising = pgState.vy > 0.15;
    const f = pgState.facing;
    const movingHoriz = Math.abs(pgState.vx) > 0.35;
    squishSpring.target = rising ? -0.14 * bounceScale : 0.05 * bounceScale;

    pose.useWaveArmL = rising && pgState.vy > 2.4;
    pose.useWaveArmR = rising && pgState.vy > 2.4;
    if (pose.useWaveArmL) {
      pose.armLBaseRot = -0.34; pose.armRBaseRot = 0.34; pose.waveHandLRot = 0.34; pose.waveHandRRot = -0.34;
    } else {
      pose.armLBaseRot = rising ? -0.52 : -0.28 + Math.sin(t * 8.5) * 0.10;
      pose.armRBaseRot = rising ?  0.52 :  0.28 - Math.sin(t * 8.5) * 0.10;
      pose.elbowLTarget = pose.elbowRTarget = 0.24;
    }

    if (rising) {
      if (movingHoriz) {
        if (f > 0) {
          pose.legRRot =  0.28; pose.legRLift = 0.052; pose.kneeRTarget = 0.34; pose.ankleRTarget = 0.18; pose.legRScaleY = 0.90;
          pose.legLRot = -0.22; pose.legLLift = 0.012; pose.kneeLTarget = 0.20; pose.ankleLTarget = 0.24; pose.legLScaleY = 0.98;
        } else {
          pose.legLRot = -0.28; pose.legLLift = 0.052; pose.kneeLTarget = 0.34; pose.ankleLTarget = 0.18; pose.legLScaleY = 0.90;
          pose.legRRot =  0.22; pose.legRLift = 0.012; pose.kneeRTarget = 0.20; pose.ankleRTarget = 0.24; pose.legRScaleY = 0.98;
        }
      } else {
        pose.legLRot = -0.24; pose.legRRot = 0.24;
        pose.legLLift = pose.legRLift = 0.032;
        pose.kneeLTarget = pose.kneeRTarget = 0.22;
        pose.ankleLTarget = pose.ankleRTarget = 0.22;
        pose.legLScaleY = pose.legRScaleY = 0.93;
      }
    } else {
      const fl = Math.sin(t * 9.5) * 0.045;
      const trail = THREE.MathUtils.clamp(-pgState.vx * 0.07, -0.14, 0.14);
      pose.legLRot = -0.11 + trail + fl;
      pose.legRRot =  0.11 + trail - fl;
      pose.legLLift = pose.legRLift = 0.014;
      pose.kneeLTarget = pose.kneeRTarget = 0.12;
      pose.ankleLTarget = pose.ankleRTarget = 0.16;
    }

    pose.modeTurnYaw = movingHoriz ? f * 0.32 : 0.0;
    pose.modeBodyX = movingHoriz ? f * 0.16 : 0.0;
    pose.modeTilt = movingHoriz ? -f * 0.06 : 0.0;
    tailL1.impulse((-pgState.vx * 0.020 + pgState.vy * 0.013) * bounceScale);
    tailR1.impulse((-pgState.vx * 0.020 - pgState.vy * 0.013) * bounceScale);
  } else if (state.activeMode === 'turn') {
    const spd = TURN_CONFIG.SPIN_DEG_PER_SEC;
    if (state.debugTimeOverride !== null) {
      state.turnSpinDeg = ((t * spd) % 360.0 + 360.0) % 360.0;
    } else {
      state.turnSpinDeg = (state.turnSpinDeg + dt * spd) % 360.0;
    }
    pose.modeTurnDeg = state.turnSpinDeg > 180.0 ? state.turnSpinDeg - 360.0 : state.turnSpinDeg;
    pose.hopY = Math.abs(Math.sin(t * 2.4)) * 0.010 * bounceScale;
    squishSpring.target = Math.sin(t * 2.8) * 0.020 * bounceScale;
    if (state.frameCount % 2 === 0 && onTurnUiSync) {
      onTurnUiSync(Math.round(pose.modeTurnDeg));
    }
  } else if (state.activeMode === 'sit' || (pgState && pgState.state === 'SIT')) {
    // 8.0-second 3-phase cozy sitting choreography matched to `preview_sitting_swing.mp4`:
    //   Phase 1 (0.00-3.90s): Alternating pendulum leg kicks over the bench edge with depth shading
    //   Phase 2 (3.90-5.95s): Joyful double-leg forward kick-up showing purple boot soles + happy laugh
    //   Phase 3 (5.95-8.00s): Soft relaxed settle & gentle dangle sway with sparkling open eyes
    pose.forceUngrounded = true;
    pose.useSitArms = true;
    const onBench = !!(pgState && pgState.onPlatform);
    pose.sitDropY = onBench ? -0.255 : -0.055;

    state.sitKickPhase = (state.sitKickPhase + dt) % 8.0;
    const sT = state.debugTimeOverride !== null ? ((t % 8.0) + 8.0) % 8.0 : state.sitKickPhase;

    // Gentle cozy expression cycle (happy -> relaxed blinking -> happy laugh on double-kick -> relaxed)
    if (!state.sitUserExprLock && !bodyPull.activePart) {
      const wantExpr = (sT < 1.25 || (sT >= 3.95 && sT < 6.05)) ? 'happy' : 'relaxed';
      if (state.targetExpr !== wantExpr) actions.setExpression(wantExpr, 0);
      if (wantExpr === 'relaxed') state.blushTarget = 0.36;
    }

    const sway = Math.sin(sT * 1.57); // gentle 4s cozy sway

    if (sT < 3.90) {
      // Phase 1: Lively alternating pendulum swings (forward kick enlarges & lifts, back tuck darkens softly)
      const p1 = sT * 3.35;
      const kL = Math.sin(p1);
      const kR = -kL;
      const fwdL = Math.max(0, kL);
      const fwdR = Math.max(0, kR);
      const backL = Math.max(0, -kL);
      const backR = Math.max(0, -kR);

      pose.legLMode = kL > 0.56 ? 'sit_kick' : 'sit';
      pose.legRMode = kR > 0.56 ? 'sit_kick' : 'sit';

      if (pose.legLMode === 'sit_kick') {
        pose.legLRot = -0.10 - (kL - 0.56) * 0.34;
        pose.legLLift = 0.046 + (kL - 0.56) * 0.036;
        pose.legLStrideX = 2 * PX;
        pose.legLScale = 0.98 + (kL - 0.56) * 0.08;
        pose.legLScaleY = 1.0;
      } else {
        pose.legLRot = -0.04 + kL * 0.095;
        pose.legLLift = 0.016 + fwdL * 0.030 - backL * 0.008;
        pose.legLStrideX = 4 * PX;
        pose.legLScale = 0.95 + fwdL * 0.06 - backL * 0.05;
        pose.legLScaleY = 0.94 + fwdL * 0.04 - backL * 0.08;
      }

      if (pose.legRMode === 'sit_kick') {
        pose.legRRot = 0.10 + (kR - 0.56) * 0.34;
        pose.legRLift = 0.046 + (kR - 0.56) * 0.036;
        pose.legRStrideX = -2 * PX;
        pose.legRScale = 0.98 + (kR - 0.56) * 0.08;
        pose.legRScaleY = 1.0;
      } else {
        pose.legRRot = 0.04 + kR * 0.095;
        pose.legRLift = 0.016 + fwdR * 0.030 - backR * 0.008;
        pose.legRStrideX = -4 * PX;
        pose.legRScale = 0.95 + fwdR * 0.06 - backR * 0.05;
        pose.legRScaleY = 0.94 + fwdR * 0.04 - backR * 0.08;
      }

      pose.legLTint = 1.0 - backL * 0.13;
      pose.legRTint = 1.0 - backR * 0.13;
      pose.modeTilt = sway * 0.062 + kL * 0.022;
      pose.modeBodyX = sway * 0.09;
      pose.modeBodyZ = sway * 0.12;
      squishSpring.target = (0.048 + breath * 0.024 + Math.abs(kL) * 0.018) * bounceScale;
    } else if (sT < 5.95) {
      // Phase 2: Adorable synced double-leg forward kick-up (t=4.17s..5.75s in Flow preview!)
      const u = (sT - 3.90) / 2.05;
      const lift = Math.sin(u * Math.PI);
      const kickEnv = Math.pow(lift, 0.65);
      const wiggle = Math.sin(u * Math.PI * 5.0) * 0.095 * lift;

      pose.legLMode = kickEnv > 0.28 ? 'sit_kick' : 'sit';
      pose.legRMode = kickEnv > 0.28 ? 'sit_kick' : 'sit';
      pose.legLRot = -0.14 - kickEnv * 0.24 + wiggle;
      pose.legRRot =  0.14 + kickEnv * 0.24 - wiggle;
      pose.legLLift = 0.024 + kickEnv * 0.056;
      pose.legRLift = 0.024 + kickEnv * 0.056;
      pose.legLStrideX =  2 * PX;
      pose.legRStrideX = -2 * PX;
      pose.legLScale = pose.legRScale = 0.96 + kickEnv * 0.09;
      pose.legLScaleY = pose.legRScaleY = 0.98 + kickEnv * 0.04;
      pose.legLTint = pose.legRTint = 1.0;

      pose.danceTailFlare = 0.20 * kickEnv;
      pose.modeTilt = Math.sin(u * Math.PI * 2.0) * 0.075;
      pose.modeBodyX = Math.sin(u * Math.PI * 2.0) * 0.08;
      pose.modeBodyZ = Math.sin(u * Math.PI * 2.0) * 0.14;
      squishSpring.target = (0.032 + kickEnv * 0.075 + breath * 0.02) * bounceScale;
    } else {
      // Phase 3: Cozy relaxed settle & gentle slow dangling sway
      const u = (sT - 5.95) / 2.05;
      const dL = Math.sin(u * Math.PI * 2.0) * 0.45;
      const dR = -dL;
      pose.legLMode = pose.legRMode = 'sit';
      pose.legLRot = -0.025 + dL * 0.065;
      pose.legRRot =  0.025 + dR * 0.065;
      pose.legLLift = 0.015 + Math.max(0, dL) * 0.018;
      pose.legRLift = 0.015 + Math.max(0, dR) * 0.018;
      pose.legLStrideX =  4 * PX;
      pose.legRStrideX = -4 * PX;
      pose.legLScale = 0.95 + Math.max(0, dL) * 0.03;
      pose.legRScale = 0.95 + Math.max(0, dR) * 0.03;
      pose.legLScaleY = 0.93 + dL * 0.04;
      pose.legRScaleY = 0.93 + dR * 0.04;
      pose.legLTint = 1.0 - Math.max(0, -dL) * 0.08;
      pose.legRTint = 1.0 - Math.max(0, -dR) * 0.08;

      pose.modeTilt = sway * 0.042;
      pose.modeBodyZ = sway * 0.08;
      squishSpring.target = (0.052 + breath * 0.028) * bounceScale;
    }

    // Keep propped bench hands gently planted on seat edge as torso sways
    pose.armLBaseRot = -pose.modeBodyZ * 0.14 + breathLag * 0.02;
    pose.armRBaseRot = -pose.modeBodyZ * 0.14 - breathLag * 0.02;
  } else if (pgState && pgState.state === 'WALK') {
    pose.forceUngrounded = true;
    const f = pgState.facing;
    pose.legFaceSign = f;
    pose.useWalkArms = true;
    pose.walkArmSign = f;
    const spdNorm = THREE.MathUtils.clamp(Math.abs(pgState.vx) / 1.32, 0.25, 1.5);
    state.walkPhase += dt * (2.2 + spdNorm * 4.4);
    const wPh = state.debugTimeOverride !== null ? t * 6.2 : state.walkPhase;
    const sL = Math.sin(wPh), cL = Math.cos(wPh);
    const sR = -sL, cR = -cL;
    const bob = Math.abs(cL);
    const amp = Math.min(1.0, spdNorm);
    pose.hopY = bob * 0.036 * amp * bounceScale;
    squishSpring.target = (0.055 - bob * 0.10 * amp) * bounceScale;

    pose.legLMode = pickWalkLegPose(sL, cL);
    pose.legRMode = pickWalkLegPose(sR, cR);
    pose.legLRot = f * amp * (pose.legLMode === 'walk_passing' ? 0.04 + sL * 0.20 : pose.legLMode === 'walk_contact' ? sL * 0.24 : sL * 0.28);
    pose.legRRot = f * amp * (pose.legRMode === 'walk_passing' ? 0.04 + sR * 0.20 : pose.legRMode === 'walk_contact' ? sR * 0.24 : sR * 0.28);
    pose.legLLift = Math.max(0, cL) * 0.034 * amp;
    pose.legRLift = Math.max(0, cR) * 0.034 * amp;
    pose.legLStrideX =  8 * PX + f * sL * 0.026 * amp;
    pose.legRStrideX = -8 * PX + f * sR * 0.026 * amp;
    pose.legLScale = (f > 0 ? 1.01 : 0.94) + sL * 0.022 * amp;
    pose.legRScale = (f > 0 ? 0.94 : 1.01) + sR * 0.022 * amp;
    pose.legLOrder = f > 0 ? Z.LEG_FRONT : Z.LEG_BACK;
    pose.legROrder = f > 0 ? Z.LEG_BACK  : Z.LEG_FRONT;

    pose.armLBaseRot = -f * sL * 0.36 * amp;
    pose.armRBaseRot = -f * sR * 0.34 * amp;
    pose.modeTurnYaw = f * (0.40 + sL * 0.06) * amp;
    pose.modeBodyX = f * (0.14 + sL * 0.09) * amp;
    pose.modeBodyZ = f * (0.09 + sL * 0.07) * amp;
    pose.modeTilt = -f * (0.032 + sL * 0.034) * amp;
  } else if (state.activeMode === 'hop') {
    const ph = (t * 2.6) % 1.0;
    const air = Math.sin(ph * Math.PI);
    pose.hopY = air * 0.22 * bounceScale;
    squishSpring.target = ph < 0.16 ? 0.25 * bounceScale : -0.13 * bounceScale * air;
    pose.useWaveArmL = pose.useWaveArmR = air > 0.25;
    if (pose.useWaveArmL) {
      pose.armLBaseRot = -0.35 - air * 0.28; pose.armRBaseRot = 0.35 + air * 0.28;
      pose.waveHandLRot = 0.30 + air * 0.18; pose.waveHandRRot = -0.30 - air * 0.18;
    } else {
      pose.armLBaseRot = -0.22 - air * 0.65; pose.armRBaseRot = 0.22 + air * 0.65;
    }
    pose.legLRot = -0.05 - air * 0.22; pose.legRRot = 0.05 + air * 0.22;
    pose.legLLift = pose.legRLift = air * 0.032;
    pose.kneeLTarget = pose.kneeRTarget = pose.ankleLTarget = pose.ankleRTarget = air * 0.22;
    pose.legLScaleY = pose.legRScaleY = 1.0 - air * 0.06;
    pose.modeTilt = Math.sin(t * 2.6 * Math.PI) * 0.08;
    pose.modeBodyZ = Math.sin(t * 2.6 * Math.PI) * 0.35;
  } else if (state.activeMode === 'wave') {
    const wPhase = t * 6.8;
    pose.useWaveArmR = true;
    squishSpring.target = Math.sin(wPhase * 0.5) * 0.052 * bounceScale;
    pose.armRBaseRot = 0.28 + Math.sin(wPhase) * 0.14;
    pose.waveHandRRot = -0.34 + Math.sin(wPhase - 0.45) * 0.38;
    pose.armLBaseRot = -0.10 + Math.sin(wPhase * 0.5) * 0.07;
    pose.elbowLTarget = 0.14 + Math.sin(wPhase * 0.5 - 0.3) * 0.06;
    pose.wristLTarget = Math.sin(wPhase * 0.5 - 0.7) * 0.08;
    pose.modeBodyX = -0.22 + Math.sin(wPhase * 0.5) * 0.11;
    pose.modeBodyZ = -0.24 + Math.sin(wPhase * 0.5) * 0.11;
    pose.modeTilt = 0.09 + Math.sin(wPhase * 0.5 - 0.25) * 0.04;
  } else if (state.activeMode === 'walk') {
    pose.forceUngrounded = true;
    pose.useWalkArms = true;
    pose.walkArmSign = 1;
    state.walkPhase += dt * 5.2;
    const wPh = state.debugTimeOverride !== null ? t * 5.2 : state.walkPhase;
    const sL = Math.sin(wPh), cL = Math.cos(wPh);
    const sR = -sL, cR = -cL;
    const bob = Math.abs(cL);
    pose.hopY = bob * 0.040 * bounceScale;
    squishSpring.target = (0.065 - bob * 0.11) * bounceScale;
    pose.legLMode = pickWalkLegPose(sL, cL);
    pose.legRMode = pickWalkLegPose(sR, cR);
    pose.legLRot = pose.legLMode === 'walk_passing' ? 0.04 + sL * 0.22 : pose.legLMode === 'walk_contact' ? sL * 0.26 : sL * 0.30;
    pose.legRRot = pose.legRMode === 'walk_passing' ? 0.04 + sR * 0.22 : pose.legRMode === 'walk_contact' ? sR * 0.26 : sR * 0.30;
    pose.legLLift = Math.max(0, cL) * 0.036;
    pose.legRLift = Math.max(0, cR) * 0.036;
    pose.legLStrideX =  8 * PX + sL * 0.028;
    pose.legRStrideX = -8 * PX + sR * 0.028;
    pose.legLScale = 1.01 + sL * 0.022; pose.legRScale = 0.94 + sR * 0.022;
    pose.legLOrder = Z.LEG_FRONT; pose.legROrder = Z.LEG_BACK;
    pose.armLBaseRot = -sL * 0.38; pose.armRBaseRot = -sR * 0.36;
    pose.modeTurnYaw = 0.48 + sL * 0.07;
    pose.modeBodyX = 0.16 + sL * 0.10;
    pose.modeBodyZ = 0.11 + sL * 0.09;
    pose.modeTilt = -0.04 - sL * 0.040;
  } else if (state.activeMode === 'dance') {
    // 8.0-second 4-phrase anime idol dance choreography matched 1:1 to Flow preview (`preview_cute_dance.mp4`)
    pose.forceUngrounded = true;
    state.dancePhase = (state.dancePhase + dt) % 8.0;
    const dT = state.debugTimeOverride !== null ? ((t % 8.0) + 8.0) % 8.0 : state.dancePhase;

    if (!state.danceUserExprLock && !bodyPull.activePart) {
      let dExpr = 'relaxed';
      if (dT >= 2.15 && dT < 2.92) dExpr = 'wink_l';
      else if (dT >= 2.92 && dT < 3.30) dExpr = 'wink_r';
      else if (dT >= 3.30 && dT < 5.20) dExpr = 'starry';
      else if (dT >= 5.20 && dT < 6.46) dExpr = 'happy';
      if (state.targetExpr !== dExpr) actions.setExpression(dExpr, 0);
      if (dExpr === 'relaxed') state.blushTarget = 0.44;
    }

    if (dT < 2.00) {
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = pose.waveHandRPose = 'fist';
      const b1 = Math.sin(dT * Math.PI * 2.0);
      const hop1 = Math.abs(b1);
      pose.hopY = hop1 * 0.036 * bounceScale;
      squishSpring.target = (0.08 - hop1 * 0.13) * bounceScale;
      pose.armLBaseRot = -0.14 - b1 * 0.22;
      pose.armRBaseRot =  0.14 - b1 * 0.22;
      pose.waveHandLRot =  0.18 + Math.sin(dT * Math.PI * 2.0 - 0.35) * 0.24;
      pose.waveHandRRot = -0.18 + Math.sin(dT * Math.PI * 2.0 - 0.35) * 0.24;
      pose.legLLift = Math.max(0, b1) * 0.042;
      pose.legRLift = Math.max(0, -b1) * 0.042;
      pose.kneeLTarget = Math.max(0, b1) * 0.32;
      pose.kneeRTarget = Math.max(0, -b1) * 0.32;
      pose.legLRot = -Math.max(0, b1) * 0.15;
      pose.legRRot =  Math.max(0, -b1) * 0.15;
      pose.modeBodyX = b1 * 0.30;
      pose.modeBodyZ = b1 * 0.24;
      pose.modeTurnYaw = b1 * 0.20;
      pose.modeTilt = -b1 * 0.095;
    } else if (dT < 3.25) {
      const u2 = (dT - 2.00) / 1.25;
      const bounce2 = Math.abs(Math.sin(u2 * Math.PI * 2.0));
      pose.hopY = bounce2 * 0.026 * bounceScale;
      squishSpring.target = (0.06 - bounce2 * 0.10) * bounceScale;
      if (dT < 2.92) {
        pose.useWaveArmL = true;
        pose.waveHandLPose = 'peace';
        pose.armLBaseRot = -0.34 + Math.sin(dT * 7.5) * 0.06;
        pose.waveHandLRot = 0.22 + Math.sin(dT * 7.5 - 0.3) * 0.14;
        pose.useWaveArmR = false;
        pose.armRBaseRot = 0.28 + Math.sin(dT * 6.0) * 0.06;
        pose.elbowRTarget = 0.10;
        pose.wristRTarget = -0.20;
      } else {
        pose.useWaveArmL = pose.useWaveArmR = true;
        pose.waveHandLPose = pose.waveHandRPose = 'open';
        pose.armLBaseRot = -0.28;
        pose.armRBaseRot =  0.28;
        pose.waveHandLRot =  0.26;
        pose.waveHandRRot = -0.26;
      }
      if (dT >= 2.22) {
        pose.legLMode = 'dance_kick';
        pose.legLRot = 0.08 + Math.sin(dT * 8.0) * 0.08;
        pose.legLLift = 0.022;
      }
      pose.modeBodyX = -0.24;
      pose.modeBodyZ = -0.18;
      pose.modeTurnYaw = 0.16;
      pose.modeTilt = 0.125 + Math.sin(dT * 7.0) * 0.03;
    } else if (dT < 5.15) {
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = pose.waveHandRPose = 'open';
      const p3 = (dT - 3.25) / 1.90;
      const s3 = Math.sin(p3 * Math.PI * 3.0);
      const b3 = Math.abs(s3);
      pose.hopY = b3 * 0.048 * bounceScale;
      squishSpring.target = (0.095 - b3 * 0.15) * bounceScale;
      pose.armLBaseRot = -0.24 - s3 * 0.24;
      pose.armRBaseRot =  0.24 - s3 * 0.24;
      pose.waveHandLRot =  0.28 + Math.sin(p3 * Math.PI * 3.0 - 0.45) * 0.36;
      pose.waveHandRRot = -0.28 + Math.sin(p3 * Math.PI * 3.0 - 0.45) * 0.36;
      pose.legLLift = Math.max(0, s3) * 0.034;
      pose.legRLift = Math.max(0, -s3) * 0.034;
      pose.kneeLTarget = Math.max(0, s3) * 0.28;
      pose.kneeRTarget = Math.max(0, -s3) * 0.28;
      pose.legLRot = -Math.max(0, s3) * 0.13;
      pose.legRRot =  Math.max(0, -s3) * 0.13;
      pose.modeBodyX = s3 * 0.44;
      pose.modeBodyZ = s3 * 0.36;
      pose.modeTurnYaw = s3 * 0.30;
      pose.modeTilt = -s3 * 0.14;
    } else if (dT < 5.38) {
      const u = (dT - 5.15) / 0.23;
      const sqC = Math.sin(u * Math.PI);
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = pose.waveHandRPose = 'fist';
      pose.armLBaseRot = 0.04;
      pose.armRBaseRot = -0.04;
      pose.waveHandLRot = 0.10;
      pose.waveHandRRot = -0.10;
      squishSpring.target = 0.28 * sqC * bounceScale;
      pose.kneeLTarget = pose.kneeRTarget = 0.28 * sqC;
      pose.legLScaleY = pose.legRScaleY = 1.0 - 0.08 * sqC;
    } else if (dT < 6.08) {
      const u = (dT - 5.38) / 0.70;
      const air = Math.sin(u * Math.PI);
      pose.hopY = Math.pow(air, 0.78) * 0.20 * bounceScale;
      squishSpring.target = -0.15 * air * bounceScale;
      pose.useCheerArmL = pose.useCheerArmR = true;
      pose.armLBaseRot = -0.04 - air * 0.14;
      pose.armRBaseRot =  0.04 + air * 0.14;
      pose.legLMode = 'dance_kick';
      pose.legRMode = 'dance_kick';
      pose.legLRot = -0.10 - air * 0.12;
      pose.legRRot =  0.10 + air * 0.12;
      pose.legLLift = pose.legRLift = 0.024 * air;
      pose.danceTailFlare = 0.26 * air;
      pose.modeTilt = Math.sin(u * Math.PI * 2.0) * 0.04;
    } else if (dT < 6.48) {
      const u = (dT - 6.08) / 0.40;
      const cush = Math.sin(u * Math.PI);
      squishSpring.target = 0.24 * cush * bounceScale;
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = pose.waveHandRPose = 'open';
      pose.armLBaseRot = -0.16 - cush * 0.12;
      pose.armRBaseRot =  0.16 + cush * 0.12;
      pose.waveHandLRot =  0.22;
      pose.waveHandRRot = -0.22;
      pose.kneeLTarget = pose.kneeRTarget = 0.20 * cush;
      pose.danceTailFlare = 0.34 * cush;
    } else {
      pose.useWaveArmL = pose.useWaveArmR = true;
      pose.waveHandLPose = pose.waveHandRPose = 'fist';
      const u = (dT - 6.48) / 1.52;
      const b4 = Math.sin(u * Math.PI * 2.0);
      const hop4 = Math.abs(b4);
      pose.hopY = hop4 * 0.030 * bounceScale;
      squishSpring.target = (0.07 - hop4 * 0.11) * bounceScale;
      pose.armLBaseRot = -0.14 - b4 * 0.16;
      pose.armRBaseRot =  0.14 - b4 * 0.16;
      pose.waveHandLRot =  0.16 + b4 * 0.18;
      pose.waveHandRRot = -0.16 + b4 * 0.18;
      pose.legLLift = Math.max(0, b4) * 0.026;
      pose.legRLift = Math.max(0, -b4) * 0.026;
      pose.kneeLTarget = Math.max(0, b4) * 0.22;
      pose.kneeRTarget = Math.max(0, -b4) * 0.22;
      pose.modeBodyX = b4 * 0.20;
      pose.modeBodyZ = b4 * 0.16;
      pose.modeTilt = -b4 * 0.065;
    }
  } else if (state.activeMode === 'shy') {
    const shPh = t * 2.8;
    squishSpring.target = Math.sin(shPh) * 0.035 * bounceScale;
    pose.armLBaseRot = 0.16 + Math.sin(shPh) * 0.06; pose.armRBaseRot = -0.16 - Math.sin(shPh) * 0.06;
    pose.elbowLTarget = 0.36 + Math.sin(shPh * 2.0) * 0.08; pose.elbowRTarget = 0.36 - Math.sin(shPh * 2.0) * 0.08;
    pose.wristLTarget = 0.15 + Math.sin(shPh * 2.0 - 0.5) * 0.10; pose.wristRTarget = 0.15 - Math.sin(shPh * 2.0 - 0.5) * 0.10;
    pose.modeBodyX = Math.sin(shPh) * 0.16; pose.modeBodyZ = Math.sin(shPh) * 0.14;
    pose.modeTurnYaw = Math.sin(shPh * 0.5) * 0.18; pose.modeTilt = 0.08 + Math.sin(shPh) * 0.04;
  } else if (state.activeMode === 'doze') {
    const zPh = (t * 0.55) % 1.0;
    const nod = zPh < 0.78 ? Math.pow(zPh / 0.78, 1.8) : Math.pow(1.0 - (zPh - 0.78) / 0.22, 2.0);
    squishSpring.target = (0.04 + nod * 0.09 + Math.sin(t * 1.4) * 0.03) * bounceScale;
    pose.armLBaseRot = 0.08; pose.armRBaseRot = -0.08; pose.elbowLTarget = pose.elbowRTarget = 0.06;
    pose.modeBodyZ = nod * 0.14 + Math.sin(t * 0.9) * 0.08;
    pose.modeTilt = 0.06 + nod * 0.11;
  } else {
    squishSpring.target = Math.sin(t * 2.4) * 0.036 * bounceScale;
    pose.modeTilt = Math.sin(t * 1.2) * 0.025;
  }

  return pose;
}

export function smoothPoseAndPlaceRoot({ dt, state, rig, shadowMesh, pgState, rx, ry, pose }) {
  const { poseSmooth, debugTimeOverride, chibiScale } = state;

  // High-speed 90° Side-Profile Sprint transition when racing across playground
  const wantSprintTurn = (pgState && pgState.grounded && pgState.state === 'WALK' && pgState.sprintBlend > 0.28)
    ? pgState.facing * 90.0
    : 0.0;
  const turnRate = wantSprintTurn !== 0 ? 14.5 : 13.0;
  state.sprintTurnSmooth += (wantSprintTurn - state.sprintTurnSmooth) * (debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-turnRate * dt)));
  if (Math.abs(state.sprintTurnSmooth) < 0.25 && wantSprintTurn === 0) state.sprintTurnSmooth = 0;
  if (Math.abs(state.sprintTurnSmooth) > 0.01 && state.manualTurnDeg === 0 && state.activeMode !== 'turn') {
    pose.modeTurnDeg = state.sprintTurnSmooth;
  }

  // Smooth exponential pose-channel blending
  const pLerp = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-13.5 * dt));
  const pSlow = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-9.5 * dt));
  poseSmooth.sitDrop += (pose.sitDropY - poseSmooth.sitDrop) * pSlow;
  poseSmooth.hopY += (pose.hopY - poseSmooth.hopY) * (debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-20.0 * dt)));
  poseSmooth.legLStride += (pose.legLStrideX - poseSmooth.legLStride) * pLerp;
  poseSmooth.legRStride += (pose.legRStrideX - poseSmooth.legRStride) * pLerp;
  poseSmooth.legLLift += (pose.legLLift - poseSmooth.legLLift) * pLerp;
  poseSmooth.legRLift += (pose.legRLift - poseSmooth.legRLift) * pLerp;
  poseSmooth.legLScale += (pose.legLScale - poseSmooth.legLScale) * pLerp;
  poseSmooth.legRScale += (pose.legRScale - poseSmooth.legRScale) * pLerp;
  poseSmooth.legLScaleY += (pose.legLScaleY - poseSmooth.legLScaleY) * pLerp;
  poseSmooth.legRScaleY += (pose.legRScaleY - poseSmooth.legRScaleY) * pLerp;
  poseSmooth.armLStretch += (pose.armLStretch - poseSmooth.armLStretch) * pLerp;
  poseSmooth.armRStretch += (pose.armRStretch - poseSmooth.armRStretch) * pLerp;
  poseSmooth.modeTurnYaw += (pose.modeTurnYaw - poseSmooth.modeTurnYaw) * pSlow;
  poseSmooth.modeBodyX += (pose.modeBodyX - poseSmooth.modeBodyX) * pSlow;
  poseSmooth.modeBodyZ += (pose.modeBodyZ - poseSmooth.modeBodyZ) * pSlow;
  poseSmooth.modeTilt += (pose.modeTilt - poseSmooth.modeTilt) * pSlow;

  // Root placement, tumble tilt & platform-aware studio shadow
  if (pgState) {
    rig.chibiRoot.position.set(pgState.x, pgState.footY + (0.84 + poseSmooth.hopY + poseSmooth.sitDrop) * chibiScale, 0);
    rig.chibiRoot.rotation.z = pgState.tumbleAngle || 0;
    shadowMesh.position.set(pgState.x, pgState.shadowY + 0.005, 0);
    const shScale = Math.max(0.36, 1.0 - (pgState.heightAboveShadow + poseSmooth.hopY * chibiScale) * 0.46) * chibiScale * (pgState.state === 'SIT' ? 0.86 : 1.0);
    shadowMesh.scale.set(shScale, shScale, 1);
  } else {
    rig.chibiRoot.position.set(rx, ry + poseSmooth.hopY + poseSmooth.sitDrop, 0);
    rig.chibiRoot.rotation.z = 0;
    shadowMesh.position.set(rx, -0.84, 0);
    const shScale = Math.max(0.45, 1.0 - (ry + poseSmooth.hopY) * 0.42);
    shadowMesh.scale.set(shScale, shScale, 1);
  }
}
