/**
 * Interactive 2D AABB Hitbox Playground & Autonomous Shimeji Platformer Engine.
 *
 * Projects live DOM platform cards (`.stage-box` + `.title-block`) into Three.js
 * `z = 0` world-space AABBs every frame, resolves swept X/Y solid & one-way
 * collisions, drives bounce pads, moving-platform carry, inline text editing,
 * keyboard controls (`A/D`, `Space`, `S`), and autonomous exploring/sitting AI.
 */
import * as THREE from 'three';
import { CAMERA_FOV, STAGE_LAYOUT } from '../config/constants.js';

const FOV_HALF_TAN = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV) * 0.5);

const DEFAULT_BOXES = [
  { id: 'box-step',   kind: 'solid',  tag: 'SOLID BOX',      text: 'Step Block',          xPct: 0.16, yPct: 0.78, w: 158, h: 58 },
  { id: 'box-bounce', kind: 'bounce', tag: 'TRAMPOLINE',     text: 'Bounce Pad ↑',        xPct: 0.21, yPct: 0.55, w: 156, h: 54 },
  { id: 'box-text',   kind: 'text',   tag: 'EDITABLE TEXT',  text: "Hello, I'm Yulya! ✨", xPct: 0.56, yPct: 0.63, w: 262, h: 64 },
  { id: 'box-sit',    kind: 'sit',    tag: 'COZY BENCH',     text: 'Sit Here ☕',          xPct: 0.84, yPct: 0.77, w: 164, h: 58 },
  { id: 'box-top',    kind: 'oneway', tag: 'FLOATING SHELF', text: 'Unit 7 Playground',   xPct: 0.57, yPct: 0.35, w: 218, h: 52 },
];

const CUSTOM_TEXTS = [
  'Boop me! ♪',
  'Chibi Parkour',
  'Comfy Spot ♡',
  'Jump Here!',
  'Lavender Cloud',
];

