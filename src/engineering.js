// The engineering view: the same car drawn as lines, with parts you can pick.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const TOP = 1.4;      // just above the roof, in metres
const BOTTOM = -0.05; // just below the floor
const ACCENT = new THREE.Color(0xff3b2f);

export const PART_INFO = {
  body: { name: 'Body panels', about: 'The outer shell. It cuts through the air and gives the car its shape.' },
  glass: { name: 'Glass', about: 'The windows and the dark see-through covers.' },
  wheels: { name: 'Wheels', about: 'The rims that hold the tyres and turn with them.' },
  tyres: { name: 'Tyres', about: 'The only parts that touch the road. All grip comes from here.' },
  lights: { name: 'Lights', about: 'The lamps at the front and back.' },
  trim: { name: 'Black trim', about: 'The dark pieces around the body.' },
  plastic: { name: 'Inner shell', about: 'The dull black layer hiding behind the painted panels.' },
  interior: { name: 'Cabin', about: 'The seats, dashboard and steering wheel.' },
  metal: { name: 'Metal details', about: 'Small metal pieces around the car.' },
  decals: { name: 'Stickers', about: 'The race number, logos, lettering and the rings on the wheels.' },
};

const VERTEX = /* glsl */`
  varying float vHeight; varying vec3 vNormalW; varying vec3 vToEye;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vHeight = world.y;
    vToEye = cameraPosition - world.xyz;
    #ifdef FILL
      vNormalW = mat3(modelMatrix) * normal;
    #else
      vNormalW = vec3(0.0);
    #endif
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

// Everything here is only drawn above the scan line.
const LINES = /* glsl */`
  uniform float scan; uniform float sweeping; uniform float strength; uniform float picked;
  uniform float alpha; uniform float seeThrough; uniform vec3 accent;
  varying float vHeight;
  void main() {
    if (vHeight < scan) discard;
    float edge = exp(-(vHeight - scan) * 22.0) * sweeping;
    vec3 c = mix(vec3(0.78, 0.83, 0.88), accent, max(picked, edge));
    gl_FragColor = vec4(c * (1.0 + edge * 2.5), clamp(alpha * strength * mix(1.0, 0.3, seeThrough * (1.0 - picked)) + edge * 0.6, 0.0, 1.0));
  }`;

const FILL = /* glsl */`
  uniform float scan; uniform float strength; uniform float seeThrough;
  varying float vHeight; varying vec3 vNormalW; varying vec3 vToEye;
  void main() {
    if (vHeight < scan) discard;
    float facing = abs(dot(normalize(vNormalW + 1e-5), normalize(vToEye)));
    float rim = pow(clamp(1.0 - facing, 0.0, 1.0), 3.0);
    vec3 c = mix(vec3(0.010, 0.012, 0.016), vec3(0.42, 0.47, 0.53), rim * 0.55);
    gl_FragColor = vec4(c, mix(0.82, rim * 0.16, seeThrough) * strength);
  }`;

export async function createEngineering(car) {
  const shared = { scan: { value: TOP }, sweeping: { value: 0 }, seeThrough: { value: 0 }, accent: { value: ACCENT } };
  const parts = {};
  const covers = []; // hide the lines on the far side of the car

  for (const [key, meshes] of Object.entries(car.parts)) {
    const strength = { value: 1 }, picked = { value: 0 };
    const uniforms = { ...shared, strength, picked };
    const lineMaterial = (alpha) => new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: LINES, transparent: true, depthWrite: false,
      uniforms: { ...uniforms, alpha: { value: alpha } },
    });
    const clear = key === 'glass';
    const soft = lineMaterial(clear ? 0.03 : 0.085);
    const crisp = lineMaterial(clear ? 0.25 : 0.6);
    const surface = { vertexShader: VERTEX, fragmentShader: FILL, defines: { FILL: '' }, uniforms,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
    const cover = new THREE.ShaderMaterial({ ...surface, colorWrite: false });
    const fill = new THREE.ShaderMaterial({ ...surface, transparent: true, depthWrite: false });

    // The painted car is only drawn below the scan line.
    const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), TOP);
    let triangles = 0;

    for (const mesh of meshes) {
      mesh.material.clippingPlanes = [clip];
      const plain = new THREE.BufferGeometry();
      plain.setAttribute('position', mesh.geometry.getAttribute('position'));
      if (mesh.geometry.index) plain.setIndex(mesh.geometry.index);
      const joined = mergeVertices(plain, 1e-4);
      triangles += joined.index.count / 3;

      const add = (object, order) => { object.renderOrder = order; object.raycast = () => {}; mesh.add(object); return object; };
      if (!clear && key !== 'decals') covers.push(add(new THREE.Mesh(mesh.geometry, cover), 1));
      if (!clear && key !== 'decals') add(new THREE.Mesh(mesh.geometry, fill), 2);
      if (key !== 'decals') add(new THREE.LineSegments(new THREE.WireframeGeometry(joined), soft), 3);
      add(new THREE.LineSegments(new THREE.EdgesGeometry(joined, 24), crisp), 4);
      await new Promise((done) => setTimeout(done)); // lets the loading screen breathe
    }
    parts[key] = { key, triangles, strength, picked, clip, meshes };
  }

  let scan = TOP, selected = null, wantSeeThrough = false;

  function apply() {
    const active = scan < TOP;
    for (const part of Object.values(parts)) part.clip.constant = active && part.key === selected ? 10 : scan;
    const open = wantSeeThrough || selected !== null;
    for (const cover of covers) cover.visible = active && !open;
    for (const part of Object.values(parts)) {
      for (const mesh of part.meshes) for (const child of mesh.children) if (!covers.includes(child)) child.visible = active;
    }
  }
  apply();

  return {
    parts,
    get selected() { return selected; },
    get seeThrough() { return wantSeeThrough; },
    // 0 = fully painted, 1 = fully drawn as lines
    setReveal(amount) {
      scan = amount <= 0 ? TOP : THREE.MathUtils.lerp(TOP - 0.12, BOTTOM, amount);
      shared.scan.value = scan;
      shared.sweeping.value = Math.min(1, Math.sin(Math.PI * THREE.MathUtils.clamp(amount, 0, 1)) * 3);
      apply();
    },
    select(key) { selected = key; apply(); },
    setSeeThrough(on) { wantSeeThrough = on; apply(); },
    // Fades between states. Returns true while something is still changing.
    update(dt) {
      const k = 1 - Math.exp(-dt * 9);
      let moving = false;
      const ease = (u, goal) => {
        if (Math.abs(goal - u.value) < 0.004) { u.value = goal; return; }
        u.value += (goal - u.value) * k;
        moving = true;
      };
      ease(shared.seeThrough, wantSeeThrough || selected ? 1 : 0);
      for (const part of Object.values(parts)) {
        ease(part.strength, selected && part.key !== selected ? 0.55 : 1);
        ease(part.picked, part.key === selected ? 1 : 0);
      }
      return moving;
    },
    // Which part is under the mouse?
    pick(raycaster) {
      const hit = raycaster.intersectObjects(Object.values(parts).flatMap((p) => p.meshes), false)[0];
      return hit ? Object.values(parts).find((p) => p.meshes.includes(hit.object)).key : null;
    },
  };
}
