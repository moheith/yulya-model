/**
 * Small pure math & gait helpers shared across animation and turnaround modules.
 */
import * as THREE from 'three';

/** Wrap any angle in degrees into `[-180, 180]`. */
export function wrapDeg(d) {
  let a = d;
  while (a > 180) a -= 360;
  while (a < -180) a += 360;
  return a;
}

/** Wrap any angle in radians into `[-PI, PI]`. */
export function wrapAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Cubic Hermite smoothstep clamped to `[0, 1]`. */
export function smoothstep01(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Single source of truth classifying side-profile walk, side-jump, and showcase walk states. */
export function classifyMotion(state, pgState) {
  const isPgWalk = !!(pgState && pgState.grounded && pgState.state === 'WALK');
  const isPgSideJump = !!(pgState && (pgState.state === 'JUMP' || pgState.state === 'FALL') && Math.abs(pgState.vx) > 0.55);
  const isShowcaseWalk = state.activeMode === 'walk' && !(pgState && pgState.state !== 'IDLE' && pgState.state !== 'WALK');
  return { isPgWalk, isPgSideJump, isShowcaseWalk };
}
