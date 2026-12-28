// The room: ceiling lights, glossy floor, haze, and the reflections seen on the car.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const BACKGROUND = new THREE.Color(0x07080a);

// Long lights above the car. The same list feeds the visible lamps and the
// reflections, so what you see on the paint matches what hangs in the room.
const STRIPS = [
  { x: 0, y: 2.5, z: -2.3, length: 7.5, width: 0.09, power: 9 },
  { x: 0, y: 2.75, z: 0, length: 7.5, width: 0.2, power: 8 },
  { x: 0, y: 2.5, z: 2.3, length: 7.5, width: 0.09, power: 9 },
];

// Large soft lights that only appear in reflections. They outline the car's sides.
const SOFT_LIGHTS = [
  { at: [0, 1.7, -7], size: [11, 0.7], power: 2.6, color: 0xdfe9ff },
  { at: [0, 1.7, 7], size: [11, 0.7], power: 2.6, color: 0xfff1e2 },
  { at: [-8, 1.8, 0], size: [5, 1.0], power: 2.4, color: 0xffffff },
  { at: [8, 1.8, 0], size: [5, 1.0], power: 2.4, color: 0xffffff },
];

function lamp(color, power) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
}

function makeReflections(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x0b0d10);
  for (const s of STRIPS) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.length, s.width * 1.6), lamp(0xffffff, s.power * 1.5));
    mesh.position.set(s.x, s.y, s.z);
    mesh.rotation.x = Math.PI / 2;
    room.add(mesh);
  }
  for (const s of SOFT_LIGHTS) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...s.size), lamp(s.color, s.power));
    mesh.position.set(...s.at);
    mesh.lookAt(0, 0.6, 0);
    room.add(mesh);
  }
  const floor = new THREE.Mesh(new THREE.CircleGeometry(20, 48), lamp(0x0a0b0d, 1));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  room.add(floor);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(room, 0, 0.1, 60, { size: 512, position: new THREE.Vector3(0, 0.7, 0) }).texture;
  pmrem.dispose();
  return texture;
}

// A mirror floor that blurs with distance from the object, with a pool of light
// and a soft shadow under the car.
function makeFloor() {
  const floor = new Reflector(new THREE.CircleGeometry(16, 96), {
    textureWidth: 1024, textureHeight: 1024, multisample: 0, clipBias: 0.001,
    shader: {
      name: 'StudioFloor',
      uniforms: {
        color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
        background: { value: BACKGROUND }, technical: { value: 0 },
      },
      vertexShader: /* glsl */`
        uniform mat4 textureMatrix;
        varying vec4 vUv; varying vec3 vWorld;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse; uniform vec3 color; uniform vec3 background; uniform float technical;
        varying vec4 vUv; varying vec3 vWorld;
        float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        float roundedBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        void main() {
          vec2 uv = vUv.xy / vUv.w;
          vec3 toEye = cameraPosition - vWorld;
          float eye = length(toEye);
          vec2 p = vWorld.xz;

          float edge = roundedBox(p, vec2(2.45, 1.0), 0.45);
          float blur = mix(0.003, 0.012, smoothstep(-0.2, 1.6, edge)) * 6.0 / max(eye, 2.0);
          float turn = noise(gl_FragCoord.xy) * 6.2831853;
          vec3 mirror = vec3(0.0);
          for (int i = 0; i < 32; i++) {
            float a = turn + float(i) * 2.3999632;
            float r = sqrt((float(i) + 0.5) / 32.0) * blur;
            mirror += min(texture2D(tDiffuse, uv + vec2(cos(a), sin(a) * 1.8) * r).rgb, vec3(3.0));
          }
          mirror /= 20.0;

          float facing = clamp(toEye.y / eye, 0.0, 1.0);
          float fresnel = 0.10 + 0.55 * pow(max(1.0 - facing, 0.0), 3.0);
          float dist = length(p * vec2(0.72, 1.0));
          vec3 pool = vec3(0.030, 0.033, 0.038) * exp(-dist * dist * 0.075);
          float shadow = mix(0.03, 1.0, smoothstep(-0.35, 0.75, edge));

          vec3 c = pool * shadow + mirror * fresnel * mix(1.0, 0.55, technical);

          // Measuring grid for the engineering view: one square is half a metre.
          vec2 g = p * 2.0;
          vec2 line = 1.0 - smoothstep(0.0, 1.4, abs(fract(g - 0.5) - 0.5) / fwidth(g));
          c += vec3(0.075, 0.082, 0.092) * max(line.x, line.y) * technical * exp(-dot(p, p) * 0.035);
          c = mix(c, background, smoothstep(5.0, 13.0, length(p)));
          c += (noise(gl_FragCoord.yx) - 0.5) / 400.0;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  floor.rotation.x = -Math.PI / 2;
  floor.name = 'floor';
  return floor;
}

// Soft light falling from each ceiling strip.
function makeHaze(strip) {
  const material = new THREE.ShaderMaterial({
    uniforms: { level: { value: 1 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform float level;
      void main() {
        float below = smoothstep(2.6, 1.7, cameraPosition.y);
        float ends = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
        gl_FragColor = vec4(vec3(0.72, 0.82, 1.0) * ends * pow(clamp(vUv.y, 0.0, 1.0), 2.6) * 0.05 * below * level, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(strip.length * 1.1, 1.9), material);
  mesh.position.set(strip.x, strip.y - 0.95, strip.z);
  return mesh;
}

export function createStudio(renderer, scene) {
  scene.background = BACKGROUND;
  scene.environment = makeReflections(renderer);

  const lamps = [], hazes = [];
  const studio = new THREE.Group();
  studio.name = 'studio';
  for (const s of STRIPS) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.length, s.width), lamp(0xf4f7ff, s.power * 0.35));
    mesh.material.side = THREE.FrontSide; // glows downwards, so it never blocks a view from above
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(s.x, s.y, s.z);
    const haze = makeHaze(s);
    lamps.push({ material: mesh.material, bright: mesh.material.color.clone() });
    hazes.push(haze);
    studio.add(mesh, haze);
  }
  const floor = makeFloor();
  studio.add(floor);

  const key = new THREE.SpotLight(0xffffff, 34, 14, 0.75, 0.9, 2);
  key.position.set(1.5, 4.6, 2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1.5;
  key.shadow.camera.far = 9;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 5;
  key.target.position.set(0, 0.3, 0);
  studio.add(key, key.target);

  scene.add(studio);
  return {
    object: studio,
    // 0 = cinematic showroom, 1 = dim room with a measuring grid
    setTechnical(amount) {
      floor.material.uniforms.technical.value = amount;
      for (const haze of hazes) haze.material.uniforms.level.value = 1 - amount;
      for (const { material, bright } of lamps) material.color.copy(bright).multiplyScalar(1 - amount * 0.85);
    },
  };
}
