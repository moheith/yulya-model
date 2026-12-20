/**
 * Studio Web Audio Voice-Reaction & Tactile Anime Foley Engine for Chibi Yulya.
 *
 * - Plays 33 studio-mastered ElevenLabs v4 anime chibi vocal barks (`public/audio/voice/*.mp3`)
 *   with a monophonic priority voice bus (zero overlapping voices, anti-click fades,
 *   per-group cooldowns, no-immediate-repeat variation, subtle ±2% organic pitch jitter).
 * - Exposes a live Web Audio `AnalyserNode` on the voice bus so `lipSync` can sync
 *   her Live2D mouth visemes directly to the real audio energy of every squeak,
 *   giggle, sigh, and sassy comeback!
 * - Synthesizes crisp, zero-latency pastel anime cartoon foley SFX (`squish`, `boing`,
 *   `bounce`, `sparkle`, `whoosh`, `land`, `bonk`, `step`, `pop`) on a separate bus.
 */

const VOICE_GROUPS = {
  cheek_pull:     { priority: 3, cooldown: 0.42, gain: 1.00, clips: ['cheek_pull_1', 'cheek_pull_2', 'cheek_pull_3'] },
  arm_pull:       { priority: 3, cooldown: 0.42, gain: 0.98, clips: ['arm_pull'] },
  leg_pull:       { priority: 3, cooldown: 0.42, gain: 1.00, clips: ['leg_pull_1', 'leg_pull_2'] },
  tail_pull:      { priority: 3, cooldown: 0.45, gain: 1.00, clips: ['tail_pull'] },
  ahoge_pull:     { priority: 3, cooldown: 0.45, gain: 1.00, clips: ['ahoge_pull'] },
  tease_warn:     { priority: 3, cooldown: 0.35, gain: 1.02, clips: ['tease_warn'] },
  flipoff:        { priority: 4, cooldown: 0.30, gain: 1.06, clips: ['flipoff_1', 'flipoff_2'] },
  double_flipoff: { priority: 4, cooldown: 0.30, gain: 1.08, clips: ['double_flipoff'] },
  headpat:        { priority: 3, cooldown: 0.35, gain: 0.94, clips: ['headpat_1'] },
  headpat_love:   { priority: 3, cooldown: 0.40, gain: 0.98, clips: ['headpat_love'] },
  pickup:         { priority: 3, cooldown: 0.45, gain: 0.98, clips: ['pickup'] },
  fling:          { priority: 3, cooldown: 0.45, gain: 1.02, clips: ['fling'] },
  bonk:           { priority: 3, cooldown: 0.40, gain: 1.00, clips: ['bonk'] },
  jump_hop:       { priority: 2, cooldown: 0.95, gain: 0.90, clips: ['jump_hop_1', 'jump_hop_2'] },
  bounce_boing:   { priority: 4, cooldown: 0.45, gain: 1.04, clips: ['bounce_boing'] },
  sit_comfy:      { priority: 2, cooldown: 0.85, gain: 0.90, clips: ['sit_comfy'] },
  stretch_ah:     { priority: 1, cooldown: 2.00, gain: 0.86, clips: ['stretch_ah'] },
  yawn_sleepy:    { priority: 1, cooldown: 2.00, gain: 0.84, clips: ['yawn_sleepy'] },
  wave_hi:        { priority: 2, cooldown: 0.65, gain: 0.98, clips: ['wave_hi'] },
  dance_yay:      { priority: 2, cooldown: 0.85, gain: 0.98, clips: ['dance_yay'] },
  starry_awe:     { priority: 2, cooldown: 0.55, gain: 0.98, clips: ['starry_awe_1', 'starry_awe_2'] },
  dizzy_spin:     { priority: 2, cooldown: 0.70, gain: 0.96, clips: ['dizzy_spin'] },
  smug_nya:       { priority: 2, cooldown: 0.45, gain: 0.95, clips: ['smug_nya'] },
  shy_fidget:     { priority: 2, cooldown: 0.65, gain: 0.88, clips: ['shy_fidget'] },
  teary_whimper:  { priority: 2, cooldown: 0.65, gain: 0.92, clips: ['teary_whimper'] },
  pout_hmph:      { priority: 2, cooldown: 0.45, gain: 0.98, clips: ['pout_hmph_1', 'pout_hmph_2'] },
};

