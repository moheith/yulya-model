# Chibi Yulya (Unit 7) — Workspace Layout

Cleanly organized companion workspace separating the **runtime web app**, **archived source art/previews**, and **asset extraction scripts**.

```text
chibbi/
├── web_yulya_chibi/     # Active Vite + Three.js WebGL2 companion app (see its README.md)
│   ├── public/
│   │   ├── rig_parts/   # Exact 96 runtime sprites & 48-angle 360° atlas (zero unused files)
│   │   └── audio/voice/ # Exact 28 mastered ElevenLabs v4 voice-reaction clips (zero unused files)
│   └── src/             # Modular JS/CSS (config, core, rig, animation, audio, interaction, ui)
├── source/              # Non-runtime art provenance & motion references
│   ├── refs/            # Canonical character reference images (chibi_relaxed, chibi_wink_l)
│   ├── sheets/          # Illustrated & Google Flow source part/expression sheets
│   ├── previews/        # Google Flow motion preview videos used to choreograph animations
│   └── meta/            # Extracted landmark & rig metadata JSONs
└── scripts/             # Historical Python extraction scripts used to build rig sprites
```

## Run the App

```bash
cd web_yulya_chibi
npm install
npm run dev    # http://127.0.0.1:5175/
npm run build  # production bundle -> dist/
```

> **Note:** Earlier scripts in `scripts/` reference pre-reorganization paths (`rig_sheets/`, `rig_parts/`, `qa_renders/`). Runtime assets in `web_yulya_chibi/public/` are the single canonical source of truth.
