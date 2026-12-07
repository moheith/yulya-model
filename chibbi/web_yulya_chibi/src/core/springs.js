/**
 * Damped harmonic spring physics primitives and angle helpers shared across
 * Live2D secondary motion (hair, bangs, eye-shine) and interactive pull physics.
 */

/** 1D damped harmonic oscillator for snappy squash, hair sway, and rebound. */
export class Spring1D {
  constructor(k = 120, d = 11) {
    this.value = 0;
    this.vel = 0;
    this.target = 0;
    this.k = k;
    this.d = d;
  }

  impulse(dv) {
    this.vel += dv;
  }

  step(dt) {
    const a = (this.target - this.value) * this.k - this.vel * this.d;
    this.vel += a * dt;
    this.value += this.vel * dt;
    return this.value;
  }
}

/** 2D damped harmonic oscillator for elastic cheek, limb, and hair pulls. */
export class Spring2D {
  constructor(k = 190, d = 11) {
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.tx = 0;
    this.ty = 0;
    this.k = k;
    this.d = d;
  }

  impulse(dx, dy) {
    this.vx += dx;
    this.vy += dy;
  }

  reset() {
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.tx = 0;
    this.ty = 0;
  }

  step(dt) {
    const ax = (this.tx - this.x) * this.k - this.vx * this.d;
    const ay = (this.ty - this.y) * this.k - this.vy * this.d;
    this.vx += ax * dt;
    this.vy += ay * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    return this;
  }
}

/** Wrap any angle in radians cleanly into [-PI, +PI]. */
export function wrapAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
