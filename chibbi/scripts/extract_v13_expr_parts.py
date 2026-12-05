"""
Extract & defringe the 6 studio-illustrated Live2D Expression & Reaction FX sprites
from `live2d_expression_fx_sheet_1796461505104.jpg`:
  - `feat_eye_squint_l.png`, `feat_eye_squint_r.png` (Comic `>` `<` panic squint eyes + blush ticks)
  - `feat_eye_dizzy.png`                             (Spinning `@` spiral dizzy eye)
  - `feat_eye_heart.png`                             (Glossy lavender-pink heart pupil overlay)
  - `fx_sweatdrop.png`                               (Floating glossy blue anime sweatdrop)
  - `feat_eye_tear_l.png`, `feat_eye_tear_r.png`     (Sparkling crescent teardrop puddle + falling tear)

Saves to BOTH `chibbi/rig_parts/` and `chibbi/web_yulya_chibi/public/rig_parts/`, plus `qa_v13_expr_parts.png`.
"""
import shutil
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
SRC = Path(r"C:\Users\adith\.gemini\antigravity\brain\babbd012-2435-4769-b8a4-bf822f8c1346\live2d_expression_fx_sheet_1796461505104.jpg")
SHEETS = ROOT / "chibbi" / "rig_sheets"
PARTS = ROOT / "chibbi" / "rig_parts"
PUBLIC = ROOT / "chibbi" / "web_yulya_chibi" / "public" / "rig_parts"
QA = ROOT / "chibbi" / "qa_renders"


def defringe_and_bleed_rgb(rgba: np.ndarray, bleed_iters: int = 10) -> np.ndarray:
    out = rgba.copy()
    alpha = out[:, :, 3]
    solid = alpha >= 230
    if not solid.any():
        return out
    rgb = out[:, :, :3].copy()
    valid = solid.astype(np.uint8)
    work = rgb.copy()
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    for _ in range(bleed_iters):
        if valid.all():
            break
        dil_v = cv2.dilate(valid, kernel)
        ring = (dil_v > 0) & (valid == 0)
        if not ring.any():
            break
        for ch in range(3):
            num = cv2.blur((work[:, :, ch].astype(np.float32) * valid), (3, 3))
            den = cv2.blur(valid.astype(np.float32), (3, 3))
            fill = np.clip(num / np.maximum(den, 1e-5), 0, 255).astype(np.uint8)
            work[:, :, ch] = np.where(ring, fill, work[:, :, ch])
        valid = dil_v
    out[:, :, :3] = np.where(solid[:, :, None], rgb, work)
    out[:, :, 3] = np.where(alpha < 18, 0, alpha)
    return out


