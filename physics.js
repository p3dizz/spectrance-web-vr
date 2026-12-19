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
    const ab = options.abilities || null;
    const sys = options.systems || null;
    const mat = options.material || null;
    const colorArr = options.colorArr || null;
    const focusPt = options.focusPoint || null;
    const cosmic = options.cosmic || null;
    const colliders = cosmic ? cosmic.getActiveColliders() : null;
    const on = (id) => (ab ? ab.isOn(id) : true);

    if (sys && (sys.frozen || (on('timeStop') && sys.timeStopped))) {
      return; // Freeze / full time stop preserves exact particle sculpture!
    }

    const effectiveDt = dt * (sys ? (on('timeSlow') ? Math.max(sys.maxSlowFactor, sys.timeScale) : 1.0) : 1.0);
    const matGrav = mat ? mat.gravityScale * 4.2 : 0;
    const matFluid = mat ? mat.fluid : fluid;
    const matDamp = Math.exp(-(mat ? mat.damping : this.damping) * effectiveDt);
    const matCohesion = mat ? mat.cohesion : 0;

    this.vortexSurge = Math.max(0, this.vortexSurge - dt * 3.8);
    this.waveBoost = Math.max(0, this.waveBoost - dt * 3.2);

    // Build 3D spatial hash for real bead-to-bead soft collisions & color mixing
    const sepR = this.sphereRadius * (mat ? mat.radiusScale : 1.0) * 2.05;
    const sepR2 = sepR * sepR;
    const doCollide = this.collisionEnabled && on('collisions') && count <= 5500;
    const doColorMix = on('colorMix') && Boolean(colorArr);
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

      // Smooth shape morphing spring (sculpt mode holds exact sculpted mass!)
      const isSculpt = sys && sys.gameMode === 'sculpt';
      const activeGrav = on('gravity') ? (grav + matGrav) : (isSculpt ? 0 : matGrav * 0.5);
      const gravMask = Math.abs(activeGrav) > 0.25 ? 0.14 : 1.0;
      const effSpring = isSculpt ? Math.max(spring, 5.2) : spring;
      if (on('shapeControl') || isSculpt) {
        ax += (tx - px) * effSpring * gravMask;
        ay += (ty - py) * effSpring * gravMask;
        az += (tz - pz) * effSpring * gravMask;
      }

      // Gravity (respects ON/OFF switch + material weight!)
      ay -= activeGrav;

      // Fluid-like divergence-free curl motion (scaled by material: Smoke > Spark > Mercury > Sand)
      const sx = px * 1.35, sy = py * 1.35, sz = pz * 1.35;
      const fBoost = (isSculpt ? 0.04 : matFluid) + audioMid * 0.9 + (sys && on('voiceReact') ? sys.micLevel * 2.8 : 0);
      ax += Math.sin(sy * 1.3 + time * 0.68) * Math.cos(sz * 1.15 - time * 0.42) * fBoost;
      ay += Math.sin(sz * 1.28 - time * 0.58) * Math.cos(sx * 1.2 + time * 0.48) * fBoost;
      az += Math.sin(sx * 1.38 + time * 0.52) * Math.cos(sy * 1.25 - time * 0.61) * fBoost;

      // Boids Flocking Behavior (cohesion toward center/flock, hand avoidance, finger lure!)
      if (sys && on('boids')) {
        const flockId = on('flockSplit') ? (sys.groupIds[i] || 0) : 0;
        const fcX = cx + (flockId === 1 ? 0.55 : -0.55) * (on('flockSplit') ? 1 : 0);
        const toFCx = fcX - px, toFCy = cy - py, toFCz = cz - pz;
        const fd = Math.hypot(toFCx, toFCy, toFCz) + 0.05;
        ax += (toFCx / fd) * 2.2 * sys.boidFlockSize;
        ay += (toFCy / fd) * 2.2 * sys.boidFlockSize;
        az += (toFCz / fd) * 2.2 * sys.boidFlockSize;
        // Follow luminous fingertip lure!
        if (on('followFinger') && h1 && h1.active) {
          const lx = h1.pos[0] - px, ly = h1.pos[1] - py, lz = h1.pos[2] - pz;
          const ld = Math.hypot(lx, ly, lz) + 0.05;
          if (ld > 0.22 && ld < 2.5) {
            ax += (lx / ld) * sys.boidSpeed * 2.8;
            ay += (ly / ld) * sys.boidSpeed * 2.8;
            az += (lz / ld) * sys.boidSpeed * 2.8;
          } else if (ld <= 0.22) {
            // Orbit around hand instead of crashing straight into it
            ax += (-lz / ld) * 5.2;
            az += (lx / ld) * 5.2;
          }
        }
      }

      // Gravity Nodes / Magnetic Beacons (orbiting multi-core physics)
      if (sys && on('gravityNodes')) {
        for (const node of sys.gravityNodes) {
          if (!node.active) continue;
          const ndx = node.pos[0] - px, ndy = node.pos[1] - py, ndz = node.pos[2] - pz;
          const nd2 = ndx * ndx + ndy * ndy + ndz * ndz + 0.06;
          const nd = Math.sqrt(nd2);
          if (nd < node.radius) {
            const isAtt = node.strength >= 0;
            if ((isAtt && on('nodeAttract')) || (!isAtt && on('nodeRepel'))) {
              const fall = 1 - nd / node.radius;
              const nf = (node.strength * fall) / nd2;
              ax += (ndx / nd) * nf - (ndz / nd) * 1.4 * fall;
              ay += (ndy / nd) * nf;
              az += (ndz / nd) * nf + (ndx / nd) * 1.4 * fall;
            }
          }
        }
      }

      // Particle Rails (Brush-Ribbon physical tracks!)
      if (sys && on('particleRail') && sys.rails.length > 0) {
        const rail = sys.rails[i % sys.rails.length];
        if (rail.points.length >= 2) {
          const rIdx = Math.floor(((i * 7 + time * 18) % rail.points.length + rail.points.length) % rail.points.length);
          const nIdx = (rIdx + 1) % rail.points.length;
          const rp = rail.points[rIdx], np = rail.points[nIdx];
          ax += (rp[0] - px) * 9.0 + (np[0] - rp[0]) * 18.0;
          ay += (rp[1] - py) * 9.0 + (np[1] - rp[1]) * 18.0;
          az += (rp[2] - pz) * 9.0 + (np[2] - rp[2]) * 18.0;
        }
      }

      // Pinch-Portals (suck into portalIn → teleport out of portalOut!)
      if (sys && on('portals') && sys.portalActive) {
        const ptx = sys.portalIn[0] - px, pty = sys.portalIn[1] - py, ptz = sys.portalIn[2] - pz;
        const ptd = Math.hypot(ptx, pty, ptz) + 1e-4;
        if (ptd < 0.14) {
          px = sys.portalOut[0] + (Math.random() - 0.5) * 0.08;
          py = sys.portalOut[1] + (Math.random() - 0.5) * 0.08;
          pz = sys.portalOut[2] + (Math.random() - 0.5) * 0.08;
          vx = (Math.random() - 0.5) * 1.2 + 0.8;
          vy = (Math.random() - 0.5) * 0.8;
          vz = (Math.random() - 0.5) * 1.2;
        } else if (ptd < 0.75) {
          const pf = (1 - ptd / 0.75) * 16.0;
          ax += (ptx / ptd) * pf;
          ay += (pty / ptd) * pf;
          az += (ptz / ptd) * pf;
        }
      }

      // Head/Pointer Focus Gaze Fallback (gently parts spheres around focus point)
      if (focusPt && on('eyeFocus') && on('focusPart')) {
        const fx = px - focusPt[0], fy = py - focusPt[1], fz = pz - focusPt[2];
        const fd = Math.hypot(fx, fy, fz) + 1e-4;
        if (fd < 0.42) {
          const fp = (1 - fd / 0.42) * 10.5;
          ax += (fx / fd) * fp;
          ay += (fy / fd) * fp;
          az += (fz / fd) * fp;
        }
      }

      // ---- 1. Supernova Compression Star ----
      if (cosmic && on('supernova') && cosmic.supernovaCharge > 0.05) {
        const sxN = cosmic.supernovaCenter[0] - px;
        const syN = cosmic.supernovaCenter[1] - py;
        const szN = cosmic.supernovaCenter[2] - pz;
        const sdN = Math.hypot(sxN, syN, szN) + 0.04;
        const sPull = cosmic.supernovaCharge * 18.0;
        ax += (sxN / sdN) * sPull + (Math.random() - 0.5) * cosmic.supernovaCharge * 2.5;
        ay += (syN / sdN) * sPull + (Math.random() - 0.5) * cosmic.supernovaCharge * 2.5;
        az += (szN / sdN) * sPull + (Math.random() - 0.5) * cosmic.supernovaCharge * 2.5;
      }

      // ---- 2. Reality Rift (crack in mid-air pouring opposite-color / opposite-gravity stream!) ----
      if (cosmic && on('realityRift') && cosmic.rifts.length > 0) {
        for (const r of cosmic.rifts) {
          const rdx = px - r.pos[0], rdy = py - r.pos[1], rdz = pz - r.pos[2];
          const rd = Math.hypot(rdx, rdy, rdz) + 1e-4;
          if (rd < 0.65) {
            const rf = (1 - rd / 0.65) * 9.5;
            ax += (rdx / rd) * rf * 0.6 + r.dir[0] * rf * 0.4;
            ay += 4.8 * (1 - rd / 0.65); // Opposite upward gravity stream!
            az += (rdz / rd) * rf * 0.6 + 1.2 * (1 - rd / 0.65);
            if (colorArr) {
              // Opposite vivid cyan/magenta tint pouring out of crack
              colorArr[i3] = colorArr[i3] * 0.8 + 0.04;
              colorArr[i3 + 1] = colorArr[i3 + 1] * 0.8 + 0.92 * 0.2;
              colorArr[i3 + 2] = Math.min(1.4, colorArr[i3 + 2] * 0.8 + 0.25);
            }
          }
        }
      }

      // ---- 3. Persistent Black Hole with Flat Fiery Accretion Disk + Lensing ----
      if (cosmic && on('blackHoleDisk') && cosmic.bhActive) {
        const bx = cosmic.bhPos[0] - px, by = cosmic.bhPos[1] - py, bz = cosmic.bhPos[2] - pz;
        const bd = Math.hypot(bx, by, bz) + 0.04;
        if (bd < 0.85) {
          // Flat fiery accretion ring pull & fast tangential orbit
          const targetR = 0.24;
          const radialPull = (bd - targetR) * 16.0;
          ax += (bx / bd) * radialPull - (bz / bd) * 7.8;
          az += (bz / bd) * radialPull + (bx / bd) * 7.8;
          ay += by * 12.0; // Flatten into accretion disk!
        } else if (bd < 2.2) {
          // Subtle gravitational lensing bend around the black hole
          const lens = 1.6 / (bd * bd + 0.25);
          ax += (bx / bd) * lens - (bz / bd) * lens * 0.4;
          ay += (by / bd) * lens;
          az += (bz / bd) * lens + (bx / bd) * lens * 0.4;
        }
      }

      // Relative vector to simulation center (used by Dimension Shift, waves, vortex)
      const rx = px - cx, ry = py - cy, rz = pz - cz;
      const rcDist = Math.hypot(rx, ry, rz) + 1e-4;

      // ---- 5. Dimension Shift (Calm Golden Mist <-> Fast Neon Storm + cross-layer ripple) ----
      if (cosmic && on('dimensionShift')) {
        if (cosmic.dimension === 0) {
          // Calm golden mist: slow gentle vertical drift
          ax *= 0.42; ay = ay * 0.42 + 0.35; az *= 0.42;
        } else {
          // Fast neon storm: extra swirl & lift
          ax += (-rz / rcDist) * 1.45;
          az += ( rx / rcDist) * 1.45;
        }
        if (cosmic.ripple.active) {
          const rxD = px - cosmic.ripple.pos[0], ryD = py - cosmic.ripple.pos[1], rzD = pz - cosmic.ripple.pos[2];
          const rDist = Math.hypot(rxD, ryD, rzD) + 1e-4;
          if (rDist < 1.8) {
            const rf = cosmic.ripple.strength * (1 - rDist / 1.8) * 4.5;
            ax += (rxD / rDist) * rf;
            ay += (ryD / rDist) * rf;
            az += (rzD / rDist) * rf;
          }
        }
      }

      // Audio / wave radial pulse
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
              const push = ((sepR - bd) / bd) * (matCohesion > 0 ? 38.0 : 58.0);
              ax += bx * push;
              ay += by * push;
              az += bz * push;
              if (matCohesion > 0.01 && bd > sepR * 0.85) {
                ax -= bx * matCohesion;
                ay -= by * matCohesion;
                az -= bz * matCohesion;
              }
              if (doColorMix) {
                const mr = (colorArr[i3] + colorArr[j3]) * 0.5;
                const mg = (colorArr[i3 + 1] + colorArr[j3 + 1]) * 0.5;
                const mb = (colorArr[i3 + 2] + colorArr[j3 + 2]) * 0.5;
                colorArr[i3] += (mr - colorArr[i3]) * 0.04;
                colorArr[i3 + 1] += (mg - colorArr[i3 + 1]) * 0.04;
                colorArr[i3 + 2] += (mb - colorArr[i3 + 2]) * 0.04;
              }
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

        if (h.gesture === 'fist' && on('attract')) {
          // Black hole event horizon pull + ribbon swirl!
          const shell = 0.14;
          const pull = (d > shell ? (d - shell) * att * 2.2 : -(shell - d) * 44.0) * inf;
          ax += ux * pull + h.vel[0] * inf * 4.0;
          ay += uy * pull + h.vel[1] * inf * 4.0;
          az += uz * pull + h.vel[2] * inf * 4.0;
          const sw = (3.8 + h.speed * 2.2) * inf;
          ax += -uz * sw;
          az +=  ux * sw;
        } else if ((h.gesture === 'pinch' || (pinchGrabActive && hi === 1)) && on('shapeControl')) {
          // Precise cluster grab & move (and Mirror Sculpt symmetry!)
          if (d < 0.42) {
            const pInf = (1 - d / 0.42);
            ax += ux * 16.0 * pInf + h.vel[0] * pInf * 9.5;
            ay += uy * 16.0 * pInf + h.vel[1] * pInf * 9.5;
            az += uz * 16.0 * pInf + h.vel[2] * pInf * 9.5;
            if (sys && sys.gameMode === 'sculpt') {
              targets[i3] += h.vel[0] * pInf * effectiveDt * 0.9;
              targets[i3 + 1] += h.vel[1] * pInf * effectiveDt * 0.9;
              targets[i3 + 2] += h.vel[2] * pInf * effectiveDt * 0.9;
            }
          }
        } else if ((h.gesture === 'twoFingers' || beamActive) && on('waves')) {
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
        } else if (h.gesture === 'openPalm' && on('repel')) {
          // Strong kinetic repel shockwave
          ax -= ux * rep * inf;
          ay -= uy * rep * inf;
          az -= uz * rep * inf;
          ax += h.vel[0] * inf * 4.8;
          ay += h.vel[1] * inf * 4.8;
          az += h.vel[2] * inf * 4.8;
        } else if (on('shapeControl') && !(sys && sys.gameMode === 'sculpt') && h.speed > 0.35) {
          // NO constant idle pull or push! Only react smoothly when hand is actually moving fast.
          ax += h.vel[0] * 3.8 * inf;
          ay += h.vel[1] * 3.8 * inf;
          az += h.vel[2] * 3.8 * inf;
        }

        // Wrist rotation amplifies swirl around hand!
        if (Math.abs(h.wristRoll || 0) > 1.8) {
          const wr = h.wristRoll * 2.4 * inf;
          ax += -uz * wr;
          az +=  ux * wr;
        }
      }

      // Symplectic Euler integration + material inertia damping + max speed clamp
      vx = (vx + ax * effectiveDt) * matDamp;
      vy = (vy + ay * effectiveDt) * matDamp;
      vz = (vz + az * effectiveDt) * matDamp;
      const spd = Math.hypot(vx, vy, vz);
      if (spd > 7.2) {
        const k = 7.2 / spd;
        vx *= k; vy *= k; vz *= k;
      }

      px += vx * effectiveDt;
      py += vy * effectiveDt;
      pz += vz * effectiveDt;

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

      // Collisions against toggleable 3D Scene Objects (Shield Sphere, Crystal, Pedestal)
      if (colliders && colliders.length > 0 && on('envCollisions')) {
        for (const c of colliders) {
          if (c.type === 'sphere') {
            const dxC = px - c.pos[0], dyC = py - c.pos[1], dzC = pz - c.pos[2];
            const dC = Math.hypot(dxC, dyC, dzC) + 1e-4;
            if (dC < c.r) {
              const nx = dxC / dC, ny = dyC / dC, nz = dzC / dC;
              px = c.pos[0] + nx * c.r; py = c.pos[1] + ny * c.r; pz = c.pos[2] + nz * c.r;
              const vn = vx * nx + vy * ny + vz * nz;
              if (vn < 0) { vx -= nx * vn * 1.4; vy -= ny * vn * 1.4; vz -= nz * vn * 1.4; }
            }
          } else if (c.type === 'disc') {
            const hd = Math.hypot(px - c.pos[0], pz - c.pos[2]);
            if (hd < c.r && py < c.pos[1] && py > c.pos[1] - 0.16 && vy < 0) {
              py = c.pos[1];
              vy = -vy * 0.35;
              vx *= 0.9; vz *= 0.9;
            }
          }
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
