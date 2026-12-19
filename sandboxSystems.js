// sandboxSystems.js — Materials, Time Rewind, Game Modes, Rails, Gravity Nodes,
// Mirror Plane, Color Infection, Shape Memory, Portals, Slice Swarms, Boids & Mic.

import * as THREE from 'three';

export const MATERIALS = {
  spark:   { id: 'spark',   label: 'Искра',  mass: 0.45, damping: 1.6, gravityScale: 0.0, cohesion: 0.0,  fluid: 1.25, radiusScale: 0.72, glowBoost: 1.85 },
  mercury: { id: 'mercury', label: 'Ртуть',  mass: 2.20, damping: 2.8, gravityScale: 1.1, cohesion: 2.6,  fluid: 0.18, radiusScale: 1.16, glowBoost: 1.12 },
  smoke:   { id: 'smoke',   label: 'Дым',    mass: 0.35, damping: 3.4, gravityScale: -0.18, cohesion: 0.0, fluid: 2.15, radiusScale: 1.24, glowBoost: 0.85 },
  sand:    { id: 'sand',    label: 'Песок',  mass: 1.50, damping: 1.9, gravityScale: 1.4, cohesion: 0.35, fluid: 0.08, radiusScale: 0.86, glowBoost: 1.00 }
};

export const GAME_MODES = [
  { id: 'sandbox',     label: 'Свободная песочница' },
  { id: 'sculpt',      label: 'Лепка (Sculpt)' },
  { id: 'silhouette',  label: 'Повтори силуэт' },
  { id: 'destruction', label: 'Разрушение' }
];

export const SILHOUETTES = ['heart', 'spiral', 'star', 'planet'];

