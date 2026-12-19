// wristMenu.js — Complete Holographic 3D Wrist Menu with ALL settings,
// ALL 42 ON/OFF abilities (paged), 5 Cosmic FX, Toggleable 3D Objects,
// Materials, Game Modes, Tools, Hands, Settings & GUIDE ("Как использовать").

import * as THREE from 'three';
import { COLOR_MODES } from './colorModes.js';
import { SHAPE_LIST } from './shapes.js';
import { ABILITY_DEFS } from './abilities.js';
import { MATERIALS, GAME_MODES } from './sandboxSystems.js';

const SECTIONS = [
  'MODES', 'COSMIC', 'OBJECTS', 'ABILITIES', 'TOOLS',
  'COLOR', 'SHAPES', 'PHYSICS', 'EFFECTS', 'HANDS', 'SETTINGS', 'GUIDE'
];

export class WristMenu {
  constructor(scene, camera, appCallbacks) {
    this.scene = scene;
    this.camera = camera;
    this.cb = appCallbacks;

    this.isOpen = false;
    this.activeSection = 'GUIDE'; // Easy to discover how to use everything!
    this.abilityPage = 0;
    this.openProgress = 0;
    this._pokeCooldown = 0;
    this._lastDrawTick = -1;
    this._buttons = [];

    // High-res offscreen canvas for razor-sharp VR text in Quest 3S
    this.canvas = document.createElement('canvas');
    this.canvas.width = 960;
    this.canvas.height = 600;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    this.group = new THREE.Group();
    this.group.visible = false;
    this.panelW = 0.42;
    this.panelH = 0.262;

    this.panelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.panelW, this.panelH),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, side: THREE.DoubleSide })
    );
    this.group.add(this.panelMesh);

    const frameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(this.panelW + 0.014, this.panelH + 0.014, 0.008),
      new THREE.MeshBasicMaterial({ color: 0x0a0f22, transparent: true, opacity: 0.78 })
    );
    frameMesh.position.z = -0.006;
    this.group.add(frameMesh);

    this.scene.add(this.group);
    this.redraw(0);
  }

  toggle() {
    this.isOpen = !this.isOpen;
    if (this.isOpen) { this.group.visible = true; this.redraw(performance.now() * 0.001); }
  }
  setOpen(open) {
    this.isOpen = open;
    if (open) { this.group.visible = true; this.redraw(performance.now() * 0.001); }
  }

  handleDesktopClick(raycaster) {
    if (!this.isOpen || this.openProgress < 0.5) return false;
    const hits = raycaster.intersectObject(this.panelMesh, false);
    if (!hits.length || !hits[0].uv) return false;
    return this._triggerAtUV(hits[0].uv.x, 1 - hits[0].uv.y);
  }

  _triggerAtUV(u, v) {
    const x = u * this.canvas.width;
    const y = v * this.canvas.height;
    for (const b of this._buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        b.action();
        this.redraw(performance.now() * 0.001);
        return true;
      }
    }
    return false;
  }

  update(leftHand, rightHand, time, dt) {
    this._pokeCooldown = Math.max(0, this._pokeCooldown - dt);
    const target = this.isOpen ? 1 : 0;
    this.openProgress += (target - this.openProgress) * (1 - Math.exp(-12 * dt));
    if (this.openProgress < 0.01 && !this.isOpen) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const s = Math.max(0.001, this.openProgress);
    this.group.scale.set(s, s, s);

    if (leftHand && leftHand.active && leftHand.isXR) {
      const targetPos = new THREE.Vector3(leftHand.wristPos[0], leftHand.wristPos[1] + 0.16, leftHand.wristPos[2]);
      this.group.position.lerp(targetPos, 1 - Math.exp(-14 * dt));
      this.group.lookAt(this.camera.position);

      if (rightHand && rightHand.active && this._pokeCooldown <= 0 && this.openProgress > 0.7) {
        const local = this.panelMesh.worldToLocal(new THREE.Vector3(...rightHand.indexTip));
        if (Math.abs(local.z) < 0.048) {
          const u = local.x / this.panelW + 0.5;
          const v = 0.5 - local.y / this.panelH;
          if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && this._triggerAtUV(u, v)) {
            this._pokeCooldown = 0.34;
          }
        }
      }
    } else {
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd);
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      const targetPos = this.camera.position.clone()
        .addScaledVector(fwd, 0.88)
        .addScaledVector(right, -0.26)
        .add(new THREE.Vector3(0, -0.04, 0));
      this.group.position.lerp(targetPos, 1 - Math.exp(-10 * dt));
      this.group.lookAt(this.camera.position);
    }

    if (Math.floor(time * 6) !== this._lastDrawTick) {
      this._lastDrawTick = Math.floor(time * 6);
      this.redraw(time);
    }
  }

  redraw(time) {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    this._buttons.length = 0;
    ctx.clearRect(0, 0, W, H);

    // Animated neon rainbow outer border
    const grad = ctx.createLinearGradient(0, 0, W, H);
    const sh = (time * 0.12) % 1;
    const col = (o) => `hsl(${((sh + o) % 1) * 360}, 95%, 62%)`;
    grad.addColorStop(0, col(0)); grad.addColorStop(0.35, col(0.35));
    grad.addColorStop(0.7, col(0.7)); grad.addColorStop(1, col(1));

    this._roundRect(ctx, 4, 4, W - 8, H - 8, 28);
    ctx.fillStyle = 'rgba(8, 12, 26, 0.93)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = grad;
    ctx.stroke();

    // Header
    ctx.fillStyle = '#e8f4ff';
    ctx.font = '800 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`SPECTRANCE  ·  WRIST MENU  [${this.activeSection}]`, 28, 44);
    this._addBtn(ctx, 'CLOSE', '✕', W - 80, 14, 58, 40, false, () => this.setOpen(false), '#ff3b7c');

    // Left 2-column compact sidebar (12 tabs fit cleanly with generous hitboxes!)
    const colW = 104, btnH = 74, gap = 8;
    SECTIONS.forEach((sec, i) => {
      const c = i % 2, r = Math.floor(i / 2);
      const sx = 18 + c * (colW + 6);
      const sy = 72 + r * (btnH + gap);
      this._addBtn(ctx, `SEC_${sec}`, sec, sx, sy, colW, btnH, this.activeSection === sec, () => {
        this.activeSection = sec;
      });
    });

    // Main content box
    const cx = 248, cw = W - cx - 22;
    this._roundRect(ctx, cx, 72, cw, H - 94, 18);
    ctx.fillStyle = 'rgba(18, 28, 52, 0.65)';
    ctx.fill();

    const s = this.cb.getState();
    const x0 = cx + 18, wHalf = (cw - 48) / 2, wThird = (cw - 60) / 3;

    if (this.activeSection === 'GUIDE') {
      this._title(ctx, 'КАК ПОЛЬЗОВАТЬСЯ (ВСЕ ЖЕСТЫ И КОМБО)', x0, 108);
      const lines = [
        '• Расслабленная рука НЕ притягивает шары постоянно!',
        '• Плотный кулак (все 4 пальца) → Чёрная дыра (притяжение)',
        '• Раскрытая ладонь → Отталкивание · Щипок → Захват / портал',
        '• Два пальца (V) / клавиша B → Энергетический луч',
        '• Сведение ладоней → Сверхновая (темнеет и гудит)',
        '• Резкое разведение / клавиша N → Взрыв сверхновой!',
        '• Взмах ребром ладони / клавиша K → Разрез реальности',
        '• Удерж. щипка / клавиша H → Чёрная дыра с диском',
        '• Сближение рук → Квантовая паутина (молнии-нити)',
        '• Щелчок / клавиша D → Сдвиг измерений (Золото ↔ Неон)',
        '• Клавиша R → Перемотка назад по истории состояний',
        '• Вкладка OBJECTS → Вкл/выкл 3D-предметы для коллизий',
        '• Поворот левой ладони к себе / W → Открыть/закрыть меню'
      ];
      ctx.fillStyle = '#d9ecff';
      ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      lines.forEach((ln, idx) => ctx.fillText(ln, x0 + 6, 148 + idx * 32));
    } else if (this.activeSection === 'COSMIC') {
      this._title(ctx, 'КОСМИЧЕСКИЕ И ЖИВЫЕ ЭФФЕКТЫ (ВКЛ / ВЫКЛ)', x0, 108);
      const items = [
        ['supernova', 'Сверхновая', () => this.cb.triggerSupernova(), 'Запустить (N)'],
        ['realityRift', 'Разрез реальн.', () => this.cb.spawnRift(), 'Открыть (K)'],
        ['blackHoleDisk', 'Чёрная дыра', () => this.cb.toggleBlackHole(), 'Вкл/Выкл (H)'],
        ['quantumWeb', 'Квант. паутина', () => this.cb.pulseWeb(), 'Всплеск'],
        ['dimensionShift', 'Сдвиг измер.', () => this.cb.shiftDimension(), s.dimension === 0 ? 'Золото→Неон' : 'Неон→Золото']
      ];
      items.forEach(([id, lbl, act, btnLbl], i) => {
        const y = 132 + i * 76;
        const on = s.abilities[id];
        this._addBtn(ctx, `CST_${id}`, `${lbl}: ${on ? 'ON' : 'OFF'}`, x0, y, cw * 0.54, 58, on, () => this.cb.toggleAbility(id), on ? '#19b868' : '#3a4256');
        this._addBtn(ctx, `CSA_${id}`, btnLbl, x0 + cw * 0.56, y, cw * 0.38, 58, false, act, '#6d3dff');
      });
    } else if (this.activeSection === 'OBJECTS') {
      this._title(ctx, '3D-ПРЕДМЕТЫ В ПРОСТРАНСТВЕ (КОЛЛИЗИИ)', x0, 108);
      const objs = [
        ['shieldSphere', 'Сфера-щит', s.objects.shieldSphere],
        ['crystal', 'Кристалл-призма', s.objects.crystal],
        ['portalRing', 'Кольцо-портал', s.objects.portalRing],
        ['pedestal', 'Пьедестал (стол)', s.objects.pedestal]
      ];
      objs.forEach(([k, lbl, on], i) => {
        const y = 136 + i * 78;
        this._addBtn(ctx, `OBJ_${k}`, `${lbl}: ${on ? 'ВКЛ' : 'ВЫКЛ'}`, x0, y, cw - 36, 62, on, () => this.cb.toggleObject(k), on ? '#19b868' : '#3a4256');
      });
      this._addBtn(ctx, 'OBJ_BOX', `Рамка куба: ${s.showBoxFrame ? 'ВКЛ' : 'ВЫКЛ'}`, x0, 456, wHalf, 56, s.showBoxFrame, () => this.cb.toggleBoxFrame());
      this._addBtn(ctx, 'OBJ_CLR', 'Убрать все предметы', x0 + wHalf + 12, 456, wHalf, 56, false, () => this.cb.clearObjects(), '#ff3b7c');
    } else if (this.activeSection === 'ABILITIES') {
      const perPage = 8;
      const maxPage = Math.ceil(ABILITY_DEFS.length / perPage) - 1;
      this.abilityPage = Math.max(0, Math.min(maxPage, this.abilityPage));
      this._title(ctx, `МОИ СПОСОБНОСТИ (${ABILITY_DEFS.length}) · СТР. ${this.abilityPage + 1}/${maxPage + 1}`, x0, 108);

      const start = this.abilityPage * perPage;
      for (let i = 0; i < perPage && start + i < ABILITY_DEFS.length; i++) {
        const def = ABILITY_DEFS[start + i];
        const on = s.abilities[def.id];
        const colI = i % 2, rowI = Math.floor(i / 2);
        this._addBtn(ctx, `AB_${def.id}`, `${def.label}: ${on ? 'ON' : 'OFF'}`, x0 + colI * (wHalf + 12), 130 + rowI * 74, wHalf, 60, on, () => this.cb.toggleAbility(def.id), on ? '#19b868' : '#3a4256');
      }
      this._addBtn(ctx, 'ABP_P', '◀ Пред.', x0, 444, wThird, 52, false, () => { this.abilityPage = Math.max(0, this.abilityPage - 1); });
      this._addBtn(ctx, 'ABP_N', 'След. ▶', x0 + wThird + 12, 444, wThird, 52, false, () => { this.abilityPage = Math.min(maxPage, this.abilityPage + 1); });
      this._addBtn(ctx, 'AB_RST', 'Сброс', x0 + (wThird + 12) * 2, 444, wThird, 52, false, () => this.cb.resetAbilities());
      this._addBtn(ctx, 'AB_ON', 'Включить всё', x0, 506, wHalf, 50, false, () => this.cb.enableAllAbilities(), '#1f9bff');
      this._addBtn(ctx, 'AB_OFF', 'Отключить всё', x0 + wHalf + 12, 506, wHalf, 50, false, () => this.cb.disableAllAbilities(), '#ff3b7c');
    } else if (this.activeSection === 'MODES') {
      this._title(ctx, 'ИГРОВЫЕ РЕЖИМЫ И МАТЕРИАЛЫ', x0, 108);
      GAME_MODES.forEach((m, i) => {
        const c = i % 2, r = Math.floor(i / 2);
        this._addBtn(ctx, `GM_${m.id}`, m.label, x0 + c * (wHalf + 12), 132 + r * 68, wHalf, 56, s.gameMode === m.id, () => this.cb.setGameMode(m.id));
      });
      this._title(ctx, 'МАТЕРИАЛЫ', x0, 304);
      Object.values(MATERIALS).forEach((m, i) => {
        const c = i % 2, r = Math.floor(i / 2);
        this._addBtn(ctx, `MT_${m.id}`, m.label, x0 + c * (wHalf + 12), 322 + r * 62, wHalf, 52, s.materialId === m.id, () => this.cb.setMaterial(m.id));
      });
      this._addBtn(ctx, 'SC_UN', 'Undo', x0, 464, wThird, 50, false, () => this.cb.sculptUndo());
      this._addBtn(ctx, 'SC_RE', 'Redo', x0 + wThird + 12, 464, wThird, 50, false, () => this.cb.sculptRedo());
      this._addBtn(ctx, 'SC_SV', 'Сохр. форму', x0 + (wThird + 12) * 2, 464, wThird, 50, false, () => this.cb.sculptSave());
    } else if (this.activeSection === 'TOOLS') {
      this._title(ctx, 'ВРЕМЯ, МАСШТАБ И ИНСТРУМЕНТЫ', x0, 108);
      this._addBtn(ctx, 'TL_RW', `Перемотка (R): ${s.timeRewinding ? 'ON' : 'OFF'}`, x0, 130, wHalf, 54, s.timeRewinding, () => this.cb.toggleRewind());
      this._addBtn(ctx, 'TL_FZ', `Заморозка: ${s.frozen ? 'ON' : 'OFF'}`, x0 + wHalf + 12, 130, wHalf, 54, s.frozen, () => this.cb.toggleFreeze());
      this._addBtn(ctx, 'TL_TS1', 'Время −', x0, 196, wHalf, 50, false, () => this.cb.nudgeTimeScale(-0.25));
      this._addBtn(ctx, 'TL_TS2', 'Время +', x0 + wHalf + 12, 196, wHalf, 50, false, () => this.cb.nudgeTimeScale(0.25));
      this._addBtn(ctx, 'TL_SC1', 'Муравей (−)', x0, 258, wHalf, 50, false, () => this.cb.nudgeWorldScale(-0.25));
      this._addBtn(ctx, 'TL_SC2', 'Великан (+)', x0 + wHalf + 12, 258, wHalf, 50, false, () => this.cb.nudgeWorldScale(0.25));
      this._addBtn(ctx, 'TL_SL', 'Разрезать рой', x0, 320, wHalf, 54, false, () => this.cb.sliceSwarm());
      this._addBtn(ctx, 'TL_PT', `Портал: ${s.portalActive ? 'ON' : 'OFF'}`, x0 + wHalf + 12, 320, wHalf, 54, s.portalActive, () => this.cb.togglePortal());
      this._addBtn(ctx, 'TL_ND1', '+ Маяк (прит.)', x0, 386, wHalf, 50, false, () => this.cb.addNode(true));
      this._addBtn(ctx, 'TL_ND2', '+ Маяк (отт.)', x0 + wHalf + 12, 386, wHalf, 50, false, () => this.cb.addNode(false));
      this._addBtn(ctx, 'TL_INF', 'Заразить светом', x0, 448, wHalf, 50, false, () => this.cb.seedInfection(), '#19b868');
      this._addBtn(ctx, 'TL_MIC', 'Микрофон', x0 + wHalf + 12, 448, wHalf, 50, false, () => this.cb.enableMic());
      this._addBtn(ctx, 'TL_MR', `Зеркало: ${s.abilities.mirrorPlane ? 'ON' : 'OFF'}`, x0, 508, wHalf, 48, s.abilities.mirrorPlane, () => this.cb.toggleAbility('mirrorPlane'));
      this._addBtn(ctx, 'TL_CLR', 'Очистить всё', x0 + wHalf + 12, 508, wHalf, 48, false, () => this.cb.clearSpace(), '#ff3b7c');
    } else if (this.activeSection === 'COLOR') {
      this._title(ctx, 'ЦВЕТОВЫЕ РЕЖИМЫ (12)', x0, 108);
      COLOR_MODES.forEach((m, i) => {
        const c = i % 3, r = Math.floor(i / 3);
        this._addBtn(ctx, `COL_${m.id}`, m.label, x0 + c * (wThird + 12), 132 + r * 70, wThird, 58, s.colorMode === m.id, () => this.cb.setColorMode(m.id));
      });
      this._addBtn(ctx, 'SAT_D', 'Насыщ. −', x0, 448, wThird, 52, false, () => this.cb.nudgeSaturation(-0.15));
      this._addBtn(ctx, 'BRI_U', 'Яркость +', x0 + wThird + 12, 448, wThird, 52, false, () => this.cb.nudgeBrightness(0.12));
      this._addBtn(ctx, 'SPD_U', 'Скорость ↻', x0 + (wThird + 12) * 2, 448, wThird, 52, false, () => this.cb.cycleColorSpeed());
    } else if (this.activeSection === 'SHAPES') {
      this._title(ctx, '3D-ФОРМЫ ШАРИКОВ', x0, 108);
      SHAPE_LIST.forEach((sh, i) => {
        const c = i % 2, r = Math.floor(i / 2);
        this._addBtn(ctx, `SHP_${sh.id}`, sh.label, x0 + c * (wHalf + 12), 134 + r * 78, wHalf, 64, s.shape === sh.id, () => this.cb.setShape(sh.id));
      });
      this._addBtn(ctx, 'FRM_T', `Рамка: ${s.showBoxFrame ? 'ВКЛ' : 'ВЫКЛ'}`, x0 + wHalf + 12, 368, wHalf, 64, s.showBoxFrame, () => this.cb.toggleBoxFrame());
      this._addBtn(ctx, 'MEM_S', 'Запомнить форму', x0, 464, wHalf, 56, false, () => this.cb.saveMemory());
      this._addBtn(ctx, 'MEM_R', 'Вернуть форму', x0 + wHalf + 12, 464, wHalf, 56, false, () => this.cb.restoreMemory());
    } else if (this.activeSection === 'PHYSICS') {
      this._title(ctx, 'ФИЗИКА И ВЗАИМОДЕЙСТВИЕ', x0, 108);
      this._addBtn(ctx, 'GRV_T', `Гравитация: ${s.gravity > 0.2 ? 'ЗЕМЛЯ' : 'ZERO-G'}`, x0, 134, wHalf, 62, s.gravity > 0.2, () => this.cb.toggleGravity());
      this._addBtn(ctx, 'COL_T', `Коллизии: ${s.collision ? 'ВКЛ' : 'ВЫКЛ'}`, x0 + wHalf + 12, 134, wHalf, 62, s.collision, () => this.cb.toggleCollision());
      this._addBtn(ctx, 'VRT_T', `Вихрь: ${s.vortex > 0.2 ? 'ВКЛ' : 'ВЫКЛ'}`, x0, 212, wHalf, 62, s.vortex > 0.2, () => this.cb.toggleVortex());
      this._addBtn(ctx, 'EXPL', 'Взрыв шариков!', x0 + wHalf + 12, 212, wHalf, 62, false, () => this.cb.triggerExplosion(), '#ff4090');
      this._addBtn(ctx, 'ATT_D', 'Притяжение −', x0, 294, wHalf, 56, false, () => this.cb.nudgeAttraction(-4));
      this._addBtn(ctx, 'ATT_U', 'Притяжение +', x0 + wHalf + 12, 294, wHalf, 56, false, () => this.cb.nudgeAttraction(4));
      this._addBtn(ctx, 'REP_D', 'Отталкивание −', x0, 366, wHalf, 56, false, () => this.cb.nudgeRepulsion(-4));
      this._addBtn(ctx, 'REP_U', 'Отталкивание +', x0 + wHalf + 12, 366, wHalf, 56, false, () => this.cb.nudgeRepulsion(4));
    } else if (this.activeSection === 'EFFECTS') {
      this._title(ctx, 'СВЕЧЕНИЕ, МУЗЫКА И РАЗМЕР', x0, 108);
      this._addBtn(ctx, 'BLM_T', `Bloom: ${s.bloom ? 'ВКЛ' : 'ВЫКЛ'}`, x0, 138, wHalf, 66, s.bloom, () => this.cb.toggleBloom());
      this._addBtn(ctx, 'BG_T', `Фон: ${['Комната','Студия','Космос'][s.bgMode] || 'Комната'}`, x0 + wHalf + 12, 138, wHalf, 66, false, () => this.cb.cycleBg());
      this._addBtn(ctx, 'AUD_T', `Музыка: ${s.musicOn ? 'ВКЛ' : 'ВЫКЛ'}`, x0, 224, wHalf, 66, s.musicOn, () => this.cb.toggleMusic());
      this._addBtn(ctx, 'WAV', 'Энерго-волна', x0 + wHalf + 12, 224, wHalf, 66, false, () => this.cb.spawnWave());
      this._addBtn(ctx, 'SZ_D', 'Размер шаров −', x0, 314, wHalf, 62, false, () => this.cb.nudgeSize(-0.15));
      this._addBtn(ctx, 'SZ_U', 'Размер шаров +', x0 + wHalf + 12, 314, wHalf, 62, false, () => this.cb.nudgeSize(0.15));
    } else if (this.activeSection === 'HANDS') {
      this._title(ctx, 'УПРАВЛЕНИЕ РУКАМИ', x0, 108);
      this._addBtn(ctx, 'HND_T', `Трекинг: ${s.handsEnabled ? 'ВКЛ' : 'ВЫКЛ'}`, x0, 138, wHalf, 66, s.handsEnabled, () => this.cb.toggleHands());
      this._addBtn(ctx, 'VHD_T', `Вирт. руки: ${s.showVirtualHands ? 'ВКЛ' : 'ВЫКЛ'}`, x0 + wHalf + 12, 138, wHalf, 66, s.showVirtualHands, () => this.cb.toggleVirtualHands());
      this._addBtn(ctx, 'SNS_D', 'Чувств. −', x0, 224, wHalf, 62, false, () => this.cb.nudgeHandSens(-0.2));
      this._addBtn(ctx, 'SNS_U', 'Чувств. +', x0 + wHalf + 12, 224, wHalf, 62, false, () => this.cb.nudgeHandSens(0.2));
      ctx.fillStyle = '#c8e0ff';
      ctx.font = '600 18px sans-serif';
      ctx.fillText('Исправлено: расслабленная ладонь больше НЕ притягивает шары!', x0, 340);
      ctx.fillText('Кулак срабатывает только при плотно сжатых 4 пальцах.', x0, 376);
    } else {
      this._title(ctx, 'ОБЩИЕ НАСТРОЙКИ', x0, 108);
      this._addBtn(ctx, 'CNT_D', 'Меньше шаров (−)', x0, 138, wHalf, 64, false, () => this.cb.nudgeCount(-800));
      this._addBtn(ctx, 'CNT_U', 'Больше шаров (+)', x0 + wHalf + 12, 138, wHalf, 64, false, () => this.cb.nudgeCount(800));
      ctx.fillStyle = '#fff';
      ctx.font = '800 24px sans-serif';
      ctx.fillText(`Шариков: ${s.count}   ·   ${s.fps} FPS   ·   Масштаб: ${s.worldScale.toFixed(2)}×`, x0 + 8, 258);
      this._addBtn(ctx, 'SAVE', 'Сохранить профиль', x0, 318, cw - 36, 66, false, () => this.cb.saveProfile(), '#1f9bff');
      this._addBtn(ctx, 'RST', 'Сбросить всё по умолчанию', x0, 404, cw - 36, 66, false, () => this.cb.resetDefaults(), '#7045ff');
    }

    this.texture.needsUpdate = true;
  }

  _title(ctx, text, x, y) {
    ctx.fillStyle = '#7ee3ff';
    ctx.font = '800 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(text, x, y);
  }

  _addBtn(ctx, id, label, x, y, w, h, active, action, tintHex) {
    this._buttons.push({ id, x, y, w, h, action });
    this._roundRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = tintHex || (active ? '#28a8ff' : 'rgba(255,255,255,0.09)');
    ctx.fill();
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.strokeStyle = active ? '#ffffff' : 'rgba(255,255,255,0.22)';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
