// main.js — Spectrance Web VR orchestrator
// Three.js + WebGL2 + GPU Instanced 3D Spheres + Bloom + WebXR Hand Tracking +
// 3D Holographic Wrist Menu + 12 Color Modes + 7 Morph Shapes + Web Audio Synth.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { ColorModeEngine, COLOR_MODES } from './colorModes.js';
import { SHAPE_LIST } from './shapes.js';
import { ParticlePhysics } from './physics.js';
import { SphereParticleSystem } from './particles.js';
import { HandTrackingSystem } from './handTracking.js';
import { WristMenu } from './wristMenu.js';
import { AbilityManager, ABILITY_DEFS } from './abilities.js';
import { SandboxSystems, MATERIALS, GAME_MODES, SILHOUETTES } from './sandboxSystems.js';
import { CosmicFXSystem } from './cosmicFX.js';

const STORAGE_KEY = 'spectrance_webvr_v1';

// =========================================================================
// 1. State & Persistence
// =========================================================================
const DEFAULT_STATE = {
  colorMode: 'rainbow',
  colorSpeed: 0.22,
  brightness: 1.08,
  saturation: 1.18,
  shape: 'cube',
  showBoxFrame: true,
  count: 2600,
  size: 1.0,
  gravity: 0.0,
  attraction: 18,
  repulsion: 22,
  vortex: 0.0,
  fluid: 0.45,
  collision: true,
  bloom: true,
  bloomStrength: 0.55,
  musicOn: false,
  handsEnabled: true,
  showVirtualHands: true,
  handSens: 1.0,
  bgMode: 0 // 0 = Warm moody room (matches video!), 1 = Dark studio, 2 = Cosmos
};

const state = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return Object.assign({}, DEFAULT_STATE, JSON.parse(raw));
  } catch {}
  return { ...DEFAULT_STATE };
})();

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1700);
}
function saveState(silent = true) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  if (!silent) showToast('Профиль сохранён');
}

// =========================================================================
// 2. Three.js WebGL2 Renderer, Lighting, Room Atmosphere & Bloom
// =========================================================================
const canvas = document.getElementById('vr-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.xr.enabled = true;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.05, 80);
camera.position.set(0.95, 1.62, 2.35);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.32, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 0.9;
controls.maxDistance = 5.5;
// Only orbit on middle button or Alt+drag so LMB/RMB interact directly with 3D spheres!
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: null };
controls.update();

// Realistic 3D lighting for true glossy SphereGeometry shading
const hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x3a2442, 0.95);
const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
keyLight.position.set(2.5, 4.5, 3.0);
const rimLight = new THREE.DirectionalLight(0x8844ff, 0.72);
rimLight.position.set(-3.0, 2.0, -2.5);
const handLight = new THREE.PointLight(0x38e2ff, 1.4, 3.5);
scene.add(hemiLight, keyLight, rimLight, handLight);

// Ambient cozy room backdrop / dark studio / cosmos dome
const bgColors = [0x140f0e, 0x0b0d17, 0x050312];
const floorGrid = new THREE.GridHelper(12, 24, 0x3a9cff, 0x222942);
floorGrid.material.transparent = true;
floorGrid.material.opacity = 0.28;
scene.add(floorGrid);
const bgDome = new THREE.Mesh(
  new THREE.SphereGeometry(28, 24, 16),
  new THREE.MeshBasicMaterial({ color: bgColors[state.bgMode], side: THREE.BackSide })
);
scene.add(bgDome);
const roomWarmGlow = new THREE.PointLight(0xffb46a, 1.8, 12);
roomWarmGlow.position.set(-2.6, 1.8, -2.2);
scene.add(roomWarmGlow);
scene.background = new THREE.Color(bgColors[state.bgMode]);

// Real UnrealBloomPass post-processing (active on desktop; bypassed cleanly in WebXR stereo for max Quest 3S FPS!)
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), state.bloomStrength, 0.48, 0.58);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

