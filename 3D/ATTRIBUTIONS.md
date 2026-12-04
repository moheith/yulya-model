# ATTRIBUTIONS — Yulya (Unit 7) 3D Character Production

All third-party open-source assets, tools, shaders, and packages used in this project are documented below with exact provenance, pinned versions/tags, and verified licenses.

| Component | Repository / Source | Version / Tag | License | Usage |
|---|---|---|---|---|
| **User Concept Art (`pics/`)** | Local workspace `pics/` (4 × 2K sheets) | Original user input | User-owned | Primary visual reference for Yulya |
| **VRM 1.0 Quad Anime Female Base & Twist Rig** | `pixiv/three-vrm` (`packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm`) — https://github.com/pixiv/three-vrm | `v1.0.1` (`dev`) | VRM 1.0 Permissive License (pixiv Inc.: `commercialUsage=corporation`, `modification=allowModificationRedistribution`, `allowRedistribution=true`) | VRM 1.0 humanoid + Roll/Aim twist skeleton, high-res anime head/face/eyes/brows/mouth topology & 58 baseline facial shape keys |
| **CC0 Watertight Female Anime Body Mesh** | `madjin/vrm-samples` (`vroid/beta/Vita.vrm`) — https://github.com/madjin/vrm-samples | `master` (`CC0`) | CC0 (verified in embedded VRM JSON `meta.licenseName == "CC0"`) | Complete watertight un-culled quad female body mesh (neck, shoulders, full bust, torso, hips, legs, hands, feet) |
| **Colab 3D Maquette Reference Pipeline** | `Tencent-Hunyuan/Hunyuan3D-2` + HF `tencent/Hunyuan3D-2mv` — https://github.com/Tencent-Hunyuan/Hunyuan3D-2 | `main` (`fp16`) | Tencent Hunyuan3D-2 Community License | Non-rendering 3D silhouette/volume maquettes (`maquette_jacket_on.glb`, `maquette_jacket_off.glb`) used strictly as 3D modeling reference guides (zero raw AI geometry shipped) |
| **16-Bit Face SDF Shadow Threshold Compiler** | `akasaki1211/sdf_shadow_threshold_map` — https://github.com/akasaki1211/sdf_shadow_threshold_map | `main` | MIT | Generates 16-bit smooth bilateral-filtered anime Face SDF shadow threshold map (`textures/Face_SDF_16bit.png`) from ordered 0°–180° shadow frames |
| **VRM Add-on for Blender** | `saturday06/VRM-Addon-for-Blender` — https://github.com/saturday06/VRM-Addon-for-Blender | `4.10.5` (`bl_ext.user_default.vrm`) | MIT | VRM 1.0 Humanoid, Expressions, LookAt, SpringBone & ColliderGroup authoring and `.vrm` export in Blender 5.2.3 LTS |
| **lilToon Unity URP Anime Shader** | `lilxyzw/lilToon` — https://github.com/lilxyzw/lilToon | `2.4.1` (`jp.lilxyzw.liltoon@2.4.1`) | MIT | AAA anime cel shading, rim lighting, inverted-hull outlines, and Stencil Ref 2 bangs masking in `unity_yulya/` |
| **UniVRM (UniGLTF + VRM10)** | `vrm-c/UniVRM` — https://github.com/vrm-c/UniVRM | `v0.131.4` (`com.vrmc.gltf@0.131.4`, `com.vrmc.vrm@0.131.4`) | MIT | Native VRM 1.0 import, Expressions, and real-time `Vrm10SpringBone` physics in Unity `6000.6.8f1` URP |
| **Three.js** | `mrdoob/three.js` — https://github.com/mrdoob/three.js | `0.174.0` | MIT | WebGL2 renderer, OrbitControls, GLTFLoader, and AnimationMixer in `web_yulya/` |
| **@pixiv/three-vrm** | `pixiv/three-vrm` — https://github.com/pixiv/three-vrm | `3.6.1` | MIT | Native VRM 1.0 loader, MToonMaterial, ExpressionManager, and SpringBoneManager in `web_yulya/` |
| **Vite** | `vitejs/vite` — https://github.com/vitejs/vite | `6.4.6` | MIT | Dev server and production ES bundler for `web_yulya/` |
