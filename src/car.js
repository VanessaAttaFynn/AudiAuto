// Loads the car and swaps its flat materials for studio-quality ones.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import FILE from '../models/2018__audi_e-tron_vision_gran_turismo.glb?url';

// Names inside the file -> plain part names. Every car we add later uses these
// same part names, so the simulation can talk to any of them.
const PARTS = {
  HEADLIGHTGLASS_SKIN2: 'body',
  HEADLIGHTGLASS: 'glass',
  HEADLIGHTGLASS_RIM: 'wheels',
  RUBBER_TIRE: 'tyres',
  HEADLIGHTREFLECTOR_SIDELIGHT: 'lights',
  HEADLIGHTGLASS_TREAD: 'trim',
  ALUMINUM_TREAD: 'trim',
  DULLPLASTIC: 'plastic',
  INTERIOR_INTERIOR: 'interior',
  ALUMINUM_ENGINE: 'metal',
  ALUMINUM_MISC: 'decals',
  CHROME: 'metal',
  BOTTOM: 'decals',
  BOTTOM_BADGING: 'decals',
};

const LOOKS = {
  body: { metalness: 0.15, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.8 },
  glass: { color: 0x050607, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.55, envMapIntensity: 1.3, depthWrite: false },
  wheels: { metalness: 0.55, roughness: 0.32 },
  tyres: { metalness: 0, roughness: 0.82, envMapIntensity: 0.6 },
  lights: { metalness: 0.1, roughness: 0.25, emissive: 0xffffff, emissiveIntensity: 1.6 },
  trim: { color: 0x08090a, metalness: 0.2, roughness: 0.3 },
  plastic: { color: 0x060607, metalness: 0, roughness: 0.65 },
  interior: { metalness: 0, roughness: 0.75, envMapIntensity: 0.35 },
  metal: { metalness: 0.6, roughness: 0.4 },
  decals: { metalness: 0, roughness: 0.4 },
};

function dress(old, part, anisotropy) {
  const { map, transparent, side } = old;
  if (map) map.anisotropy = anisotropy;
  const material = new THREE.MeshPhysicalMaterial({ map, transparent, side, ...LOOKS[part] });
  if (part === 'lights') material.emissiveMap = map;
  if (part === 'decals') {
    material.polygonOffset = true;
    material.polygonOffsetFactor = -8;
    material.polygonOffsetUnits = -400;
  }
  material.name = part;
  return material;
}

export async function loadCar(renderer, onProgress) {
  const gltf = await new GLTFLoader().loadAsync(FILE, onProgress);
  const model = gltf.scene;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const parts = {};

  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const part = PARTS[mesh.material.name] ?? 'plastic';
    mesh.material = dress(mesh.material, part, anisotropy);
    // Rounds the panels so reflections flow smoothly, but keeps real edges sharp.
    if (part === 'body') mesh.geometry = toCreasedNormals(mesh.geometry, THREE.MathUtils.degToRad(32));
    mesh.castShadow = part !== 'glass' && part !== 'decals';
    mesh.receiveShadow = part !== 'glass';
    (parts[part] ??= []).push(mesh);
  });

  // Put the car in the middle with its tyres on the floor.
  const box = new THREE.Box3().setFromObject(model);
  const middle = box.getCenter(new THREE.Vector3());
  model.position.x -= middle.x;
  model.position.y -= box.min.y;
  model.position.z -= middle.z;

  const car = new THREE.Group();
  car.name = 'car';
  car.add(model);
  return { object: car, parts };
}