// =========================================================================
// 3. Offline Web Audio API Procedural Synth + FFT (Reactive Mode & Chimes!)
// =========================================================================
let audioCtx = null, analyser = null, synthGain = null, synthTimer = null, synthStep = 0;
const fftData = new Uint8Array(128);
const audioMetrics = { bass: 0, mid: 0, treble: 0, beat: 0 };
let prevBass = 0;
const CHORDS = [[130.81,155.56,196,233.08],[103.83,130.81,155.56,196],[87.31,130.81,155.56,207.65],[98,146.83,174.61,220]];
const ARP = [261.63,311.13,392,466.16,523.25,587.33,622.25,783.99];

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    synthGain = audioCtx.createGain();
    synthGain.gain.value = 0.25;
    synthGain.connect(analyser);
    analyser.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
}
function playChime(freq = 760) {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, now);
  o.frequency.exponentialRampToValueAtTime(freq * 1.4, now + 0.12);
  g.gain.setValueAtTime(0.08, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(now); o.stop(now + 0.24);
}
function setMusicPlaying(on) {
  state.musicOn = on;
  if (synthTimer) { clearInterval(synthTimer); synthTimer = null; }
  if (!on) return;
  ensureAudio();
  if (!audioCtx) return;
  synthTimer = setInterval(() => {
    if (!state.musicOn || !audioCtx) return;
    const now = audioCtx.currentTime, step = synthStep++;
    if (step % 4 === 0) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.setValueAtTime(145, now);
      o.frequency.exponentialRampToValueAtTime(42, now + 0.18);
      g.gain.setValueAtTime(0.58, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      o.connect(g); g.connect(synthGain);
      o.start(now); o.stop(now + 0.36);
    }
    if (step % 16 === 0) {
      for (const f of CHORDS[((step / 16) | 0) % CHORDS.length]) {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(f, now);
        g.gain.setValueAtTime(0.001, now); g.gain.linearRampToValueAtTime(0.075, now + 0.4);
        g.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
        o.connect(g); g.connect(synthGain);
        o.start(now); o.stop(now + 2.25);
      }
    }
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(ARP[step % ARP.length] * (step % 8 < 4 ? 1 : 2), now);
    g.gain.setValueAtTime(0.075, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    o.connect(g); g.connect(synthGain);
    o.start(now); o.stop(now + 0.26);
  }, 134);
}
function updateAudio(dt) {
  if (!state.musicOn || !analyser) {
    audioMetrics.bass = audioMetrics.mid = audioMetrics.treble = 0;
    audioMetrics.beat = Math.max(0, audioMetrics.beat - dt * 3.5);
    return;
  }
  analyser.getByteFrequencyData(fftData);
  let b = 0, m = 0, t = 0;
  for (let i = 0; i < 12; i++) b += fftData[i];
  for (let i = 12; i < 48; i++) m += fftData[i];
  for (let i = 48; i < 110; i++) t += fftData[i];
  audioMetrics.bass = b / (12 * 255);
  audioMetrics.mid = m / (36 * 255);
  audioMetrics.treble = t / (62 * 255);
  if (audioMetrics.bass - prevBass > 0.1 && audioMetrics.beat < 0.25) audioMetrics.beat = 1.0;
  prevBass = audioMetrics.bass;
  audioMetrics.beat = Math.max(0, audioMetrics.beat - dt * 3.4);
}

// =========================================================================
// 4. Core Subsystems (Color Modes, Physics, 3D Spheres, Hands, Wrist Menu)
// =========================================================================
const colorEngine = new ColorModeEngine();
const physics = new ParticlePhysics();
const abilities = new AbilityManager();
const systems = new SandboxSystems(scene, 7000);
const cosmic = new CosmicFXSystem(scene);
const particles = new SphereParticleSystem(scene, colorEngine, physics, state.count);
const handTracker = new HandTrackingSystem(scene, camera, renderer);
handTracker.bindDesktopEvents(renderer.domElement);

let fpsSmoothed = 60;
const applyStateToSubsystems = () => {
  colorEngine.setMode(state.colorMode);
  colorEngine.speed = state.colorSpeed;
  colorEngine.brightness = state.brightness;
  colorEngine.saturation = state.saturation;
  physics.gravity = state.gravity;
  physics.attraction = state.attraction;
  physics.repulsion = state.repulsion;
  physics.vortexStrength = state.vortex;
  physics.fluidStrength = state.fluid;
  physics.collisionEnabled = state.collision;
  particles.setSphereSize(state.size);
  particles.setShowBoxFrame(state.showBoxFrame);
  bloomPass.strength = state.bloom ? state.bloomStrength : 0;
  handTracker.enabled = state.handsEnabled;
  handTracker.showVirtualHands = state.showVirtualHands;
  handTracker.sensitivity = state.handSens;
  applyBackgroundMode();
};

function applyBackgroundMode() {
  const isMR = Boolean(renderer.xr.getSession() && activeXRMode === 'immersive-ar');
  if (isMR) {
    scene.background = null;
    bgDome.visible = false;
    floorGrid.visible = false;
    roomWarmGlow.intensity = 0;
  } else {
    const col = bgColors[state.bgMode] || bgColors[0];
    scene.background = new THREE.Color(col);
    bgDome.visible = true;
    bgDome.material.color.setHex(col);
    floorGrid.visible = state.bgMode !== 0;
    roomWarmGlow.intensity = state.bgMode === 0 ? 1.8 : 0.25;
  }
}

const wristMenu = new WristMenu(scene, camera, {
  getState: () => ({
    ...state,
    fps: Math.round(fpsSmoothed),
    gameMode: systems.gameMode,
    materialId: systems.materialId,
    timeRewinding: systems.timeRewinding,
    frozen: systems.frozen,
    portalActive: systems.portalActive,
    worldScale: systems.worldScale,
    dimension: cosmic.dimension,
    objects: cosmic.objectStates,
    abilities: abilities.state
  }),
  setColorMode: (id) => { state.colorMode = id; colorEngine.setMode(id); syncUI(); saveState(); playChime(820); },
  nudgeSaturation: (d) => { state.saturation = Math.max(0, Math.min(1.8, state.saturation + d)); colorEngine.saturation = state.saturation; syncUI(); saveState(); },
  nudgeBrightness: (d) => { state.brightness = Math.max(0.4, Math.min(1.6, state.brightness + d)); colorEngine.brightness = state.brightness; syncUI(); saveState(); },
  cycleColorSpeed: () => { state.colorSpeed = state.colorSpeed > 1.0 ? 0.12 : state.colorSpeed + 0.28; colorEngine.speed = state.colorSpeed; syncUI(); saveState(); },
  setShape: (id) => { state.shape = id; particles.setShape(id, false); syncUI(); saveState(); playChime(660); },
  toggleBoxFrame: () => { state.showBoxFrame = !state.showBoxFrame; particles.setShowBoxFrame(state.showBoxFrame); syncUI(); saveState(); },
  toggleGravity: () => { state.gravity = state.gravity > 0.2 ? 0 : 4.2; physics.gravity = state.gravity; syncUI(); saveState(); },
  toggleCollision: () => { state.collision = !state.collision; physics.collisionEnabled = state.collision; syncUI(); saveState(); },
  toggleVortex: () => { state.vortex = state.vortex > 0.2 ? 0 : 4.0; physics.vortexStrength = state.vortex; syncUI(); saveState(); },
  triggerExplosion: () => { particles.explode(particles.center, 7.0); playChime(440); },
  nudgeAttraction: (d) => { state.attraction = Math.max(2, Math.min(38, state.attraction + d)); physics.attraction = state.attraction; syncUI(); saveState(); },
  nudgeRepulsion: (d) => { state.repulsion = Math.max(2, Math.min(42, state.repulsion + d)); physics.repulsion = state.repulsion; syncUI(); saveState(); },
  toggleBloom: () => { state.bloom = !state.bloom; bloomPass.strength = state.bloom ? state.bloomStrength : 0; syncUI(); saveState(); },
  cycleBg: () => { state.bgMode = (state.bgMode + 1) % 3; applyBackgroundMode(); syncUI(); saveState(); },
  toggleMusic: () => { setMusicPlaying(!state.musicOn); syncUI(); saveState(); },
  spawnWave: () => { particles.spawnEnergyWave(particles.center, 0x38e2ff, 3.2); physics.waveBoost = 1.4; playChime(580); },
  nudgeSize: (d) => { state.size = Math.max(0.45, Math.min(1.95, state.size + d)); particles.setSphereSize(state.size); syncUI(); saveState(); },
  toggleHands: () => { state.handsEnabled = !state.handsEnabled; handTracker.enabled = state.handsEnabled; syncUI(); saveState(); },
  toggleVirtualHands: () => { state.showVirtualHands = !state.showVirtualHands; handTracker.showVirtualHands = state.showVirtualHands; syncUI(); saveState(); },
  nudgeHandSens: (d) => { state.handSens = Math.max(0.4, Math.min(2.2, state.handSens + d)); handTracker.sensitivity = state.handSens; syncUI(); saveState(); },
  nudgeCount: (d) => { state.count = Math.max(800, Math.min(6000, state.count + d)); particles.setCount(state.count); syncUI(); saveState(); },
  resetDefaults: () => { Object.assign(state, DEFAULT_STATE); applyStateToSubsystems(); particles.setCount(state.count); particles.setShape(state.shape, true); syncUI(); saveState(); showToast('Сброшено'); },
  saveProfile: () => saveState(false),
  // New complete Wrist Menu actions
  setGameMode: (m) => setGameMode(m),
  setMaterial: (id) => { systems.materialId = id; showToast('Материал: ' + MATERIALS[id].label); },
  toggleAbility: (id) => { abilities.toggle(id); renderAbilitiesList(); },
  enableAllAbilities: () => { abilities.enableAll(); renderAbilitiesList(); },
  disableAllAbilities: () => { abilities.disableAll(); renderAbilitiesList(); },
  resetAbilities: () => { abilities.resetDefaults(); renderAbilitiesList(); },
  toggleObject: (k) => { const on = cosmic.toggleObject(k); showToast(`${k}: ${on ? 'ВКЛ' : 'ВЫКЛ'}`); },
  clearObjects: () => { cosmic.clearObjects(); state.showBoxFrame = false; particles.setShowBoxFrame(false); showToast('Предметы убраны'); },
  triggerSupernova: () => fireSupernova(),
  spawnRift: () => { if (!abilities.isOn('realityRift')) return; cosmic.spawnRift(handTracker.hands[1].active ? handTracker.hands[1].pos : particles.center); playChime(880); showToast('Разрез реальности!'); },
  toggleBlackHole: () => { const on = cosmic.toggleBlackHole(handTracker.hands[1].active ? handTracker.hands[1].pos : particles.center); playChime(on ? 320 : 620); showToast(on ? 'Чёрная дыра ВКЛ' : 'Чёрная дыра ВЫКЛ'); },
  pulseWeb: () => { cosmic.webSurge = 1.6; playChime(1040); showToast('Квантовая паутина!'); },
  shiftDimension: () => shiftDim(),
  toggleRewind: () => { if (abilities.isOn('timeRewind')) systems.timeRewinding = !systems.timeRewinding; },
  toggleFreeze: () => { if (abilities.isOn('freeze')) systems.frozen = !systems.frozen; },
  nudgeTimeScale: (d) => { systems.timeScale = Math.max(0, Math.min(1, systems.timeScale + d)); systems.timeStopped = systems.timeScale <= 0.01; },
  nudgeWorldScale: (d) => { systems.worldScale = Math.max(0.25, Math.min(2.4, systems.worldScale + d)); },
  sliceSwarm: () => { if (abilities.isOn('sliceCloud')) systems.sliceSwarm(particles.positions, particles.count, particles.center, [1, 0, 0]); },
  togglePortal: () => { if (abilities.isOn('portals')) systems.portalActive = !systems.portalActive; },
  addNode: (att) => { if (abilities.isOn('gravityNodes')) systems.addGravityNode(handTracker.hands[1].active ? handTracker.hands[1].pos : particles.center, att, 16, 1.8); },
  seedInfection: () => { abilities.set('colorInfection', true); systems.seedInfection(particles.positions, particles.count, particles.center); renderAbilitiesList(); },
  enableMic: () => { abilities.set('voiceReact', true); systems.enableMic(); renderAbilitiesList(); },
  sculptUndo: () => systems.undoSculpt(particles.positions, particles.targets, particles.velocities, particles.count),
  sculptRedo: () => systems.redoSculpt(particles.positions, particles.targets, particles.velocities, particles.count),
  sculptSave: () => showToast(systems.saveSculptureToStorage(particles.positions, particles.targets, particles.count) ? 'Сохранено' : 'Ошибка'),
  saveMemory: () => { systems.saveShapeMemory(particles.positions, particles.mesh.instanceColor.array, particles.count); showToast('Форма запомнена'); },
  restoreMemory: () => systems.restoreShapeMemory(particles.targets, particles.mesh.instanceColor, particles.count),
  clearSpace: () => { systems.clearGravityNodes(); systems.clearRails(); cosmic.clearRifts(); systems.sliced = false; systems.infected.fill(0); systems.portalActive = false; particles.setShape('cloud', true); }
});

function fireSupernova() {
  if (!abilities.isOn('supernova')) return;
  const p = [...particles.center];
  cosmic.triggerSupernovaBurst(p);
  particles.explode(p, 11.5);
  particles.spawnEnergyWave(p, 0xffd040, 5.0);
  particles.spawnEnergyWave(p, 0xff3ee0, 4.2);
  ensureAudio(); playChime(300);
  showToast('СВЕРХНОВАЯ!');
}

function shiftDim() {
  if (!abilities.isOn('dimensionShift')) return;
  const d = cosmic.shiftDimension(handTracker.hands[1].active ? handTracker.hands[1].pos : particles.center);
  if (d === 0) {
    state.colorMode = 'fire'; colorEngine.setMode('fire');
    showToast('Измерение: Золотой туман');
  } else {
    state.colorMode = 'neon'; colorEngine.setMode('neon');
    showToast('Измерение: Неоновый шторм');
  }
  syncUI(); ensureAudio(); playChime(d === 0 ? 520 : 940);
}

// Allow clicking directly on the floating 3D Wrist Menu on desktop
const menuRay = new THREE.Raycaster();
const menuNdc = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !wristMenu.isOpen) return;
  const rect = renderer.domElement.getBoundingClientRect();
  menuNdc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  menuRay.setFromCamera(menuNdc, camera);
  if (wristMenu.handleDesktopClick(menuRay)) {
    handTracker.pointer.lmb = false; // Prevent fist black hole while pressing menu button
  }
});

