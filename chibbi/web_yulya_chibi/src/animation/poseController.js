/**
 * Full-body pose state machine for Chibi Yulya:
 *   pickedUp -> JUMP/FALL -> 360° Spin -> SIT -> WALK -> hop -> wave -> walk -> dance -> shy -> doze -> idle
 * Plus smooth exponential pose-channel blending & root/shadow grounding.
 */
import * as THREE from 'three';
import { PX, Z, TURN_CONFIG } from '../config/constants.js';

/** Subtle front-rig transition step during the brief 0.08s turn into side-profile walking. */
function applyTurnEntryWalkPose({ pose, wPh, f, amp }) {
  const sL = Math.sin(wPh) * amp;
  pose.legLMode = 'stand';
  pose.legRMode = 'stand';
  pose.legFaceSign = 1;
  pose.legLRot = f * sL * 0.08;
  pose.legRRot = -f * sL * 0.08;
  pose.armLBaseRot =  0.08 - f * sL * 0.08;
  pose.armRBaseRot = -0.08 - f * sL * 0.08;
  pose.modeTurnYaw = f * 0.18 * amp;
}

export function computeBasePose({
  dt, t, breath, breathLag, state, springs, bodyPull, pgState, rvx, rvy, actions, idleLife, onTurnUiSync, onHopLand,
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
    armLTint: 1.0,
    armRTint: 1.0,
    sitSwingL: 0.0,
    sitSwingR: 0.0,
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
    // Flow-matched vertical jump & apex hang-time + directional side-jump prep (`preview_jump_landing.mp4`)
    pose.forceUngrounded = true;
    const vy = pgState.vy;
    const f = pgState.facing;
    const isSideJump = Math.abs(pgState.vx) > 0.55;
    const rising = vy > 0.9;
    const apex = vy >= -1.2 && vy <= 0.9;

    squishSpring.target = (rising ? -0.15 : (apex ? -0.04 : 0.06)) * bounceScale;

    if (!isSideJump) {
      if (rising) {
        // Joyful overhead cheer launch (matches Flow preview Row 1 Col 4 -> Row 2 Col 1)
        pose.useCheerArmL = true;
        pose.useCheerArmR = true;
        pose.armLBaseRot = -0.05;
        pose.armRBaseRot =  0.05;
        pose.legLRot = -0.08;
        pose.legRRot =  0.08;
        pose.legLLift = pose.legRLift = 0.018;
        pose.kneeLTarget = pose.kneeRTarget = 0.14;
        pose.ankleLTarget = pose.ankleRTarget = 0.24;
        pose.legLScaleY = pose.legRScaleY = 0.96;
      } else if (apex) {
        // Peak hang-time: cute tucked knees + open joyful arms + butterfly twin-tail flare!
        pose.useWaveArmL = true;
        pose.useWaveArmR = true;
        pose.waveHandLPose = 'open';
        pose.waveHandRPose = 'open';
        pose.armLBaseRot = -0.34;
        pose.armRBaseRot =  0.34;
        pose.waveHandLRot =  0.30;
        pose.waveHandRRot = -0.30;
        pose.legLRot = -0.12;
        pose.legRRot =  0.12;
        pose.legLLift = pose.legRLift = 0.056;
        pose.kneeLTarget = pose.kneeRTarget = 0.36;
        pose.ankleLTarget = pose.ankleRTarget = 0.22;
        pose.legLScaleY = pose.legRScaleY = 0.87;
        pose.danceTailFlare = 0.28;
      } else {
        // Falling touchdown reach: legs prepare cleanly for landing cushion
        const fl = Math.sin(t * 9.5) * 0.04;
        pose.armLBaseRot = -0.26 + fl;
        pose.armRBaseRot =  0.26 - fl;
        pose.elbowLTarget = pose.elbowRTarget = 0.20;
        pose.legLRot = -0.14 + fl;
        pose.legRRot =  0.14 - fl;
        pose.legLLift = pose.legRLift = 0.012;
        pose.kneeLTarget = pose.kneeRTarget = 0.14;
        pose.ankleLTarget = pose.ankleRTarget = 0.16;
        pose.danceTailFlare = 0.18;
      }
      pose.modeTurnYaw = 0.0;
      pose.modeBodyX = 0.0;
      pose.modeTilt = Math.sin(t * 7.0) * 0.03;
    } else {
      // Brief front-rig transition while pivoting to 90° directional side-jump rig
      pose.armLBaseRot = rising ? -0.38 : -0.22;
      pose.armRBaseRot = rising ?  0.38 :  0.22;
      pose.modeTurnYaw = f * 0.28;
      pose.modeTilt = -f * 0.05;
    }

    tailL1.impulse((-pgState.vx * 0.020 + vy * 0.014) * bounceScale);
    tailR1.impulse((-pgState.vx * 0.020 - vy * 0.014) * bounceScale);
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
    // 8.0-second silky-smooth continuous sitting choreography (zero binary sprite pops!):
    //   Phase 1 (0.00-4.40s): Calm, gentle alternating shin pendulum dangle with soft under-bench depth shading
    //   Phase 2 (4.40-6.20s): Soft cute synced double-toe lift with warm happy smile & subtle tail sway
    //   Phase 3 (6.20-8.00s): Extra-calm relaxed rest dangle with sparkling open eyes
    pose.forceUngrounded = true;
    pose.useSitArms = true;
    const onBench = !!(pgState && pgState.onPlatform);
    pose.sitDropY = onBench ? -0.255 : -0.055;

    state.sitKickPhase = (state.sitKickPhase + dt) % 8.0;
    const sT = state.debugTimeOverride !== null ? ((t % 8.0) + 8.0) % 8.0 : state.sitKickPhase;

    if (!state.sitUserExprLock && !bodyPull.activePart) {
      const wantExpr = (sT < 1.20 || (sT >= 4.45 && sT < 6.15)) ? 'happy' : 'relaxed';
      if (state.targetExpr !== wantExpr) actions.setExpression(wantExpr, 0);
      if (wantExpr === 'relaxed') state.blushTarget = 0.36;
    }

    pose.legLMode = pose.legRMode = 'sit';
    pose.legLStrideX =  3 * PX;
    pose.legRStrideX = -3 * PX;

    const sway = Math.sin(sT * 1.57);
    let swingL = 0.0;
    let swingR = 0.0;

    if (sT < 4.40) {
      // Smooth calm alternating pendulum dangle (~2.9s full cycle, fades smoothly at boundaries)
      const env = Math.sin(Math.min(1, sT / 0.55) * Math.PI * 0.5) * Math.sin(Math.min(1, (4.40 - sT) / 0.55) * Math.PI * 0.5);
      const k = Math.sin(sT * 2.15) * env;
      swingL =  k * 0.65;
      swingR = -k * 0.65;
      pose.legLRot = -0.02 + k * 0.032;
      pose.legRRot =  0.02 + k * 0.032;
      pose.legLLift = 0.015 + Math.max(0, swingL) * 0.016;
      pose.legRLift = 0.015 + Math.max(0, swingR) * 0.016;
      pose.modeTilt = sway * 0.048 + k * 0.012;
      pose.modeBodyX = sway * 0.065;
      pose.modeBodyZ = sway * 0.095;
      squishSpring.target = (0.048 + breath * 0.022) * bounceScale;
    } else if (sT < 6.20) {
      // Soft eased double-toe forward lift (zero-slope sin² bell curve -> buttery smooth entry & exit!)
      const u = (sT - 4.40) / 1.80;
      const s = Math.sin(u * Math.PI);
      const lift = s * s;
      const micro = Math.sin(u * Math.PI * 2.0) * 0.08 * lift;
      swingL = 0.12 + lift * 0.72 + micro;
      swingR = 0.12 + lift * 0.72 - micro;
      pose.legLRot = -0.022 - lift * 0.042;
      pose.legRRot =  0.022 + lift * 0.042;
      pose.legLLift = 0.018 + lift * 0.026;
      pose.legRLift = 0.018 + lift * 0.026;
      pose.danceTailFlare = 0.09 * lift;
      pose.modeTilt = Math.sin(u * Math.PI * 2.0) * 0.052;
      pose.modeBodyX = Math.sin(u * Math.PI * 2.0) * 0.055;
      pose.modeBodyZ = Math.sin(u * Math.PI * 2.0) * 0.09;
      squishSpring.target = (0.042 + lift * 0.045 + breath * 0.02) * bounceScale;
    } else {
      // Extra-calm relaxed settle dangle
      const u = (sT - 6.20) / 1.80;
      const d = Math.sin(u * Math.PI * 2.0) * 0.28;
      swingL =  d;
      swingR = -d;
      pose.legLRot = -0.018 + d * 0.025;
      pose.legRRot =  0.018 + d * 0.025;
      pose.legLLift = 0.014 + Math.max(0, swingL) * 0.010;
      pose.legRLift = 0.014 + Math.max(0, swingR) * 0.010;
      pose.modeTilt = sway * 0.036;
      pose.modeBodyZ = sway * 0.07;
      squishSpring.target = (0.052 + breath * 0.026) * bounceScale;
    }

    pose.sitSwingL = swingL;
    pose.sitSwingR = swingR;
    pose.legLScale = 0.96;
    pose.legRScale = 0.96;
    pose.legLScaleY = 0.96;
    pose.legRScaleY = 0.96;
    pose.legLTint = 1.0 - Math.max(0, -swingL) * 0.11 + Math.max(0, swingL) * 0.02;
    pose.legRTint = 1.0 - Math.max(0, -swingR) * 0.11 + Math.max(0, swingR) * 0.02;

    // Keep propped bench hands gently planted on seat edge as torso sways
    pose.armLBaseRot = -pose.modeBodyZ * 0.14 + breathLag * 0.02;
    pose.armRBaseRot = -pose.modeBodyZ * 0.14 - breathLag * 0.02;
  } else if (pgState && pgState.state === 'WALK') {
    const f = pgState.facing;
    const spdNorm = THREE.MathUtils.clamp(Math.abs(pgState.vx) / 1.32, 0.25, 1.5);
    state.walkPhase += dt * (2.2 + spdNorm * 4.4);
    const wPh = state.debugTimeOverride !== null ? t * 5.4 : state.walkPhase;
    applyTurnEntryWalkPose({ pose, wPh, f, amp: Math.min(1.0, spdNorm) });
  } else if (state.activeMode === 'hop') {
    // Flow-matched showcase jump loop (`preview_jump_landing.mp4`):
    //   0.00-0.20: crisp knee-bend anticipation crouch
    //   0.20-0.84: overhead cheer launch -> apex knee-tuck + butterfly twin-tail flare -> landing reach
    //   0.84-1.00: cushioned landing squash + subtle boot dust puff
    const hopFreq = 1.15;
    const prevPh = ((t - dt) * hopFreq) % 1.0;
    const ph = ((t * hopFreq) % 1.0 + 1.0) % 1.0;
    if (prevPh < 0.84 && ph >= 0.84 && onHopLand) {
      onHopLand();
    }
    if (ph < 0.20) {
      const u = ph / 0.20;
      const crouch = Math.sin(u * Math.PI);
      pose.sitDropY = -0.052 * crouch * bounceScale;
      squishSpring.target = 0.26 * crouch * bounceScale;
      pose.kneeLTarget = pose.kneeRTarget = 0.34 * crouch;
      pose.legLScaleY = pose.legRScaleY = 1.0 - 0.08 * crouch;
      pose.armLBaseRot = -0.14 - crouch * 0.24;
      pose.armRBaseRot =  0.14 + crouch * 0.24;
      pose.danceTailFlare = 0.10 * crouch;
    } else if (ph < 0.84) {
      pose.forceUngrounded = true;
      const u = (ph - 0.20) / 0.64;
      const air = Math.sin(u * Math.PI);
      pose.hopY = Math.pow(air, 0.82) * 0.24 * bounceScale;
      squishSpring.target = (u < 0.35 ? -0.15 : (u < 0.72 ? -0.05 : 0.04)) * air * bounceScale;
      if (u < 0.44) {
        pose.useCheerArmL = pose.useCheerArmR = true;
        pose.armLBaseRot = -0.05 - air * 0.08;
        pose.armRBaseRot =  0.05 + air * 0.08;
      } else {
        pose.useWaveArmL = pose.useWaveArmR = true;
        pose.waveHandLPose = pose.waveHandRPose = 'open';
        pose.armLBaseRot = -0.32 - air * 0.14;
        pose.armRBaseRot =  0.32 + air * 0.14;
        pose.waveHandLRot =  0.28 + air * 0.14;
        pose.waveHandRRot = -0.28 - air * 0.14;
      }
      pose.legLRot = -0.10 - air * 0.12;
      pose.legRRot =  0.10 + air * 0.12;
      pose.legLLift = pose.legRLift = 0.052 * air;
      pose.kneeLTarget = pose.kneeRTarget = 0.34 * air;
      pose.ankleLTarget = pose.ankleRTarget = 0.22 * air;
      pose.legLScaleY = pose.legRScaleY = 1.0 - 0.12 * air;
      pose.danceTailFlare = 0.28 * air;
      pose.modeTilt = Math.sin(u * Math.PI * 2.0) * 0.055;
      pose.modeBodyZ = Math.sin(u * Math.PI * 2.0) * 0.20;
    } else {
      const u = (ph - 0.84) / 0.16;
      const cush = Math.sin(u * Math.PI);
      pose.sitDropY = -0.044 * cush * bounceScale;
      squishSpring.target = 0.24 * cush * bounceScale;
      pose.kneeLTarget = pose.kneeRTarget = 0.30 * cush;
      pose.legLScaleY = pose.legRScaleY = 1.0 - 0.07 * cush;
      pose.armLBaseRot = -0.10;
      pose.armRBaseRot =  0.10;
      pose.danceTailFlare = 0.16 * cush;
    }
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
    state.walkPhase += dt * 5.4;
    const wPh = state.debugTimeOverride !== null ? t * 5.4 : state.walkPhase;
    applyTurnEntryWalkPose({ pose, wPh, f: 1, amp: 1.0 });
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
    if (idleLife && idleLife.active !== 'none') {
      squishSpring.target += idleLife.squishTarget;
      pose.modeTilt += idleLife.headTilt;
      pose.modeBodyX += idleLife.bodyX;
      pose.modeBodyZ += idleLife.bodyZ;
      pose.danceTailFlare += idleLife.tailFlare;
      if (idleLife.useCheerArms) {
        pose.useCheerArmL = true;
        pose.useCheerArmR = true;
        pose.armLBaseRot = idleLife.armLRot;
        pose.armRBaseRot = idleLife.armRRot;
      } else {
        pose.armLBaseRot += idleLife.armLRot;
        pose.armRBaseRot += idleLife.armRRot;
      }
    }
  }

  // Cushioned landing knee-bend absorption on Playground touchdown
  if (state.landTimer > 0) {
    state.landTimer = Math.max(0, state.landTimer - dt);
    if (!pose.forceUngrounded && (!pgState || pgState.grounded)) {
      const landEnv = Math.sin((state.landTimer / 0.26) * Math.PI);
      const imp = THREE.MathUtils.clamp(state.landImpact, 0.35, 1.35);
      pose.sitDropY -= 0.044 * landEnv * imp * bounceScale;
      pose.kneeLTarget += 0.32 * landEnv * imp;
      pose.kneeRTarget += 0.32 * landEnv * imp;
      pose.legLScaleY = Math.min(pose.legLScaleY, 1.0 - 0.075 * landEnv * imp);
      pose.legRScaleY = Math.min(pose.legRScaleY, 1.0 - 0.075 * landEnv * imp);
      squishSpring.target += 0.20 * landEnv * imp * bounceScale;
    }
  }

  return pose;
}

