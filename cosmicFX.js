// cosmicFX.js — 5 Epic Cosmic / Living-Matter Abilities + Toggleable 3D Scene Objects
// 1. Supernova Birth  (two palms compress trembling dark star -> huge shockwave + slow sparks)
// 2. Reality Rift     (knife-swipe glowing air crack pouring opposite-color particles & gravity)
// 3. Black Hole Disk  (hold pinch -> glossy black sphere + flat fiery accretion ring + lensing)
// 4. Quantum Web      (lightning filaments between nearby particles / storm cloud on palm close)
// 5. Dimension Shift  (snap toggles Golden Mist <-> Neon Storm with cross-layer ripples)
// + Toggleable 3D Interactive Objects (Shield Sphere, Crystal Prism, Portal Ring, Pedestal)

import * as THREE from 'three';

export class CosmicFXSystem {
  constructor(scene) {
    this.scene = scene;

    // 1. Supernova state
    this.supernovaCharge = 0; // 0..1 while compressing palms together
    this.supernovaActive = false;
    this.supernovaCenter = [0, 1.32, 0];
    this.supernovaCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x05020a, transparent: true, opacity: 0.92 })
    );
    const snHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.015, 10, 40),
      new THREE.MeshBasicMaterial({ color: 0xffb830, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending })
    );
    this.supernovaCore.add(snHalo);
    this.supernovaCore.visible = false;
    this.scene.add(this.supernovaCore);

    // 2. Reality Rift (Glowing floating crack in mid-air)
    this.rifts = [];
    this.riftGroup = new THREE.Group();
    this.scene.add(this.riftGroup);

    // 3. Persistent Black Hole with Flat Fiery Accretion Disk
    this.bhActive = false;
    this.bhPos = [0, 1.32, 0];
    this.bhHoldTimer = 0;
    this.bhGroup = new THREE.Group();
    const bhCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x010102 })
    );
    const bhDisk = new THREE.Mesh(
      new THREE.RingGeometry(0.135, 0.36, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff7b18, side: THREE.DoubleSide, transparent: true, opacity: 0.88,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    bhDisk.rotation.x = Math.PI * 0.48;
    const bhInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.135, 0.014, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0xffe694, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending })
    );
    bhInner.rotation.x = Math.PI * 0.48;
    this.bhGroup.add(bhCore, bhDisk, bhInner);
    this.bhGroup.userData = { bhDisk, bhInner };
    this.bhGroup.visible = false;
    this.scene.add(this.bhGroup);

    // 4. Quantum Web (dynamic lightning filaments between close particles)
    this.maxLinks = 260;
    this.webPos = new Float32Array(this.maxLinks * 6);
    this.webCol = new Float32Array(this.maxLinks * 6);
    const webGeo = new THREE.BufferGeometry();
    webGeo.setAttribute('position', new THREE.BufferAttribute(this.webPos, 3));
    webGeo.setAttribute('color', new THREE.BufferAttribute(this.webCol, 3));
    this.webLines = new THREE.LineSegments(
      webGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending })
    );
    this.webLines.frustumCulled = false;
    this.webLines.visible = false;
    this.scene.add(this.webLines);
    this.webSurge = 0; // Boosted when palms approach!

    // 5. Dimension Shift (0 = Calm Golden Mist, 1 = Fast Neon Storm)
    this.dimension = 1; // Starts in vibrant Neon mode
    this.ripple = { active: false, pos: [0, 1.32, 0], strength: 0 };

    // 6. Toggleable 3D Scene Objects (particles physically bounce around them!)
    this.objectStates = {
      shieldSphere: false,
      crystal: false,
      portalRing: false,
      pedestal: false
    };
    this.objects = this._buildObjects();
  }

  _buildObjects() {
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x00d8ff, transparent: true, opacity: 0.22, wireframe: true })
    );
    shield.position.set(0.65, 1.32, 0);
    shield.visible = false;
    this.scene.add(shield);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({ color: 0xd040ff, emissive: 0x5512a0, emissiveIntensity: 0.5, roughness: 0.15, metalness: 0.65 })
    );
    crystal.position.set(-0.65, 1.35, 0);
    crystal.visible = false;
    this.scene.add(crystal);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.035, 14, 42),
      new THREE.MeshStandardMaterial({ color: 0x22ff99, emissive: 0x00aa66, emissiveIntensity: 0.45, roughness: 0.2 })
    );
    ring.position.set(0, 1.75, -0.35);
    ring.visible = false;
    this.scene.add(ring);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.78, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: 0x2a3250, emissive: 0x102850, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.5 })
    );
    pedestal.position.set(0, 0.72, 0);
    pedestal.visible = false;
    this.scene.add(pedestal);

    return { shieldSphere: shield, crystal, portalRing: ring, pedestal };
  }

  toggleObject(key) {
    if (!(key in this.objectStates)) return false;
    this.objectStates[key] = !this.objectStates[key];
    this.objects[key].visible = this.objectStates[key];
    return this.objectStates[key];
  }

  clearObjects() {
    for (const k of Object.keys(this.objectStates)) {
      this.objectStates[k] = false;
      this.objects[k].visible = false;
    }
  }

  // ---- Reality Rift ----
  spawnRift(pos, dir = [0, 1, 0]) {
    const linePts = [
      new THREE.Vector3(-0.08, -0.45, 0),
      new THREE.Vector3(0.06, -0.18, 0.02),
      new THREE.Vector3(-0.04, 0.08, -0.02),
      new THREE.Vector3(0.07, 0.32, 0.02),
      new THREE.Vector3(-0.02, 0.52, 0)
    ];
    const geo = new THREE.BufferGeometry().setFromPoints(linePts);
    const mat = new THREE.LineBasicMaterial({ color: 0x00ffff, linewidth: 2 });
    const glowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.14, 1.05),
      new THREE.MeshBasicMaterial({ color: 0xff28e0, transparent: true, opacity: 0.65, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const group = new THREE.Group();
    group.add(new THREE.Line(geo, mat), glowMesh);
    group.position.set(pos[0], pos[1], pos[2]);
    group.rotation.z = (Math.random() - 0.5) * 0.9;
    this.riftGroup.add(group);
    this.rifts.push({ pos: [...pos], dir: [...dir], life: 12.0, group });
    if (this.rifts.length > 3) {
      const old = this.rifts.shift();
      this.riftGroup.remove(old.group);
    }
  }

  clearRifts() {
    for (const r of this.rifts) this.riftGroup.remove(r.group);
    this.rifts.length = 0;
  }

  // ---- Persistent Black Hole Toggle ----
  toggleBlackHole(pos) {
    this.bhActive = !this.bhActive;
    if (this.bhActive && pos) this.bhPos = [...pos];
    this.bhGroup.visible = this.bhActive;
    return this.bhActive;
  }

  // ---- Dimension Shift ----
  shiftDimension(handPos) {
    this.dimension = this.dimension === 0 ? 1 : 0;
    if (handPos) {
      this.ripple = { active: true, pos: [...handPos], strength: 1.4 };
    }
    return this.dimension;
  }

  // ---- Supernova ----
  triggerSupernovaBurst(pos) {
    this.supernovaCharge = 0;
    this.supernovaActive = false;
    this.supernovaCore.visible = false;
    if (pos) this.supernovaCenter = [...pos];
  }

  update(positions, colorArr, count, hands, abilities, time, dt) {
    // 1. Update Supernova Star trembling core
    if (abilities.isOn('supernova') && this.supernovaCharge > 0.05) {
      this.supernovaCore.visible = true;
      const shake = this.supernovaCharge * 0.025;
      this.supernovaCore.position.set(
        this.supernovaCenter[0] + (Math.random() - 0.5) * shake,
        this.supernovaCenter[1] + (Math.random() - 0.5) * shake,
        this.supernovaCenter[2] + (Math.random() - 0.5) * shake
      );
      const s = 0.4 + this.supernovaCharge * 1.1;
      this.supernovaCore.scale.setScalar(s);
      this.supernovaCore.children[0].rotation.z += dt * (4 + this.supernovaCharge * 14);
    } else {
      this.supernovaCore.visible = false;
    }

    // 2. Update Reality Rifts lifetime & shimmer
    this.riftGroup.visible = abilities.isOn('realityRift');
    for (let i = this.rifts.length - 1; i >= 0; i--) {
      const r = this.rifts[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.riftGroup.remove(r.group);
        this.rifts.splice(i, 1);
      } else {
        r.group.scale.x = 0.85 + Math.sin(time * 9 + i) * 0.25;
      }
    }

    // 3. Update Persistent Black Hole Accretion Disk
    const bhOn = abilities.isOn('blackHoleDisk') && this.bhActive;
    this.bhGroup.visible = bhOn;
    if (bhOn) {
      this.bhGroup.position.set(this.bhPos[0], this.bhPos[1], this.bhPos[2]);
      this.bhGroup.userData.bhDisk.rotation.z += dt * 3.8;
      this.bhGroup.userData.bhInner.rotation.z -= dt * 5.2;
    }

    // 4. Update Quantum Web lightning filaments
    const webOn = abilities.isOn('quantumWeb');
    this.webLines.visible = webOn;
    if (webOn) {
      this.webSurge = Math.max(0, this.webSurge - dt * 1.5);
      const maxDist = 0.26 + this.webSurge * 0.22;
      const maxD2 = maxDist * maxDist;
      const step = Math.max(1, Math.floor(count / 180));
      let idx = 0;
      const isGold = abilities.isOn('dimensionShift') && this.dimension === 0;
      for (let i = 0; i < count && idx < this.maxLinks; i += step) {
        const ax = positions[i * 3], ay = positions[i * 3 + 1], az = positions[i * 3 + 2];
        for (let j = i + step; j < count && idx < this.maxLinks; j += step * 2) {
          const bx = positions[j * 3], by = positions[j * 3 + 1], bz = positions[j * 3 + 2];
          const d2 = (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2;
          if (d2 < maxD2) {
            const p = idx * 6;
            this.webPos[p] = ax; this.webPos[p + 1] = ay; this.webPos[p + 2] = az;
            this.webPos[p + 3] = bx; this.webPos[p + 4] = by; this.webPos[p + 5] = bz;
            if (isGold) {
              this.webCol[p] = 1.0; this.webCol[p + 1] = 0.85; this.webCol[p + 2] = 0.35;
              this.webCol[p + 3] = 1.0; this.webCol[p + 4] = 0.55; this.webCol[p + 5] = 0.15;
            } else {
              this.webCol[p] = 0.25; this.webCol[p + 1] = 0.92; this.webCol[p + 2] = 1.0;
              this.webCol[p + 3] = 0.85; this.webCol[p + 4] = 0.28; this.webCol[p + 5] = 1.0;
            }
            idx++;
          }
        }
      }
      // Clear unused segment vertices
      for (let k = idx * 6; k < this.maxLinks * 6; k++) this.webPos[k] = 0;
      this.webLines.geometry.attributes.position.needsUpdate = true;
      this.webLines.geometry.attributes.color.needsUpdate = true;
      this.webLines.geometry.setDrawRange(0, idx * 2);
    }

    // 5. Cross-layer ripple decay
    if (this.ripple.active) {
      this.ripple.strength = Math.max(0, this.ripple.strength - dt * 2.2);
      if (this.ripple.strength <= 0.01) this.ripple.active = false;
    }

    // 6. Animate 3D Scene Objects
    if (this.objectStates.crystal) {
      this.objects.crystal.rotation.y += dt * 0.9;
      this.objects.crystal.rotation.x += dt * 0.45;
    }
    if (this.objectStates.portalRing) {
      this.objects.portalRing.rotation.z += dt * 0.7;
    }
  }

  // Returns list of active collider primitives for physics.js
  getActiveColliders() {
    const cols = [];
    if (this.objectStates.shieldSphere) cols.push({ type: 'sphere', pos: [this.objects.shieldSphere.position.x, this.objects.shieldSphere.position.y, this.objects.shieldSphere.position.z], r: 0.34 });
    if (this.objectStates.crystal) cols.push({ type: 'sphere', pos: [this.objects.crystal.position.x, this.objects.crystal.position.y, this.objects.crystal.position.z], r: 0.28 });
    if (this.objectStates.pedestal) cols.push({ type: 'disc', pos: [this.objects.pedestal.position.x, this.objects.pedestal.position.y + 0.08, this.objects.pedestal.position.z], r: 0.72 });
    return cols;
  }
}