// =========================================================================
// 5. WebXR AR (MR Passthrough) & VR Sessions for Meta Quest 3S!
// =========================================================================
let activeXRMode = null;
const btnAR = document.getElementById('btn-ar');
const btnVR = document.getElementById('btn-vr');

if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-ar').then(ok => btnAR.disabled = !ok).catch(() => {});
  navigator.xr.isSessionSupported('immersive-vr').then(ok => btnVR.disabled = !ok).catch(() => {});
}

async function startXR(mode) {
  const existing = renderer.xr.getSession();
  if (existing) { await existing.end(); return; }
  try {
    const session = await navigator.xr.requestSession(mode, {
      optionalFeatures: ['local-floor', 'hand-tracking']
    });
    activeXRMode = mode;
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(session);
    btnAR.textContent = mode === 'immersive-ar' ? 'Выйти MR' : 'MR Passthrough';
    btnVR.textContent = mode === 'immersive-vr' ? 'Выйти VR' : 'VR';
    particles.setCenter(0, 1.28, -1.25, true);
    applyBackgroundMode();
    session.addEventListener('end', () => {
      activeXRMode = null;
      btnAR.textContent = 'MR Passthrough';
      btnVR.textContent = 'VR';
      particles.setCenter(0, 1.32, 0, true);
      applyBackgroundMode();
    });
  } catch (err) {
    showToast('WebXR: ' + (err.message || err));
  }
}
btnAR.addEventListener('click', () => startXR('immersive-ar'));
btnVR.addEventListener('click', () => startXR('immersive-vr'));

