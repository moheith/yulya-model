from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(r"c:\Users\adith\OneDrive\Desktop\mayur\3D works\character\chibbi")
SHEET_PATH = ROOT / "rig_sheets" / "sheet_e7_flow_rig_parts.png"
OUT_WEB = ROOT / "web_yulya_chibi" / "public" / "rig_parts"
OUT_BAK = ROOT / "rig_parts"
QA_DIR = ROOT / "qa_renders"
QA_DIR.mkdir(parents=True, exist_ok=True)


def extract_on_white(crop_rgb, bg_thresh=244, soft_band=24, keep_white_inside=True):
    """
    Remove pure-white exterior background via 4-connected border flood-fill
    (preserving opaque white interiors like steam puffs & highlights) +
    un-premultiply edge anti-aliasing against white so dark-plum outlines
    have zero white fringe.
    """
    arr = np.array(crop_rgb.convert("RGB"), dtype=np.float32)
    h, w = arr.shape[:2]

    if keep_white_inside:
        # Distance from pure white (255, 255, 255)
        is_bg_cand = (arr[:, :, 0] >= bg_thresh) & (arr[:, :, 1] >= bg_thresh) & (arr[:, :, 2] >= bg_thresh)
        bg = np.zeros((h, w), dtype=bool)
        q = deque()
        for x in range(w):
            if is_bg_cand[0, x]:
                bg[0, x] = True; q.append((0, x))
            if is_bg_cand[h - 1, x]:
                bg[h - 1, x] = True; q.append((h - 1, x))
        for y in range(h):
            if is_bg_cand[y, 0] and not bg[y, 0]:
                bg[y, 0] = True; q.append((y, 0))
            if is_bg_cand[y, w - 1] and not bg[y, w - 1]:
                bg[y, w - 1] = True; q.append((y, w - 1))
        while q:
            y, x = q.popleft()
            for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and is_bg_cand[ny, nx]:
                    bg[ny, nx] = True
                    q.append((ny, nx))

        # 2px exterior feather band right next to bg for smooth anti-aliasing
        alpha = np.where(bg, 0.0, 255.0).astype(np.float32)
        rgb = arr.copy()

        # Dilate bg by 2px to detect anti-aliased white-blended rim pixels
        near_bg = bg.copy()
        for _ in range(2):
            p = np.pad(near_bg, 1, mode="constant", constant_values=True)
            near_bg = p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:] | near_bg
        rim = near_bg & (~bg)
        # For rim pixels blended with white, solve alpha from max darkness relative to 255
        dist_w = 255.0 - np.min(arr, axis=2)
        rim_a = np.clip((dist_w - (255.0 - bg_thresh)) / max(1.0, float(soft_band)), 0.0, 1.0)
        # Only soften rim pixels that are actually near-white (not dark crisp outlines)
        soft_rim = rim & (dist_w < (255.0 - bg_thresh) + soft_band)
        alpha = np.where(soft_rim, rim_a * 255.0, alpha)

        # Un-premultiply color against white on semi-transparent rim pixels
        a_norm = np.clip(alpha / 255.0, 0.05, 1.0)
        for c in range(3):
            unprem = (rgb[:, :, c] - 255.0 * (1.0 - a_norm)) / a_norm
            rgb[:, :, c] = np.where(soft_rim, np.clip(unprem, 0.0, 255.0), rgb[:, :, c])
    else:
        # Pure lineart extraction (mouths & eyelashes: everything white -> transparent!)
        # Uses darkness from white as crisp analytical alpha -> 100% halo-free lineart!
        min_ch = np.min(arr, axis=2)
        lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
        # Pure lineart has dark plum RGB ~ (62, 28, 76) or soft peach crease ~ (205, 165, 168)
        dist_w = 255.0 - min_ch
        a_norm = np.clip((dist_w - 8.0) / 55.0, 0.0, 1.0)
        # Boost solid ink opacity cleanly
        a_norm = np.where(lum < 190.0, np.clip(a_norm * 1.35, 0.0, 1.0), a_norm)
        alpha = a_norm * 255.0
        rgb = arr.copy()
        safe_a = np.maximum(a_norm, 0.06)
        for c in range(3):
            rgb[:, :, c] = np.clip((rgb[:, :, c] - 255.0 * (1.0 - safe_a)) / safe_a, 0.0, 255.0)

    out = np.dstack([rgb, alpha])
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), mode="RGBA")


def crop_tight(im, pad=6):
    bbox = im.getbbox()
    if not bbox:
        return im
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(im.width, bbox[2] + pad)
    y1 = min(im.height, bbox[3] + pad)
    return im.crop((x0, y0, x1, y1))


