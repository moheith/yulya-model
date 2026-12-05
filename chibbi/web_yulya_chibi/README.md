# Chibi Yulya (Unit 7) — Live2D Full-Body Showcase & Hitbox Playground

Interactive WebGL2 / Three.js 2.5D Live2D-style Chibi character with custom GLSL warp deformers, 14 interpolated anime expressions, per-part elastic pull physics, and a DOM-synced 2D AABB hitbox playground.

## Architecture

```text
chibbi/web_yulya_chibi/
├── index.html                  # Stage canvas, DOM world layer, hitbox canvas & Studio Inspector UI
├── src/
│   ├── main.js                 # Renderer, 15-layer bone hierarchy, input wiring & 60 FPS loop
│   ├── shaders.js              # Custom GLSL warp deformers (legs, arms, torso, neck, cheek pinch, blush, 5-layer eyes, hair)
│   ├── expressions.js          # Canonical 14-expression configuration table & interpolated state factory
│   ├── springs.js              # Shared Spring1D / Spring2D harmonic oscillators & angle helpers
│   ├── bodyPull.js             # 10 anatomy-locked body hitboxes & elastic cheek/arm/leg/tail/ahoge pull physics
│   ├── playground.js           # DOM-to-world AABB platformer physics, draggable/editable boxes & autonomous Shimeji AI
│   └── style.css               # Studio pastel theme, Inspector layout & interactive stage box styling
└── public/rig_parts/           # Active transparent sRGB rig textures (57 files, zero unused assets)
```

## Controls & Interactions

- **Pull Body Parts:** Grab and drag Yulya's **cheeks** (mochi stretch + `><` panic), **arms** (elastic stretch + surprised), **legs/boots** (balance arms + teary), **twin-tails** (anchored silky curve + dizzy `@@`), or **ahoge** (spring stretch + starry).
- **Pick Up & Drop:** Grab her **hoodie torso** to carry her smoothly around the stage and drop her onto any box or text card (shake fast while carrying to make her dizzy!).
- **Headpat Combo:** Click the top of her head (`3+` times in a row unlocks glowing **Heart Pupils ♥**).
- **Interactive Boxes & Text:** Drag boxes anywhere (she rides along if standing/sitting on them), click a box to send her there, **double-click** any box to edit its text live, or use **`+ Box` / `+ Text` / `Show Hitboxes`** in the Inspector.
- **Keyboard Play:** `A` / `D` (or `←` / `→`) to walk, `Space` / `W` / `↑` to jump, `S` / `↓` to sit (or `S + Space` to drop through one-way platforms).

## Development

```bash
npm install
npm run dev       # Start local Vite dev server
npm run build     # Production build to dist/
```
