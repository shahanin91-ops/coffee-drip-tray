import * as THREE from 'three';
import { OrbitControls } from './OrbitControls.js';
import { GLTFLoader } from './GLTFLoader.js';
import { RoomEnvironment } from './RoomEnvironment.js';

const viewport = document.querySelector('#viewport');
const host = document.querySelector('#scene');
const tip = document.querySelector('#tip');
const reset = document.querySelector('#reset');
const viewLabel = document.querySelector('#view-label');
const buttons = [...document.querySelectorAll('[data-view]')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const labels = { assembled: 'В сборе', exploded: 'Разборка', underside: 'Вид снизу' };
const initial = new THREE.Vector3(170, 140, 180);
let resetView;

try {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const studio = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.06).texture;
  studio.dispose();
  pmrem.dispose();

  const key = new THREE.DirectionalLight('#fff0dd', 2.8);
  key.position.set(-80, 155, 90);
  scene.add(key);
  const accent = new THREE.DirectionalLight('#ef9b6b', 2);
  accent.position.set(45, 80, -110);
  scene.add(accent);
  const fill = new THREE.DirectionalLight('#d8e6ff', 1.15);
  fill.position.set(125, -85, 65);
  scene.add(fill);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.2, 1800);
  camera.position.copy(initial);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 7, 0);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = .09;
  controls.minDistance = 115;
  controls.maxDistance = 520;
  controls.autoRotate = !reduced.matches;
  controls.autoRotateSpeed = .55;
  controls.update();

  function resize() {
    const { width, height } = viewport.getBoundingClientRect();
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = camera.aspect < 1.18 ? 43 : 36;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  new ResizeObserver(resize).observe(viewport);
  resize();

  const { scene: model } = await new GLTFLoader().loadAsync('./drip-tray.glb');
  const assembly = new THREE.Group();
  assembly.scale.setScalar(1000);
  assembly.add(model);
  scene.add(assembly);

  const colors = {
    basin: new THREE.MeshStandardMaterial({ color: '#322724', roughness: .39, metalness: .38 }),
    grate: new THREE.MeshStandardMaterial({ color: '#ae7656', roughness: .32, metalness: .48 }),
    anchor: new THREE.MeshStandardMaterial({ color: '#826b59', roughness: .42, metalness: .32 }),
  };
  const parts = [];
  model.traverse(object => {
    if (!object.isMesh) return;
    const name = object.name.toLowerCase();
    const kind = name.startsWith('grate') ? 'grate' : name.includes('anchor') ? 'anchor' : 'basin';
    object.material = colors[kind];
    parts.push({ object, kind, z: object.position.z });
  });
  const targets = {
    assembled: { position: initial, focus: new THREE.Vector3(0, 7, 0) },
    exploded: { position: new THREE.Vector3(182, 136, 196), focus: new THREE.Vector3(0, 14, 0) },
    underside: { position: new THREE.Vector3(134, -159, 138), focus: new THREE.Vector3(0, 3, 0) },
  };
  let view = 'assembled';
  let cameraGoal = null;
  let spread = 0;
  let lastTime = performance.now();

  function applyView(next) {
    view = next;
    controls.autoRotate = false;
    cameraGoal = targets[next];
    viewLabel.textContent = labels[next];
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.view === next));
    if (reduced.matches) {
      camera.position.copy(cameraGoal.position);
      controls.target.copy(cameraGoal.focus);
      cameraGoal = null;
    }
  }

  for (const button of buttons) {
    button.disabled = false;
    button.addEventListener('click', () => applyView(button.dataset.view));
  }
  resetView = () => applyView('assembled');
  reset.disabled = false;
  reset.addEventListener('click', resetView);
  controls.addEventListener('start', () => {
    cameraGoal = null;
    controls.autoRotate = false;
  });
  reduced.addEventListener('change', () => { if (reduced.matches) controls.autoRotate = false; });
  viewport.addEventListener('keydown', event => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    controls.autoRotate = false;
    cameraGoal = null;
    const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (event.key === 'ArrowLeft') spherical.theta -= .15;
    if (event.key === 'ArrowRight') spherical.theta += .15;
    if (event.key === 'ArrowUp') spherical.phi += .14;
    if (event.key === 'ArrowDown') spherical.phi -= .14;
    if (event.key === '+' || event.key === '=') spherical.radius *= .9;
    if (event.key === '-') spherical.radius *= 1.1;
    spherical.radius = THREE.MathUtils.clamp(spherical.radius, controls.minDistance, controls.maxDistance);
    spherical.makeSafe();
    camera.position.setFromSpherical(spherical).add(controls.target);
    controls.update();
  });

  function render(now) {
    const dt = Math.min(.05, (now - lastTime) / 1000);
    lastTime = now;
    const smoothing = reduced.matches ? 1 : 1 - Math.exp(-dt * 8);
    spread = THREE.MathUtils.lerp(spread, view === 'exploded' ? 1 : 0, smoothing);
    for (const { object, kind, z } of parts) {
      object.position.z = z + spread * (kind === 'grate' ? 46 : kind === 'anchor' ? -23 : 0);
    }
    if (cameraGoal) {
      camera.position.lerp(cameraGoal.position, smoothing);
      controls.target.lerp(cameraGoal.focus, smoothing);
      if (camera.position.distanceTo(cameraGoal.position) < .05) cameraGoal = null;
    }
    controls.update(dt);
    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(render);
  render(performance.now());
  viewport.classList.add('is-live');
  tip.textContent = 'Перетащи, чтобы повернуть · Колесо или щипок для приближения';
} catch (error) {
  host.replaceChildren();
  tip.textContent = 'Интерактивный просмотр недоступен. Показано изображение модели.';
  console.error(error);
}
