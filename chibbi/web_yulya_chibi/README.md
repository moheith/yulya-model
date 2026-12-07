# Chibi Yulya (Unit 7) — Live2D Full-Body Interactive Rig

Interactive 60 FPS Three.js / WebGL2 Live2D-style full-body chibi showcase featuring 14 anime expressions, 8 expressive hand forms, 6 vowel visemes (`A / I / U / E / O / M`) with video-matched talking head & eye choreography, a 48-angle (`7.5°`) zero-ghosting 360° turntable, 90° articulated side-sprint, elastic 360° body pulls, and a 2D physics playground.

## Quick Start

```bash
npm install
npm run dev     # http://127.0.0.1:5175/
npm run build   # production bundle -> dist/
```

## Modular Codebase Architecture

```text
src/
├── main.js                       # Clean entry point: mounts renderer, rig, controllers & 60 FPS loop
├── style.css                     # Studio Inspector UI & playground box styling
├── config/
│   ├── constants.js              # PX scale, canonical Z draw-order table, FEAT anchors, camera presets, 360° atlas config
│   └── expressions.js            # 14 anime expression presets & channel state factory
├── core/
│   ├── renderer.js               # WebGL2 sRGB renderer, camera framing, GPU info, contact shadow
│   ├── shaders.js                # Live2D 5-layer eye, face blush/puff/gloom, cascaded tails, 48-angle 360° atlas shaders
│   ├── springs.js                # Critically/under-damped Spring1D & Spring2D physics
│   └── math.js                   # Angle wrapping, smoothstep & walk-cycle gait helpers
├── rig/
│   ├── buildRig.js               # Assembles 15-layer bone hierarchy, eyes, mouths, hand forms, FX, 360° atlas & sprint rig
│   └── turnaround.js             # Single-frame 48-angle 360° turntable, 90° side-sprint & front rig handoff
├── animation/
│   ├── state.js                  # Centralized animation, spring, expression & interaction state
│   ├── lipsync.js                # A/I/U/E/O/M viseme engine, WebAudio FFT analyser, talking head/eye/wink motion
│   ├── poseController.js         # Pose state machine (dance, walk, sit, hop, wave, spin, shy, doze) & root grounding
│   ├── gestureController.js      # Hand-form choreography, tease/anger retaliation, headpat combos & limb stretch pulls
│   └── faceController.js         # Expression blending, eye gaze/blink/wink, talking mouth, comic FX & hair/tail kinematics
├── interaction/
│   ├── bodyPull.js               # 10 anatomy-locked 360° hitboxes & elastic rubber-band pull physics
│   ├── playground.js             # Draggable/editable platforms, swept AABB collision, fling physics & auto-explore AI
│   └── pointerController.js      # Canvas/window pointer handlers (pulls, pick-up, headpats, boops, box drag)
└── ui/
    ├── inspector.js              # Studio Inspector sidebar DOM bindings
    └── sdk.js                    # Public `window.yulya` companion SDK & `window.__chibiDebug` QA harness
```

## Public Companion SDK (`window.yulya`)

Control Yulya cleanly from DevTools, voice/LLM integrations, or external scripts:

```js
yulya.say('Hi there! Ready to hang out? ♪', { expr: 'relaxed' });
yulya.setExpression('starry', 2.0);
yulya.setHandForm('peace');          // 'auto' | 'open' | 'fist' | 'peace' | 'point' | 'flipoff' | 'catpaw' | 'thumbsup' | 'shy'
yulya.setMode('dance');              // 'idle' | 'wave' | 'walk' | 'turn' | 'hop' | 'dance' | 'shy' | 'doze' | 'sit'
yulya.setCamera('close');            // 'playground' | 'full' | 'close' | 'eyes'
yulya.setTurnDeg(90);                // -180 .. +180
yulya.connectAudioAnalyser(node);    // Real-time WebAudio / TTS / Mic FFT lip-sync
yulya.headpat();
yulya.jump();
yulya.reset();
yulya.getState();
```
