import * as THREE from 'three';

class Spring2D {
  constructor(k = 190, d = 11) {
    this.x = 0; this.y = 0;
    this.vx = 0; this.vy = 0;
    this.tx = 0; this.ty = 0;
    this.k = k; this.d = d;
  }
  impulse(dx, dy) { this.vx += dx; this.vy += dy; }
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

const _tmpV = new THREE.Vector3();

// Pullable body parts + their cute reaction metadata
export const PULL_REACTIONS = {
  cheek_l: { label: 'CHEEK L', color: '#f43f5e', expr: 'panic',     sweat: true,  emotes: ['Mnyuu~! >_<', 'Hey! Stretchy!', 'Squishy~!'] },
  cheek_r: { label: 'CHEEK R', color: '#f43f5e', expr: 'panic',     sweat: true,  emotes: ['Mnyuu~! >_<', 'Don\'t pinch~!', 'Squishy~!'] },
  arm_l:   { label: 'ARM L',   color: '#8b5cf6', expr: 'surprised', sweat: true,  emotes: ['Waaah! My arm!', 'Hey~!', 'Where we going?!'] },
  arm_r:   { label: 'ARM R',   color: '#8b5cf6', expr: 'surprised', sweat: true,  emotes: ['Waaah! My arm!', 'Don\'t pull~!', 'Whoa!'] },
  leg_l:   { label: 'LEG L',   color: '#0ea5e9', expr: 'teary',     sweat: false, emotes: ['My boot!! 🥺', 'Whoa! Balance!', 'Hey!!'] },
  leg_r:   { label: 'LEG R',   color: '#0ea5e9', expr: 'teary',     sweat: false, emotes: ['My boot!! 🥺', 'I\'ll fall!!', 'Let go~!'] },
  tail_l:  { label: 'TAIL L',  color: '#ec4899', expr: 'dizzy',     sweat: true,  emotes: ['Ow! My hair! @_@', 'Not the twin-tail!', 'Spinny~!'] },
  tail_r:  { label: 'TAIL R',  color: '#ec4899', expr: 'dizzy',     sweat: true,  emotes: ['Ow! My hair! @_@', 'Not the ribbon!', 'Dizzy~!'] },
  ahoge:   { label: 'AHOGE',   color: '#f59e0b', expr: 'starry',    sweat: false, emotes: ['Eep! Sensitive! ★', 'Boing!!', 'My antenna!'] },
};

export class YulyaBodyPull {
  constructor() {
    this.activePart = null; // null or key in PULL_REACTIONS
    this.hoveredPart = null;
    this.cursorWorld = { x: 0, y: 0 };
    this.anchorWorld = { x: 0, y: 0 };
    this.pullStartWorld = { x: 0, y: 0 };
    this.pullStrength = 0; // 0..1 normalized pull intensity
    this.patCombo = 0;
    this.patResetTimer = 0;
    this.shakeEnergy = 0;

    // Live world-space hitboxes updated each frame from actual bone transforms
    this.zones = [];

    // Damped elastic springs for juicy snap-back on every pullable part!
    this.springs = {
      cheek_l: new Spring2D(240, 10.5),
      cheek_r: new Spring2D(240, 10.5),
      arm_l:   new Spring2D(180, 11.0),
      arm_r:   new Spring2D(180, 11.0),
      leg_l:   new Spring2D(185, 11.5),
      leg_r:   new Spring2D(185, 11.5),
      tail_l:  new Spring2D(130, 8.2),
      tail_r:  new Spring2D(130, 8.2),
      ahoge:   new Spring2D(290, 7.2),
    };
  }

