/**
 * Canonical constants for Chibi Yulya (Unit 7) Live2D Full-Body Rig.
 *
 * Single source of truth for pixel-to-world scale (`PX`), back-to-front draw
 * order (`Z`), face feature anchors (`FEAT`), camera framing presets, and
 * 48-angle 360° turntable atlas geometry.
 */

export const PX = 0.003125;

/** Canonical back-to-front draw order across every body bone, garment, face & FX layer. */
export const Z = {
  SHADOW:        0,  // Studio floor contact shadow beneath boots
  TAILS:         1,  // Giant twin-tails behind boots, legs, arms, torso & head
  LEG_BACK:      2,  // Far leg behind near leg during 3/4 walk
  LEG_FRONT:     3,  // Near leg (both tucked beneath hoodie hem)
  ARM_BACK:      4,  // Resting sleeves & far walking/waving sleeve behind hoodie
  WAVE_HAND:     5,  // Open palm / hand pose inside waving sleeve cuff
  WAVE_CUFF:     6,  // Ribbed cuff overlapping waving wrist
  TORSO:         7,  // Main purple hoodie torso (overlaps thighs & back arms)
  NECK_BRIDGE:   8,  // Connected collarbone & upper neck bridge
  ARM_NEAR:      9,  // Near walking sleeve in front of torso, tucked UNDER hood collar
  COLLAR_FRONT: 10,  // Draped front hoodie collar overlapping neck & near shoulder cap
  ARM_FRONT:    11,  // Front-of-chest gesture sleeves (Shy 👉👈) over drawstrings, under chin
  FACE_BASE:    12,  // Bare head, jawline, cheek pinch/puff & expression blush shader
  EYES:         13,  // 5-layer eyes, squint, dizzy, sleepy lashes & heart irises
  EYE_OVERLAY:  14,  // Shimmering tear droplets & eyebrows
  MOUTH:        15,  // 8 expressive mouths + 6 vowel visemes
  FRONT_BANGS:  16,  // Parallax lavender front bangs draping over brows & forehead
  AHOGE:        17,  // Bouncing crown ahoge
  FX:           18,  // Sweatdrop, pout puff, floating zZz, hearts, sparkles, music & anger vein
  DUST_PUFFS:   19,  // Soft pastel landing, jump & sprint dust puffs under boots
  SPARKLES:     20,  // Interactive burst star particles
  SPRINT_ARM_B:  3,
  SPRINT_LEG_B:  4,
  SPRINT_LEG_F:  5,
  SPRINT_BODY:   6,
  SPRINT_FACE:   7,  // UV-locked side-profile blink, happy & excited expression overlays
  SPRINT_ARM_F:  8,
  TURN_BACK:     6,
  TURN_FRONT:    7,
};

/** Canonical normalized face feature anchors matching `part_face_base.png`. */
export const FEAT = {
  eye_l:  { cx: 0.307155, cy: 0.588415, w: 0.272251, h: 0.192073 },
  eye_r:  { cx: 0.694590, cy: 0.589939, w: 0.272251, h: 0.192073 },
  brow_l: { cx: 0.324607, cy: 0.503811, w: 0.178010, h: 0.044207 },
  brow_r: { cx: 0.675393, cy: 0.503811, w: 0.178010, h: 0.044207 },
  mouth:  { cx: 0.501745, cy: 0.723323, w: 0.176265, h: 0.108232 },
};

/** Vertical camera field-of-view (degrees), shared by Three.js camera and playground projection. */
export const CAMERA_FOV = 26;

/** Shared viewport stage margins (px) matching the inspector sidebar & floor line CSS. */
export const STAGE_LAYOUT = {
  PAD_LEFT: 28,
  PAD_TOP: 76,
  SIDEBAR_RESERVE: 310,
  FLOOR_OFFSET: 56,
  FLOOR_LINE_LEFT: 24,
  FLOOR_LINE_RIGHT: 306,
  BOX_MARGIN_BOTTOM: 66,
};

/** Studio camera framing presets (`playground`, `full`, `close`, `eyes`). */
export const CAMERA_PRESETS = {
  playground: { x: 0.40, y: 0.22, z: 7.50 },
  full:       { x: 0.00, y: 0.04, z: 4.55 },
  close:      { x: 0.00, y: 0.34, z: 2.42 },
  eyes:       { x: 0.00, y: 0.41, z: 1.32 },
};

/** 48-angle (8x6, every 7.5°) zero-ghosting 360° turntable atlas geometry. */
export const TURN_CONFIG = {
  TURN_H: 1.715,
  TURN_FLOOR_Y: -0.038,
  ATLAS_H: 1.900,
  ATLAS_W: 1.900 * (512 / 576),
  ATLAS_PIVOT_Y: 566 / 576,
  ATLAS_COLS: 8,
  ATLAS_ROWS: 6,
  ATLAS_COUNT: 48,
  STEP_DEG: 7.5,
  SPIN_DEG_PER_SEC: 50.0,
};
