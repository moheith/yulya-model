/**
 * WebGL2 sRGB renderer, Three.js scene, camera presets, GPU detection,
 * and soft studio contact shadow setup.
 */
import * as THREE from 'three';
import { CAMERA_FOV, CAMERA_PRESETS, Z } from '../config/constants.js';

export function createStageRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const gl = renderer.getContext();
  const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const gpuRenderer = dbgInfo ? gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) : 'WebGL2';
  const gpuShort = (() => {
    const m = gpuRenderer.match(/(RTX|GTX|RX|Arc|Apple M\d|Radeon|UHD|Iris)\s*[A-Za-z0-9]+/i);
    return m ? m[0].trim() : gpuRenderer.slice(0, 18);
  })();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, window.innerWidth / window.innerHeight, 0.1, 30);
  const camState = {
    ...CAMERA_PRESETS.playground,
    tx: CAMERA_PRESETS.playground.x,
    ty: CAMERA_PRESETS.playground.y,
    tz: CAMERA_PRESETS.playground.z,
    preset: 'playground',
  };
  camera.position.set(camState.x, camState.y, camState.z);

  // Soft studio contact shadow beneath boots
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d');
  const sGrad = sctx.createRadialGradient(128, 64, 14, 128, 64, 118);
  sGrad.addColorStop(0, 'rgba(46, 34, 78, 0.24)');
  sGrad.addColorStop(0.55, 'rgba(46, 34, 78, 0.09)');
  sGrad.addColorStop(1, 'rgba(46, 34, 78, 0.0)');
  sctx.fillStyle = sGrad;
  sctx.fillRect(0, 0, 256, 128);

  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, 0.18),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(shadowCanvas),
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  shadowMesh.position.set(0, -0.84, 0);
  shadowMesh.renderOrder = Z.SHADOW;
  scene.add(shadowMesh);

  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  return { renderer, scene, camera, camState, gpuRenderer, gpuShort, shadowMesh, resize };
}
