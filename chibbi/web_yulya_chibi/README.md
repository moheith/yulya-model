# Chibi Yulya (Unit 7) — Live2D Full-Body Interactive Rig

Interactive 60 FPS Three.js / WebGL2 Live2D-style full-body chibi showcase featuring 14 anime expressions, 8 expressive hand forms, 6 vowel visemes (`A / I / U / E / O / M`) with talking head & eye choreography, a 48-angle (`7.5°`) zero-ghosting 360° turntable, directional 90° side-profile walk/sprint/side-jump with blinking & expression overlays, organic idle life behaviors, 33 studio-mastered ElevenLabs v4 anime voice-reaction clips (26 groups) + 9 layered Web Audio foley SFX, elastic 360° body pulls, and a 2D physics playground.

## Quick Start

```bash
npm install
npm run dev     # http://127.0.0.1:5175/
npm run build   # production bundle -> dist/
```

## Modular Codebase Architecture

```text
src/
├── main.js                       # Entry point: mounts renderer, rig, controllers, audio & 60 FPS loop
├── style.css                     # Studio Inspector UI & playground box styling
├── config/
│   ├── constants.js              # PX scale, CAMERA_FOV, STAGE_LAYOUT, Z draw order, FEAT anchors, presets, atlas config
│   └── expressions.js            # 14 anime expression presets & channel state factory
├── core/
│   ├── renderer.js               # WebGL2 sRGB renderer, camera framing, GPU info, contact shadow
│   ├── shaders.js                # Cached-texture Live2D shaders (eyes, blush/gloom, tails, 360° atlas, side warp)
│   ├── springs.js                # Critically/under-damped Spring1D & Spring2D physics
│   └── math.js                   # Angle wrapping (`wrapDeg`/`wrapAngle`), `smoothstep01` & `classifyMotion`
├── rig/
│   ├── buildRig.js               # Assembles bone hierarchy, eyes, mouths, hand forms, FX, dust puffs, 360° & side rigs
│   └── turnaround.js             # 48-angle 360° turntable, directional 90° walk/sprint/side-jump & living side face
├── animation/
│   ├── state.js                  # Centralized animation, spring, expression, idle-life & interaction state
│   ├── idleLife.js               # Organic idle micro-behaviors (doubleBlink, lookAround, stretch, yawn)
│   ├── lipsync.js                # A/I/U/E/O/M viseme engine, WebAudio FFT analyser, talking head/eye/wink motion
│   ├── poseController.js         # Pose state machine (dance, walk, sit, hop, jump, wave, spin, shy, doze) & grounding
│   ├── gestureController.js      # Hand-form choreography, tease/anger retaliation, headpat combos & limb pulls
│   └── faceController.js         # Unified blink, expression blending, gaze, mouth, comic FX & hair/tail kinematics
├── audio/
│   └── soundEngine.js            # Priority monophonic Web Audio voice bus (33 clips / 26 groups) + 9 layered foley SFX
├── interaction/
│   ├── bodyPull.js               # Anatomy-locked 360° hitboxes & elastic rubber-band pull physics
│   ├── playground.js             # Draggable/editable platforms, swept AABB collision, fling physics & auto-explore AI
│   └── pointerController.js      # Canvas/window pointer handlers (pulls, pick-up, headpats, boops, box drag)
└── ui/
    ├── inspector.js              # Studio Inspector sidebar DOM bindings & audio controls
    └── sdk.js                    # Public `window.yulya` companion SDK & `window.__chibiDebug` QA harness
```

## Public Companion SDK (`window.yulya`)

```js
yulya.say('Hi there! Ready to hang out? ♪', { expr: 'relaxed' });
yulya.setExpression('starry', 2.0);
yulya.setHandForm('peace');               // 'auto' | 'open' | 'fist' | 'peace' | 'point' | 'flipoff' | 'catpaw' | 'thumbsup' | 'shy'
yulya.setMode('dance');                   // 'idle' | 'wave' | 'walk' | 'turn' | 'hop' | 'dance' | 'shy' | 'doze' | 'sit'
yulya.setCamera('close');                 // 'playground' | 'full' | 'close' | 'eyes'
yulya.setTurnDeg(90);                     // -180 .. +180
yulya.triggerIdleBehavior('stretch');     // 'doubleBlink' | 'lookAround' | 'stretch' | 'yawn' | 'stop'
yulya.playVoice('cheek_pull');            // Play any voice group or clip ID
yulya.playSfx('sparkle', 0.9);            // 'squish' | 'boing' | 'bounce' | 'sparkle' | 'whoosh' | 'land' | 'bonk' | 'step' | 'pop'
yulya.setSound({ voice: true, sfx: true, volume: 0.85 });
yulya.connectAudioAnalyser(node);         // Real-time WebAudio / TTS / Mic FFT lip-sync
yulya.headpat();
yulya.blink();
yulya.jump();
yulya.reset();
yulya.getState();
```
