import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(r"c:\Users\adith\OneDrive\Desktop\mayur\3D works\character\chibbi")
RIG_DIR = ROOT / "web_yulya_chibi" / "public" / "rig_parts"
QA_DIR = ROOT / "qa_renders"
QA_DIR.mkdir(parents=True, exist_ok=True)


def poly_x(pts, y):
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        if y0 <= y <= y1:
            t = 0.0 if y1 == y0 else (y - y0) / (y1 - y0)
            return x0 + (x1 - x0) * t
    return pts[0][0] if y < pts[0][1] else pts[-1][0]


def poly_y(pts, x):
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        if x0 <= x <= x1:
            t = 0.0 if x1 == x0 else (x - x0) / (x1 - x0)
            return y0 + (y1 - y0) * t
    return pts[0][1] if x < pts[0][0] else pts[-1][1]


def build_layers():
    src = Image.open(RIG_DIR / "turn_side_r.png").convert("RGBA")
    arr = np.array(src, dtype=np.float32)
    h, w = arr.shape[:2]  # 993 x 538

    # =========================================================================
    # 1. EXTRACT SINGLE NEAR LEG + BOOT (clean contour + seamless upper hip cap)
    # =========================================================================
    leg = np.zeros_like(arr)
    right_cut_pts = [
        (372.0, 748),
        (371.5, 762),
        (370.0, 784),
        (364.0, 812),
        (359.5, 838),
        (366.5, 847),
        (369.5, 866),
        (371.5, 890),
        (372.5, 904),
        (389.0, 911),
        (403.0, 921),
        (411.5, 938),
        (412.0, 960),
        (405.5, 976),
        (395.0, 984),
    ]
    left_cut_pts = [
        (292.0, 748),
        (293.0, 770),
        (289.0, 800),
        (281.0, 832),
        (264.0, 845),
        (264.0, 976),
    ]

    for y in range(748, h):
        rx = poly_x(right_cut_pts, y)
        lx = poly_x(left_cut_pts, y)
        xs = np.arange(255, 422)
        m_r = np.clip((rx - xs) * 0.75 + 0.8, 0.0, 1.0)
        m_l = np.clip((xs - lx) * 0.75 + 0.8, 0.0, 1.0)
        mask_x = m_r * m_l
        for idx, x in enumerate(xs):
            m = mask_x[idx]
            if m <= 0.0:
                continue
            px = arr[y, x].copy()
            if px[3] < 4:
                continue
            px[3] *= m
            leg[y, x] = px

    # Paint a clean charcoal hip extension (y=710..756) matching exact thigh width [294..371]
    # and smoothly tapering into a rounded cap at the top so rotated thighs stay inside the hoodie hem
    cx_leg = 332.5
    half_w_top = 38.0
    charcoal_outline = np.array([55.0, 22.0, 68.0])
    charcoal_fill = np.array([56.0, 54.0, 68.0])
    charcoal_hi = np.array([64.0, 61.0, 76.0])
    for y in range(710, 756):
        taper = max(0.0, (736.0 - y) / 26.0)
        hw = half_w_top * (1.0 - 0.24 * (taper * taper))
        alpha_y = 1.0 if y >= 716 else (y - 709.0) / 7.0
        for x in range(int(cx_leg - hw - 3), int(cx_leg + hw + 4)):
            dist = abs(x - cx_leg)
            edge_a = np.clip((hw + 1.5 - dist) * 0.9, 0.0, 1.0) * alpha_y
            if edge_a <= 0.01:
                continue
            col = charcoal_hi.copy() if dist < 11 else charcoal_fill.copy()
            if dist > hw - 2.2:
                col = charcoal_outline.copy()
            new_a = edge_a * 255.0
            cur_a = leg[y, x, 3]
            if y < 752:
                leg[y, x, :3] = col
                leg[y, x, 3] = new_a
            elif cur_a < 210:
                blend = np.clip(cur_a / 255.0, 0.0, 1.0)
                leg[y, x, :3] = leg[y, x, :3] * blend + col * (1.0 - blend)
                leg[y, x, 3] = max(cur_a, new_a)

    # =========================================================================
    # 2. EXTRACT FRONT ARM + SLEEVE + HAND
    # =========================================================================
    sleeve_poly = [
        (325, 490),
        (343, 495),
        (354, 513),
        (360, 546),
        (366, 586),
        (371, 622),
        (368, 646),
        (358, 662),
        (359, 682),
        (354, 696),
        (367, 712),
        (365, 722),
        (352, 722),
        (344, 712),
        (337, 732),
        (325, 735),
        (318, 726),
        (312, 737),
        (298, 738),
        (292, 724),
        (285, 727),
        (277, 716),
        (277, 688),
        (275, 662),
        (274, 650),
        (264, 636),
        (266, 610),
        (276, 570),
        (285, 535),
        (296, 507),
        (310, 493),
    ]
    arm_mask_img = Image.new("L", (w, h), 0)
    ImageDraw.Draw(arm_mask_img).polygon(sleeve_poly, fill=255)
    arm_mask_img = arm_mask_img.filter(ImageFilter.GaussianBlur(0.8))
    arm_mask = np.array(arm_mask_img, dtype=np.float32) / 255.0

    arm = arr.copy()
    arm[:, :, 3] *= arm_mask
    arm_im = Image.fromarray(np.clip(arm, 0, 255).astype(np.uint8))
    d_arm = ImageDraw.Draw(arm_im)
    d_arm.pieslice([288, 491, 354, 556], start=185, end=355, fill=(158, 104, 205, 255))
    orig_sleeve_crop = Image.fromarray(np.clip(arm, 0, 255).astype(np.uint8))
    arm_im.alpha_composite(orig_sleeve_crop)
    d_arm = ImageDraw.Draw(arm_im)
    d_arm.arc([288, 491, 354, 556], start=194, end=346, fill=(55, 22, 68, 240), width=3)
    arm = np.array(arm_im, dtype=np.float32)

    # =========================================================================
    # 3. BUILD UPPER BODY + HEAD + TAIL WITH CLEAN EXACT CEL HOODIE INFILL
    # =========================================================================
    body = arr.copy()

    hem_bottom_pts = [
        (238, 738),
        (255, 744),
        (280, 750),
        (305, 756),
        (335, 759),
        (365, 760),
        (395, 758),
        (418, 754),
        (434, 748),
        (444, 742),
    ]
    for x in range(240, w):
        hy = poly_y(hem_bottom_pts, x)
        ys = np.arange(736, h)
        keep = np.clip((hy - ys) * 0.8 + 1.0, 0.0, 1.0)
        body[736:h, x, 3] *= keep

    # Measure exact clean hoodie purple gradient across untouched chest & back (`RGB ~ [146..162, 92..108, 193..208]`)
    # Strictly constrain sample to unsaturated purple range so zero white-fringe/highlight leaks in!
    left_tor_pts = [
        (288, 490),
        (280, 520),
        (272, 560),
        (264, 600),
        (262, 640),
        (267, 680),
        (273, 718),
        (278, 752),
    ]
    right_tor_pts = [
        (356, 490),
        (362, 525),
        (368, 565),
        (372, 605),
        (373, 645),
        (367, 680),
        (364, 718),
        (366, 756),
    ]
    rib_top_pts = [
        (250, 718),
        (275, 723),
        (305, 728),
        (340, 730),
        (372, 729),
        (405, 727),
        (432, 722),
    ]
    rib_bot_pts = [
        (255, 743),
        (282, 749),
        (315, 755),
        (348, 758),
        (382, 757),
        (410, 753),
        (432, 747),
    ]

    def sample_purple_col(win, fallback):
        if len(win) == 0:
            return fallback
        # Pure mid/shadow hoodie purple filter: avoid white edge bleed (`mean > 185` or R/G closeness) & avoid dark lines (`mean < 105`)
        lum = win.mean(axis=1)
        purple_score = win[:, 2] - win[:, 1]
        ok = win[(lum > 105) & (lum < 175) & (purple_score > 75)]
        return np.median(ok, axis=0) if len(ok) else fallback

    clean_rows_L = []
    clean_rows_R = []
    for y in range(495, 720):
        lx = int(poly_x(left_tor_pts, y))
        rx = int(poly_x(right_tor_pts, y))
        cL = sample_purple_col(body[y, max(246, lx - 12):max(248, lx - 1), :3], np.array([145.0, 92.0, 193.0]))
        cR = sample_purple_col(body[y, min(378, rx + 2):min(390, rx + 15), :3], np.array([159.0, 105.0, 206.0]))
        clean_rows_L.append(cL)
        clean_rows_R.append(cR)

    clean_rows_L = np.array(clean_rows_L)
    clean_rows_R = np.array(clean_rows_R)
    k = np.exp(-0.5 * ((np.arange(-18, 19)) / 10.0) ** 2)
    k /= k.sum()
    smooth_L = np.column_stack([np.convolve(np.pad(clean_rows_L[:, c], 18, mode="edge"), k, mode="valid") for c in range(3)])
    smooth_R = np.column_stack([np.convolve(np.pad(clean_rows_R[:, c], 18, mode="edge"), k, mode="valid") for c in range(3)])

    inpaint_mask = np.zeros((h, w), dtype=np.float32)
    for y in range(490, 757):
        lx = int(poly_x(left_tor_pts, y))
        rx = int(poly_x(right_tor_pts, y))
        idx = int(np.clip(y - 495, 0, len(smooth_L) - 1))
        cL = smooth_L[idx]
        cR = smooth_R[idx]
        # Subtle under-hoodie-fold contact shadow right beneath upper hood drape (y=490..512)
        hood_shadow = 1.0 - 0.12 * max(0.0, (512.0 - y) / 22.0)
        for x in range(lx - 2, rx + 3):
            if arm_mask[y, x] > 0.03 or (y >= 675 and 272 <= x <= 370 and body[y, x, 3] > 20):
                if y <= poly_y(rib_bot_pts, x) + 2.0:
                    t = np.clip((x - lx) / max(1.0, rx - lx), 0.0, 1.0)
                    ts = t * t * (3.0 - 2.0 * t)
                    w_fill = np.clip(arm_mask[y, x] * 1.4, 0.0, 1.0)
                    if y >= 672 and 274 <= x <= 368:
                        w_fill = max(w_fill, 1.0)
                    col = (cL * (1.0 - ts) + cR * ts) * hood_shadow
                    inpaint_mask[y, x] = w_fill
                    body[y, x, :3] = body[y, x, :3] * (1.0 - w_fill) + col * w_fill
                    body[y, x, 3] = max(body[y, x, 3], 255.0 * w_fill)

    # Restore crisp ribbed hoodie hem top outline, vertical ribs, & bottom outline
    outline_col = np.array([55.0, 22.0, 68.0])
    rib_fill_col = np.array([142.0, 88.0, 190.0])
    rib_line_col = np.array([104.0, 58.0, 148.0])
    for x in range(268, 375):
        y_top = poly_y(rib_top_pts, x)
        y_bot = poly_y(rib_bot_pts, x)
        for y in range(int(y_top) - 3, int(y_bot) + 5):
            if inpaint_mask[y, x] < 0.2:
                continue
            if abs(y - y_top) <= 1.2:
                d = abs(y - y_top) / 1.4
                w_out = max(0.0, 1.0 - d * 0.75)
                body[y, x, :3] = outline_col * w_out + rib_fill_col * (1.0 - w_out)
            elif abs(y - (y_bot - 1.5)) <= 1.7:
                body[y, x, :3] = outline_col
            elif y_top < y < y_bot - 2.0:
                base = rib_fill_col.copy()
                if y - y_top < 3.5:
                    base = np.array([152.0, 98.0, 198.0])
                elif y_bot - y < 6.0:
                    base = np.array([130.0, 78.0, 178.0])
                if (x - 270) % 15 <= 1:
                    base = base * 0.45 + rib_line_col * 0.55
                body[y, x, :3] = base

    for x in range(285, 355):
        y_bot = poly_y(rib_bot_pts, x)
        for y in range(int(y_bot) + 2, 765):
            body[y, x, 3] = 0.0

    # =========================================================================
    # 4. SAVE PADDED CANVASES (`698x1010`, padding +80px L/R, +8px top, +9px bot)
    # =========================================================================
    PAD_X = 80
    PAD_TOP = 8
    CW = w + PAD_X * 2   # 698
    CH = h + PAD_TOP + 9 # 1010

    def pad_save(arr_in, name):
        src_im = Image.fromarray(np.clip(arr_in, 0, 255).astype(np.uint8))
        out = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        out.paste(src_im, (PAD_X, PAD_TOP))
        out.save(RIG_DIR / name)
        return out

    body_p = pad_save(body, "side_sprint_body.png")
    arm_p = pad_save(arm, "side_sprint_arm.png")
    leg_p = pad_save(leg, "side_sprint_leg.png")
    ref_p = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    ref_p.paste(src, (PAD_X, PAD_TOP))

    def shade(im, fac=0.80):
        a = np.array(im, dtype=np.float32)
        a[:, :, :3] *= fac
        return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

    arm_b = shade(arm_p, 0.78)
    leg_b = shade(leg_p, 0.80)

    SHOULDER = (324 + PAD_X, 530 + PAD_TOP)
    HIP = (332 + PAD_X, 720 + PAD_TOP)
    BODY_MID = (340 + PAD_X, 680 + PAD_TOP)

    def rot_around(im, pivot_xy, angle_deg, dx=0.0, dy=0.0):
        rot = im.rotate(angle_deg, resample=Image.BICUBIC, center=pivot_xy)
        out = Image.new("RGBA", im.size, (0, 0, 0, 0))
        out.paste(rot, (int(round(dx)), int(round(dy))), rot)
        return out

    def render_pose(legF_deg, legB_deg, armF_deg, armB_deg, body_lean_deg, bob_y):
        canvas = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        canvas.alpha_composite(rot_around(arm_b, SHOULDER, armB_deg, dx=22, dy=bob_y - 2))
        canvas.alpha_composite(rot_around(leg_b, HIP, legB_deg, dx=8, dy=bob_y))
        canvas.alpha_composite(rot_around(leg_p, HIP, legF_deg, dx=0, dy=bob_y))
        canvas.alpha_composite(rot_around(body_p, BODY_MID, body_lean_deg, dx=0, dy=bob_y))
        canvas.alpha_composite(rot_around(arm_p, SHOULDER, armF_deg, dx=0, dy=bob_y))
        return canvas

    poses = [
        ("Ref Static", ref_p),
        ("Torso Infill Check", body_p),
        ("Run: R Forward", render_pose(+32, -28, -30, +34, -8, -8)),
        ("Run: Passing Lift", render_pose(+14, +24, -6, +8, -9, -18)),
        ("Run: L Forward", render_pose(-28, +32, +34, -30, -8, -6)),
    ]

    pw, ph = 390, 564
    sheet = Image.new("RGBA", (pw * len(poses) + 40, ph + 70), (244, 240, 250, 255))
    draw = ImageDraw.Draw(sheet)
    for i, (label, pim) in enumerate(poses):
        x0 = 20 + i * pw
        draw.line([(x0 + 20, ph + 28), (x0 + pw - 20, ph + 28)], fill=(170, 145, 200, 255), width=2)
        scaled = pim.resize((pw, ph), Image.LANCZOS)
        sheet.alpha_composite(scaled, (x0, 34))
        draw.text((x0 + 115, 10), label, fill=(62, 28, 76, 255))

    sheet.save(QA_DIR / "qa_v15_sprint_contact.png")
    print("Saved polished 698x1010 sprint layers & contact sheet!")


if __name__ == "__main__":
    build_layers()
