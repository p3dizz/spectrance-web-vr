// colorModes.js — 12 real-time color modes for Spectrance Web VR
// Outputs vibrant HDR-tuned RGB colors into instanced 3D sphere buffers with zero allocations per frame.

export const COLOR_MODES = [
  { id: 'rainbow',    label: 'Rainbow' },
  { id: 'neon',       label: 'Neon' },
  { id: 'galaxy',     label: 'Galaxy' },
  { id: 'plasma',     label: 'Plasma' },
  { id: 'fire',       label: 'Fire' },
  { id: 'ice',        label: 'Ice' },
  { id: 'ocean',      label: 'Ocean' },
  { id: 'rgb',        label: 'RGB' },
  { id: 'gradient',   label: 'Gradient' },
  { id: 'random',     label: 'Random' },
  { id: 'monochrome', label: 'Monochrome' },
  { id: 'reactive',   label: 'Reactive' }
];

const PALETTE_STOPS = {
  rainbow:  [[1.00,0.12,0.10],[1.00,0.56,0.02],[1.00,0.95,0.06],[0.12,0.98,0.22],[0.02,0.90,1.00],[0.18,0.30,1.00],[0.82,0.10,1.00],[1.00,0.14,0.58]],
  neon:     [[0.00,1.00,0.92],[0.16,0.44,1.00],[0.98,0.08,0.88],[1.00,0.28,0.18],[0.72,1.00,0.06]],
  galaxy:   [[0.18,0.08,0.58],[0.42,0.12,0.92],[0.92,0.24,0.78],[0.14,0.58,1.00],[0.98,0.82,0.56]],
  plasma:   [[0.36,0.02,0.68],[0.94,0.08,0.64],[1.00,0.34,0.08],[1.00,0.88,0.18],[0.20,0.78,1.00]],
  fire:     [[0.45,0.02,0.02],[0.98,0.16,0.02],[1.00,0.52,0.02],[1.00,0.88,0.14],[1.00,0.98,0.72]],
  ice:      [[0.08,0.22,0.62],[0.12,0.58,0.98],[0.38,0.88,1.00],[0.76,0.96,1.00],[0.96,0.99,1.00]],
  ocean:    [[0.02,0.16,0.46],[0.02,0.48,0.82],[0.02,0.86,0.88],[0.12,0.98,0.66],[0.62,0.98,0.95]],
  rgb:      [[1.00,0.05,0.08],[0.05,1.00,0.16],[0.08,0.22,1.00]]
};

function hexToRgb01(hex) {
  const clean = (hex || '#ff2a85').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function sampleStops(stops, t, out) {
  const len = stops.length;
  const wrapped = ((t % 1) + 1) % 1;
  const scaled = wrapped * (len - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(len - 1, i0 + 1);
  const f = scaled - i0;
  const a = stops[i0], b = stops[i1];
  out[0] = a[0] + (b[0] - a[0]) * f;
  out[1] = a[1] + (b[1] - a[1]) * f;
  out[2] = a[2] + (b[2] - a[2]) * f;
}

function adjustSatBright(rgb, sat, bright) {
  const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  rgb[0] = Math.max(0, Math.min(1.5, (luma + (rgb[0] - luma) * sat) * bright));
  rgb[1] = Math.max(0, Math.min(1.5, (luma + (rgb[1] - luma) * sat) * bright));
  rgb[2] = Math.max(0, Math.min(1.5, (luma + (rgb[2] - luma) * sat) * bright));
}

export class ColorModeEngine {
  constructor() {
    this.mode = 'rainbow';
    this.speed = 0.22;
    this.brightness = 1.08;
    this.saturation = 1.18;
    this.customStops = ['#ff2468', '#00e1ff', '#9b4dff'];
    this._customRgb = this.customStops.map(hexToRgb01);
    this._tmp = [0, 0, 0];
    this._seeds = new Float32Array(0);
  }

  setMode(modeId) {
    this.mode = COLOR_MODES.some(m => m.id === modeId) ? modeId : 'rainbow';
  }

  cycleMode(delta = 1) {
    const idx = COLOR_MODES.findIndex(m => m.id === this.mode);
    const next = (idx + delta + COLOR_MODES.length) % COLOR_MODES.length;
    this.mode = COLOR_MODES[next].id;
    return this.mode;
  }

  setCustomPalette(c0, c1, c2) {
    this.customStops = [c0, c1, c2];
    this._customRgb = this.customStops.map(hexToRgb01);
  }

  ensureSeeds(count) {
    if (this._seeds.length === count) return;
    this._seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this._seeds[i] = ((Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1 + 1) % 1;
    }
  }

  /**
   * Computes RGB for every sphere instance into THREE.InstancedMesh color buffer.
   */
  updateColors(colorAttr, positions, velocities, colorCoords, count, time, audio = { bass: 0, mid: 0, treble: 0, beat: 0 }) {
    this.ensureSeeds(count);
    const arr = colorAttr.array;
    const tShift = time * this.speed;
    const mode = this.mode;
    const tmp = this._tmp;
    const sat = this.saturation;
    const bright = this.brightness;
    const custom = this._customRgb;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const baseCoord = colorCoords[i];
      const seed = this._seeds[i];

      if (mode === 'random') {
        const h = (seed + tShift * 0.35) % 1;
        sampleStops(PALETTE_STOPS.rainbow, h, tmp);
      } else if (mode === 'monochrome') {
        const l = 0.25 + 0.75 * (((baseCoord + Math.sin(tShift * 2.0 + seed * 6.28) * 0.12) % 1 + 1) % 1);
        tmp[0] = l * 0.92; tmp[1] = l * 0.96; tmp[2] = l * 1.0;
      } else if (mode === 'gradient') {
        sampleStops(custom, baseCoord + tShift * 0.4, tmp);
      } else if (mode === 'reactive') {
        const vx = velocities[i3], vy = velocities[i3 + 1], vz = velocities[i3 + 2];
        const spd = Math.min(1, Math.hypot(vx, vy, vz) * 0.25);
        const hue = (baseCoord + audio.bass * 0.4 + audio.mid * 0.25 + tShift * 0.3 + spd * 0.35) % 1;
        sampleStops(PALETTE_STOPS.rainbow, hue, tmp);
        const energy = 0.85 + audio.bass * 0.45 + audio.beat * 0.45 + spd * 0.35;
        tmp[0] *= energy; tmp[1] *= energy; tmp[2] *= energy;
      } else if (mode === 'rgb') {
        const phase = (Math.floor(baseCoord * 3 + tShift * 1.8) % 3 + 3) % 3;
        const c = PALETTE_STOPS.rgb[phase];
        tmp[0] = c[0]; tmp[1] = c[1]; tmp[2] = c[2];
      } else if (mode === 'rainbow') {
        // Signature Spectrance crisp vertical rainbow layers with gentle living shimmer
        sampleStops(PALETTE_STOPS.rainbow, Math.min(0.999, Math.max(0.0, ((baseCoord + tShift * 0.25) % 1 + 1) % 1)), tmp);
      } else {
        const stops = PALETTE_STOPS[mode] || PALETTE_STOPS.rainbow;
        sampleStops(stops, baseCoord + tShift * 0.38, tmp);
      }

      adjustSatBright(tmp, sat, bright);
      arr[i3] = tmp[0];
      arr[i3 + 1] = tmp[1];
      arr[i3 + 2] = tmp[2];
    }

    colorAttr.needsUpdate = true;
  }
}
