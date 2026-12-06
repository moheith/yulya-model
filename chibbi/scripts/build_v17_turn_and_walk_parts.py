import json
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(r"c:\Users\adith\OneDrive\Desktop\mayur\3D works\character\chibbi")
SHEET_TURN = ROOT / "rig_sheets" / "sheet_f3_flow_45_135_turnaround.png"
SHEET_WALK = ROOT / "rig_sheets" / "sheet_e8_flow_walk_parts.png"
OUT_WEB = ROOT / "web_yulya_chibi" / "public" / "rig_parts"
OUT_BAK = ROOT / "rig_parts"
QA_DIR = ROOT / "qa_renders"
QA_DIR.mkdir(parents=True, exist_ok=True)


def extract_on_white_main_cc(crop_rgb, bg_thresh=244, soft_band=24):
    """
    Flood-fill pure-white exterior background, keep only the largest opaque
    connected component (automatically discarding corner watermarks/specks),
    and un-premultiply edge anti-aliasing against pure white for zero white halo.
    """
    arr = np.array(crop_rgb.convert("RGB"), dtype=np.float32)
    h, w = arr.shape[:2]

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

    fg = ~bg
    # Keep only largest connected component (drops tiny faint Gemini corner sparkle!)
    visited = np.zeros((h, w), dtype=bool)
    best_pixels = []
    for y in range(h):
        xs = np.where(fg[y] & (~visited[y]))[0]
        for x in xs:
            if visited[y, x]:
                continue
            comp = []
            cq = deque([(y, x)])
            visited[y, x] = True
            while cq:
                cy, cx = cq.popleft()
                comp.append((cy, cx))
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and fg[ny, nx] and not visited[ny, nx]:
                        visited[ny, nx] = True
                        cq.append((ny, nx))
            if len(comp) > len(best_pixels):
                best_pixels = comp

    keep = np.zeros((h, w), dtype=bool)
    if best_pixels:
        ys_k, xs_k = zip(*best_pixels)
        keep[ys_k, xs_k] = True
    bg = ~keep

    alpha = np.where(bg, 0.0, 255.0).astype(np.float32)
    rgb = arr.copy()

    # Soft anti-aliased edge un-premultiplication against white
    near_bg = bg.copy()
    for _ in range(2):
        p = np.pad(near_bg, 1, mode="constant", constant_values=True)
        near_bg = p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:] | near_bg
    rim = near_bg & (~bg)
    dist_w = 255.0 - np.min(arr, axis=2)
    rim_a = np.clip((dist_w - (255.0 - bg_thresh)) / max(1.0, float(soft_band)), 0.0, 1.0)
    soft_rim = rim & (dist_w < (255.0 - bg_thresh) + soft_band)
    alpha = np.where(soft_rim, rim_a * 255.0, alpha)

    a_norm = np.clip(alpha / 255.0, 0.06, 1.0)
    for c in range(3):
        unprem = (rgb[:, :, c] - 255.0 * (1.0 - a_norm)) / a_norm
        rgb[:, :, c] = np.where(soft_rim, np.clip(unprem, 0.0, 255.0), rgb[:, :, c])

    return Image.fromarray(np.clip(np.dstack([rgb, alpha]), 0, 255).astype(np.uint8), mode="RGBA")


def crop_and_scale_height(im, target_h_span=975, pad=10):
    a = np.array(im)
    ys, xs = np.where(a[:, :, 3] > 20)
    cropped = im.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    scale = target_h_span / max(1, cropped.height)
    nw = int(round(cropped.width * scale))
    nh = int(round(cropped.height * scale))
    resized = cropped.resize((nw, nh), Image.LANCZOS)
    out = Image.new("RGBA", (nw + pad * 2, nh + pad * 2), (0, 0, 0, 0))
    out.paste(resized, (pad, pad), resized)
    return out


def compute_boot_center_u(im):
    a = np.array(im)
    h, w = a.shape[:2]
    # Bottom 12% = boots
    ys, xs = np.where(a[int(h * 0.88):, :, 3] > 30)
    if len(xs) == 0:
        return 0.5
    return float((xs.min() + xs.max()) * 0.5 / w)


