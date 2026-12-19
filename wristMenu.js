// wristMenu.js — Holographic 3D Wrist Menu anchored to the left wrist
// Features animated open/close spring, rounded neon rainbow border (matching screenshot!),
// 6 working sections: COLOR, SHAPES, PHYSICS, EFFECTS, HANDS, SETTINGS.
// Supports direct right-hand index-finger poke in WebXR VR AND mouse click in desktop browser!

import * as THREE from 'three';
import { COLOR_MODES } from './colorModes.js';
import { SHAPE_LIST } from './shapes.js';

const SECTIONS = ['COLOR', 'SHAPES', 'PHYSICS', 'EFFECTS', 'HANDS', 'SETTINGS'];

export class WristMenu {
  constructor(scene, camera, appCallbacks) {
    this.scene = scene;
    this.camera = camera;
    this.cb = appCallbacks;

    this.isOpen = false;
    this.activeSection = 'COLOR';
    this.openProgress = 0; // 0 .. 1 animated spring
    this._pokeCooldown = 0;
    this._hoveredId = null;
    this._buttons = []; // Interactive 2D rects in canvas coordinates (720 x 460)

    // Crisp offscreen canvas backing the 3D hologram panel
    this.canvas = document.createElement('canvas');
    this.canvas.width = 720;
    this.canvas.height = 460;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    // 3D volumetric panel group
    this.group = new THREE.Group();
    this.group.visible = false;
    this.panelW = 0.34;
    this.panelH = 0.217;

    this.panelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.panelW, this.panelH),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, side: THREE.DoubleSide })
    );
    this.group.add(this.panelMesh);

    // Subtle holographic depth backing frame
    const frameGeo = new THREE.BoxGeometry(this.panelW + 0.012, this.panelH + 0.012, 0.006);
    const frameMat = new THREE.MeshBasicMaterial({ color: 0x0b1024, transparent: true, opacity: 0.72 });
    const frameMesh = new THREE.Mesh(frameGeo, frameMat);
    frameMesh.position.z = -0.005;
    this.group.add(frameMesh);

    this.scene.add(this.group);
    this.redraw(0);
  }

  toggle() {
    this.isOpen = !this.isOpen;
    if (this.isOpen) {
      this.group.visible = true;
      this.redraw(performance.now() * 0.001);
    }
  }

  setOpen(open) {
    this.isOpen = open;
    if (open) {
      this.group.visible = true;
      this.redraw(performance.now() * 0.001);
    }
  }

  /**
   * Handles desktop click raycast against the floating 3D Wrist Menu.
   */
  handleDesktopClick(raycaster) {
    if (!this.isOpen || this.openProgress < 0.5) return false;
    const hits = raycaster.intersectObject(this.panelMesh, false);
    if (!hits.length || !hits[0].uv) return false;
    const uv = hits[0].uv;
    return this._triggerAtUV(uv.x, 1 - uv.y);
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

    // Anchor to left wrist in VR, or hover cleanly to left side in desktop preview
    if (leftHand && leftHand.active && leftHand.isXR) {
      const targetPos = new THREE.Vector3(leftHand.wristPos[0], leftHand.wristPos[1] + 0.14, leftHand.wristPos[2]);
      this.group.position.lerp(targetPos, 1 - Math.exp(-14 * dt));
      this.group.lookAt(this.camera.position);

      // Right-hand index finger poke detection!
      if (rightHand && rightHand.active && this._pokeCooldown <= 0 && this.openProgress > 0.7) {
        const tipWorld = new THREE.Vector3(...rightHand.indexTip);
        const local = this.panelMesh.worldToLocal(tipWorld);
        if (Math.abs(local.z) < 0.042) {
          const u = local.x / this.panelW + 0.5;
          const v = 0.5 - local.y / this.panelH;
          if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
            if (this._triggerAtUV(u, v)) {
              this._pokeCooldown = 0.35;
            }
          }
        }
      }
    } else {
      // Clean desktop floating holographic wrist preview positioned neatly on lower-left
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd);
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      const targetPos = this.camera.position.clone()
        .addScaledVector(fwd, 0.78)
        .addScaledVector(right, -0.28)
        .add(new THREE.Vector3(0, -0.06, 0));
      this.group.position.lerp(targetPos, 1 - Math.exp(-10 * dt));
      this.group.lookAt(this.camera.position);
    }

    // Gentle border shimmer refresh
    if (Math.floor(time * 8) !== this._lastDrawTick) {
      this._lastDrawTick = Math.floor(time * 8);
      this.redraw(time);
    }
  }

  redraw(time) {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    this._buttons.length = 0;

    ctx.clearRect(0, 0, W, H);

    // Animated rainbow neon outer border (signature Spectrance panel look!)
    const grad = ctx.createLinearGradient(0, 0, W, H);
    const shift = (time * 0.12) % 1;
    const stopCol = (off) => `hsl(${((shift + off) % 1) * 360}, 95%, 62%)`;
    grad.addColorStop(0.0, stopCol(0.0));
    grad.addColorStop(0.33, stopCol(0.33));
    grad.addColorStop(0.66, stopCol(0.66));
    grad.addColorStop(1.0, stopCol(1.0));

    this._roundRect(ctx, 4, 4, W - 8, H - 8, 28);
    ctx.fillStyle = 'rgba(8, 12, 26, 0.90)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = grad;
    ctx.stroke();

    // Header
    ctx.fillStyle = '#e8f4ff';
    ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('SPECTRANCE  ·  WRIST MENU', 30, 48);

    // Close button
    this._addBtn(ctx, 'CLOSE', '✕', W - 86, 16, 62, 42, false, () => this.setOpen(false), '#ff3b7c');

    // Left Sidebar (6 real sections matching screenshot!)
    let sy = 80;
    for (const sec of SECTIONS) {
      const active = this.activeSection === sec;
      this._addBtn(ctx, `SEC_${sec}`, sec, 20, sy, 152, 52, active, () => {
        this.activeSection = sec;
      });
      sy += 60;
    }

    // Content Area
    const cx = 192, cw = W - 216;
    ctx.fillStyle = 'rgba(18, 28, 52, 0.65)';
    this._roundRect(ctx, cx, 78, cw, H - 102, 18);
    ctx.fill();

    const state = this.cb.getState();

    if (this.activeSection === 'COLOR') {
      ctx.fillStyle = '#9ec2f5';
      ctx.font = '700 18px sans-serif';
      ctx.fillText('ЦВЕТОВЫЕ РЕЖИМЫ (12)', cx + 18, 110);
      COLOR_MODES.forEach((m, i) => {
        const col = i % 3, row = Math.floor(i / 3);
        this._addBtn(ctx, `COL_${m.id}`, m.label, cx + 16 + col * 162, 128 + row * 62, 152, 50, state.colorMode === m.id, () => this.cb.setColorMode(m.id));
      });
      this._addBtn(ctx, 'SAT_DN', 'Насыщ. −', cx + 16, 384, 152, 44, false, () => this.cb.nudgeSaturation(-0.15));
      this._addBtn(ctx, 'BRI_UP', 'Яркость +', cx + 178, 384, 152, 44, false, () => this.cb.nudgeBrightness(0.12));
      this._addBtn(ctx, 'SPD_UP', 'Скорость ↻', cx + 340, 384, 152, 44, false, () => this.cb.cycleColorSpeed());
    } else if (this.activeSection === 'SHAPES') {
      ctx.fillStyle = '#9ec2f5';
      ctx.font = '700 18px sans-serif';
      ctx.fillText('3D-ФОРМЫ ШАРИКОВ', cx + 18, 110);
      SHAPE_LIST.forEach((sh, i) => {
        const col = i % 2, row = Math.floor(i / 2);
        this._addBtn(ctx, `SHP_${sh.id}`, sh.label, cx + 22 + col * 238, 128 + row * 66, 224, 54, state.shape === sh.id, () => this.cb.setShape(sh.id));
      });
      this._addBtn(ctx, 'FRAME_TGL', `Рамка: ${state.showBoxFrame ? 'ВКЛ' : 'ВЫКЛ'}`, cx + 260, 326, 224, 54, state.showBoxFrame, () => this.cb.toggleBoxFrame());
    } else if (this.activeSection === 'PHYSICS') {
      ctx.fillStyle = '#9ec2f5';
      ctx.font = '700 18px sans-serif';
      ctx.fillText('ФИЗИКА И ВЗАИМОДЕЙСТВИЕ', cx + 18, 110);
      this._addBtn(ctx, 'GRV_TGL', `Гравитация: ${state.gravity > 0.2 ? 'ЗЕМЛЯ' : 'ZERO-G'}`, cx + 20, 134, 226, 56, state.gravity > 0.2, () => this.cb.toggleGravity());
      this._addBtn(ctx, 'COL_TGL', `Коллизии: ${state.collision ? 'ВКЛ' : 'ВЫКЛ'}`, cx + 260, 134, 226, 56, state.collision, () => this.cb.toggleCollision());
      this._addBtn(ctx, 'VRT_TGL', `Вихрь: ${state.vortex > 0.2 ? 'ВКЛ' : 'ВЫКЛ'}`, cx + 20, 204, 226, 56, state.vortex > 0.2, () => this.cb.toggleVortex());
      this._addBtn(ctx, 'EXPL', 'Взрыв шариков!', cx + 260, 204, 226, 56, false, () => this.cb.triggerExplosion(), '#ff4090');
      this._addBtn(ctx, 'ATT_DN', 'Притяжение −', cx + 20, 286, 226, 52, false, () => this.cb.nudgeAttraction(-4));
      this._addBtn(ctx, 'ATT_UP', 'Притяжение +', cx + 260, 286, 226, 52, false, () => this.cb.nudgeAttraction(4));
      this._addBtn(ctx, 'REP_DN', 'Отталкивание −', cx + 20, 352, 226, 52, false, () => this.cb.nudgeRepulsion(-4));
      this._addBtn(ctx, 'REP_UP', 'Отталкивание +', cx + 260, 352, 226, 52, false, () => this.cb.nudgeRepulsion(4));
    } else if (this.activeSection === 'EFFECTS') {
      ctx.fillStyle = '#9ec2f5';
      ctx.font = '700 18px sans-serif';
      ctx.fillText('СВЕЧЕНИЕ И ВИЗУАЛ', cx + 18, 110);
      this._addBtn(ctx, 'BLM_TGL', `Bloom: ${state.bloom ? 'ВКЛ' : 'ВЫКЛ'}`, cx + 20, 136, 226, 58, state.bloom, () => this.cb.toggleBloom());
      this._addBtn(ctx, 'FRM_TGL', `Неон-рамка: ${state.showBoxFrame ? 'ВКЛ' : 'ВЫКЛ'}`, cx + 260, 136, 226, 58, state.showBoxFrame, () => this.cb.toggleBoxFrame());
      this._addBtn(ctx, 'AUD_TGL', `Синтезатор: ${state.musicOn ? 'ВКЛ' : 'ВЫКЛ'}`, cx + 20, 212, 226, 58, state.musicOn, () => this.cb.toggleMusic());
      this._addBtn(ctx, 'WAVE', 'Энерго-волна', cx + 260, 212, 226, 58, false, () => this.cb.spawnWave());
      this._addBtn(ctx, 'SZ_DN', 'Размер шаров −', cx + 20, 294, 226, 56, false, () => this.cb.nudgeSize(-0.15));
      this._addBtn(ctx, 'SZ_UP', 'Размер шаров +', cx + 260, 294, 226, 56, false, () => this.cb.nudgeSize(0.15));
    } else if (this.activeSection === 'HANDS') {
      ctx.fillStyle = '#9ec2f5';
      ctx.font = '700 18px sans-serif';
      ctx.fillText('УПРАВЛЕНИЕ РУКАМИ', cx + 18, 110);
      this._addBtn(ctx, 'HND_TGL', `Трекинг: ${state.handsEnabled ? 'ВКЛ' : 'ВЫКЛ'}`, cx + 20, 138, 226, 58, state.handsEnabled, () => this.cb.toggleHands());
      this._addBtn(ctx, 'VHD_TGL', `Вирт. руки: ${state.showVirtualHands ? 'ВКЛ' : 'ВЫКЛ'}`, cx + 260, 138, 226, 58, state.showVirtualHands, () => this.cb.toggleVirtualHands());
      this._addBtn(ctx, 'SENS_DN', 'Чувств. −', cx + 20, 214, 226, 56, false, () => this.cb.nudgeHandSens(-0.2));
      this._addBtn(ctx, 'SENS_UP', 'Чувств. +', cx + 260, 214, 226, 56, false, () => this.cb.nudgeHandSens(0.2));
      ctx.fillStyle = '#cddfff';
      ctx.font = '600 16px sans-serif';
      ctx.fillText('• Кулак → Чёрная дыра (притяжение)', cx + 24, 314);
      ctx.fillText('• Открытая ладонь → Отталкивание', cx + 24, 344);
      ctx.fillText('• Pinch → Захват  |  2 пальца → Луч', cx + 24, 374);
      ctx.fillText('• 2 руки → Сжать / растянуть облако', cx + 24, 404);
    } else {
      ctx.fillStyle = '#9ec2f5';
      ctx.font = '700 18px sans-serif';
      ctx.fillText('НАСТРОЙКИ И КОЛИЧЕСТВО', cx + 18, 110);
      this._addBtn(ctx, 'CNT_DN', 'Меньше шаров (−)', cx + 20, 138, 226, 58, false, () => this.cb.nudgeCount(-800));
      this._addBtn(ctx, 'CNT_UP', 'Больше шаров (+)', cx + 260, 138, 226, 58, false, () => this.cb.nudgeCount(800));
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 22px sans-serif';
      ctx.fillText(`Шариков: ${state.count}   |   ${state.fps} FPS`, cx + 26, 240);
      this._addBtn(ctx, 'RST', 'Сбросить настройки', cx + 20, 290, 466, 58, false, () => this.cb.resetDefaults(), '#7045ff');
      this._addBtn(ctx, 'SAVE', 'Сохранить профиль', cx + 20, 362, 466, 54, false, () => this.cb.saveProfile(), '#1f9bff');
    }

    this.texture.needsUpdate = true;
  }

  _addBtn(ctx, id, label, x, y, w, h, active, action, tintHex) {
    this._buttons.push({ id, x, y, w, h, action });
    this._roundRect(ctx, x, y, w, h, 12);
    if (tintHex) ctx.fillStyle = tintHex;
    else ctx.fillStyle = active ? '#28a8ff' : 'rgba(255,255,255,0.09)';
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
