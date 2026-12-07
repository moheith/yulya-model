/**
 * Seamless 48-angle (7.5°) zero-ghosting 360° turntable + 90° articulated
 * side-sprint + Live2D front rig handoff controller.
 */
import * as THREE from 'three';
import { TURN_CONFIG } from '../config/constants.js';
import { wrapDeg } from '../core/math.js';

export function stepTurnaround({
  dt, t, breath, rig, state, springs, bodyPull, pgState, pose, sound,
}) {
  const {
    hipsBone, sprintGroup, sprintBodyBone, bodyLocalX, bodyLocalY,
    sprintLegFBone, sprintLegBBone, matSprintLegF, matSprintLegB,
    sprintArmFBone, sprintArmBBone, matSprintBody,
    meshSprintFaceBlink, meshSprintFaceHappy, meshSprintFaceExcited,
    matSprintFaceBlink, matSprintFaceHappy, matSprintFaceExcited,
    meshTurn360, matTurn360,
  } = rig;
  const { tailL1, tailR1, ahogeSpring } = springs;
  const { tail_l: pTailL, tail_r: pTailR, ahoge: pAhoge } = bodyPull.springs;

  const targetTurnDeg = state.activeMode === 'turn'
    ? pose.modeTurnDeg
    : wrapDeg(state.manualTurnDeg + pose.modeTurnDeg);
  const turnDelta = wrapDeg(targetTurnDeg - state.smoothTurnDeg);
  state.prevSmoothTurnDeg = state.smoothTurnDeg;

  if (state.debugTimeOverride !== null || state.activeMode === 'turn') {
    state.smoothTurnDeg = targetTurnDeg;
  } else {
    state.smoothTurnDeg = wrapDeg(state.smoothTurnDeg + turnDelta * (1.0 - Math.exp(-14.0 * dt)));
  }

  const turnVelDeg = wrapDeg(state.smoothTurnDeg - state.prevSmoothTurnDeg) / Math.max(dt, 0.008);
  const spinHairWhip = THREE.MathUtils.clamp(-turnVelDeg * 0.0022, -0.45, 0.45);
  if (Math.abs(turnVelDeg) > 16) {
    ahogeSpring.impulse(THREE.MathUtils.clamp(-turnVelDeg * 0.003, -0.45, 0.45) * state.bounceScale);
  }

  const absDeg = Math.abs(state.smoothTurnDeg);
  const turnSign = state.smoothTurnDeg >= 0 ? 1 : -1;

  // During active 360° Spin, keep the 48-angle atlas seamless across 0°/360°; otherwise show full Live2D Front Rig near 0°
  const showFront = state.activeMode !== 'turn' && absDeg < 11.0;
  const isPgWalk = !!(pgState && pgState.grounded && pgState.state === 'WALK');
  const isPgSideJump = !!(pgState && (pgState.state === 'JUMP' || pgState.state === 'FALL') && Math.abs(pgState.vx) > 0.55);
  const isShowcaseWalk = state.activeMode === 'walk' && !(pgState && pgState.state !== 'IDLE' && pgState.state !== 'WALK');
  const isSideActive = isPgWalk || isPgSideJump || isShowcaseWalk;
  const showSideWalk = !showFront
    && state.activeMode !== 'turn'
    && absDeg >= 58.0 && absDeg <= 122.0
    && isSideActive
    && state.manualTurnDeg === 0;

  hipsBone.visible = showFront;
  sprintGroup.visible = showSideWalk;
  meshTurn360.visible = !showFront && !showSideWalk;

  const frontDegYaw = THREE.MathUtils.clamp(state.smoothTurnDeg / 18.0, -0.85, 0.85);
  const turnYaw = THREE.MathUtils.clamp((showFront ? frontDegYaw : 0.0) + state.poseSmooth.modeTurnYaw, -1.05, 1.05);
  let dominantTurnTag = 'back';

  if (showFront) {
    const fFrac = Math.min(1.0, absDeg / 15.0);
    hipsBone.scale.set(1.0 - fFrac * fFrac * 0.04, 1.0, 1.0);
    state.sideFaceState = 'neutral';
  } else if (showSideWalk) {
    // True directional 90° side-profile locomotion: normal walk <-> sprint <-> directional side-jump!
    const f = state.smoothTurnDeg >= 0 ? 1 : -1;
    const sb = isPgWalk
      ? THREE.MathUtils.clamp(pgState.sprintBlend || 0.0, 0.0, 1.0)
      : 0.0;
    const vxAbs = (isPgWalk || isPgSideJump)
      ? Math.abs(pgState.vx || 0.0)
      : 1.32;
    const vy = isPgSideJump ? (pgState.vy || 0.0) : 0.0;
    const sLerp = state.debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-16.0 * dt));

    dominantTurnTag = f < 0 ? 'side_l' : 'side_r';
    sprintGroup.scale.set(f, 1.0, 1.0);

    let targetBodyY = bodyLocalY;
    let targetBodyRot = -0.028;
    let targetLegF = 0, targetLegB = 0;
    let targetKneeF = 0, targetKneeB = 0;
    let targetAnkleF = 0, targetAnkleB = 0;
    let targetArmF = 0, targetArmB = 0;
    let tailSway = -0.14;
    let ahogeVal = ahogeSpring.value;
    let leanWarpX = -0.03;
    let bodyTimeRate = 1.25;

    if (isPgSideJump) {
      // Flow-matched dynamic directional side-jump arc (launch tuck -> apex float -> landing reach)
      const riseMix = THREE.MathUtils.clamp((vy - 0.35) / 2.2, 0, 1);
      const fallMix = THREE.MathUtils.clamp((-vy - 0.55) / 2.6, 0, 1);
      const apexMix = Math.max(0, 1.0 - riseMix - fallMix);

      targetBodyY = bodyLocalY + 0.022 * (riseMix + apexMix);
      targetBodyRot = -0.095 * riseMix - 0.045 * apexMix + 0.035 * fallMix;

      targetLegF = 0.58 * riseMix + 0.44 * apexMix + 0.24 * fallMix;
      targetLegB = -0.44 * riseMix - 0.24 * apexMix - 0.14 * fallMix;
      targetKneeF = 0.72 * riseMix + 0.56 * apexMix + 0.22 * fallMix;
      targetKneeB = 0.44 * riseMix + 0.48 * apexMix + 0.26 * fallMix;
      targetAnkleF = 0.28 * riseMix + 0.14 * apexMix - 0.18 * fallMix;
      targetAnkleB = -0.35 * riseMix - 0.15 * apexMix - 0.10 * fallMix;

      targetArmF = 0.68 * riseMix + 0.46 * apexMix + 0.20 * fallMix;
      targetArmB = -0.48 * riseMix - 0.28 * apexMix - 0.14 * fallMix;

      tailSway = -0.72 * riseMix - 0.48 * apexMix - 0.62 * fallMix;
      ahogeVal = ahogeSpring.value + 0.45 * riseMix - 0.30 * fallMix;
      leanWarpX = -0.11 * riseMix - 0.05 * apexMix;
      bodyTimeRate = 1.75;
    } else {
      const walkSpeedRatio = THREE.MathUtils.clamp(vxAbs / 1.32, 0.42, 1.35);
      const stepRate = THREE.MathUtils.lerp(5.4 * walkSpeedRatio, 6.8 + vxAbs * 2.3, sb);
      const prevStepIdx = Math.floor(state.sprintPhase / Math.PI);
      state.sprintPhase += dt * stepRate;
      const nextStepIdx = Math.floor(state.sprintPhase / Math.PI);
      if (state.debugTimeOverride === null && nextStepIdx !== prevStepIdx && sound) {
        sound.playSfx('step', THREE.MathUtils.lerp(0.65, 1.05, sb));
      }
      const spPh = state.debugTimeOverride !== null
        ? t * THREE.MathUtils.lerp(5.4, 11.8, sb)
        : state.sprintPhase;

      const sCycle = Math.sin(spPh);
      const cCycle = Math.cos(spPh);
      const armLag = Math.sin(spPh - 0.18);

      // Passing-peak vertical bob for normal walk (textbook biomechanics) -> flight-peak dash bounce for sprint
      const walkBob = Math.abs(cCycle) * 0.017;
      const sprintBob = Math.abs(sCycle) * 0.042;
      const stepBob = THREE.MathUtils.lerp(walkBob, sprintBob, sb) * state.bounceScale;

      const strideAmpF = THREE.MathUtils.lerp(0.30, 0.56, sb);
      const strideAmpB = THREE.MathUtils.lerp(0.28, 0.54, sb);
      targetLegF = sCycle * strideAmpF;
      targetLegB = -sCycle * strideAmpB;

      const bodyLeanBase = THREE.MathUtils.lerp(-0.028, -0.145, sb);
      const bodyLeanOsc = THREE.MathUtils.lerp(0.010, 0.025, sb);
      targetBodyY = bodyLocalY + stepBob;
      targetBodyRot = bodyLeanBase - Math.abs(sCycle) * bodyLeanOsc;

      const kneeBackK = THREE.MathUtils.lerp(0.38, 0.85, sb);
      const kneePassK = THREE.MathUtils.lerp(0.32, 0.46, sb);
      const kneeMax = THREE.MathUtils.lerp(0.55, 1.15, sb);
      targetKneeF = THREE.MathUtils.clamp(-targetLegF * kneeBackK + Math.max(0, cCycle) * kneePassK, 0, kneeMax);
      targetKneeB = THREE.MathUtils.clamp(-targetLegB * kneeBackK + Math.max(0, -cCycle) * kneePassK, 0, kneeMax);

      const ankleAmp = THREE.MathUtils.lerp(0.22, 0.55, sb);
      targetAnkleF = THREE.MathUtils.clamp(cCycle * ankleAmp, -0.6, 0.8);
      targetAnkleB = THREE.MathUtils.clamp(-cCycle * ankleAmp, -0.6, 0.8);

      targetArmF = THREE.MathUtils.lerp(-armLag * strideAmpF * 0.68, -targetLegF * 0.96, sb);
      targetArmB = THREE.MathUtils.lerp( armLag * strideAmpB * 0.64, -targetLegB * 0.92, sb);

      const tailBase = THREE.MathUtils.lerp(-0.14, -0.58, sb);
      const tailSwing = THREE.MathUtils.lerp(0.09, 0.24, sb);
      tailSway = tailBase - Math.sin(spPh - 0.5) * tailSwing;
      ahogeVal = ahogeSpring.value + THREE.MathUtils.lerp(Math.sin(spPh * 2.0) * 0.22, Math.sin(spPh) * 0.6, sb);
      leanWarpX = THREE.MathUtils.lerp(-0.03, -0.15, sb);
      bodyTimeRate = THREE.MathUtils.lerp(1.25, 1.9, sb);
    }

    sprintBodyBone.position.set(bodyLocalX, sprintBodyBone.position.y + (targetBodyY - sprintBodyBone.position.y) * sLerp, 0);
    sprintBodyBone.rotation.z += (targetBodyRot - sprintBodyBone.rotation.z) * sLerp;
    sprintLegFBone.rotation.z += (targetLegF - sprintLegFBone.rotation.z) * sLerp;
    sprintLegBBone.rotation.z += (targetLegB - sprintLegBBone.rotation.z) * sLerp;
    matSprintLegF.uniforms.uKneeBend.value += (targetKneeF - matSprintLegF.uniforms.uKneeBend.value) * sLerp;
    matSprintLegB.uniforms.uKneeBend.value += (targetKneeB - matSprintLegB.uniforms.uKneeBend.value) * sLerp;
    matSprintLegF.uniforms.uAnklePitch.value += (targetAnkleF - matSprintLegF.uniforms.uAnklePitch.value) * sLerp;
    matSprintLegB.uniforms.uAnklePitch.value += (targetAnkleB - matSprintLegB.uniforms.uAnklePitch.value) * sLerp;
    sprintArmFBone.rotation.z += (targetArmF - sprintArmFBone.rotation.z) * sLerp;
    sprintArmBBone.rotation.z += (targetArmB - sprintArmBBone.rotation.z) * sLerp;

    const tailActivePull = f > 0 ? pTailL : pTailR;
    const bodyU = matSprintBody.uniforms;
    bodyU.uTime.value = t * bodyTimeRate;
    bodyU.uBreath.value = breath;
    bodyU.uSwayL.value = tailL1.value + tailSway;
    bodyU.uSwayR.value = tailR1.value;
    bodyU.uAhoge.value = ahogeVal;
    bodyU.uLeanX.value = leanWarpX;
    bodyU.uPullL.value.set(tailActivePull.x * f, tailActivePull.y);
    bodyU.uPullAhoge.value.set(pAhoge.x * f, pAhoge.y);

    // UV-locked 90° Side-Profile Living Face Overlays (blinking, joyful sprint smile, excited grin)
    const expr = state.targetExpr;
    const isHappyExpr = expr === 'happy' || expr === 'starry' || expr === 'hearts' || expr === 'wink_l' || expr === 'wink_r';
    const isExcitedExpr = expr === 'surprised' || expr === 'smug';
    const wantHappy = (isPgSideJump ? (vy > -1.0 && vy <= 1.25) : (sb > 0.52 || isHappyExpr)) ? 1.0 : 0.0;
    const wantExcited = (!wantHappy && (isPgSideJump || (sb > 0.18 && sb <= 0.52) || isExcitedExpr)) ? 1.0 : 0.0;
    const fLerp = state.debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-12.5 * dt));

    state.sideFaceSmooth.happy += (wantHappy - state.sideFaceSmooth.happy) * fLerp;
    state.sideFaceSmooth.excited += (wantExcited - state.sideFaceSmooth.excited) * fLerp;
    const blinkOp = state.sideFaceSmooth.happy < 0.45 ? THREE.MathUtils.clamp(state.effectiveBlink, 0, 1) : 0.0;
    state.sideFaceSmooth.blink = blinkOp;

    const faceOverlays = [
      [meshSprintFaceExcited, matSprintFaceExcited, state.sideFaceSmooth.excited * (1.0 - blinkOp * 0.85)],
      [meshSprintFaceHappy,   matSprintFaceHappy,   state.sideFaceSmooth.happy],
      [meshSprintFaceBlink,   matSprintFaceBlink,   blinkOp],
    ];
    for (const [mesh, mat, op] of faceOverlays) {
      const u = mat.uniforms;
      u.uTime.value = bodyU.uTime.value;
      u.uBreath.value = bodyU.uBreath.value;
      u.uSwayL.value = bodyU.uSwayL.value;
      u.uSwayR.value = bodyU.uSwayR.value;
      u.uAhoge.value = bodyU.uAhoge.value;
      u.uLeanX.value = bodyU.uLeanX.value;
      u.uPullL.value.copy(bodyU.uPullL.value);
      u.uPullAhoge.value.copy(bodyU.uPullAhoge.value);
      u.uOpacity.value = op;
      mesh.visible = op > 0.008;
    }

    state.sideFaceState = blinkOp > 0.4
      ? 'blink'
      : (state.sideFaceSmooth.happy > 0.4
          ? 'happy'
          : (state.sideFaceSmooth.excited > 0.4 ? 'excited' : 'neutral'));
  } else {
    state.sideFaceState = 'neutral';
    const { ATLAS_COLS, ATLAS_COUNT, STEP_DEG } = TURN_CONFIG;
    const deg360 = ((state.smoothTurnDeg % 360.0) + 360.0) % 360.0;
    const cellIdx = Math.round(deg360 / STEP_DEG) % ATLAS_COUNT;
    const col = cellIdx % ATLAS_COLS;
    const row = Math.floor(cellIdx / ATLAS_COLS);

    let hairMode = 0.0;
    if (absDeg < 67.5) {
      dominantTurnTag = turnSign >= 0 ? 'f45_r' : 'f45_l';
    } else if (absDeg < 112.5) {
      dominantTurnTag = turnSign >= 0 ? 'side_r' : 'side_l';
      hairMode = turnSign >= 0 ? 1.0 : -1.0;
    } else if (absDeg < 157.5) {
      dominantTurnTag = turnSign >= 0 ? 'b135_r' : 'b135_l';
    } else {
      dominantTurnTag = 'back';
    }

    const subOff = THREE.MathUtils.clamp(wrapDeg(deg360 - cellIdx * STEP_DEG) / STEP_DEG, -0.5, 0.5);
    const leanSign = absDeg >= 135 ? -1 : 1;
    meshTurn360.scale.set(1.0 - subOff * subOff * 0.015, 1.0, 1.0);
    meshTurn360.rotation.z = -subOff * 0.008;

    matTurn360.uniforms.uCellCol.value = col;
    matTurn360.uniforms.uCellRow.value = row;
    matTurn360.uniforms.uMode.value = hairMode;
    matTurn360.uniforms.uOpacity.value = 1.0;
    matTurn360.uniforms.uTime.value = t;
    matTurn360.uniforms.uBreath.value = breath;
    matTurn360.uniforms.uSwayL.value = tailL1.value + spinHairWhip;
    matTurn360.uniforms.uSwayR.value = tailR1.value + spinHairWhip;
    matTurn360.uniforms.uAhoge.value = ahogeSpring.value;
    matTurn360.uniforms.uLeanX.value = state.bodySmooth.x * 0.34 * leanSign + subOff * 0.06;
    matTurn360.uniforms.uPullL.value.set(pTailL.x, pTailL.y);
    matTurn360.uniforms.uPullR.value.set(pTailR.x, pTailR.y);
    matTurn360.uniforms.uPullAhoge.value.set(pAhoge.x, pAhoge.y);
  }

  return { showFront, frontDegYaw, turnYaw, dominantTurnTag };
}