  // Recompute live world-space body hitboxes directly from Three.js bone world positions!
  updateZones(bones, chibiScale) {
    const s = chibiScale;
    const wp = (obj, ox = 0, oy = 0) => {
      _tmpV.set(ox, oy, 0);
      obj.localToWorld(_tmpV);
      return { x: _tmpV.x, y: _tmpV.y };
    };

    const ahP = wp(bones.ahogeBone, 0.0, 0.09);
    const chL = wp(bones.headBone, -0.22, 0.14);
    const chR = wp(bones.headBone,  0.22, 0.14);
    const hdT = wp(bones.headBone,  0.00, 0.62);
    const armLSh = wp(bones.armLBone, 0, 0);
    const armRSh = wp(bones.armRBone, 0, 0);
    const armL = wp(bones.armLBone, -0.15, -0.17);
    const armR = wp(bones.armRBone,  0.15, -0.17);
    const legLHip = wp(bones.legLBone, 0, 0);
    const legRHip = wp(bones.legRBone, 0, 0);
    const legL = wp(bones.legLBone, -0.02, -0.26);
    const legR = wp(bones.legRBone,  0.02, -0.26);
    const tailLRoot = wp(bones.tailLBone, 0, 0);
    const tailRRoot = wp(bones.tailRBone, 0, 0);
    const tailL1 = wp(bones.tailLBone, -0.26, -0.38);
    const tailL2 = wp(bones.tailLBone, -0.28, -0.78);
    const tailR1 = wp(bones.tailRBone,  0.26, -0.38);
    const tailR2 = wp(bones.tailRBone,  0.28, -0.78);
    const tor  = wp(bones.torsoBone, 0, -0.03);

    // Order = hit-test priority (precise parts first, generous central torso for effortless Pick-Up!)
    this.zones = [
      { id: 'ahoge',   kind: 'pull', x: ahP.x,  y: ahP.y,  r: 0.13 * s, ax: wp(bones.ahogeBone, 0, 0).x, ay: wp(bones.ahogeBone, 0, 0).y, color: '#f59e0b', label: 'AHOGE' },
      { id: 'cheek_l', kind: 'pull', x: chL.x,  y: chL.y,  r: 0.11 * s, ax: chL.x, ay: chL.y, color: '#f43f5e', label: 'CHEEK L' },
      { id: 'cheek_r', kind: 'pull', x: chR.x,  y: chR.y,  r: 0.11 * s, ax: chR.x, ay: chR.y, color: '#f43f5e', label: 'CHEEK R' },
      { id: 'arm_l',   kind: 'pull', x: armL.x, y: armL.y, r: 0.14 * s, ax: armLSh.x, ay: armLSh.y, color: '#8b5cf6', label: 'ARM L' },
      { id: 'arm_r',   kind: 'pull', x: armR.x, y: armR.y, r: 0.14 * s, ax: armRSh.x, ay: armRSh.y, color: '#8b5cf6', label: 'ARM R' },
      { id: 'leg_l',   kind: 'pull', x: legL.x, y: legL.y, r: 0.15 * s, ax: legLHip.x, ay: legLHip.y, color: '#0ea5e9', label: 'LEG L' },
      { id: 'leg_r',   kind: 'pull', x: legR.x, y: legR.y, r: 0.15 * s, ax: legRHip.x, ay: legRHip.y, color: '#0ea5e9', label: 'LEG R' },
      { id: 'tail_l',  kind: 'pull', x: tailL1.x, y: tailL1.y, r: 0.19 * s, ax: tailLRoot.x, ay: tailLRoot.y, color: '#ec4899', label: 'TAIL L' },
      { id: 'tail_l',  kind: 'pull', x: tailL2.x, y: tailL2.y, r: 0.21 * s, ax: tailLRoot.x, ay: tailLRoot.y, color: '#ec4899', label: '' },
      { id: 'tail_r',  kind: 'pull', x: tailR1.x, y: tailR1.y, r: 0.19 * s, ax: tailRRoot.x, ay: tailRRoot.y, color: '#ec4899', label: 'TAIL R' },
      { id: 'tail_r',  kind: 'pull', x: tailR2.x, y: tailR2.y, r: 0.21 * s, ax: tailRRoot.x, ay: tailRRoot.y, color: '#ec4899', label: '' },
      { id: 'head_top', kind: 'pat', x: hdT.x,  y: hdT.y,  r: 0.23 * s, ax: hdT.x, ay: hdT.y, color: '#10b981', label: 'HEADPAT' },
      { id: 'torso',   kind: 'grab', x: tor.x,  y: tor.y,  r: 0.24 * s, ax: tor.x, ay: tor.y, color: '#6366f1', label: 'PICK UP' },
    ];
  }

  hitTest(wx, wy) {
    for (const z of this.zones) {
      if (Math.hypot(wx - z.x, wy - z.y) <= z.r) {
        return z;
      }
    }
    return null;
  }

  getZoneAnchor(partId) {
    const z = this.zones.find((item) => item.id === partId);
    return z ? { x: z.ax, y: z.ay } : { x: 0, y: 0 };
  }

  startPull(zone, wx, wy) {
    this.activePart = zone.id;
    this.pullStartWorld = { x: wx, y: wy };
    this.cursorWorld = { x: wx, y: wy };
    this.anchorWorld = { x: zone.ax, y: zone.ay };
    this.pullStrength = 0.2;
    const meta = PULL_REACTIONS[zone.id];
    const emote = meta ? meta.emotes[Math.floor(Math.random() * meta.emotes.length)] : '';
    return { meta, emote };
  }

  movePull(wx, wy) {
    if (!this.activePart) return;
    this.cursorWorld.x = wx;
    this.cursorWorld.y = wy;
  }