const ALL_CLIP_IDS = [...new Set(Object.values(VOICE_GROUPS).flatMap((g) => g.clips))];

export class YulyaSoundEngine {
  constructor({ onAnalyserReady } = {}) {
    this.ctx = null;
    this.masterGain = null;
    this.voiceGain = null;
    this.sfxGain = null;
    this.voiceAnalyser = null;
    this.onAnalyserReady = onAnalyserReady || null;

    this.voiceEnabled = true;
    this.sfxEnabled = true;
    this.volume = 0.85;

    this.buffers = new Map();
    this.loadingPromises = new Map();
    this.preloaded = false;

    // Monophonic voice bus state
    this.activeVoice = null; // { src, gain, priority, clipId, endedAt }
    this._voiceReqId = 0;    // guards async fetches from stomping a newer clip
    this.lastGroupTime = new Map();
    this.lastClipByGroup = new Map();
    this.lastClipPlayed = null;
    this.playCount = 0;

    // Shared noise buffer for airy whoosh & dust puffs
    this._noiseBuf = null;
  }

  /** Lazily create & unlock Web AudioContext on first user gesture (zero autoplay errors). */
  ensureUnlocked() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = this.voiceEnabled ? 1.0 : 0.0;

      this.voiceAnalyser = this.ctx.createAnalyser();
      this.voiceAnalyser.fftSize = 256;
      this.voiceAnalyser.smoothingTimeConstant = 0.52;

      this.voiceGain.connect(this.voiceAnalyser);
      this.voiceAnalyser.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? 0.58 : 0.0;
      this.sfxGain.connect(this.masterGain);

