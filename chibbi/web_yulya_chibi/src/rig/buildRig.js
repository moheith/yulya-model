/**
 * Hierarchical 15-Layer Live2D Bone Rig + 48-Angle 360° Turntable Atlas
 * + 90° Articulated Side-Sprint Rig + Sparkle Particle Pool for Chibi Yulya.
 */
import * as THREE from 'three';
import { PX, Z, FEAT, TURN_CONFIG } from '../config/constants.js';
import { makePivotedGeo } from '../core/shaders.js';
import { VISEMES } from '../animation/lipsync.js';

export function buildYulyaRig(scene, shaders) {
  const {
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
    makeTurn360AtlasMat,
    makeTurnSideLegWarpMat,
    makeTurnSideArmWarpMat,
  } = shaders;

  const chibiRoot = new THREE.Group();
  scene.add(chibiRoot);

  // Ground pivot at boots sole (-0.84)
  const groundPivot = new THREE.Group();
  groundPivot.position.set(0, -0.84, 0);
  chibiRoot.add(groundPivot);

  // Hips bone
  const HIPS_BASE_Y = 0.44;
  const hipsBone = new THREE.Group();
  hipsBone.position.set(0, HIPS_BASE_Y, 0);
  groundPivot.add(hipsBone);

  // -------------------------------------------------------------------------
  // Legs (standing warp legs + 4-phase walk legs + sitting & dance-kick legs)
  // -------------------------------------------------------------------------
  const legW = 76 * PX;
  const legH = legW * (545 / 276);
  const LEG_L_BASE = { x: -42 * PX, y: -24 * PX };
  const LEG_R_BASE = { x:  42 * PX, y: -24 * PX };
  const walkContactH = legH * 0.96, walkContactW = walkContactH * 0.4343;
  const walkPassingH = legH * 0.89, walkPassingW = walkPassingH * 0.5448;
  const walkPushH    = legH * 0.96, walkPushW    = walkPushH    * 0.4386;
  const sitLegH      = legH * 0.90, sitLegW      = sitLegH      * (248 / 616);
  const sitKickH     = legH * 0.86, sitKickW     = sitKickH     * 1.0980;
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

    const matSit = makeSpriteMat(`/rig_parts/part_leg_sit_${side}.png`);
    const sitMesh = new THREE.Mesh(makePivotedGeo(sitLegW, sitLegH, 0.50, 0.15), matSit);
    sitMesh.renderOrder = Z.LEG_FRONT;
    sitMesh.visible = false;

    const matSitKick = makeSpriteMat(`/rig_parts/part_leg_sit_kick_${side}.png`);
    const sitKickPivU = side === 'l' ? 0.771 : 0.226;
    const sitKickMesh = new THREE.Mesh(makePivotedGeo(sitKickW, sitKickH, sitKickPivU, 0.175), matSitKick);
    sitKickMesh.renderOrder = Z.LEG_FRONT;
    sitKickMesh.visible = false;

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
      matSit.uniforms.uTint.value = v;
      matSitKick.uniforms.uTint.value = v;
    };
    return { contactMesh, passingMesh, pushMesh, sitMesh, sitKickMesh, danceKickMesh, setTint };
  }

  const matLegL = makeLegWarpMat('/rig_parts/part_leg_l.png', -1, legH);
  const legLBone = new THREE.Group();
  legLBone.position.set(LEG_L_BASE.x, LEG_L_BASE.y, 0);
  const meshLegL = new THREE.Mesh(makePivotedGeo(legW, legH, 0.52, 0.14, 16, 28), matLegL);
  meshLegL.renderOrder = Z.LEG_FRONT;
  const walkLegL = buildLegAttachments('l');
  legLBone.add(meshLegL, walkLegL.contactMesh, walkLegL.passingMesh, walkLegL.pushMesh, walkLegL.sitMesh, walkLegL.sitKickMesh, walkLegL.danceKickMesh);
  hipsBone.add(legLBone);

  const matLegR = makeLegWarpMat('/rig_parts/part_leg_r.png', 1, legH);
  const legRBone = new THREE.Group();
  legRBone.position.set(LEG_R_BASE.x, LEG_R_BASE.y, 0);
  const meshLegR = new THREE.Mesh(makePivotedGeo(legW, legH, 0.48, 0.14, 16, 28), matLegR);
  meshLegR.renderOrder = Z.LEG_FRONT;
  const walkLegR = buildLegAttachments('r');
  legRBone.add(meshLegR, walkLegR.contactMesh, walkLegR.passingMesh, walkLegR.pushMesh, walkLegR.sitMesh, walkLegR.sitKickMesh, walkLegR.danceKickMesh);
  hipsBone.add(legRBone);

  // -------------------------------------------------------------------------
  // Torso + connected neck/collarbone bridge + front collar
  // -------------------------------------------------------------------------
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

  // -------------------------------------------------------------------------
  // Arms (resting dual-joint warp + walk + cheer + 2-layer shy + 8 hand forms)
  // -------------------------------------------------------------------------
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
  const sitArmH = 136 * PX, sitArmWL = sitArmH * 0.7065, sitArmWR = sitArmH * 0.6859;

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

  const walkArmH = armH * 0.95, walkArmW = walkArmH * 0.6111;

  const matArmL = makeArmWarpMat('/rig_parts/part_arm_l.png', -1.0, armLen);
  const armLBone = new THREE.Group();
  armLBone.position.set(ARM_L_BASE.x, ARM_L_BASE.y, 0);
  const meshArmL = new THREE.Mesh(makePivotedGeo(armW, armH, 0.82, 0.18, 20, 20), matArmL);
  meshArmL.renderOrder = Z.ARM_BACK;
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
  const sitArmL = new THREE.Mesh(makePivotedGeo(sitArmWL, sitArmH, 0.854, 0.115), makeSpriteMat('/rig_parts/part_arm_sit_l.png'));
  sitArmL.position.set(8 * PX, 2 * PX, 0);
  sitArmL.renderOrder = Z.ARM_BACK;
  sitArmL.visible = false;
  const waveArmL = buildWaveArmAttachment(-1);
  armLBone.add(meshArmL, walkArmL, cheerArmL, shyUpperArmL, shyForeArmL, sitArmL, waveArmL.grp);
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
  const sitArmR = new THREE.Mesh(makePivotedGeo(sitArmWR, sitArmH, 0.145, 0.115), makeSpriteMat('/rig_parts/part_arm_sit_r.png'));
  sitArmR.position.set(-8 * PX, 2 * PX, 0);
  sitArmR.renderOrder = Z.ARM_BACK;
  sitArmR.visible = false;
  const waveArmR = buildWaveArmAttachment(1);
  armRBone.add(meshArmR, walkArmR, cheerArmR, shyUpperArmR, shyForeArmR, sitArmR, waveArmR.grp);
  torsoBone.add(armRBone);

  // -------------------------------------------------------------------------
  // Head bone + bare face + 5-layer eyes + brows + 8+6 mouths + bangs + ahoge + FX + tails
  // -------------------------------------------------------------------------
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

  // Comic FX overlays
  const matSweatdrop = makeSpriteMat('/rig_parts/fx_sweatdrop.png');
  matSweatdrop.uniforms.uOpacity.value = 0.0;
  const sweatdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.128), matSweatdrop);
  sweatdropMesh.position.set(0.245, 0.445, 0);
  sweatdropMesh.renderOrder = Z.FX;
  headBone.add(sweatdropMesh);

  const matFxPuff = makeSpriteMat('/rig_parts/fx_pout_puff.png');
  matFxPuff.uniforms.uOpacity.value = 0.0;
  const fxPuffMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.165, 0.145), matFxPuff);
  fxPuffMesh.position.set(0.45, 0.36, 0);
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

  // Twin-tails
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

  // -------------------------------------------------------------------------
  // 48-Angle (7.5°) Zero-Ghosting 360° Studio Turnaround Atlas
  // -------------------------------------------------------------------------
  const { TURN_H, TURN_FLOOR_Y, ATLAS_W, ATLAS_H, ATLAS_PIVOT_Y, ATLAS_COLS, ATLAS_ROWS } = TURN_CONFIG;
  const matTurn360 = makeTurn360AtlasMat('/rig_parts/turn_360_atlas.webp', ATLAS_COLS, ATLAS_ROWS);
  const meshTurn360 = new THREE.Mesh(makePivotedGeo(ATLAS_W, ATLAS_H, 0.50, ATLAS_PIVOT_Y, 28, 36), matTurn360);
  meshTurn360.position.set(0, TURN_FLOOR_Y, 0);
  meshTurn360.renderOrder = Z.TURN_FRONT;
  meshTurn360.visible = false;
  groundPivot.add(meshTurn360);

  // Unflipped turnaround hitbox anchor
  const turnHitAnchor = new THREE.Group();
  turnHitAnchor.position.set(0, TURN_FLOOR_Y, 0);
  groundPivot.add(turnHitAnchor);

  // -------------------------------------------------------------------------
  // Articulated 90° Side-Profile Sprint Group
  // -------------------------------------------------------------------------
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
    meshTurn360,
    meshSprintBody, meshSprintLegF, meshSprintArmF,
  ];

  // -------------------------------------------------------------------------
  // Floating lavender star sparkles pool
  // -------------------------------------------------------------------------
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

  function stepSparkles(dt) {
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
  }

  return {
    chibiRoot, groundPivot, hipsBone, HIPS_BASE_Y,
    LEG_L_BASE, LEG_R_BASE, ARM_L_BASE, ARM_R_BASE, HEAD_BASE_Y,
    legLBone, legRBone, meshLegL, meshLegR, matLegL, matLegR, walkLegL, walkLegR,
    torsoBone, meshTorso, meshNeckBridge, meshCollarFront,
    armLBone, armRBone, meshArmL, meshArmR, matArmL, matArmR,
    walkArmL, walkArmR, matWalkArmL, matWalkArmR,
    cheerArmL, cheerArmR, shyUpperArmL, shyForeArmL, shyUpperArmR, shyForeArmR,
    sitArmL, sitArmR,
    waveArmL, waveArmR,
    headBone, meshFaceBase, meshFrontBangs, ahogeBone, tailLBone, tailRBone, matTailL, matTailR,
    fpEyeL, fpEyeR, eyeL, eyeR,
    fpBrowL, fpBrowR, browLGroup, browRGroup,
    fpMouth, mouthGroup, mouthMats, visemeMats,
    matSweatdrop, sweatdropMesh,
    matFxPuff, fxPuffMesh, matFxZzz, fxZzzMesh,
    matFxHearts, fxHeartsMesh, matFxSparkles, fxSparklesMesh,
    matFxMusic, fxMusicMesh, matFxAnger, fxAngerMesh,
    matTurn360, meshTurn360, turnHitAnchor,
    sprintGroup, sprintBodyBone, bodyLocalX, bodyLocalY,
    sprintLegBBone, sprintLegFBone, matSprintLegB, matSprintLegF,
    sprintArmBBone, sprintArmFBone, matSprintBody,
    hitTargets,
    burstSparkles, stepSparkles,
  };
}