// =========================================================================
// 6. Populate & Bind Desktop Futuristic Rainbow UI
// =========================================================================
const panelEl = document.getElementById('control-panel');
document.getElementById('btn-ui').addEventListener('click', () => panelEl.classList.toggle('hidden'));
document.getElementById('btn-wrist').addEventListener('click', () => wristMenu.toggle());

document.querySelectorAll('.side-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.side-btn').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.sec').forEach(s => s.classList.toggle('active', s.id === `sec-${btn.dataset.sec}`));
  });
});

// Build 12 color mode buttons
const colorGrid = document.getElementById('color-modes-grid');
COLOR_MODES.forEach(m => {
  const b = document.createElement('button');
  b.className = 'act-btn';
  b.dataset.color = m.id;
  b.textContent = m.label;
  b.addEventListener('click', () => {
    state.colorMode = m.id;
    colorEngine.setMode(m.id);
    if (m.id === 'reactive' && !state.musicOn) setMusicPlaying(true);
    syncUI(); saveState();
  });
  colorGrid.appendChild(b);
});

// Build 7 shape buttons
const shapesGrid = document.getElementById('shapes-grid');
SHAPE_LIST.forEach(sh => {
  const b = document.createElement('button');
  b.className = 'act-btn';
  b.dataset.shape = sh.id;
  b.textContent = sh.label;
  b.addEventListener('click', () => {
    state.shape = sh.id;
    particles.setShape(sh.id, false);
    syncUI(); saveState();
    showToast('Форма: ' + sh.label);
  });
  shapesGrid.appendChild(b);
});

function bindSlider(id, key, valId, fmt, onChange) {
  const el = document.getElementById(id);
  el.addEventListener('input', () => {
    state[key] = parseFloat(el.value);
    document.getElementById(valId).textContent = fmt(state[key]);
    onChange(state[key]);
    saveState();
  });
}

bindSlider('sl-cspeed', 'colorSpeed', 'val-cspeed', v => v.toFixed(2), v => colorEngine.speed = v);
bindSlider('sl-cbri', 'brightness', 'val-cbri', v => Math.round(v * 100) + '%', v => colorEngine.brightness = v);
bindSlider('sl-csat', 'saturation', 'val-csat', v => Math.round(v * 100) + '%', v => colorEngine.saturation = v);
bindSlider('sl-grav', 'gravity', 'val-grav', v => v.toFixed(1), v => physics.gravity = v);
bindSlider('sl-att', 'attraction', 'val-att', v => v.toFixed(0), v => physics.attraction = v);
bindSlider('sl-rep', 'repulsion', 'val-rep', v => v.toFixed(0), v => physics.repulsion = v);
bindSlider('sl-vrt', 'vortex', 'val-vrt', v => v.toFixed(1), v => physics.vortexStrength = v);
bindSlider('sl-fld', 'fluid', 'val-fld', v => v.toFixed(2), v => physics.fluidStrength = v);
bindSlider('sl-bloom', 'bloomStrength', 'val-bloom', v => v.toFixed(2), v => bloomPass.strength = state.bloom ? v : 0);
bindSlider('sl-size', 'size', 'val-size', v => v.toFixed(2) + '×', v => particles.setSphereSize(v));
bindSlider('sl-hsens', 'handSens', 'val-hsens', v => v.toFixed(1) + '×', v => handTracker.sensitivity = v);
bindSlider('sl-cnt', 'count', 'val-cnt', v => Math.round(v).toLocaleString('ru-RU'), v => particles.setCount(v));

