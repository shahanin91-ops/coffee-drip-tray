import * as THREE from 'three';
import { OrbitControls } from './OrbitControls.js';
import { GLTFLoader } from './GLTFLoader.js';
import { RoomEnvironment } from './RoomEnvironment.js';

const viewport = document.querySelector('#viewport');
const host = document.querySelector('#scene');
const tip = document.querySelector('#tip');
const reset = document.querySelector('#reset');
const viewLabel = document.querySelector('#view-label');
const mountingButton = document.createElement('button');
mountingButton.type = 'button';
mountingButton.dataset.view = 'mounting';
mountingButton.textContent = 'Монтаж крепежа';
mountingButton.disabled = true;
mountingButton.setAttribute('aria-pressed', 'false');
document.querySelector('.controls').append(mountingButton);
const buttons = [...document.querySelectorAll('[data-view]')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const labels = { assembled: 'В сборе', exploded: 'Разборка', underside: 'Вид снизу', mounting: 'Монтаж крепежа' };
const initial = new THREE.Vector3(170, 140, 180);
const interactionTip = 'Перетащи, чтобы повернуть · Колесо или щипок для приближения';

function makeHardware() {
  const steel = new THREE.MeshStandardMaterial({ color: '#b7b9bf', roughness: .27, metalness: .86 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#3e434a', roughness: .63 });
  const hex = new THREE.CylinderGeometry(4, 4, 2.8, 6);
  const shaft = new THREE.CylinderGeometry(1.7, 1.7, 8, 24);
  const helix = [];
  for (let i = 0; i <= 144; i++) {
    const fraction = i / 144;
    const theta = fraction * 10 * Math.PI * 2;
    helix.push(new THREE.Vector3(Math.cos(theta) * 1.75, 3.2 + 7.2 * fraction, Math.sin(theta) * 1.75));
  }
  const thread = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 220, .16, 5);
  const collar = new THREE.Shape();
  collar.absarc(0, 0, 4.1, 0, Math.PI * 2, false);
  const bore = new THREE.Path();
  bore.absarc(0, 0, 2.1, 0, Math.PI * 2, true);
  collar.holes.push(bore);
  const hub = new THREE.ExtrudeGeometry(collar, { depth: 3, bevelEnabled: false, curveSegments: 16 });
  hub.rotateX(-Math.PI / 2);
  const profile = new THREE.Shape();
  profile.moveTo(3.1, 1);
  profile.lineTo(3.2, 4.8);
  profile.quadraticCurveTo(5, 5, 6.5, 7.7);
  profile.quadraticCurveTo(8.7, 10, 9.6, 7.4);
  profile.quadraticCurveTo(8.2, 3.1, 3.1, 1);
  const wing = new THREE.ExtrudeGeometry(profile, {
    depth: 1.45, bevelEnabled: true, bevelSize: .22, bevelThickness: .18, bevelSegments: 2,
  });
  wing.translate(0, 0, -.725);
  const seal = new THREE.RingGeometry(2.05, 4.6, 32);
  seal.rotateX(-Math.PI / 2);

  return [-66, 66].map(x => {
    const bolt = new THREE.Group();
    const head = new THREE.Mesh(hex, steel);
    const shank = new THREE.Mesh(shaft, steel);
    head.position.y = 1.4;
    shank.position.y = 6.8;
    bolt.add(head, shank, new THREE.Mesh(thread, steel));
    const nut = new THREE.Group();
    const secondWing = new THREE.Mesh(wing, steel);
    secondWing.rotation.y = Math.PI;
    nut.add(new THREE.Mesh(hub, steel), new THREE.Mesh(wing, steel), secondWing);
    const washer = new THREE.Mesh(seal, rubber);
    for (const component of [bolt, nut, washer]) component.position.x = x;
    return { bolt, nut, washer };
  });
}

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

  const { scene: model } = await new GLTFLoader().loadAsync('./drip-tray.glb?v=side-mount');
  const assembly = new THREE.Group();
  assembly.scale.setScalar(1000);
  assembly.add(model);
  scene.add(assembly);

  const finish = new THREE.MeshPhysicalMaterial({
    color: '#040405', roughness: .23, metalness: .025,
    clearcoat: .76, clearcoatRoughness: .20, envMapIntensity: .53,
  });
  const parts = [];
  model.traverse(object => {
    if (!object.isMesh) return;
    const name = object.name.toLowerCase();
    const kind = name.startsWith('grate') ? 'grate' : name.includes('anchor') ? 'anchor' : 'basin';
    object.material = finish;
    parts.push({ object, kind, z: object.position.z });
  });
  const hardware = makeHardware();
  for (const { bolt, nut, washer } of hardware) scene.add(bolt, nut, washer);
  const targets = {
    assembled: { position: initial, focus: new THREE.Vector3(0, 7, 0) },
    exploded: { position: new THREE.Vector3(182, 136, 196), focus: new THREE.Vector3(0, 14, 0) },
    mounting: { position: new THREE.Vector3(101, 43, 252), focus: new THREE.Vector3(0, 1, 0) },
    tighten: { position: new THREE.Vector3(118, 144, 187), focus: new THREE.Vector3(0, 15, 0) },
    underside: { position: new THREE.Vector3(134, -159, 138), focus: new THREE.Vector3(0, 3, 0) },
  };
  let view = 'assembled';
  let cameraGoal = null;
  let spread = 0;
  let mountStart = 0;
  let stage = '';
  let mountingCamera = false;
  const easing = (time, start, end) => THREE.MathUtils.smoothstep(time, start, end);
  let lastTime = performance.now();

  function applyView(next) {
    view = next;
    mountStart = performance.now();
    stage = '';
    mountingCamera = next === 'mounting' && !reduced.matches;
    tip.textContent = interactionTip;
    controls.autoRotate = false;
    cameraGoal = next === 'mounting' && reduced.matches ? targets.tighten : targets[next];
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
  reset.disabled = false;
  reset.addEventListener('click', () => applyView('assembled'));
  controls.addEventListener('start', () => {
    mountingCamera = false;
    cameraGoal = null;
    controls.autoRotate = false;
  });
  reduced.addEventListener('change', () => { if (reduced.matches) controls.autoRotate = false; });
  viewport.addEventListener('keydown', event => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    mountingCamera = false;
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
    const mounting = view === 'mounting';
    spread = THREE.MathUtils.lerp(spread, view === 'exploded' || mounting ? 1 : 0, smoothing);
    const t = reduced.matches ? 6 : (now - mountStart) / 1000;
    const engage = easing(t, .7, 1.75);
    const raise = easing(t, 2, 3.05);
    const seal = easing(t, 3.15, 3.75);
    const place = easing(t, 3.85, 4.55);
    const twist = easing(t, 4.6, 5.85);
    for (const { object, kind, z } of parts) {
      const distance = kind === 'grate' ? 46 : kind === 'anchor' ? -23 * (mounting ? 1 - raise : 1) : 0;
      object.position.z = z + spread * distance;
    }
    for (const { bolt, nut, washer } of hardware) {
      const anchorY = -23 * spread * (1 - raise);
      bolt.visible = nut.visible = washer.visible = mounting;
      bolt.position.y = anchorY - 18 * (1 - engage);
      washer.position.y = 5.1 + 16 * (1 - seal);
      nut.position.y = 5.15 + 19 * (1 - place) + 2.1 * (1 - twist);
      nut.rotation.y = -twist * Math.PI * 6;
    }
    if (mounting && mountingCamera && t >= 3.03) {
      cameraGoal = targets.tighten;
      mountingCamera = false;
    }
    if (mounting) {
      const next = t < 2 ? 'Болты вставляются снизу в площадки.'
        : t < 3.15 ? 'Площадки и болты входят в выемки поддона.'
        : t < 4.6 ? 'На болты сверху надеваются уплотнительные шайбы и барашки.'
        : t < 5.85 ? 'Барашки накручиваются и прижимают шайбы.'
        : 'Крепёж установлен. Нажми «Монтаж крепежа», чтобы повторить.';
      if (stage !== next) {
        stage = next;
        tip.textContent = stage;
      }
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
  tip.textContent = interactionTip;
} catch (error) {
  host.replaceChildren();
  tip.textContent = 'Интерактивный просмотр недоступен. Показано изображение модели.';
  console.error(error);
}
