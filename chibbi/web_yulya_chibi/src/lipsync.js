/**
 * Live2D Vowel Viseme & Future-Ready Talking Lip-Sync Engine for Chibi Yulya.
 *
 * Supports 6 canonical Live2D Cubism mouth visemes:
 *   - `a` (Ah) : wide joyful open mouth
 *   - `i` (Ee) : bright wide toothy smile-grin
 *   - `u` (Oo) : compact rounded pucker
 *   - `e` (Eh) : relaxed half-open conversational vowel
 *   - `o` (Oh) : tall rounded vowel
 *   - `m` (M)  : closed-lip bilabial closure / pause
 *
 * Three input paths (all produce smooth co-articulated weights & jaw/head bounce):
 *   1. `speakText(text, opts)`            — syllable-timed text-to-viseme engine
 *   2. `connectAudioAnalyser(analyser)`   — real-time WebAudio / TTS / Mic FFT lip-sync
 *   3. `setManualViseme(v)` / `setViseme` — direct inspector & external API override
 */

export const VISEMES = ['a', 'i', 'u', 'e', 'o', 'm'];

const DEMO_LINES = [
  { text: 'Hi there! Welcome to Unit 7 Playground~ ♪', expr: 'relaxed', winkAt: 0.65 },
  { text: 'Look how smoothly I can talk now! A-I-U-E-O~ ★', expr: 'starry', winkAt: -1 },
  { text: 'You can chat with me anytime, okay? Hehe~ ♪', expr: 'relaxed', winkAt: 0.72 },
  { text: 'Just promise not to pull my twin-tails too hard! 💢', expr: 'pouty', winkAt: -1 },
];

const VOWEL_OPENNESS = { a: 1.0, o: 0.84, e: 0.64, i: 0.46, u: 0.42, m: 0.0 };

/**
 * Convert arbitrary English / Romaji text into a timed list of viseme frames
 * with natural bilabial closures (`m/b/p`), vowel co-articulation, and punctuation pauses.
 */
export function textToVisemeTimeline(text, rate = 1.0) {
  const clean = String(text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}★♥♪♫~]+/gu, ' ')
    .toLowerCase();

  const frames = [];
  const stepScale = 1.0 / Math.max(0.5, Math.min(2.0, rate));
  let i = 0;

  const pushFrame = (v, dur, emphasis = 0.5) => {
    const prev = frames[frames.length - 1];
    if (prev && prev.v === v && v === 'm') {
      prev.dur = Math.min(0.32, prev.dur + dur * 0.6);
      return;
    }
    frames.push({ v, dur: dur * stepScale, emphasis });
  };

  while (i < clean.length) {
    const ch = clean[i];
    const two = clean.slice(i, i + 2);

    if (ch === ' ' || ch === '\t' || ch === '\n') {
      pushFrame('m', 0.055, 0.1);
      i += 1;
      continue;
    }
    if (ch === ',' || ch === ';' || ch === '-') {
      pushFrame('m', 0.125, 0.1);
      i += 1;
      continue;
    }
    if (ch === '.' || ch === '!' || ch === '?') {
      pushFrame('m', 0.18, ch === '!' ? 0.85 : 0.2);
      i += 1;
      continue;
    }

    // Digraph vowel mappings first for natural English + Japanese pronunciation
    if (two === 'ee' || two === 'ea' || two === 'ie') {
      pushFrame('i', 0.115, 0.72); i += 2; continue;
    }
    if (two === 'oo' || two === 'ou' || two === 'ew' || two === 'yu') {
      pushFrame('u', 0.120, 0.70); i += 2; continue;
    }
    if (two === 'oa' || two === 'ow' || two === 'aw' || two === 'oh') {
      pushFrame('o', 0.125, 0.82); i += 2; continue;
    }
    if (two === 'ai' || two === 'ay' || two === 'ey') {
      pushFrame('e', 0.095, 0.72);
      pushFrame('i', 0.065, 0.55);
      i += 2; continue;
    }
    if (two === 'ah' || two === 'ha' || two === 'wa' || two === 'ya') {
      pushFrame('a', 0.125, 0.90); i += 2; continue;
    }

    // Bilabial consonants close lips briefly before next syllable
    if (ch === 'm' || ch === 'b' || ch === 'p') {
      pushFrame('m', 0.058, 0.25); i += 1; continue;
    }

    // Single vowels
    if (ch === 'a') { pushFrame('a', 0.115, 0.88); i += 1; continue; }
    if (ch === 'i' || ch === 'y') { pushFrame('i', 0.100, 0.65); i += 1; continue; }
    if (ch === 'u' || ch === 'w') { pushFrame('u', 0.105, 0.62); i += 1; continue; }
    if (ch === 'e') { pushFrame('e', 0.105, 0.72); i += 1; continue; }
    if (ch === 'o') { pushFrame('o', 0.115, 0.82); i += 1; continue; }

    // Soft consonant transitions (s/t/n/k/l/r/d/g/h/f/v) insert brief half-closed motion if needed
    if (/[a-z]/.test(ch)) {
      const next = clean[i + 1] || '';
      if (!/[aeiouy]/.test(next) && frames.length > 0 && frames[frames.length - 1].v !== 'm') {
        pushFrame('e', 0.048, 0.32);
      }
    }
    i += 1;
  }

  // Always end cleanly on closed mouth
  pushFrame('m', 0.08, 0.0);
  return frames;
}

