# MASTER PRODUCTION PROMPT — Build "YULYA" as a Ship-Ready AAA Anime RPG 3D Character

> **How to use this prompt:** Run this on **Gemini 4 Neon High** inside the **Antigravity** app on this Windows PC (recommended: prefix with `/goal` so the agent works autonomously through every build, verification, and QA loop until clean). Every local file path, hardware spec, installed Blender/Unity/Colab version, addon, compute balance, reference detail, and open-source repository below has been verified against this exact machine as of **2026-12-03**.

---

## 1. Mission & Non-Negotiable AAA Quality Bar

You are acting as a **Principal AAA Anime Character Artist, Technical Artist, and Rigging/Shader TD** working to the ship-acceptance bar of **HoYoverse (*Genshin Impact / Zenless Zone Zero*)** and **Kuro Games (*Wuthering Waves*)**.

Your mission is to build a **complete, modular, animation-ready, ship-quality 3D anime character package** for **Yulya** based strictly on the 2K reference sheets (and any video if present) in `C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\pics\`.

### Core Philosophy (How AAA Anime Studios Pass Technical Art QA)
1. **NEVER ship a raw monolithic AI mesh.** Raw single-blob marching-cubes or image-to-3D meshes fail AAA Technical Art QA on facial topology, expression deformation, UV texel density, hair-to-shoulder fusing, and skinning weights.
2. **Use a Hybrid Modular AAA Architecture:**
   - **Base Head, Face, Eyes (Opaque Iris + Transparent Cornea), Floating Eyebrows, Mouth Interior (Teeth + Tongue), and Body** MUST have clean, animation-ready **quad-dominant topology** with concentric eye/mouth loops, 3-loop joints, a **VRM 1.0-compliant T-Pose Rest Armature** (with an `Ref_APose` pose asset for fitting against `refs/`), and **52 Apple ARKit + 18 VRM 1.0 + 6 Hero Presets (`Neutral` rest + 5 active hero blendshapes)**.
   - **Colab Pro A100/H100 AI 3D Models (`TRELLIS.2-4B`, `Hunyuan3D-2.1/2mv`, `Hunyuan3D-Part`, `PartCrafter`)** serve strictly as **3D volume maquettes, part-decomposed geometry references, and detail guides**—NEVER pasted raw onto the face or left uncleaned.
   - **Hair, Bustier/Harness, Plaid Skirt, Belt/Chains, Asymmetric Straps, Platform Boots, Crystals, and Off-Shoulder Techwear Bomber Jacket** are authored as **separate modular meshes** cleanly fitted to the sculpted base body, with permanently enclosed under-clothing skin cleanly removed (no unapplied `Mask` modifiers) and with a deterministic **`Jacket_ON` ↔ `Jacket_OFF` toggle** (automatically hiding right-arm straps when the jacket is ON so nothing ever pokes through!).
3. **AAA Anime Shading Is Non-Negotiable:**
   - Standard PBR lighting (`N · L`) makes anime faces look blotchy and uncanny. You MUST engineer **Spherized Custom Face Normals** (written safely via Python `BVHTree` + `normals_split_custom_set()` without breaking Shape Keys!) + a **16-Bit Face SDF Shadow Threshold Map** + **ILM Material Masking** + **Anisotropic "Angel-Ring" Hair Highlights** + **Eyebrow-over-Bangs Stencil Priority** + **Tapered Smooth-Normal Inverted-Hull Outlines**.
4. **Evidence Over Assertions (Zero Silent Downgrades):**
   - Never claim any mesh, texture, rig, expression, shader, or engine scene passes without rendering/capturing and **visually inspecting the real PNG outputs via `read_file`** after your final edit.
   - If a tool or cloud library fails, debug it cleanly; if you must take a documented fallback tier, state what changed explicitly—never silently downgrade quality.

---

## 2. Required Antigravity Skills to Load & Follow

Load and follow the exact installed skills on this PC as each phase begins:

| Skill | Exact Path on This PC | Role in This Build |
|---|---|---|
| `deep-research-craft` | `C:\Users\adith\.gemini\config\plugins\first-principles-craft\skills\deep-research-craft\SKILL.md` | **Tier T3 discipline**: fresh checks, teardowns, defect log (`S0`–`S3`), multi-persona panel QA loop. |
| `bespoke-3d-craft` | `C:\Users\adith\.gemini\config\skills\bespoke-3d-craft\SKILL.md` | Hard bans on AI slop/neon-wireframe defaults, bevel/weighted-normal craft, tactile materials, clean studio presentation. |
| `colab-operator` | `C:\Users\adith\.gemini\config\skills\colab-operator\SKILL.md` | Headless Colab Pro GPU orchestration (`colab new`, `colab exec`, `colab upload/download`, mandatory `colab stop --all`). |
| `blender-cli` | `C:\Users\adith\.gemini\config\skills\blender-cli\SKILL.md` | Headless Blender 5.2 automation, `verify`, `snapshot`, `render`, `export` with JSON receipts. |
| `blender-mcp` | `C:\Users\adith\.gemini\config\skills\blender-mcp\SKILL.md` | Optional live Blender 5.2 viewport iteration if the user opens Blender GUI (`localhost:9876`). |
| `anime-pic-to-3d-web` | `C:\Users\adith\.gemini\config\skills\anime-pic-to-3d-web\SKILL.md` | Reference for proven local pitfalls: seam welding, occlusion-aware projection baking, geodesic harmonic hair weight diffusion, and Three.js world-to-local human gaze. *(Upgraded here to Modular AAA + Face SDF + `lilToon` + VRM 1.0.)* |
| `using-unity` + `unity-cli` + `unity-pipeline` | `C:\Users\adith\.gemini\config\plugins\unity\skills\using-unity\SKILL.md`, `C:\Users\adith\.gemini\config\skills\unity-cli\SKILL.md`, `C:\Users\adith\.gemini\config\skills\unity-pipeline\SKILL.md` | Unity 6000.6.8f1 URP project creation, `com.unity.pipeline`, Play Mode verification loop, live Game View screenshots. |
| `unity-package-management` | `C:\Users\adith\.agents\skills\unity-package-management\SKILL.md` | Clean UPM Git/manifest package installs for `lilToon` 2.4.1 & `UniVRM` 0.131.4. |
| `urp-postprocessing` + `validate-urp-render-graph-renderer-feature` + `craft-game-floors` | `C:\Users\adith\.agents\skills\urp-postprocessing\SKILL.md`, `C:\Users\adith\.agents\skills\validate-urp-render-graph-renderer-feature\SKILL.md`, `C:\Users\adith\.agents\skills\craft-game-floors\SKILL.md` | Unity 6 URP Render Graph stencil feature (eyebrows-over-bangs), calibrated studio showcase lighting/floor, subtle selective bloom on amethyst gems. |
| `threejs-webgl-craft` + `chrome-devtools` | `C:\Users\adith\.gemini\config\skills\threejs-webgl-craft\SKILL.md`, `C:\Users\adith\.gemini\config\plugins\chrome-devtools-plugin\skills\chrome-devtools\SKILL.md` | Interactive WebGL2 `@pixiv/three-vrm` viewer + real GPU-accelerated browser console, FPS, and visual verification. |
| `verification-before-completion` | `C:\Users\adith\.gemini\config\plugins\superpowers\skills\verification-before-completion\SKILL.md` | Run all quantitative + visual verification gates **after** the final edit before declaring completion. |

---

## 3. Verified Local PC Environment & Pre-Authorized Permissions

Do **NOT** waste turns guessing where binaries live. This exact machine has been verified:

### Hardware
- **OS:** Windows (PowerShell shell)
- **CPU / RAM:** 12th Gen Intel Core i5-1240P · **15.7 GB RAM**
- **Local GPU:** **NVIDIA GeForce RTX 2050 (4 GB VRAM, Driver 621.47)** — CUDA & OptiX enabled in Blender 5.2.
  - *Critical Hardware Rule:* Use the local RTX 2050 for Blender 5.2 Cycles/EEVEE rendering (`OPENIMAGEDENOISE`), Unity 6 URP viewport/Play Mode, and headful GPU-accelerated WebGL2 verification. **Offload ALL heavy neural 3D generation and part segmentation (16 GB–40 GB VRAM) to Google Colab Pro A100/H100.**

### Installed Software & Verified Paths
- **Workspace Root:** `C:\Users\adith\OneDrive\Desktop\mayur\3D works\character`
- **Reference Folder:** `C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\pics`
- **OneDrive Build-Lock Warning (CRITICAL):** Because the workspace is inside a OneDrive-synced Desktop folder, heavy temp/cache directories (`unity_yulya/Library/` = 5–15 GB of lock-sensitive files; `web_yulya/node_modules/`) can suffer Windows file-sharing locks and sync thrashing if built live inside OneDrive. Build/compile temporary Unity `Library/` and `node_modules/` in a fast non-OneDrive local staging folder (e.g., `%LOCALAPPDATA%\yulya_build\unity_yulya` and `%LOCALAPPDATA%\yulya_build\web_yulya`, which needs no elevated permissions), then mirror clean source files (`Assets/`, `Packages/`, `ProjectSettings/`, `src/`, `public/`, `package.json`) cleanly into the workspace `unity_yulya/` and `web_yulya/` (excluding `Library/`, `Temp/`, `Logs/`, `node_modules/`).
- **Blender 5.2.3 LTS:** `C:\Program Files\Blender Foundation\Blender 5.2\blender.exe` *(NOT on `PATH` — invoke via absolute path or `blender-cli`!)*
  - Python `3.13.13`, `blender-cli` v`0.8.1` (`C:\Users\adith\AppData\Roaming\npm\blender-cli.ps1`).
  - **Pre-enabled Addons:** `bl_ext.user_default.vrm` (**VRM Add-on for Blender v4.10.5 already installed & verified compatible with Blender 4.2–5.4!**), `blender_mcp`, `cycles`, `io_scene_gltf2`, `io_scene_fbx`, `io_anim_bvh`, `io_mesh_uv_layout`, `pose_library`.
  - **Blender 5.2 API Invariants (CRITICAL):**
    - EEVEE engine ID is `'BLENDER_EEVEE'` (NOT `'BLENDER_EEVEE_NEXT'`).
    - Actions use **slotted actions / channelbags** (`action.slots`, `channelbag.fcurves`).
    - OBJ/STL I/O uses `bpy.ops.wm.obj_import` / `bpy.ops.wm.stl_import`.
    - VRM extension module is `bl_ext.user_default.vrm` (NOT legacy `io_scene_vrm`); verified VRM 1.0 Python paths on `armature.data.vrm_addon_extension` are: `spec_version = "1.0"`, `vrm1` (`meta`, `humanoid`, `expressions`, `look_at`), `spring_bone1` (SpringBones + colliders), `node_constraint1` (VRM 1.0 Roll Constraints for twist bones), and export via `bpy.ops.export_scene.vrm(filepath=...)`.
- **Unity 6 Editor & CLI:**
  - Default Editor: `C:\Program Files\Unity\Hub\Editor\6000.6.8f1\Editor\Unity.exe` (pin **`6000.6.8f1`** explicitly; `6000.6.12f1` is also registered).
  - Unity CLI: `C:\Users\adith\AppData\Local\Unity\bin\unity.exe` (`1.0.0-beta.17`).
- **Google Colab Pro CLI (Pre-Authorized Full Compute Units):**
  - Binary: `C:\Users\adith\.local\bin\colab.exe` (v`0.8.1.dev10`, authenticated via OAuth2 keyring; check status via `colab usage` and `colab sessions` — note `--version` is not a valid flag, use `colab version`).
  - Verified balance: **~115.38 compute units** (0 active sessions). You are **explicitly authorized by the user** to provision Colab Pro GPUs (`--gpu A100`, `--gpu H100`, or `--gpu L4` with `--high-mem`) as needed.
  - **Mandatory Cost Hygiene:** ALWAYS run `colab stop --all` (and verify `colab sessions` is empty) immediately after downloading outputs from every GPU job!
- **Supporting CLIs on PATH:** `python` (3.10), `uv`, `ffmpeg`, `ffprobe`, `git`, `node`, `npm`.
- **Downloads Authorized:** You are authorized to download vetted open-source (MIT / CC0 / Apache-2.0) reference base meshes, Unity packages (`lilToon`, `UniVRM`), shaders, and Python utilities into the project. Log every external asset, URL, and license in `ATTRIBUTIONS.md`. Never run unread install scripts.

---

## 4. Reference Media Inventory (`pics/`) & Mandatory First-Step Inspection

**FIRST ACTION BEFORE DESIGNING ANYTHING:** Open and visually inspect EVERY file in `C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\pics\` using `read_file`.

### Verified 2K Reference Sheets Currently in `pics/`
> **Windows Filename Warning:** Two filenames below contain a **literal Unicode horizontal ellipsis character `…` (`U+2026`)**, NOT three ASCII periods `...`! Always resolve paths via `pathlib.Path(pics_dir).glob("*ea8e16be*.png")` and `.glob("*bece193d*.png")` and stage clean ASCII working copies into `refs/` during Phase 0 so scripts NEVER fail with `FileNotFoundError`.

| # | Exact Filename in `pics/` | Dimensions | Role, Visual Truth & Watermarks to Clean |
|---|---|---|---|
| **1** | `Character_modeling_reference_sheet_7e1199c6_2K.png` | `2752×1536` (6.00 MB) | **Base Body Anatomy 3-View Turnaround (Front / 3/4 Front-Left / Back)** — Barefoot minimal purple bikini showing exact shoulder/clavicle lines, full bust, slim waist, curved hips/thighs, knees, calves, ankles, toes, scapulae, spine curve, glutes, and **exact back twin-tail parting & ahoge curl direction**. *(Watermark: small `AI` badge + sparkle in bottom-right — crop/mask cleanly before any AI use!)* |
| **2** | `Character_reference_sheet_creati…_ea8e16be_2K.png` | `2752×1536` (6.60 MB) | **Canonical Jacket-OFF Front A-Pose + 2×2 Expression Sheet** — Exact 1-to-1 outfit match under Sheet #4's jacket! Shows glossy black/purple 4-strap + sternum-strap harness bustier, purple heart gem, front zipper + 4 midriff micro-buckles, choker + diamond pendant, purple/black **plaid pleated mini skirt** (no solid purple hem stripe), double-buckle eyelet belt + silver O-rings + symmetrical double hip chains, **double arm straps on char right upper arm**, **double thigh garter on char right thigh**, sheer dark stockings with purple top band, chunky buckle platform boots, purple nails. Expressions: `Neutral` (calm flat mouth), `Right-Eye Wink`, `Happy Laugh ^_^`, `Surprised`. *(Watermark: semi-transparent Gemini sparkle in bottom-right overlapping the `Surprised` panel — clean/inpaint when cropping `refs/expr_surprised.png`!)* |
| **3** | `Character_reference_sheet_genera…_bece193d_2K.png` | `2752×1536` (6.37 MB) | **Signature Left-Eye Wink Expression + Alternate Sleek Variant** — Use its top-right panel for Yulya's iconic **Left-Eye Wink (`Wink_L`)** and taller curved ahoge reference. *(Left full-body panel is a secondary alternate non-plaid outfit; Sheets #2 + #4 remain the canonical primary outfit. Also has a bottom-right Gemini sparkle inside the `Surprised` panel — clean if cropped!)* |
| **4** | `Gemini_Generated_Image_jr0cz8jr0cz8jr0c.png` | `1792×2400` (4.88 MB) | **Hero Canonical Jacket-ON Full-Body Front A-Pose** — Exact 1-to-1 match to Sheet #2 PLUS the **cropped off-shoulder black techwear bomber jacket** with vibrant purple lining, lapel silver snap buttons, exposed silver zipper teeth, sleeve buckle straps, ribbed cuffs, asymmetric dangling strap on char left inner hem, and monochrome white-on-black sleeve patches (char right sleeve: QR grid + garbled AI pseudo-text; char left sleeve: stylized white wing emblem + vertical barcode). |

### Automatic Video Check (Future-Proofing)
At the time this prompt was written, `pics/` contained the 4 PNGs above and no video file. **At startup, scan `pics/` for any `.mp4`, `.mov`, `.mkv`, `.webm`, or `.gif` file.** If the user has added a turnaround or animation reference video to `pics/`:
1. Probe metadata with `ffprobe`.
2. Extract 12–16 evenly spaced high-res keyframes into `refs/video_frames/` using `ffmpeg`.
3. Inspect every extracted frame with `read_file` and incorporate all observed 360°/motion details into the build.

---

## 5. Canonical Character Design Bible — Yulya (360° Visual Lock)

Lock EVERY anatomical, material, color, asymmetry, and back-view detail below across Blender, VRM, Unity, and Web:

### Proportions & Rest Pose Architecture
- **Real-World Height:** **`1.65 m` barefoot** (`Z = 0.000` at soles) / **`1.70 m` in platform boots** (`Z = 0.000` at boot treads). Facing `-Y` in Blender (`+Z` forward in VRM / glTF / Unity), centered at `X = 0, Y = 0`.
- **Anime Hero Proportions:** ~`6.6–6.8` heads tall matching Sheet #1's exact silhouette (slender neck/shoulders, full rounded bust, narrow tapered waist, soft sculpted hips/thighs, long toned legs).
- **VRM-Safe Dual-Pose Rule (CRITICAL):** Keep the **Armature Rest Pose in VRM 1.0-standard T-Pose** (`0°` horizontal arms) so VRM 1.0, `UniVRM`, Unity Humanoid, and `@pixiv/three-vrm` retarget with zero arm offset—and store an exact **`Ref_APose` Pose Asset** (arms down `~38°–40°`, palms gently angled, fingers relaxed) to overlay against `refs/` plates and verify/fit sleeves & twin-tails!

### Face & Hair (Exact Likeness Lock from Sheets #1–#4)
- **Skin & Blush:** Soft porcelain anime skin (`#FCE5DE` lit base, warm peachy-rose fake-SSS shadow terminator `#D99B98`), delicate pink cheek blush under both eyes with **subtle diagonal anime blush hatch lines (`///`)**, soft pink lips.
- **Eyes & Lashes:** Large luminous anime eyes with dark upper/lower lashes accented by a **warm crimson/reddish-brown outer wing flourish** on the upper eyeliner; layered **violet-to-lavender faceted irises** with a pale luminous lower crescent glow and **crisp circular/oval white specular catchlights** (large upper-left oval + small lower-right dot + delicate micro-sparkles). Separate opaque concave iris (`Mat_Eyes_Iris`) behind a glossy transparent cornea dome (`Mat_Eyes_Cornea`) for authentic depth/parallax.
- **Eyebrows:** Delicate curved **soft lavender-purple / muted dusty violet** eyebrows on slightly offset floating geometry (`Mat_Eyebrows`), rendered with stencil priority over bangs so expressions stay readable from every angle.
- **Hair:** Lush **lavender-lilac** (`#B996E8` midtone, `#E2D0FF` crown highlight, `#7450A6` deep violet shadow/root accent):
  - Wispy layered bangs curving softly toward center brow, framing the eyes cleanly without blocking pupils; pair of slender cheek-framing side locks curving past the jawline.
  - Prominent single **curved ahoge** springing from crown center and **curling toward character's left (viewer's right in front view)** — consistent across all 4 sheets including Sheet #1's back view!
  - **Dual high-tied voluminous wavy twin-tails** whose main waves rest near waist/elbow height and whose lowest tapered tips end at **upper-thigh / skirt-hem level** (swept cleanly behind/outward from shoulders & jacket sleeves).
  - **Hair Cuffs:** Pair of sleek beveled circular tech rings with a **black–purple–black banded trim** (glossy black outer rims sandwiching a glossy purple center band).
