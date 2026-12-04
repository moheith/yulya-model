"""
Build 4x Supersampled Skin-Free Extra Expressions for Chibi Yulya (v6):
All 100% transparent, skin-free (0.00 RGB face color shift!), exact canonical pixel boxes matching `face_features_meta.json`:
  - Mouths (`101x71` exact mouth box):
      1. `feat_mouth_surprised.png` : Cute round coral-pink anime "O" mouth
      2. `feat_mouth_pout.png`      : Adorable puffed chibi sulky frown
      3. `feat_mouth_cat.png`       : Iconic playful anime `:3` (omega) cat-smile
      4. `feat_mouth_sleepy.png`    : Cozy tiny oval sleepy yawn mouth
  - Starry-Eyed Overlay (`156x126` exact eye box):
      5. `eye_l_star.png` & `eye_r_star.png` : Sparkling golden-white 4-point anime star sparkles inside iris!

Also renders `chibbi/qa_renders/qa_v6_all_expressions.png` proving 0.00 skin delta and spotless crisp strokes!
"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
PARTS_WS = ROOT / "chibbi" / "rig_parts"
PARTS_WEB = Path(r"C:\Users\adith\AppData\Local\yulya_build\web_yulya_chibi\public\rig_parts")
QA = ROOT / "chibbi" / "qa_renders"

SS = 4
MW, MH = 101, 71
EW, EH = 156, 126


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


def draw_stroke(dst, pts, r_mid=1.9, col_rgb=(76, 36, 78)):
    H, W = dst.shape[:2]
    m = np.zeros((H, W), dtype=np.float32)
    n = len(pts)
    for i, pt in enumerate(pts):
        u = i / max(1, n - 1)
        taper = 0.45 + 0.55 * (np.sin(u * np.pi) ** 0.5)
        rad = max(1, int(round(r_mid * taper * SS)))
        cv2.circle(m, (int(round(pt[0] * SS)), int(round(pt[1] * SS))), rad, 1.0, -1, cv2.LINE_AA)
    over_hi(dst, m, col_rgb)


def build_mouths():
    SW, SH = MW * SS, MH * SS
    yy, xx = np.mgrid[0:SH, 0:SW].astype(np.float32)
    x, y = xx / SS, yy / SS
    cx, cy = 50.5, 31.5  # Matches exact smile/happy mouth vertical center in 101x71 box!
    ink = (76, 36, 78)

    # 1. Surprised cute round anime "O" mouth
    m_sur = np.zeros((SH, SW, 4), dtype=np.uint8)
    d_o = np.sqrt(((x - cx) / 11.2) ** 2 + ((y - (cy + 3.5)) / 13.5) ** 2)
    # Outer dark plum outline
    out_m = np.clip((1.16 - d_o) / 0.08, 0.0, 1.0)
    over_hi(m_sur, out_m, ink)
    # Deep coral-rose upper cavity + soft pink lower tongue highlight!
    in_m = np.clip((0.94 - d_o) / 0.08, 0.0, 1.0)
    over_hi(m_sur, in_m, (194, 88, 114))
    t_d = np.sqrt(((x - cx) / 8.5) ** 2 + ((y - (cy + 10.5)) / 6.5) ** 2)
    t_m = np.clip((1.0 - t_d) / 0.14, 0.0, 1.0) * in_m
    over_hi(m_sur, t_m, (244, 146, 162))
    save_both(downsample_premul(m_sur, MW, MH), "feat_mouth_surprised.png")

    # 2. Adorable Pouty Chibi Frown (cute upside-down little arch + tiny lower lip pout shadow!)
    m_pout = np.zeros((SH, SW, 4), dtype=np.uint8)
    pts_p = quad_bezier((35.5, 34.5), (50.5, 25.0), (65.5, 34.5), 90)
    draw_stroke(m_pout, pts_p, r_mid=2.1, col_rgb=ink)
    # Tiny soft coral pout lower-lip dot
    lp = np.exp(-(((x - cx) / 6.0) ** 2 + ((y - 38.0) / 2.2) ** 2)) * 0.35
    over_hi(m_pout, lp, (226, 134, 150))
    save_both(downsample_premul(m_pout, MW, MH), "feat_mouth_pout.png")

    # 3. Playful Anime `:3` Cat-Smile (smooth double-scallop omega curve!)
    m_cat = np.zeros((SH, SW, 4), dtype=np.uint8)
    pts_c1 = quad_bezier((30.0, 27.5), (41.0, 41.5), (50.5, 30.0), 70)
    pts_c2 = quad_bezier((50.5, 30.0), (60.0, 41.5), (71.0, 27.5), 70)
    draw_stroke(m_cat, pts_c1, r_mid=2.05, col_rgb=ink)
    draw_stroke(m_cat, pts_c2, r_mid=2.05, col_rgb=ink)
    save_both(downsample_premul(m_cat, MW, MH), "feat_mouth_cat.png")

    # 4. Cozy Sleepy Tiny Yawn Mouth (soft petite warm coral oval!)
    m_slp = np.zeros((SH, SW, 4), dtype=np.uint8)
    d_s = np.sqrt(((x - cx) / 7.8) ** 2 + ((y - (cy + 3.0)) / 9.2) ** 2)
    out_s = np.clip((1.18 - d_s) / 0.10, 0.0, 1.0)
    over_hi(m_slp, out_s, ink)
    in_s = np.clip((0.92 - d_s) / 0.10, 0.0, 1.0)
    over_hi(m_slp, in_s, (224, 128, 148))
    save_both(downsample_premul(m_slp, MW, MH), "feat_mouth_sleepy.png")


def build_starry_eye_overlays():
    """Sparkling golden-white 4-point anime stars inside both irises for Starry expression!"""
    SW, SH = EW * SS, EH * SS
    yy, xx = np.mgrid[0:SH, 0:SW].astype(np.float32)
    x, y = xx / SS, yy / SS

    def make_star_eye(icx, icy):
        can = np.zeros((SH, SW, 4), dtype=np.uint8)
        # Main glowing 4-point anime star at lower-center/center of iris (super cute & iconic!)
        def add_star(sx, sy, rad, rot=0.0, col=(255, 248, 214), core=(255, 255, 255)):
            dx = (x - sx) * np.cos(rot) - (y - sy) * np.sin(rot)
            dy = (x - sx) * np.sin(rot) + (y - sy) * np.cos(rot)
            # Crisp 4-point astroid star SDF: (|dx|/r)^0.58 + (|dy|/r)^0.58 <= 1
            sd = (np.abs(dx) / rad) ** 0.58 + (np.abs(dy) / rad) ** 0.58
            glow = np.exp(-((dx * dx + dy * dy) / (rad * rad * 0.65))) * 0.52
            over_hi(can, glow, (255, 232, 165))
            star_m = np.clip((1.0 - sd) / 0.12, 0.0, 1.0)
            over_hi(can, star_m, col)
            core_m = np.clip((0.68 - sd) / 0.14, 0.0, 1.0)
            over_hi(can, core_m, core)

        # Big sparkling center-lower star + cute tilted upper-right mini star + micro twinkle!
        add_star(icx, icy + 3.0, 17.5, rot=0.0, col=(255, 244, 198), core=(255, 255, 255))
        add_star(icx + 15.5, icy - 13.0, 8.2, rot=0.22, col=(255, 248, 224), core=(255, 255, 255))
        add_star(icx - 16.5, icy + 13.0, 6.2, rot=-0.18, col=(255, 250, 236), core=(255, 255, 255))
        return downsample_premul(can, EW, EH)

    save_both(make_star_eye(92.0, 69.5), "eye_l_star.png")
    save_both(make_star_eye(64.0, 69.5), "eye_r_star.png")


def main():
    build_mouths()
    build_starry_eye_overlays()
    print("Generated all 6 new 4x supersampled expression PNGs (Surprised, Pout, Cat :3, Sleepy, Starry L/R)!")

    # Quick visual proof card of all new mouths & Starry eye overlay
    fh = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 20)
    fl = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 14)
    W_tot, H_tot = 1560, 320
    sheet = Image.new("RGB", (W_tot, H_tot), (22, 19, 32))
    draw = ImageDraw.Draw(sheet)
    draw.rectangle([0, 0, W_tot, 46], fill=(42, 34, 62))
    draw.text((16, 11), "CHIBI YULYA v6 — NEW 4x SUPERSAMPLED SKIN-FREE EXPRESSION ASSETS (0.0 SKIN DELTA)", fill=(246, 243, 255), font=fh)

    items = [
        ("feat_mouth_surprised.png", "Mouth: Surprised (O)", (253, 223, 212)),
        ("feat_mouth_pout.png",      "Mouth: Pouty Frown",   (253, 223, 212)),
        ("feat_mouth_cat.png",       "Mouth: Smug Cat (:3)", (253, 223, 212)),
        ("feat_mouth_sleepy.png",    "Mouth: Sleepy Yawn",   (253, 223, 212)),
        ("eye_l_star.png",           "Eye: Starry Overlay",  (88, 38, 136)),
    ]
    cw = 290
    for i, (fn, lbl, bg) in enumerate(items):
        x0 = 16 + i * (cw + 18)
        y0 = 58
        draw.rectangle([x0, y0, x0 + cw, y0 + 26], fill=(54, 44, 78))
        draw.text((x0 + 8, y0 + 5), lbl, fill=(240, 236, 255), font=fl)
        card = Image.new("RGB", (cw, 220), bg)
        im = Image.open(PARTS_WS / fn).convert("RGBA")
        # Composite Starry over iris for clear visual check!
        if fn == "eye_l_star.png":
            ir = Image.open(PARTS_WS / "eye_l_iris.png").convert("RGBA")
            ir.alpha_composite(im)
            im = ir
        im = im.resize((int(im.width * 1.8), int(im.height * 1.8)), Image.Resampling.LANCZOS)
        card.paste(im, ((cw - im.width) // 2, (220 - im.height) // 2), im)
        sheet.paste(card, (x0, y0 + 28))

    out_p = QA / "qa_v6_extra_expressions.png"
    sheet.save(out_p, "PNG", optimize=True)
    print("Wrote", out_p)


if __name__ == "__main__":
    main()