      this._buildNoiseBuffer();
      if (this.onAnalyserReady) this.onAnalyserReady(this.voiceAnalyser);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.preloaded) {
      this.preloaded = true;
      this._preloadAllInBackground();
    }
    return true;
  }

  _buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.45);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuf = buf;
  }

  _preloadAllInBackground() {
    // Load signature pulls/headpat/flipoff first, then remaining clips lazily
    const priorityOrder = [
      'cheek_pull_1', 'cheek_pull_2', 'cheek_pull_3', 'leg_pull_1', 'tail_pull', 'headpat_1',
      'flipoff_1', 'flipoff_2', 'double_flipoff', 'starry_awe_1', 'dizzy_spin', 'pickup', 'fling', 'jump_hop_1',
      ...ALL_CLIP_IDS,
    ];
    const seen = new Set();
    for (const cid of priorityOrder) {
      if (seen.has(cid)) continue;
      seen.add(cid);
      this._loadClip(cid);
    }
  }

  _loadClip(clipId) {
    if (this.buffers.has(clipId)) return Promise.resolve(this.buffers.get(clipId));
    if (this.loadingPromises.has(clipId)) return this.loadingPromises.get(clipId);

    const p = fetch(`/audio/voice/${clipId}.mp3`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((ab) => {
        if (!this.ctx) return null;
        return this.ctx.decodeAudioData(ab);
      })
      .then((decoded) => {
        if (decoded) this.buffers.set(clipId, decoded);
        this.loadingPromises.delete(clipId);
        return decoded;
      })
      .catch(() => {
        this.loadingPromises.delete(clipId);
        return null;
      });

    this.loadingPromises.set(clipId, p);
    return p;
  }

  setVoiceEnabled(on) {
    this.voiceEnabled = !!on;
    if (this.voiceGain && this.ctx) {
      this.voiceGain.gain.setTargetAtTime(this.voiceEnabled ? 1.0 : 0.0, this.ctx.currentTime, 0.02);
    }
    if (!this.voiceEnabled) this.stopVoice();
  }

  setSfxEnabled(on) {
    this.sfxEnabled = !!on;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxEnabled ? 0.58 : 0.0, this.ctx.currentTime, 0.02);
    }
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  stopVoice() {
    if (!this.activeVoice || !this.ctx) return;
    const { src, gain } = this.activeVoice;
    const now = this.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.035);
      src.stop(now + 0.045);
    } catch (_) { /* already ended */ }
    this.activeVoice = null;
  }

  /**
   * Play an expressive anime chibi voice reaction from `VOICE_GROUPS` (or a direct clip ID).
   * Respects priority, cooldowns, and monophonic smooth handoff so Yulya never talks over herself.
   */
  playVoice(groupOrClip, { force = false, gainScale = 1.0 } = {}) {
    if (!this.voiceEnabled || this.volume <= 0.001) return null;
    if (!this.ensureUnlocked() || !this.ctx) return null;

    const grp = VOICE_GROUPS[groupOrClip];
    let clipId = null;
    let priority = 3;
    let cooldown = 0.35;
    let baseGain = 1.0;

    if (grp) {
      priority = grp.priority;
      cooldown = grp.cooldown;
      baseGain = grp.gain;
      const nowMs = performance.now();
      const prevMs = this.lastGroupTime.get(groupOrClip) || 0;
      if (!force && (nowMs - prevMs) < cooldown * 1000) return null;

      // Avoid playing the exact same variation twice in a row when 2+ clips exist
      const lastClip = this.lastClipByGroup.get(groupOrClip);
      const pool = grp.clips.length > 1 ? grp.clips.filter((c) => c !== lastClip) : grp.clips;
      clipId = pool[Math.floor(Math.random() * pool.length)] || grp.clips[0];
      this.lastGroupTime.set(groupOrClip, nowMs);
      this.lastClipByGroup.set(groupOrClip, clipId);
    } else if (ALL_CLIP_IDS.includes(groupOrClip)) {
      clipId = groupOrClip;
    } else {
      return null;
    }

    // Do not interrupt a higher-priority active clip unless forced
    if (!force && this.activeVoice && this.ctx.currentTime < this.activeVoice.endedAt) {
      if (priority < this.activeVoice.priority) return null;
    }

    const reqId = ++this._voiceReqId;
    const startPlayback = (buffer) => {
      if (reqId !== this._voiceReqId || !buffer || !this.ctx || !this.voiceEnabled) return;
      this.stopVoice();

      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      // Subtle ±2% organic pitch variation so repeated reactions feel alive
      src.playbackRate.value = 0.985 + Math.random() * 0.032;

      const g = this.ctx.createGain();
      const targetG = Math.min(1.25, baseGain * gainScale);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(targetG, now + 0.012);

      src.connect(g);
      g.connect(this.voiceGain);

      const dur = buffer.duration / src.playbackRate.value;
      const rec = { src, gain: g, priority, clipId, endedAt: now + dur };
      this.activeVoice = rec;
      this.lastClipPlayed = clipId;
      this.playCount += 1;

      src.onended = () => {
        if (this.activeVoice === rec) this.activeVoice = null;
      };
      src.start(now);
    };

    const cached = this.buffers.get(clipId);
    if (cached) {
      startPlayback(cached);
    } else {
      this._loadClip(clipId).then((buf) => startPlayback(buf));
    }
    return clipId;
  }

  /** Helper to fire a crisp frequency-swept tone with attack/decay envelope on the SFX bus. */
  _tone(type, f0, ramps, peak, dur, t0 = null) {
    const ctx = this.ctx;
    const start = t0 === null ? ctx.currentTime : t0;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, start);
    for (const [freq, dt] of ramps) osc.frequency.exponentialRampToValueAtTime(freq, start + dt);
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(peak, start + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(start);
    osc.stop(start + dur + 0.01);
    return osc;
  }

  /** Filtered short noise burst helper for airy whooshes, pillowy dust puffs & boot taps. */
  _noiseBurst(filterType, f0, f1, q, peak, dur, t0 = null) {
    if (!this._noiseBuf) return;
    const ctx = this.ctx;
    const start = t0 === null ? ctx.currentTime : t0;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.Q.value = q;
    filt.frequency.setValueAtTime(f0, start);
    if (f1 !== f0) filt.frequency.exponentialRampToValueAtTime(f1, start + dur * 0.65);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(peak, start + Math.min(0.02, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.sfxGain);
    src.start(start);
    src.stop(start + dur + 0.01);
  }

  /**
   * Synthesize crisp, zero-latency pastel anime cartoon foley SFX on the SFX bus.
   * Kinds: `squish` | `boing` | `bounce` | `sparkle` | `whoosh` | `land` | `bonk` | `step` | `pop`
   */
  playSfx(kind, intensity = 1.0) {
    if (!this.sfxEnabled || this.volume <= 0.001) return;
    if (!this.ensureUnlocked() || !this.ctx || this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const amp = Math.max(0.2, Math.min(1.4, intensity));

    if (kind === 'squish') {
      // Plush mochi squeeze: warm fundamental + gentle 2nd-harmonic shimmer
      this._tone('sine', 235, [[470, 0.075], [315, 0.135]], 0.22 * amp, 0.145);
      this._tone('triangle', 470, [[640, 0.06], [420, 0.11]], 0.065 * amp, 0.115);
    } else if (kind === 'boing') {
      const osc = this._tone('triangle', 230, [[560, 0.07], [360, 0.24]], 0.22 * amp, 0.26);
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 34;
      lfoG.gain.value = 38;
      lfo.connect(lfoG);
      lfoG.connect(osc.frequency);
      lfo.start(now);
      lfo.stop(now + 0.27);
    } else if (kind === 'bounce') {
      // Punchy trampoline thump + elastic upward sweep
      this._tone('sine', 165, [[680, 0.16], [490, 0.30]], 0.30 * amp, 0.32);
      this._tone('triangle', 105, [[62, 0.09]], 0.18 * amp, 0.10);
    } else if (kind === 'sparkle') {
      // Crystalline pastel bell arpeggio + soft octave shimmer
      [1046.5, 1318.5, 1568.0, 1975.5].forEach((freq, idx) => {
        const t0 = now + idx * 0.036;
        this._tone('sine', freq, [], 0.13 * amp, 0.25, t0);
        this._tone('sine', freq * 2.0, [], 0.035 * amp, 0.16, t0 + 0.008);
      });
    } else if (kind === 'whoosh') {
      this._noiseBurst('bandpass', 520, 1850, 2.2, 0.24 * amp, 0.27);
    } else if (kind === 'land') {
      // Pillowy boot thud + subtle lavender-dust air puff
      this._tone('sine', 135, [[55, 0.095]], 0.21 * amp, 0.115);
      this._noiseBurst('lowpass', 950, 320, 0.9, 0.09 * amp, 0.10);
    } else if (kind === 'bonk') {
      // Crisp woody hollow cartoon bonk + tiny upper knock transient
      this._tone('triangle', 340, [[150, 0.10]], 0.30 * amp, 0.13);
      this._tone('sine', 760, [[320, 0.035]], 0.12 * amp, 0.045);
    } else if (kind === 'step') {
      // Soft muffled padded boot tap + faint fabric/floor brush
      this._tone('sine', 180 + Math.random() * 32, [[86, 0.045]], 0.085 * amp, 0.055);
      this._noiseBurst('bandpass', 1100 + Math.random() * 250, 620, 1.4, 0.035 * amp, 0.042);
    } else if (kind === 'pop') {
      this._tone('sine', 360, [[660, 0.055]], 0.18 * amp, 0.072);
    }
  }

  getStatus() {
    return {
      unlocked: !!(this.ctx && this.ctx.state === 'running'),
      voiceEnabled: this.voiceEnabled,
      sfxEnabled: this.sfxEnabled,
      volume: +this.volume.toFixed(2),
      loadedCount: this.buffers.size,
      totalClips: ALL_CLIP_IDS.length,
      activeClip: this.activeVoice ? this.activeVoice.clipId : null,
      lastClipPlayed: this.lastClipPlayed,
      playCount: this.playCount,
    };
  }
}

export { VOICE_GROUPS, ALL_CLIP_IDS };