- **Earrings:** Pair of faceted purple diamond drop earrings on delicate silver hooks.

### Canonical Front Outfit & Asymmetry Lock (1-to-1 Match to Sheets #2 & #4)
- **Choker & Center Sternum Harness:** Glossy black leather choker with pointed front collar tab, silver center O-ring, hanging faceted purple diamond pendant, AND a **vertical black leather sternum strap** dropping straight down from the choker O-ring/diamond directly into the center cleavage **purple faceted heart crystal** (set in a thin silver bezel).
- **Bustier & 4-Strap Upper Harness:**
  - Glossy black tech-leather corset/bustier crop top with **double parallel purple piping** along the upper bust neckline, a **single crisp purple piping edge** along the bottom hem, vertical purple boning seam lines, exposed **center silver front zipper + pull**, and **4 horizontal midriff micro-straps with silver rectangular buckles** (2 left, 2 right flanking the zipper).
  - **Four upper-chest straps (DO NOT OMIT):** Two **outer vertical black shoulder harness straps** (each carrying **two silver rectangular buckles/sliders**) PLUS an **inner pair of diagonal black straps** connecting the upper bustier cups directly up into the sides of the black choker!
- **Canonical Asymmetry & Jacket Toggle Contract (DO NOT MIRROR-FLIP):**
  - **Char Right Upper Arm (`viewer left` in front view):** Two parallel black leather buckled arm straps (`Outfit_ArmStraps_R`).
    - **`Jacket_ON` mode:** `Outfit_Jacket_Unit7 = VISIBLE`, **`Outfit_ArmStraps_R = HIDDEN`** (zero sleeve poke-through!).
    - **`Jacket_OFF` mode:** `Outfit_Jacket_Unit7 = HIDDEN`, **`Outfit_ArmStraps_R = VISIBLE`**.
  - **Char Right Upper Thigh (`viewer left` in front view):** Two parallel black leather buckled thigh garter straps with silver eyelets just above the stocking cuff (`Outfit_ThighGarter_R`).
  - **Char Left Arm & Left Thigh:** Bare skin above stocking cuff (no arm/thigh straps).
