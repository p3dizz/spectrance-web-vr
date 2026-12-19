// abilities.js — Unified ON/OFF Ability State Manager (37 independent switches)
// Persists to localStorage, supports Sculpt mode snapshot/restore, zero duplicate flags.

const STORAGE_KEY = 'spectrance_abilities_v3';

export const ABILITY_DEFS = [
  // §6 Core Abilities (22)
  { id: 'twoHandCombo',     label: 'Двуручные комбо', def: true },
  { id: 'starCompress',     label: 'Сжатие в звезду', def: true },
  { id: 'waves',            label: 'Создание волн', def: true },
  { id: 'rings',            label: 'Создание колец', def: true },
  { id: 'sliceCloud',       label: 'Разрезание облаков', def: true },
  { id: 'portals',          label: 'Порталы', def: true },
  { id: 'freeze',           label: 'Заморозка', def: true },
  { id: 'attract',          label: 'Притяжение частиц', def: true },
  { id: 'repel',            label: 'Отталкивание частиц', def: true },
  { id: 'shapeControl',     label: 'Управление формой руками', def: true },
  { id: 'voiceReact',       label: 'Реакция на голос', def: false },
  { id: 'clapReact',        label: 'Реакция на хлопки', def: true },
  { id: 'colorMix',         label: 'Смешивание цветов', def: true },
  { id: 'collisions',       label: 'Столкновения частиц', def: true },
  { id: 'gravity',          label: 'Гравитация', def: false },
  { id: 'envCollisions',    label: 'Столкновения с окружением', def: true },
  { id: 'boids',            label: 'Поведение Boids', def: false },
  { id: 'followFinger',     label: 'Следование за пальцем', def: false },
  { id: 'flockSplit',       label: 'Разделение на стаи', def: true },
  { id: 'timeSlow',         label: 'Замедление времени', def: true },
  { id: 'destruction',      label: 'Разрушение конструкций', def: true },
  { id: 'particleFX',       label: 'Эффекты частиц', def: true },
  // §14 New Abilities (15)
  { id: 'timeRewind',       label: 'Перемотка назад', def: true },
  { id: 'timeStop',         label: 'Полная остановка времени', def: true },
  { id: 'scaleControl',     label: 'Режим великана и муравья', def: true },
  { id: 'particleRail',     label: 'Кисть-лента (рельсы)', def: true },
  { id: 'gravityNodes',     label: 'Магнитные маяки', def: true },
  { id: 'nodeAttract',      label: 'Притяжение маяками', def: true },
  { id: 'nodeRepel',        label: 'Отталкивание маяками', def: true },
  { id: 'mirrorPlane',      label: 'Зеркальная плоскость', def: false },
  { id: 'colorInfection',   label: 'Заражение светом', def: false },
  { id: 'shapeMemory',      label: 'Память формы', def: true },
  { id: 'autoRestore',      label: 'Автовосстановление скульптур', def: false },
  { id: 'eyeFocus',         label: 'Реакция на взгляд/голову', def: false },
  { id: 'focusGlow',        label: 'Свечение в точке фокуса', def: true },
  { id: 'focusPart',        label: 'Расступание перед взглядом', def: true },
  // Cosmic & Living Matter Abilities (5)
  { id: 'supernova',        label: 'Рождение сверхновой', def: true },
  { id: 'realityRift',      label: 'Разрез реальности', def: true },
  { id: 'blackHoleDisk',    label: 'Чёрная дыра (аккреция)', def: true },
  { id: 'quantumWeb',       label: 'Квантовая паутина', def: true },
  { id: 'dimensionShift',   label: 'Сдвиг измерений', def: true }
];

// Abilities forcibly switched OFF by default when entering Sandbox Sculpt mode (§7 & §15)
const SCULPT_SAFE_OFF = [
  'twoHandCombo', 'starCompress', 'waves', 'rings', 'sliceCloud', 'portals',
  'attract', 'repel', 'clapReact', 'boids', 'flockSplit', 'destruction',
  'gravityNodes', 'colorInfection', 'particleRail', 'eyeFocus'
];

export class AbilityManager {
  constructor() {
    this.state = {};
    this._savedBeforeSculpt = null;
    this.onChange = null;
    this.load();
  }

  load() {
    const def = {};
    for (const a of ABILITY_DEFS) def[a.id] = a.def;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        for (const a of ABILITY_DEFS) {
          this.state[a.id] = typeof parsed[a.id] === 'boolean' ? parsed[a.id] : a.def;
        }
        return;
      }
    } catch {}
    this.state = def;
  }

  save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch {}
  }

  isOn(id) {
    return Boolean(this.state[id]);
  }

  set(id, value) {
    if (!(id in this.state)) return;
    this.state[id] = Boolean(value);
    this.save();
    if (this.onChange) this.onChange(id, this.state[id]);
  }

  toggle(id) {
    this.set(id, !this.isOn(id));
    return this.isOn(id);
  }

  enableAll() {
    for (const a of ABILITY_DEFS) this.state[a.id] = true;
    this.save();
    if (this.onChange) this.onChange('*', true);
  }

  disableAll() {
    for (const a of ABILITY_DEFS) this.state[a.id] = false;
    this.save();
    if (this.onChange) this.onChange('*', false);
  }

  resetDefaults() {
    for (const a of ABILITY_DEFS) this.state[a.id] = a.def;
    this.save();
    if (this.onChange) this.onChange('*', null);
  }

  enterSculptMode() {
    if (!this._savedBeforeSculpt) {
      this._savedBeforeSculpt = { ...this.state };
    }
    for (const id of SCULPT_SAFE_OFF) {
      this.state[id] = false;
    }
    this.state.shapeControl = true;
    this.state.collisions = true;
    this.state.shapeMemory = true;
    if (this.onChange) this.onChange('sculptEnter', true);
  }

  exitSculptMode() {
    if (this._savedBeforeSculpt) {
      this.state = { ...this._savedBeforeSculpt };
      this._savedBeforeSculpt = null;
      this.save();
      if (this.onChange) this.onChange('sculptExit', true);
    }
  }
}