def compute_top_cap_pivot(im):
    a = np.array(im)
    h, w = a.shape[:2]
    ys, xs = np.where(a[:, :, 3] > 30)
    y_top, y_bot = int(ys.min()), int(ys.max())
    span = max(1, y_bot - y_top)
    # Sample top 12% of limb to find hip/shoulder rounded cap center!
    band = a[y_top:y_top + int(span * 0.14), :, 3] > 30
    bys, bxs = np.where(band)
    piv_x = float((bxs.min() + bxs.max()) * 0.5 / w) if len(bxs) else 0.5
    piv_y = float((y_top + span * 0.10) / h)
    return piv_x, piv_y


def inspect_uv_segments(im, name):
    a = np.array(im)
    h, w = a.shape[:2]
    print(f"=== UV layout {name} ({w}x{h}) ===")
    for uv_y in [0.95, 0.91, 0.88, 0.55, 0.45, 0.35, 0.25]:
        y = int(np.clip((1.0 - uv_y) * h, 0, h - 1))
        mask = a[y, :, 3] > 25
        segs = []
        in_s = False; st = 0
        for x in range(w):
            if mask[x] and not in_s: in_s = True; st = x
            elif not mask[x] and in_s: in_s = False; segs.append((round(st / w, 3), round((x - 1) / w, 3)))
        if in_s: segs.append((round(st / w, 3), 1.0))
        print(f"  uv.y={uv_y:.2f}: {segs}")


