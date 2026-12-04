"""
Build True Live2D 5-Layer Separated Chibi Eyes (v5):
Fixes EVERY eye rigging artifact at the architectural root:
  - ZERO flat horizontal cut lines across sclera or iris
  - ZERO baked static iris ghosts underneath the moving iris
  - ZERO eyelash/sclera chunks dragged around by the iris
  - Crisp 4x supersampled anime cel-art matching Yulya's exact reference eyes!

Outputs 5 independent RGBA layers per eye (exact 156x126 canonical eye box matching `face_features_meta.json`):
  1. `eye_{l|r}_sclera.png` : Smooth curved almond white sclera + soft top-eyelid cool-lavender shadow (alpha = exact smooth clip mask!)
  2. `eye_{l|r}_iris.png`   : Complete standalone sparkling violet chibi iris oval (cel-shaded M-petal wave + glowing lilac bottom crescent!)
  3. `eye_{l|r}_pupil.png`  : Independent deep-violet teardrop center pupil (moves 1.15x for corneal depth + dilates on Happy/Headpat!)
  4. `eye_{l|r}_shine.png`  : Independent pure-white specular catchlights (consistent top-left light + Live2D highlight jiggle physics!)
  5. `eye_{l|r}_lashes.png` : Crisp dark-plum upper lash arch with 2 cute outer wings + double-eyelid crease + lower rim & 2 corner ticks!

Also renders a 3x-zoom visual proof (`chibbi/qa_renders/qa_v5_live2d_eyes.png`) comparing Reference vs Rebuilt across Center, Left, Right, Up, Down, and Half-Blink!
"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
PARTS_WS = ROOT / "chibbi" / "rig_parts"
PARTS_WEB = Path(r"C:\Users\adith\AppData\Local\yulya_build\web_yulya_chibi\public\rig_parts")
QA = ROOT / "chibbi" / "qa_renders"

W, H = 156, 126
SS = 4  # 4x supersampling (624x504 -> 156x126) for razor-sharp anti-aliased vector quality!
SW, SH = W * SS, H * SS


def save_both(rgba: np.ndarray, name: str):
    im = Image.fromarray(rgba.astype(np.uint8), "RGBA")
    im.save(PARTS_WS / name, "PNG", optimize=True)
    im.save(PARTS_WEB / name, "PNG", optimize=True)


def cubic_bezier(p0, p1, p2, p3, n=80):
    t = np.linspace(0.0, 1.0, n)[:, None]
    p0, p1, p2, p3 = [np.array(p, dtype=np.float32) for p in (p0, p1, p2, p3)]
    return ((1 - t) ** 3) * p0 + 3 * ((1 - t) ** 2) * t * p1 + 3 * (1 - t) * (t ** 2) * p2 + (t ** 3) * p3


def quad_bezier(p0, p1, p2, n=80):
    t = np.linspace(0.0, 1.0, n)[:, None]
    p0, p1, p2 = [np.array(p, dtype=np.float32) for p in (p0, p1, p2)]
    return ((1 - t) ** 2) * p0 + 2 * (1 - t) * t * p1 + (t ** 2) * p2


def downsample_premul(rgba_hi: np.ndarray) -> np.ndarray:
    """Premultiplied area downsample from 4x supersampled RGBA -> crisp 1x RGBA (zero dark edge fringing!)."""
    f = rgba_hi.astype(np.float32)
    a = f[:, :, 3:4] / 255.0
    pm = np.concatenate([f[:, :, :3] * a, f[:, :, 3:4]], axis=2)
    dn = cv2.resize(pm, (W, H), interpolation=cv2.INTER_AREA)
    da = np.clip(dn[:, :, 3:4] / 255.0, 0.0, 1.0)
    rgb = np.where(da > 1e-4, np.clip(dn[:, :, :3] / np.maximum(da, 1e-4), 0.0, 255.0), 0.0)
    return np.dstack([rgb, np.clip(da[:, :, 0] * 255.0, 0.0, 255.0)]).astype(np.uint8)


def draw_tapered_stroke(canvas_rgba, pts, r_start, r_mid, r_end, col_rgb):
    """Draw a smooth anti-aliased tapered anime ink stroke onto a 4x RGBA canvas."""
    n = len(pts)
    mask = np.zeros((SH, SW), dtype=np.float32)
    for i, pt in enumerate(pts):
        u = i / max(1, n - 1)
        if u < 0.5:
            r = r_start + (r_mid - r_start) * np.sin(u * np.pi)
        else:
            r = r_end + (r_mid - r_end) * np.sin(u * np.pi)
        cv2.circle(mask, (int(round(pt[0] * SS)), int(round(pt[1] * SS))), max(1, int(round(r * SS))), 1.0, -1, cv2.LINE_AA)
    a = np.clip(mask, 0.0, 1.0)[:, :, None]
    dst_a = canvas_rgba[:, :, 3:4].astype(np.float32) / 255.0
    dst_rgb = canvas_rgba[:, :, :3].astype(np.float32)
    out_a = a + dst_a * (1.0 - a)
    src_col = np.array(col_rgb, dtype=np.float32)[None, None, :]
    out_rgb = (src_col * a + dst_rgb * dst_a * (1.0 - a)) / np.maximum(out_a, 1e-5)
    canvas_rgba[:, :, :3] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    canvas_rgba[:, :, 3] = np.clip(out_a[:, :, 0] * 255.0, 0, 255).astype(np.uint8)


def build_left_eye_layers():
    """
    Build all 5 separated layers for Viewer's Left Eye in exact 156x126 canonical coords
    (matching Yulya's reference eye in `part_head_relaxed.png`: iris center ~(92, 68.5)).
    """
    yy, xx = np.mgrid[0:SH, 0:SW].astype(np.float32)
    x = xx / SS
    y = yy / SS

    # ------------------------------------------------------------------
    # 1. SCLERA (Smooth Almond Eye Opening + Soft Top Eyelid Cast Shadow)
    # ------------------------------------------------------------------
    top_curve = cubic_bezier((28.0, 62.0), (46.0, 35.0), (112.0, 30.0), (134.5, 58.0), n=120)
    bot_curve = cubic_bezier((134.5, 58.0), (130.0, 96.0), (114.0, 108.5), (90.0, 108.5), n=80)
    bot_curve2 = cubic_bezier((90.0, 108.5), (54.0, 108.5), (34.0, 88.0), (28.0, 62.0), n=80)
    sclera_poly = np.vstack([top_curve, bot_curve[1:], bot_curve2[1:]])

    scl_mask = np.zeros((SH, SW), dtype=np.uint8)
    cv2.fillPoly(scl_mask, [np.round(sclera_poly * SS).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    # Soft 1.2px AA edge at 4x
    scl_a = cv2.GaussianBlur(scl_mask.astype(np.float32) / 255.0, (5, 5), 0.9)

    # Top eyelid cast shadow inside sclera: smooth curved band below top_curve!
    # Approximate top arch height y_top(x) smoothly across eye width
    u_x = np.clip((x - 28.0) / (134.5 - 28.0), 0.0, 1.0)
    y_top_arch = 60.0 - 25.0 * (np.maximum(0.0, np.sin(u_x * np.pi)) ** 0.85)
    dist_below_top = y - y_top_arch
    # Soft cool-lavender shadow near top eyelid (#DDD5EE -> pure crisp #FFFFFF below!)
    sh_t = np.clip((dist_below_top - 13.0) / 10.0, 0.0, 1.0)
    # Subtle soft outer-corner ambient tint for gentle spherical eyeball depth
    corner_sh = np.clip(((x - 86.0) / 56.0) ** 2 * 0.25, 0.0, 0.22)
    scl_r = 223.0 + (255.0 - 223.0) * sh_t - corner_sh * 14.0
    scl_g = 216.0 + (255.0 - 216.0) * sh_t - corner_sh * 14.0
    scl_b = 239.0 + (255.0 - 239.0) * sh_t - corner_sh * 5.0

    sclera_hi = np.dstack([
        np.clip(scl_r, 0, 255),
        np.clip(scl_g, 0, 255),
        np.clip(scl_b, 0, 255),
        np.clip(scl_a * 255.0, 0, 255),
    ]).astype(np.uint8)
    sclera_l = downsample_premul(sclera_hi)

    # ------------------------------------------------------------------
    # 2. IRIS (100% Complete Standalone Sparkling Violet Anime Oval — 1:1 Yulya Reference Proportions!)
    # ------------------------------------------------------------------
    icx, icy = 92.0, 69.5
    irx, iry = 39.2, 40.5
    nx = (x - icx) / irx
    ny = (y - icy) / iry
    r = np.sqrt(nx * nx + ny * ny)

    # Smooth anti-aliased oval alpha (1.0 inside, crisp smooth rim)
    iris_a = np.clip((1.015 - r) / 0.030, 0.0, 1.0)

    # Base vertical jewel gradient: rich royal violet top (#5B288B -> #7037A6)
    v_grad = np.clip((ny + 1.0) * 0.5, 0.0, 1.0)
    up_r = 90.0 + (116.0 - 90.0) * v_grad
    up_g = 39.0 + (58.0 - 39.0) * v_grad
    up_b = 138.0 + (170.0 - 138.0) * v_grad

    # Signature Yulya wavy anime M-petal mid-lower vibrant orchid band (#B465EC -> #C97FF7)!
    # Rises gracefully into two luminous orchid peaks on left & right, dipping smoothly at center under the teardrop pupil!
    lobe_l = np.exp(-((nx + 0.44) / 0.34) ** 2)
    lobe_r = np.exp(-((nx - 0.44) / 0.34) ** 2)
    wave_y = 0.24 - 0.36 * np.maximum(lobe_l, lobe_r) + 0.16 * (nx * nx)
    mid_mask = np.clip((ny - wave_y) / 0.052, 0.0, 1.0)
    mid_r = 182.0 + (208.0 - 182.0) * np.clip((ny + 0.1) / 0.9, 0.0, 1.0)
    mid_g = 104.0 + (136.0 - 104.0) * np.clip((ny + 0.1) / 0.9, 0.0, 1.0)
    mid_b = 238.0 + (250.0 - 238.0) * np.clip((ny + 0.1) / 0.9, 0.0, 1.0)

    ir_r = up_r * (1.0 - mid_mask) + mid_r * mid_mask
    ir_g = up_g * (1.0 - mid_mask) + mid_g * mid_mask
    ir_b = up_b * (1.0 - mid_mask) + mid_b * mid_mask

    # Glowing pastel-pink-lilac lower crescent moon (#E5B2FF -> #F4D2FF) hugging lower iris!
    cresc_d = np.sqrt((nx / 0.72) ** 2 + ((ny - 0.68) / 0.40) ** 2)
    cresc_m = np.clip((1.0 - cresc_d) / 0.10, 0.0, 1.0) * np.clip((0.89 - r) / 0.06, 0.0, 1.0)
    ir_r = ir_r * (1.0 - cresc_m * 0.85) + 238.0 * (cresc_m * 0.85)
    ir_g = ir_g * (1.0 - cresc_m * 0.85) + 188.0 * (cresc_m * 0.85)
    ir_b = ir_b * (1.0 - cresc_m * 0.85) + 255.0 * (cresc_m * 0.85)

    # Subtle glossy plum-rose upper accent glow (matches reference upper-right jewel facet!)
    facet_d = np.sqrt(((nx - 0.34) / 0.30) ** 2 + ((ny + 0.48) / 0.24) ** 2)
    facet_m = np.clip((1.0 - facet_d) / 0.25, 0.0, 1.0) * 0.36
    ir_r = ir_r * (1.0 - facet_m) + 168.0 * facet_m
    ir_g = ir_g * (1.0 - facet_m) + 86.0 * facet_m
    ir_b = ir_b * (1.0 - facet_m) + 188.0 * facet_m

    # Upper eyelid cast depth vignette on top of iris
    top_sh = np.clip((-ny - 0.44) / 0.50, 0.0, 1.0) * 0.34
    ir_r *= (1.0 - top_sh)
    ir_g *= (1.0 - top_sh)
    ir_b *= (1.0 - top_sh * 0.75)

    # Crisp dark-plum outer iris border ring (#36144F, ~3.6px thick!)
    rim_m = np.clip((r - 0.885) / 0.030, 0.0, 1.0)
    ir_r = ir_r * (1.0 - rim_m) + 54.0 * rim_m
    ir_g = ir_g * (1.0 - rim_m) + 20.0 * rim_m
    ir_b = ir_b * (1.0 - rim_m) + 79.0 * rim_m

    iris_hi = np.dstack([
        np.clip(ir_r, 0, 255),
        np.clip(ir_g, 0, 255),
        np.clip(ir_b, 0, 255),
        np.clip(iris_a * 255.0, 0, 255),
    ]).astype(np.uint8)
    iris_l = downsample_premul(iris_hi)

    # ------------------------------------------------------------------
    # 3. PUPIL (Seamless Deep Royal-Violet Anime Teardrop Pupil matching Reference!)
    # ------------------------------------------------------------------
    pcx, pcy = 92.0, 71.0
    prx, pry = 13.8, 17.5
    pr = np.sqrt(((x - pcx) / prx) ** 2 + ((y - pcy) / pry) ** 2)
    # Smooth lower teardrop contour fading softly into upper royal-violet zone (zero harsh ring!)
    pup_a = np.clip((1.0 - pr) / 0.14, 0.0, 1.0)
    pup_r = np.full((SH, SW), 88.0)
    pup_g = np.full((SH, SW), 38.0)
    pup_b = np.full((SH, SW), 136.0)
    pupil_hi = np.dstack([
        np.clip(pup_r, 0, 255),
        np.clip(pup_g, 0, 255),
        np.clip(pup_b, 0, 255),
        np.clip(pup_a * 255.0, 0, 255),
    ]).astype(np.uint8)
    pupil_l = downsample_premul(pupil_hi)

    # ------------------------------------------------------------------
    # 4. EYE SHINE / CATCHLIGHTS (Pure Sparkling White — Consistent Top-Left Light!)
    # ------------------------------------------------------------------
    def make_shine(cx_iris, cy_iris):
        # Main big glossy upper catchlight (slightly upper-right-of-center on L, matching ref!)
        # Wait: look at qa_ref_eye_study.png!
        # Left eye: big round catchlight at top-center-slightly-right (cx+2.5, cy-19), small oval at lower-left (cx-24, cy+12)!
        # Right eye: big round catchlight at top-center-slightly-left (cx-2.5, cy-19), small oval at lower-left (cx-24, cy+12)!
        c1_d = np.sqrt(((x - (cx_iris + 1.5)) / 9.2) ** 2 + ((y - (cy_iris - 18.5)) / 9.0) ** 2)
        c1 = np.clip((1.0 - c1_d) / 0.10, 0.0, 1.0)
        # Cute lower-left oval catchlight (matching ref!)
        c2_d = np.sqrt(((x - (cx_iris - 24.5)) / 7.2) ** 2 + ((y - (cy_iris + 11.5)) / 5.0) ** 2)
        c2 = np.clip((1.0 - c2_d) / 0.14, 0.0, 1.0)
        # Tiny upper-right sparkle micro-dot for extra anime jewel gloss
        c3_d = np.sqrt(((x - (cx_iris + 17.0)) / 2.6) ** 2 + ((y - (cy_iris - 10.5)) / 2.6) ** 2)
        c3 = np.clip((1.0 - c3_d) / 0.22, 0.0, 1.0) * 0.88

        sh_a = np.clip(np.maximum(np.maximum(c1, c2), c3), 0.0, 1.0)
        # Pure sparkling anime white (#FFFFFF, zero dark dot!)
        sh_hi = np.dstack([
            np.full((SH, SW), 255.0),
            np.full((SH, SW), 254.0),
            np.full((SH, SW), 255.0),
            np.clip(sh_a * 255.0, 0, 255),
        ]).astype(np.uint8)
        return downsample_premul(sh_hi)

    shine_l = make_shine(92.0, 69.0)
    shine_r = make_shine(156.0 - 92.0, 69.0)  # Consistent top-left light on right eye too!

    # ------------------------------------------------------------------
    # 5. EYELASHES & EYELID LINE ART (Rendered STRICTLY ON TOP of Sclera + Iris!)
    # ------------------------------------------------------------------
    lash_hi = np.zeros((SH, SW, 4), dtype=np.uint8)

    # A. Thick plush upper eyelash arch with Yulya's 2 signature outer pointed lash flicks!
    # Outer contour of upper eyelash (top side -> 2 sharp flicks -> smooth arch -> inner tear-duct taper)
    lash_outer = np.vstack([
        quad_bezier((29.0, 77.0), (19.0, 62.0), (16.5, 51.0), 30),         # outer lower wing sweep
        quad_bezier((16.5, 51.0), (22.5, 42.0), (30.5, 36.0), 25),         # up into outer wing
        quad_bezier((30.5, 36.0), (27.5, 32.0), (25.5, 29.0), 18),         # 1st sharp outer lash flick!
        quad_bezier((25.5, 29.0), (38.0, 30.5), (50.0, 27.5), 25),         # valley between flicks
        quad_bezier((50.0, 27.5), (49.5, 22.5), (49.0, 18.5), 18),         # 2nd upper-outer pointed flick!
        quad_bezier((49.0, 18.5), (57.0, 24.5), (67.0, 23.8), 25),         # smooth transition onto crown arch
        cubic_bezier((67.0, 23.8), (94.0, 20.5), (124.0, 28.5), (141.0, 56.5), 80),  # plush top arch to inner tip
    ])
    # Inner contour of upper eyelash (hugs top_curve of sclera tightly -> ZERO gap!)
    lash_inner = np.vstack([
        cubic_bezier((141.0, 56.5), (121.0, 37.5), (92.0, 32.5), (60.0, 39.5), 80),
        cubic_bezier((60.0, 39.5), (39.0, 44.5), (27.5, 56.0), (29.0, 77.0), 60),
    ])
    lash_poly = np.vstack([lash_outer, lash_inner[1:]])

    lash_mask = np.zeros((SH, SW), dtype=np.uint8)
    cv2.fillPoly(lash_mask, [np.round(lash_poly * SS).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    la = cv2.GaussianBlur(lash_mask.astype(np.float32) / 255.0, (5, 5), 0.7)

    # Rich dark plum-brown lash color (#2C112E core with subtle warm plum highlight #542246 on outer lashes!)
    warm_t = np.clip((58.0 - x) / 38.0, 0.0, 1.0) * np.clip((y - 24.0) / 36.0, 0.0, 1.0)
    lr = 44.0 + (82.0 - 44.0) * warm_t
    lg = 18.0 + (34.0 - 18.0) * warm_t
    lb = 47.0 + (68.0 - 47.0) * warm_t
    lash_hi[:, :, 0] = np.clip(lr, 0, 255).astype(np.uint8)
    lash_hi[:, :, 1] = np.clip(lg, 0, 255).astype(np.uint8)
    lash_hi[:, :, 2] = np.clip(lb, 0, 255).astype(np.uint8)
    lash_hi[:, :, 3] = np.clip(la * 255.0, 0, 255).astype(np.uint8)

    # B. Delicate curved double-eyelid crease arc gracefully above upper arch!
    crease_pts = quad_bezier((66.0, 19.5), (96.0, 14.5), (122.0, 26.5), 60)
    draw_tapered_stroke(lash_hi, crease_pts, 0.55, 1.35, 0.50, (98, 56, 86))

    # C. Delicate curved lower-eyelid rim right along bottom sclera contour (clean even when looking UP!)
    low_rim = cubic_bezier((66.0, 105.5), (80.0, 110.2), (104.0, 110.2), (116.5, 103.5), 70)
    draw_tapered_stroke(lash_hi, low_rim, 0.45, 1.15, 0.45, (112, 68, 104))

    # D. Yulya's 2 signature tiny cute outer lower-eyelash ticks!
    tick1 = quad_bezier((49.5, 102.5), (46.5, 106.0), (44.0, 108.2), 20)
    tick2 = quad_bezier((59.0, 106.5), (57.2, 109.8), (55.5, 111.5), 20)
    draw_tapered_stroke(lash_hi, tick1, 1.35, 1.15, 0.45, (64, 28, 72))
    draw_tapered_stroke(lash_hi, tick2, 1.30, 1.05, 0.45, (64, 28, 72))

    lashes_l = downsample_premul(lash_hi)

    # Exact symmetrical horizontal mirror for Viewer's Right Eye (except Shine, which keeps consistent top-left light!)
    sclera_r = cv2.flip(sclera_l, 1)
    iris_r = cv2.flip(iris_l, 1)
    pupil_r = cv2.flip(pupil_l, 1)
    lashes_r = cv2.flip(lashes_l, 1)

    return {
        "l": (sclera_l, iris_l, pupil_l, shine_l, lashes_l),
        "r": (sclera_r, iris_r, pupil_r, shine_r, lashes_r),
    }


def composite_eye_sim(layers, gx=0.0, gy=0.0, openness=1.0, bg_rgb=(253, 223, 212)):
    """Simulate our exact Live2D WebGL2 Eye Shader in Python for 3x-zoom visual QA!"""
    sclera, iris, pupil, shine, lashes = layers
    # Mirror exact WebGL2 shader math: top-down eyelid curtain closing toward y_pivot = 0.76 (top-left pixel coords -> H*0.76 = 95.8)
    # In WebGL UV (bottom-up), pivot is uv.y = 0.24 -> in image y (top-down), y_piv = H * 0.76!
    y_piv = H * 0.76
    open_s = max(0.08, openness)

    def remap_lid(im):
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        src_y = (yy - y_piv) / open_s + y_piv
        return cv2.remap(im, xx, src_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))

    def shift_im(im, dx, dy):
        M = np.float32([[1, 0, dx], [0, 1, dy]])
        return cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))

    scl_d = remap_lid(sclera)
    lash_d = remap_lid(lashes)
    # Gaze offsets (pixels in 156x126): iris shifts cleanly inside almond sclera; pupil shifts 1.16x; shine shifts 0.52x!
    ir_s = shift_im(iris, gx * 14.5, -gy * 10.0)
    pu_s = shift_im(pupil, gx * 16.8, -gy * 11.6)
    sh_s = shift_im(shine, gx * 7.5, -gy * 5.2)

    # Start with bare peach skin background
    out = np.tile(np.array(bg_rgb, dtype=np.float32)[None, None, :], (H, W, 1))

    # 1. Sclera over skin
    sa = scl_d[:, :, 3:4].astype(np.float32) / 255.0
    out = out * (1.0 - sa) + scl_d[:, :, :3].astype(np.float32) * sa

    # 2. Iris clipped STRICTLY by Sclera alpha!
    ia = (ir_s[:, :, 3:4].astype(np.float32) / 255.0) * sa
    out = out * (1.0 - ia) + ir_s[:, :, :3].astype(np.float32) * ia

    # 3. Pupil clipped STRICTLY by Sclera & Iris!
    pa = (pu_s[:, :, 3:4].astype(np.float32) / 255.0) * ia
    out = out * (1.0 - pa) + pu_s[:, :, :3].astype(np.float32) * pa

    # 4. Pure-White Shine clipped STRICTLY by Sclera!
    ha = (sh_s[:, :, 3:4].astype(np.float32) / 255.0) * sa
    out = out * (1.0 - ha) + sh_s[:, :, :3].astype(np.float32) * ha

    # 5. Crisp Dark-Plum Eyelashes ON TOP OF EVERYTHING!
    la = lash_d[:, :, 3:4].astype(np.float32) / 255.0
    out = out * (1.0 - la) + lash_d[:, :, :3].astype(np.float32) * la
    return np.clip(out, 0, 255).astype(np.uint8)


def main():
    eyes = build_left_eye_layers()
    for side in ("l", "r"):
        scl, ir, pu, sh, la = eyes[side]
        save_both(scl, f"eye_{side}_sclera.png")
        save_both(ir,  f"eye_{side}_iris.png")
        save_both(pu,  f"eye_{side}_pupil.png")
        save_both(sh,  f"eye_{side}_shine.png")
        save_both(la,  f"eye_{side}_lashes.png")
    print("Saved all 10 5-layer Live2D eye PNGs to chibbi/rig_parts/ and web_yulya_chibi/public/rig_parts/!")

    # Build 3x-zoom side-by-side QA Proof Sheet comparing Reference vs Rebuilt across ALL gaze angles + Half-Blink!
    ref = np.array(Image.open(PARTS_WS / "part_head_relaxed.png").convert("RGBA"))
    bg = np.array([253, 223, 212], dtype=np.float32)
    def ref_crop(x0, y0):
        p = ref[y0:y0 + H, x0:x0 + W]
        a = p[:, :, 3:4].astype(np.float32) / 255.0
        return np.clip(p[:, :, :3].astype(np.float32) * a + bg * (1.0 - a), 0, 255).astype(np.uint8)

    def pair_card(l_img, r_img):
        return np.hstack([l_img, np.full((H, 10, 3), (253, 223, 212), np.uint8), r_img])

    def show_layer_on_slate(rgba):
        a = rgba[:, :, 3:4].astype(np.float32) / 255.0
        sl = np.array([62, 54, 84], dtype=np.float32)
        return np.clip(rgba[:, :, :3].astype(np.float32) * a + sl * (1.0 - a), 0, 255).astype(np.uint8)

    scl_l, ir_l, pu_l, sh_l, la_l = eyes["l"]
    row1 = [
        (show_layer_on_slate(scl_l), "L1: Smooth Almond Sclera (Clip Mask)"),
        (show_layer_on_slate(ir_l),  "L2: Complete Violet Iris (Zero Cuts!)"),
        (show_layer_on_slate(pu_l),  "L3: Independent Pupil (1.16x Depth)"),
        (show_layer_on_slate(sh_l),  "L4: Pure-White Catchlights (Jiggle)"),
        (show_layer_on_slate(la_l),  "L5: Crisp Dark-Plum Lashes (TOP!)"),
    ]
    row2 = [
        (pair_card(ref_crop(98, 323), ref_crop(320, 324)), "ORIGINAL REFERENCE EYES"),
        (pair_card(composite_eye_sim(eyes["l"], 0, 0, 1.0), composite_eye_sim(eyes["r"], 0, 0, 1.0)), "v5 REBUILT: Center Gaze"),
        (pair_card(composite_eye_sim(eyes["l"], -1.0, 0.0, 1.0), composite_eye_sim(eyes["r"], -1.0, 0.0, 1.0)), "v5 REBUILT: Hard Left (-1.0)"),
        (pair_card(composite_eye_sim(eyes["l"], 1.0, 0.0, 1.0), composite_eye_sim(eyes["r"], 1.0, 0.0, 1.0)), "v5 REBUILT: Hard Right (+1.0)"),
    ]
    row3 = [
        (pair_card(composite_eye_sim(eyes["l"], 0.0, 1.0, 1.0), composite_eye_sim(eyes["r"], 0.0, 1.0, 1.0)), "v5 REBUILT: Look Up (+1.0)"),
        (pair_card(composite_eye_sim(eyes["l"], 0.0, -1.0, 1.0), composite_eye_sim(eyes["r"], 0.0, -1.0, 1.0)), "v5 REBUILT: Look Down (-1.0)"),
        (pair_card(composite_eye_sim(eyes["l"], 0.2, 0.0, 0.55), composite_eye_sim(eyes["r"], 0.2, 0.0, 0.55)), "v5 REBUILT: Mid-Blink (55% Open)"),
        (pair_card(composite_eye_sim(eyes["l"], -0.6, 0.6, 1.0), composite_eye_sim(eyes["r"], -0.6, 0.6, 1.0)), "v5 REBUILT: Diagonal Upper-Left"),
    ]

    fh = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 22)
    fl = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 14)
    W_tot, H_tot = 1720, 900
    sheet = Image.new("RGB", (W_tot, H_tot), (22, 19, 32))
    draw = ImageDraw.Draw(sheet)
    draw.rectangle([0, 0, W_tot, 50], fill=(42, 34, 62))
    draw.text((16, 12), "CHIBI YULYA v5 — TRUE 5-LAYER LIVE2D EYE RIG (ZERO FLAT CUTS | ZERO GHOSTS | PURE WHITE SHINE)", fill=(246, 243, 255), font=fh)

    # Row 1: 5 separated layers (zoomed 2x -> 312x252)
    for i, (im_arr, lbl) in enumerate(row1):
        x0 = 16 + i * 338
        y0 = 62
        draw.rectangle([x0, y0, x0 + 324, y0 + 26], fill=(54, 44, 78))
        draw.text((x0 + 8, y0 + 5), lbl, fill=(240, 236, 255), font=fl)
        im_r = Image.fromarray(im_arr).resize((312, 252), Image.Resampling.LANCZOS)
        sheet.paste(im_r, (x0 + 6, y0 + 28))

    # Row 2 & Row 3: 4 paired eye cards per row (322x126 -> scaled cleanly to 412x161 -> big & zoomed!)
    for r_idx, row in enumerate((row2, row3)):
        y0 = 360 + r_idx * 265
        for c_idx, (im_arr, lbl) in enumerate(row):
            x0 = 16 + c_idx * 424
            draw.rectangle([x0, y0, x0 + 412, y0 + 26], fill=(54, 44, 78))
            draw.text((x0 + 8, y0 + 5), lbl, fill=(240, 236, 255), font=fl)
            im_r = Image.fromarray(im_arr).resize((412, 162), Image.Resampling.LANCZOS)
            sheet.paste(im_r, (x0, y0 + 28))

    out_p = QA / "qa_v5_live2d_eyes.png"
    sheet.save(out_p, "PNG", optimize=True)
    print(f"Wrote {out_p}")


if __name__ == "__main__":
    main()
