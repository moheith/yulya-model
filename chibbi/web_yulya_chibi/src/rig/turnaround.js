/**
 * Seamless 48-angle (7.5°) zero-ghosting 360° turntable + 90° articulated
 * side-sprint + Live2D front rig handoff controller.
 */
import * as THREE from 'three';
import { TURN_CONFIG } from '../config/constants.js';
import { wrapDeg } from '../core/math.js';

export function stepTurnaround({
  dt, t, breath, rig, state, springs, bodyPull, pgState, pose,
}) {
  const {
    hipsBone, sprintGroup, sprintBodyBone, bodyLocalX, bodyLocalY,
    sprintLegFBone, sprintLegBBone, matSprintLegF, matSprintLegB,
    sprintArmFBone, sprintArmBBone, matSprintBody,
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
  const isShowcaseWalk = state.activeMode === 'walk' && !(pgState && pgState.state !== 'IDLE' && pgState.state !== 'WALK');
  const isWalkingOrSprinting = isPgWalk || isShowcaseWalk;
  const showSideWalk = !showFront
    && state.activeMode !== 'turn'
    && absDeg >= 58.0 && absDeg <= 122.0
    && isWalkingOrSprinting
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
  } else if (showSideWalk) {
    // True directional side-profile locomotion: smoothly blends calm upright normal walk (sb=0) ↔ fast sprint (sb=1)
    const f = state.smoothTurnDeg >= 0 ? 1 : -1;
    const sb = isPgWalk
      ? THREE.MathUtils.clamp(pgState.sprintBlend || 0.0, 0.0, 1.0)
      : 0.0;
    const vxAbs = isPgWalk
      ? Math.abs(pgState.vx || 0.0)
      : 1.32;

    dominantTurnTag = f < 0 ? 'side_l' : 'side_r';

    const walkSpeedRatio = THREE.MathUtils.clamp(vxAbs / 1.32, 0.42, 1.35);
    const stepRate = THREE.MathUtils.lerp(5.4 * walkSpeedRatio, 6.8 + vxAbs * 2.3, sb);
    state.sprintPhase += dt * stepRate;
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
    const legF = sCycle * strideAmpF;
    const legB = -sCycle * strideAmpB;

    const bodyLeanBase = THREE.MathUtils.lerp(-0.028, -0.145, sb);
    const bodyLeanOsc = THREE.MathUtils.lerp(0.010, 0.025, sb);

    sprintGroup.scale.set(f, 1.0, 1.0);
    sprintBodyBone.position.set(bodyLocalX, bodyLocalY + stepBob, 0);
    sprintBodyBone.rotation.z = bodyLeanBase - Math.abs(sCycle) * bodyLeanOsc;

    sprintLegFBone.rotation.z = legF;
    sprintLegBBone.rotation.z = legB;

    const kneeBackK = THREE.MathUtils.lerp(0.38, 0.85, sb);
    const kneePassK = THREE.MathUtils.lerp(0.32, 0.46, sb);
    const kneeMax = THREE.MathUtils.lerp(0.55, 1.15, sb);
    matSprintLegF.uniforms.uKneeBend.value = THREE.MathUtils.clamp(-legF * kneeBackK + Math.max(0, cCycle) * kneePassK, 0, kneeMax);
    matSprintLegB.uniforms.uKneeBend.value = THREE.MathUtils.clamp(-legB * kneeBackK + Math.max(0, -cCycle) * kneePassK, 0, kneeMax);

    const ankleAmp = THREE.MathUtils.lerp(0.22, 0.55, sb);
    matSprintLegF.uniforms.uAnklePitch.value = THREE.MathUtils.clamp(cCycle * ankleAmp, -0.6, 0.8);
    matSprintLegB.uniforms.uAnklePitch.value = THREE.MathUtils.clamp(-cCycle * ankleAmp, -0.6, 0.8);

    // Relaxed counter-swinging sleeves in walk -> energetic pumping sleeves in sprint
    const armF = THREE.MathUtils.lerp(-armLag * strideAmpF * 0.68, -legF * 0.96, sb);
    const armB = THREE.MathUtils.lerp( armLag * strideAmpB * 0.64, -legB * 0.92, sb);
    sprintArmFBone.rotation.z = armF;
    sprintArmBBone.rotation.z = armB;

    const tailActivePull = f > 0 ? pTailL : pTailR;
    matSprintBody.uniforms.uTime.value = t * THREE.MathUtils.lerp(1.25, 1.9, sb);
    matSprintBody.uniforms.uBreath.value = breath;
    const tailBase = THREE.MathUtils.lerp(-0.14, -0.58, sb);
    const tailSwing = THREE.MathUtils.lerp(0.09, 0.24, sb);
    matSprintBody.uniforms.uSwayL.value = tailL1.value + tailBase - Math.sin(spPh - 0.5) * tailSwing;
    matSprintBody.uniforms.uSwayR.value = tailR1.value;
    matSprintBody.uniforms.uAhoge.value = ahogeSpring.value + THREE.MathUtils.lerp(Math.sin(spPh * 2.0) * 0.22, Math.sin(spPh) * 0.6, sb);
    matSprintBody.uniforms.uLeanX.value = THREE.MathUtils.lerp(-0.03, -0.15, sb);
    matSprintBody.uniforms.uPullL.value.set(tailActivePull.x * f, tailActivePull.y);
    matSprintBody.uniforms.uPullAhoge.value.set(pAhoge.x * f, pAhoge.y);
  } else {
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