- **Skirt, Belt & Chains:**
  - High-waisted **black-and-purple double-line tartan plaid pleated mini skirt** (`~20–24` crisp knife pleats, NO solid horizontal purple hem stripe on the canonical plaid skirt).
  - **Double-layered black leather waist belt** with silver eyelet holes, dual silver rectangular center buckles, two **silver O-rings** on the lower belt, and **symmetrical draped double silver hip chains** looping cleanly around both left and right hips.
- **Stockings, Boots & Nails:**
  - **Sheer dark charcoal-purple thigh-high stockings** with a crisp **purple top band** — rendered as **opaque fresnel/rim-shaded skin-to-nylon blend** inside `Mat_Body_Skin` (NEVER alpha-blended transparency, avoiding URP depth-sorting glitches!).
  - **Chunky black-and-purple platform combat ankle boots:** Thick **vibrant-purple platform sole block** with dark lugged bottom tread, glossy black rounded toe cap separated by **curved purple vamp piping**, **purple vertical trim along the front placket/tongue and top collar edge**, and dual horizontal ankle straps with **silver rectangular buckles facing outward laterally** on each boot.
  - Glossy **lavender-purple fingernail polish**.
- **Toggleable Off-Shoulder Techwear Bomber Jacket (`Outfit_Jacket_Unit7` — Sheet #4):**
  - Draped cleanly **off the shoulders** so the bare shoulders, choker, 4-strap harness, and heart crystal stay 100% visible!
  - Matte-satin black techwear shell with **vibrant purple inner lining**, wide folded off-shoulder lapels featuring **silver snap buttons**, exposed **silver front zipper teeth** along both opening edges, articulated puffed bomber sleeves with **vertical/diagonal purple-accented outer buckle straps + silver sliders near both cuffs**, black ribbed knit cuffs, AND an **asymmetric loose dangling black-and-purple webbing strap with rectangular metal end-tip** hanging down from the **char left inner underarm/hem (viewer right)**.
  - **Sleeve Patch Art-Direction Cleanup (Explicit Note):** Sheet #4's raw AI-generated patches contain unreadable garbled pseudo-text (`HECT/IIUA`). Intentionally replace those garbled glyphs with crisp, legible monochrome white-on-black tech graphics preserving Sheet #4's exact patch shapes and positions: **char right sleeve (`viewer left`)** = clean `"UNIT 7 / YULYA"` lettering above the square QR grid; **char left sleeve (`viewer right`)** = clean stylized white wing emblem + crisp `"07"` + vertical barcode.

### Canonical 360° Back & Side Construction Spec (Prevents Back-View Guessing)
Since Sheets #2 and #4 are front-only, enforce these exact back/side details for 100% 360° continuity with Sheet #1's barefoot back anatomy:
- **Choker Back:** Centered metallic silver clasp/buckle cleanly seated at the nape.
- **Bustier Back:** Contoured black tech-leather corset back matching the front hem level, with purple vertical boning piping, sleek centered back seam/zipper closure, and the 4 front harness straps converging cleanly into a symmetrical **crossed X-back harness** anchored to the upper back rim (leaving shoulder blades clean and readable).
- **Skirt & Belt Back:** Uninterrupted 360° radial knife pleats carrying continuous purple/black tartan plaid; double eyelet belt wrapping flush around the waist; draped double silver hip chains anchoring cleanly into rear-side belt O-rings.
- **Boots Back:** Solid purple platform heel block + dark lug tread, contoured black heel counter with vertical purple center seam stripe, and small rear ankle pull-tab.
- **Jacket Back (`Outfit_Jacket_Unit7`):** Cropped at mid-back/lower-rib height matching the front hem with black ribbed knit rear hem, wide off-shoulder collar wrapping behind the upper back revealing the vibrant purple inner lining, clean techwear raglan/panel seams, and a crisp subtle monochrome `"UNIT 7"` back yoke graphic positioned neatly below the twin-tail parting.

### Facial Expression Suite (52 ARKit + VRM 1.0 + 6 Named Presets)
Verify these exact hero presets side-by-side against `refs/`:
1. **`Neutral`** *(Sheets #2/#3 top-left)* — Both eyes wide open, **calm flat/straight serious mouth** (NO smile).
2. **`Relaxed_Smile`** *(Sheets #1/#2/#4 full-body default idle)* — Both eyes wide open, gentle closed-mouth confident smile.
3. **`Wink_L`** *(Sheet #3 top-right — signature wink!)* — Char left eye closed in a crisp curved smiling lash arc, right eye bright open, soft cheek raise, warm smile.
4. **`Wink_R`** *(Sheet #2 top-right)* — Mirror right-eye wink with the same clean lash curve & cheek raise.
5. **`Happy_Laugh`** *(Sheets #2/#3 bottom-left)* — Both eyes curved happily closed (`^_^`), rosy cheeks lifted, wide joyful open mouth showing clean upper teeth & pink tongue.
6. **`Surprised`** *(Sheets #2/#3 bottom-right)* — Eyes wide, lavender brows raised, neat small rounded `o` open mouth.
- Plus **all 52 Apple ARKit FACS blendshapes** and all **18 VRM 1.0 standard expressions** (`happy`, `angry`, `sad`, `relaxed`, `surprised`, `blink`, `blinkLeft`, `blinkRight`, `aa`, `ih`, `ou`, `ee`, `oh`, `lookUp/Down/Left/Right`, `neutral` — note: the VRM 1.0 preset is **`ou`**, NOT `uu`, and Blender's Python API uses snake_case `blink_left`/`look_up` while VRM JSON / UniVRM / `three-vrm` use camelCase `blinkLeft`/`lookUp`).

---

## 6. Verified Open-Source Toolchain & Model Registry

All repositories and Hugging Face checkpoints below were verified live on **2026-12-03** (`gated=False`, permissive licenses):

| Purpose | Verified Repo / Model / Package | License | Verified Setup Notes |
|---|---|---|---|
| **Clean Quad Anime Base VRM** | `madjin/vrm-samples` (`vroid/beta/Vivi.vrm`, `Vita.vrm`, `Victoria_Rubin.vrm` — verify CC0 in embedded VRM JSON header on import; `vroid/stable/AvatarSample_A.vrm` also available) **and/or** `pixiv/three-vrm` (`VRM1_Constraint_Twist_Sample.vrm` for twist-bone reference) | CC0 / MIT | Import via Blender 5.2's pre-enabled `bl_ext.user_default.vrm` (v4.10.5). *Note:* VRoid bases ship with `Fcl_*` keys (NOT 52 ARKit); audit & augment with ARKit-52 in Phase 1/5! |
| **Colab Tier-1 Maquette (Open-Surface Native)** | `microsoft/TRELLIS.2` + HF `microsoft/TRELLIS.2-4B` (`gated=False`) | MIT | 4B **O-Voxel** VAE natively handles **open surfaces (skirts, jackets, hair)** + 4K PBR. Needs ≥24 GB VRAM (**Colab A100/H100**). *No conda on Colab:* run inside Colab's native Python/venv (or Miniforge), pin `CUDA_HOME` & `TORCH_CUDA_ARCH_LIST`, 12-min compile cap! |
| **Colab Tier-2 Fallback & Part Decomposition** | `Tencent-Hunyuan/Hunyuan3D-2.1`, `tencent/Hunyuan3D-2mv`, `Tencent-Hunyuan/Hunyuan3D-Part` (`P3-SAM` + `X-Part`), `wgsxm/PartCrafter` (MIT) | Open / MIT | Multi-view shape (`2mv`) + 4K PBR paint (`2.1`) + native 3D part segmentation (`P3-SAM`/`X-Part`, `PartCrafter`). |
| **Colab Neural Rigging Fallback (Last Resort Only)** | `VAST-AI-Research/SkinTokens` (`arXiv:2602.04805`, HF `VAST-AI/SkinTokens`), `VAST-AI-Research/UniRig`, `jasongzy/Make-It-Animatable` (`v2` branch) | MIT | Only use if local Blender `DATA_TRANSFER` + geodesic harmonic weighting on the puffed jacket fails Phase 5 stress tests (neural riggers emit non-VRM skeletons that require careful weight transfer back to the VRM armature). |
| **16-Bit Face SDF Generator** | `akasaki1211/sdf_shadow_threshold_map` | MIT | Python (`numpy` + `opencv-python`): `python run.py -i <ordered_00_to_08_dir> -o textures -n Face_SDF_16bit -b 16 -c gray -f bilateral -d 11` (then pack RGBA cleanly for `lilToon` / custom URP Face HLSL). |
| **Unity 6 URP Anime Shader** | `lilxyzw/lilToon` **v2.4.1** (`"jp.lilxyzw.liltoon": "https://github.com/lilxyzw/lilToon.git?path=Assets/lilToon#2.4.1"`) | MIT | Unity 6 (`6000.x`) URP compatible. **Inspect installed `.hlsl` first** to confirm exact SDF RGBA channels & outline normal inputs! |
| **Unity 6 VRM 1.0 & SpringBones** | `vrm-c/UniVRM` **v0.131.4** — requires BOTH UPM entries using `/Packages/`: `"com.vrmc.gltf": "https://github.com/vrm-c/UniVRM.git?path=/Packages/UniGLTF#v0.131.4"` and `"com.vrmc.vrm": "https://github.com/vrm-c/UniVRM.git?path=/Packages/VRM10#v0.131.4"` | MIT | Official VRM 1.0 loader, `MToon10`, VRM Expressions, LookAt, and `Vrm10SpringBone` + Colliders. |
| **Custom URP Genshin Face-SDF Reference** | `ColinLeung-NiloCat/UnityURPToonLitShaderExample` | MIT | Reference HLSL for exact `_HeadForward`/`_HeadRight` XZ dot-product Face SDF + `_ReceiveShadowMappingPosOffset` if using a dedicated URP Face HLSL alongside `lilToon`. |
| **WebGL2 VRM 1.0 Runtime** | `pixiv/three-vrm` (`@pixiv/three-vrm`) + Three.js + `npx @gltf-transform/cli` | MIT | Native VRM 1.0 expressions, eye look-at, SpringBones + custom `onBeforeCompile` Face-SDF & Hair Angel-Ring injection. |

---

## 7. Step-by-Step AAA Production Pipeline (Execute Sequentially, Gate Every Milestone)

Create clean project scaffolding under `C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\` (initialize local `git` with a `.gitignore` excluding `*.blend1`, `colab_jobs/outputs/`, `Library/`, `Temp/`, `node_modules/`, and maintain `pipeline_state.json` + `ATTRIBUTIONS.md` from Phase 0):

```text
character/
├── pics/                 # Original 2K user references (READ-ONLY — never overwrite!)
├── refs/                 # Watermark-cleaned cropped plates, ASCII aliases & video frames
├── colab_jobs/           # Reproducible Colab A100 scripts & downloaded 3D maquettes
├── blender/              # Immutable .blend milestones (01..04 + Yulya_Unit7_Master.blend) & bpy scripts
├── textures/             # 2K/4K Albedo, ILM, Face_SDF_16bit, Hair_Shift, ColorRamp_LUT, OutlineWidthMask
├── exports/              # Yulya_Unit7.vrm, Yulya_Unit7_Unity.fbx, Yulya_Unit7_Web.glb, clips/
├── unity_yulya/          # Clean Unity 6000.6.8f1 URP + lilToon 2.4.1 + UniVRM 0.131.4 project source
├── web_yulya/            # Clean Three.js + @pixiv/three-vrm WebGL2 showcase source
├── qa_renders/           # All 6 mandatory visual QA contact sheets & qa_receipt.json
├── ATTRIBUTIONS.md       # Exact URL, commit/tag, and MIT/CC0 license for every external asset
└── pipeline_state.json   # Resumable milestone checkpoint log
```

### Phase 0 — Recon, Watermark-Clean Reference Plates & Attribution Init
1. Visually inspect ALL 4 PNGs in `pics/` (and any video added to `pics/` via `ffprobe` + `ffmpeg` keyframes) with `read_file`.
2. Create `ATTRIBUTIONS.md` and `pipeline_state.json`.
3. Write a Python `PIL` script resolving `pics/` via `pathlib.Path.glob` (handling Unicode `…` safely!) to create crisp, white-padded, watermark-free plates in `refs/`:
   - `refs/body_front.png`, `refs/body_threequarter.png`, `refs/body_back.png` (from Sheet #1, **bottom-right `AI` + sparkle watermark cleanly removed**).
   - `refs/outfit_jacket_on_front.png` (from Sheet #4).
   - `refs/outfit_jacket_off_front.png` (left panel of Sheet #2).
   - `refs/expr_neutral.png`, `refs/expr_wink_r.png`, `refs/expr_happy.png`, `refs/expr_surprised.png` (from Sheet #2 — **cleanly mask/inpaint the bottom-right Gemini sparkle inside `Surprised`!**) and `refs/expr_wink_l.png` (top-right of Sheet #3).
4. Visually verify every cropped plate in `refs/` via `read_file`.

### Phase 1 — Clean Quad Anime Base Head & Body (`blender/01_base_body.blend`)
1. Download a vetted open-source quad anime female VRM base (check embedded VRM JSON license metadata immediately; log in `ATTRIBUTIONS.md`) and import into Blender 5.2 via `bl_ext.user_default.vrm`.
2. Strip default hair and clothing cleanly, keeping:
   - `Base_Body`, `Base_Head` (concentric quad eye/mouth loops + facial shape keys), `Base_Eyes_Iris` (concave), `Base_Eyes_Cornea` (separate glossy transparent shell), `Base_Eyebrows` (slightly offset floating geometry), `Base_MouthInterior` (teeth + tongue), and `Armature` (VRM 1.0 **T-Pose Rest Position** + upper-arm/forearm/thigh twist bones).
3. Audit all imported facial Shape Keys (`len`, names). Because VRoid bases ship with `Fcl_*` presets rather than Apple's 52 ARKit FACS keys, establish your **ARKit-52 plan right here** (either transfer a vetted CC0/MIT VRoid-compatible ARKit-52 blendshape pack if topology matches, or queue the Phase 5 Python/sculpt ARKit-52 decomposition pass).
4. Create the **`Ref_APose` Pose Asset** (`~38°–40°` arms down) on `Armature`, load `refs/body_front.png`, `refs/body_threequarter.png`, and `refs/body_back.png` as orthographic reference planes (`1.65 m` barefoot, `Z = 0`), and sculpt/lattice-morph `Base_Body` and `Base_Head` using **basis-relative deformation** so every existing Shape Key stays 100% uncorrupted and Yulya's face/bust/waist/hip/leg silhouette matches Sheet #1 to the millimeter!
5. **Gate 1 Verification:** Render `qa_renders/gate1_base_body.png` (Front, 3/4, Side, Back overlay + face/joint wireframe) and inspect via `read_file`. Lock immutable milestone `blender/01_base_body.blend`.

### Phase 2 — Colab Pro A100 3D Maquettes & Part Decomposition (`colab_jobs/`)
1. Run `colab usage` and provision an A100 (`colab new -s yulya_a100 --gpu A100 --high-mem`; or `H100` if quota allows).
2. **Mandatory Colab Preflight:** Run `nvidia-smi`, `nvcc --version`, `python -c "import torch; print(torch.__version__, torch.version.cuda)"`. Pin `CUDA_HOME` and `TORCH_CUDA_ARCH_LIST="8.0;8.6;8.9;9.0"`. Enforce a **12-minute compile budget** so paid units are never burned in broken C++ builds:
   - **Tier 1 (Primary):** Install `microsoft/TRELLIS.2` into Colab's native Python/`uv` environment (do NOT run `--new-env` since Colab lacks `conda`; prefer prebuilt wheels where available) and run `microsoft/TRELLIS.2-4B` (`1024³`, `texture_size=4096`) on `refs/outfit_jacket_on_front.png` and `refs/outfit_jacket_off_front.png` for crisp open-surface maquettes (`maquette_jacket_on_trellis2.glb`, `maquette_jacket_off_trellis2.glb`).
   - **Tier 2 (Fallback A if `o-voxel`/`flexgemm` fails CUDA compile within 12 min):** Switch cleanly to `Tencent-Hunyuan/Hunyuan3D-2.1` + `Hunyuan3D-2mv` (Front + Back plates!) + `Tencent-Hunyuan/Hunyuan3D-Part` (`P3-SAM` + `X-Part`) / `wgsxm/PartCrafter` to extract semantic 3D part maquettes (hair, jacket, bustier, skirt, boots).
   - **Tier 3 (Fallback B if Colab CUDA compilation is blocked across all repos):** Stop VM immediately (`colab stop --all`), disclose honestly, and author all modular parts cleanly in Blender directly against the 2K orthographic plates in `refs/`.
3. Download all generated maquettes to `colab_jobs/outputs/`, then **IMMEDIATELY run `colab stop --all` and confirm `colab sessions` shows `0` active VMs!**
4. Render a 6-angle Blender comparison contact sheet (`qa_renders/gate2_colab_maquettes.png`) and inspect via `read_file`.

### Phase 3 — AAA Modular Asset Authoring & Clean Retopology (`blender/02_modular_assets.blend`)
Align Colab maquettes in `Ref_APose` strictly as non-rendering 3D volume guides, and author clean, quad-dominant, beveled modular assets (then verify fit in both `T-Pose` rest and `Ref_APose`!):

1. **`Hair_System` (~10k–15k tris):**
   - Sculpted, tapered **curve-to-mesh anime hair ribbons with real cross-sectional thickness** and uniform root-to-tip UV `V` flow (`V = 0` root → `V = 1` tip): inner scalp dome (zero visible bald gaps from any angle!), wispy brow-framing bangs, inward cheek locks, **left-curling curved `Hair_Ahoge`**, dual voluminous wavy twin-tails ending at **upper-thigh / skirt-hem level** (swept clear of shoulders & jacket sleeves), plus beveled glossy **black–purple–black banded `Hair_Cuff_L/R`**.
2. **`Outfit_Bustier_Choker` (~4k–6k tris):**
   - Glossy black bustier with `0.003–0.005 m` body clearance, `Solidify` rim thickness, **double parallel purple neckline piping and a single crisp purple bottom-hem piping edge**, vertical boning lines, center silver zipper + pull, **4 midriff micro-buckles (2L/2R)**, **4 upper-chest harness straps (2 outer vertical double-buckled straps + 2 inner diagonal cup-to-choker straps)** converging into the **crossed X-back harness**, **center vertical sternum strap**, choker + silver O-ring + faceted amethyst diamond pendant + center faceted amethyst heart crystal in silver bezel + faceted diamond drop earrings.
3. **`Outfit_Skirt_Belt_Straps` (~4k–6k tris):**
   - 360° `20–24` knife-pleated plaid mini skirt with clean vertical bending loops & `Solidify` hem thickness, double eyelet waist belt with dual silver center buckles & lower-belt silver O-rings, symmetrical draped double silver hip chains (anchoring front-to-rear belt O-rings), and **`Outfit_ThighGarter_R`** (char right thigh with silver eyelets).
   - **Standalone Toggle Object — `Outfit_ArmStraps_R`:** Author the double buckled right-arm straps as an **independent standalone Blender object / glTF node / Unity `SkinnedMeshRenderer`** (NEVER merged into `Outfit_Skirt_Belt_Straps`!) so the runtime `Jacket_ON ↔ Jacket_OFF` toggle can cleanly hide it when `Outfit_Jacket_Unit7` is visible!
4. **`Outfit_Boots` (~4k–6k tris):**
   - Chunky black/purple platform combat ankle boots with flat `Z = 0.000` dark lugged treads, **thick purple platform block**, glossy black rounded toe cap with **curved purple vamp piping**, purple front placket/collar trim, rear heel seam + pull-tab, and dual ankle straps with **laterally outward-facing silver buckles**. Adjust character root/feet height cleanly so `min_z == 0.000 m` and total height in boots = **`1.70 m`**.
5. **`Outfit_Jacket_Unit7` (Toggleable Module, ~6k–9k tris):**
   - Clean retopologized off-shoulder cropped techwear bomber jacket over the Colab jacket guide with real `Solidify` thickness (vibrant purple inner lining), wide folded lapels with **silver snap buttons**, exposed **silver zipper teeth**, puffed articulated sleeves with clean elbow loops, outer sleeve buckle straps + silver sliders, ribbed cuffs & back hem, **asymmetric dangling left-underarm webbing strap with metal tip**, and flat clean UV panels for the `"UNIT 7 / YULYA"` (right sleeve), `"07"` + wing emblem + barcode (left sleeve), and subtle `"UNIT 7"` back yoke print.
6. **Zero-Clip Under-Clothing Skin Cleanup (Export-Safe — NO Unapplied `Mask` Modifier!):**
   - Because `Outfit_Boots`, `Outfit_Bustier`, and the under-belt waist band remain permanently covered in **both** `Jacket_ON` and `Jacket_OFF` modes (and unapplied Blender `Mask` modifiers conflict with Corrective Shape Keys and FBX/VRM export!), cleanly **delete** those permanently enclosed interior polygons from `Base_Body` right here in Phase 3 **before** authoring any corrective Shape Keys in Phase 5 (while the intact barefoot body stays permanently preserved in immutable `blender/01_base_body.blend`!). Keep bare shoulders, arms, upper chest, midriff, and legs intact so `Jacket_OFF` and `Jacket_ON` swap cleanly with zero skin poke-through!
7. **Gate 3 Verification:** Run `blender-cli verify` + topology census script (tri counts, zero non-manifold, zero loose verts, zero inverted normals, `min_z == 0.000`) and inspect 8-angle clay + wireframe renders (`qa_renders/gate3_modular_topology.png`) via `read_file`. Save immutable `blender/02_modular_assets.blend`.

### Phase 4 — AAA Anime UVs, Texture Atlases, Custom Face Normals & 16-Bit Face SDF (`blender/03_lookdev.blend`)
1. **Strict Material Budget (≤ 8 Materials Total — AAA Draw-Call Hygiene):**
   1. `Mat_Face` (`2048×2048`, **unmirrored & horizontally symmetric around `U = 0.5`** so Face SDF flips `1.0 - uv.x` cleanly across the nose bridge!)
   2. `Mat_Eyes_Iris` (`2048×2048` opaque concave violet-lavender faceted iris + circular/oval catchlights)
   3. `Mat_Eyes_Cornea` (transparent glossy specular dome over iris)
   4. `Mat_Eyebrows` (soft lavender-purple floating brows configured for **Stencil priority over hair bangs**)
   5. `Mat_Hair` (`2048×2048` root-to-tip aligned strips for smooth crown angel-ring highlight)
   6. `Mat_Body_Skin` (`2048×2048` porcelain skin + **opaque fresnel-shaded sheer dark stockings with purple top band** + lavender-purple nail polish + **`Base_MouthInterior` teeth & tongue** assigned to a dedicated clean UV corner so teeth/tongue get clean toon shading with zero Face-SDF shadow bleed and stay strictly within `≤ 8` materials!)
   7. `Mat_Outfit` (`4096×4096` crisp atlas for bustier, continuous 360° purple/black plaid skirt, belts, straps, boots, and UNIT 7 jacket with razor-sharp graphics — ZERO baked directional shadows!)
   8. `Mat_Gems_Metal` (`2048×2048` faceted glowing amethyst heart/diamonds + brushed silver buckles/zippers/chains)
2. **Texture Set Authoring (`textures/`):**
   - **`*_Albedo.png` (sRGB):** Clean cel-ready base colors (including subtle diagonal blush hatch lines `///` on `Mat_Face` and warm crimson-brown outer upper-eyeliner wing!).
   - **`*_ILM.png` (Linear RGBA):** `R` = Metallic/Specular mask, `G` = Shadow threshold bias, `B` = Soft crevice AO, `A` = Emission/Rim mask.
   - **`Face_SDF_16bit.png` (16-Bit Linear):**
     - Generate 9 ordered (`00.png`..`08.png`) art-directed anime face shadow masks across `0°..180°` light azimuths aligned to `Mat_Face` UVs (smooth cheek curve + neat small anime nose shadow).
     - Compile via `akasaki1211/sdf_shadow_threshold_map`: `python run.py -i <frames_dir> -o textures -n Face_SDF_16bit -b 16 -c gray -f bilateral -d 11`, then pack cleanly into a 16-bit RGBA texture matching the target shader's exact channel layout (`R` = SDF threshold, `G` = mirrored/secondary, `B` = normal-shadow blend, `A` = shadow strength).
   - **`Hair_Shift.png`**, **`Toon_ColorRamp_LUT.png`** (warm rosy fake-SSS terminator line on skin, cool deep-violet shadow shift on hair/leather), and **`Outline_WidthMask.png`** (`0.0` nose/inner face, `0.45` jaw, `0.9–1.0` hair/jacket/boots).
3. **Shape-Key-Safe Custom Face Normals (CRITICAL — NO `modifier_apply`!):**
   - Fit a smooth proxy ellipsoid to `Base_Head` (centered behind the nose bridge).
   - Write a **Python `bpy` + `mathutils.bvhtree.BVHTree` normal-transfer script** that samples surface normals from the proxy ellipsoid, blends them via a face-mask vertex group (preserving crisp lip/eyelid crease normals), and writes them directly onto `Base_Head` using **`Base_Head.data.normals_split_custom_set(loop_normals)`** — leaving ALL Shape Keys 100% intact! **NEVER call `customdata_custom_splitnormals_clear()` on `Base_Head` after this step!**
4. **Smooth Averaged Outline Normals & Preview-Only Blender NPR Outlines:**
   - Compute topology-averaged smooth normals per vertex (bridging split UV/sharp edges) and store them in a vertex color attribute (`Outline_Normals` RGB + thickness weight in Alpha).
   - For **Blender 5.2 viewport/render look-dev ONLY**, build a **Geometry Nodes Inverted-Hull modifier** that reads `Outline_Normals` + Alpha, extrudes/flips faces, and assigns a dark tinted outline material. **Mark this Geometry Nodes outline modifier PREVIEW-ONLY (explicitly disabled/excluded on FBX/VRM/GLB export so it never doubles geometry or fights `lilToon`/`MToon10` outlines!)**.
5. **Gate 4 Verification:** Render and visually inspect via `read_file`:
   - `qa_renders/gate4_sun_sdf_sweep.png` (8-angle 360° sun sweep across Yulya's face — crisp hand-drawn cel shadows, zero blotches!)
   - `qa_renders/gate4_lookdev_8angle.png` (8-angle turnaround Jacket-ON & Jacket-OFF + close-ups of face, harness, plaid skirt, boots, and jacket sleeve patches). Save immutable `blender/03_lookdev.blend`.

### Phase 5 — AAA Rigging, Twist Bones, Physics Chains, 52 ARKit Blendshapes & Animations (`blender/04_rigged_animated.blend`)
1. **Core Humanoid Skeleton (~70 Bones in VRM 1.0 T-Pose Rest):**
   - Verify exact VRM 1.0 / Unity Humanoid bone hierarchy (`Hips`..`Head`, `Left/RightEye`, full 15 finger bones/hand) + upper-arm, forearm, and thigh **twist bones** (configured as VRM 1.0 Roll Constraints).
2. **Secondary Physics Bone Chains (~95–115 Bones) + Anatomical Colliders:**
   - **Hair (~66 bones):** 3 chains × 8 bones per twin-tail (48), 3 front bang chains × 3 bones (9), 2 side-lock chains × 3 bones (6), `Ahoge_01..03` (3).
   - **Outfit & Accessories (~40 bones):** 8 radial skirt chains × 3 bones (24), left/right hip chain bones (6), choker diamond pendant (2), left/right earring swing bones (2), **asymmetric dangling left-jacket webbing strap chain (3 bones)**, and subtle jacket hem/collar follow bones (3–4).
   - **VRM 1.0 SpringBone Colliders:** Configure capsule/sphere colliders on `armature.data.vrm_addon_extension.spring_bone1` attached to `Head`, `Neck`, `UpperChest`, `Chest`, `Spine`, `Hips`, `UpperArm_L/R`, `LowerArm_L/R`, and `UpperLeg_L/R` so twin-tails, skirt, and jacket strap physically slide over the body and jacket without ever clipping inside!
3. **Precision Weight Painting & Hard GPU Skinning Invariants:**
   - Transfer body weights to fitted outfit (`Bustier`, `ArmStraps_R`, `ThighGarter_R`, `Boots`, and `Outfit_Jacket_Unit7`) locally in Blender using `DATA_TRANSFER` (nearest surface) + geodesic harmonic smoothing + clean elbow/shoulder corrective refinement (ONLY fall back to Colab `SkinTokens`/`UniRig` if local jacket sleeve weighting fails extreme-pose QA!).
   - Enforce programmatically via Python:
     - **Max 4 bone weights per vertex** (`vertex_group_limit_total(limit=4)` + `vertex_group_normalize_all()`).
     - **`max(arm_weights on Hair_System) == 0.0`** (ZERO arm-to-hair pulling!).
   - Add **Pose-Space Corrective Shape Keys** on shoulders/hips/knees if extreme poses show volume collapse.
4. **Full 52 Apple ARKit + 18 VRM 1.0 + 6 Hero Facial Expressions:**
   - Author/transfer all **52 Apple ARKit FACS shape keys** cleanly on `Base_Head`, polish the 6 Hero Expressions (`Neutral`, `Relaxed_Smile`, `Wink_L`, `Wink_R`, `Happy_Laugh`, `Surprised`) directly against `refs/expr_*.png` (verifying zero eyeball-through-eyelid clipping!), and bind all VRM 1.0 expressions inside `armature.data.vrm_addon_extension.vrm1.expressions`.
5. **Animations Suite (Blender 5.2 Slotted Actions + NLA Tracks):**
   - Author/retarget clean clips: `Idle_Breathing`, `Walk_Cycle`, `Run_Cycle`, `Greeting_Wave` (zero-clip outward wave + `Wink_L`!), and `StressTest_Extremes` (A-pose, T-pose, 170° overhead arms, deep squat, 75° spine twist, ±20° twin-tail sway back-view).
   - Export standalone animation clips (`exports/clips/idle.glb`, `exports/clips/wave.glb`, `exports/clips/walk.glb`) so `web_yulya/` can cleanly retarget/play them on `Yulya_Unit7.vrm`!
6. **Gate 5 Verification:** Render & inspect `qa_renders/gate5_expressions_6up.png` (3×2 grid comparing all 6 Hero Expressions side-by-side vs. `pics/`) and `qa_renders/gate5_extreme_poses_stress.png` (all 6 extreme poses + back-view hair sway). Save immutable `blender/04_rigged_animated.blend`.

### Phase 6 — Production Exports, Unity 6000.6.8f1 URP (`lilToon` 2.4.1) & WebGL2 (`three-vrm`) Showcases
1. **Save Clean Master Source:** `blender/Yulya_Unit7_Master.blend` (packed textures, clean Collections, Geometry Nodes preview outlines isolated from export).
2. **Export VRM 1.0 (`exports/Yulya_Unit7.vrm`):** Disable preview-only Blender outline modifiers, verify T-Pose rest, set `armature.data.vrm_addon_extension.spec_version = "1.0"`, populate `vrm1` (`meta`, `humanoid`, `expressions`, `look_at`), `spring_bone1` (springs + colliders), and `node_constraint1` (twist Roll Constraints), export via `bpy.ops.export_scene.vrm()`, and confirm 0 VRM validation errors!
3. **Export Unity FBX & Standalone Web GLB:**
   - `exports/Yulya_Unit7_Unity.fbx` (`apply_unit_scale=True`, custom split normals preserved, shape keys + animations included, `add_leaf_bones=False`, preview outline modifiers OFF).
   - `exports/Yulya_Unit7_Web.glb` (glTF 2.0 `+Y Up`, `NLA_TRACKS`, native `export_image_format='WEBP'` and/or `npx @gltf-transform/cli optimize`).
4. **Build Unity `6000.6.8f1` URP Showcase (`%LOCALAPPDATA%\yulya_build\unity_yulya` → clean source mirrored to `unity_yulya/`):**
   - Create/open project pinned to Unity **`6000.6.8f1`** via `C:\Users\adith\AppData\Local\Unity\bin\unity.exe` + `com.unity.pipeline`.
   - Add verified UPM packages in `Packages/manifest.json`:
     - `"jp.lilxyzw.liltoon": "https://github.com/lilxyzw/lilToon.git?path=Assets/lilToon#2.4.1"`
     - `"com.vrmc.gltf": "https://github.com/vrm-c/UniVRM.git?path=/Packages/UniGLTF#v0.131.4"`
     - `"com.vrmc.vrm": "https://github.com/vrm-c/UniVRM.git?path=/Packages/VRM10#v0.131.4"`
   - **Immediate Unity 6 Compile & Shader Check:** Verify zero compile/Render-Graph shader errors in Unity Console right after package import!
   - **Dual-Asset Unity Architecture & Editor `AssetPostprocessor` (Mandatory):**
     - **Live Hero Prefab (`Yulya_Unit7.vrm` via `UniVRM` 0.131.4):** Instantiate `Yulya_Unit7.vrm` inside `YulyaShowcase.unity` so Unity automatically gets `Vrm10Instance`, all `Vrm10SpringBone` chains + Colliders, VRM Expressions, `Vrm10LookAt`, twist Roll Constraints, and preserved glTF custom split normals; remap its 8 material slots cleanly onto the authored `lilToon` 2.4.1 / Face-SDF materials!
     - **Standalone FBX Deliverable & Animation Source (`Yulya_Unit7_Unity.fbx`):** Also import `Yulya_Unit7_Unity.fbx` through an Editor `AssetPostprocessor` enforcing `modelImporter.importNormals = ModelImporterNormals.Import` (NEVER `Calculate`!) and Humanoid Avatar (`all bones green`, `scale == (1,1,1)`, `bounds.size.y ≈ 1.70 m`) — validating the standalone Unity FBX deliverable AND providing the Unity Humanoid `AnimationClip`s (`Idle`, `Walk`, `Run`, `Wave`) played by the `Animator` on the `Yulya_Unit7.vrm` hero prefab!
     - **Texture Import Rules (`AssetPostprocessor`):** Enforce **`sRGBTexture = false` and `TextureImporterCompression.Uncompressed`** (`RGBA16`/`R16`) on `Face_SDF_16bit.png` (BC7/DXT destroys 16-bit SDF gradients!) and **`sRGBTexture = false`** on `*_ILM.png`, `Hair_Shift.png`, and `Outline_WidthMask.png`.
   - **Inspect-Before-Wire `lilToon` 2.4.1 Shader Setup:**
     - Read the installed `lilToon` v2.4.1 `.shader`/`.hlsl` files (`lil_vert_outline.hlsl`, shadow/SDF includes) FIRST to verify exact property names and channel layouts!
     - Configure `Mat_Face`: wire `Face_SDF_16bit.png` into `lilToon`'s verified SDF channels (OR, if deeper Genshin-exact directional XZ flip precision is needed, attach a clean Unity 6 URP custom Face-SDF HLSL shader adapted from `ColinLeung-NiloCat` driven by `YulyaFaceSDFController.cs` passing live `Head.forward` / `Head.right` vectors every frame!).
     - Configure `Mat_Eyebrows` + `Mat_Hair` with a **Unity 6 URP Render Graph Stencil Renderer Feature** (validated with `validate-urp-render-graph-renderer-feature`) so brows softly read through overlapping bangs like Genshin/WuWa!
     - Configure `Mat_Hair` (anisotropic angel-ring + smooth-normal outline), `Mat_Body_Skin` (opaque fresnel sheer stockings + mouth interior), `Mat_Outfit`, `Mat_Eyes_Iris`, `Mat_Eyes_Cornea`, `Mat_Gems_Metal` (subtle selective bloom via `urp-postprocessing`), and active `Vrm10SpringBone` + Colliders.
   - Build `Assets/Scenes/YulyaShowcase.unity` with neutral calibrated studio cyclorama (`craft-game-floors`) + orbit camera + clean UI: **360° Sun-Angle Slider**, **Expression Switcher (`Neutral` / `Relaxed` / `Wink_L` / `Wink_R` / `Happy` / `Surprised`)**, **Animation Switcher (`Idle` / `Walk` / `Wave`)**, and **Jacket-ON / Jacket-OFF Toggle** (toggling `Outfit_Jacket_Unit7` ↔ `Outfit_ArmStraps_R`!).
   - Enter Unity Play Mode, confirm frame advancement & zero Console errors, and capture Game View screenshots (`qa_renders/gate6_unity_playmode.png`)!
5. **Build Interactive WebGL2 Showcase (`%LOCALAPPDATA%\yulya_build\web_yulya` → clean source mirrored to `web_yulya/`):**
   - Stage `Yulya_Unit7.vrm`, standalone animation clips (`idle.glb`, `walk.glb`, `wave.glb`), AND auxiliary shader textures (`Face_SDF_16bit.png`, `Hair_Shift.png`, `Toon_ColorRamp_LUT.png`) inside `web_yulya/public/` (note: standard VRM `MToon10` does not embed non-MToon maps, and browser PNG `TextureLoader` decodes to 8-bit linear in WebGL2 whereas Unity preserves uncompressed 16-bit `RGBA16`/`R16`).
   - Load **`Yulya_Unit7.vrm`** via **`@pixiv/three-vrm`** (preserving native VRM 1.0 Expressions, Eye LookAt, and SpringBone hair/skirt physics!) and retarget `idle.glb`, `walk.glb`, and `wave.glb` cleanly onto the VRM humanoid skeleton.
   - Inject a clean Three.js `onBeforeCompile` / custom `ShaderMaterial` Face-SDF + Hair Angel-Ring upgrade on `Mat_Face` & `Mat_Hair` driven by the live `head` bone world forward/right vectors!
   - Stage on a clean light architectural gallery cyclorama (NO dark neon slop!), add smooth world-to-local cursor gaze tracking (`Eye → Head → Neck → Spine`), **Animation Switcher (`Idle` / `Walk` / `Wave`)** + click-triggered `Wave` + `Wink_L`, expression buttons, sun-angle slider, and deterministic `Jacket_ON` / `Jacket_OFF` toggle (`Outfit_Jacket_Unit7` ↔ `Outfit_ArmStraps_R`).
   - Verify **headfully** in a real GPU-accelerated browser via `chrome-devtools` MCP: log `WEBGL_debug_renderer_info` (confirming real GPU, not SwiftShader), verify `0` console/page errors, verify smooth FPS, and capture screenshots (`qa_renders/gate6_web_live.png`).

---

## 8. Mandatory Failure-Prevention Guardrails

1. **Unicode `…` Filenames in `pics/`:** Always glob by hash (`*ea8e16be*.png`, `*bece193d*.png`)—never hardcode ASCII `...`.
2. **Shape Keys + Custom Normals in Blender:** NEVER call `bpy.ops.object.modifier_apply()` for `DATA_TRANSFER` on `Base_Head` (crashes on Shape Keys!). Use `BVHTree` + `normals_split_custom_set(loop_normals)`. Never clear custom split normals on `Base_Head` afterward!
3. **Preview-Only Outlines in Blender:** Never export an active Blender Geometry Nodes / `Solidify` inverted-hull modifier into Unity or VRM!
4. **VRM 1.0 T-Pose Rest Lock:** Always keep the VRM skeleton's Rest Position in T-Pose and use `Ref_APose` for reference matching.
5. **Unity Importer Hygiene:** Enforce `ModelImporterNormals.Import` on FBX, and `sRGBTexture = false` + `Uncompressed` on `Face_SDF_16bit.png` via `AssetPostprocessor`.
6. **OneDrive File-Lock Protection:** Run heavy Unity `Library/` builds and `npm install` in `%LOCALAPPDATA%\yulya_build\` and mirror clean source files into the workspace—never thrash OneDrive with 10 GB of temp caches.
7. **Colab Pro Billing & CUDA Safety:** Never run `--new-env` (no `conda` on Colab), enforce a 12-min compile cap per tier, ALWAYS run `colab stop --all` right after downloads, and confirm `colab sessions` is empty.
8. **Zero Raw AI Slop:** No neon grid floors, no uniform `roughness = 0.5`, no floating boots (`min_z != 0`), no paper-thin jacket/skirt walls, no arm-strap poke-through in Jacket-ON mode, and no surviving Gemini/AI watermarks in any texture or crop.

---

## 9. Fail-Closed Quantitative Budgets & Multi-Persona Panel QA Gate

Before declaring completion, run an automated QA script generating `qa_renders/qa_receipt.json` AND visually inspect **all 6 mandatory evidence contact sheets** via `read_file`:

### Quantitative Pass/Fail Thresholds (ALL Must Pass)
| Metric | Required AAA Pass Target |
|---|---|
| **Total Triangle Count (LOD0)** | Jacket-OFF: `30,000–52,000` tris · Jacket-ON: `≤ 68,000` tris (hard ceiling `75,000`) |
| **Material Count (Draw Calls)** | `≤ 8` materials total (`Mat_Face`, `Mat_Eyes_Iris`, `Mat_Eyes_Cornea`, `Mat_Eyebrows`, `Mat_Hair`, `Mat_Body_Skin`, `Mat_Outfit`, `Mat_Gems_Metal`) |
| **Mesh Health (`blender-cli verify`)** | `0` non-manifold edges on solid parts, `0` zero-area faces, `0` loose vertices, `0` inverted face normals |
| **Scale, Grounding & Rest Pose** | Barefoot `1.65 m` / Boots `1.70 m` (`±0.02 m`), `min_z == 0.000 m`, all object scales `(1, 1, 1)`, VRM 1.0 Rest Pose = T-Pose |
| **GPU Skinning Compliance** | Max `4` bone weights/vert, `100%` normalized (`sum == 1.0 ± 1e-4`), **`0.0` arm weight bleed on hair** |
| **Custom Normals & 16-Bit Face SDF** | Explicit custom split normals verified on `Base_Head`; symmetric-`U=0.5` Face UV; 16-bit uncompressed Linear `Face_SDF_16bit.png` wired |
| **Blendshapes** | All `52` Apple ARKit + `17` active VRM 1.0 + `5` active Hero Presets (`Relaxed_Smile`, `Wink_L`, `Wink_R`, `Happy_Laugh`, `Surprised`) verified non-zero & zero clipping, plus `Neutral` / `neutral` verified as clean flat-mouth rest state (`delta == 0.0`) |
| **Toggle & Watermark Cleanliness** | `Jacket_ON` cleanly hides `Outfit_ArmStraps_R` (0 poke-through); 0 AI/Gemini watermark traces anywhere |
| **Engine Health (Unity 6 + Web)** | `0` Console errors, `0` pink/broken shaders, `Yulya_Unit7.vrm` live with active `Vrm10SpringBone` + `Yulya_Unit7_Unity.fbx` validated (`Normals = Import`, green Humanoid Avatar), real GPU renderer verified in WebGL2 (not SwiftShader) |

### 6 Mandatory Visual Evidence Contact Sheets (Inspect Every One with `read_file`)
1. `qa_renders/qa_01_turnaround_comparison.png` — 8-angle renders (Jacket-ON & Jacket-OFF, proving zero arm-strap poke-through!) side-by-side against `pics/` sheets.
2. `qa_renders/qa_02_expressions_sheet.png` — Close-up 6-expression sheet (`Neutral` flat mouth, `Relaxed_Smile`, `Wink_L`, `Wink_R`, `Happy_Laugh`, `Surprised` — zero watermark bleed!) side-by-side against `pics/` expression panels.
3. `qa_renders/qa_03_face_sdf_360_sun.png` — 8-angle rotating sun sweep (`0°` to `315°`) on Yulya's face proving crisp hand-drawn Genshin-style cel shadows with zero polygon blotches.
4. `qa_renders/qa_04_poses_physics_stress.png` — Extreme poses (T-pose, A-pose, arms 170° up, wave, deep squat, 75° spine twist, ±20° twin-tail sway back-view) proving zero clipping, zero spikes, and clean joint/skirt/strap deformation.
5. `qa_renders/qa_05_wireframe_uv_normals.png` — Quad wireframe close-up on face & joints + UV checkerboard texel check + custom normal visualization.
6. `qa_renders/qa_06_unity_and_web_live.png` — Live Unity `6000.6.8f1` (`lilToon` 2.4.1 + `UniVRM` 0.131.4) Play Mode captures + live headful GPU-accelerated WebGL2 (`@pixiv/three-vrm`) browser captures showing Jacket-ON/OFF, Wink, Wave, and sun sweep.

### Mandatory Multi-Persona Panel Review Loop
Review all 6 contact sheets and `qa_receipt.json` from the perspective of **8 strict reviewers** (launch a fresh read-only review subagent seeing only the Design Bible, `pics/`, renders, and receipt):
1. **Requirements Auditor** — Every Design Bible detail, both Jacket-ON/OFF modes, exact asymmetry, 360° back continuity, all deliverables (`blend`, `vrm`, `fbx`, `glb`, Unity 6, Web).
2. **AAA Anime Technical Artist (Genshin/WuWa Purist)** — Face SDF shadow sweep, spherized normals, hair angel-ring, brow-over-bangs stencil, crisp tapered outlines, eye parallax depth, opaque fresnel stockings.
3. **Likeness & Craft Critic** — Face proportions, crimson-brown outer eyeliner accent, oval catchlights, blush hatching, left-curling ahoge, 4-strap + sternum harness, plaid continuity, boot piping/outer buckles, clean `"UNIT 7"` jacket graphics.
4. **Rigging & Physics TD** — VRM 1.0 T-Pose retargeting, twist bones, SpringBone hair/skirt/dangling-strap dynamics, zero clipping, clean eyelid closure during `Wink_L`/`Wink_R`/`Happy_Laugh`.
5. **Performance Engineer** — Polycount, ≤ 8 materials, uncompressed 16-bit SDF + lean atlases, max 4 bone influences, 60+ FPS in Unity 6 & WebGL2.
6. **QA & Maintainer** — Clean Blender Collections/naming, immutable milestones, reproducible scripts, clean OneDrive mirror without `Library/`/`node_modules/` bloat.
7. **License & Security Auditor** — Verified MIT/CC0 entries in `ATTRIBUTIONS.md`, zero copyrighted game rips, `colab sessions` confirmed empty (`0` active VMs).
8. **Red Team** — Actively inspect worst-case angles (under-chin, back of skirt/jacket, inside hair parting, profile nose shadow, armpit during wave, boot-to-floor contact, sleeve cuffs during Jacket-ON).

Log every defect (`S0` blocker → `S3` cosmetic). **Fix ALL `S0`, `S1`, and `S2` defects at the root cause, re-render, and re-verify** until a full clean panel pass finds zero remaining `S0`/`S1`/`S2` defects.

---

## 10. Final Deliverable Report Format

When—and ONLY when—all gates pass after the final edit, present a concise final report with clickable links to:
1. All produced deliverables (`blender/Yulya_Unit7_Master.blend`, `exports/Yulya_Unit7.vrm`, `exports/Yulya_Unit7_Unity.fbx`, `exports/Yulya_Unit7_Web.glb`, `unity_yulya/`, `web_yulya/`, `ATTRIBUTIONS.md`).
2. Quantitative `qa_receipt.json` summary + linked QA contact sheets (`qa_01` through `qa_06`).
3. Colab Pro compute-unit usage summary (confirming `0` active VMs).
4. Every defect caught and fixed during panel QA, plus any honestly disclosed `S3` notes or optional future upgrades (e.g., adding the alternate sleek non-plaid harness variant from Sheet #3 onto the exact same modular rig!).