['cp-0', 'cp-1', 'cp-2'].forEach(id => {
  document.getElementById(id).addEventListener('input', () => {
    colorEngine.setCustomPalette(
      document.getElementById('cp-0').value,
      document.getElementById('cp-1').value,
      document.getElementById('cp-2').value
    );
    state.colorMode = 'gradient';
    colorEngine.setMode('gradient');
    syncUI();
  });
});

document.getElementById('btn-frame').addEventListener('click', () => { state.showBoxFrame = !state.showBoxFrame; particles.setShowBoxFrame(state.showBoxFrame); syncUI(); saveState(); });
document.getElementById('btn-snap-shape').addEventListener('click', () => { particles.setShape(state.shape, true); showToast('Форма пересобрана'); });
document.getElementById('btn-collide').addEventListener('click', () => { state.collision = !state.collision; physics.collisionEnabled = state.collision; syncUI(); saveState(); });
document.getElementById('btn-explode').addEventListener('click', () => { particles.explode(particles.center, 7.2); ensureAudio(); playChime(420); });
document.getElementById('btn-bloom-tgl').addEventListener('click', () => { state.bloom = !state.bloom; bloomPass.strength = state.bloom ? state.bloomStrength : 0; syncUI(); saveState(); });
document.getElementById('btn-music').addEventListener('click', () => { setMusicPlaying(!state.musicOn); syncUI(); saveState(); });
document.getElementById('btn-wave').addEventListener('click', () => { particles.spawnEnergyWave(particles.center, 0x38e2ff, 3.4); physics.waveBoost = 1.4; ensureAudio(); playChime(580); });
document.getElementById('btn-bg').addEventListener('click', () => { state.bgMode = (state.bgMode + 1) % 3; applyBackgroundMode(); syncUI(); saveState(); });
document.getElementById('btn-hands-tgl').addEventListener('click', () => { state.handsEnabled = !state.handsEnabled; handTracker.enabled = state.handsEnabled; syncUI(); saveState(); });
document.getElementById('btn-vhands-tgl').addEventListener('click', () => { state.showVirtualHands = !state.showVirtualHands; handTracker.showVirtualHands = state.showVirtualHands; syncUI(); saveState(); });
document.getElementById('btn-save').addEventListener('click', () => saveState(false));
document.getElementById('btn-reset').addEventListener('click', () => {
  Object.assign(state, DEFAULT_STATE);
  setMusicPlaying(false);
  applyStateToSubsystems();
  particles.setCount(state.count);
  particles.setShape(state.shape, true);
  syncUI(); saveState(true);
  showToast('Сброшено по умолчанию');
});

// =========================================================================
// 6b. Bind New Game Modes, Materials, 37 Abilities ON/OFF & Air Tools
// =========================================================================
const modeStatusEl = document.getElementById('mode-status');

function setGameMode(modeId) {
  if (systems.gameMode === 'sculpt' && modeId !== 'sculpt') {
    abilities.exitSculptMode();
    renderAbilitiesList();
  }
  systems.gameMode = modeId;
  systems.sliced = false;
  if (modeId === 'sculpt') {
    abilities.enterSculptMode();
    systems.saveSculptUndo(particles.positions, particles.targets, particles.count);
    systems.saveShapeMemory(particles.positions, particles.mesh.instanceColor.array, particles.count);
    renderAbilitiesList();
    showToast('Лепка: магия и отталкивание выкл.');
  } else if (modeId === 'silhouette') {
    systems.buildSilhouetteShape(SILHOUETTES[systems.silhouetteIdx], particles.center);
    showToast('Повтори силуэт: ' + SILHOUETTES[systems.silhouetteIdx]);
  } else if (modeId === 'destruction') {
    systems.buildDestructionTower(particles.positions, particles.velocities, particles.targets, particles.count, [particles.center[0], 0.08, particles.center[2]]);
    abilities.set('destruction', true);
    showToast('Разрушь башни руками!');
  } else {
    particles.setShape(state.shape, false);
  }
  document.querySelectorAll('#gamemodes-grid .act-btn').forEach(b => b.classList.toggle('active', b.dataset.gm === modeId));
  const label = GAME_MODES.find(m => m.id === modeId)?.label || modeId;
  if (modeStatusEl) modeStatusEl.textContent = 'Режим: ' + label;
}

const gmGrid = document.getElementById('gamemodes-grid');
GAME_MODES.forEach(m => {
  const b = document.createElement('button');
  b.className = 'act-btn' + (m.id === systems.gameMode ? ' active' : '');
  b.dataset.gm = m.id;
  b.textContent = m.label;
  b.addEventListener('click', () => setGameMode(m.id));
  gmGrid.appendChild(b);
});

const matGrid = document.getElementById('materials-grid');
Object.values(MATERIALS).forEach(mat => {
  const b = document.createElement('button');
  b.className = 'act-btn' + (mat.id === systems.materialId ? ' active' : '');
  b.dataset.mat = mat.id;
  b.textContent = mat.label;
  b.addEventListener('click', () => {
    systems.materialId = mat.id;
    document.querySelectorAll('#materials-grid .act-btn').forEach(x => x.classList.toggle('active', x.dataset.mat === mat.id));
    showToast('Материал: ' + mat.label);
  });
  matGrid.appendChild(b);
});

const abListEl = document.getElementById('ab-list');
function renderAbilitiesList() {
  if (!abListEl) return;
  abListEl.innerHTML = '';
  for (const a of ABILITY_DEFS) {
    const isOn = abilities.isOn(a.id);
    const row = document.createElement('div');
    row.className = 'ab-row' + (isOn ? ' on' : '');
    row.innerHTML = `<span><i class="ab-dot"></i>${a.label}</span><span class="ab-badge">${isOn ? 'ON' : 'OFF'}</span>`;
    row.addEventListener('click', () => {
      abilities.toggle(a.id);
      renderAbilitiesList();
    });
    abListEl.appendChild(row);
  }
}
renderAbilitiesList();

