// handTracking.js — WebXR Hand Input + Virtual Iridescent 3D Hands + Desktop Simulator
// Recognizes: openPalm, fist, indexPoint, twoFingers, snap, pinch, wristRotate,
//             twoHands squeeze/stretch, converge/diverge, fastSwipe.

import * as THREE from 'three';

const HAND_JOINTS = [
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
  'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
  'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
  'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip'
];

export class HandTrackingSystem {
  constructor(scene, camera, renderer) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.enabled = true;
    this.sensitivity = 1.0;
    this.showVirtualHands = true;

    this.hands = [this._createHandState(true), this._createHandState(false)];
    this.virtualHands = [this._buildVirtualHand(true), this._buildVirtualHand(false)];
    this.virtualHands.forEach(v => this.scene.add(v.group));

    // Two-hand gesture metrics
    this.twoHandsActive = false;
    this.palmDistance = 0.8;
    this.prevPalmDistance = 0.8;
    this.squeezeScale = 1.0;
    this.baseTwoHandDist = 0.72;
    this.wristMenuToggleEvent = false;
    this.fastSwipeEvents = [];
    this.snapEvents = [];
    this.divergeEvent = null;

    this._palmUpHold = 0;
    this._wristCooldown = 0;
    this._snapCooldown = [0, 0];
    this._divergeCooldown = 0;
    this._tmpVec = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    // Desktop pointer state
    this.pointer = { active: false, x: 0, y: 0, lmb: false, rmb: false, shift: false, keyGesture: null, depthOffset: 0 };
  }

  _createHandState(isLeft) {
    return {
      isLeft,
      active: false,
      isXR: false,
      pos: [isLeft ? -0.35 : 0.35, 1.32, 0],
      rawPos: [isLeft ? -0.35 : 0.35, 1.32, 0],
      vel: [0, 0, 0],
      speed: 0,
      dir: [0, 0, -1],
      palmNormal: [0, 1, 0],
      wristPos: [isLeft ? -0.35 : 0.35, 1.25, 0.08],
      wristQuat: new THREE.Quaternion(),
      prevWristQuat: new THREE.Quaternion(),
      wristRoll: 0,
      indexTip: [isLeft ? -0.35 : 0.35, 1.38, -0.08],
      curl: 0.45,
      indexCurl: 0.45,
      middleCurl: 0.45,
      ringCurl: 0.45,
      pinkyCurl: 0.45,
      pinch: 0,
      midPinch: 0,
      prevMidPinch: 0,
      gesture: 'idle',
      wasFist: false,
      joints: new Map()
    };
  }

  _buildVirtualHand(isLeft) {
    const group = new THREE.Group();
    const jointMeshes = [];
    const jGeo = new THREE.SphereGeometry(0.011, 10, 8);
    for (let i = 0; i < 25; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setHSL(((i / 25) + (isLeft ? 0.5 : 0)) % 1, 0.95, 0.62),
        transparent: true,
        opacity: 0.92
      });
      const m = new THREE.Mesh(jGeo, mat);
      m.visible = false;
      group.add(m);
      jointMeshes.push(m);
    }
    // Glowing palm aura ring
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.055, 0.005, 8, 28),
      new THREE.MeshBasicMaterial({ color: isLeft ? 0x00e5ff : 0xff3ee0, transparent: true, opacity: 0.78 })
    );
    ring.visible = false;
    group.add(ring);

    // Rainbow wrist bracelet icon on left hand (matches screenshot 20s, 30s, 50s!)
    let bracelet = null;
    if (isLeft) {
      bracelet = new THREE.Mesh(
        new THREE.TorusGeometry(0.036, 0.006, 10, 24),
        new THREE.MeshBasicMaterial({ color: 0xff62d8 })
      );
      bracelet.visible = false;
      group.add(bracelet);
    }

    // Energy beam line for Two Fingers gesture
    const beamGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -2.8)]);
    const beamLine = new THREE.Line(beamGeo, new THREE.LineBasicMaterial({ color: 0x38f2ff, transparent: true, opacity: 0.9 }));
    beamLine.visible = false;
    group.add(beamLine);

    return { group, jointMeshes, ring, bracelet, beamLine };
  }

  bindDesktopEvents(domElement) {
    domElement.addEventListener('pointermove', (e) => {
      const rect = domElement.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.pointer.active = true;
    });
    domElement.addEventListener('pointerdown', (e) => {
      this.pointer.active = true;
      if (e.button === 0) this.pointer.lmb = true;
      if (e.button === 2) this.pointer.rmb = true;
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 0) this.pointer.lmb = false;
      if (e.button === 2) this.pointer.rmb = false;
    });
    domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Shift') this.pointer.shift = true;
      if (e.key === 'b' || e.key === 'B') this.pointer.keyGesture = 'twoFingers';
      if (e.key === 'p' || e.key === 'P') this.pointer.keyGesture = 'pinch';
      if (e.key === 'f' || e.key === 'F') this.pointer.keyGesture = 'indexPoint';
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'Shift') this.pointer.shift = false;
      if (['b','B','p','P','f','F'].includes(e.key)) this.pointer.keyGesture = null;
    });
  }

  update(frame, refSpace, center, time, dtRaw) {
    const dt = Math.min(0.04, Math.max(0.001, dtRaw));
    this.wristMenuToggleEvent = false;
    this.fastSwipeEvents.length = 0;
    this.snapEvents.length = 0;
    this.divergeEvent = null;
    this._wristCooldown = Math.max(0, this._wristCooldown - dt);
    this._divergeCooldown = Math.max(0, this._divergeCooldown - dt);
    this._snapCooldown[0] = Math.max(0, this._snapCooldown[0] - dt);
    this._snapCooldown[1] = Math.max(0, this._snapCooldown[1] - dt);

    if (!this.enabled) {
      this.hands[0].active = false;
      this.hands[1].active = false;
      this.virtualHands.forEach(v => v.group.visible = false);
      return;
    }

    const session = this.renderer.xr.getSession();
    if (session && frame && refSpace) {
      this._updateXR(session, frame, refSpace, dt);
    } else {
      this._updateDesktop(center, dt);
    }

    this._evaluateTwoHandGestures(dt);
    this._updateVirtualVisuals(time);
  }

  _updateXR(session, frame, refSpace, dt) {
    this.hands[0].active = false;
    this.hands[1].active = false;
    const sm = 1 - Math.exp(-18 * dt);

    for (const src of session.inputSources) {
      const idx = src.handedness === 'left' ? 0 : 1;
      const h = this.hands[idx];
      h.wasFist = h.gesture === 'fist';
      h.isXR = true;
      h.joints.clear();

      if (src.hand) {
        const wristPose = frame.getJointPose(src.hand.get('wrist'), refSpace);
        const midMeta = frame.getJointPose(src.hand.get('middle-finger-metacarpal'), refSpace) || wristPose;
        if (!midMeta || !wristPose) continue;

        h.active = true;
        const p = midMeta.transform.position;
        this._smoothPose(h, p.x, p.y, p.z, dt, sm);

        const wp = wristPose.transform.position;
        const wq = wristPose.transform.orientation;
        h.wristPos = [wp.x, wp.y, wp.z];
        h.prevWristQuat.copy(h.wristQuat);
        h.wristQuat.set(wq.x, wq.y, wq.z, wq.w);

        // Estimate wrist roll angular velocity
        const qDelta = h.wristQuat.clone().multiply(h.prevWristQuat.clone().invert());
        const rollAngle = 2 * Math.acos(Math.min(1, Math.abs(qDelta.w)));
        const rollRate = Math.min(12, rollAngle / dt);
        h.wristRoll = h.wristRoll * 0.8 + rollRate * 0.2;

        // Forward direction + palm normal
        this._tmpDir.set(0, 0, -1).applyQuaternion(h.wristQuat);
        h.dir = [this._tmpDir.x, this._tmpDir.y, this._tmpDir.z];
        this._tmpDir.set(0, h.isLeft ? 1 : -1, 0).applyQuaternion(h.wristQuat);
        h.palmNormal = [this._tmpDir.x, this._tmpDir.y, this._tmpDir.z];

        // Collect all 25 joints for virtual iridescent hand rendering
        for (const jn of HAND_JOINTS) {
          const jt = src.hand.get(jn);
          const jp = jt && frame.getJointPose(jt, refSpace);
          if (jp) h.joints.set(jn, [jp.transform.position.x, jp.transform.position.y, jp.transform.position.z]);
        }

        // Compute per-finger curls
        const tipDist = (name) => {
          const jp = h.joints.get(name);
          if (!jp) return 0.08;
          return Math.hypot(jp[0] - p.x, jp[1] - p.y, jp[2] - p.z);
        };
        const toCurl = (d) => Math.max(0, Math.min(1, (0.105 - d) / 0.06));
        h.indexCurl = toCurl(tipDist('index-finger-tip'));
        h.middleCurl = toCurl(tipDist('middle-finger-tip'));
        h.ringCurl = toCurl(tipDist('ring-finger-tip'));
        h.pinkyCurl = toCurl(tipDist('pinky-finger-tip'));
        h.curl = (h.indexCurl + h.middleCurl + h.ringCurl + h.pinkyCurl) * 0.25;

        const thumb = h.joints.get('thumb-tip') || [p.x, p.y, p.z];
        const idxTip = h.joints.get('index-finger-tip') || [p.x, p.y, p.z];
        const midTip = h.joints.get('middle-finger-tip') || [p.x, p.y, p.z];
        h.indexTip = idxTip;

        const pinD = Math.hypot(idxTip[0] - thumb[0], idxTip[1] - thumb[1], idxTip[2] - thumb[2]);
        h.prevMidPinch = h.midPinch;
        const mPinD = Math.hypot(midTip[0] - thumb[0], midTip[1] - thumb[1], midTip[2] - thumb[2]);
        h.pinch = Math.max(0, Math.min(1, (0.062 - pinD) / 0.042));
        h.midPinch = Math.max(0, Math.min(1, (0.065 - mPinD) / 0.042));

        this._classifyGesture(h, idx);
      } else if (src.gripSpace) {
        const gp = frame.getPose(src.gripSpace, refSpace);
        if (!gp) continue;
        h.active = true;
        const p = gp.transform.position;
        const q = gp.transform.orientation;
        this._smoothPose(h, p.x, p.y, p.z, dt, sm);
        h.wristPos = [p.x, p.y, p.z];
        h.wristQuat.set(q.x, q.y, q.z, q.w);
        this._tmpDir.set(0, 0, -1).applyQuaternion(h.wristQuat);
        h.dir = [this._tmpDir.x, this._tmpDir.y, this._tmpDir.z];
        h.indexTip = [p.x + h.dir[0] * 0.1, p.y + h.dir[1] * 0.1, p.z + h.dir[2] * 0.1];

        const tr = src.gamepad?.buttons[0]?.value || 0;
        const gr = src.gamepad?.buttons[1]?.value || 0;
        h.gesture = gr > 0.55 ? 'fist' : (tr > 0.55 ? 'openPalm' : 'idle');
        h.curl = gr > 0.55 ? 0.92 : (tr > 0.55 ? 0.05 : 0.45);
        h.pinch = tr;
      }
    }

    // Left palm facing camera toggles Wrist Menu automatically!
    const left = this.hands[0];
    if (left.active && left.joints.size > 0 && this._wristCooldown <= 0) {
      const toCam = this._tmpVec.copy(this.camera.position).sub(new THREE.Vector3(...left.pos)).normalize();
      const dot = toCam.x * left.palmNormal[0] + toCam.y * left.palmNormal[1] + toCam.z * left.palmNormal[2];
      if (dot > 0.60 && left.speed < 0.5) {
        this._palmUpHold += dt;
        if (this._palmUpHold >= 0.48) {
          this.wristMenuToggleEvent = true;
          this._palmUpHold = 0;
          this._wristCooldown = 1.0;
        }
      } else {
        this._palmUpHold = Math.max(0, this._palmUpHold - dt * 2.0);
      }
    }
  }

  _classifyGesture(h, idx) {
    const sens = this.sensitivity;
    const indexUp = h.indexCurl < 0.32;
    const middleUp = h.middleCurl < 0.32;
    const ringDown = h.ringCurl > 0.56;
    const pinkyDown = h.pinkyCurl > 0.56;

    // Detect Finger Snap (rapid drop from middle+thumb contact)
    if (h.prevMidPinch > 0.72 && h.midPinch < 0.28 && this._snapCooldown[idx] <= 0) {
      this._snapCooldown[idx] = 0.6;
      this.snapEvents.push([h.pos[0], h.pos[1], h.pos[2]]);
    }

    if (h.pinch > 0.78 / sens) h.gesture = 'pinch';
    else if (indexUp && middleUp && ringDown && pinkyDown) h.gesture = 'twoFingers';
    else if (indexUp && !middleUp && ringDown && pinkyDown) h.gesture = 'indexPoint';
    // Strict fist check: ALL 4 fingers tightly curled so relaxed hands NEVER pull spheres constantly!
    else if (h.curl >= (0.78 / sens) && h.indexCurl > 0.68 && h.middleCurl > 0.68 && h.ringCurl > 0.68 && h.pinkyCurl > 0.68) h.gesture = 'fist';
    else if (h.curl <= 0.24 * sens) h.gesture = 'openPalm';
    else h.gesture = 'idle';

    // Fast swipe emits energy wave
    if (h.speed > 1.75 / sens) {
      this.fastSwipeEvents.push([h.pos[0], h.pos[1], h.pos[2]]);
    }
  }

  _updateDesktop(center, dt) {
    const r = this.hands[1];
    const l = this.hands[0];
    r.isXR = false; l.isXR = false;
    r.wasFist = r.gesture === 'fist';

    if (!this.pointer.active) {
      r.active = false; l.active = false;
      return;
    }

    // Intersect mouse ray with camera-facing plane through center
    this.camera.getWorldDirection(this._tmpDir);
    this._plane.setFromNormalAndCoplanarPoint(this._tmpDir, new THREE.Vector3(center[0], center[1], center[2]));
    this._ndc.set(this.pointer.x, this.pointer.y);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this._raycaster.ray.intersectPlane(this._plane, hit)) return;

    r.active = true;
    const sm = 1 - Math.exp(-18 * dt);
    this._smoothPose(r, hit.x, hit.y, hit.z, dt, sm);
    r.dir = [this._tmpDir.x, this._tmpDir.y, this._tmpDir.z];
    r.indexTip = [r.pos[0], r.pos[1], r.pos[2]];

    if (this.pointer.lmb) r.gesture = 'fist';
    else if (this.pointer.rmb) r.gesture = 'openPalm';
    else if (this.pointer.keyGesture) r.gesture = this.pointer.keyGesture;
    else r.gesture = 'idle';

    // Mirror left hand during Shift-drag for testing two-hand squeeze/stretch!
    if (this.pointer.shift) {
      l.active = true;
      l.pos = [center[0] * 2 - r.pos[0], r.pos[1], center[2] * 2 - r.pos[2]];
      l.vel = [-r.vel[0], r.vel[1], -r.vel[2]];
      l.speed = r.speed;
      l.gesture = r.gesture;
      l.dir = [...r.dir];
    } else {
      l.active = false;
    }
  }

  _smoothPose(h, x, y, z, dt, sm) {
    const ivx = (x - h.rawPos[0]) / dt;
    const ivy = (y - h.rawPos[1]) / dt;
    const ivz = (z - h.rawPos[2]) / dt;
    h.rawPos[0] = x; h.rawPos[1] = y; h.rawPos[2] = z;
    h.pos[0] += (x - h.pos[0]) * sm;
    h.pos[1] += (y - h.pos[1]) * sm;
    h.pos[2] += (z - h.pos[2]) * sm;
    h.vel[0] += (Math.max(-10, Math.min(10, ivx)) - h.vel[0]) * sm;
    h.vel[1] += (Math.max(-10, Math.min(10, ivy)) - h.vel[1]) * sm;
    h.vel[2] += (Math.max(-10, Math.min(10, ivz)) - h.vel[2]) * sm;
    h.speed = Math.hypot(h.vel[0], h.vel[1], h.vel[2]);
  }

  _evaluateTwoHandGestures(dt) {
    const l = this.hands[0], r = this.hands[1];
    this.twoHandsActive = l.active && r.active;
    if (!this.twoHandsActive) {
      this.squeezeScale += (1.0 - this.squeezeScale) * (1 - Math.exp(-3.0 * dt));
      return;
    }
    const d = Math.hypot(l.pos[0] - r.pos[0], l.pos[1] - r.pos[1], l.pos[2] - r.pos[2]);
    const dv = (d - this.prevPalmDistance) / dt;
    this.prevPalmDistance = this.palmDistance;
    this.palmDistance = d;

    // Two hands squeeze & stretch the 3D sphere cloud smoothly
    if (l.gesture === 'fist' || l.gesture === 'openPalm' || r.gesture === 'fist' || r.gesture === 'openPalm') {
      const targetScale = Math.max(0.45, Math.min(1.9, d / this.baseTwoHandDist));
      this.squeezeScale += (targetScale - this.squeezeScale) * (1 - Math.exp(-6.0 * dt));
    }
    // Diverge rapidly → energy wave explosion!
    if (dv > 1.35 && this._divergeCooldown <= 0) {
      this._divergeCooldown = 0.85;
      this.divergeEvent = [
        (l.pos[0] + r.pos[0]) * 0.5,
        (l.pos[1] + r.pos[1]) * 0.5,
        (l.pos[2] + r.pos[2]) * 0.5
      ];
    }
  }

  _updateVirtualVisuals(time) {
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i];
      const vh = this.virtualHands[i];
      vh.group.visible = this.showVirtualHands && h.active;
      if (!vh.group.visible) continue;

      // Render 25 tracked WebXR hand joints with rainbow iridescence!
      let ji = 0;
      for (const jName of HAND_JOINTS) {
        const m = vh.jointMeshes[ji++];
        const pos = h.joints.get(jName);
        if (pos) {
          m.visible = true;
          m.position.set(pos[0], pos[1], pos[2]);
          m.material.color.setHSL(((time * 0.35 + ji / 25) % 1), 0.95, 0.62);
        } else {
          m.visible = false;
        }
      }

      // Glowing force ring on palm
      vh.ring.visible = h.gesture !== 'fist';
      vh.ring.position.set(h.pos[0], h.pos[1], h.pos[2]);
      const colHex = h.gesture === 'openPalm' ? 0xff7722 : (h.gesture === 'pinch' ? 0xffe44d : (h.isLeft ? 0x00e5ff : 0xff40e8));
      vh.ring.material.color.setHex(colHex);
      vh.ring.scale.setScalar(h.gesture === 'openPalm' ? 1.45 + Math.sin(time * 10) * 0.12 : 0.95);
      vh.ring.lookAt(this.camera.position);

      // Left wrist glowing rainbow menu bracelet (matches screenshot!)
      if (vh.bracelet) {
        vh.bracelet.visible = h.isXR;
        vh.bracelet.position.set(h.wristPos[0], h.wristPos[1], h.wristPos[2]);
        vh.bracelet.quaternion.copy(h.wristQuat);
        vh.bracelet.material.color.setHSL((time * 0.25) % 1, 0.95, 0.65);
      }

      // Swirling beam line when holding Two Fingers
      vh.beamLine.visible = h.gesture === 'twoFingers';
      if (vh.beamLine.visible) {
        const pts = vh.beamLine.geometry.attributes.position.array;
        pts[0] = h.pos[0]; pts[1] = h.pos[1]; pts[2] = h.pos[2];
        pts[3] = h.pos[0] + h.dir[0] * 3.0;
        pts[4] = h.pos[1] + h.dir[1] * 3.0;
        pts[5] = h.pos[2] + h.dir[2] * 3.0;
        vh.beamLine.geometry.attributes.position.needsUpdate = true;
      }
    }
  }
}
