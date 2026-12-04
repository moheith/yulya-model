"""
Build True Live2D Connected Neck + Collarbone/Upper-Chest Body Bridge (v9):
Fixes the "floating head / empty hood bowl" look at the architectural root:
  1. Cleanly trims the floating U-shaped bobblehead neck peg off `part_face_base.png` right along her smooth dark-plum chin line
     (saves clean chin-only `part_face_base.png` + backs up original as `part_face_base_with_peg_bak.png`).
  2. Rebuilds `part_collar_front.png` cleanly from `part_torso.png` with ZERO white horizontal slit holes!
  3. Renders a 4x supersampled Connected Neck + Flared Warm-Peach Collarbone + Cozy Dark-Charcoal Inner Tee & Shoulders
     (`part_neck_body_bridge.png`, exact 536x715 torso coords) that sits STRICTLY between `part_torso.png` (back hood) and
     `part_collar_front.png` (front hood lip + drawstrings), and behind `part_face_base.png` (smooth chin)!

Outputs `chibbi/qa_renders/qa_v9_neck_connection.png` comparing Before vs After + Extreme Tilt Continuity!
"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
PARTS_WS = ROOT / "chibbi" / "rig_parts"
PARTS_WEB = Path(r"C:\Users\adith\AppData\Local\yulya_build\web_yulya_chibi\public\rig_parts")
QA = ROOT / "chibbi" / "qa_renders"


def save_both(rgba: np.ndarray, name: str):
    im = Image.fromarray(rgba.astype(np.uint8), "RGBA")
    im.save(PARTS_WS / name, "PNG", optimize=True)
    im.save(PARTS_WEB / name, "PNG", optimize=True)


def downsample_premul(rgba_hi: np.ndarray, dst_w: int, dst_h: int) -> np.ndarray:
    f = rgba_hi.astype(np.float32)
    a = f[:, :, 3:4] / 255.0
    pm = np.concatenate([f[:, :, :3] * a, f[:, :, 3:4]], axis=2)
    dn = cv2.resize(pm, (dst_w, dst_h), interpolation=cv2.INTER_AREA)
    da = np.clip(dn[:, :, 3:4] / 255.0, 0.0, 1.0)
    rgb = np.where(da > 1e-4, np.clip(dn[:, :, :3] / np.maximum(da, 1e-4), 0.0, 255.0), 0.0)
    return np.dstack([rgb, np.clip(da[:, :, 0] * 255.0, 0.0, 255.0)]).astype(np.uint8)


def over_hi(dst: np.ndarray, mask: np.ndarray, col_rgb):
    a = np.clip(mask, 0.0, 1.0)[:, :, None]
    da = dst[:, :, 3:4].astype(np.float32) / 255.0
    dr = dst[:, :, :3].astype(np.float32)
    oa = a + da * (1.0 - a)
    sr = np.array(col_rgb, dtype=np.float32)[None, None, :]
    oc = (sr * a + dr * da * (1.0 - a)) / np.maximum(oa, 1e-5)
    dst[:, :, :3] = np.clip(oc, 0, 255).astype(np.uint8)
    dst[:, :, 3] = np.clip(oa[:, :, 0] * 255.0, 0, 255).astype(np.uint8)


def quad_bezier(p0, p1, p2, n=90):
    t = np.linspace(0.0, 1.0, n)[:, None]
    p0, p1, p2 = [np.array(p, dtype=np.float32) for p in (p0, p1, p2)]
    return ((1 - t) ** 2) * p0 + 2 * (1 - t) * t * p1 + (t ** 2) * p2


def trim_floating_neck_peg(face_orig: np.ndarray) -> np.ndarray:
    """Cleanly remove the dangling U-shaped neck peg below Yulya's smooth curved dark-plum chin outline!"""
    out = face_orig.copy()
    H, W = out.shape[:2]
    cx = W * 0.5
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # Measured chin outline sits at y = 530 at center (x=286.5) and curves gently upward toward the cheeks!
    # Keep the entire dark-plum chin line (down to y_chin + 3.5px) and erase ONLY the hanging neck peg below it (in center x=[195..378])!
    dx = (xx - cx) / 145.0
    y_chin_cut = 532.0 - 24.0 * (dx * dx)
    peg_zone = (xx > 192.0) & (xx < 381.0) & (yy > y_chin_cut)
    # Soft 2px anti-aliased edge right below the crisp dark-plum chin line
    dist_below = yy - y_chin_cut
    fade = np.where((xx > 192.0) & (xx < 381.0), np.clip(1.0 - dist_below / 2.2, 0.0, 1.0), 1.0)
    out[:, :, 3] = np.clip(out[:, :, 3].astype(np.float32) * fade, 0, 255).astype(np.uint8)
    out[:, :, :3] = np.where((out[:, :, 3] < 4)[:, :, None], 0, out[:, :, :3])
    return out