document.getElementById('ab-all-on').addEventListener('click', () => { abilities.enableAll(); renderAbilitiesList(); showToast('Все способности ON'); });
document.getElementById('ab-all-off').addEventListener('click', () => { abilities.disableAll(); renderAbilitiesList(); showToast('Все способности OFF'); });
document.getElementById('ab-reset').addEventListener('click', () => { abilities.resetDefaults(); renderAbilitiesList(); showToast('Способности сброшены'); });

document.getElementById('btn-sculpt-undo').addEventListener('click', () => showToast(systems.undoSculpt(particles.positions, particles.targets, particles.velocities, particles.count) ? 'Отменено' : 'Нет действий'));
document.getElementById('btn-sculpt-redo').addEventListener('click', () => showToast(systems.redoSculpt(particles.positions, particles.targets, particles.velocities, particles.count) ? 'Возвращено' : 'Нет повторов'));
document.getElementById('btn-sculpt-save').addEventListener('click', () => showToast(systems.saveSculptureToStorage(particles.positions, particles.targets, particles.count) ? 'Скульптура сохранена' : 'Ошибка сохранения'));
document.getElementById('btn-sculpt-load').addEventListener('click', () => showToast(systems.loadSculptureFromStorage(particles.positions, particles.targets, particles.velocities, particles.count) ? 'Скульптура загружена' : 'Нет сохранённой'));
document.getElementById('btn-sil-next').addEventListener('click', () => {
  systems.silhouetteIdx = (systems.silhouetteIdx + 1) % SILHOUETTES.length;
  setGameMode('silhouette');
});
document.getElementById('btn-clear-space').addEventListener('click', () => {
  systems.clearGravityNodes(); systems.clearRails(); systems.sliced = false; systems.infected.fill(0); systems.portalActive = false;
  particles.setShape('cloud', true); showToast('Пространство очищено');
});

document.getElementById('btn-rewind').addEventListener('click', () => {
  if (!abilities.isOn('timeRewind')) return showToast('Включите «Перемотка назад»');
  systems.timeRewinding = !systems.timeRewinding;
  showToast(systems.timeRewinding ? '⏪ Перемотка...' : 'Перемотка стоп');
});
document.getElementById('btn-freeze').addEventListener('click', () => {
  if (!abilities.isOn('freeze')) return showToast('Включите «Заморозка»');
  systems.frozen = !systems.frozen;
  showToast(systems.frozen ? '❄ Форма заморожена' : 'Разморожено');
});
document.getElementById('sl-timescale').addEventListener('input', (e) => {
  systems.timeScale = parseFloat(e.target.value);
  systems.timeStopped = systems.timeScale <= 0.01;
  document.getElementById('val-timescale').textContent = systems.timeStopped ? 'СТОП' : systems.timeScale.toFixed(2) + '×';
});
document.getElementById('sl-wscale').addEventListener('input', (e) => {
  systems.worldScale = parseFloat(e.target.value);
  document.getElementById('val-wscale').textContent = systems.worldScale.toFixed(2) + '×';
});
document.getElementById('btn-slice').addEventListener('click', () => {
  if (!abilities.isOn('sliceCloud')) return showToast('Включите «Разрезание облаков»');
  systems.sliceSwarm(particles.positions, particles.count, particles.center, [1, 0, 0]);
  showToast('Облако разделено на 2 роя!');
});
document.getElementById('btn-portal').addEventListener('click', () => {
  if (!abilities.isOn('portals')) return showToast('Включите «Порталы»');
  systems.portalActive = !systems.portalActive;
  showToast(systems.portalActive ? 'Порталы активны' : 'Порталы выкл.');
});
document.getElementById('btn-add-node').addEventListener('click', () => {
  if (!abilities.isOn('gravityNodes')) return showToast('Включите «Магнитные маяки»');
  const p = handTracker.hands[1].active ? handTracker.hands[1].pos : [particles.center[0] + (Math.random() - 0.5) * 0.8, particles.center[1], particles.center[2]];
  systems.addGravityNode(p, true, 16, 1.8); showToast('Добавлен маяк (притяжение)');
});
document.getElementById('btn-add-repnode').addEventListener('click', () => {
  if (!abilities.isOn('gravityNodes')) return showToast('Включите «Магнитные маяки»');
  const p = handTracker.hands[1].active ? handTracker.hands[1].pos : [particles.center[0] + (Math.random() - 0.5) * 0.8, particles.center[1], particles.center[2]];
  systems.addGravityNode(p, false, 16, 1.8); showToast('Добавлен маяк (отталкивание)');
});
document.getElementById('btn-clear-nodes').addEventListener('click', () => { systems.clearGravityNodes(); showToast('Маяки удалены'); });
document.getElementById('btn-clear-rails').addEventListener('click', () => { systems.clearRails(); showToast('Рельсы удалены'); });
document.getElementById('btn-infect').addEventListener('click', () => {
  if (!abilities.isOn('colorInfection')) abilities.set('colorInfection', true);
  systems.seedInfection(particles.positions, particles.count, particles.center);
  renderAbilitiesList(); showToast('Заражение светом запущено!');
});
document.getElementById('btn-mem-save').addEventListener('click', () => {
  systems.saveShapeMemory(particles.positions, particles.mesh.instanceColor.array, particles.count);
  showToast('Форма запомнена');
});
document.getElementById('btn-mem-restore').addEventListener('click', () => {
  showToast(systems.restoreShapeMemory(particles.targets, particles.mesh.instanceColor, particles.count) ? 'Восстанавливаем форму!' : 'Нет сохранённой формы');
});
document.getElementById('btn-mic').addEventListener('click', () => {
  abilities.set('voiceReact', true);
  systems.enableMic();
  renderAbilitiesList();
  showToast('Микрофон подключён');
});
document.getElementById('sl-mirror').addEventListener('input', (e) => {
  systems.mirrorAngleY = (parseFloat(e.target.value) * Math.PI) / 180;
  document.getElementById('val-mirror').textContent = e.target.value + '°';
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'm' || e.key === 'M') panelEl.classList.toggle('hidden');
  if (e.key === 'w' || e.key === 'W') wristMenu.toggle();
  if (e.key === 'r' || e.key === 'R') {
    if (abilities.isOn('timeRewind')) {
      systems.timeRewinding = !systems.timeRewinding;
      showToast(systems.timeRewinding ? '⏪ Перемотка' : 'Стоп перемотки');
    }
  }
  if (e.key === 'n' || e.key === 'N') fireSupernova();
  if (e.key === 'k' || e.key === 'K') { if (abilities.isOn('realityRift')) { cosmic.spawnRift(handTracker.hands[1].active ? handTracker.hands[1].pos : particles.center); playChime(880); showToast('Разрез реальности!'); } }
  if (e.key === 'h' || e.key === 'H') { if (abilities.isOn('blackHoleDisk')) { const on = cosmic.toggleBlackHole(handTracker.hands[1].active ? handTracker.hands[1].pos : particles.center); showToast(on ? 'Чёрная дыра ВКЛ' : 'Чёрная дыра ВЫКЛ'); } }
  if (e.key === 'd' || e.key === 'D') shiftDim();
  if (e.key === ' ') {
    e.preventDefault();
    if (abilities.isOn('waves')) {
      particles.explode(particles.center, 6.8);
      if (abilities.isOn('autoRestore')) systems.scheduleAutoRestore();
      ensureAudio(); playChime(440);
    }
  }
});