export class YulyaLipSync {
  constructor() {
    this.manualViseme = 'auto'; // 'auto' | 'a' | 'i' | 'u' | 'e' | 'o' | 'm'
    this.active = false;
    this.demoLoop = false;
    this.demoIndex = 0;
    this.demoPauseTimer = 0;
    this.onDemoLine = null;

    this.timeline = [];
    this.frameIdx = 0;
    this.frameElapsed = 0;
    this.totalElapsed = 0;
    this.totalDuration = 0;

    // External real-time WebAudio analyser (for future TTS / mic / Gemini Live audio!)
    this.analyser = null;
    this._fftBuf = null;
    this._timeBuf = null;

    // Direct real-time external override (e.g. phoneme stream from TTS API)
    this.streamViseme = null;
    this.streamOpenness = 0;
    this.streamHoldTimer = 0;

    // Smooth interpolated output weights & secondary jaw/head/eye performance channels
    this.weights = { a: 0, i: 0, u: 0, e: 0, o: 0, m: 0 };
    this.blend = 0;          // 0 = expression mouth active, 1 = lip-sync viseme active
    this.openness = 0;       // 0..1 smooth vertical mouth openness
    this.jawScaleY = 1.0;    // subtle vertical jaw bounce
    this.jawScaleX = 1.0;    // subtle width stretch on I / squash on U
    this.headNod = 0;        // subtle syllable head nod impulse
    this.browBounce = 0;     // subtle animated brow lift while speaking
    this.currentViseme = 'm';

    // Expressive talking head & eye choreography (modeled after preview_talking_mouth.mp4)
    this.talkPresence = 0;     // 0..1 smooth active speech envelope (0 on static manual visemes)
    this.talkPhase = 0;        // continuous conversational rhythm phase
    this.clauseIdx = 0;        // phrase counter for alternating natural head tilts
    this.clauseSign = 1;       // +1 / -1 side of current clause head tilt
    this.sinceClauseFlip = 0;
    this.sinceLastBlink = 1.4;
    this.sinceLastWink = 3.0;
    this.winkTimer = 0;
    this.winkDuration = 0.44;
    this.winkScheduledAt = -1;
    this.winkFiredThisLine = false;
    this.glanceTimer = 0;
    this.glanceSign = 1;
    this.glanceTargetX = 0;
    this.glanceTargetY = 0;
    this.prevViseme = 'm';
    this.emphasisSmooth = 0;

    this.talkHeadTilt = 0;     // smooth clause-paced left/right head tilt (rad)
    this.talkHeadYaw = 0;      // subtle 2.5D conversational head turn
    this.talkHeadPitch = 0;    // vertical syllable pitch lift / pause nod
    this.talkBodySway = 0;     // gentle torso/shoulder conversational sway
    this.talkGazeX = 0;        // expressive conversational eye gaze X
    this.talkGazeY = 0;        // expressive conversational eye gaze Y
    this.talkEyeSoft = 0;      // warm smiling eyelid softness on pauses (0..0.14)
    this.talkWinkL = 0;        // playful mid-speech wink on viewer's left eye (0..1)
  }

