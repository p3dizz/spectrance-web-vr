// shapes.js — 7 volumetric 3D shape target generators for smooth sphere morphing

export const SHAPE_LIST = [
  { id: 'cube',    label: 'Cube' },
  { id: 'sphere',  label: 'Sphere' },
  { id: 'ring',    label: 'Ring' },
  { id: 'pyramid', label: 'Pyramid' },
  { id: 'spiral',  label: 'Spiral' },
  { id: 'wave',    label: 'Wave' },
  { id: 'cloud',   label: 'Cloud' }
];

function randUnit() {
  const u = Math.random(), v = Math.random();
  const th = u * Math.PI * 2;
  const cp = 2 * v - 1;
  const sp = Math.sqrt(Math.max(0, 1 - cp * cp));
  return [sp * Math.cos(th), cp, sp * Math.sin(th)];
}

/**
 * Populates target positions (Float32Array) and normalized rainbow color coords (Float32Array)
 * around `center` [x, y, z].
 */
export function fillShapeTargets(shapeId, count, targets, colorCoords, center = [0, 1.32, 0]) {
  const cx = center[0], cy = center[1], cz = center[2];
  const side = Math.max(8, Math.round(Math.cbrt(count)));
  const perLayer = side * side;
  const grid2D = Math.max(12, Math.ceil(Math.sqrt(count)));

  for (let i = 0; i < count; i++) {
    const u = Math.random();
    const v = Math.random();
    let x = 0, y = 0, z = 0, cc = 0;

    switch (shapeId) {
      case 'cube': {
        // Iconic layered Rainbow Cube (matches reference storyboard 5s & 20s!)
        const ix = i % side;
        const iz = Math.floor(i / side) % side;
        const iy = Math.floor(i / perLayer) % side;
        const fx = ix / Math.max(1, side - 1) - 0.5;
        const fy = iy / Math.max(1, side - 1) - 0.5;
        const fz = iz / Math.max(1, side - 1) - 0.5;
        x = fx * 0.94 + (u - 0.5) * 0.022;
        y = fy * 0.94 + (v - 0.5) * 0.022;
        z = fz * 0.94 + (Math.random() - 0.5) * 0.022;
        cc = Math.max(0, Math.min(0.999, fy + 0.5));
        break;
      }

      case 'sphere': {
        const d = randUnit();
        const r = 0.24 + Math.pow(u, 0.45) * 0.46;
        x = d[0] * r; y = d[1] * r; z = d[2] * r;
        cc = Math.max(0, Math.min(0.999, d[1] * 0.5 + 0.5));
        break;
      }

      case 'ring': {
        // Thick glowing torus ring
        const th = (i / count) * Math.PI * 2 + (u - 0.5) * 0.1;
        const phi = v * Math.PI * 2;
        const majorR = 0.62;
        const minorR = 0.16 * (0.65 + 0.35 * Math.random());
        const ringR = majorR + Math.cos(phi) * minorR;
        x = Math.cos(th) * ringR;
        y = Math.sin(phi) * minorR;
        z = Math.sin(th) * ringR;
        cc = (th / (Math.PI * 2) + 1) % 1;
        break;
      }

      case 'pyramid': {
        const h = Math.pow(u, 0.85);
        const halfW = (1 - h) * 0.72;
        const fill = Math.random() < 0.72;
        const s = (v - 0.5) * 2 * halfW;
        if (fill) {
          const edge = i % 4;
          if (edge === 0) { x = s; z = halfW; }
          else if (edge === 1) { x = s; z = -halfW; }
          else if (edge === 2) { x = halfW; z = s; }
          else { x = -halfW; z = s; }
        } else {
          x = (Math.random() - 0.5) * 2 * halfW;
          z = (Math.random() - 0.5) * 2 * halfW;
        }
        y = h * 1.05 - 0.48;
        cc = Math.max(0, Math.min(0.999, h));
        break;
      }

      case 'spiral': {
        // Luminous double-helix / vertical vortex spiral
        const strand = i % 2 === 0 ? 0 : Math.PI;
        const h = (i / count) * 2 - 1;
        const angle = h * 7.2 + strand;
        const r = 0.16 + Math.abs(h) * 0.42;
        const j = randUnit();
        x = Math.cos(angle) * r + j[0] * 0.055;
        y = h * 0.74 + j[1] * 0.04;
        z = Math.sin(angle) * r + j[2] * 0.055;
        cc = Math.max(0, Math.min(0.999, h * 0.5 + 0.5));
        break;
      }

      case 'wave': {
        // 3D undulating rainbow wave sheet
        const gx = i % grid2D;
        const gz = Math.floor(i / grid2D);
        const fx = gx / Math.max(1, grid2D - 1) - 0.5;
        const fz = gz / Math.max(1, grid2D - 1) - 0.5;
        x = fx * 1.75;
        z = fz * 1.75;
        y = Math.sin(x * 4.2) * Math.cos(z * 4.2) * 0.24 + (u - 0.5) * 0.06;
        cc = Math.max(0, Math.min(0.999, (y + 0.3) / 0.6));
        break;
      }

      case 'cloud':
      default: {
        const d = randUnit();
        const r = Math.pow(u, 0.55) * 0.98;
        x = d[0] * r * 1.15;
        y = d[1] * r * 0.72;
        z = d[2] * r * 1.05;
        cc = ((i / count) * 2.5 + u * 0.2) % 1;
        break;
      }
    }

    const i3 = i * 3;
    targets[i3] = cx + x;
    targets[i3 + 1] = cy + y;
    targets[i3 + 2] = cz + z;
    colorCoords[i] = cc;
  }
}
