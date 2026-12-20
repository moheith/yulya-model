/**
 * Studio Inspector sidebar DOM bindings & UI state synchronization.
 * Decoupled from WebGL/Three.js internals so UI can be hidden/swapped cleanly
 * (e.g., for transparent OBS overlays or desktop pet builds).
 */

export function getDomRefs() {
  return {
    canvas: document.getElementById('stage'),
    worldLayer: document.getElementById('world-layer'),
    hitboxCanvas: document.getElementById('hitbox-canvas'),
    emoteBadge: document.getElementById('emote-badge'),
    gpuStatsEl: document.getElementById('gpu-stats'),
    bounceSlider: document.getElementById('bounce-slider'),
    bounceValEl: document.getElementById('bounce-val'),
    depthSlider: document.getElementById('depth-slider'),
    depthValEl: document.getElementById('depth-val'),
    turnSlider: document.getElementById('turn-slider'),
    turnValEl: document.getElementById('turn-val'),
    eyeOpenSlider: document.getElementById('eyeopen-slider'),
    eyeOpenValEl: document.getElementById('eyeopen-val'),
    btnPickup: document.getElementById('btn-pickup'),
    btnTalkDemo: document.getElementById('btn-talk-demo'),
    togMouse: document.getElementById('tog-mouse'),
    togBlink: document.getElementById('tog-blink'),
    togBlush: document.getElementById('tog-blush'),
    togVoice: document.getElementById('tog-voice'),
    togSfx: document.getElementById('tog-sfx'),
    volSlider: document.getElementById('vol-slider'),
    volValEl: document.getElementById('vol-val'),
    togPlayground: document.getElementById('tog-playground'),
    togAI: document.getElementById('tog-ai'),
    togHitboxes: document.getElementById('tog-hitboxes'),
  };
}