  /** Speak a text string with synchronized syllable visemes + expressive head/eye timing. */
  speakText(text, opts = {}) {
    const { rate = 1.05, winkAt = null } = opts;
    const tl = textToVisemeTimeline(text, rate);
    if (tl.length <= 1) return;
    this.timeline = tl;
    this.frameIdx = 0;
    this.frameElapsed = 0;
    this.totalElapsed = 0;
    this.totalDuration = tl.reduce((acc, f) => acc + f.dur, 0);
    this.active = true;

    // Start each new utterance with a fresh, lively conversational head-tilt alternation
    this.clauseIdx += 1;
    this.clauseSign = (this.clauseIdx % 2 === 0) ? 1 : -1;
    this.sinceClauseFlip = 0;
    this.winkFiredThisLine = false;

    const raw = String(text || '');
    const isAngryText = /💢|stop|baka|hands off|excuse me/i.test(raw);
    const isPlayfulText = /[♪★♥~]|hehe|hi there|welcome|chat|okay|peace/i.test(raw);
    if (typeof winkAt === 'number') {
      this.winkScheduledAt = winkAt > 0 ? winkAt * this.totalDuration : -1;
    } else if (!isAngryText && isPlayfulText && this.totalDuration >= 1.35 && this.sinceLastWink >= 2.6) {
      this.winkScheduledAt = this.totalDuration * 0.66;
    } else {
      this.winkScheduledAt = -1;
    }
  }

  /** Connect a WebAudio AnalyserNode for real-time audio/TTS/microphone lip-sync. */
  connectAudioAnalyser(analyserNode) {
    this.analyser = analyserNode || null;
    if (analyserNode) {
      this._fftBuf = new Uint8Array(analyserNode.frequencyBinCount);
      this._timeBuf = new Uint8Array(analyserNode.fftSize);
    } else {
      this._fftBuf = null;
      this._timeBuf = null;
    }
  }

  /** Push a single real-time viseme from an external TTS/Live-Audio stream. */
  setViseme(viseme, openness = 1.0, holdSec = 0.16) {
    if (!VISEMES.includes(viseme)) return;
    this.streamViseme = viseme;
    this.streamOpenness = Math.max(0, Math.min(1, openness));
    this.streamHoldTimer = holdSec;
  }

  /** Inspector manual viseme lock (`'auto'` restores normal expression & talking). */
  setManualViseme(v) {
    if (v !== 'auto' && !VISEMES.includes(v)) return;
    this.manualViseme = v;
    if (v !== 'auto') {
      this.stopTalk();
    }
  }

  /** Start looping lively demo chatter (with optional callback for UI speech bubble & expressions). */
  startDemoTalk(onLine = null) {
    this.manualViseme = 'auto';
    this.demoLoop = true;
    this.demoIndex = 0;
    this.demoPauseTimer = 0;
    this.onDemoLine = onLine;
    this._triggerNextDemoLine();
  }

  stopTalk() {
    this.demoLoop = false;
    this.active = false;
    this.timeline = [];
    this.frameIdx = 0;
    this.frameElapsed = 0;
    this.streamHoldTimer = 0;
    this.streamViseme = null;
    this.winkTimer = 0;
    this.winkScheduledAt = -1;
    this.glanceTimer = 0;
  }

