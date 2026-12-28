// Starts everything: camera, studio, car, and drawing.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStudio } from './studio.js';
import { loadCar } from './car.js';
import { createEngineering } from './engineering.js';
import { createInspector } from './inspector.js';
import { createViews } from './views.js';

const canvas = document.getElementById('view');
const loading = document.getElementById('loading');
const status = document.getElementById('status');
const bar = document.querySelector('#bar i');

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.localClippingEnabled = true; // lets the scan line cut the car
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const studio = createStudio(renderer, scene);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.55, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 3.4;
  controls.maxDistance = 12;
  controls.minPolarAngle = 0.75;
  controls.maxPolarAngle = Math.PI / 2 - 0.045;

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.5, 1.3));
  composer.addPass(new OutputPass());

  let sharpness = Math.min(devicePixelRatio, 1.5);
  let framesToDraw = 2;
  const redraw = (frames = 2) => { framesToDraw = Math.max(framesToDraw, frames); };

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(sharpness);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(sharpness);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    redraw();
  }

  addEventListener('resize', resize);
  controls.addEventListener('change', () => redraw());
  resize();

  const car = await loadCar(renderer, (e) => {
    if (e.total) bar.style.transform = `scaleX(${e.loaded / e.total})`;
  });
  scene.add(car.object);

  const engineering = await createEngineering(car);
  let inspector = null;
  const views = createViews({
    camera, controls, canvas,
    onMove(position) {
      const amount = THREE.MathUtils.clamp(position, 0, 1);
      engineering.setReveal(amount);
      studio.setTechnical(amount);
    },
    onArrive(view) { if (view !== 'engineering') inspector.choose(null); },
  });
  inspector = createInspector({ engineering, camera, canvas, redraw, isOpen: () => views.current === 'engineering' });
  document.getElementById('zoom-in').addEventListener('click', () => { views.zoom(0.88); redraw(); });
  document.getElementById('zoom-out').addEventListener('click', () => { views.zoom(1.14); redraw(); });

  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  await renderer.compileAsync(scene, camera);

  // Draw only while something moves, so the computer rests when the car is still.
  // If movement is slow, lower the sharpness a little until it is smooth.
  let last = 0, slow = 0, before = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - before) / 1000);
    before = now;
    const gliding = views.update(dt);
    if (!gliding) controls.update();
    if (engineering.update(dt) || gliding) redraw();
    if (framesToDraw <= 0) { last = 0; return; }
    framesToDraw--;
    composer.render();
    if (last) slow = now - last > 34 ? slow + 1 : Math.max(0, slow - 1);
    last = now;
    if (slow > 24 && sharpness > 0.7) {
      sharpness = Math.max(0.7, sharpness * 0.82);
      slow = 0;
      resize();
    }
  });

  loading.classList.add('done');
  // Handy in the browser console, and where the simulation will plug in later.
  window.autotwin = { THREE, renderer, scene, camera, controls, composer, car, studio, engineering, inspector, views, redraw };
}

if (location.protocol !== 'file:') {
  start().catch((error) => {
    console.error(error);
    status.textContent = 'The car could not load. Press F12 and send me the red text in the Console.';
  });
}