export function bindInspectorUI({ dom, state, springs, rig, camState, playground, lipSync, sound, isPlaygroundActive, actions }) {
  const {
    bounceSlider, bounceValEl, depthSlider, depthValEl,
    turnSlider, turnValEl, eyeOpenSlider, eyeOpenValEl,
    btnPickup, btnTalkDemo, togMouse, togBlink, togBlush,
    togVoice, togSfx, volSlider, volValEl,
    togPlayground, togAI, togHitboxes,
  } = dom;
  const { posXSpring, posYSpring, squishSpring, headSquishSpring, ahogeSpring, eyeShineSpringY, tailL1, tailR1 } = springs;

  const EXPR_VOICE = {
    happy:     'headpat',
    hearts:    'headpat_love',
    starry:    'starry_awe',
    smug:      'smug_nya',
    shy:       'shy_fidget',
    teary:     'teary_whimper',
    pouty:     'pout_hmph',
    sleepy:    'yawn_sleepy',
    surprised: 'pickup',
    panic:     'arm_pull',
    dizzy:     'dizzy_spin',
  };

  document.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => actions.setMode(b.dataset.mode); });
  document.querySelectorAll('[data-expr]').forEach((b) => {
    b.onclick = () => {
      if (state.activeMode === 'dance') state.danceUserExprLock = true;
      if (state.activeMode === 'sit' || playground.state === 'SIT') state.sitUserExprLock = true;
      const expr = b.dataset.expr;
      actions.setExpression(expr, 0);
      if (expr === 'starry' || expr === 'hearts') sound?.playSfx('sparkle', 0.85);
      if (EXPR_VOICE[expr]) sound?.playVoice(EXPR_VOICE[expr]);
    };
  });
  document.querySelectorAll('[data-hand]').forEach((b) => { b.onclick = () => actions.setHandForm(b.dataset.hand); });
  document.querySelectorAll('[data-viseme]').forEach((b) => { b.onclick = () => actions.setMouthViseme(b.dataset.viseme); });
  document.querySelectorAll('[data-cam]').forEach((b) => { b.onclick = () => actions.setCameraPreset(b.dataset.cam); });

  if (btnTalkDemo) {
    btnTalkDemo.onclick = () => {
      if (lipSync.demoLoop) {
        lipSync.stopTalk();
        btnTalkDemo.classList.remove('active');
      } else {
        actions.setMouthViseme('auto');
        btnTalkDemo.classList.add('active');
        lipSync.startDemoTalk((item, dur) => {
          playground.showEmote(item.text, dur + 0.55);
          if (item.expr) actions.setExpression(item.expr, dur + 0.6);
        });
      }
    };
  }

  document.getElementById('btn-headpat').onclick = () => actions.triggerHeadpat();
  document.getElementById('btn-blink').onclick = () => { state.blinkProgress = 0; };

  btnPickup.onclick = () => {
    state.pickedUp = !state.pickedUp;
    btnPickup.classList.toggle('active', state.pickedUp);
    if (state.pickedUp) {
      if (isPlaygroundActive()) {
        state.dragWorldX = playground.x;
        state.dragWorldFootY = playground.footY + 0.25;
      } else {
        posXSpring.target = 0.0;
        posYSpring.target = 0.16;
      }
      actions.setExpression('surprised', 0);
      state.blushTarget = 0.75;
      tailL1.impulse(-0.35 * state.bounceScale);
      tailR1.impulse(0.35 * state.bounceScale);
      sound?.playSfx('pop', 0.9);
      sound?.playVoice('pickup');
    } else {
      posXSpring.target = 0.0;
      posYSpring.target = 0.0;
      squishSpring.impulse(2.2 * state.bounceScale);
      headSquishSpring.impulse(1.4 * state.bounceScale);
      actions.setExpression('happy', 1.2);
      rig.burstSparkles(rig.chibiRoot.position.x, -0.72);
      sound?.playSfx('land', 0.7);
    }
  };

  document.getElementById('btn-sparkles').onclick = () => {
    if (isPlaygroundActive()) playground.triggerJump(4.8);
    else posYSpring.impulse(3.0 * state.bounceScale);
    squishSpring.impulse(-1.2 * state.bounceScale);
    ahogeSpring.impulse(5.5 * state.bounceScale);
    eyeShineSpringY.impulse(-0.22 * state.bounceScale);
    actions.setExpression('starry', 1.8);
    rig.burstSparkles(rig.chibiRoot.position.x, rig.chibiRoot.position.y + 0.45 * state.chibiScale);
    sound?.playSfx('sparkle', 0.95);
    sound?.playVoice('starry_awe');
  };

  togMouse.onclick = () => {
    state.mouseTrackEnabled = !state.mouseTrackEnabled;
    togMouse.classList.toggle('active', state.mouseTrackEnabled);
    if (!state.mouseTrackEnabled) state.mouseRaw.set(0, 0);
  };
  togBlink.onclick = () => { state.autoBlinkEnabled = !state.autoBlinkEnabled; togBlink.classList.toggle('active', state.autoBlinkEnabled); };
  togBlush.onclick = () => { state.extraBlushEnabled = !state.extraBlushEnabled; togBlush.classList.toggle('active', state.extraBlushEnabled); };

  if (togVoice) {
    togVoice.onclick = () => {
      const next = !sound.voiceEnabled;
      sound.setVoiceEnabled(next);
      togVoice.classList.toggle('active', next);
      togVoice.textContent = next ? 'Voice ON' : 'Voice OFF';
      if (next) sound.playVoice('wave_hi', { force: true });
    };
  }
  if (togSfx) {
    togSfx.onclick = () => {
      const next = !sound.sfxEnabled;
      sound.setSfxEnabled(next);
      togSfx.classList.toggle('active', next);
      togSfx.textContent = next ? 'SFX ON' : 'SFX OFF';
      if (next) sound.playSfx('pop', 0.9);
    };
  }
  if (volSlider) {
    volSlider.addEventListener('input', (e) => {
      const pct = parseFloat(e.target.value);
      sound.setVolume(pct / 100);
      if (volValEl) volValEl.textContent = `${Math.round(pct)}%`;
    });
  }

  bounceSlider.addEventListener('input', (e) => {
    state.bounceScale = parseFloat(e.target.value) / 100;
    bounceValEl.textContent = `${Math.round(state.bounceScale * 100)}%`;
  });
  depthSlider.addEventListener('input', (e) => {
    state.parallaxScale = parseFloat(e.target.value) / 100;
    depthValEl.textContent = `${Math.round(state.parallaxScale * 100)}%`;
  });
  turnSlider.addEventListener('input', (e) => {
    if (state.activeMode === 'turn') actions.setMode('idle');
    state.manualTurnDeg = parseFloat(e.target.value);
    turnValEl.textContent = `${Math.round(state.manualTurnDeg)}°`;
  });
  eyeOpenSlider.addEventListener('input', (e) => {
    state.manualEyeOpen = parseFloat(e.target.value) / 100;
    eyeOpenValEl.textContent = `${Math.round(state.manualEyeOpen * 100)}%`;
  });

  function ensurePlaygroundView() {
    if (!state.playgroundWanted || camState.preset !== 'playground') {
      state.playgroundWanted = true;
      togPlayground.classList.add('active');
      togPlayground.textContent = 'Boxes ON';
      actions.setCameraPreset('playground');
    }
  }

  togPlayground.onclick = () => {
    state.playgroundWanted = !state.playgroundWanted;
    togPlayground.classList.toggle('active', state.playgroundWanted);
    togPlayground.textContent = state.playgroundWanted ? 'Boxes ON' : 'Boxes OFF';
    if (state.playgroundWanted && camState.preset !== 'playground') actions.setCameraPreset('playground');
    else playground.setEnabled(isPlaygroundActive());
  };
  togAI.onclick = () => {
    const next = !playground.autoExplore;
    playground.setAutoExplore(next);
    togAI.classList.toggle('active', next);
  };
  togHitboxes.onclick = () => {
    const next = !playground.showHitboxes;
    playground.setShowHitboxes(next);
    togHitboxes.classList.toggle('active', next);
  };

  document.getElementById('btn-jump-now').onclick = () => {
    if (isPlaygroundActive()) playground.triggerJump(4.7);
    else posYSpring.impulse(3.4 * state.bounceScale);
  };
  document.getElementById('btn-add-box').onclick = () => { ensurePlaygroundView(); playground.spawnBox('solid'); };
  document.getElementById('btn-add-text').onclick = () => { ensurePlaygroundView(); playground.spawnBox('text'); };
  document.getElementById('btn-reset-world').onclick = () => playground.resetLayout();
  document.getElementById('btn-reset').onclick = () => actions.resetAll();
}
