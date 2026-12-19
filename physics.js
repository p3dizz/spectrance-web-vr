// physics.js — High-speed custom JS particle physics for Spectrance Web VR
// Supports: Gravity, Attraction, Repulsion, Vortex, Explosion, Fluid-like motion,
// Collision (3D spatial hash sphere packing), Inertia, Pinch Grab, Two-Hand Squeeze/Stretch.

export class ParticlePhysics {
  constructor() {
    this.gravity = 0.0;            // -6 .. +9 (0 = Zero-G floating sandbox)
    this.attraction = 18.0;        // Fist / Black Hole pull
    this.repulsion = 22.0;         // Open palm push
    this.vortexStrength = 0.0;     // Continuous ambient vortex
    this.fluidStrength = 0.45;     // Divergence-free curl turbulence
    this.shapeSpring = 3.2;        // Smooth morphing strength toward current 3D shape
    this.damping = 2.6;            // Velocity inertia drag
    this.collisionEnabled = true;  // Soft solid-sphere separation via spatial hash
    this.sphereRadius = 0.028;     // Base radius for collisions & bounds
    this.boundsRadius = 3.0;
    this.floorY = 0.04;
    this.center = [0, 1.32, 0];

    // Transient impulses
    this.vortexSurge = 0;
    this.waveBoost = 0;
    this.cloudScale = 1.0;         // Driven by two-hand squeeze/stretch!

    // Spatial hash arrays (zero per-frame alloc)
    this._hashBits = 13;
    this._hashSize = 1 << this._hashBits;
    this._hashMask = this._hashSize - 1;
    this._hashHead = new Int32Array(this._hashSize);
    this._hashNext = new Int32Array(0);
  }

  ensureCapacity(count) {
    if (this._hashNext.length !== count) {
      this._hashNext = new Int32Array(count);
    }
  }

