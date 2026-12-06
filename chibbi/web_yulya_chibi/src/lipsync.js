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

    // Smooth interpolated output weights & secondary jaw/head bounce channels
    this.weights = { a: 0, i: 0, u: 0, e: 0, o: 0, m: 0 };
    this.blend = 0;          // 0 = expression mouth active, 1 = lip-sync viseme active
    this.openness = 0;       // 0..1 smooth vertical mouth openness
    this.jawScaleY = 1.0;    // subtle vertical jaw bounce
    this.jawScaleX = 1.0;    // subtle width stretch on I / squash on U
    this.headNod = 0;        // subtle syllable head nod impulse
    this.browBounce = 0;     // subtle animated brow lift while speaking
    this.currentViseme = 'm';
  }

  /** Speak a text string with synchronized syllable visemes. */
  speakText(text, opts = {}) {
    const { rate = 1.05 } = opts;
    const tl = textToVisemeTimeline(text, rate);
    if (tl.length <= 1) return;
    this.timeline = tl;
    this.frameIdx = 0;
    this.frameElapsed = 0;
    this.totalElapsed = 0;
    this.totalDuration = tl.reduce((acc, f) => acc + f.dur, 0);
    this.active = true;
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
  }

  _triggerNextDemoLine() {
    const item = DEMO_LINES[this.demoIndex % DEMO_LINES.length];
    this.demoIndex += 1;
    this.speakText(item.text, { rate: 1.02 });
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

  /** Advance lip-sync state each frame; returns smooth viseme weights & secondary motion. */
  step(dt, snapInstant = false) {
    let targetV = null;
    let targetOpen = 0;
    let targetEmphasis = 0;
    let wantBlend = 0;

    // 1. Manual viseme inspector override takes top priority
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

    this.currentViseme = targetV || 'm';
    this.openness += (targetOpen - this.openness) * vLerp;

    // Subtle organic jaw stretch/squash per vowel (wider on I, narrower on U/O, vertical bounce on A/O)
    const goalScaleY = wantBlend > 0.5 ? (0.94 + this.openness * 0.13) : 1.0;
    const goalScaleX = wantBlend > 0.5
      ? (1.0 + this.weights.i * 0.06 - this.weights.u * 0.07 - this.weights.o * 0.03)
      : 1.0;
    this.jawScaleY += (goalScaleY - this.jawScaleY) * jLerp;
    this.jawScaleX += (goalScaleX - this.jawScaleX) * jLerp;

    const goalNod = wantBlend > 0.5 ? (targetEmphasis * 0.042) : 0.0;
    const goalBrow = wantBlend > 0.5 ? (targetEmphasis * 0.16) : 0.0;
    this.headNod += (goalNod - this.headNod) * (snapInstant ? 1.0 : (1.0 - Math.exp(-12.0 * dt)));
    this.browBounce += (goalBrow - this.browBounce) * (snapInstant ? 1.0 : (1.0 - Math.exp(-12.0 * dt)));

    return {
      blend: this.blend,
      weights: this.weights,
      openness: this.openness,
      jawScaleX: this.jawScaleX,
      jawScaleY: this.jawScaleY,
      headNod: this.headNod,
      browBounce: this.browBounce,
      currentViseme: this.currentViseme,
      isTalking: this.active || this.demoLoop || this.streamHoldTimer > 0,
    };
  }
}