  _triggerNextDemoLine() {
    const item = DEMO_LINES[this.demoIndex % DEMO_LINES.length];
    this.demoIndex += 1;
    this.speakText(item.text, { rate: 1.02, winkAt: item.winkAt });
    if (this.onDemoLine) {
      this.onDemoLine(item, this.totalDuration);
    }
  }

  /** Estimate A/I/U/E/O/M from live WebAudio FFT energy + spectral centroid. */
  _sampleAudioViseme() {
    if (!this.analyser || !this._fftBuf || !this._timeBuf) return null;
    this.analyser.getByteTimeDomainData(this._timeBuf);
    let sumSq = 0;
    for (let i = 0; i < this._timeBuf.length; i += 1) {
      const n = (this._timeBuf[i] - 128) / 128;
      sumSq += n * n;
    }
    const rms = Math.sqrt(sumSq / this._timeBuf.length);
    if (rms < 0.022) return { v: 'm', open: 0, emphasis: 0 };

    this.analyser.getByteFrequencyData(this._fftBuf);
    const n = this._fftBuf.length;
    let low = 0, mid = 0, high = 0;
    const b1 = Math.max(2, Math.floor(n * 0.08));
    const b2 = Math.max(b1 + 2, Math.floor(n * 0.28));
    const b3 = Math.max(b2 + 2, Math.floor(n * 0.60));
    for (let i = 1; i < b1; i += 1) low += this._fftBuf[i];
    for (let i = b1; i < b2; i += 1) mid += this._fftBuf[i];
    for (let i = b2; i < b3; i += 1) high += this._fftBuf[i];
    low /= Math.max(1, b1 - 1);
    mid /= Math.max(1, b2 - b1);
    high /= Math.max(1, b3 - b2);

    const open = Math.min(1.0, (rms - 0.02) * 5.2);
    let v = 'e';
    if (open > 0.72 && mid >= high) v = 'a';
    else if (high > mid * 0.85 && high > low * 0.65) v = 'i';
    else if (low > mid * 1.25 && open < 0.55) v = 'u';
    else if (low > mid * 0.95 && open >= 0.55) v = 'o';
    return { v, open, emphasis: open };
  }

