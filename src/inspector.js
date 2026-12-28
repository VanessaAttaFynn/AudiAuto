// The parts list, the info card, and clicking on the car itself.
import * as THREE from 'three';
import { PART_INFO } from './engineering.js';

export function createInspector({ engineering, camera, canvas, isOpen, redraw }) {
  const list = document.getElementById('parts');
  const seeThrough = document.getElementById('see-through');
  const info = document.getElementById('info');
  const buttons = {};

  function choose(key) {
    engineering.select(key);
    for (const [k, button] of Object.entries(buttons)) button.setAttribute('aria-pressed', String(k === key));
    if (key) {
      const { name, about } = PART_INFO[key];
      info.querySelector('h2').textContent = name;
      info.querySelector('p').textContent = about;
      info.querySelector('small').textContent = `Drawn with ${Math.round(engineering.parts[key].triangles).toLocaleString('en')} triangles`;
    } else {
      info.querySelector('h2').textContent = 'Pick a part';
      info.querySelector('p').textContent = 'Click the car, or choose from the list.';
      info.querySelector('small').textContent = '';
    }
    redraw();
  }

  for (const key of Object.keys(PART_INFO)) {
    if (!engineering.parts[key]) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = PART_INFO[key].name;
    button.addEventListener('click', () => choose(engineering.selected === key ? null : key));
    buttons[key] = button;
    const item = document.createElement('li');
    item.append(button);
    list.append(item);
  }

  seeThrough.addEventListener('click', () => {
    engineering.setSeeThrough(!engineering.seeThrough);
    seeThrough.setAttribute('aria-pressed', String(engineering.seeThrough));
    redraw();
  });

  // A click picks a part. A drag turns the car, so ignore those.
  const raycaster = new THREE.Raycaster();
  let start = null;
  canvas.addEventListener('pointerdown', (e) => { start = e.isPrimary ? [e.clientX, e.clientY] : null; });
  canvas.addEventListener('pointerup', (e) => {
    if (!start || !isOpen() || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5) return;
    const box = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(
      ((e.clientX - box.left) / box.width) * 2 - 1,
      -((e.clientY - box.top) / box.height) * 2 + 1,
    ), camera);
    choose(engineering.pick(raycaster));
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) choose(null); });

  choose(null);
  return { choose };
}