export class SandboxSystems {
  constructor(scene, maxCount = 7000) {
    this.scene = scene;
    this.maxCount = maxCount;

    // Core states
    this.gameMode = 'sandbox';
    this.materialId = 'spark';
    this.frozen = false;
    this.timeRewinding = false;
    this.timeStopped = false;
    this.timeScale = 1.0;
    this.maxSlowFactor = 0.08;
    this.worldScale = 1.0; // Ant (>1) / Giant (<1)

    // Real Time Rewind Ring Buffer (stores positions, velocities, colors!)
    this.historyMaxFrames = 90; // ~3-4.5s at 20-30Hz snapshot rate
    this.history = [];
    this._historyTick = 0;

    // Sculpt Undo/Redo & Saved Sculptures
    this.sculptUndoStack = [];
    this.sculptRedoStack = [];

    // Shape Memory snapshot
    this.memoryPos = null;
    this.memoryCol = null;
    this.memoryDelaySec = 3.5;
    this._restoreCountdown = -1;

    // Swarm Slice (2 independent groups)
    this.sliced = false;
    this.groupIds = new Uint8Array(maxCount); // 0 = swarm A, 1 = swarm B
    this.swarmColorA = [1.0, 0.22, 0.52];
    this.swarmColorB = [0.06, 0.88, 1.0];

    // Portal Pair (Pinch-Portal)
    this.portalActive = false;
    this.portalIn = [-0.55, 1.32, 0.0];
    this.portalOut = [0.55, 1.32, 0.0];
    this.portalMeshes = this._buildPortalVisuals();

    // Gravity Nodes / Magnetic Beacons
    this.gravityNodes = []; // { pos:[x,y,z], strength: +/-14, radius: 1.5, active:true, mesh }
    this.nodeGroup = new THREE.Group();
    this.scene.add(this.nodeGroup);

    // Particle Rails (Brush-Ribbon)
    this.rails = []; // { points:[[x,y,z],...], closed:bool, colorHex, line }
    this.railGroup = new THREE.Group();
    this.scene.add(this.railGroup);
    this._activeRail = null;

    // Mirror Sculpt Plane
    this.mirrorX = 0;
    this.mirrorAngleY = 0;
    this.mirrorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({ color: 0x38e2ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })
    );
    const mEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.9, 1.9)),
      new THREE.LineBasicMaterial({ color: 0x62f0ff, transparent: true, opacity: 0.55 })
    );
    this.mirrorMesh.add(mEdge);
    this.mirrorMesh.position.set(0, 1.32, 0);
    this.mirrorMesh.visible = false;
    this.scene.add(this.mirrorMesh);

    // Color Infection state
    this.infected = new Float32Array(maxCount); // 0..1 infection level
    this.infectSpeed = 0.85;
    this.infectRadius = 0.16;
    this.infectColor = [0.15, 1.0, 0.42];
    this.infectSourceColor = [1.0, 0.16, 0.35];

    // Boids state
    this.boidSpeed = 1.65;
    this.boidFlockSize = 1.0;

    // Game Mode: Repeat Silhouette
    this.silhouetteIdx = 0;
    this.silhouetteTimer = 0;
    this.silhouetteAccuracy = 0;
    this.silhouettePoints = [];
    this.silhouetteMesh = this._buildSilhouetteMesh();
    this.silhouetteMesh.visible = false;
    this.scene.add(this.silhouetteMesh);

    // Microphone & Clap detection
    this.micLevel = 0;
    this.micAnalyser = null;
    this._micBuf = new Uint8Array(64);
    this._micPrev = 0;
    this.clapDetected = false;
  }

  _buildPortalVisuals() {
    const mk = (hex) => {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.016, 12, 36),
        new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.9 })
      );
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    return { inMesh: mk(0x9b4dff), outMesh: mk(0x00e5ff) };
  }

  _buildSilhouetteMesh() {
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.025, transparent: true, opacity: 0.45 });
    return new THREE.Points(new THREE.BufferGeometry(), mat);
  }

  buildSilhouetteShape(kind = 'heart', center = [0, 1.32, 0]) {
    const pts = [];
    const n = 220;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      let x = 0, y = 0, z = 0;
      if (kind === 'heart') {
        const s = 0.036;
        x = 16 * Math.pow(Math.sin(t), 3) * s;
        y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s + 0.06;
      } else if (kind === 'star') {
        const r = (i % 2 === 0) ? 0.62 : 0.28;
        x = Math.cos(t) * r; y = Math.sin(t) * r;
      } else if (kind === 'spiral') {
        const a = t * 2.5, r = 0.08 + (i / n) * 0.56;
        x = Math.cos(a) * r; y = Math.sin(a) * r;
      } else { // planet with ring
        if (i < 130) {
          const a = (i / 130) * Math.PI * 2;
          x = Math.cos(a) * 0.34; y = Math.sin(a) * 0.34;
        } else {
          const a = ((i - 130) / 90) * Math.PI * 2;
          x = Math.cos(a) * 0.68; y = Math.sin(a) * 0.14; z = Math.sin(a) * 0.24;
        }
      }
      pts.push([center[0] + x, center[1] + y, center[2] + z]);
    }
    this.silhouettePoints = pts;
    const arr = new Float32Array(pts.length * 3);
    pts.forEach((p, i) => { arr[i * 3] = p[0]; arr[i * 3 + 1] = p[1]; arr[i * 3 + 2] = p[2]; });
    this.silhouetteMesh.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.silhouetteMesh.geometry = g;
    this.silhouetteTimer = 0;
  }

  evaluateSilhouetteAccuracy(positions, count) {
    if (!this.silhouettePoints.length) return 0;
    let matched = 0;
    const step = Math.max(1, Math.floor(count / 400));
    for (const sp of this.silhouettePoints) {
      let ok = false;
      for (let i = 0; i < count; i += step) {
        const dx = positions[i * 3] - sp[0], dy = positions[i * 3 + 1] - sp[1], dz = positions[i * 3 + 2] - sp[2];
        if (dx * dx + dy * dy + dz * dz < 0.032) { ok = true; break; }
      }
      if (ok) matched++;
    }
    this.silhouetteAccuracy = Math.round((matched / this.silhouettePoints.length) * 100);
    return this.silhouetteAccuracy;
  }

  buildDestructionTower(positions, velocities, targets, count, center = [0, 0.08, 0]) {
    const layers = 14, cols = 6;
    for (let i = 0; i < count; i++) {
      const towerIdx = i % 3;
      const ox = (towerIdx - 1) * 0.72;
      const ly = Math.floor(i / (cols * 3)) % layers;
      const cl = i % cols;
      const ang = (cl / cols) * Math.PI * 2;
      const r = 0.14 + (i % 7) * 0.012;
      const i3 = i * 3;
      targets[i3] = positions[i3] = center[0] + ox + Math.cos(ang) * r;
      targets[i3 + 1] = positions[i3 + 1] = center[1] + ly * 0.085 + 0.05;
      targets[i3 + 2] = positions[i3 + 2] = center[2] + Math.sin(ang) * r;
      velocities[i3] = velocities[i3 + 1] = velocities[i3 + 2] = 0;
    }
  }

  // ---- Time Rewind History ----
  recordHistory(positions, velocities, colorArr, count) {
    if (this.timeRewinding || this.frozen || this.timeStopped) return;
    this._historyTick++;
    if (this._historyTick % 2 !== 0) return;
    this.history.push({
      count,
      pos: positions.slice(0, count * 3),
      vel: velocities.slice(0, count * 3),
      col: colorArr.slice(0, count * 3)
    });
    if (this.history.length > this.historyMaxFrames) this.history.shift();
  }

  stepRewind(positions, velocities, colorAttr, count) {
    if (!this.history.length) {
      this.timeRewinding = false;
      return false;
    }
    const snap = this.history.pop();
    const len = Math.min(count * 3, snap.pos.length);
    for (let i = 0; i < len; i++) {
      positions[i] = snap.pos[i];
      velocities[i] = -snap.vel[i] * 0.5;
      colorAttr.array[i] = snap.col[i];
    }
    colorAttr.needsUpdate = true;
    return true;
  }

  // ---- Shape Memory & Sculpt Undo/Redo ----
  saveSculptUndo(positions, targets, count) {
    this.sculptUndoStack.push({ pos: positions.slice(0, count * 3), tgt: targets.slice(0, count * 3) });
    if (this.sculptUndoStack.length > 15) this.sculptUndoStack.shift();
    this.sculptRedoStack.length = 0;
  }

  undoSculpt(positions, targets, velocities, count) {
    if (!this.sculptUndoStack.length) return false;
    this.sculptRedoStack.push({ pos: positions.slice(0, count * 3), tgt: targets.slice(0, count * 3) });
    const s = this.sculptUndoStack.pop();
    const len = Math.min(count * 3, s.pos.length);
    positions.set(s.pos.subarray(0, len));
    targets.set(s.tgt.subarray(0, len));
    velocities.fill(0, 0, len);
    return true;
  }

  redoSculpt(positions, targets, velocities, count) {
    if (!this.sculptRedoStack.length) return false;
    this.sculptUndoStack.push({ pos: positions.slice(0, count * 3), tgt: targets.slice(0, count * 3) });
    const s = this.sculptRedoStack.pop();
    const len = Math.min(count * 3, s.pos.length);
    positions.set(s.pos.subarray(0, len));
    targets.set(s.tgt.subarray(0, len));
    velocities.fill(0, 0, len);
    return true;
  }

  saveShapeMemory(positions, colorArr, count) {
    this.memoryPos = positions.slice(0, count * 3);
    this.memoryCol = colorArr.slice(0, count * 3);
  }

  scheduleAutoRestore() {
    if (this.memoryPos) this._restoreCountdown = this.memoryDelaySec;
  }

  restoreShapeMemory(targets, colorAttr, count) {
    if (!this.memoryPos) return false;
    const len = Math.min(count * 3, this.memoryPos.length);
    targets.set(this.memoryPos.subarray(0, len));
    if (this.memoryCol) {
      colorAttr.array.set(this.memoryCol.subarray(0, len));
      colorAttr.needsUpdate = true;
    }
    this._restoreCountdown = -1;
    return true;
  }

  saveSculptureToStorage(positions, targets, count) {
    try {
      const sample = Math.min(count, 2600);
      const data = { count: sample, pos: Array.from(positions.subarray(0, sample * 3)), tgt: Array.from(targets.subarray(0, sample * 3)) };
      localStorage.setItem('spectrance_saved_sculpture', JSON.stringify(data));
      return true;
    } catch { return false; }
  }

  loadSculptureFromStorage(positions, targets, velocities, count) {
    try {
      const raw = localStorage.getItem('spectrance_saved_sculpture');
      if (!raw) return false;
      const d = JSON.parse(raw);
      const len = Math.min(count * 3, d.pos.length);
      for (let i = 0; i < len; i++) {
        positions[i] = d.pos[i];
        targets[i] = d.tgt[i];
        velocities[i] = 0;
      }
      return true;
    } catch { return false; }
  }

  // ---- Swarm Slice ----
  sliceSwarm(positions, count, planePoint, planeNormal) {
    this.sliced = true;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const side = (positions[i3] - planePoint[0]) * planeNormal[0]
        + (positions[i3 + 1] - planePoint[1]) * planeNormal[1]
        + (positions[i3 + 2] - planePoint[2]) * planeNormal[2];
      this.groupIds[i] = side >= 0 ? 1 : 0;
    }
  }

  // ---- Gravity Nodes ----
  addGravityNode(pos, attract = true, strength = 14, radius = 1.6) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 16, 12),
      new THREE.MeshBasicMaterial({ color: attract ? 0x00e5ff : 0xff5a22 })
    );
    m.position.set(pos[0], pos[1], pos[2]);
    this.nodeGroup.add(m);
    const node = { pos: [...pos], strength: attract ? Math.abs(strength) : -Math.abs(strength), radius, active: true, mesh: m };
    this.gravityNodes.push(node);
    if (this.gravityNodes.length > 6) {
      const old = this.gravityNodes.shift();
      this.nodeGroup.remove(old.mesh);
    }
    return node;
  }

  clearGravityNodes() {
    for (const n of this.gravityNodes) this.nodeGroup.remove(n.mesh);
    this.gravityNodes.length = 0;
  }

  // ---- Particle Rails (Air Brush Ribbon) ----
  beginRailPoint(pt, colorHex = 0x38f2ff) {
    if (!this._activeRail) {
      const geo = new THREE.BufferGeometry();
      const mat = new THREE.LineBasicMaterial({ color: colorHex });
      const line = new THREE.Line(geo, mat);
      this.railGroup.add(line);
      this._activeRail = { points: [], closed: false, colorHex, line };
      this.rails.push(this._activeRail);
    }
    const pts = this._activeRail.points;
    if (!pts.length || Math.hypot(pt[0] - pts[pts.length - 1][0], pt[1] - pts[pts.length - 1][1], pt[2] - pts[pts.length - 1][2]) > 0.06) {
      pts.push([...pt]);
      if (pts.length > 80) pts.shift();
      const arr = new Float32Array(pts.length * 3);
      pts.forEach((p, i) => { arr[i * 3] = p[0]; arr[i * 3 + 1] = p[1]; arr[i * 3 + 2] = p[2]; });
      this._activeRail.line.geometry.dispose();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      this._activeRail.line.geometry = g;
    }
  }

  endRail() {
    if (this._activeRail && this._activeRail.points.length > 8) {
      const first = this._activeRail.points[0];
      const last = this._activeRail.points[this._activeRail.points.length - 1];
      if (Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) < 0.35) {
        this._activeRail.closed = true;
      }
    }
    this._activeRail = null;
  }

  clearRails() {
    for (const r of this.rails) {
      r.line.geometry.dispose();
      this.railGroup.remove(r.line);
    }
    this.rails.length = 0;
    this._activeRail = null;
  }

  // ---- Color Infection ----
  seedInfection(positions, count, origin) {
    for (let i = 0; i < count; i++) {
      const d = Math.hypot(positions[i * 3] - origin[0], positions[i * 3 + 1] - origin[1], positions[i * 3 + 2] - origin[2]);
      if (d < 0.28) this.infected[i] = 1.0;
    }
  }

  stepInfection(positions, colorAttr, count, dt, stopHandPos) {
    const rad2 = this.infectRadius * this.infectRadius;
    const arr = colorAttr.array;
    const sr = this.infectColor[0], sg = this.infectColor[1], sb = this.infectColor[2];
    const step = Math.max(1, Math.floor(count / 700));
    for (let i = 0; i < count; i++) {
      if (this.infected[i] < 0.9) continue;
      if (stopHandPos) {
        const hd = Math.hypot(positions[i * 3] - stopHandPos[0], positions[i * 3 + 1] - stopHandPos[1], positions[i * 3 + 2] - stopHandPos[2]);
        if (hd < 0.25) { this.infected[i] = 0; continue; }
      }
      for (let j = (i % step); j < count; j += step) {
        if (this.infected[j] >= 1) continue;
        const dx = positions[i * 3] - positions[j * 3];
        const dy = positions[i * 3 + 1] - positions[j * 3 + 1];
        const dz = positions[i * 3 + 2] - positions[j * 3 + 2];
        if (dx * dx + dy * dy + dz * dz < rad2) {
          this.infected[j] = Math.min(1, this.infected[j] + dt * this.infectSpeed * 3.0);
        }
      }
    }
    let dirty = false;
    for (let i = 0; i < count; i++) {
      const f = this.infected[i];
      if (f > 0.01) {
        const i3 = i * 3;
        arr[i3] = arr[i3] + (sr - arr[i3]) * f * 0.45;
        arr[i3 + 1] = arr[i3 + 1] + (sg - arr[i3 + 1]) * f * 0.45;
        arr[i3 + 2] = arr[i3 + 2] + (sb - arr[i3 + 2]) * f * 0.45;
        dirty = true;
      }
    }
    if (dirty) colorAttr.needsUpdate = true;
  }

  // ---- Mic & Clap ----
  enableMic() {
    if (this.micAnalyser || !navigator.mediaDevices?.getUserMedia) return;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      const src = ctx.createMediaStreamSource(stream);
      this.micAnalyser = ctx.createAnalyser();
      this.micAnalyser.fftSize = 128;
      src.connect(this.micAnalyser);
    }).catch(() => {});
  }

  updateMic() {
    this.clapDetected = false;
    if (!this.micAnalyser) { this.micLevel = 0; return; }
    this.micAnalyser.getByteFrequencyData(this._micBuf);
    let sum = 0;
    for (let i = 0; i < this._micBuf.length; i++) sum += this._micBuf[i];
    const lvl = (sum / this._micBuf.length) / 255;
    if (lvl - this._micPrev > 0.24 && lvl > 0.35) this.clapDetected = true;
    this._micPrev = lvl;
    this.micLevel = lvl;
  }

  syncVisuals(abilities, time) {
    const portalsOn = abilities.isOn('portals') && this.portalActive;
    this.portalMeshes.inMesh.visible = portalsOn;
    this.portalMeshes.outMesh.visible = portalsOn;
    if (portalsOn) {
      this.portalMeshes.inMesh.position.set(...this.portalIn);
      this.portalMeshes.outMesh.position.set(...this.portalOut);
      this.portalMeshes.inMesh.rotation.z = time * 2.2;
      this.portalMeshes.outMesh.rotation.z = -time * 2.2;
    }

    const nodesOn = abilities.isOn('gravityNodes');
    this.nodeGroup.visible = nodesOn;

    const railsOn = abilities.isOn('particleRail');
    this.railGroup.visible = railsOn;

    this.mirrorMesh.visible = abilities.isOn('mirrorPlane');
    if (this.mirrorMesh.visible) {
      this.mirrorMesh.position.x = this.mirrorX;
      this.mirrorMesh.rotation.y = this.mirrorAngleY;
    }

    this.silhouetteMesh.visible = this.gameMode === 'silhouette';
  }
}
