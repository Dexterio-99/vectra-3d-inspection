import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PARTS } from './catalog.js';

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);

  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(4, 6, 5); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 }); key.shadow.mapSize.set(1024, 1024);
  const rim = new THREE.DirectionalLight(0xff5a2a, 1.6); rim.position.set(-5, 2, -4);
  const fill = new THREE.DirectionalLight(0x88aaff, 0.5); fill.position.set(-4, 1, 4);
  scene.add(key, rim, fill);
  const grid = new THREE.GridHelper(14, 56, 0x3a3a3e, 0x1d1d20); grid.position.y = -1.5; scene.add(grid);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.499; floor.receiveShadow = true; scene.add(floor);

  const rig = new THREE.Group(), pivot = new THREE.Group(); rig.add(pivot); scene.add(rig);
  const HOME = { yaw: 0.6, pitch: 0.25, roll: 0, px: -0.4, py: 0, dist: 6.5, explode: 0 };
  const T = { ...HOME }, S = { ...HOME };
  const parts = {}; let meshes = [], span = 1, mode = 'studio', hover = null, selected = null;
  const wireMat = new THREE.MeshBasicMaterial({ color: 0xff6a3d, wireframe: true, transparent: true, opacity: 0.55 });
  const xrayMat = new THREE.MeshStandardMaterial({ color: 0xff6a3d, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
  const ray = new THREE.Raycaster(), box = new THREE.Box3(), v3 = new THREE.Vector3();
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _rx = new THREE.Vector3(), _ry = new THREE.Vector3(), _rz = new THREE.Vector3(), _inv = new THREE.Matrix4();

  function applyMode() {
    for (const m of meshes) {
      const id = m.userData.partId, keep = mode === 'studio' || id === selected || id === hover;
      m.material = keep ? m.userData.orig : mode === 'blueprint' ? wireMat : xrayMat;
    }
  }

  async function loadModel(url) {
    const gltf = await new GLTFLoader().loadAsync(url), m = gltf.scene;
    pivot.clear(); for (const k in parts) delete parts[k]; meshes = [];
    box.setFromObject(m); const c = box.getCenter(new THREE.Vector3()); span = Math.max(...box.getSize(v3).toArray());
    let root = m; while (root.children.length === 1 && !root.children[0].isMesh) root = root.children[0];
    for (const o of root.children) {
      const id = o.name || o.uuid; box.setFromObject(o);
      const dir = box.getCenter(new THREE.Vector3()).sub(c);
      const vec = PARTS[id] ? new THREE.Vector3(...PARTS[id].explosionVector) : dir.lengthSq() > 1e-6 ? dir.normalize() : new THREE.Vector3(0, 1, 0);
      parts[id] = { obj: o, base: o.position.clone(), vec, off: new THREE.Vector3() };
      o.traverse(n => { if (n.isMesh) { n.material = n.material.clone(); Object.assign(n.userData, { partId: id, orig: n.material }); n.castShadow = true; meshes.push(n); } });
    }
    const holder = new THREE.Group(); holder.add(m); m.position.sub(c); holder.scale.setScalar(2.6 / span);
    pivot.add(holder); applyMode(); return Object.keys(parts);
  }

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function update(dt) {
    const k = 1 - Math.exp(-dt * 10), ke = 1 - Math.exp(-dt * 6);
    for (const key of ['yaw', 'pitch', 'roll', 'px', 'py', 'dist']) S[key] += (T[key] - S[key]) * k;
    S.explode += (T.explode - S.explode) * ke;
    pivot.rotation.set(S.pitch, S.yaw, S.roll, 'YXZ'); rig.position.set(S.px, S.py, 0);
    camera.position.set(0, 0.4, S.dist); camera.lookAt(0, 0, 0);
    for (const id in parts) { const p = parts[id]; p.obj.position.copy(p.base).addScaledVector(p.vec, S.explode * 0.7 * span).add(p.off); }
    const t = performance.now() / 1000;
    for (const m of meshes) {
      const e = m.userData.orig; if (!e.emissive) continue; const id = m.userData.partId;
      e.emissive.setHex(0xff4d1f); e.emissiveIntensity = id === hover ? 0.55 : id === selected ? 0.18 + 0.1 * Math.sin(t * 3) : 0;
    }
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    renderer.render(scene, camera);
  }

  return {
    loadModel, update,
    rotate: (dy, dp) => { T.yaw += dy; T.pitch = clamp(T.pitch + dp, -1.4, 1.4); },
    roll: d => { T.roll += d; },
    pan: (dx, dy) => { T.px = clamp(T.px + dx * T.dist * 0.15, -3, 3); T.py = clamp(T.py + dy * T.dist * 0.15, -2, 2); },
    setDist: d => { T.dist = clamp(d, 1.8, 10); }, getDist: () => T.dist,
    setExplode: e => { T.explode = clamp(e, 0, 1); }, getExplode: () => T.explode,
    setMode: m => { mode = m; applyMode(); },
    setHover: id => { if (id !== hover) { hover = id; applyMode(); } },
    setSelected: id => { selected = id; applyMode(); },
    getOff: id => parts[id]?.off.clone(),
    moveOff: (id, off0, dx, dy, dz) => {
      const p = parts[id]; if (!p) return;
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * S.dist;
      camera.matrixWorld.extractBasis(_rx, _ry, _rz);                       // camera right, up, toward-viewer
      _a.set(0, 0, 0).addScaledVector(_rx, dx * half * camera.aspect).addScaledVector(_ry, dy * half).addScaledVector(_rz, dz);
      _inv.copy(p.obj.parent.matrixWorld).invert();
      _b.set(0, 0, 0).applyMatrix4(_inv); _a.applyMatrix4(_inv).sub(_b);    // world delta -> part's local space
      p.off.copy(off0).add(_a);
      if (p.off.length() > span * 1.2) p.off.setLength(span * 1.2);
    },
    reset: () => { Object.assign(T, HOME); for (const id in parts) parts[id].off.set(0, 0, 0); },
    pick: ({ x, y }) => {
      ray.setFromCamera({ x, y }, camera); const hit = ray.intersectObjects(meshes, false)[0];
      return hit ? hit.object.userData.partId : null;
    },
    partScreen: id => {
      if (!parts[id]) return null; box.setFromObject(parts[id].obj).getCenter(v3).project(camera);
      return { x: (v3.x * 0.5 + 0.5) * canvas.clientWidth, y: (-v3.y * 0.5 + 0.5) * canvas.clientHeight };
    },
  };
}