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

/** Cubic Hermite smoothstep clamped to `[0, 1]`. */
export function smoothstep01(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