  /** Advance lip-sync state each frame; returns smooth viseme weights & expressive head/eye motion. */
  step(dt, snapInstant = false) {
    let targetV = null;
    let targetOpen = 0;
    let targetEmphasis = 0;
    let wantBlend = 0;
    let audioSpeaking = false;

    // 1. Manual viseme inspector override takes top priority (static mouth preview: no talking head motion)
    if (this.manualViseme !== 'auto') {
      targetV = this.manualViseme;
      targetOpen = VOWEL_OPENNESS[targetV];
      targetEmphasis = 0;
      wantBlend = 1.0;
    } else if (this.streamHoldTimer > 0 && this.streamViseme) {
      // 2. Direct real-time phoneme stream
      this.streamHoldTimer = Math.max(0, this.streamHoldTimer - dt);
      targetV = this.streamViseme;
      targetOpen = this.streamOpenness;
      targetEmphasis = this.streamOpenness * 0.7;
      wantBlend = 1.0;
    } else if (this.analyser) {
      // 3. Real-time WebAudio analyser stream
      const audioRes = this._sampleAudioViseme();
      if (audioRes && audioRes.open > 0.02) {
        targetV = audioRes.v;
        targetOpen = audioRes.open;
        targetEmphasis = audioRes.emphasis;
        wantBlend = 1.0;
        audioSpeaking = true;
      }
    }

    // 4. Text-to-viseme syllable timeline (or looping demo chatter)
    if (wantBlend < 0.5 && this.manualViseme === 'auto') {
      if (this.active && this.timeline.length > 0) {
        this.frameElapsed += dt;
        this.totalElapsed += dt;
        while (this.frameIdx < this.timeline.length && this.frameElapsed >= this.timeline[this.frameIdx].dur) {
          this.frameElapsed -= this.timeline[this.frameIdx].dur;
          this.frameIdx += 1;
        }
        if (this.frameIdx >= this.timeline.length) {
          this.active = false;
          if (this.demoLoop) {
            this.demoPauseTimer = 0.75;
          }
        } else {
          const f = this.timeline[this.frameIdx];
          const frac = Math.min(1, this.frameElapsed / Math.max(0.01, f.dur));
          // Smooth bell curve inside each syllable so jaw opens & cushions organically
          const syllEnv = f.v === 'm' ? 0.0 : (0.72 + 0.28 * Math.sin(frac * Math.PI));
          targetV = f.v;
          targetOpen = VOWEL_OPENNESS[f.v] * syllEnv;
          targetEmphasis = f.emphasis * Math.sin(frac * Math.PI);
          wantBlend = 1.0;
        }
      } else if (this.demoLoop) {
        this.demoPauseTimer -= dt;
        if (this.demoPauseTimer <= 0) {
          this._triggerNextDemoLine();
        }
      }
    }

    const isActivelySpeaking = this.manualViseme === 'auto'
      && (this.active || this.streamHoldTimer > 0 || audioSpeaking);
    const isDemoBetweenLines = this.manualViseme === 'auto' && this.demoLoop && !this.active;

    // Smooth co-articulated exponential interpolation (snappy enough for fast speech, zero hard pop!)
    const vLerp = snapInstant ? 1.0 : (1.0 - Math.exp(-26.0 * dt));
    const bLerp = snapInstant ? 1.0 : (1.0 - Math.exp(-18.0 * dt));
    const jLerp = snapInstant ? 1.0 : (1.0 - Math.exp(-16.0 * dt));

    this.blend += (wantBlend - this.blend) * bLerp;
    if (this.blend < 0.004 && wantBlend === 0) this.blend = 0;

    for (const v of VISEMES) {
      const goal = (targetV === v) ? 1.0 : 0.0;
      this.weights[v] += (goal - this.weights[v]) * vLerp;
    }

    const curV = targetV || 'm';
    const prevV = this.prevViseme;
    this.prevViseme = curV;
    this.currentViseme = curV;
    this.openness += (targetOpen - this.openness) * vLerp;

    // Subtle organic jaw stretch/squash per vowel (wider on I, narrower on U/O, vertical bounce on A/O)
    const goalScaleY = wantBlend > 0.5 ? (0.94 + this.openness * 0.13) : 1.0;
    const goalScaleX = wantBlend > 0.5
      ? (1.0 + this.weights.i * 0.06 - this.weights.u * 0.07 - this.weights.o * 0.03)
      : 1.0;
    this.jawScaleY += (goalScaleY - this.jawScaleY) * jLerp;
    this.jawScaleX += (goalScaleX - this.jawScaleX) * jLerp;

    const goalNod = isActivelySpeaking ? (targetEmphasis * 0.042) : 0.0;
    const goalBrow = isActivelySpeaking ? (0.06 + targetEmphasis * 0.22) : 0.0;
    this.headNod += (goalNod - this.headNod) * (snapInstant ? 1.0 : (1.0 - Math.exp(-12.0 * dt)));
    this.browBounce += (goalBrow - this.browBounce) * (snapInstant ? 1.0 : (1.0 - Math.exp(-11.0 * dt)));

    // -------------------------------------------------------------------------
    // Expressive Talking Head & Eye Motion (matched to preview_talking_mouth.mp4)
    // -------------------------------------------------------------------------
    const presenceGoal = isActivelySpeaking ? 1.0 : (isDemoBetweenLines ? 0.30 : 0.0);
    const pRate = presenceGoal > this.talkPresence ? 8.0 : 3.8;
    this.talkPresence += (presenceGoal - this.talkPresence) * (snapInstant ? 1.0 : (1.0 - Math.exp(-pRate * dt)));
    if (this.talkPresence < 0.003 && presenceGoal === 0) this.talkPresence = 0;

    this.sinceClauseFlip += dt;
    this.sinceLastBlink += dt;
    this.sinceLastWink += dt;
    if (isActivelySpeaking) {
      this.talkPhase += dt;
    }

    const emphLerp = snapInstant ? 1.0 : (1.0 - Math.exp(-10.0 * dt));
    this.emphasisSmooth += ((isActivelySpeaking ? targetEmphasis : 0.0) - this.emphasisSmooth) * emphLerp;

    let talkBlinkPulse = false;
    let talkShinePulse = false;

    if (isActivelySpeaking) {
      // Detect natural phrase/word pauses (open vowel -> closed 'm') for clause head-tilt flips, blinks & glances
      const hitPause = (curV === 'm' && prevV !== 'm');
      if (hitPause && this.sinceClauseFlip >= 0.62) {
        this.clauseIdx += 1;
        this.clauseSign = (this.clauseIdx % 2 === 0) ? 1 : -1;
        this.sinceClauseFlip = 0;

        // Subtle conversational micro-glance alternating left & right on phrase breaks (like t=1.38s, 4.46s, 7.58s)
        if (this.clauseIdx % 2 === 1 || this.clauseIdx % 3 === 0) {
          if (this.glanceTimer <= 0) {
            this.glanceSign = -this.glanceSign;
            this.glanceTimer = 0.58;
            this.glanceTargetX = this.glanceSign * (0.22 + 0.08 * Math.abs(Math.sin(this.clauseIdx * 1.7)));
            this.glanceTargetY = (this.clauseIdx % 3 === 0) ? -0.08 : 0.12;
          }
        }
        // Natural phrase-boundary blink
        if (this.sinceLastBlink >= 1.85 && this.winkTimer <= 0) {
          talkBlinkPulse = true;
          this.sinceLastBlink = 0;
        }
      } else if (this.sinceClauseFlip >= 1.35) {
        // Gentle head-tilt shift during long continuous phrases / audio streams
        this.clauseIdx += 1;
        this.clauseSign = (this.clauseIdx % 2 === 0) ? 1 : -1;
        this.sinceClauseFlip = 0;
      }

      // Bright eye-shine sparkle impulse when opening into accented open vowels (A / O / I)
      if ((curV === 'a' || curV === 'o' || curV === 'i') && prevV === 'm' && targetEmphasis > 0.62) {
        talkShinePulse = true;
      }

      // Scheduled playful mid-speech wink (viewer's left eye, matching t=6.21s in preview_talking_mouth.mp4!)
      if (!this.winkFiredThisLine && this.winkScheduledAt > 0 && this.totalElapsed >= this.winkScheduledAt) {
        this.winkFiredThisLine = true;
        this.winkTimer = this.winkDuration;
        this.sinceLastWink = 0;
        this.sinceLastBlink = 0;
      }
    }

    if (this.glanceTimer > 0) {
      this.glanceTimer = Math.max(0, this.glanceTimer - dt);
    }

    // Playful speech wink trapezoid (fast crisp close -> clean ~0.22s curved-wink hold -> bright reopen, matching t=6.21s!)
    let winkGoal = 0;
    if (this.winkTimer > 0) {
      this.winkTimer = Math.max(0, this.winkTimer - dt);
      const u = 1.0 - (this.winkTimer / Math.max(0.05, this.winkDuration));
      if (u < 0.22) winkGoal = u / 0.22;
      else if (u < 0.72) winkGoal = 1.0;
      else winkGoal = Math.max(0, (1.0 - u) / 0.28);
    }
    this.talkWinkL += (winkGoal - this.talkWinkL) * (snapInstant ? 1.0 : (1.0 - Math.exp(-32.0 * dt)));

    const tp = this.talkPresence;
    const ph = this.talkPhase;
    // Clause-paced smooth head tilt left/right (~±0.085–0.115 rad) + gentle conversational weave
    const tiltGoal = tp * (
      this.clauseSign * (0.072 + 0.032 * this.emphasisSmooth)
      + Math.sin(ph * 1.75) * 0.026
      + this.talkWinkL * 0.042
    );
    // Subtle 2.5D head yaw complementing the tilt
    const yawGoal = tp * (
      -this.clauseSign * (0.14 + 0.05 * this.emphasisSmooth)
      + Math.sin(ph * 1.25) * 0.10
    );
    // Vertical pitch: warm upward lift on open accented vowels, gentle nod dip on closed pauses ('m')
    const pitchGoal = tp * (
      (curV === 'm' ? -0.075 : (0.065 + this.openness * 0.095 + this.emphasisSmooth * 0.065))
      + Math.sin(ph * 2.9) * 0.042
      - this.talkWinkL * 0.04
    );
    // Soft torso/shoulder sway so bangs, ahoge & twin-tails follow through organically
    const swayGoal = tp * (
      this.clauseSign * 0.078
      + Math.sin(ph * 1.25 - 0.55) * 0.048
    );

    // Expressive eye gaze: natural micro-glances on phrase transitions + counter-track head yaw to keep warm viewer eye contact!
    const glanceWeight = this.glanceTimer > 0 ? Math.sin(Math.min(1, this.glanceTimer / 0.56) * Math.PI) : 0;
    const gazeXGoal = tp * (
      this.glanceTargetX * glanceWeight
      - yawGoal * 0.36
      + Math.sin(ph * 1.9 + 0.7) * 0.045
    );
    const gazeYGoal = tp * (
      this.glanceTargetY * glanceWeight
      + (curV === 'm' ? -0.045 : 0.038 * this.emphasisSmooth)
      + Math.cos(ph * 2.3) * 0.032
    );

    // Warm smiling eyelid softness on closed-lip pauses & phrase closes (like t=3.46s, 3.79s, 5.88s)
    const eyeSoftGoal = tp * (
      curV === 'm'
        ? 0.13
        : (curV === 'i' ? 0.075 : (0.025 * (1.0 - this.openness)))
    );

    const headLerp = snapInstant ? 1.0 : (1.0 - Math.exp(-5.4 * dt));
    const pitchLerp = snapInstant ? 1.0 : (1.0 - Math.exp(-9.5 * dt));
    const swayLerp = snapInstant ? 1.0 : (1.0 - Math.exp(-4.2 * dt));
    const gazeLerp = snapInstant ? 1.0 : (1.0 - Math.exp(-8.5 * dt));
    const softLerp = snapInstant ? 1.0 : (1.0 - Math.exp(-9.0 * dt));

    this.talkHeadTilt  += (tiltGoal - this.talkHeadTilt) * headLerp;
    this.talkHeadYaw   += (yawGoal - this.talkHeadYaw) * headLerp;
    this.talkHeadPitch += (pitchGoal - this.talkHeadPitch) * pitchLerp;
    this.talkBodySway  += (swayGoal - this.talkBodySway) * swayLerp;
    this.talkGazeX     += (gazeXGoal - this.talkGazeX) * gazeLerp;
    this.talkGazeY     += (gazeYGoal - this.talkGazeY) * gazeLerp;
    this.talkEyeSoft   += (eyeSoftGoal - this.talkEyeSoft) * softLerp;

    return {
      blend: this.blend,
      weights: this.weights,
      openness: this.openness,
      jawScaleX: this.jawScaleX,
      jawScaleY: this.jawScaleY,
      headNod: this.headNod,
      browBounce: this.browBounce,
      talkPresence: this.talkPresence,
      talkHeadTilt: this.talkHeadTilt,
      talkHeadYaw: this.talkHeadYaw,
      talkHeadPitch: this.talkHeadPitch,
      talkBodySway: this.talkBodySway,
      talkGazeX: this.talkGazeX,
      talkGazeY: this.talkGazeY,
      talkEyeSoft: this.talkEyeSoft,
      talkWinkL: this.talkWinkL,
      talkBlinkPulse,
      talkShinePulse,
      currentViseme: this.currentViseme,
      isTalking: isActivelySpeaking || isDemoBetweenLines,
    };
  }
}