def main():
    meta = {}

    # 1. Extract +45° Front-3/4 Right & +135° Back-3/4 Right (and exact L mirrors!)
    sh_turn = Image.open(SHEET_TURN).convert("RGB")
    tw, th = sh_turn.size
    f45_raw = extract_on_white_main_cc(sh_turn.crop((0, 0, tw // 2, th)))
    b135_raw = extract_on_white_main_cc(sh_turn.crop((tw // 2, 0, tw, th)))

    f45_r = crop_and_scale_height(f45_raw, target_h_span=975, pad=10)
    f45_l = f45_r.transpose(Image.FLIP_LEFT_RIGHT)
    b135_r = crop_and_scale_height(b135_raw, target_h_span=975, pad=10)
    b135_l = b135_r.transpose(Image.FLIP_LEFT_RIGHT)

    for name, im in [
        ("turn_f45_r.png", f45_r),
        ("turn_f45_l.png", f45_l),
        ("turn_b135_r.png", b135_r),
        ("turn_b135_l.png", b135_l),
    ]:
        im.save(OUT_WEB / name)
        im.save(OUT_BAK / name)

    f45_pivU = compute_boot_center_u(f45_r)
    b135_pivU = compute_boot_center_u(b135_r)
    meta["turn_f45_r"] = {"w": f45_r.width, "h": f45_r.height, "aspect": round(f45_r.width / f45_r.height, 4), "pivU": round(f45_pivU, 4)}
    meta["turn_b135_r"] = {"w": b135_r.width, "h": b135_r.height, "aspect": round(b135_r.width / b135_r.height, 4), "pivU": round(b135_pivU, 4)}
    inspect_uv_segments(f45_r, "turn_f45_r")
    inspect_uv_segments(b135_r, "turn_b135_r")

    # 2. Extract 4 Walk-Cycle Limbs (Contact, Passing Lift, Toe Push-Off, Bent Walk Arm)
    sh_walk = Image.open(SHEET_WALK).convert("RGB")
    ww, wh = sh_walk.size
    q = ww // 4
    walk_defs = [
        ("part_leg_walk_contact.png", (0, 0, int(ww * 0.27), wh), 680),
        ("part_leg_walk_passing.png", (int(ww * 0.27), 0, int(ww * 0.51), wh), 650),
        ("part_leg_walk_push.png",    (int(ww * 0.51), 0, int(ww * 0.74), wh), 680),
        ("part_arm_walk.png",         (int(ww * 0.74), 0, ww, wh), 520),
    ]
    walk_imgs = []
    for name, box, target_h in walk_defs:
        raw = extract_on_white_main_cc(sh_walk.crop(box))
        im = crop_and_scale_height(raw, target_h_span=target_h, pad=10)
        im.save(OUT_WEB / name)
        im.save(OUT_BAK / name)
        pu, pv = compute_top_cap_pivot(im)
        meta[name] = {"w": im.width, "h": im.height, "aspect": round(im.width / im.height, 4), "pivU": round(pu, 4), "pivV": round(pv, 4)}
        walk_imgs.append((name, im, pu, pv))
        print(f"Saved {name}: size={im.size}, aspect={im.width/im.height:.4f}, piv=({pu:.3f}, {pv:.3f})")

    (OUT_BAK / "turn_walk_v17_meta.json").write_text(json.dumps(meta, indent=2))
    print("Meta:", json.dumps(meta, indent=2))

    # 3. Build 5-Angle Turnaround Alignment QA Sheet (0° Ref, +45° NEW, +90° Existing, +135° NEW, 180° Existing)
    side_r = Image.open(OUT_WEB / "turn_side_r.png").convert("RGBA")
    back_180 = Image.open(OUT_WEB / "turn_back.png").convert("RGBA")
    turn_panels = [
        ("+45° Front-3/4 (NEW)", f45_r, f45_pivU),
        ("+90° Side R",          side_r, 0.6432),
        ("+135° Back-3/4 (NEW)", b135_r, b135_pivU),
        ("180° Back",            back_180, 0.4996),
        ("-45° Front-3/4 (Mirror)", f45_l, 1.0 - f45_pivU),
    ]
    cell_w, cell_h = 430, 560
    qa_t = Image.new("RGBA", (cell_w * len(turn_panels) + 40, cell_h + 60), (242, 238, 249, 255))
    dt = ImageDraw.Draw(qa_t)
    scale_t = 490.0 / 995.0
    floor_y = cell_h + 15
    # Horizontal alignment guides (floor, boots top, hem, chin, crown)
    for gy, col in [(floor_y, (130, 80, 210, 255)), (floor_y - int(975 * scale_t), (190, 140, 230, 180)), (floor_y - int(250 * scale_t), (200, 180, 225, 160)), (floor_y - int(530 * scale_t), (200, 180, 225, 160))]:
        dt.line([(16, gy), (qa_t.width - 16, gy)], fill=col, width=2)

    for i, (lbl, im, pu) in enumerate(turn_panels):
        cx = 20 + i * cell_w + cell_w // 2
        dt.line([(cx, 36), (cx, floor_y + 12)], fill=(195, 175, 225, 160), width=1)
        nw, nh = int(im.width * scale_t), int(im.height * scale_t)
        rs = im.resize((nw, nh), Image.LANCZOS)
        px = cx - int(pu * nw)
        py = floor_y - nh + int(10 * scale_t)
        qa_t.alpha_composite(rs, (px, py))
        dt.text((cx - 75, 12), lbl, fill=(55, 22, 68, 255))
    qa_t.save(QA_DIR / "qa_v17_8angle_turnaround_align.png")

    # 4. Build Walk Limbs Checkerboard QA Sheet
    tile = 320
    qa_w = Image.new("RGBA", (tile * 4 + 40, tile + 60), (238, 232, 247, 255))
    dw = ImageDraw.Draw(qa_w)
    for i, (name, im, pu, pv) in enumerate(walk_imgs):
        x0 = 20 + i * tile
        y0 = 32
        for yy in range(y0 + 18, y0 + tile - 8, 16):
            for xx in range(x0 + 8, x0 + tile - 8, 16):
                dark = yy > y0 + tile // 2
                even = ((xx // 16) + (yy // 16)) % 2 == 0
                col = ((64, 42, 92, 255) if even else (50, 32, 76, 255)) if dark else ((248, 244, 252, 255) if even else (228, 220, 240, 255))
                dw.rectangle([xx, yy, min(xx + 15, x0 + tile - 8), min(yy + 15, y0 + tile - 8)], fill=col)
        sc = min((tile - 42) / im.width, (tile - 56) / im.height)
        nw, nh = int(im.width * sc), int(im.height * sc)
        disp = im.resize((nw, nh), Image.LANCZOS)
        ox = x0 + (tile - nw) // 2
        oy = y0 + 22 + (tile - 36 - nh) // 2
        qa_w.alpha_composite(disp, (ox, oy))
        # Pivot crosshair dot
        px, py = ox + int(pu * nw), oy + int(pv * nh)
        dw.ellipse([px - 5, py - 5, px + 5, py + 5], fill=(244, 63, 94, 255), outline=(255, 255, 255, 255))
        dw.text((x0 + 14, y0), name.replace(".png", ""), fill=(55, 22, 68, 255))
    qa_w.save(QA_DIR / "qa_v17_walk_limbs_qa.png")
    print("Saved QA alignment & walk limb sheets!")


if __name__ == "__main__":
    main()
