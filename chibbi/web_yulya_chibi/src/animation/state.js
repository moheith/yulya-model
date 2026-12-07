/**
 * Centralized animation, physics spring, expression, and interaction state
 * for Chibi Yulya. Passed cleanly into controllers instead of file-level globals.
 */
import * as THREE from 'three';
import { Spring1D } from '../core/springs.js';
import { EXPR_CFG, createExpressionState } from '../config/expressions.js';

export function createRigState() {
  const springs = {
    headTiltSpring:   new Spring1D(88, 9.8),
    bodyBendSpring:   new Spring1D(52, 8.2),
    squishSpring:     new Spring1D(165, 10.5),
    headSquishSpring: new Spring1D(175, 10.0),
    bangsSpring:      new Spring1D(95, 7.8),
    armLSpring:       new Spring1D(58, 7.2),
    armRSpring:       new Spring1D(60, 7.4),
    tailL1:           new Spring1D(44, 5.2),
    tailL2:           new Spring1D(30, 4.1),
    tailR1:           new Spring1D(46, 5.4),
    tailR2:           new Spring1D(32, 4.3),
    ahogeSpring:      new Spring1D(175, 6.0),
    eyeShineSpringX:  new Spring1D(190, 9.0),
    eyeShineSpringY:  new Spring1D(190, 9.0),
    posXSpring:       new Spring1D(75, 9.0),
    posYSpring:       new Spring1D(110, 9.5),
  };

  const state = {
    // High-level modes & sliders
    targetExpr: 'relaxed',
    activeMode: 'idle',
    handFormOverride: 'auto',
    bounceScale: 1.0,
    parallaxScale: 1.0,
    manualTurnDeg: 0.0,
    manualEyeOpen: 1.0,
    mouseTrackEnabled: true,
    autoBlinkEnabled: true,
    extraBlushEnabled: false,
    blushTarget: EXPR_CFG.relaxed.blush,
    revertTimer: 0,
    playgroundWanted: true,
    chibiScale: 0.66,

    // Expression interpolation channels
    exprState: createExpressionState(),

    // Mouse / gaze / idle saccades
    mouseRaw: new THREE.Vector2(0, 0),
    eyeSmooth: new THREE.Vector2(0, 0),
    eyePrev: new THREE.Vector2(0, 0),
    headSmooth: new THREE.Vector2(0, 0),
    headPrev: new THREE.Vector2(0, 0),
    bodySmooth: new THREE.Vector2(0, 0),
    lastMouseMoveAt: 0,
    saccadeTargetX: 0,
    saccadeTargetY: 0,
    saccadeSmoothX: 0,
    saccadeSmoothY: 0,
    nextSaccadeAt: 2.2,

    // Pointer / pickup / drag
    pointerDown: false,
    pickedUp: false,
    downScreen: { x: 0, y: 0 },
    grabOffset: { x: 0, y: 0 },
    dragWorldX: 0,
    dragWorldFootY: -1.2,
    boxDown: null,
    pullPendingZone: null,
    prevRootX: 0,
    prevRootY: 0,

    // Timing, blink, turnaround & phase accumulators
    smoothedFps: 60,
    frameCount: 0,
    timeAcc: 0,
    nextBlinkAt: 2.6,
    blinkProgress: -1,
    currentBlink: 0,
    effectiveBlink: 0,
    sideFaceState: 'neutral',
    sideFaceSmooth: { blink: 0, happy: 0, excited: 0 },
    landTimer: 0,
    landImpact: 0,
    jumpTakeoffTimer: 0,
    sprintTurnSmooth: 0,
    smoothTurnDeg: 0,
    prevSmoothTurnDeg: 0,
    walkPhase: 0,
    sprintPhase: 0,
    sitKickPhase: 0,
    dancePhase: 0,
    turnSpinDeg: 0,
    danceUserExprLock: false,
    sitUserExprLock: false,
    idleLife: {
      active: 'none',
      phase: 0,
      duration: 0,
      nextAt: 6.2,
      lastKind: '',
      doubleBlinkQueued: false,
    },

    // Reactive FX & tease escalation
    fxMusicOpacity: 0,
    fxAngerOpacity: 0,
    annoyanceLevel: 0,
    gestureReact: { timer: 0, kind: 'none', side: -1, angerVein: false },

    // Smoothed pose transition channels
    poseSmooth: {
      sitDrop: 0,
      hopY: 0,
      legLStride: 0,
      legRStride: 0,
      legLLift: 0,
      legRLift: 0,
      legLScale: 1,
      legRScale: 1,
      legLScaleY: 1,
      legRScaleY: 1,
      armLStretch: 1,
      armRStretch: 1,
      modeTurnYaw: 0,
      modeBodyX: 0,
      modeBodyZ: 0,
      modeTilt: 0,
    },

    // Deterministic QA overrides
    debugBlinkOverride: null,
    debugTimeOverride: null,
  };

  return { state, springs };
}
