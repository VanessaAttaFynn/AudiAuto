// Moves between the views from top to bottom: mouse wheel, arrow buttons or arrow keys.
import * as THREE from 'three';

const CENTRE = new THREE.Vector3(0, 0.55, 0);

// To add a view later, add it here and in index.html.
export const VIEWS = [
  { id: 'showroom', camera: [5.5, 1.35, 5.0] },
  { id: 'engineering', camera: [4.85, 2.95, 7.0] },
];

export function createViews({ camera, controls, canvas, onMove, onArrive }) {
  const up = document.getElementById('up');
  const down = document.getElementById('down');
  const links = [...document.querySelectorAll('#views a')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0, position = 0, glide = null;

  // Tall screens need the camera further back to fit the whole car.
  function cameraFor(index) {
    const back = THREE.MathUtils.clamp(1.65 / (innerWidth / innerHeight), 1, 1.7);
    const spot = new THREE.Vector3(...VIEWS[index].camera).sub(CENTRE).multiplyScalar(back);
    const s = new THREE.Spherical().setFromVector3(spot);
    s.radius = Math.min(s.radius, controls.maxDistance);
    return s;
  }

  function place(s) {
    camera.position.setFromSpherical(s).add(CENTRE);
    camera.lookAt(CENTRE);
  }

  function showCurrent() {
    document.body.dataset.view = VIEWS[current].id;
    up.disabled = current === 0;
    down.disabled = current === VIEWS.length - 1;
    links.forEach((link, i) => (i === current ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current')));
  }

  function go(index) {
    index = THREE.MathUtils.clamp(index, 0, VIEWS.length - 1);
    if (index === current) return;
    current = index;
    showCurrent();
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(CENTRE));
    const to = cameraFor(index);
    to.theta = from.theta + Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta)); // shortest way round
    glide = { time: 0, length: still.matches ? 0.001 : 1.7, start: position, from, to };
    controls.enabled = false;
  }

  up.addEventListener('click', () => go(current - 1));
  down.addEventListener('click', () => go(current + 1));
  links.forEach((link, i) => link.addEventListener('click', (e) => { e.preventDefault(); go(i); }));

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); go(current + 1); }
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); go(current - 1); }
  });

  // One scroll moves one view. After that, wait for the wheel to rest, because
  // laptop touchpads keep sending scroll for a moment after your fingers stop.
  let total = 0, waiting = false, rest = 0;
  canvas.addEventListener('wheel', (e) => {
    if (e.ctrlKey) return; // Ctrl + scroll, or a touchpad pinch, zooms instead
    e.preventDefault();
    e.stopImmediatePropagation();
    clearTimeout(rest);
    rest = setTimeout(() => { waiting = false; total = 0; }, 160);
    if (waiting || glide) return;
    total += e.deltaY * (e.deltaMode === 1 ? 30 : 1);
    if (Math.abs(total) > 40) {
      waiting = true;
      go(current + Math.sign(total));
      total = 0;
    }
  }, { passive: false, capture: true });

  place(cameraFor(0));
  showCurrent();

  return {
    get current() { return VIEWS[current].id; },
    go,
    zoom(factor) {
      if (glide) return;
      const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(CENTRE));
      s.radius = THREE.MathUtils.clamp(s.radius * factor, controls.minDistance, controls.maxDistance);
      place(s);
    },
    // Returns true while gliding.
    update(dt) {
      if (!glide) return false;
      glide.time = Math.min(glide.length, glide.time + dt);
      const t = glide.time / glide.length;
      const e = t * t * t * (t * (t * 6 - 15) + 10);
      const mix = (a, b) => a + (b - a) * e;
      place(new THREE.Spherical(mix(glide.from.radius, glide.to.radius), mix(glide.from.phi, glide.to.phi), mix(glide.from.theta, glide.to.theta)));
      position = mix(glide.start, current);
      if (t >= 1) { position = current; glide = null; controls.enabled = true; }
      onMove(position);
      if (!glide) onArrive(VIEWS[current].id);
      return true;
    },
  };
}
