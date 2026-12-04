"""Reusable contact sheet stitcher (uses system Python PIL + OpenCV)."""
import sys, json
from pathlib import Path
import numpy as np
from PIL import Image
import cv2

def make_sheet(out_path: str, rows: list, cell_w: int = 512, cell_h: int = 680):
    rendered_rows = []
    for row in rows:
        tiles = []
        for item in row:
            if item is None:
                tiles.append(np.full((cell_h, cell_w, 3), 240, dtype=np.uint8))
                continue
            path, label = item
            im = np.array(Image.open(path).convert("RGB"))
            ih, iw = im.shape[:2]
            sc = min(cell_w / iw, (cell_h - 32) / ih)
            nw, nh = max(1, int(iw * sc)), max(1, int(ih * sc))
            r = cv2.resize(im, (nw, nh), interpolation=cv2.INTER_LANCZOS4)
            c = np.full((cell_h, cell_w, 3), 242, dtype=np.uint8)
            ox = (cell_w - nw) // 2
            oy = 32 + ((cell_h - 32) - nh) // 2
            c[oy:oy+nh, ox:ox+nw] = r
            cv2.rectangle(c, (0, 0), (cell_w, 32), (32, 28, 44), -1)
            cv2.putText(c, label, (10, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.60, (245, 240, 255), 2, cv2.LINE_AA)
            tiles.append(c)
        rendered_rows.append(np.hstack(tiles))
    sheet = np.vstack(rendered_rows)
    Image.fromarray(sheet).save(out_path)
    print(f"Stitched contact sheet: {out_path} ({sheet.shape[1]}x{sheet.shape[0]})")

if __name__ == "__main__":
    cfg = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    make_sheet(cfg["out"], cfg["rows"], cfg.get("cell_w", 512), cfg.get("cell_h", 680))