def extract_cell(rgb: np.ndarray, mode: str = "flood", pad: int = 10) -> np.ndarray:
    """
    mode='flood' : flood-fill white background from outer edges (preserves interior white highlights/sparkles!)
    mode='unwhite': unmultiply white background smoothly (ideal for open strokes like `>`, `<`, and soft glow `@`)
    """
    H, W = rgb.shape[:2]
    dist = np.sqrt(
        (255.0 - rgb[:, :, 0].astype(np.float32)) ** 2
        + (255.0 - rgb[:, :, 1].astype(np.float32)) ** 2
        + (255.0 - rgb[:, :, 2].astype(np.float32)) ** 2
    )
    if mode == "unwhite":
        # Smooth alpha derived from distance to pure white (keeps delicate pink ticks & soft lavender glow!)
        alpha = np.clip((dist - 10.0) / 55.0 * 255.0, 0.0, 255.0)
        # Un-premultiply against white so soft lavender glow & pink ticks keep rich color over peach skin!
        af = np.maximum(alpha / 255.0, 1e-4)[:, :, None]
        unm = np.clip((rgb.astype(np.float32) - 255.0 * (1.0 - af)) / af, 0, 255).astype(np.uint8)
        rgba = np.dstack([np.where((alpha > 14)[:, :, None], unm, rgb), alpha.astype(np.uint8)])
    else:
        bg_cand = (dist < 28.0).astype(np.uint8)
        ff = bg_cand.copy()
        mask = np.zeros((H + 2, W + 2), dtype=np.uint8)
        for sx, sy in [(0, 0), (W - 1, 0), (0, H - 1), (W - 1, H - 1), (W // 2, 0), (W // 2, H - 1)]:
            if ff[sy, sx] == 1:
                cv2.floodFill(ff, mask, (sx, sy), 2)
        is_bg = (ff == 2)
        edge_ring = (cv2.dilate(is_bg.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & (~is_bg)
        alpha = np.where(is_bg, 0.0, 255.0).astype(np.float32)
        alpha = np.where(edge_ring, np.clip((dist - 10.0) / 48.0 * 255.0, 0.0, 255.0), alpha)
        rgba = np.dstack([rgb, np.clip(alpha, 0, 255).astype(np.uint8)])
        rgba = defringe_and_bleed_rgb(rgba, bleed_iters=10)

    ys, xs = np.where(rgba[:, :, 3] > 22)
    x0, x1 = max(0, int(xs.min()) - pad), min(W, int(xs.max()) + pad + 1)
    y0, y1 = max(0, int(ys.min()) - pad), min(H, int(ys.max()) + pad + 1)
    return rgba[y0:y1, x0:x1]


def save_both(rgba: np.ndarray, name: str):
    im = Image.fromarray(rgba, "RGBA")
    im.save(PARTS / name, "PNG", optimize=True)
    im.save(PUBLIC / name, "PNG", optimize=True)


def main():
    dst_sheet = SHEETS / "sheet_e5_expr_overlays.jpg"
    shutil.copy2(SRC, dst_sheet)
    img = np.array(Image.open(dst_sheet).convert("RGB"))
    H, W = img.shape[:2]
    r1, r2 = int(H * 0.32), int(H * 0.66)
    mx = int(W * 0.50)

    squint_l = extract_cell(img[0:r1, 0:mx], mode="unwhite")
    squint_r = extract_cell(img[0:r1, mx:W], mode="unwhite")
    dizzy    = extract_cell(img[r1:r2, 0:mx], mode="unwhite")
    heart    = extract_cell(img[r1:r2, mx:W], mode="flood")
    sweat    = extract_cell(img[r2:H, 0:mx], mode="flood")
    tear_r   = extract_cell(img[r2:H, mx:W], mode="flood")
    tear_l   = np.ascontiguousarray(tear_r[:, ::-1, :])

    items = [
        ("feat_eye_squint_l.png", squint_l, "Panic Eye L (>)"),
        ("feat_eye_squint_r.png", squint_r, "Panic Eye R (<)"),
        ("feat_eye_dizzy.png",    dizzy,    "Dizzy Spiral (@)"),
        ("feat_eye_heart.png",    heart,    "Heart Pupil"),
        ("fx_sweatdrop.png",      sweat,    "Anime Sweatdrop"),
        ("feat_eye_tear_r.png",   tear_r,   "Teardrop Overlay"),
    ]
    for fname, arr, _ in items:
        save_both(arr, fname)
    save_both(tear_l, "feat_eye_tear_l.png")

    # Build QA grid over warm peach skin (for eyes) and dark lavender (for transparency proof!)
    grid = Image.new("RGB", (3 * 300, 2 * 300 + 44), (44, 34, 68))
    gd = ImageDraw.Draw(grid)
    gd.text((16, 12), "CHIBI YULYA v13 — EXTRACTED COMIC EXPRESSION & REACTION FX RIG PARTS", fill=(255, 255, 255))
    for i, (fname, arr, lbl) in enumerate(items):
        r, c = divmod(i, 3)
        ox, oy = c * 300 + 10, r * 300 + 44
        bg = (253, 224, 212) if i < 4 else (76, 62, 108)
        tile = Image.new("RGBA", (280, 280), (*bg, 255))
        im = Image.fromarray(arr, "RGBA")
        im.thumbnail((220, 210), Image.Resampling.LANCZOS)
        tile.alpha_composite(im, ((280 - im.width) // 2, (250 - im.height) // 2 + 24))
        td = ImageDraw.Draw(tile)
        td.rectangle([0, 0, 280, 26], fill=(54, 42, 82, 255))
        td.text((10, 6), f"{lbl} ({arr.shape[1]}x{arr.shape[0]})", fill=(255, 255, 255, 255))
        grid.paste(tile.convert("RGB"), (ox, oy))
    out = QA / "qa_v13_expr_parts.png"
    grid.save(out)
    print("WROTE:", out)


if __name__ == "__main__":
    main()
