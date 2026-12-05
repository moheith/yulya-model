/**
 * Canonical configuration table for all 14 Chibi Yulya Live2D expressions.
 *
 * Conventions:
 *  - `openL` = viewer's left eye  (Yulya's anatomical right eye)
 *  - `openR` = viewer's right eye (Yulya's anatomical left eye)
 *  - `mouth` = key in `mouthMats` (`smile`, `happy`, `surprised`, `pout`, `cat`, `sleepy`)
 */
export const EXPR_CFG = {
  relaxed:   { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'smile',     browLift:  0.00, browTiltL:  0.00, browTiltR:  0.00, pupil: 1.00, blush: 0.00 },
  happy:     { openL: 0.00, openR: 0.00, happy: 1.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'happy',     browLift:  0.45, browTiltL:  0.06, browTiltR: -0.06, pupil: 1.05, blush: 0.45 },
  wink_l:    { openL: 1.00, openR: 0.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'smile',     browLift:  0.15, browTiltL:  0.04, browTiltR: -0.04, pupil: 1.04, blush: 0.30 },
  wink_r:    { openL: 0.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'smile',     browLift:  0.15, browTiltL:  0.04, browTiltR: -0.04, pupil: 1.04, blush: 0.30 },
  starry:    { openL: 1.00, openR: 1.00, happy: 0.0, star: 1.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'happy',     browLift:  0.55, browTiltL:  0.08, browTiltR: -0.08, pupil: 1.14, blush: 0.58 },
  hearts:    { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 1.0, teary: 0.0, sweat: 0.0, mouth: 'happy',     browLift:  0.48, browTiltL:  0.08, browTiltR: -0.08, pupil: 1.12, blush: 0.90 },
  surprised: { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.8, mouth: 'surprised', browLift:  0.85, browTiltL:  0.14, browTiltR: -0.14, pupil: 0.84, blush: 0.40 },
  panic:     { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 1.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 1.0, mouth: 'pout',      browLift:  0.22, browTiltL:  0.22, browTiltR: -0.22, pupil: 1.00, blush: 0.88 },
  teary:     { openL: 0.92, openR: 0.92, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 1.0, sweat: 0.0, mouth: 'pout',      browLift:  0.35, browTiltL:  0.24, browTiltR: -0.24, pupil: 1.08, blush: 0.78 },
  dizzy:     { openL: 1.00, openR: 1.00, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 1.0, hearts: 0.0, teary: 0.0, sweat: 0.9, mouth: 'surprised', browLift:  0.30, browTiltL:  0.18, browTiltR: -0.18, pupil: 1.00, blush: 0.75 },
  pouty:     { openL: 0.78, openR: 0.78, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'pout',      browLift: -0.35, browTiltL: -0.22, browTiltR:  0.22, pupil: 0.96, blush: 0.72 },
  shy:       { openL: 0.84, openR: 0.84, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'smile',     browLift:  0.22, browTiltL:  0.18, browTiltR: -0.18, pupil: 1.06, blush: 1.00 },
  smug:      { openL: 0.72, openR: 0.72, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'cat',       browLift:  0.10, browTiltL: -0.10, browTiltR:  0.18, pupil: 0.98, blush: 0.35 },
  sleepy:    { openL: 0.44, openR: 0.44, happy: 0.0, star: 0.0, squint: 0.0, dizzy: 0.0, hearts: 0.0, teary: 0.0, sweat: 0.0, mouth: 'sleepy',    browLift: -0.28, browTiltL:  0.14, browTiltR: -0.14, pupil: 0.94, blush: 0.20 },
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
    sweat: 0.0,
    browLift: 0.0,
    browTiltL: 0.0,
    browTiltR: 0.0,
    pupil: 1.0,
  };
}
