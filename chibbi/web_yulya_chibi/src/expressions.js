/**
 * Canonical configuration table for all 14 Chibi Yulya Live2D expressions.
 *
 * Conventions:
 *  - `openL`       : viewer's left eye  (Yulya's anatomical right eye)
 *  - `openR`       : viewer's right eye (Yulya's anatomical left eye)
 *  - `mouth`       : key in `mouthMats` (`smile`, `happy`, `surprised`, `pout`, `pout_puff`, `wobble`, `sad`, `cat`, `sleepy`)
 *  - `blush`       : overall cheek flush intensity (0..1)
 *  - `blushBridge` : nose-bridge continuous flush blend (0 = cheek ovals only, 1 = full nose+cheek blush)
 *  - `blushHatch`  : anime diagonal blush strokes intensity (0 = pure soft glow, 1 = crisp shy/panic hatch)
 *  - `blushWarm`   : color warmth (0 = vivid coral-pink flush, 1 = soft warm sleepy peach)
 *  - `cheekPuff`   : lower-cheek outward puff vertex deformation (0..1, active on `pouty`)
 *  - `gloom`       : indigo-blue vertical forehead dread shadow over face & bangs (`panic`, `dizzy`)
 *  - `sleepyEye`   : soft drooping closed-eyelash overlay (`sleepy`, `doze`)
 *  - `fxPuff/fxZzz/fxHearts/fxSparkles` : dedicated Google Flow comic FX sprite opacities
 */
export const EXPR_CFG = {
  relaxed: {
    openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.0,
    mouth: 'smile', browLift: 0.00, browTiltL: 0.00, browTiltR: 0.00, pupil: 1.00,
    blush: 0.14, blushBridge: 0.00, blushHatch: 0.00, blushWarm: 0.85, cheekPuff: 0.0, gloom: 0.0,
  },
  happy: {
    openL: 0.00, openR: 0.00, happy: 1.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.38,
    mouth: 'happy', browLift: 0.48, browTiltL: 0.06, browTiltR: -0.06, pupil: 1.05,
    blush: 0.64, blushBridge: 0.00, blushHatch: 0.42, blushWarm: 0.12, cheekPuff: 0.0, gloom: 0.0,
  },
  wink_l: {
    openL: 1.00, openR: 0.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.25,
    mouth: 'smile', browLift: 0.18, browTiltL: 0.05, browTiltR: -0.05, pupil: 1.04,
    blush: 0.44, blushBridge: 0.00, blushHatch: 0.20, blushWarm: 0.28, cheekPuff: 0.0, gloom: 0.0,
  },
  wink_r: {
    openL: 0.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.25,
    mouth: 'smile', browLift: 0.18, browTiltL: 0.05, browTiltR: -0.05, pupil: 1.04,
    blush: 0.44, blushBridge: 0.00, blushHatch: 0.20, blushWarm: 0.28, cheekPuff: 0.0, gloom: 0.0,
  },
  starry: {
    openL: 1.00, openR: 1.00, happy: 0.0, star: 1.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 1.00,
    mouth: 'happy', browLift: 0.56, browTiltL: 0.08, browTiltR: -0.08, pupil: 1.14,
    blush: 0.66, blushBridge: 0.14, blushHatch: 0.32, blushWarm: 0.06, cheekPuff: 0.0, gloom: 0.0,
  },
  hearts: {
    openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 1.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 1.00, fxSparkles: 0.0,
    mouth: 'smile', browLift: 0.42, browTiltL: 0.14, browTiltR: -0.14, pupil: 1.12,
    blush: 0.96, blushBridge: 0.96, blushHatch: 0.95, blushWarm: 0.00, cheekPuff: 0.0, gloom: 0.0,
  },
  surprised: {
    openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.85, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.0,
    mouth: 'surprised', browLift: 0.85, browTiltL: 0.14, browTiltR: -0.14, pupil: 0.84,
    blush: 0.42, blushBridge: 0.15, blushHatch: 0.28, blushWarm: 0.25, cheekPuff: 0.0, gloom: 0.18,
  },
  panic: {
    openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 1.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 1.00, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.0,
    mouth: 'wobble', browLift: 0.22, browTiltL: 0.24, browTiltR: -0.24, pupil: 1.00,
    blush: 0.92, blushBridge: 0.90, blushHatch: 0.92, blushWarm: 0.02, cheekPuff: 0.0, gloom: 0.96,
  },
  teary: {
    openL: 0.92, openR: 0.92, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 1.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.0,
    mouth: 'sad', browLift: 0.36, browTiltL: 0.26, browTiltR: -0.26, pupil: 1.08,
    blush: 0.84, blushBridge: 0.82, blushHatch: 0.72, blushWarm: 0.05, cheekPuff: 0.0, gloom: 0.14,
  },
  dizzy: {
    openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 1.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.92, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.0,
    mouth: 'wobble', browLift: 0.30, browTiltL: 0.18, browTiltR: -0.18, pupil: 1.00,
    blush: 0.78, blushBridge: 0.65, blushHatch: 0.76, blushWarm: 0.08, cheekPuff: 0.0, gloom: 0.58,
  },
  pouty: {
    openL: 0.80, openR: 0.80, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 1.00, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.0,
    mouth: 'pout_puff', browLift: -0.34, browTiltL: -0.24, browTiltR: 0.24, pupil: 0.96,
    blush: 0.76, blushBridge: 0.12, blushHatch: 0.56, blushWarm: 0.16, cheekPuff: 1.0, gloom: 0.0,
  },
  shy: {
    openL: 0.86, openR: 0.86, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.0,
    mouth: 'smile', browLift: 0.24, browTiltL: 0.20, browTiltR: -0.20, pupil: 1.06,
    blush: 1.00, blushBridge: 1.00, blushHatch: 1.00, blushWarm: 0.00, cheekPuff: 0.0, gloom: 0.0,
  },
  smug: {
    openL: 0.72, openR: 0.72, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 0.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 0.0, fxHearts: 0.0, fxSparkles: 0.0,
    mouth: 'cat', browLift: 0.10, browTiltL: -0.10, browTiltR: 0.18, pupil: 0.98,
    blush: 0.36, blushBridge: 0.00, blushHatch: 0.00, blushWarm: 0.55, cheekPuff: 0.0, gloom: 0.0,
  },
  sleepy: {
    openL: 0.18, openR: 0.18, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sleepyEye: 1.0,
    sweat: 0.0, fxPuff: 0.0, fxZzz: 1.00, fxHearts: 0.0, fxSparkles: 0.0,
    mouth: 'sleepy', browLift: -0.22, browTiltL: 0.16, browTiltR: -0.16, pupil: 0.94,
    blush: 0.38, blushBridge: 0.00, blushHatch: 0.00, blushWarm: 0.92, cheekPuff: 0.0, gloom: 0.0,
  },
};

/** Create a mutable interpolated expression state initialized to `relaxed`. */
export function createExpressionState() {
  return {
    openL: 1.0,
    openR: 1.0,
    happy: 0.0,
    star: 0.0,
    squint: 0.0,
    dizzy: 0.0,
    hearts: 0.0,
    teary: 0.0,
    sleepyEye: 0.0,
    sweat: 0.0,
    fxPuff: 0.0,
    fxZzz: 0.0,
    fxHearts: 0.0,
    fxSparkles: 0.0,
    browLift: 0.0,
    browTiltL: 0.0,
    browTiltR: 0.0,
    pupil: 1.0,
    blushBridge: 0.0,
    blushHatch: 0.0,
    blushWarm: 0.85,
    cheekPuff: 0.0,
    gloom: 0.0,
  };
}