def fit_centered(im, target_size, max_w, max_h):
    tw, th = target_size
    c = crop_tight(im, pad=2)
    scale = min(max_w / max(1, c.width), max_h / max(1, c.height))
    nw = max(1, int(round(c.width * scale)))
    nh = max(1, int(round(c.height * scale)))
    resized = c.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    canvas.paste(resized, ((tw - nw) // 2, (th - nh) // 2), resized)
    return canvas


def main():
    sheet = Image.open(SHEET_PATH).convert("RGB")
    W, H = sheet.size  # 2752 x 1536
    cw, ch = W // 4, H // 2  # 688 x 768

    # Top row (4 cells): wobble mouth, pout_puff mouth, sad mouth, sleepy eyes pair
    m_wobble = extract_on_white(sheet.crop((0, 0, cw, ch)), keep_white_inside=False)
    m_pout   = extract_on_white(sheet.crop((cw, 0, cw * 2, ch)), keep_white_inside=False)
    m_sad    = extract_on_white(sheet.crop((cw * 2, 0, cw * 3, ch)), keep_white_inside=False)

    # Sleepy eyes cell split into Left & Right individual eyes (matching 156x126 `feat_eye_l/r_happy.png`)
    eyes_cell = sheet.crop((cw * 3, 0, W, ch))
    eye_l_raw = extract_on_white(eyes_cell.crop((0, 0, eyes_cell.width // 2, eyes_cell.height)), keep_white_inside=False)
    eye_r_raw = extract_on_white(eyes_cell.crop((eyes_cell.width // 2, 0, eyes_cell.width, eyes_cell.height)), keep_white_inside=False)

    # Bottom row (4 cells): pout puff cloud, zZz, hearts, sparkles
    fx_puff     = extract_on_white(sheet.crop((0, ch, cw, H)), bg_thresh=244, soft_band=26, keep_white_inside=True)
    fx_zzz      = extract_on_white(sheet.crop((cw, ch, cw * 2, H)), bg_thresh=240, soft_band=24, keep_white_inside=True)
    fx_hearts   = extract_on_white(sheet.crop((cw * 2, ch, cw * 3, H)), bg_thresh=244, soft_band=24, keep_white_inside=True)
    fx_sparkles = extract_on_white(sheet.crop((cw * 3, ch, W, H)), bg_thresh=244, soft_band=24, keep_white_inside=True)

    # Fit mouths cleanly to exact canonical `101 x 71` mouth canvas!
    out_sprites = {
        "feat_mouth_wobble.png":    fit_centered(m_wobble, (101, 71), 76, 30),
        "feat_mouth_pout_puff.png": fit_centered(m_pout,   (101, 71), 36, 34),
        "feat_mouth_sad.png":       fit_centered(m_sad,    (101, 71), 54, 24),
        "feat_eye_l_sleepy.png":    fit_centered(eye_l_raw, (156, 126), 116, 46),
        "feat_eye_r_sleepy.png":    fit_centered(eye_r_raw, (156, 126), 116, 46),
        "fx_pout_puff.png":         fit_centered(fx_puff,     (256, 256), 232, 232),
        "fx_zzz.png":               fit_centered(fx_zzz,      (256, 256), 232, 232),
        "fx_hearts.png":            fit_centered(fx_hearts,   (256, 256), 232, 232),
        "fx_sparkles.png":          fit_centered(fx_sparkles, (256, 256), 232, 232),
    }

    for name, im in out_sprites.items():
        im.save(OUT_WEB / name)
        im.save(OUT_BAK / name)
        print(f"Saved {name}: size={im.size}, bbox={im.getbbox()}")

    # Build QA checkerboard inspection sheet (light lavender-grey + dark plum split background to expose ANY halo!)
    cols, rows = 5, 2
    tile = 220
    qa = Image.new("RGBA", (cols * tile + 40, rows * tile + 60), (236, 230, 245, 255))
    draw = ImageDraw.Draw(qa)

    items = list(out_sprites.items())
    for idx, (name, im) in enumerate(items):
        r, c = divmod(idx, cols)
        x0 = 20 + c * tile
        y0 = 30 + r * tile
        # Checkerboard box (top half light, bottom half dark purple so white halos pop out immediately!)
        for yy in range(y0 + 22, y0 + tile - 10, 16):
            for xx in range(x0 + 8, x0 + tile - 8, 16):
                dark_half = yy > y0 + tile // 2
                even = ((xx // 16) + (yy // 16)) % 2 == 0
                if dark_half:
                    col = (68, 46, 98, 255) if even else (54, 34, 82, 255)
                else:
                    col = (248, 244, 252, 255) if even else (228, 220, 240, 255)
                draw.rectangle([xx, yy, min(xx + 15, x0 + tile - 8), min(yy + 15, y0 + tile - 10)], fill=col)

        scale = min((tile - 36) / im.width, (tile - 52) / im.height)
        sw, sh = int(im.width * scale), int(im.height * scale)
        disp = im.resize((sw, sh), Image.LANCZOS)
        qa.alpha_composite(disp, (x0 + (tile - sw) // 2, y0 + 22 + ((tile - 32) - sh) // 2))
        draw.text((x0 + 10, y0 + 4), name.replace(".png", ""), fill=(55, 22, 68, 255))

    qa.save(QA_DIR / "qa_v16_extracted_parts.png")
    print("Saved QA checkerboard:", QA_DIR / "qa_v16_extracted_parts.png")


if __name__ == "__main__":
    main()