export class YulyaPlayground {
  constructor({ worldLayer, hitboxCanvas, emoteBadge, callbacks }) {
    this.worldLayer = worldLayer;
    this.hitboxCanvas = hitboxCanvas;
    this.hctx = hitboxCanvas.getContext('2d');
    this.emoteBadge = emoteBadge;
    this.cb = callbacks;

    this.enabled = true;
    this.autoExplore = true;
    this.showHitboxes = false;

    // Platform items (DOM boxes + optional passive UI card)
    this.boxes = [];
    this.nextId = 1;
    this.hoveredBox = null;
    this.draggingBox = null;
    this.dragBoxOffset = { x: 0, y: 0 };
    this.editingBox = null;

    // Floor line element
    this.floorLineEl = document.createElement('div');
    this.floorLineEl.className = 'stage-floor-line';
    this.worldLayer.appendChild(this.floorLineEl);

    // Character 2D Physics State (in Three.js z=0 world coords)
    // `x` = center X, `footY` = exact boot sole Y
    this.x = -0.35;
    this.footY = -1.20;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1; // +1 right, -1 left
    this.grounded = true;
    this.onPlatform = null; // platform object or null (floor)
    this.ignoreOneWayTimer = 0;
    this.coyoteTimer = 0;
    this.jumpCooldown = 0;
    this.aiJumpCooldown = 2.0;
    this.throwVx = 0;
    this.throwVy = 0;
    this.thrown = false;
    this.tumbleAngle = 0;
    this.holdMoveTimer = 0;
    this._prevMoveDir = 0;
    this.sprintBlend = 0;

    // FSM State: 'IDLE' | 'WALK' | 'JUMP' | 'FALL' | 'SIT' | 'PICKED'
    this.state = 'IDLE';
    this.stateTimer = 0;

    // Emote bubble timer
    this.emoteTimer = 0;

    // Autonomous Shimeji AI planner (calm idle/stroll/sit pacing by default)
    this.ai = {
      goal: 'idle',       // 'idle' | 'walk_to' | 'sit' | 'jump_to' | 'celebrate'
      timer: 3.2,
      targetX: 0,
      targetBoxId: null,
      wantSit: false,
      jumpUsed: false,
      userCommanded: false,
    };

    // Keyboard state
    this.keys = { left: false, right: false, up: false, down: false, shift: false, jumpPressed: false };
    this._bindKeyboard();

    // Cached world bounds updated every frame from camera
    this.bounds = { left: -2.4, right: 1.9, floorY: -1.22, topY: 1.75 };
    this.lastCam = { x: 0.40, y: 0.22, z: 7.5 };
    this.chibiScale = 0.68;

    // Cached draw state for end-of-frame synchronized hitbox overlay rendering
    this._lastHitboxFrame = null;

    this.resetLayout();
    this.resize();
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (this.editingBox) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.isContentEditable)) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.keys.down = true;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.keys.shift = true;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (!this.keys.up) this.keys.jumpPressed = true;
        this.keys.up = true;
        if (this.enabled && e.code === 'Space') e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.keys.down = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.keys.shift = false;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') this.keys.up = false;
    });
    window.addEventListener('blur', () => this.clearKeys());
  }

  clearKeys() {
    this.keys.left = false;
    this.keys.right = false;
    this.keys.up = false;
    this.keys.down = false;
    this.keys.shift = false;
    this.keys.jumpPressed = false;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.hitboxCanvas.width = Math.round(window.innerWidth * dpr);
    this.hitboxCanvas.height = Math.round(window.innerHeight * dpr);
    this.hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._layoutFloorLine();
    // Keep boxes cleanly inside viewport on resize
    const maxRight = Math.max(360, window.innerWidth - STAGE_LAYOUT.SIDEBAR_RESERVE);
    const maxBot = Math.max(260, window.innerHeight - STAGE_LAYOUT.BOX_MARGIN_BOTTOM);
    for (const b of this.boxes) {
      b.px = THREE.MathUtils.clamp(b.px, STAGE_LAYOUT.PAD_LEFT, Math.max(STAGE_LAYOUT.PAD_LEFT, maxRight - b.w));
      b.py = THREE.MathUtils.clamp(b.py, 92, Math.max(92, maxBot - b.h));
      this._applyBoxDOM(b);
    }
  }

  _layoutFloorLine() {
    this.floorLineEl.style.top = `${window.innerHeight - STAGE_LAYOUT.FLOOR_OFFSET}px`;
  }

  setEnabled(on) {
    this.enabled = on;
    this.worldLayer.classList.toggle('hidden', !on);
    if (!on) {
      this.endDragBox();
      this.finishEditBox();
      this.clearKeys();
      this.hctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      this.hideEmote();
    }
  }

  setAutoExplore(on) {
    this.autoExplore = on;
    if (on) {
      this.ai.timer = 0.6;
      this.ai.userCommanded = false;
    }
  }

  clearHitboxCanvas() {
    const ctx = this.hctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.hitboxCanvas.width, this.hitboxCanvas.height);
    ctx.restore();
  }

  setShowHitboxes(on) {
    this.showHitboxes = on;
    if (!on) this.clearHitboxCanvas();
  }

  showEmote(text, dur = 1.6) {
    this.emoteTimer = dur;
    this.emoteBadge.textContent = text;
    this.emoteBadge.classList.add('show');
  }

  hideEmote() {
    this.emoteTimer = 0;
    this.emoteBadge.classList.remove('show');
  }

  screenToWorld(px, py, cam = this.lastCam) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const hHalf = cam.z * FOV_HALF_TAN;
    const wHalf = hHalf * (W / H);
    return {
      x: cam.x + ((px / W) * 2 - 1) * wHalf,
      y: cam.y + (1 - (py / H) * 2) * hHalf,
    };
  }

  worldToScreen(wx, wy, cam = this.lastCam) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const hHalf = cam.z * FOV_HALF_TAN;
    const wHalf = hHalf * (W / H);
    return {
      x: ((wx - cam.x) / wHalf + 1) * 0.5 * W,
      y: (1 - (wy - cam.y) / hHalf) * 0.5 * H,
    };
  }

  resetLayout() {
    for (const b of this.boxes) b.el.remove();
    this.boxes = [];
    const playLeft = 36;
    const playRight = Math.max(460, window.innerWidth - 318);
    const playW = playRight - playLeft;
    const playTop = 104;
    const playBot = Math.max(360, window.innerHeight - 62);
    const playH = playBot - playTop;

    for (const spec of DEFAULT_BOXES) {
      const cx = playLeft + playW * spec.xPct;
      const cy = playTop + playH * spec.yPct;
      this._createBox({
        id: spec.id,
        kind: spec.kind,
        tag: spec.tag,
        text: spec.text,
        px: Math.round(cx - spec.w * 0.5),
        py: Math.round(cy - spec.h * 0.5),
        w: spec.w,
        h: spec.h,
      });
    }
    this._layoutFloorLine();
    // Place Yulya safely on the floor in the open stage lane (clear of text cards!)
    const floorW = this.screenToWorld(playLeft + playW * 0.36, window.innerHeight - 56);
    this.x = floorW.x;
    this.footY = floorW.y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.onPlatform = null;
    this.state = 'IDLE';
    this.ai.timer = 1.2;
    this.ai.goal = 'idle';
    this.ai.userCommanded = false;
  }

  spawnBox(kind = 'solid') {
    const playLeft = 56;
    const playRight = Math.max(460, window.innerWidth - 332);
    const playW = playRight - playLeft;
    const isText = kind === 'text';
    const w = isText ? 210 : 150;
    const h = isText ? 58 : 54;
    // Try up to 18 candidate positions to find a clean non-overlapping spot on the stage!
    let px = Math.round(playLeft + playW * 0.35);
    let py = Math.round(180);
    for (let attempt = 0; attempt < 18; attempt++) {
      const cx = Math.round(playLeft + Math.random() * Math.max(60, playW - w));
      const cy = Math.round(130 + Math.random() * Math.max(120, window.innerHeight - 250 - h));
      const pad = 18;
      const overlaps = this.boxes.some((o) =>
        cx < o.px + o.w + pad && cx + w + pad > o.px && cy < o.py + o.h + pad && cy + h + pad > o.py
      );
      px = cx; py = cy;
      if (!overlaps) break;
    }
    const text = isText
      ? CUSTOM_TEXTS[(this.nextId - 1) % CUSTOM_TEXTS.length]
      : `Box #${this.nextId}`;
    const b = this._createBox({
      id: `custom-${this.nextId++}`,
      kind: isText ? 'text' : 'solid',
      tag: isText ? 'CUSTOM TEXT' : 'DRAGGABLE BOX',
      text,
      px,
      py,
      w,
      h,
    });
    b.springVel = 160;
    this.showEmote(isText ? 'New Text! ✨' : 'New Box! 📦', 1.4);
    return b;
  }

  _createBox(cfg) {
    const el = document.createElement('div');
    el.className = `stage-box kind-${cfg.kind}`;
    el.dataset.boxId = cfg.id;

    const tagEl = document.createElement('div');
    tagEl.className = 'box-tag';
    tagEl.textContent = cfg.tag;

    const textEl = document.createElement('div');
    textEl.className = 'box-text';
    textEl.textContent = cfg.text;

    const delEl = document.createElement('div');
    delEl.className = 'box-del';
    delEl.textContent = '×';
    delEl.title = 'Remove platform';

    el.appendChild(tagEl);
    el.appendChild(textEl);
    el.appendChild(delEl);
    this.worldLayer.appendChild(el);

    const box = {
      id: cfg.id,
      kind: cfg.kind,
      tag: cfg.tag,
      el,
      textEl,
      delEl,
      px: cfg.px,
      py: cfg.py,
      w: cfg.w,
      h: cfg.h,
      springY: 0,
      springVel: 0,
      worldRect: { left: 0, right: 0, top: 0, bottom: 0, cx: 0, cy: 0, w: 0, h: 0 },
    };
    this._applyBoxDOM(box);
    this.boxes.push(box);
    return box;
  }

  _applyBoxDOM(b) {
    b.el.style.left = `${Math.round(b.px)}px`;
    b.el.style.top = `${Math.round(b.py)}px`;
    b.el.style.minWidth = `${b.w}px`;
    b.el.style.minHeight = `${b.h}px`;
    b.el.style.transform = `translate3d(0, ${b.springY.toFixed(2)}px, 0)`;
  }

  removeBox(box) {
    if (this.onPlatform && this.onPlatform.id === box.id) {
      this.onPlatform = null;
      this.grounded = false;
      if (this.state === 'SIT') this.state = 'FALL';
    }
    box.el.remove();
    this.boxes = this.boxes.filter((x) => x.id !== box.id);
  }

  // Hit-test screen coordinates against stage boxes (used by main.js canvas pointer handler!)
  hitTestBox(clientX, clientY) {
    if (!this.enabled) return null;
    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i];
      const delR = b.delEl.getBoundingClientRect();
      if (clientX >= delR.left - 4 && clientX <= delR.right + 4 && clientY >= delR.top - 4 && clientY <= delR.bottom + 4) {
        return { box: b, part: 'delete' };
      }
      const r = b.el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        return { box: b, part: 'body' };
      }
    }
    return null;
  }

  setHoveredBox(box) {
    if (this.hoveredBox && this.hoveredBox !== box) {
      this.hoveredBox.el.classList.remove('hovered');
    }
    this.hoveredBox = box;
    if (box) box.el.classList.add('hovered');
  }

  startEditBox(box) {
    if (this.editingBox) this.finishEditBox();
    this.editingBox = box;
    box.el.classList.add('editing');
    box.textEl.contentEditable = 'true';
    box.textEl.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(box.textEl);
    sel.removeAllRanges();
    sel.addRange(range);

    const onBlur = () => {
      box.textEl.removeEventListener('blur', onBlur);
      box.textEl.removeEventListener('keydown', onKey);
      this.finishEditBox();
    };
    const onKey = (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        box.textEl.blur();
      }
    };
    box.textEl.addEventListener('blur', onBlur);
    box.textEl.addEventListener('keydown', onKey);
  }

  finishEditBox() {
    if (!this.editingBox) return;
    const box = this.editingBox;
    box.textEl.contentEditable = 'false';
    box.el.classList.remove('editing');
    const r = box.el.getBoundingClientRect();
    box.w = Math.round(r.width);
    box.h = Math.round(r.height);
    this.editingBox = null;
  }

  startDragBox(box, clientX, clientY) {
    this.draggingBox = box;
    this.dragBoxOffset.x = clientX - box.px;
    this.dragBoxOffset.y = clientY - box.py;
    box.el.classList.add('dragging');
  }

  moveDragBox(clientX, clientY) {
    if (!this.draggingBox) return;
    const b = this.draggingBox;
    const oldPx = b.px;
    const oldPy = b.py;
    const maxRight = Math.max(360, window.innerWidth - STAGE_LAYOUT.SIDEBAR_RESERVE);
    const maxBot = Math.max(260, window.innerHeight - STAGE_LAYOUT.BOX_MARGIN_BOTTOM);
    b.px = THREE.MathUtils.clamp(clientX - this.dragBoxOffset.x, 16, Math.max(16, maxRight - b.w));
    b.py = THREE.MathUtils.clamp(clientY - this.dragBoxOffset.y, 72, Math.max(72, maxBot - b.h));
    this._applyBoxDOM(b);

    // If Yulya is standing or sitting on this box, carry her smoothly along with it!
    if (this.onPlatform && this.onPlatform.id === b.id && this.state !== 'PICKED') {
      const p0 = this.screenToWorld(oldPx, oldPy);
      const p1 = this.screenToWorld(b.px, b.py);
      this.x += (p1.x - p0.x);
      this.footY += (p1.y - p0.y);
    }
  }

  endDragBox() {
    if (!this.draggingBox) return;
    this.draggingBox.el.classList.remove('dragging');
    this.draggingBox = null;
  }

  // Send Yulya directly to a box (when user clicks a box) or floor point!
  commandGoToBox(box) {
    if (!this.enabled) return;
    this.ai.goal = 'jump_to';
    this.ai.targetBoxId = box.id;
    this.ai.targetX = box.worldRect.cx;
    this.ai.wantSit = box.kind === 'sit' || box.kind === 'text';
    this.ai.jumpUsed = false;
    this.ai.timer = 7.0;
    this.ai.userCommanded = true;
    if (this.state === 'SIT') {
      this.state = 'IDLE';
    }
    this.showEmote(box.kind === 'bounce' ? 'Boing! ↑' : box.kind === 'sit' ? 'Sit! ☕' : 'Coming! ♪', 1.2);
  }

  commandGoToWorldPoint(wx, wy) {
    if (!this.enabled) return;
    this.ai.goal = 'walk_to';
    this.ai.targetBoxId = null;
    this.ai.targetX = THREE.MathUtils.clamp(wx, this.bounds.left + 0.25, this.bounds.right - 0.25);
    this.ai.wantSit = false;
    this.ai.jumpUsed = false;
    this.ai.timer = 5.0;
    this.ai.userCommanded = true;
    if (this.state === 'SIT') this.state = 'IDLE';
  }

  triggerJump(vel = 4.55) {
    if (!this.enabled) return;
    if (this.state === 'SIT') this.state = 'IDLE';
    this.vy = vel;
    this.grounded = false;
    this.onPlatform = null;
    this.state = 'JUMP';
    this.coyoteTimer = 0;
    this.jumpCooldown = 0.24;
    this.cb.onJump?.(vel);
  }

  triggerSitNow() {
    if (!this.enabled) return;
    // If on a platform or floor, sit right here; if on floor and a cozy bench exists nearby, hop onto it or sit!
    this.vx = 0;
    this.vy = 0;
    this.state = 'SIT';
    this.stateTimer = 0;
    this.ai.goal = 'sit';
    this.ai.timer = 6.0;
    this.showEmote('Comfy ♡', 1.5);
    this.cb.onSit?.();
  }

  // Place Yulya directly on top of a named box (helpful for QA & scripted demos!)
  snapToBox(boxId, sit = false) {
    this.syncPlatforms(this.lastCam, 0.016);
    const b = this.boxes.find((item) => item.id === boxId);
    if (!b) return false;
    this.x = b.worldRect.cx;
    this.footY = b.worldRect.top;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.onPlatform = b;
    this.state = sit ? 'SIT' : 'IDLE';
    this.stateTimer = 0;
    this.ai.goal = sit ? 'sit' : 'idle';
    this.ai.timer = 6.0;
    if (sit) this.showEmote('Comfy ♡', 2.0);
    return true;
  }

  _makeWorldRect(r, cam) {
    const tl = this.screenToWorld(r.left, r.top, cam);
    const br = this.screenToWorld(r.right, r.bottom, cam);
    return {
      left: tl.x,
      right: br.x,
      top: tl.y,
      bottom: br.y,
      cx: (tl.x + br.x) * 0.5,
      cy: (tl.y + br.y) * 0.5,
      w: br.x - tl.x,
      h: tl.y - br.y,
    };
  }

  // Sync every DOM box's live bounding rect + passive `.title-block` into Three.js world-space AABBs!
  syncPlatforms(cam, dt) {
    this.lastCam = { x: cam.x, y: cam.y, z: cam.z };

    // Playable world bounds
    const bTL = this.screenToWorld(STAGE_LAYOUT.PAD_LEFT, STAGE_LAYOUT.PAD_TOP, cam);
    const bBR = this.screenToWorld(
      Math.max(360, window.innerWidth - STAGE_LAYOUT.SIDEBAR_RESERVE),
      window.innerHeight - STAGE_LAYOUT.FLOOR_OFFSET,
      cam,
    );
    this.bounds.left = bTL.x;
    this.bounds.right = bBR.x;
    this.bounds.floorY = bBR.y;
    this.bounds.topY = bTL.y;

    const allPlats = [];
    for (const b of this.boxes) {
      // Step spring dip animation on each box (reacts when Yulya lands or head-bumps!)
      const acc = -b.springY * 260 - b.springVel * 18;
      b.springVel += acc * dt;
      b.springY += b.springVel * dt;
      if (Math.abs(b.springY) < 0.04 && Math.abs(b.springVel) < 0.4) {
        b.springY = 0; b.springVel = 0;
      }
      this._applyBoxDOM(b);

      const r = b.el.getBoundingClientRect();
      b.w = r.width;
      b.h = r.height;
      b.worldRect = this._makeWorldRect(r, cam);
      const isActive = this.onPlatform && this.onPlatform.id === b.id;
      b.el.classList.toggle('active-contact', !!isActive);
      allPlats.push(b);
    }

    // Also include the top-left `.title-block` card as a passive one-way platform if Yulya bounces/drops onto it!
    const titleEl = document.querySelector('.title-block');
    if (titleEl) {
      allPlats.push({
        id: 'ui-title-block',
        kind: 'oneway',
        el: titleEl,
        springY: 0,
        springVel: 0,
        worldRect: this._makeWorldRect(titleEl.getBoundingClientRect(), cam),
      });
    }
    return allPlats;
  }

  _pickNextAIGoal() {
    this.ai.userCommanded = false;
    this.ai.jumpUsed = false;
    const roll = Math.random();
    // Exclude trampoline bounce pads from autonomous wandering so she never endlessly bounces!
    const stageBoxes = this.boxes.filter((b) => b.kind !== 'bounce');

    if (this.onPlatform && this.state !== 'SIT' && roll < 0.48) {
      // Sit happily on the current box or text card and swing boots!
      this.state = 'SIT';
      this.stateTimer = 0;
      this.vx = 0;
      this.ai.goal = 'sit';
      this.ai.timer = 5.0 + Math.random() * 3.5;
      this.showEmote(Math.random() < 0.5 ? '♪' : 'Comfy ♡', 1.6);
      this.cb.onSit?.();
      return;
    }

    if (roll < 0.36) {
      // Calm idle breather standing on the stage / platform
      this.ai.goal = 'idle';
      this.ai.targetBoxId = null;
      this.ai.wantSit = false;
      this.ai.timer = 3.2 + Math.random() * 2.8;
      this.vx = 0;
      if (this.state === 'SIT') this.state = 'IDLE';
      return;
    }

    if (roll < 0.76) {
      // Gentle calm walk across floor (or current platform bounds) with zero jumping!
      this.ai.goal = 'walk_to';
      this.ai.targetBoxId = null;
      this.ai.wantSit = false;
      if (this.onPlatform) {
        const pr = this.onPlatform.worldRect;
        this.ai.targetX = THREE.MathUtils.lerp(pr.left + 0.16, pr.right - 0.16, Math.random());
      } else {
        this.ai.targetX = THREE.MathUtils.lerp(this.bounds.left + 0.45, this.bounds.right - 0.45, Math.random());
      }
      this.ai.timer = 3.6 + Math.random() * 2.2;
      if (this.state === 'SIT') this.state = 'IDLE';
      return;
    }

    if (roll < 0.90) {
      // Sit right where she is and chill
      this.state = 'SIT';
      this.stateTimer = 0;
      this.vx = 0;
      this.ai.goal = 'sit';
      this.ai.timer = 4.6 + Math.random() * 3.0;
      this.showEmote('Comfy ♡', 1.6);
      this.cb.onSit?.();
      return;
    }

    if (stageBoxes.length > 0 && this.aiJumpCooldown <= 0) {
      // Occasional playful hop up onto a cozy bench / card / shelf (rare!)
      const candidates = stageBoxes.filter((b) => !this.onPlatform || b.id !== this.onPlatform.id);
      const pick = candidates[Math.floor(Math.random() * candidates.length)] || stageBoxes[0];
      this.ai.goal = 'jump_to';
      this.ai.targetBoxId = pick.id;
      this.ai.targetX = pick.worldRect.cx + (Math.random() - 0.5) * pick.worldRect.w * 0.36;
      this.ai.wantSit = pick.kind === 'sit' || pick.kind === 'text';
      this.ai.jumpUsed = false;
      this.ai.timer = 6.0 + Math.random() * 2.0;
      if (this.state === 'SIT') this.state = 'IDLE';
      return;
    }

    // Fallback calm idle
    this.ai.goal = 'idle';
    this.ai.targetBoxId = null;
    this.ai.timer = 3.0 + Math.random() * 2.0;
    this.vx = 0;
    if (this.state === 'SIT') this.state = 'IDLE';
  }

  /** Launch Yulya cleanly with an interactive throw impulse (for cursor flings & bounce tests). */
  fling(vx = 5.2, vy = 5.4) {
    this.vx = THREE.MathUtils.clamp(vx, -9.5, 9.5);
    this.vy = THREE.MathUtils.clamp(vy, -7.5, 9.2);
    this.thrown = true;
    this.grounded = false;
    this.onPlatform = null;
    this.state = this.vy > 0.1 ? 'JUMP' : 'FALL';
    this.ai.timer = 2.0;
    this.ai.goal = 'idle';
    if (Math.abs(this.vx) > 0.3) this.facing = Math.sign(this.vx);
    this.showEmote(Math.hypot(vx, vy) > 5.5 ? 'KYAA!! ★' : 'Wheee!! ✨', 1.4);
    this.cb.onThrow?.(Math.hypot(vx, vy), this.vx, this.vy);
  }

  // Main 60 FPS Physics + Collision + Shimeji AI Step!
  step(dt, cam, { pickedUp, dragWorldX, dragWorldFootY, activeMode, chibiScale, frozen }) {
    this.chibiScale = chibiScale;
    const plats = this.syncPlatforms(cam, dt);
    if (!this.enabled) return null;

    const bodyHalfW = 0.23 * chibiScale;
    const bodyH = 1.56 * chibiScale;
    const footHalfW = 0.16 * chibiScale;

    if (this.emoteTimer > 0) {
      this.emoteTimer -= dt;
      if (this.emoteTimer <= 0) this.hideEmote();
    }

    if (this.ignoreOneWayTimer > 0) this.ignoreOneWayTimer -= dt;
    if (this.jumpCooldown > 0) this.jumpCooldown -= dt;
    if (this.aiJumpCooldown > 0) this.aiJumpCooldown -= dt;
    this.stateTimer += dt;

    // 1. If user is dragging Yulya -> smoothly follow cursor, track throw velocity & drop/fling on release!
    if (pickedUp) {
      this.state = 'PICKED';
      this.thrown = false;
      this.tumbleAngle *= Math.exp(-12.0 * dt);
      const tx = THREE.MathUtils.clamp(dragWorldX, this.bounds.left + bodyHalfW, this.bounds.right - bodyHalfW);
      const ty = THREE.MathUtils.clamp(dragWorldFootY, this.bounds.floorY, this.bounds.topY - bodyH - 0.04);
      const prevDragX = this.x;
      const prevDragY = this.footY;
      const follow = 1.0 - Math.exp(-28.0 * dt);
      this.x += (tx - this.x) * follow;
      this.footY += (ty - this.footY) * follow;

      const safeDt = Math.max(dt, 1 / 180);
      const instVx = THREE.MathUtils.clamp((this.x - prevDragX) / safeDt, -11.0, 11.0);
      const instVy = THREE.MathUtils.clamp((this.footY - prevDragY) / safeDt, -11.0, 11.0);
      const velFollow = 1.0 - Math.exp(-22.0 * dt);
      this.throwVx += (instVx - this.throwVx) * velFollow;
      this.throwVy += (instVy - this.throwVy) * velFollow;
      if (Math.abs(instVx) > 1.2) this.facing = Math.sign(instVx);

      this.vx = 0;
      this.vy = 0;
      this.grounded = false;
      this.onPlatform = null;
      this.sprintBlend = 0;
      this._updateEmotePos(cam, bodyH);
      this._lastHitboxFrame = { plats, bodyHalfW, bodyH, footHalfW };
      return this._exportState();
    }

    // Just released from Pick-Up!
    if (this.state === 'PICKED') {
      const flingSpeed = Math.hypot(this.throwVx, this.throwVy);
      if (flingSpeed > 1.85) {
        this.vx = THREE.MathUtils.clamp(this.throwVx * 0.92, -9.5, 9.5);
        this.vy = THREE.MathUtils.clamp(this.throwVy * 0.92, -7.5, 9.2);
        this.thrown = true;
        this.state = this.vy > 0.1 ? 'JUMP' : 'FALL';
        this.ai.timer = 2.0;
        this.ai.goal = 'idle';
        if (Math.abs(this.vx) > 0.5) this.facing = Math.sign(this.vx);
        this.showEmote(flingSpeed > 5.5 ? 'KYAA!! ★' : 'Wheee!! ✨', 1.4);
        this.cb.onThrow?.(flingSpeed, this.vx, this.vy);
      } else {
        this.state = 'FALL';
        this.vx = this.throwVx * 0.25;
        this.vy = -0.35;
        this.thrown = false;
        this.ai.timer = 1.8;
        this.ai.goal = 'idle';
      }
      this.throwVx = 0;
      this.throwVy = 0;
    }

    if (frozen) {
      this._updateEmotePos(cam, bodyH);
      this._lastHitboxFrame = { plats, bodyHalfW, bodyH, footHalfW };
      return this._exportState();
    }

    // 2. Determine horizontal intent & jump intent (Keyboard > User Click > Auto Explore)
    let moveDir = 0;
    let wantJump = false;
    let wantDrop = false;

    const hasKeyInput = this.keys.left || this.keys.right || this.keys.jumpPressed || this.keys.down;
    if (hasKeyInput) {
      this.ai.userCommanded = false;
      this.ai.timer = 2.6;
      if (this.keys.left) moveDir -= 1;
      if (this.keys.right) moveDir += 1;
      if (this.keys.down && this.keys.jumpPressed && this.grounded && this.onPlatform && this.onPlatform.kind !== 'solid') {
        wantDrop = true;
      } else if (this.keys.jumpPressed) {
        wantJump = true;
      } else if (this.keys.down && this.grounded && moveDir === 0) {
        if (this.state !== 'SIT') this.triggerSitNow();
      }
      if (moveDir !== 0 && this.state === 'SIT') {
        this.state = 'IDLE';
      }
      this.keys.jumpPressed = false;
    } else if (activeMode === 'sit') {
      if (this.grounded && this.state !== 'SIT') {
        this.state = 'SIT';
        this.stateTimer = 0;
      }
    } else if (this.autoExplore || this.ai.userCommanded) {
      // Allow AI during idle / walk / sit modes (pause wandering during dedicated showcases like wave/dance/turn/shy/doze unless user clicked a box!)
      const allowWander = this.ai.userCommanded || activeMode === 'idle' || activeMode === 'walk';
      if (allowWander) {
        this.ai.timer -= dt;
        if (this.ai.timer <= 0) {
          this._pickNextAIGoal();
        }

        if (this.ai.goal === 'walk_to' || this.ai.goal === 'jump_to') {
          let tx = this.ai.targetX;
          let targetBox = null;
          if (this.ai.targetBoxId) {
            targetBox = this.boxes.find((b) => b.id === this.ai.targetBoxId);
            if (targetBox) {
              tx = targetBox.worldRect.cx;
            } else {
              this.ai.timer = 0;
            }
          }

          const dx = tx - this.x;
          if (Math.abs(dx) > 0.14) {
            moveDir = Math.sign(dx);
          }

          // Smart jumping to climb onto a higher platform or hop across gaps!
          if (targetBox && this.grounded && this.jumpCooldown <= 0) {
            const dyUp = targetBox.worldRect.top - this.footY;
            const onTargetAlready = this.onPlatform && this.onPlatform.id === targetBox.id;
            if (onTargetAlready && Math.abs(dx) < 0.22) {
              moveDir = 0;
              this.ai.userCommanded = false;
              if (this.ai.wantSit) {
                this.state = 'SIT';
                this.stateTimer = 0;
                this.ai.goal = 'sit';
                this.ai.timer = 4.2 + Math.random() * 2.2;
                this.showEmote(targetBox.kind === 'sit' ? 'Comfy ☕' : '♪', 1.6);
                this.cb.onSit?.();
              } else {
                this.ai.goal = 'idle';
                this.ai.timer = 1.6 + Math.random() * 1.4;
              }
            } else if (!onTargetAlready && dyUp > 0.14 && Math.abs(dx) < 0.85 && (!this.ai.jumpUsed || this.ai.userCommanded)) {
              // Single deliberate jump up toward target box when positioned near it
              if (this.ai.userCommanded || this.aiJumpCooldown <= 0) {
                wantJump = true;
                this.ai.jumpUsed = true;
                if (!this.ai.userCommanded) this.aiJumpCooldown = 4.2;
              }
            } else if (!onTargetAlready && dyUp < -0.18 && this.onPlatform && Math.abs(dx) < 0.35 && this.onPlatform.kind !== 'solid') {
              // Drop cleanly down through a one-way platform to reach a lower box!
              wantDrop = true;
            } else if (this.onPlatform && !onTargetAlready && (!this.ai.jumpUsed || this.ai.userCommanded)) {
              // Step or hop off platform edge toward another box (once!)
              const pr = this.onPlatform.worldRect;
              if ((moveDir > 0 && this.x > pr.right - 0.18) || (moveDir < 0 && this.x < pr.left + 0.18)) {
                wantJump = true;
                this.ai.jumpUsed = true;
                if (!this.ai.userCommanded) this.aiJumpCooldown = 4.2;
              }
            }
          } else if (!targetBox && Math.abs(dx) <= 0.14) {
            moveDir = 0;
            this.ai.userCommanded = false;
            this.ai.goal = 'idle';
            this.ai.timer = 1.6 + Math.random() * 1.6;
          }
        }
      }
    }

    // 3. Apply horizontal movement, sprinting & jump/drop triggers
    const WALK_SPEED = 1.32;
    const SPRINT_SPEED = 2.48;
    if (moveDir !== 0 && moveDir === this._prevMoveDir) {
      this.holdMoveTimer += dt;
    } else {
      this.holdMoveTimer = 0;
      this._prevMoveDir = moveDir;
    }
    const aiUserDash = this.ai.userCommanded && moveDir !== 0 && Math.abs(this.ai.targetX - this.x) > 1.25;
    const wantSprint = (moveDir !== 0 && this.state !== 'SIT') && (
      (hasKeyInput && (this.keys.shift || this.holdMoveTimer > 0.36)) ||
      aiUserDash
    );
    const sprintRate = (wantSprint && this.keys.shift) ? 14.0 : 7.5;
    this.sprintBlend += ((wantSprint ? 1 : 0) - this.sprintBlend) * (1.0 - Math.exp(-sprintRate * dt));

    const runSpeed = WALK_SPEED + (SPRINT_SPEED - WALK_SPEED) * this.sprintBlend;
    if (!this.grounded && !hasKeyInput && Math.abs(this.vx) > WALK_SPEED * 0.9) {
      // Preserve flung/airborne arc velocity with subtle air drag!
      this.vx *= Math.exp(-0.55 * dt);
    } else if (this.thrown && this.grounded && !hasKeyInput && Math.abs(this.vx) > WALK_SPEED * 0.5) {
      this.vx *= Math.exp(-8.5 * dt);
    } else {
      const ACCEL = this.grounded ? 11.0 : 6.2;
      const targetVx = this.state === 'SIT' ? 0 : moveDir * runSpeed;
      this.vx += (targetVx - this.vx) * Math.min(1, dt * ACCEL);
      if (Math.abs(this.vx) < 0.02 && moveDir === 0) this.vx = 0;
    }
    if (moveDir !== 0) this.facing = moveDir;

    if (wantDrop && this.grounded && this.onPlatform && this.onPlatform.kind !== 'solid') {
      this.ignoreOneWayTimer = 0.22;
      this.footY -= 0.04;
      this.vy = -0.6;
      this.grounded = false;
      this.onPlatform = null;
      this.state = 'FALL';
    } else if (wantJump && (this.grounded || this.coyoteTimer > 0)) {
      this.triggerJump(4.55);
    }

    // 4. Axis-Separated Swept AABB Collision Resolution (X then Y!)
    const prevX = this.x;
    const prevFootY = this.footY;

    // --- X Axis ---
    this.x += this.vx * dt;
    // Viewport walls (with wall bounce on fast flings!)
    if (this.x < this.bounds.left + bodyHalfW) {
      this.x = this.bounds.left + bodyHalfW;
      if (this.vx < -1.45 && (this.thrown || !this.grounded)) {
        const impactVx = Math.abs(this.vx);
        this.vx = impactVx * 0.68;
        this.vy = Math.max(this.vy, 1.8);
        this.facing = 1;
        this.showEmote('Boing! 💫', 1.0);
        this.cb.onWallBounce?.(this.x, this.footY + bodyH * 0.5, 1, impactVx);
      } else {
        this.vx = 0;
      }
      if (this.ai.goal === 'walk_to') this.ai.targetX = this.x + 1.0;
    } else if (this.x > this.bounds.right - bodyHalfW) {
      this.x = this.bounds.right - bodyHalfW;
      if (this.vx > 1.45 && (this.thrown || !this.grounded)) {
        const impactVx = Math.abs(this.vx);
        this.vx = -impactVx * 0.68;
        this.vy = Math.max(this.vy, 1.8);
        this.facing = -1;
        this.showEmote('Boing! 💫', 1.0);
        this.cb.onWallBounce?.(this.x, this.footY + bodyH * 0.5, -1, impactVx);
      } else {
        this.vx = 0;
      }
      if (this.ai.goal === 'walk_to') this.ai.targetX = this.x - 1.0;
    }

    // Solid box horizontal walls (only `kind === 'solid'` blocks sideways!)
    for (const p of plats) {
      if (p.kind !== 'solid') continue;
      const r = p.worldRect;
      const vertOverlap = (this.footY + bodyH > r.bottom + 0.05) && (this.footY < r.top - 0.08);
      if (!vertOverlap) continue;
      if (this.x + bodyHalfW > r.left && this.x - bodyHalfW < r.right) {
        if (prevX <= r.left) {
          this.x = r.left - bodyHalfW;
          if (this.vx > 1.55 && (this.thrown || !this.grounded)) {
            const impactVx = Math.abs(this.vx);
            this.vx = -impactVx * 0.68;
            p.springVel = 120;
            this.facing = -1;
            this.showEmote('Bonk! 💫', 1.0);
            this.cb.onWallBounce?.(this.x, this.footY + bodyH * 0.5, -1, impactVx);
          } else {
            this.vx = 0;
            if (this.ai.userCommanded && this.grounded && this.jumpCooldown <= 0) {
              this.triggerJump(4.55);
            } else if (this.autoExplore && this.ai.goal === 'walk_to') {
              // Calmly turn around rather than jumping on random strolls!
              this.ai.targetX = this.bounds.left + 0.55;
            }
          }
        } else if (prevX >= r.right) {
          this.x = r.right + bodyHalfW;
          if (this.vx < -1.55 && (this.thrown || !this.grounded)) {
            const impactVx = Math.abs(this.vx);
            this.vx = impactVx * 0.68;
            p.springVel = 120;
            this.facing = 1;
            this.showEmote('Bonk! 💫', 1.0);
            this.cb.onWallBounce?.(this.x, this.footY + bodyH * 0.5, 1, impactVx);
          } else {
            this.vx = 0;
            if (this.ai.userCommanded && this.grounded && this.jumpCooldown <= 0) {
              this.triggerJump(4.55);
            } else if (this.autoExplore && this.ai.goal === 'walk_to') {
              this.ai.targetX = this.bounds.right - 0.55;
            }
          }
        }
      }
    }

    // --- Y Axis (Gravity + Swept Platform Landing + Head Bump!) ---
    const GRAVITY = -10.8;
    const wasGrounded = this.grounded;
    const prevVy = this.vy;

    this.vy += GRAVITY * dt;
    this.vy = Math.max(this.vy, -8.5);
    this.footY += this.vy * dt;

    this.grounded = false;
    let landedPlat = null;

    // Check landing ON TOP of any platform (swept check prevents tunneling at any speed!)
    if (this.vy <= 0) {
      let bestTop = -Infinity;
      for (const p of plats) {
        if (this.ignoreOneWayTimer > 0 && p.kind !== 'solid') continue;
        const r = p.worldRect;
        const horizOverlap = (this.x + footHalfW > r.left + 0.02) && (this.x - footHalfW < r.right - 0.02);
        if (!horizOverlap) continue;
        // Swept crossing of top surface (with generous sticky tolerance when already walking on this platform!)
        const stickyTol = (this.onPlatform && this.onPlatform.id === p.id) ? 0.11 : 0.06;
        const wasAbove = prevFootY >= r.top - stickyTol;
        const nowAtOrBelow = this.footY <= r.top + 0.03;
        if (wasAbove && nowAtOrBelow && r.top > bestTop) {
          bestTop = r.top;
          landedPlat = p;
        }
      }
      if (landedPlat) {
        this.footY = bestTop;
        this.grounded = true;
        this.onPlatform = landedPlat;

        // Bounce Pad super-launch!!
        if (landedPlat.kind === 'bounce' && (!wasGrounded || prevVy < -0.6)) {
          landedPlat.springVel = 340;
          this.vy = 5.95;
          this.grounded = false;
          this.onPlatform = null;
          this.state = 'JUMP';
          this.jumpCooldown = 0.25;
          this.showEmote('BOING!! ★', 1.4);
          this.cb.onBounce?.(this.x, this.footY);
        } else if (this.thrown && prevVy < -4.2) {
          // High-speed flung slam rebounds cleanly off boxes once!
          const impact = THREE.MathUtils.clamp(-prevVy / 5.5, 0.5, 1.4);
          if (typeof landedPlat.springVel === 'number') landedPlat.springVel = 190 * impact;
          this.cb.onLand?.(impact, this.x, this.footY, landedPlat);
          const rebound = Math.min(4.6, -prevVy * 0.52);
          if (rebound >= 2.15) {
            this.vy = rebound;
            this.vx *= 0.74;
            this.grounded = false;
            this.onPlatform = null;
            this.state = 'JUMP';
            this.showEmote('Bounce! ★', 0.9);
          } else {
            this.thrown = false;
            this.vy = 0;
          }
        } else {
          if (!wasGrounded && prevVy < -1.1) {
            const impact = THREE.MathUtils.clamp(-prevVy / 5.5, 0.3, 1.4);
            if (typeof landedPlat.springVel === 'number') {
              landedPlat.springVel = 150 * impact;
            }
            this.cb.onLand?.(impact, this.x, this.footY, landedPlat);
            // If dropped straight onto a Cozy Bench -> auto sit!
            if (landedPlat.kind === 'sit' && !hasKeyInput) {
              this.state = 'SIT';
              this.stateTimer = 0;
              this.ai.goal = 'sit';
              this.ai.timer = 4.8;
              this.showEmote('Comfy ☕', 1.6);
              this.cb.onSit?.();
            }
          }
          this.thrown = false;
          this.vy = 0;
        }
      }
    } else if (this.vy > 0) {
      // Ceiling bounce when flung high upward!
      if (this.footY + bodyH > this.bounds.topY - 0.04) {
        this.footY = this.bounds.topY - 0.04 - bodyH;
        if (this.vy > 1.2) {
          const impactVy = this.vy;
          this.vy = -impactVy * 0.62;
          this.showEmote('Bonk! ✦', 1.0);
          this.cb.onWallBounce?.(this.x, this.bounds.topY, 0, impactVy);
        } else {
          this.vy = 0;
        }
      }
      // Check underside HEAD BUMP on `solid` boxes!
      for (const p of plats) {
        if (p.kind !== 'solid') continue;
        const r = p.worldRect;
        const horizOverlap = (this.x + bodyHalfW * 0.85 > r.left) && (this.x - bodyHalfW * 0.85 < r.right);
        if (!horizOverlap) continue;
        const prevHeadY = prevFootY + bodyH;
        const currHeadY = this.footY + bodyH;
        if (prevHeadY <= r.bottom + 0.08 && currHeadY >= r.bottom) {
          this.footY = r.bottom - bodyH;
          this.vy = -0.8;
          p.springVel = -190;
          this.showEmote('Bonk! !', 1.1);
          this.cb.onHeadBump?.(this.x, r.bottom);
          break;
        }
      }
    }

    // Floor collision (with high-speed slam rebound when thrown!)
    if (!this.grounded && this.footY <= this.bounds.floorY) {
      this.footY = this.bounds.floorY;
      if (this.thrown && prevVy < -4.2) {
        const impact = THREE.MathUtils.clamp(-prevVy / 5.5, 0.5, 1.4);
        this.cb.onLand?.(impact, this.x, this.footY, null);
        const rebound = Math.min(4.6, -prevVy * 0.50);
        if (rebound >= 2.15) {
          this.vy = rebound;
          this.vx *= 0.72;
          this.grounded = false;
          this.onPlatform = null;
          this.state = 'JUMP';
          this.showEmote('Bounce! ★', 0.9);
        } else {
          this.thrown = false;
          this.vy = 0;
          this.grounded = true;
          this.onPlatform = null;
        }
      } else {
        if (!wasGrounded && prevVy < -1.1) {
          const impact = THREE.MathUtils.clamp(-prevVy / 5.5, 0.3, 1.3);
          this.cb.onLand?.(impact, this.x, this.footY, null);
        }
        this.thrown = false;
        this.vy = 0;
        this.grounded = true;
        this.onPlatform = null;
      }
    }

    // Coyote time, tumble tilt & FSM State Transitions
    if (this.grounded) {
      this.coyoteTimer = 0.11;
      this.tumbleAngle *= Math.exp(-18.0 * dt);
      if (Math.abs(this.tumbleAngle) < 0.005) this.tumbleAngle = 0;
      if (this.state !== 'SIT') {
        this.state = Math.abs(this.vx) > 0.12 ? 'WALK' : 'IDLE';
      }
    } else {
      this.onPlatform = null;
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      if (this.thrown && Math.abs(this.vx) > 1.4) {
        this.tumbleAngle = THREE.MathUtils.clamp(this.tumbleAngle - this.vx * dt * 1.05, -0.55, 0.55);
      } else {
        this.tumbleAngle *= Math.exp(-10.0 * dt);
      }
      if (this.state === 'SIT') this.state = 'FALL';
      this.state = this.vy > 0.1 ? 'JUMP' : 'FALL';
    }

    this._updateEmotePos(cam, bodyH);
    this._lastHitboxFrame = { plats, bodyHalfW, bodyH, footHalfW };

    return this._exportState();
  }

  /** Render platform & character AABB hitboxes synchronized to the active frame's camera. */
  drawHitboxes(cam = this.lastCam) {
    if (!this._lastHitboxFrame) return;
    const { plats, bodyHalfW, bodyH, footHalfW } = this._lastHitboxFrame;
    this._drawHitboxes(plats, cam, bodyHalfW, bodyH, footHalfW);
  }

  _updateEmotePos(cam, bodyH) {
    if (this.emoteTimer <= 0) return;
    const sp = this.worldToScreen(this.x, this.footY + bodyH + 0.12, cam);
    this.emoteBadge.style.left = `${Math.round(THREE.MathUtils.clamp(sp.x, 70, window.innerWidth - STAGE_LAYOUT.SIDEBAR_RESERVE - 20))}px`;
    this.emoteBadge.style.top = `${Math.round(Math.max(36, sp.y))}px`;
  }

  _drawHitboxes(plats, cam, bodyHalfW, bodyH, footHalfW) {
    const ctx = this.hctx;

    // Draw Floor Hitbox Line
    const flY = this.worldToScreen(0, this.bounds.floorY, cam).y;
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.78)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(STAGE_LAYOUT.FLOOR_LINE_LEFT, flY);
    ctx.lineTo(window.innerWidth - STAGE_LAYOUT.FLOOR_LINE_RIGHT, flY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw Every Platform AABB + Green Landing Surface Bar
    for (const p of plats) {
      const r = p.worldRect;
      const tl = this.worldToScreen(r.left, r.top, cam);
      const br = this.worldToScreen(r.right, r.bottom, cam);
      const w = br.x - tl.x;
      const h = br.y - tl.y;

      const isContact = this.onPlatform && this.onPlatform.id === p.id;
      const col = p.kind === 'bounce' ? '#f59e0b' : p.kind === 'solid' ? '#06b6d4' : '#8b5cf6';

      ctx.fillStyle = isContact ? 'rgba(34, 197, 94, 0.14)' : 'rgba(139, 92, 246, 0.06)';
      ctx.fillRect(tl.x, tl.y, w, h);

      ctx.strokeStyle = isContact ? '#16a34a' : col;
      ctx.lineWidth = isContact ? 2.5 : 1.5;
      ctx.strokeRect(tl.x, tl.y, w, h);

      // Thick bright-green landing top bar
      ctx.strokeStyle = p.kind === 'bounce' ? '#f59e0b' : '#22c55e';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(tl.x, tl.y);
      ctx.lineTo(br.x, tl.y);
      ctx.stroke();

      // Tiny technical hitbox tag
      ctx.fillStyle = isContact ? '#15803d' : col;
      ctx.font = 'bold 10px ui-monospace, Consolas, monospace';
      ctx.fillText(`AABB[${p.kind.toUpperCase()}] ${Math.round(w)}×${Math.round(h)}`, tl.x + 4, tl.y - 5);
    }

    // Draw Yulya Body AABB + Foot Sensor + Velocity Vector + Live State Label!
    const yTL = this.worldToScreen(this.x - bodyHalfW, this.footY + bodyH, cam);
    const yBR = this.worldToScreen(this.x + bodyHalfW, this.footY, cam);
    const fL = this.worldToScreen(this.x - footHalfW, this.footY, cam);
    const fR = this.worldToScreen(this.x + footHalfW, this.footY, cam);
    const cPt = this.worldToScreen(this.x, this.footY + bodyH * 0.5, cam);

    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 2;
    ctx.strokeRect(yTL.x, yTL.y, yBR.x - yTL.x, yBR.y - yTL.y);

    // Foot ground-sensor bar (green when grounded, orange when airborne)
    ctx.strokeStyle = this.grounded ? '#22c55e' : '#f97316';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(fL.x, fL.y);
    ctx.lineTo(fR.x, fR.y);
    ctx.stroke();

    // Velocity arrow
    if (Math.hypot(this.vx, this.vy) > 0.15) {
      const vEnd = this.worldToScreen(this.x + this.vx * 0.18, this.footY + bodyH * 0.5 + this.vy * 0.12, cam);
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cPt.x, cPt.y);
      ctx.lineTo(vEnd.x, vEnd.y);
      ctx.stroke();
    }

    // Live State Badge neatly above AABB & Ahoge hitbox labels
    const badge = `YULYA:${this.state} ${this.grounded ? 'GND' : 'AIR'} vx=${this.vx.toFixed(1)} vy=${this.vy.toFixed(1)}`;
    ctx.font = 'bold 10.5px ui-monospace, Consolas, monospace';
    const tw = ctx.measureText(badge).width + 10;
    const badgeY = Math.max(8, yTL.y - 34);
    ctx.fillStyle = 'rgba(236, 72, 153, 0.92)';
    ctx.fillRect(yTL.x, badgeY, tw, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(badge, yTL.x + 5, badgeY + 12);
    ctx.restore();
  }

  _exportState() {
    // Compute nearest floor/platform Y strictly below Yulya for realistic dynamic drop shadow!
    let shadowY = this.bounds.floorY;
    for (const b of this.boxes) {
      const r = b.worldRect;
      if (this.x >= r.left - 0.08 && this.x <= r.right + 0.08 && r.top <= this.footY + 0.05 && r.top > shadowY) {
        shadowY = r.top;
      }
    }
    return {
      x: this.x,
      footY: this.footY,
      vx: this.vx,
      vy: this.vy,
      facing: this.facing,
      grounded: this.grounded,
      state: this.state,
      stateTimer: this.stateTimer,
      onPlatform: this.onPlatform,
      sprintBlend: this.sprintBlend,
      isSprinting: this.sprintBlend > 0.35 && this.grounded && Math.abs(this.vx) > 1.45,
      tumbleAngle: this.tumbleAngle,
      thrown: this.thrown,
      shadowY,
      heightAboveShadow: Math.max(0, this.footY - shadowY),
    };
  }
}
