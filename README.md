# Spectrance Web VR

Интерактивная VR / MR-песочница на **HTML5 + CSS3 + JavaScript ES6+ + Three.js (`InstancedMesh` `SphereGeometry`) + WebXR Hand Tracking + Web Audio API**, вдохновлённая **Spectrance** для Meta Quest 3 / Meta Quest 3S.

🌐 **Открыть в браузере / Quest Browser:** https://p3dizz.github.io/spectrance-web-vr/

## Особенности
- **Тысячи настоящих объёмных 3D-шариков** (`THREE.SphereGeometry` + `THREE.InstancedMesh`, **800–6 000**) с освещением, `UnrealBloomPass`, инерцией и мягкими коллизиями (3D spatial hash).
- **12 цветовых режимов:** `Rainbow`, `Neon`, `Galaxy`, `Plasma`, `Fire`, `Ice`, `Ocean`, `RGB`, `Gradient`, `Random`, `Monochrome`, `Reactive` + скорость смены, яркость, насыщенность и 3-цветная палитра.
- **7 объёмных форм:** `Cube`, `Sphere`, `Ring`, `Pyramid`, `Spiral`, `Wave`, `Cloud` + неоновая рамка куба.
- **Физика:** `Gravity`, `Attraction` (чёрная дыра в кулаке), `Repulsion`, `Vortex`, `Explosion`, `Fluid-like motion`, `Collision`, `Inertia`.
- **WebXR Hand Tracking & MR Passthrough:** отслеживание обеих рук (`XRHand`, 25 суставов), виртуальные радужные руки, режимы **`MR Passthrough` (`immersive-ar`)** и **`VR` (`immersive-vr`)**.
- **3D Holographic Wrist Menu:** закреплённое за левым запястьем меню (поворот левой ладони к себе в VR или кнопка `W` на ПК), 6 разделов: `COLOR`, `SHAPES`, `PHYSICS`, `EFFECTS`, `HANDS`, `SETTINGS`.
- **100% автономность:** Three.js (`0.170.0`) включён локально в `vendor/three/`, без внешних CDN и API.

## Управление на ПК
- **ЛКМ (удерж.)** — чёрная дыра (притяжение шариков)
- **ПКМ** — отталкивание
- **P** — захват группы шариков (`Pinch`)
- **B** — энергетический луч (`Two Fingers`)
- **Shift + мышь** — сжать / растянуть облако двумя руками
- **Space** — взрыв
- **W** — Wrist Menu · **M** — скрыть/показать панель
- **СКМ / колесо** — вращение и зум камеры

## Локальный запуск
```bash
python -m http.server 8765
# открыть http://localhost:8765/index.html
```