  triggerExplosion(positions, velocities, count, origin, strength = 6.2, radius = 3.4) {
    const ox = origin[0], oy = origin[1], oz = origin[2];
    const r2Max = radius * radius;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const dx = positions[i3] - ox;
      const dy = positions[i3 + 1] - oy;
      const dz = positions[i3 + 2] - oz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < r2Max) {
        const d = Math.sqrt(d2) + 0.04;
        const fall = 1 - d / radius;
        const imp = (strength * (0.35 + fall * fall * 1.15)) / d;
        velocities[i3] += dx * imp;
        velocities[i3 + 1] += dy * imp;
        velocities[i3 + 2] += dz * imp;
      }
    }
  }

  step(positions, velocities, targets, count, hands, time, dtRaw, options = {}) {
    this.ensureCapacity(count);
    const dt = Math.min(0.032, Math.max(0.001, dtRaw));
    const damp = Math.exp(-this.damping * dt);
    const cx = this.center[0], cy = this.center[1], cz = this.center[2];
    const shapeId = options.shapeId || 'cube';
    const isFreeCloud = shapeId === 'cloud';
    const isWaveShape = shapeId === 'wave';
    const spring = isFreeCloud ? this.shapeSpring * 0.14 : this.shapeSpring;
    const fluid = this.fluidStrength;
    const vortex = this.vortexStrength + this.vortexSurge;
    const grav = this.gravity;
    const att = this.attraction;
    const rep = this.repulsion;
    const handRadius = options.handRadius || 0.78;
    const handR2 = (handRadius * 2.0) * (handRadius * 2.0);
    const pinchGrabActive = options.pinchGrab || false;
    const beamActive = options.beamActive || false;
    const audioBeat = options.audioBeat || 0;
    const audioMid = options.audioMid || 0;
    const scale = this.cloudScale;

    this.vortexSurge = Math.max(0, this.vortexSurge - dt * 3.8);
    this.waveBoost = Math.max(0, this.waveBoost - dt * 3.2);

    // Build 3D spatial hash for real bead-to-bead soft collisions
    const sepR = this.sphereRadius * 2.05;
    const sepR2 = sepR * sepR;
    const doCollide = this.collisionEnabled && count <= 5500;
    const cellInv = 1.0 / Math.max(0.03, sepR * 1.15);

    if (doCollide) {
      this._hashHead.fill(-1);
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const ix = Math.floor(positions[i3] * cellInv);
        const iy = Math.floor(positions[i3 + 1] * cellInv);
        const iz = Math.floor(positions[i3 + 2] * cellInv);
        const h = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) & this._hashMask;
        this._hashNext[i] = this._hashHead[h];
        this._hashHead[h] = i;
      }
    }

    const h0 = hands[0];
    const h1 = hands[1];

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      let px = positions[i3];
      let py = positions[i3 + 1];
      let pz = positions[i3 + 2];
      let vx = velocities[i3];
      let vy = velocities[i3 + 1];
      let vz = velocities[i3 + 2];
      let ax = 0, ay = 0, az = 0;

      // Scaled morph target (two hands squeeze / stretch entire cloud!)
      let tx = cx + (targets[i3] - cx) * scale;
      let ty = cy + (targets[i3 + 1] - cy) * scale;
      let tz = cz + (targets[i3 + 2] - cz) * scale;
      if (isWaveShape) {
        ty += Math.sin((tx - cx) * 4.2 + time * 3.0) * Math.cos((tz - cz) * 4.2 - time * 2.2) * (0.16 + audioMid * 0.14);
      }

      // Smooth shape morphing spring (disabled when gravity pulls strongly)
      const gravMask = Math.abs(grav) > 0.25 ? 0.18 : 1.0;
      ax += (tx - px) * spring * gravMask;
      ay += (ty - py) * spring * gravMask;
      az += (tz - pz) * spring * gravMask;

      // Gravity
      ay -= grav;

      // Fluid-like divergence-free curl motion
      const sx = px * 1.35, sy = py * 1.35, sz = pz * 1.35;
      const fBoost = fluid + audioMid * 0.9;
      ax += Math.sin(sy * 1.3 + time * 0.68) * Math.cos(sz * 1.15 - time * 0.42) * fBoost;
      ay += Math.sin(sz * 1.28 - time * 0.58) * Math.cos(sx * 1.2 + time * 0.48) * fBoost;
      az += Math.sin(sx * 1.38 + time * 0.52) * Math.cos(sy * 1.25 - time * 0.61) * fBoost;

      // Audio / wave radial pulse
      const rx = px - cx, ry = py - cy, rz = pz - cz;
      const rcDist = Math.hypot(rx, ry, rz) + 1e-4;
      if (audioBeat > 0.05 || this.waveBoost > 0.05) {
        const pulse = audioBeat * 2.6 + this.waveBoost * 3.2;
        ax += (rx / rcDist) * pulse;
        ay += (ry / rcDist) * pulse;
        az += (rz / rcDist) * pulse;
      }

      // Vortex field
      if (Math.abs(vortex) > 0.02) {
        const hDist = Math.hypot(rx, rz) + 0.04;
        const rnx = rx / hDist, rnz = rz / hDist;
        const swirl = vortex * (1.25 / (0.38 + hDist));
        ax += -rnz * swirl + rnx * (0.58 - hDist) * 1.6;
        az +=  rnx * swirl + rnz * (0.58 - hDist) * 1.6;
        ay += Math.sin(time * 2.5 + hDist * 3.5) * 0.45;
      }

      // Soft bead-to-bead collision packing
      if (doCollide) {
        const ix = Math.floor(px * cellInv);
        const iy = Math.floor(py * cellInv);
        const iz = Math.floor(pz * cellInv);
        const h = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) & this._hashMask;
        let j = this._hashHead[h];
        let checked = 0;
        while (j !== -1 && checked < 5) {
          if (j !== i) {
            const j3 = j * 3;
            const bx = px - positions[j3];
            const by = py - positions[j3 + 1];
            const bz = pz - positions[j3 + 2];
            const bd2 = bx * bx + by * by + bz * bz;
            if (bd2 < sepR2 && bd2 > 1e-6) {
              const bd = Math.sqrt(bd2);
              const push = ((sepR - bd) / bd) * 58.0;
              ax += bx * push;
              ay += by * push;
              az += bz * push;
            }
            checked++;
          }
          j = this._hashNext[j];
        }
      }

      // Hand tracking & mouse interactions
      for (let hi = 0; hi < 2; hi++) {
        const h = hi === 0 ? h0 : h1;
        if (!h || !h.active) continue;
        const hx = h.pos[0], hy = h.pos[1], hz = h.pos[2];
        const dx = hx - px, dy = hy - py, dz = hz - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= handR2) continue;

        const d = Math.sqrt(d2) + 1e-4;
        const nd = Math.min(1, d / handRadius);
        const inf = (1 - nd) * (1 - nd) * (3 - 2 * (1 - nd));
        const invD = 1 / d;
        const ux = dx * invD, uy = dy * invD, uz = dz * invD;

        if (h.gesture === 'fist') {
          // Black hole event horizon pull + ribbon swirl!
          const shell = 0.14;
          const pull = (d > shell ? (d - shell) * att * 2.2 : -(shell - d) * 44.0) * inf;
          ax += ux * pull + h.vel[0] * inf * 4.0;
          ay += uy * pull + h.vel[1] * inf * 4.0;
          az += uz * pull + h.vel[2] * inf * 4.0;
          const sw = (3.8 + h.speed * 2.2) * inf;
          ax += -uz * sw;
          az +=  ux * sw;
        } else if (h.gesture === 'pinch' || (pinchGrabActive && hi === 1)) {
          // Precise cluster grab & move
          if (d < 0.42) {
            const pInf = (1 - d / 0.42);
            ax += ux * 16.0 * pInf + h.vel[0] * pInf * 9.5;
            ay += uy * 16.0 * pInf + h.vel[1] * pInf * 9.5;
            az += uz * 16.0 * pInf + h.vel[2] * pInf * 9.5;
          }
        } else if (h.gesture === 'twoFingers' || beamActive) {
          // Swirling energy beam stream along hand forward direction
          const bdx = h.dir[0], bdy = h.dir[1], bdz = h.dir[2];
          const rbx = px - hx, rby = py - hy, rbz = pz - hz;
          const along = rbx * bdx + rby * bdy + rbz * bdz;
          if (along > -0.1 && along < 3.6) {
            const tax = (hx + bdx * along) - px;
            const tay = (hy + bdy * along) - py;
            const taz = (hz + bdz * along) - pz;
            const dA = Math.hypot(tax, tay, taz) + 1e-4;
            if (dA < 0.55) {
              const bi = 1 - dA / 0.55;
              ax += (tax / dA) * 9.0 * bi + bdx * 11.5 * bi - uz * 5.0 * bi;
              ay += (tay / dA) * 9.0 * bi + bdy * 11.5 * bi;
              az += (taz / dA) * 9.0 * bi + bdz * 11.5 * bi + ux * 5.0 * bi;
            }
          }
        } else if (h.gesture === 'openPalm') {
          // Strong kinetic repel shockwave
          ax -= ux * rep * inf;
          ay -= uy * rep * inf;
          az -= uz * rep * inf;
          ax += h.vel[0] * inf * 4.8;
          ay += h.vel[1] * inf * 4.8;
          az += h.vel[2] * inf * 4.8;
        } else {
          // Gentle magnetic brush push while moving cursor / hand
          ax += (h.vel[0] * 4.6 - ux * rep * 0.22) * inf;
          ay += (h.vel[1] * 4.6 - uy * rep * 0.22) * inf;
          az += (h.vel[2] * 4.6 - uz * rep * 0.22) * inf;
        }

        // Wrist rotation amplifies swirl around hand!
        if (Math.abs(h.wristRoll || 0) > 1.8) {
          const wr = h.wristRoll * 2.4 * inf;
          ax += -uz * wr;
          az +=  ux * wr;
        }
      }

      // Symplectic Euler integration + inertia damping + max speed clamp
      vx = (vx + ax * dt) * damp;
      vy = (vy + ay * dt) * damp;
      vz = (vz + az * dt) * damp;
      const spd = Math.hypot(vx, vy, vz);
      if (spd > 7.2) {
        const k = 7.2 / spd;
        vx *= k; vy *= k; vz *= k;
      }

      px += vx * dt;
      py += vy * dt;
      pz += vz * dt;

      // Soft spherical containment & floor bounce
      const bx = px - cx, by = py - cy, bz = pz - cz;
      const bd = Math.hypot(bx, by, bz);
      if (bd > this.boundsRadius) {
        const inv = this.boundsRadius / bd;
        px = cx + bx * inv; py = cy + by * inv; pz = cz + bz * inv;
        const nx = bx / bd, ny = by / bd, nz = bz / bd;
        const out = vx * nx + vy * ny + vz * nz;
        if (out > 0) {
          vx -= nx * out * 1.35;
          vy -= ny * out * 1.35;
          vz -= nz * out * 1.35;
        }
      }
      if (py < this.floorY) {
        py = this.floorY;
        if (vy < 0) {
          vy = -vy * 0.44;
          vx *= 0.88;
          vz *= 0.88;
        }
      }

      positions[i3] = px;
      positions[i3 + 1] = py;
      positions[i3 + 2] = pz;
      velocities[i3] = vx;
      velocities[i3 + 1] = vy;
      velocities[i3 + 2] = vz;
    }
  }
}