function syncUI() {
  document.querySelectorAll('#color-modes-grid .act-btn').forEach(b => b.classList.toggle('active', b.dataset.color === state.colorMode));
  document.querySelectorAll('#shapes-grid .act-btn').forEach(b => b.classList.toggle('active', b.dataset.shape === state.shape));
  document.getElementById('btn-frame').textContent = `Рамка куба: ${state.showBoxFrame ? 'ВКЛ' : 'ВЫКЛ'}`;
  document.getElementById('btn-collide').textContent = `Коллизии: ${state.collision ? 'ВКЛ' : 'ВЫКЛ'}`;
  document.getElementById('btn-bloom-tgl').textContent = `Bloom: ${state.bloom ? 'ВКЛ' : 'ВЫКЛ'}`;
  document.getElementById('btn-music').textContent = `Музыка: ${state.musicOn ? 'ВКЛ' : 'ВЫКЛ'}`;
  const bgNames = ['Комната', 'Студия', 'Космос'];
  document.getElementById('btn-bg').textContent = `Фон: ${bgNames[state.bgMode] || 'Комната'}`;
  document.getElementById('btn-hands-tgl').textContent = `Трекинг: ${state.handsEnabled ? 'ВКЛ' : 'ВЫКЛ'}`;
  document.getElementById('btn-vhands-tgl').textContent = `Вирт. руки: ${state.showVirtualHands ? 'ВКЛ' : 'ВЫКЛ'}`;

  document.getElementById('sl-cspeed').value = state.colorSpeed;
  document.getElementById('val-cspeed').textContent = state.colorSpeed.toFixed(2);
  document.getElementById('sl-cbri').value = state.brightness;
  document.getElementById('val-cbri').textContent = Math.round(state.brightness * 100) + '%';
  document.getElementById('sl-csat').value = state.saturation;
  document.getElementById('val-csat').textContent = Math.round(state.saturation * 100) + '%';
  document.getElementById('sl-grav').value = state.gravity;
  document.getElementById('val-grav').textContent = state.gravity.toFixed(1);
  document.getElementById('sl-att').value = state.attraction;
  document.getElementById('val-att').textContent = state.attraction.toFixed(0);
  document.getElementById('sl-rep').value = state.repulsion;
  document.getElementById('val-rep').textContent = state.repulsion.toFixed(0);
  document.getElementById('sl-vrt').value = state.vortex;
  document.getElementById('val-vrt').textContent = state.vortex.toFixed(1);
  document.getElementById('sl-fld').value = state.fluid;
  document.getElementById('val-fld').textContent = state.fluid.toFixed(2);
  document.getElementById('sl-bloom').value = state.bloomStrength;
  document.getElementById('val-bloom').textContent = state.bloomStrength.toFixed(2);
  document.getElementById('sl-size').value = state.size;
  document.getElementById('val-size').textContent = state.size.toFixed(2) + '×';
  document.getElementById('sl-hsens').value = state.handSens;
  document.getElementById('val-hsens').textContent = state.handSens.toFixed(1) + '×';
  document.getElementById('sl-cnt').value = state.count;
  document.getElementById('val-cnt').textContent = state.count.toLocaleString('ru-RU');
}

// =========================================================================
// 7. Main WebXR-Compatible Render Loop
// =========================================================================
let lastTime = performance.now(), fpsAcc = 0, fpsTimer = 0;
const telemetryEl = document.getElementById('telemetry');

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

applyStateToSubsystems();
syncUI();