  // Programmatic pull for automated QA / demos!
  setDebugPull(partId, dx, dy, chibiScale = 0.66) {
    if (!partId) {
      this.endPull();
      return;
    }
    const z = this.zones.find((item) => item.id === partId);
    if (!z) return;
    this.activePart = partId;
    this.anchorWorld = { x: z.ax, y: z.ay };
    this.pullStartWorld = { x: z.x, y: z.y };
    this.cursorWorld = { x: z.x + dx * chibiScale, y: z.y + dy * chibiScale };
    const sp = this.springs[partId];
    if (sp) {
      sp.x = sp.tx = dx;
      sp.y = sp.ty = dy;
      sp.vx = 0; sp.vy = 0;
    }
    this.pullStrength = THREE.MathUtils.clamp(Math.hypot(dx, dy) / 0.55, 0.2, 1.0);
  }

  endPull() {
    const prev = this.activePart;
    if (prev && this.springs[prev]) {
      // Snap-back elastic impulse for juicy rubbery rebound!
      const sp = this.springs[prev];
      sp.impulse(-sp.x * 4.5, -sp.y * 4.5);
    }
    this.activePart = null;
    this.pullStrength = 0;
    return prev;
  }

  step(dt, chibiScale, frozen = false) {
    if (this.patResetTimer > 0) {
      this.patResetTimer -= dt;
      if (this.patResetTimer <= 0) this.patCombo = 0;
    }
    this.shakeEnergy = Math.max(0, this.shakeEnergy - dt * 2.4);

    // Update live anchor for active part (tracks body lean cleanly!)
    if (this.activePart) {
      this.anchorWorld = this.getZoneAnchor(this.activePart);
    }

    // Compute spring targets for every pullable part
    for (const [id, sp] of Object.entries(this.springs)) {
      if (this.activePart === id) {
        const rawDx = (this.cursorWorld.x - this.pullStartWorld.x) / Math.max(chibiScale, 0.3);
        const rawDy = (this.cursorWorld.y - this.pullStartWorld.y) / Math.max(chibiScale, 0.3);
        // Elastic rubber-band saturation (`tanh`-like curve so pulling feels squishy, never breaks the rig!)
        const maxPull = id.startsWith('cheek') ? 0.85 : id === 'ahoge' ? 0.95 : 1.15;
        const dist = Math.hypot(rawDx, rawDy);
        const softDist = maxPull * Math.tanh(dist / (maxPull * 0.85));
        const scale = dist > 1e-4 ? softDist / dist : 0;
        sp.tx = rawDx * scale;
        sp.ty = rawDy * scale;
        this.pullStrength = THREE.MathUtils.clamp(softDist / (maxPull * 0.75), 0.15, 1.0);
      } else {
        sp.tx = 0;
        sp.ty = 0;
      }
      if (!frozen) sp.step(dt);
    }
  }

  // Draw live body-part hitboxes (when `showHitboxes` is ON) + stretchy rubber-band tether when actively pulling!
  drawOverlay(ctx, worldToScreen, showHitboxes) {
    ctx.save();
    if (showHitboxes) {
      for (const z of this.zones) {
        const c = worldToScreen(z.x, z.y);
        const edge = worldToScreen(z.x + z.r, z.y);
        const rPx = Math.max(8, Math.abs(edge.x - c.x));
        const isActive = this.activePart === z.id;
        const isHover = this.hoveredPart === z.id;

        ctx.beginPath();
        ctx.arc(c.x, c.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = isActive
          ? `${z.color}44`
          : isHover
            ? `${z.color}30`
            : `${z.color}16`;
        ctx.fill();
        ctx.strokeStyle = z.color;
        ctx.lineWidth = isActive ? 2.5 : isHover ? 2.0 : 1.25;
        ctx.setLineDash(z.kind === 'pull' ? [] : [4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (z.label) {
          ctx.font = 'bold 9.5px ui-monospace, Consolas, monospace';
          ctx.fillStyle = z.color;
          ctx.textAlign = 'center';
          ctx.fillText(z.label, c.x, c.y - rPx - 4);
        }
      }
      ctx.textAlign = 'left';
    }

    // Always draw a subtle cute elastic pull-tether ring while actively pulling a cheek, arm, leg, tail, or ahoge!
    if (this.activePart) {
      const meta = PULL_REACTIONS[this.activePart];
      const col = meta ? meta.color : '#734be0';
      const p0 = worldToScreen(this.anchorWorld.x, this.anchorWorld.y);
      const p1 = worldToScreen(this.cursorWorld.x, this.cursorWorld.y);
      ctx.strokeStyle = `${col}bb`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(p1.x, p1.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }
}
