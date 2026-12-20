/**
 * Unified pointer interaction controller for Chibi Yulya:
 *   - Per-part elastic body pulls (cheeks, arms, legs, twin-tails, ahoge) across 360°
 *   - Tease retaliation on cheek/hair release & non-shy balance recovery on leg/arm release
 *   - Torso pick-up, drag & playground fling
 *   - Tap-to-headpat, cheek boop/wink, hop & stage-box drag/edit/click-to-move
 */
import * as THREE from 'three';

export function bindPointerControls({
  canvas, camera, camState, rig, state, springs, bodyPull, playground, sound, isPlaygroundActive, actions,
}) {
  const raycaster = new THREE.Raycaster();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const intersectPt = new THREE.Vector3();
  const tmpNdc = new THREE.Vector2();

  const { chibiRoot, hitTargets } = rig;
  const {
    posXSpring, posYSpring, squishSpring, headSquishSpring,
    ahogeSpring, headTiltSpring, bangsSpring, tailL1, tailR1,
  } = springs;

  window.addEventListener('pointermove', (e) => {
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = -(e.clientY / window.innerHeight) * 2 + 1;
    state.mouseRaw.set(THREE.MathUtils.clamp(nx, -1, 1), THREE.MathUtils.clamp(ny, -1, 1));

    if (state.boxDown) {
      const moved = Math.hypot(e.clientX - state.boxDown.x, e.clientY - state.boxDown.y);
      if (moved > 5 && !state.boxDown.dragged) {
        state.boxDown.dragged = true;
        playground.startDragBox(state.boxDown.box, state.boxDown.x, state.boxDown.y);
      }
      if (state.boxDown.dragged) playground.moveDragBox(e.clientX, e.clientY);
      return;
    }

    if (state.pullPendingZone || bodyPull.activePart) {
      raycaster.setFromCamera(state.mouseRaw, camera);
      if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
        if (state.pullPendingZone && !bodyPull.activePart && Math.hypot(e.clientX - state.downScreen.x, e.clientY - state.downScreen.y) > 5) {
          const zoneId = state.pullPendingZone.id;
          const { meta, emote } = bodyPull.startPull(state.pullPendingZone, intersectPt.x, intersectPt.y);
          state.pullPendingZone = null;
          canvas.classList.add('picking');
          if (meta) {
            actions.setExpression(meta.expr, 0);
            state.blushTarget = Math.max(state.blushTarget, 0.82);
          }
          if (emote) playground.showEmote(emote, 2.6);
          if (sound) {
            if (zoneId === 'ahoge') {
              sound.playSfx('boing', 0.95);
              sound.playVoice('ahoge_pull', { force: true });
            } else if (zoneId.startsWith('cheek')) {
              sound.playSfx('squish', 1.0);
              sound.playVoice('cheek_pull', { force: true });
            } else if (zoneId.startsWith('leg')) {
              sound.playSfx('squish', 0.95);
              sound.playVoice('leg_pull', { force: true });
            } else if (zoneId.startsWith('arm')) {
              sound.playSfx('squish', 0.90);
              sound.playVoice('arm_pull', { force: true });
            } else if (zoneId.startsWith('tail')) {
              sound.playSfx('squish', 0.95);
              sound.playVoice('tail_pull', { force: true });
            }
          }
        }
        if (bodyPull.activePart) bodyPull.movePull(intersectPt.x, intersectPt.y);
      }
      return;
    }

    if (state.pointerDown) {
      const moved = Math.hypot(e.clientX - state.downScreen.x, e.clientY - state.downScreen.y);
      raycaster.setFromCamera(state.mouseRaw, camera);
      if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
        if (moved > 6 && !state.pickedUp) {
          state.pickedUp = true;
          state.grabOffset.x = intersectPt.x - chibiRoot.position.x;
          state.grabOffset.y = intersectPt.y - (isPlaygroundActive() ? (playground.footY + 0.84 * state.chibiScale) : chibiRoot.position.y);
          canvas.classList.add('picking');
          actions.setExpression('wink_l', 0);
          state.blushTarget = 0.65;
          sound?.playSfx('pop', 0.95);
          sound?.playVoice('pickup');
        }
        if (state.pickedUp) {
          if (isPlaygroundActive()) {
            state.dragWorldX = intersectPt.x - state.grabOffset.x;
            state.dragWorldFootY = (intersectPt.y - state.grabOffset.y) - 0.84 * state.chibiScale;
          } else {
            posXSpring.target = THREE.MathUtils.clamp(intersectPt.x - state.grabOffset.x, -1.5, 1.5);
            posYSpring.target = THREE.MathUtils.clamp(intersectPt.y - state.grabOffset.y, 0.06, 1.05);
          }
        }
      }
      return;
    }

    // Hover highlights: pullable body zones take priority over stage boxes in all 360° views
    raycaster.setFromCamera(state.mouseRaw, camera);
    if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
      const bz = bodyPull.hitTest(intersectPt.x, intersectPt.y);
      bodyPull.hoveredPart = bz ? bz.id : null;
      if (bz) {
        playground.setHoveredBox(null);
        canvas.classList.remove('box-hover');
        return;
      }
    }
    if (isPlaygroundActive()) {
      const hit = playground.hitTestBox(e.clientX, e.clientY);
      playground.setHoveredBox(hit ? hit.box : null);
      canvas.classList.toggle('box-hover', !!hit);
    } else {
      playground.setHoveredBox(null);
      canvas.classList.remove('box-hover');
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    sound?.ensureUnlocked();
    if (playground.editingBox) playground.finishEditBox();
    tmpNdc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(tmpNdc, camera);

    // 1. Pullable body-part hitboxes first
    if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
      const bz = bodyPull.hitTest(intersectPt.x, intersectPt.y);
      if (bz && bz.kind === 'pull') {
        state.pullPendingZone = bz;
        state.downScreen = { x: e.clientX, y: e.clientY };
        return;
      }
    }

    // 2. Torso pick-up / headpat / click
    if (raycaster.intersectObjects(hitTargets).length > 0) {
      state.pointerDown = true;
      state.pickedUp = false;
      state.downScreen = { x: e.clientX, y: e.clientY };
      if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
        state.grabOffset.x = intersectPt.x - chibiRoot.position.x;
        state.grabOffset.y = intersectPt.y - chibiRoot.position.y;
        state.dragWorldX = playground.x;
        state.dragWorldFootY = playground.footY;
      }
      return;
    }

    // 3. Stage boxes or open-floor click-to-move
    if (isPlaygroundActive()) {
      const boxHit = playground.hitTestBox(e.clientX, e.clientY);
      if (boxHit) {
        if (boxHit.part === 'delete') playground.removeBox(boxHit.box);
        else state.boxDown = { box: boxHit.box, x: e.clientX, y: e.clientY, dragged: false };
        return;
      }
      const wp = playground.screenToWorld(e.clientX, e.clientY, camState);
      playground.commandGoToWorldPoint(wp.x, wp.y);
    }
  });

  canvas.addEventListener('dblclick', (e) => {
    if (!isPlaygroundActive()) return;
    const boxHit = playground.hitTestBox(e.clientX, e.clientY);
    if (boxHit && boxHit.part === 'body') {
      state.boxDown = null;
      playground.endDragBox();
      playground.startEditBox(boxHit.box);
    }
  });

  window.addEventListener('pointerup', (e) => {
    const { bounceScale, chibiScale } = state;

    if (state.boxDown) {
      const bd = state.boxDown;
      state.boxDown = null;
      if (bd.dragged) playground.endDragBox();
      else playground.commandGoToBox(bd.box);
      return;
    }

    if (bodyPull.activePart || state.pullPendingZone) {
      const wasPulled = bodyPull.endPull();
      const tappedZone = state.pullPendingZone;
      state.pullPendingZone = null;
      canvas.classList.remove('picking');

      if (wasPulled) {
        squishSpring.impulse(1.3 * bounceScale);
        headSquishSpring.impulse(1.4 * bounceScale);
        ahogeSpring.impulse(5.0 * bounceScale);
        sound?.playSfx('boing', wasPulled === 'ahoge' ? 1.15 : 0.92);
        if (wasPulled === 'ahoge') rig.burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.65 * chibiScale);

        const isTeasePart = wasPulled.startsWith('cheek') || wasPulled.startsWith('tail') || wasPulled === 'ahoge';
        if (isTeasePart) {
          state.annoyanceLevel = Math.min(4.0, state.annoyanceLevel + 1.15);
          const side = wasPulled.endsWith('_l') ? 1 : wasPulled.endsWith('_r') ? -1 : (Math.random() < 0.5 ? -1 : 1);
          let lvl = 1;
          if (state.annoyanceLevel >= 2.8) lvl = 3;
          else if (state.annoyanceLevel >= 1.7 || Math.random() < 0.55) lvl = 2;
          actions.triggerAngryTease(lvl, side, wasPulled);
        } else if (wasPulled.startsWith('leg')) {
          actions.setExpression('surprised', 1.15);
          playground.showEmote('Whoa! Watch my boot!', 1.3);
        } else {
          actions.setExpression('surprised', 1.15);
          playground.showEmote('Hey! Careful~', 1.2);
        }
        return;
      }

      if (tappedZone) {
        if (tappedZone.id.startsWith('cheek')) {
          actions.setExpression(tappedZone.id === 'cheek_l' ? 'wink_r' : 'wink_l', 1.6);
          bodyPull.springs[tappedZone.id].impulse(tappedZone.id === 'cheek_l' ? -4.5 : 4.5, 0.8);
          playground.showEmote('Boop! ♪', 1.1);
          sound?.playSfx('squish', 0.85);
          sound?.playVoice('headpat');
        } else if (tappedZone.id === 'ahoge') {
          ahogeSpring.impulse(8.0 * bounceScale);
          actions.setExpression('starry', 1.5);
          playground.showEmote('Boing! ★', 1.2);
          sound?.playSfx('boing', 1.05);
          sound?.playVoice('ahoge_pull');
          rig.burstSparkles(tappedZone.x, tappedZone.y);
        } else if (tappedZone.id.startsWith('tail')) {
          tailL1.impulse(-0.55 * bounceScale);
          tailR1.impulse(0.55 * bounceScale);
          actions.setExpression('surprised', 1.2);
          playground.showEmote('Hey! ♪', 1.0);
          sound?.playSfx('pop', 0.9);
          sound?.playVoice('tail_pull');
        } else if (tappedZone.id.startsWith('leg')) {
          if (isPlaygroundActive()) playground.triggerJump(4.55);
          actions.setExpression('happy', 1.2);
        } else {
          actions.setMode('wave');
          state.autoWaveTimer = 2.2;
        }
        return;
      }
    }

    if (!state.pointerDown) return;
    const wasPicked = state.pickedUp;
    state.pointerDown = false;
    state.pickedUp = false;
    canvas.classList.remove('picking');

    if (wasPicked) {
      if (isPlaygroundActive()) {
        if (Math.hypot(playground.throwVx, playground.throwVy) <= 1.85) {
          playground.showEmote('Whee! ✨', 1.0);
          actions.setExpression('surprised', 0.7);
        }
        return;
      }
      posXSpring.target = 0;
      posYSpring.target = 0;
      squishSpring.impulse(2.4 * bounceScale);
      headSquishSpring.impulse(1.5 * bounceScale);
      tailL1.impulse(-0.38 * bounceScale);
      tailR1.impulse(0.38 * bounceScale);
      actions.setExpression('happy', 1.2);
      rig.burstSparkles(chibiRoot.position.x, -0.72);
      return;
    }

    tmpNdc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(tmpNdc, camera);
    const hits = raycaster.intersectObjects(hitTargets);
    if (hits.length === 0) return;
    const localY = (hits[0].point.y - chibiRoot.position.y) / chibiScale;
    const localX = (hits[0].point.x - chibiRoot.position.x) / chibiScale;

    if (localY > 0.34) {
      actions.triggerHeadpat();
    } else if (localY > 0.04) {
      actions.setExpression(localX < 0 ? 'wink_r' : 'wink_l', 1.8);
      state.blushTarget = 0.65;
      headTiltSpring.impulse(localX < 0 ? 0.38 : -0.38);
      bangsSpring.impulse(localX < 0 ? -0.9 : 0.9);
      ahogeSpring.impulse(3.8 * bounceScale);
      rig.burstSparkles(hits[0].point.x, hits[0].point.y + 0.1);
    } else {
      if (isPlaygroundActive()) playground.triggerJump(4.55);
      else posYSpring.impulse(3.2 * bounceScale);
      squishSpring.impulse(-1.4 * bounceScale);
      tailL1.impulse(-0.34 * bounceScale);
      tailR1.impulse(0.34 * bounceScale);
      actions.setExpression('happy', 1.4);
      rig.burstSparkles(chibiRoot.position.x, chibiRoot.position.y + 0.25);
    }
  });

  // Safety cleanup when OS/browser cancels a drag or touch gesture mid-pull
  window.addEventListener('pointercancel', () => {
    if (state.boxDown) {
      if (state.boxDown.dragged) playground.endDragBox();
      state.boxDown = null;
    }
    if (bodyPull.activePart || state.pullPendingZone) {
      bodyPull.endPull();
      state.pullPendingZone = null;
      canvas.classList.remove('picking');
    }
    if (state.pointerDown || state.pickedUp) {
      state.pointerDown = false;
      state.pickedUp = false;
      canvas.classList.remove('picking');
    }
  });
}
