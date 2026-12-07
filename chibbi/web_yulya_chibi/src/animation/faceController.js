/**
 * Applies Live2D talking head/eye performance, secondary springs, bone transforms,
 * 14 interpolated expressions, 6 vowel visemes, 6 comic FX overlays, ahoge & twin-tails.
 */
import * as THREE from 'three';
import { PX, Z } from '../config/constants.js';
import { EXPR_CFG } from '../config/expressions.js';
import { evalTorsoWarpOffset } from '../core/shaders.js';
import { VISEMES } from './lipsync.js';

const EXPR_CHANNELS = [
  'openL', 'openR', 'happy', 'star', 'squint', 'dizzy', 'hearts', 'teary', 'sleepyEye',
  'fxPuff', 'fxZzz', 'fxHearts', 'fxSparkles',
  'browLift', 'browTiltL', 'browTiltR', 'pupil',
  'blushBridge', 'blushHatch', 'blushWarm', 'cheekPuff', 'gloom',
];

export function stepFaceAndBones({
  dt, t, breath, breathLag, sq, hSq,
  rig, shaders, state, springs, bodyPull, lipSync, pose, turnInfo, actions,
}) {
  const {
    legWarpUniforms, torsoWarpUniforms, neckBridgeUniforms, headWarpUniforms,
  } = shaders;
  const {
    groundPivot, hipsBone, HIPS_BASE_Y, LEG_L_BASE, LEG_R_BASE, ARM_L_BASE, ARM_R_BASE, HEAD_BASE_Y,
    legLBone, legRBone, meshLegL, meshLegR, matLegL, matLegR, walkLegL, walkLegR,
    torsoBone, armLBone, armRBone, meshArmL, meshArmR, matArmL, matArmR,
    walkArmL, walkArmR, matWalkArmL, matWalkArmR,
    cheerArmL, cheerArmR, shyUpperArmL, shyForeArmL, shyUpperArmR, shyForeArmR,
    sitArmL, sitArmR,
    waveArmL, waveArmR, headBone, ahogeBone, tailLBone, tailRBone, matTailL, matTailR,
    fpEyeL, fpEyeR, eyeL, eyeR, fpBrowL, fpBrowR, browLGroup, browRGroup,
    fpMouth, mouthGroup, mouthMats, visemeMats,
    matSweatdrop, sweatdropMesh, matFxPuff, fxPuffMesh, matFxZzz, fxZzzMesh,
    matFxHearts, fxHeartsMesh, matFxSparkles, fxSparklesMesh,
    matFxMusic, fxMusicMesh, matFxAnger, fxAngerMesh,
  } = rig;
  const {
    headTiltSpring, bodyBendSpring, bangsSpring, armLSpring, armRSpring,
    tailL1, tailL2, tailR1, tailR2, ahogeSpring, eyeShineSpringX, eyeShineSpringY,
  } = springs;
  const {
    cheek_l: pCheekL, cheek_r: pCheekR,
    tail_l: pTailL, tail_r: pTailR,
    ahoge: pAhoge,
  } = bodyPull.springs;
  const { showFront, frontDegYaw, turnYaw } = turnInfo;
  const { poseSmooth, exprState, bounceScale, parallaxScale, debugTimeOverride } = state;

  // 1. Step Live2D vowel viseme & expressive talking head/eye engine BEFORE head/body transforms
  const ls = lipSync.step(dt, debugTimeOverride !== null);
  const talkPoseScale = (state.pickedUp || state.activeMode === 'dance') ? 0.35 : 1.0;

  bodyBendSpring.target = state.bodySmooth.x * parallaxScale
    + poseSmooth.modeBodyX
    + (showFront ? frontDegYaw * 0.25 : 0)
    + ls.talkBodySway * talkPoseScale;
  const bodyX = THREE.MathUtils.clamp(bodyBendSpring.step(dt), -1.35, 1.35);
  const bodyY = THREE.MathUtils.clamp(state.bodySmooth.y * parallaxScale, -1.2, 1.2);
  const bodyZ = THREE.MathUtils.clamp(bodyX * 0.65 + poseSmooth.modeBodyZ, -1.35, 1.35);
  const angleX = THREE.MathUtils.clamp(state.headSmooth.x * parallaxScale + turnYaw * 0.96 + ls.talkHeadYaw * talkPoseScale, -1.30, 1.30);
  const angleY = THREE.MathUtils.clamp(state.headSmooth.y * parallaxScale + breathLag * 0.035 + ls.talkHeadPitch * talkPoseScale, -1.2, 1.2);

  headTiltSpring.target = -angleX * 0.095 + poseSmooth.modeTilt + breathLag * 0.012 + ls.talkHeadTilt * talkPoseScale;
  const headZ = headTiltSpring.step(dt);
  const bangsSway = bangsSpring.step(dt);
  const armLSway = armLSpring.step(dt);
  const armRSway = armRSpring.step(dt);
  const ah = ahogeSpring.step(dt);

  tailL1.target = -bodyX * 0.12 - turnYaw * 0.18 - pose.danceTailFlare;
  tailR1.target = -bodyX * 0.12 - turnYaw * 0.18 + pose.danceTailFlare;
  const tL1 = tailL1.step(dt);
  const tR1 = tailR1.step(dt);
  tailL2.target = tL1 * 1.25;
  tailR2.target = tR1 * 1.25;
  const tL2 = tailL2.step(dt);
  const tR2 = tailR2.step(dt);

  // 2. Apply Live2D deformations across bone hierarchy
  groundPivot.scale.set(1.0 + sq * 0.085, 1.0 - sq * 0.075, 1.0);

  const grounded = (!pose.forceUngrounded && !state.pickedUp && pose.hopY < 0.015) ? 1.0 : 0.0;
  const hipShiftX = bodyX * 0.044 * (grounded > 0.5 ? 1.0 : 0.45);
  const hipShiftY = (-Math.abs(bodyX) * 0.015 + bodyY * 0.016) * grounded;
  hipsBone.position.set(hipShiftX, HIPS_BASE_Y + hipShiftY, 0);
  hipsBone.rotation.z = -bodyX * 0.036;

  const jLerp = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-14.0 * dt));
  legWarpUniforms.uHipShiftX.value = hipShiftX;
  legWarpUniforms.uHipShiftY.value = hipShiftY;
  legWarpUniforms.uGrounded.value += (grounded - legWarpUniforms.uGrounded.value) * (debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-16.0 * dt)));

  meshLegL.visible = pose.legLMode === 'stand';
  walkLegL.contactMesh.visible = pose.legLMode === 'walk_contact';
  walkLegL.passingMesh.visible = pose.legLMode === 'walk_passing';
  walkLegL.pushMesh.visible    = pose.legLMode === 'walk_push';
  walkLegL.sitMesh.visible     = pose.legLMode === 'sit';
  walkLegL.danceKickMesh.visible = pose.legLMode === 'dance_kick';
  walkLegL.contactMesh.renderOrder = walkLegL.passingMesh.renderOrder = walkLegL.pushMesh.renderOrder = pose.legLOrder;
  walkLegL.setTint(pose.legLOrder === Z.LEG_BACK ? 0.84 : pose.legLTint);
  walkLegL.matSit.uniforms.uSwing.value += (pose.sitSwingL - walkLegL.matSit.uniforms.uSwing.value) * jLerp;

  meshLegR.visible = pose.legRMode === 'stand';
  walkLegR.contactMesh.visible = pose.legRMode === 'walk_contact';
  walkLegR.passingMesh.visible = pose.legRMode === 'walk_passing';
  walkLegR.pushMesh.visible    = pose.legRMode === 'walk_push';
  walkLegR.sitMesh.visible     = pose.legRMode === 'sit';
  walkLegR.danceKickMesh.visible = pose.legRMode === 'dance_kick';
  walkLegR.contactMesh.renderOrder = walkLegR.passingMesh.renderOrder = walkLegR.pushMesh.renderOrder = pose.legROrder;
  walkLegR.setTint(pose.legROrder === Z.LEG_BACK ? 0.84 : pose.legRTint);
  walkLegR.matSit.uniforms.uSwing.value += (pose.sitSwingR - walkLegR.matSit.uniforms.uSwing.value) * jLerp;

  const turnStanceX = state.activeMode === 'walk' ? 0.0 : turnYaw * 0.018;
  legLBone.position.set(LEG_L_BASE.x + poseSmooth.legLStride + turnStanceX * (turnYaw > 0 ? 0.5 : 1.1), LEG_L_BASE.y + poseSmooth.legLLift, 0);
  legRBone.position.set(LEG_R_BASE.x + poseSmooth.legRStride + turnStanceX * (turnYaw < 0 ? 0.5 : 1.1), LEG_R_BASE.y + poseSmooth.legRLift, 0);
  legLBone.scale.set(poseSmooth.legLScale * pose.legFaceSign, poseSmooth.legLScale * poseSmooth.legLScaleY, 1);
  legRBone.scale.set(poseSmooth.legRScale * pose.legFaceSign, poseSmooth.legRScale * poseSmooth.legRScaleY, 1);
  matLegL.uniforms.uScaleX.value = 1.0 + Math.max(0, turnYaw) * 0.04 - Math.max(0, -turnYaw) * 0.14;
  matLegR.uniforms.uScaleX.value = 1.0 + Math.max(0, -turnYaw) * 0.04 - Math.max(0, turnYaw) * 0.14;
  legLBone.rotation.z += (pose.legLRot - legLBone.rotation.z) * jLerp;
  legRBone.rotation.z += (pose.legRRot - legRBone.rotation.z) * jLerp;
  matLegL.uniforms.uKneeBend.value += (pose.kneeLTarget - matLegL.uniforms.uKneeBend.value) * jLerp;
  matLegR.uniforms.uKneeBend.value += (pose.kneeRTarget - matLegR.uniforms.uKneeBend.value) * jLerp;
  matLegL.uniforms.uAnklePitch.value += (pose.ankleLTarget - matLegL.uniforms.uAnklePitch.value) * jLerp;
  matLegR.uniforms.uAnklePitch.value += (pose.ankleRTarget - matLegR.uniforms.uAnklePitch.value) * jLerp;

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

  const showCheerL = pose.useCheerArmL && pose.armLPullMag <= 0.03;
  const showCheerR = pose.useCheerArmR && pose.armRPullMag <= 0.03;
  const showShyL = pose.useWaveArmL && pose.waveHandLPose === 'shy' && !showCheerL && pose.armLPullMag <= 0.03;
  const showShyR = pose.useWaveArmR && pose.waveHandRPose === 'shy' && !showCheerR && pose.armRPullMag <= 0.03;
  const showSitArmL = pose.useSitArms && !pose.useWaveArmL && !showCheerL && !showShyL && pose.armLPullMag <= 0.03;
  const showSitArmR = pose.useSitArms && !pose.useWaveArmR && !showCheerR && !showShyR && pose.armRPullMag <= 0.03;
  const showSpecialL = showCheerL || showShyL || showSitArmL;
  const showSpecialR = showCheerR || showShyR || showSitArmR;
  const showWalkL = pose.useWalkArms && !pose.useWaveArmL && !showSpecialL && pose.armLPullMag <= 0.03;
  const showWalkR = pose.useWalkArms && !pose.useWaveArmR && !showSpecialR && pose.armRPullMag <= 0.03;
  const showWaveL = pose.useWaveArmL && !showSpecialL && pose.armLPullMag <= 0.03;
  const showWaveR = pose.useWaveArmR && !showSpecialR && pose.armRPullMag <= 0.03;

  meshArmL.visible = !showWaveL && !showWalkL && !showSpecialL;
  walkArmL.visible = showWalkL;
  walkArmL.scale.set(pose.walkArmSign, 1, 1);
  walkArmL.renderOrder = pose.walkArmSign > 0 ? Z.ARM_NEAR : Z.ARM_BACK;
  matWalkArmL.uniforms.uTint.value = pose.walkArmSign > 0 ? 1.0 : 0.85;
  cheerArmL.visible = showCheerL;
  shyUpperArmL.visible = showShyL;
  shyForeArmL.visible = showShyL;
  sitArmL.visible = showSitArmL;
  waveArmL.grp.visible = showWaveL;
  if (showWaveL) waveArmL.setHandPose(pose.waveHandLPose);

  meshArmR.visible = !showWaveR && !showWalkR && !showSpecialR;
  walkArmR.visible = showWalkR;
  walkArmR.scale.set(pose.walkArmSign, 1, 1);
  walkArmR.renderOrder = pose.walkArmSign > 0 ? Z.ARM_BACK : Z.ARM_NEAR;
  matWalkArmR.uniforms.uTint.value = pose.walkArmSign > 0 ? 0.85 : 1.0;
  cheerArmR.visible = showCheerR;
  shyUpperArmR.visible = showShyR;
  shyForeArmR.visible = showShyR;
  sitArmR.visible = showSitArmR;
  waveArmR.grp.visible = showWaveR;
  if (showWaveR) waveArmR.setHandPose(pose.waveHandRPose);

  const lockArmSway = (showShyL && showShyR) || (showSitArmL && showSitArmR);
  armLBone.rotation.z += ((lockArmSway ? pose.armLBaseRot : pose.armLBaseRot + bodyX * 0.13 + armLSway * 0.35) - armLBone.rotation.z) * jLerp;
  armRBone.rotation.z += ((lockArmSway ? pose.armRBaseRot : pose.armRBaseRot + bodyX * 0.13 + armRSway * 0.35) - armRBone.rotation.z) * jLerp;
  armLBone.scale.set(1.0 + (poseSmooth.armLStretch - 1.0) * 0.35, poseSmooth.armLStretch, 1.0);
  armRBone.scale.set(1.0 + (poseSmooth.armRStretch - 1.0) * 0.35, poseSmooth.armRStretch, 1.0);
  waveArmL.handBone.rotation.z += (pose.waveHandLRot - waveArmL.handBone.rotation.z) * jLerp;
  waveArmR.handBone.rotation.z += (pose.waveHandRRot - waveArmR.handBone.rotation.z) * jLerp;
  matArmL.uniforms.uElbowBend.value += (pose.elbowLTarget - matArmL.uniforms.uElbowBend.value) * jLerp;
  matArmR.uniforms.uElbowBend.value += (pose.elbowRTarget - matArmR.uniforms.uElbowBend.value) * jLerp;
  matArmL.uniforms.uWristFlex.value += (pose.wristLTarget - matArmL.uniforms.uWristFlex.value) * jLerp;
  matArmR.uniforms.uWristFlex.value += (pose.wristRTarget - matArmR.uniforms.uWristFlex.value) * jLerp;

  // 3. Head & neck bridge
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

  // 4. Facial features & 14 expression interpolation
  const cfg = EXPR_CFG[state.targetExpr];
  const eLerp = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-13.5 * dt));
  const bLerp = debugTimeOverride !== null ? 1.0 : (1.0 - Math.exp(-6.2 * dt));
  for (const ch of EXPR_CHANNELS) {
    exprState[ch] += (cfg[ch] - exprState[ch]) * (ch.startsWith('blush') || ch === 'gloom' ? bLerp : eLerp);
  }
  const sweatGoal = Math.max(
    cfg.sweat,
    bodyPull.activePart && (bodyPull.activePart.startsWith('cheek') || bodyPull.activePart.startsWith('arm')) ? 1.0 : 0.0,
  );
  exprState.sweat += (sweatGoal - exprState.sweat) * eLerp;

  const effBlushTarget = state.extraBlushEnabled ? Math.max(state.blushTarget, 0.90) : state.blushTarget;
  headWarpUniforms.uBlush.value += (effBlushTarget - headWarpUniforms.uBlush.value) * bLerp;
  headWarpUniforms.uBlushBridge.value = state.extraBlushEnabled ? Math.max(exprState.blushBridge, 0.72) : exprState.blushBridge;
  headWarpUniforms.uBlushHatch.value = state.extraBlushEnabled ? Math.max(exprState.blushHatch, 0.75) : exprState.blushHatch;
  headWarpUniforms.uBlushWarm.value = state.extraBlushEnabled ? exprState.blushWarm * 0.25 : exprState.blushWarm;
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

  // Upper-lip-anchored talking mouth + subtle organic jaw stretch & expression cross-fade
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

  if (state.revertTimer > 0) {
    state.revertTimer -= dt;
    if (state.revertTimer <= 0 && !state.pickedUp && !bodyPull.activePart && state.activeMode === 'idle') {
      actions.setExpression('relaxed', 0);
    }
  }
  if (ls.talkShinePulse) {
    eyeShineSpringY.impulse(-0.085 * bounceScale);
  }
  if (state.autoBlinkEnabled && state.blinkProgress < 0 && (t >= state.nextBlinkAt || ls.talkBlinkPulse)) {
    state.blinkProgress = 0;
  }
  if (state.blinkProgress >= 0) {
    state.blinkProgress += dt / 0.175;
    if (state.blinkProgress >= 1.0) {
      state.blinkProgress = -1;
      state.currentBlink = 0;
      eyeShineSpringY.impulse(0.14 * bounceScale);
      state.nextBlinkAt = t + (Math.random() < 0.22 ? 0.24 : 2.6 + Math.random() * 2.4);
    } else if (state.blinkProgress < 0.34) {
      state.currentBlink = Math.pow(state.blinkProgress / 0.34, 0.78);
    } else if (state.blinkProgress < 0.48) {
      state.currentBlink = 1.0;
    } else {
      const u = (state.blinkProgress - 0.48) / 0.52;
      state.currentBlink = Math.cos(u * Math.PI * 0.5);
    }
  }
  const effectiveBlink = state.debugBlinkOverride !== null ? state.debugBlinkOverride : state.currentBlink;

  const shJigX = THREE.MathUtils.clamp(eyeShineSpringX.step(dt), -0.025, 0.025);
  const shJigY = THREE.MathUtils.clamp(eyeShineSpringY.step(dt), -0.025, 0.025);
  const pupilScale = exprState.pupil + Math.sin(t * 2.15) * 0.022 + headWarpUniforms.uBlush.value * 0.045;
  const gx = THREE.MathUtils.clamp(state.eyeSmooth.x * 0.95 + turnYaw * 0.45 + ls.talkGazeX, -1, 1);
  const gy = THREE.MathUtils.clamp(state.eyeSmooth.y * 0.85 + (state.activeMode === 'shy' ? -0.35 : 0.0) + ls.talkGazeY, -1, 1);

  const comicEyeMix = Math.min(1.0, exprState.squint + exprState.dizzy + exprState.sleepyEye);
  const openBaseOpacity = Math.max(0.0, 1.0 - comicEyeMix);
  const hPulse = 1.0 + Math.sin(t * 6.8) * 0.08;
  const tearShiver = Math.sin(t * 14.0) * 0.003;
  const allowTalkEyeSoft = state.targetExpr === 'relaxed' || state.targetExpr === 'starry' || state.targetExpr === 'smug' || state.targetExpr === 'hearts';
  const allowTalkWink = state.targetExpr === 'relaxed' || state.targetExpr === 'starry' || state.targetExpr === 'smug';

  for (const [eye, openCh, sign] of [[eyeL, exprState.openL, 1], [eyeR, exprState.openR, -1]]) {
    const softLid = (allowTalkEyeSoft && openCh > 0.5) ? (1.0 - ls.talkEyeSoft) : 1.0;
    const talkWink = (sign === 1 && allowTalkWink && openCh > 0.5) ? ls.talkWinkL : 0.0;
    const openVal = Math.max(0.0, openCh * state.manualEyeOpen * (1.0 - effectiveBlink) * softLid * (1.0 - talkWink));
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

  // 5. Animated Studio Comic FX Overlays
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

  const musicGoal = (state.activeMode === 'dance' && exprState.fxHearts < 0.25) ? 1.0 : 0.0;
  state.fxMusicOpacity += (musicGoal - state.fxMusicOpacity) * eLerp;
  const mBeat = Math.sin(t * 6.283);
  matFxMusic.uniforms.uOpacity.value = state.fxMusicOpacity * (0.88 + 0.12 * Math.sin(t * 4.8));
  fxMusicMesh.position.set(-0.55 + angleX * 0.018 + Math.sin(t * 3.1) * 0.016, 0.71 + angleY * 0.015 + mBeat * 0.022, 0);
  fxMusicMesh.rotation.z = Math.sin(t * 3.14) * 0.11;
  fxMusicMesh.scale.setScalar(0.94 + Math.abs(mBeat) * 0.09);

  const angerGoal = pose.showAngerVein ? 1.0 : 0.0;
  state.fxAngerOpacity += (angerGoal - state.fxAngerOpacity) * eLerp;
  const aPulse = Math.abs(Math.sin(t * 10.5));
  matFxAnger.uniforms.uOpacity.value = state.fxAngerOpacity;
  fxAngerMesh.position.set(0.49 + angleX * 0.020, 0.66 + angleY * 0.015 + aPulse * 0.014, 0);
  fxAngerMesh.rotation.z = -0.10 + Math.sin(t * 21.0) * 0.05;
  fxAngerMesh.scale.setScalar(0.88 + aPulse * 0.24);

  // 6. Ahoge & anchored curved twin-tails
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
}