renderer.setAnimationLoop((now, frame) => {
  const dt = Math.min(0.045, Math.max(0.001, (now - lastTime) * 0.001));
  lastTime = now;
  const time = now * 0.001;

  updateAudio(dt);

  const session = renderer.xr.getSession();
  const refSpace = session ? renderer.xr.getReferenceSpace() : null;
  handTracker.update(frame, refSpace, particles.center, time, dt);

  if (handTracker.wristMenuToggleEvent) {
    wristMenu.toggle();
    playChime(920);
  }
  if (abilities.isOn('clapReact')) {
    for (const p of handTracker.snapEvents) {
      particles.explode(p, 5.8);
      if (abilities.isOn('autoRestore')) systems.scheduleAutoRestore();
      playChime(980);
    }
  }
  if (abilities.isOn('waves')) {
    for (const p of handTracker.fastSwipeEvents) {
      particles.spawnEnergyWave(p, 0x00e5ff, 2.2);
    }
  }
  if (handTracker.divergeEvent && abilities.isOn('twoHandCombo') && abilities.isOn('rings')) {
    particles.explode(handTracker.divergeEvent, 7.6);
    if (abilities.isOn('autoRestore')) systems.scheduleAutoRestore();
    playChime(480);
  }

  // Mic clap detection
  if (abilities.isOn('voiceReact') || abilities.isOn('clapReact')) {
    systems.updateMic();
    if (systems.clapDetected && abilities.isOn('clapReact')) {
      particles.explode(particles.center, 6.2);
      playChime(760);
    }
  }

  // Index finger draws physical Particle Rails when enabled
  const rHand = handTracker.hands[1];
  if (abilities.isOn('particleRail') && rHand.active && rHand.gesture === 'indexPoint') {
    systems.beginRailPoint(rHand.indexTip, 0x38f2ff);
  } else {
    systems.endRail();
  }

  // Two hands smoothly compress / stretch or drive Time Slow!
  physics.cloudScale = abilities.isOn('twoHandCombo') ? handTracker.squeezeScale : 1.0;

  // Dynamic point light follows active right/left hand
  const lh = handTracker.hands[1].active ? handTracker.hands[1] : handTracker.hands[0];
  if (lh.active) {
    handLight.position.set(lh.pos[0], lh.pos[1], lh.pos[2]);
    handLight.intensity = lh.gesture === 'fist' ? 2.6 : 1.4;
    handLight.color.setHex(lh.gesture === 'fist' ? 0xb44dff : (lh.gesture === 'openPalm' ? 0xff7722 : 0x38e2ff));
  } else {
    handLight.intensity = 0.25;
  }

  // Silhouette accuracy timer
  if (systems.gameMode === 'silhouette') {
    systems.silhouetteTimer += dt;
    if (Math.floor(time * 2) !== Math.floor((time - dt) * 2)) {
      const acc = systems.evaluateSilhouetteAccuracy(particles.positions, particles.count);
      if (modeStatusEl) modeStatusEl.textContent = `Силуэт: ${SILHOUETTES[systems.silhouetteIdx]} · ${systems.silhouetteTimer.toFixed(1)}с · Точность ${acc}%`;
    }
  }

  // Eye/Head focus ray fallback (honest alternative when WebXR Eye Tracking is unavailable)
  const focusPt = abilities.isOn('eyeFocus')
    ? (lh.active ? lh.indexTip : [camera.position.x + Math.sin(camera.rotation.y) * -1.8, camera.position.y, camera.position.z - 1.8])
    : null;

  // Supernova charge when palms come close together + Quantum Web storm surge!
  if (handTracker.twoHandsActive && handTracker.palmDistance < 0.34) {
    if (abilities.isOn('supernova')) {
      cosmic.supernovaCharge = Math.min(1.0, cosmic.supernovaCharge + dt * 0.75);
      cosmic.supernovaCenter = [
        (handTracker.hands[0].pos[0] + handTracker.hands[1].pos[0]) * 0.5,
        (handTracker.hands[0].pos[1] + handTracker.hands[1].pos[1]) * 0.5,
        (handTracker.hands[0].pos[2] + handTracker.hands[1].pos[2]) * 0.5
      ];
    }
    if (abilities.isOn('quantumWeb')) cosmic.webSurge = Math.min(1.5, cosmic.webSurge + dt * 2.2);
  } else if (cosmic.supernovaCharge > 0.65 && handTracker.divergeEvent && abilities.isOn('supernova')) {
    fireSupernova();
  } else {
    cosmic.supernovaCharge = Math.max(0, cosmic.supernovaCharge - dt * 1.4);
  }

  // Hold pinch ~1.4s spawns persistent Black Hole with flat fiery accretion disk!
  const rPinch = handTracker.hands[1].active && handTracker.hands[1].gesture === 'pinch';
  if (rPinch && abilities.isOn('blackHoleDisk')) {
    cosmic.bhHoldTimer += dt;
    if (cosmic.bhHoldTimer > 1.4) {
      cosmic.bhHoldTimer = 0;
      const on = cosmic.toggleBlackHole(handTracker.hands[1].pos);
      showToast(on ? 'Чёрная дыра (аккреция) ВКЛ' : 'Чёрная дыра ВЫКЛ');
    }
  } else {
    cosmic.bhHoldTimer = 0;
  }

  // Fast swipe opens Reality Rift crack!
  if (abilities.isOn('realityRift') && handTracker.fastSwipeEvents.length > 0 && handTracker.hands[1].speed > 2.6) {
    cosmic.spawnRift(handTracker.fastSwipeEvents[0]);
  }

  // Snap toggles Dimension Shift (Golden Mist <-> Neon Storm)!
  if (abilities.isOn('dimensionShift') && handTracker.snapEvents.length > 0) {
    shiftDim();
  }

  systems.syncVisuals(abilities, time);
  cosmic.update(particles.positions, particles.mesh.instanceColor.array, particles.count, handTracker.hands, abilities, time, dt);
  particles.update(handTracker.hands, time, dt, audioMetrics, abilities, systems, focusPt, MATERIALS[systems.materialId], cosmic);
  wristMenu.update(handTracker.hands[0], handTracker.hands[1], time, dt);

  if (!session) {
    controls.update();
    if (state.bloom) composer.render();
    else renderer.render(scene, camera);
  } else {
    renderer.render(scene, camera);
  }

  fpsAcc++; fpsTimer += dt;
  if (fpsTimer >= 0.45) {
    fpsSmoothed = fpsAcc / fpsTimer;
    telemetryEl.textContent = `${Math.round(fpsSmoothed)} FPS · ${(state.count / 1000).toFixed(1)}k`;
    fpsAcc = 0; fpsTimer = 0;
  }
});
