"""
Stitch high-resolution labeled Phase 9 Contact Sheets (qa_01 .. qa_05) with side-by-side reference plates!
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
TMP = ROOT / "qa_renders" / "_tmp_qa_final"
REFS = ROOT / "refs"
OUT = ROOT / "qa_renders"

BG = (242, 240, 248)
BAR = (30, 24, 46)
TXT = (244, 240, 255)
HDR_TXT = (36, 28, 56)

def fit_panel(path: Path, w: int, h: int):
    im = Image.open(path).convert("RGB")
    return ImageOps.pad(im, (w, h), method=Image.LANCZOS, color=(238, 236, 245))

def make_grid(out_name: str, title: str, rows, cell_w: int, cell_h: int):
    nrows = len(rows)
    ncols = max(len(r) for r in rows)
    pad = 12
    lbl_h = 26
    hdr_h = 44
    W = pad + ncols * (cell_w + pad)
    H = hdr_h + nrows * (cell_h + lbl_h + pad) + pad
    sheet = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(sheet)
    d.text((pad, 14), title, fill=HDR_TXT)
    for ri, row in enumerate(rows):
        for ci, (p, label) in enumerate(row):
            x = pad + ci * (cell_w + pad)
            y = hdr_h + ri * (cell_h + lbl_h + pad)
            panel = fit_panel(p, cell_w, cell_h)
            sheet.paste(panel, (x, y))
            d.rectangle([x, y + cell_h, x + cell_w, y + cell_h + lbl_h], fill=BAR)
            d.text((x + 8, y + cell_h + 6), label, fill=TXT)
    dest = OUT / out_name
    sheet.save(dest)
    print(f"Saved {dest} ({sheet.size[0]}x{sheet.size[1]})")

# 1. qa_01_turnaround_comparison.png (Jacket-ON + Jacket-OFF 8-angle vs pics/ sheets #1, #2 & #4)
make_grid(
    "qa_01_turnaround_comparison.png",
    "QA 01 - 8-ANGLE TURNAROUND COMPARISON: JACKET-ON & JACKET-OFF vs REFERENCE SHEETS #1, #2 & #4",
    [
        [
            (REFS / "outfit_jacket_on_front.png", "REF Sheet #4 Front (Jacket ON)"),
            (TMP / "qa01_on_front.png",           "3D Jacket ON | 0deg Front"),
            (TMP / "qa01_on_34.png",              "3D Jacket ON | 45deg 3/4"),
            (TMP / "qa01_on_side.png",            "3D Jacket ON | 90deg Side"),
            (TMP / "qa01_on_back.png",            "3D Jacket ON | 180deg Back"),
            (REFS / "body_back.png",              "REF Sheet #1 Back (Anatomy)"),
        ],
        [
            (REFS / "outfit_jacket_off_front.png", "REF Sheet #2 Front (Jacket OFF)"),
            (TMP / "qa01_off_front.png",           "3D Jacket OFF | 0deg Front"),
            (TMP / "qa01_off_34.png",              "3D Jacket OFF | 45deg 3/4"),
            (TMP / "qa01_off_side.png",            "3D Jacket OFF | 90deg Side"),
            (TMP / "qa01_off_back.png",            "3D Jacket OFF | 180deg Back"),
            (REFS / "body_threequarter.png",       "REF Sheet #1 3/4 (Anatomy)"),
        ],
    ],
    cell_w=380, cell_h=580,
)

# 2. qa_02_expressions_sheet.png (6 Hero Expressions side-by-side vs pics/ expression panels)
# Crop clean relaxed smile face from refs/outfit_jacket_on_front.png for side-by-side comparison
im_bf = Image.open(REFS / "outfit_jacket_on_front.png").convert("RGB")
bw, bh = im_bf.size
relaxed_crop = im_bf.crop((int(bw * 0.28), int(bh * 0.04), int(bw * 0.72), int(bh * 0.30)))
relaxed_ref_path = TMP / "ref_expr_relaxed.png"
relaxed_crop.save(relaxed_ref_path)

expr_pairs = [
    (REFS / "expr_neutral.png",   "qa02_expr_Neutral.png",       "1. Neutral"),
    (relaxed_ref_path,            "qa02_expr_Relaxed_Smile.png", "2. Relaxed_Smile"),
    (REFS / "expr_wink_l.png",    "qa02_expr_Wink_L.png",        "3. Wink_L"),
    (REFS / "expr_wink_r.png",    "qa02_expr_Wink_R.png",        "4. Wink_R"),
    (REFS / "expr_happy.png",     "qa02_expr_Happy_Laugh.png",   "5. Happy_Laugh"),
    (REFS / "expr_surprised.png", "qa02_expr_Surprised.png",     "6. Surprised"),
]
make_grid(
    "qa_02_expressions_sheet.png",
    "QA 02 - 6 HERO EXPRESSIONS SIDE-BY-SIDE vs REFERENCE PLATES (52 ARKIT + 18 VRM 1.0)",
    [
        [(r, f"REF | {lbl}") for r, _, lbl in expr_pairs],
        [(TMP / t, f"3D  | {lbl}") for _, t, lbl in expr_pairs],
    ],
    cell_w=380, cell_h=380,
)

# 3. qa_03_face_sdf_360_sun.png (8-angle rotating sun sweep 0..315 deg)
make_grid(
    "qa_03_face_sdf_360_sun.png",
    "QA 03 - FACE SDF 360-DEGREE SUN SWEEP (16-bit Linear Face_SDF_16bit.png + Spherized Split Normals)",
    [
        [(TMP / f"qa03_sdf_{d:03d}.png", f"Sun Azimuth {d}deg") for d in (0, 45, 90, 135)],
        [(TMP / f"qa03_sdf_{d:03d}.png", f"Sun Azimuth {d}deg") for d in (180, 225, 270, 315)],
    ],
    cell_w=460, cell_h=460,
)

# 4. qa_04_poses_physics_stress.png (All required poses + extreme stress + hair sway)
make_grid(
    "qa_04_poses_physics_stress.png",
    "QA 04 - POSES, DEFORMATION & SPRINGBONE PHYSICS STRESS SUITE (0 Arm Bleed on Hair | Max 4 Weights)",
    [
        [
            (TMP / "qa04_01_tpose.png",   "1. VRM 1.0 T-Pose Rest"),
            (TMP / "qa04_02_apose.png",   "2. Reference A-Pose"),
            (TMP / "qa04_03_arms170.png", "3. 170deg Overhead Arms Up"),
            (TMP / "qa04_04_wave.png",    "4. Greeting Wave + Wink_L"),
        ],
        [
            (TMP / "qa04_05_squat.png",        "5. Deep Squat (Skirt + Boot Islands)"),
            (TMP / "qa04_06_twist75.png",      "6. 75deg Spine Twist + Strap Sway"),
            (TMP / "qa04_07_hairsway_back.png","7. +-20deg Twin-Tail Sway (Back)"),
            (TMP / "qa04_08_jacketoff_arms.png","8. Jacket-OFF Bare Shoulder + ArmStraps_R"),
        ],
    ],
    cell_w=460, cell_h=600,
)

# 5. qa_05_wireframe_uv_normals.png (Quad wireframe, UV checkerboard, Custom split normals)
make_grid(
    "qa_05_wireframe_uv_normals.png",
    "QA 05 - TOPOLOGY WIREFRAME, UV CHECKERBOARD TEXEL DENSITY & CUSTOM SPLIT NORMALS",
    [
        [
            (TMP / "qa05_01_wire_face.png", "1. Quad Wireframe | Face & Joints"),
            (TMP / "qa05_02_wire_body.png", "2. Quad Wireframe | Full Modular Rig"),
        ],
        [
            (TMP / "qa05_03_uv_checker.png",    "3. UV Checkerboard | Uniform Texel Density"),
            (TMP / "qa05_04_custom_normals.png","4. Custom Split Normals | Spherized Face"),
        ],
    ],
    cell_w=720, cell_h=720,
)
print("ALL QA_01..QA_05 CONTACT SHEETS COMPLETE!")