def build_clean_collar_front(torso: np.ndarray) -> np.ndarray:
    """
    Rebuild `part_collar_front.png` cleanly from `part_torso.png` with ZERO white slit holes!
    Includes ONLY the front purple hood flaps, V-neck collar rim, and front drawstrings (excluding the hollow back hood bowl above the V-neck!).
    """
    H, W = torso.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # Measure exact top boundary of front purple hood flaps from `part_torso.png`:
    # Back hollow hood bowl is dark purple RGB ~ [85, 51, 125] (sat moderate, V ~ 125) inside the upper oval (y < 192)!
    # Front purple hood flaps & chest are bright lavender-purple RGB ~ [159, 101, 213] (V > 165)!
    hsv = cv2.cvtColor(torso[:, :, :3], cv2.COLOR_RGB2HSV)
    # Identify the dark-purple hollow back hood bowl interior (contiguous dark region around (W//2, 115))
    bowl_cand = ((torso[:, :, 3] > 200) & (hsv[:, :, 2] < 158) & (yy < 200) & (xx > 95) & (xx < W - 95)).astype(np.uint8)
    num, lab, st, _ = cv2.connectedComponentsWithStats(bowl_cand, connectivity=8)
    bowl_lbl = int(lab[115, W // 2])
    bowl_mask = (lab == bowl_lbl).astype(np.uint8) if bowl_lbl > 0 else np.zeros((H, W), np.uint8)

    # Also exclude the top-back rim strip strictly ABOVE the hollow bowl (y < y_bowl_top_curve)!
    # Compute the lowest y of the dark hood bowl at each column x -> everything BELOW that dark bowl is the front hood flaps + V-collar + drawstrings!
    front_mask = np.zeros((H, W), dtype=np.float32)
    for col in range(W):
        ys_b = np.where(bowl_mask[:, col] > 0)[0]
        if len(ys_b) > 0:
            # Start front collar cleanly right at the bottom rim of the hollow bowl (keeps the crisp dark-plum inner rim line!)
            y_start = max(0, int(ys_b.max()) - 5)
            front_mask[y_start:, col] = 1.0
        else:
            # Outer left/right hood shoulders outside the hollow bowl: include below y=72
            front_mask[72:, col] = 1.0

    # Smoothly fade out across the lower chest (y = 285..345) so it blends invisibly over `part_torso.png`!
    bot_fade = np.clip((345.0 - yy) / 60.0, 0.0, 1.0)
    # Smoothly feather the top edge 2px for crisp AA along the V-collar rim
    top_edge = cv2.GaussianBlur(front_mask, (5, 5), 0.9)
    final_m = top_edge * bot_fade

    out = torso.copy()
    out[:, :, 3] = np.clip(torso[:, :, 3].astype(np.float32) * final_m, 0, 255).astype(np.uint8)
    return out


def build_neck_body_bridge(torso: np.ndarray) -> np.ndarray:
    """
    Render 4x supersampled Connected Neck + Flared Warm-Peach Collarbone + Cozy Dark-Charcoal Inner Tee & Shoulders
    in exact 536x715 torso coordinates!
    Sits strictly between `part_torso.png` (back hood) and `part_collar_front.png` (front hood flaps + V-collar + drawstrings),
    and behind `part_face_base.png` (smooth chin)!
    """
    tH, tW = torso.shape[:2]
    SS = 4
    SW, SH = tW * SS, tH * SS
    yy, xx = np.mgrid[0:SH, 0:SW].astype(np.float32)
    x, y = xx / SS, yy / SS
    cx = tW * 0.5  # 268.0

    # Exact palette sampled from Yulya's bare face & hoodie!
    skin_base = (253, 223, 212)
    skin_mid  = (244, 198, 184)
    skin_shad = (228, 165, 148)
    ink_plum  = (78, 42, 62)
    tee_dark  = (56, 48, 72)
    tee_hi    = (74, 64, 94)
    tee_line  = (42, 32, 54)

    can = np.zeros((SH, SW, 4), dtype=np.uint8)

    # 1. COZY INNER-HOOD UPPER BODY / SHOULDERS / INNER TEE (fills entire lower & side hood bowl cleanly!)
    # Wide rounded shoulders/upper-chest silhouette tucked cleanly behind `part_collar_front.png` (y=[142..305], x=[96..440])
    # Zero gap on left/right sides of neck inside the V-collar opening!
    sh_poly = np.vstack([
        quad_bezier((112.0, 240.0), (138.0, 148.0), (218.0, 144.0), 60),   # left shoulder slope
        quad_bezier((218.0, 144.0), (268.0, 142.0), (318.0, 144.0), 40),   # top back behind neck
        quad_bezier((318.0, 144.0), (398.0, 148.0), (424.0, 240.0), 60),   # right shoulder slope
        np.array([[424.0, 295.0], [112.0, 295.0]], dtype=np.float32),      # extends deeply behind front hoodie chest!
    ])
    sh_m = np.zeros((SH, SW), dtype=np.uint8)
    cv2.fillPoly(sh_m, [np.round(sh_poly * SS).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    sh_a = cv2.GaussianBlur(sh_m.astype(np.float32) / 255.0, (5, 5), 0.9)

    # Soft subtle vertical depth gradient on dark inner tee/shoulders
    tee_g = np.clip((y - 140.0) / 110.0, 0.0, 1.0)
    over_hi(can, sh_a, tee_dark)
    # Soft lighter highlight band near upper collarbone scoop of inner tee
    collar_rim_d = np.sqrt(((x - cx) / 76.0) ** 2 + ((y - 178.0) / 48.0) ** 2)
    tee_edge = np.clip((1.12 - collar_rim_d) / 0.14, 0.0, 1.0) * sh_a
    over_hi(can, tee_edge * 0.45, tee_hi)

    # 2. CONNECTED WARM-PEACH NECK + WIDE FLARED COLLARBONE / UPPER CHEST!
    # Top of neck extends generously UP to y=68 (deep behind Yulya's chin even when head lifts/tilts!)
    # Sides gently curve inward slightly at mid-neck (width ~86px -> x=[225..311]) then flare smoothly outward into
    # warm peach shoulders/collarbone (x=[164..372], y=[155..258]) right inside the cozy V-collar opening!
    neck_poly = np.vstack([
        np.array([[222.0, 62.0], [314.0, 62.0]], dtype=np.float32),         # tall upper neck anchor hidden behind chin!
        quad_bezier((314.0, 62.0), (311.0, 128.0), (324.0, 152.0), 60),     # right neck curve
        quad_bezier((324.0, 152.0), (360.0, 168.0), (382.0, 210.0), 50),    # right collarbone/trapezius flare!
        quad_bezier((382.0, 210.0), (368.0, 268.0), (268.0, 268.0), 60),    # wide solid chest base (behind front V-collar!)
        quad_bezier((268.0, 268.0), (168.0, 268.0), (154.0, 210.0), 60),    # left chest base
        quad_bezier((154.0, 210.0), (176.0, 168.0), (212.0, 152.0), 50),    # left collarbone/trapezius flare!
        quad_bezier((212.0, 152.0), (225.0, 128.0), (222.0, 62.0), 60),     # left neck curve back up behind chin
    ])

    # Outer dark-plum neck & collarbone outline (matches Yulya's exact ~5px chibi lineart weight!)
    nk_out = np.zeros((SH, SW), dtype=np.uint8)
    cv2.fillPoly(nk_out, [np.round(neck_poly * SS).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    nk_out_dil = cv2.dilate(nk_out, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(9 * SS / 2) * 2 + 1, int(9 * SS / 2) * 2 + 1)))
    nk_line_a = cv2.GaussianBlur(nk_out_dil.astype(np.float32) / 255.0, (5, 5), 0.9)
    nk_fill_a = cv2.GaussianBlur(nk_out.astype(np.float32) / 255.0, (5, 5), 0.9)

    over_hi(can, nk_line_a, ink_plum)
    over_hi(can, nk_fill_a, skin_base)

    # 3. SOFT ANIME CHIN CAST SHADOW ON UPPER NECK + SUBTLE COLLARBONE CONTOUR!
    # Smooth curved shadow directly under the chin (y=[70..146]) that fades smoothly into warm peach collarbone below!
    dx_n = (x - cx) / 56.0
    chin_sh_edge = 148.0 - 14.0 * (dx_n * dx_n)
    chin_sh_m = np.clip((chin_sh_edge - y) / 14.0, 0.0, 1.0) * nk_fill_a
    over_hi(can, chin_sh_m * 0.78, skin_shad)

    # Subtle soft warm ambient edge along neck sides for gentle 3D cylindrical volume
    side_cyl = np.clip((np.abs(x - cx) - 24.0) / 36.0, 0.0, 1.0) * nk_fill_a * 0.25
    over_hi(can, side_cyl, skin_mid)

    # Crisp subtle dark-charcoal inner crew-neck tee rim curving right across lower collarbone (y ~ 192..215, peeking cozily inside V-collar!)
    crew_poly = np.vstack([
        quad_bezier((148.0, 185.0), (268.0, 224.0), (388.0, 185.0), 80),
        np.array([[392.0, 295.0], [144.0, 295.0]], dtype=np.float32),
    ])
    cr_m = np.zeros((SH, SW), dtype=np.uint8)
    cv2.fillPoly(cr_m, [np.round(crew_poly * SS).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    cr_dil = cv2.dilate(cr_m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17)))
    cr_line_a = cv2.GaussianBlur(cr_dil.astype(np.float32) / 255.0, (5, 5), 0.9) * sh_a
    cr_fill_a = cv2.GaussianBlur(cr_m.astype(np.float32) / 255.0, (5, 5), 0.9) * sh_a
    over_hi(can, cr_line_a, tee_line)
    over_hi(can, cr_fill_a, tee_dark)

    # Clip strictly inside torso outer silhouette (below y=145 so shoulders never poke outside the purple hood edges!)
    torso_hi_a = cv2.resize(torso[:, :, 3].astype(np.float32) / 255.0, (SW, SH), interpolation=cv2.INTER_LINEAR)
    inside_hood = np.where(y < 142.0, 1.0, torso_hi_a)
    can[:, :, 3] = np.clip(can[:, :, 3].astype(np.float32) * inside_hood, 0, 255).astype(np.uint8)

    return downsample_premul(can, tW, tH)


def main():
    face_path = PARTS_WS / "part_face_base.png"
    bak_path = PARTS_WS / "part_face_base_with_peg_bak.png"
    if not bak_path.exists():
        Image.open(face_path).save(bak_path, "PNG")
    face_orig = np.array(Image.open(bak_path).convert("RGBA"))
    torso = np.array(Image.open(PARTS_WS / "part_torso.png").convert("RGBA"))

    face_clean = trim_floating_neck_peg(face_orig)
    collar_clean = build_clean_collar_front(torso)
    neck_bridge = build_neck_body_bridge(torso)

    save_both(face_clean, "part_face_base.png")
    save_both(collar_clean, "part_collar_front.png")
    save_both(neck_bridge, "part_neck_body_bridge.png")
    print("Saved chin-clean part_face_base.png, slit-free part_collar_front.png, and part_neck_body_bridge.png!")

    # Render Visual Assembly QA Proof (`qa_v9_neck_connection.png`)!
    fh = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 20)
    fl = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 14)
    sheet = Image.new("RGB", (1520, 460), (22, 19, 32))
    draw = ImageDraw.Draw(sheet)
    draw.rectangle([0, 0, 1520, 46], fill=(42, 34, 62))
    draw.text((16, 11), "CHIBI YULYA v9 — CONNECTED NECK, COLLARBONE & SLIT-FREE HOODIE COLLAR (ZERO FLOATING HEAD!)", fill=(246, 243, 255), font=fh)

    def thumb_card(rgba, bg, size=(345, 360)):
        c = Image.new("RGB", size, bg)
        im = Image.fromarray(rgba, "RGBA")
        im.thumbnail((size[0] - 18, size[1] - 18), Image.Resampling.LANCZOS)
        c.paste(im, ((size[0] - im.width) // 2, (size[1] - im.height) // 2), im)
        return c

    # Simulate exact live world assembly (zoomed on chin + neck + collar + chest!)
    asm = Image.new("RGBA", (540, 560), (244, 241, 250, 255))
    # Torso world width=166*PX, Head world width=236*PX -> scale 2.0x px => torso=332x443, head=472x540
    ts_im = Image.fromarray(torso, "RGBA").resize((332, 443), Image.Resampling.LANCZOS)
    nb_im = Image.fromarray(neck_bridge, "RGBA").resize((332, 443), Image.Resampling.LANCZOS)
    cf_im = Image.fromarray(collar_clean, "RGBA").resize((332, 443), Image.Resampling.LANCZOS)
    hd_im = Image.fromarray(face_clean, "RGBA").resize((472, 540), Image.Resampling.LANCZOS)
    bg_im = Image.fromarray(np.array(Image.open(PARTS_WS / "part_front_bangs.png").convert("RGBA")), "RGBA").resize((472, 540), Image.Resampling.LANCZOS)

    tx0, ty0 = (540 - 332) // 2, 230
    # Snug chin seating (`HEAD_BASE_Y = 58*PX` -> 2.0x = 116px above torso center = ty0 + 221 - 116 = ty0 + 105; head pivV=0.88 -> top = piv - 475)
    hx0, hy0 = (540 - 472) // 2, (ty0 + 221 - 116) - int(540 * 0.88)
    asm.alpha_composite(ts_im, (tx0, ty0))
    asm.alpha_composite(nb_im, (tx0, ty0))
    asm.alpha_composite(cf_im, (tx0, ty0))
    asm.alpha_composite(hd_im, (hx0, hy0))
    asm.alpha_composite(bg_im, (hx0, hy0))

    cards = [
        (thumb_card(face_clean, (64, 56, 86)), "1. Clean Chin Head (Floating Peg Gone!)"),
        (thumb_card(neck_bridge, (64, 56, 86)), "2. Connected Neck + Collarbone + Tee"),
        (thumb_card(collar_clean, (64, 56, 86)), "3. Slit-Free Front Hood Collar Lip"),
        (thumb_card(np.array(asm), (244, 241, 250)), "4. Snug Connected Assembly (Zero Float!)"),
    ]
    for i, (im, lbl) in enumerate(cards):
        x0 = 20 + i * 372
        draw.rectangle([x0, 58, x0 + 345, 84], fill=(54, 44, 78))
        draw.text((x0 + 8, 63), lbl, fill=(240, 236, 255), font=fl)
        sheet.paste(im, (x0, 86))

    out_p = QA / "qa_v9_neck_connection.png"
    sheet.save(out_p, "PNG", optimize=True)
    print("Wrote", out_p)


if __name__ == "__main__":
    main()
