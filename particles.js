// particles.js — True GPU-Instanced 3D SphereGeometry system (THREE.InstancedMesh)
// No flat sprites! Thousands of lit, glowing, glossy 3D spheres + neon cube frame +
// Black Hole singularity + expanding 3D shockwave rings.

import * as THREE from 'three';
import { fillShapeTargets } from './shapes.js';

export class SphereParticleSystem {
  constructor(scene, colorEngine, physics, initialCount = 2600) {
    this.scene = scene;
    this.colorEngine = colorEngine;
    this.physics = physics;

    this.maxCount = 7000;
    this.count = Math.min(this.maxCount, initialCount);
    this.sphereSize = 1.0;
    this.currentShape = 'cube';
    this.showBoxFrame = true;
    this.center = [0, 1.32, 0];

    // Real 3D SphereGeometry (optimized segment count for crisp silhouette + silky Quest 3S FPS!)
    this.geometry = new THREE.SphereGeometry(0.028, 10, 7);
    // MeshStandardMaterial with high roughness-balanced sheen + emissive instanceColor boost
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.06,
      emissive: 0x000000,
      emissiveIntensity: 0.0
    });
    // Patch fragment so every sphere preserves pure vivid Spectrance neon luminance + Bloom halo!
    this.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        #ifdef USE_INSTANCING_COLOR
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vColor * 1.48, 0.56);
        #endif
        #include <dithering_fragment>
        `
      );
    };

    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, this.maxCount);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = this.count;
    this.mesh.frustumCulled = false;

    // Initialize instanceColor attribute
    const colArray = new Float32Array(this.maxCount * 3);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(colArray, 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.mesh);

    // Simulation buffers
    this.positions = new Float32Array(this.maxCount * 3);
    this.velocities = new Float32Array(this.maxCount * 3);
    this.targets = new Float32Array(this.maxCount * 3);
    this.colorCoords = new Float32Array(this.maxCount);
    this.sizeScales = new Float32Array(this.maxCount);

    for (let i = 0; i < this.maxCount; i++) {
      this.sizeScales[i] = 0.85 + Math.random() * 0.36;
    }

    // Iconic glowing cube wireframe frame matching reference storyboard (20s & 30s!)
    this.boxFrame = this._createGlowingBoxFrame();
    this.scene.add(this.boxFrame);

    // Black Hole singularity sphere (appears in fist!)
    this.blackHoleGroup = this._createBlackHoleVisual();
    this.blackHoleGroup.visible = false;
    this.scene.add(this.blackHoleGroup);

    // Pool of expanding 3D energy shockwave rings
    this.wavePool = [];
    for (let i = 0; i < 6; i++) {
      const geo = new THREE.TorusGeometry(0.5, 0.018, 10, 48);
      const mat = new THREE.MeshBasicMaterial({ color: 0x38e2ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      this.wavePool.push({ mesh: m, mat, active: false, age: 0, duration: 0.65, maxScale: 3.0 });
    }

    // Pre-allocated matrix helper for zero GC per frame
    this._matArr = this.mesh.instanceMatrix.array;
    this.setShape('cube', true);
  }

  _createGlowingBoxFrame() {
    const group = new THREE.Group();
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.12, 1.12, 1.12));
    const lineMat = new THREE.LineBasicMaterial({ color: 0x62dcff, transparent: true, opacity: 0.65 });
    const lines = new THREE.LineSegments(edges, lineMat);
    group.add(lines);

    // Corner glowing accent nodes (like the lit LED corners in the Spectrance video!)
    const nodeGeo = new THREE.SphereGeometry(0.022, 10, 8);
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const x of [-0.56, 0.56]) {
      for (const y of [-0.56, 0.56]) {
        for (const z of [-0.56, 0.56]) {
          const n = new THREE.Mesh(nodeGeo, nodeMat);
          n.position.set(x, y, z);
          group.add(n);
        }
      }
    }
    group.position.set(this.center[0], this.center[1], this.center[2]);
    return group;
  }

  _createBlackHoleVisual() {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x020205 })
    );
    const ringA = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.012, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0xffb830, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending })
    );
    const ringB = new THREE.Mesh(
      new THREE.TorusGeometry(0.165, 0.009, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0xd938ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending })
    );
    ringB.rotation.x = Math.PI * 0.45;
    group.add(core, ringA, ringB);
    group.userData = { ringA, ringB };
    return group;
  }

  setCenter(x, y, z, snap = false) {
    this.center = [x, y, z];
    this.physics.center = [x, y, z];
    this.boxFrame.position.set(x, y, z);
    this.setShape(this.currentShape, snap);
  }

  setCount(newCount) {
    this.count = Math.max(500, Math.min(this.maxCount, Math.round(newCount)));
    this.mesh.count = this.count;
    this.setShape(this.currentShape, false);
  }

  setSphereSize(scale) {
    this.sphereSize = Math.max(0.45, Math.min(2.2, scale));
    this.physics.sphereRadius = 0.028 * this.sphereSize;
  }

  setShape(shapeId, snapPositions = false) {
    this.currentShape = shapeId;
    fillShapeTargets(shapeId, this.count, this.targets, this.colorCoords, this.center);
    if (snapPositions) {
      for (let i = 0; i < this.count * 3; i++) {
        this.positions[i] = this.targets[i];
        this.velocities[i] = 0;
      }
    }
    this.boxFrame.visible = this.showBoxFrame && shapeId === 'cube';
  }

  setShowBoxFrame(show) {
    this.showBoxFrame = show;
    this.boxFrame.visible = show && this.currentShape === 'cube';
  }

  spawnEnergyWave(origin, colorHex = 0x38e2ff, maxScale = 2.8) {
    const w = this.wavePool.find(x => !x.active) || this.wavePool[0];
    w.active = true;
    w.age = 0;
    w.duration = 0.65;
    w.maxScale = maxScale;
    w.mesh.position.set(origin[0], origin[1], origin[2]);
    w.mesh.rotation.set(Math.random() * 0.4, Math.random() * 3.14, 0);
    w.mesh.scale.setScalar(0.12);
    w.mat.color.setHex(colorHex);
    w.mat.opacity = 0.9;
    w.mesh.visible = true;
  }

  explode(origin, strength = 6.2) {
    this.physics.triggerExplosion(this.positions, this.velocities, this.count, origin, strength, 3.6);
    this.spawnEnergyWave(origin, 0xff52c8, 3.6);
  }

  update(hands, time, dt, audio, abilities = null, systems = null, focusPoint = null, material = null, cosmic = null) {
    // True Time Rewind restoring historical positions, velocities & colors!
    if (systems && abilities && abilities.isOn('timeRewind') && systems.timeRewinding) {
      systems.stepRewind(this.positions, this.velocities, this.mesh.instanceColor, this.count);
    } else {
      // Physics step
      this.physics.step(
        this.positions, this.velocities, this.targets, this.count,
        hands, time, dt,
        {
          shapeId: this.currentShape,
          audioBeat: audio.beat,
          audioMid: audio.mid,
          abilities,
          systems,
          material,
          colorArr: this.mesh.instanceColor.array,
          focusPoint,
          cosmic
        }
      );

      // Update dynamic colors unless sliced or color infection owns them
      if (systems && systems.sliced) {
        const arr = this.mesh.instanceColor.array;
        const cA = systems.swarmColorA, cB = systems.swarmColorB;
        for (let i = 0; i < this.count; i++) {
          const c = systems.groupIds[i] === 1 ? cB : cA;
          arr[i * 3] = c[0]; arr[i * 3 + 1] = c[1]; arr[i * 3 + 2] = c[2];
        }
        this.mesh.instanceColor.needsUpdate = true;
      } else {
        this.colorEngine.updateColors(
          this.mesh.instanceColor,
          this.positions,
          this.velocities,
          this.colorCoords,
          this.count,
          time,
          audio
        );
      }

      // Color Infection wave propagation
      if (systems && abilities && abilities.isOn('colorInfection')) {
        const stopH = hands[0]?.active ? hands[0].pos : null;
        systems.stepInfection(this.positions, this.mesh.instanceColor, this.count, dt, stopH);
      }

      // Eye / Head Focus glow boost
      if (focusPoint && abilities && abilities.isOn('eyeFocus') && abilities.isOn('focusGlow')) {
        const arr = this.mesh.instanceColor.array;
        for (let i = 0; i < this.count; i++) {
          const d2 = (this.positions[i*3]-focusPoint[0])**2 + (this.positions[i*3+1]-focusPoint[1])**2 + (this.positions[i*3+2]-focusPoint[2])**2;
          if (d2 < 0.25) {
            const b = 1.0 + (1.0 - d2 / 0.25) * 0.65;
            arr[i*3] *= b; arr[i*3+1] *= b; arr[i*3+2] *= b;
          }
        }
        this.mesh.instanceColor.needsUpdate = true;
      }

      // Record history snapshot for genuine Time Rewind
      if (systems && abilities && abilities.isOn('timeRewind')) {
        systems.recordHistory(this.positions, this.velocities, this.mesh.instanceColor.array, this.count);
      }

      // Shape Memory auto-restore timer
      if (systems && abilities && abilities.isOn('shapeMemory') && abilities.isOn('autoRestore') && systems._restoreCountdown > 0) {
        systems._restoreCountdown -= dt;
        if (systems._restoreCountdown <= 0) {
          systems.restoreShapeMemory(this.targets, this.mesh.instanceColor, this.count);
        }
      }
    }

    // Write packed 4x4 instance matrices directly (scaled by worldScale for Giant/Ant mode!)
    const pos = this.positions;
    const mat = this._matArr;
    const wScale = (systems && (!abilities || abilities.isOn('scaleControl'))) ? systems.worldScale : 1.0;
    const szBase = this.sphereSize * (material ? material.radiusScale : 1.0) * wScale;
    const sizes = this.sizeScales;
    const beatScale = 1 + audio.beat * 0.16;
    const cx = this.center[0], cy = this.center[1], cz = this.center[2];

    for (let i = 0; i < this.count; i++) {
      const m = i * 16;
      const i3 = i * 3;
      const s = szBase * sizes[i] * beatScale;
      mat[m] = s;      mat[m + 1] = 0;  mat[m + 2] = 0;  mat[m + 3] = 0;
      mat[m + 4] = 0;  mat[m + 5] = s;  mat[m + 6] = 0;  mat[m + 7] = 0;
      mat[m + 8] = 0;  mat[m + 9] = 0;  mat[m + 10] = s; mat[m + 11] = 0;
      mat[m + 12] = cx + (pos[i3] - cx) * wScale;
      mat[m + 13] = cy + (pos[i3 + 1] - cy) * wScale;
      mat[m + 14] = cz + (pos[i3 + 2] - cz) * wScale;
      mat[m + 15] = 1;
    }
    this.mesh.instanceMatrix.needsUpdate = true;

    // Animate glowing wireframe cube frame
    this.boxFrame.visible = this.showBoxFrame && this.currentShape === 'cube';
    if (this.boxFrame.visible) {
      this.boxFrame.scale.setScalar(this.physics.cloudScale);
      const frameMat = this.boxFrame.children[0].material;
      frameMat.color.setHSL((time * 0.12) % 1, 0.85, 0.68);
    }

    // Black Hole visual synced to any active fist hand
    const fistHand = hands.find(h => h && h.active && h.gesture === 'fist');
    this.blackHoleGroup.visible = Boolean(fistHand);
    if (fistHand) {
      this.blackHoleGroup.position.set(fistHand.pos[0], fistHand.pos[1], fistHand.pos[2]);
      const { ringA, ringB } = this.blackHoleGroup.userData;
      ringA.rotation.z += dt * 4.5;
      ringA.rotation.x += dt * 2.1;
      ringB.rotation.y -= dt * 5.2;
      const pulse = 1 + Math.sin(time * 12) * 0.08;
      this.blackHoleGroup.scale.setScalar(pulse);
    }

    // Update expanding energy shockwave rings
    for (const w of this.wavePool) {
      if (!w.active) continue;
      w.age += dt;
      const t = w.age / w.duration;
      if (t >= 1) {
        w.active = false;
        w.mesh.visible = false;
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      w.mesh.scale.setScalar(0.12 + ease * w.maxScale);
      w.mat.opacity = (1 - t) * 0.85;
    }
  }
}