export function smoothPoseAndPlaceRoot({ dt, state, rig, shadowMesh, pgState, rx, ry, pose }) {
  const { poseSmooth, debugTimeOverride, chibiScale } = state;

  // True directional 90° Side-Profile Walk, Sprint & Side-Jump turn (faces exact travel direction — zero crab walking!)
  const isPgWalk = !!(pgState && pgState.grounded && pgState.state === 'WALK');
  const isPgSideJump = !!(pgState && (pgState.state === 'JUMP' || pgState.state === 'FALL') && Math.abs(pgState.vx) > 0.55);
  const isShowcaseWalk = state.activeMode === 'walk' && !(pgState && pgState.state !== 'IDLE' && pgState.state !== 'WALK');
  const wantWalkTurn = (isPgWalk || isPgSideJump)
    ? (pgState.facing >= 0 ? 90.0 : -90.0)
    : (isShowcaseWalk ? 90.0 : 0.0);
  const turnRate = wantWalkTurn !== 0 ? 17.5 : 13.5;
  state.sprintTurnSmooth += (wantWalkTurn - state.sprintTurnSmooth) * (debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-turnRate * dt)));
  if (Math.abs(state.sprintTurnSmooth) < 0.25 && wantWalkTurn === 0) state.sprintTurnSmooth = 0;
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
