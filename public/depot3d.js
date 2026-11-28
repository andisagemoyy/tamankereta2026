// Portal 3D Depo DAO: jalur stabling + rangkaian per pasangan KA untuk tanggal terpilih.
// Bisa diputar (drag), digeser (klik kanan / dua jari), dan di-zoom. Ketuk rangkaian untuk detail.
import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/CSS2DRenderer.js";

const COLORS = {
  sky: 0x16201e, ground: 0x2a3532, ballast: 0x46514d, sleeper: 0x5a4a3c, rail: 0xaab4b0,
  body: 0xe9ece6, band: 0x2e6b78, roof: 0x8d9894, changed: 0xd9a12a, batal: 0xbb3a2e,
  off: 0x9aa59f, select: 0xffffff, shed: 0x3a4744,
};
const CAR = { len: 2.3, gap: 0.16, w: 0.62, h: 0.78 };
const TRACK_GAP = 2.3;

function carCount(formation) {
  return String(formation || "").split("-").map((t) => t.trim()).filter(Boolean)
    .reduce((n, t) => n + Math.min(Number((t.match(/^(\d+)/) || [0, 1])[1]) || 1, 20), 0) || 1;
}

export function createDepot(container, { onSelect } = {}) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.className = "depot-labels";
  container.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.sky);
  scene.fog = new THREE.Fog(COLORS.sky, 110, 260);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
  camera.position.set(-30, 26, 38);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 12;
  controls.maxDistance = 95;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.target.set(0, 0, 0);
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.45;
  let touched = false;
  const stopAuto = () => { controls.autoRotate = false; touched = true; };
  controls.addEventListener("start", stopAuto);

  scene.add(new THREE.HemisphereLight(0xdfe9e4, 0x26302d, 1.15));
  const sun = new THREE.DirectionalLight(0xfff3dc, 1.6);
  sun.position.set(-25, 40, 18);
  scene.add(sun);

  const world = new THREE.Group();
  scene.add(world);
  let dynamic = new THREE.Group();
  world.add(dynamic);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 64), new THREE.MeshStandardMaterial({ color: COLORS.ground, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  world.add(ground);

  // Penanda arah: sisi kiri = kedatangan, sisi kanan = keberangkatan (ke GMR).
  function sign(text, x, z) {
    const el = document.createElement("div");
    el.className = "depot-sign";
    el.textContent = text;
    const o = new CSS2DObject(el);
    o.position.set(x, 0.2, z);
    return o;
  }

  let picks = [];      // { mesh, pairIndex }
  let pairs = [];
  let selected = -1;
  const carMats = [];

  function build(dayTrains) {
    world.remove(dynamic);
    dynamic.traverse((o) => { o.geometry?.dispose?.(); if (o.material && !carMats.includes(o.material)) o.material.dispose?.(); if (o.element) o.element.remove(); });
    dynamic = new THREE.Group();
    world.add(dynamic);
    picks = [];
    selected = -1;

    // Pasangkan datang → berangkat; KA tambahan berdiri sendiri.
    const byKa = new Map(dayTrains.map((t) => [t.kaNo, t]));
    const used = new Set();
    pairs = [];
    for (const t of dayTrains) {
      if (used.has(t.kaNo)) continue;
      const partner = t.pairKa ? byKa.get(t.pairKa) : null;
      const arr = t.direction === "DATANG" ? t : partner;
      const dep = t.direction === "DATANG" ? partner : t;
      used.add(t.kaNo); if (partner) used.add(partner.kaNo);
      pairs.push({ arr: arr || null, dep: dep || t });
    }

    const n = pairs.length;
    const width = (n - 1) * TRACK_GAP;
    const maxCars = Math.max(...pairs.map((p) => carCount(p.dep?.plannedFormation)), 10);
    const trackLen = maxCars * (CAR.len + CAR.gap) + 6;
    const x0 = -trackLen / 2;

    // Bed balas + rel + bantalan (instanced agar ringan).
    const bedGeo = new THREE.BoxGeometry(trackLen, 0.12, 1.25);
    const bedMat = new THREE.MeshStandardMaterial({ color: COLORS.ballast, roughness: 1 });
    const railGeo = new THREE.BoxGeometry(trackLen, 0.1, 0.07);
    const railMat = new THREE.MeshStandardMaterial({ color: COLORS.rail, metalness: 0.8, roughness: 0.35 });
    const sleepersPer = Math.floor(trackLen / 0.8);
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.06, 1.05), new THREE.MeshStandardMaterial({ color: COLORS.sleeper, roughness: 1 }), sleepersPer * n);
    const m = new THREE.Matrix4();
    let si = 0;
    for (let i = 0; i < n; i++) {
      const z = -width / 2 + i * TRACK_GAP;
      const bed = new THREE.Mesh(bedGeo, bedMat); bed.position.set(0, 0.06, z); dynamic.add(bed);
      for (const dz of [-0.36, 0.36]) { const r = new THREE.Mesh(railGeo, railMat); r.position.set(0, 0.2, z + dz); dynamic.add(r); }
      for (let k = 0; k < sleepersPer; k++) { m.makeTranslation(x0 + 0.4 + k * 0.8, 0.14, z); sleepers.setMatrixAt(si++, m); }
    }
    dynamic.add(sleepers);

    // Kanopi depo: tiang + atap rangka di atas separuh jalur.
    const shedMat = new THREE.MeshStandardMaterial({ color: COLORS.shed, metalness: 0.4, roughness: 0.6, transparent: true, opacity: 0.55 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(trackLen * 0.55, 0.08, width + 3), shedMat);
    roof.position.set(x0 + trackLen * 0.3, 4.4, 0);
    dynamic.add(roof);
    const postGeo = new THREE.BoxGeometry(0.18, 4.4, 0.18);
    const postMat = new THREE.MeshStandardMaterial({ color: COLORS.shed, metalness: 0.5, roughness: 0.5 });
    for (let k = 0; k <= 4; k++) for (const z of [-(width / 2) - 1.4, width / 2 + 1.4]) {
      const p = new THREE.Mesh(postGeo, postMat); p.position.set(x0 + 2 + k * (trackLen * 0.55 - 4) / 4 + trackLen * 0.025, 2.2, z); dynamic.add(p);
    }

    dynamic.add(sign("← arah kedatangan", x0 - 2, -width / 2 - 3.5));
    dynamic.add(sign("keberangkatan ke GMR →", -x0 + 6, -width / 2 - 3.5));

    // Rangkaian.
    const carGeo = new THREE.BoxGeometry(CAR.len, CAR.h, CAR.w);
    carGeo.translate(0, CAR.h / 2 + 0.3, 0);
    const bandGeo = new THREE.BoxGeometry(CAR.len * 0.92, 0.16, CAR.w + 0.02);
    bandGeo.translate(0, 0.3 + CAR.h * 0.62, 0);
    const roofGeo = new THREE.BoxGeometry(CAR.len * 0.96, 0.08, CAR.w * 0.9);
    roofGeo.translate(0, 0.3 + CAR.h + 0.04, 0);

    pairs.forEach((p, i) => {
      const t = p.dep;
      const z = -width / 2 + i * TRACK_GAP;
      const cars = carCount(t.plannedFormation || t.originalFormation);
      const state = t.status === "BATAL" ? "batal" : t.status === "TIDAK_JALAN" ? "off" : (t.modified || p.arr?.modified || (t.fakultatif && t.status === "JALAN")) ? "changed" : "normal";
      const bodyMat = new THREE.MeshStandardMaterial({
        color: state === "off" ? COLORS.off : state === "batal" ? COLORS.batal : COLORS.body,
        roughness: 0.45, metalness: 0.15, transparent: state === "off", opacity: state === "off" ? 0.35 : 1,
        emissive: state === "changed" ? COLORS.changed : 0x000000, emissiveIntensity: state === "changed" ? 0.35 : 0,
      });
      const bandMat = new THREE.MeshStandardMaterial({ color: state === "changed" ? COLORS.changed : COLORS.band, roughness: 0.5, transparent: state === "off", opacity: state === "off" ? 0.35 : 1 });
      const roofMat = new THREE.MeshStandardMaterial({ color: COLORS.roof, roughness: 0.7, transparent: state === "off", opacity: state === "off" ? 0.35 : 1 });
      const bodies = new THREE.InstancedMesh(carGeo, bodyMat, cars);
      const bands = new THREE.InstancedMesh(bandGeo, bandMat, cars);
      const roofs = new THREE.InstancedMesh(roofGeo, roofMat, cars);
      const totalLen = cars * (CAR.len + CAR.gap);
      const start = -totalLen / 2 + CAR.len / 2;
      for (let c = 0; c < cars; c++) {
        m.makeTranslation(start + c * (CAR.len + CAR.gap), 0, z);
        bodies.setMatrixAt(c, m); bands.setMatrixAt(c, m); roofs.setMatrixAt(c, m);
      }
      const set = new THREE.Group();
      set.add(bodies, bands, roofs);
      set.userData = { pairIndex: i, bodyMat, baseEmissive: bodyMat.emissive.getHex(), baseIntensity: bodyMat.emissiveIntensity };
      dynamic.add(set);
      picks.push({ mesh: bodies, pairIndex: i });

      const label = document.createElement("button");
      label.type = "button";
      label.className = `depot-label ${state}${state === "normal" ? " minor" : ""}`;
      label.textContent = t.kaNo;
      label.title = `${t.name}${p.arr ? ` (datang ${p.arr.kaNo} ${p.arr.name})` : ""}`;
      label.addEventListener("click", (ev) => { ev.stopPropagation(); select(i); });
      const lo = new CSS2DObject(label);
      lo.position.set(totalLen / 2 + 1.4, i % 2 ? 3.4 : 1.3, z);
      dynamic.add(lo);
      set.userData.label = label;
    });

    frame = { trackLen, width };
    fitCamera();
  }

  // Kamera awal: dari ujung keberangkatan, agak tinggi, jarak menyesuaikan lebar layar.
  let frame = { trackLen: 30, width: 40 };
  function fitCamera() {
    const aspect = camera.aspect || 1.6;
    const half = THREE.MathUtils.degToRad(camera.fov / 2);
    const needW = (frame.width / 2 + 5) / (Math.tan(half) * aspect);
    const needH = (frame.trackLen / 2 + 4) / Math.tan(half);
    const d = Math.min(Math.max(needW, needH * 0.75, 30) * 1.05, 170);
    controls.maxDistance = d * 1.6;
    const narrow = container.clientWidth < 700;
    const dir = new THREE.Vector3(0.82, narrow ? 0.75 : 0.58, 0.16).normalize();
    camera.position.copy(dir.multiplyScalar(narrow ? d * 0.8 : d * 1.15));
    controls.target.set(0, 0, 0);
    controls.update();
  }

  function select(i) {
    selected = i;
    dynamic.children.forEach((o) => {
      if (o.userData?.pairIndex === undefined) return;
      const on = o.userData.pairIndex === i;
      o.userData.bodyMat.emissive.setHex(on ? COLORS.select : o.userData.baseEmissive);
      o.userData.bodyMat.emissiveIntensity = on ? 0.25 : o.userData.baseIntensity;
      o.userData.label?.classList.toggle("is-selected", on);
    });
    stopAuto();
    onSelect?.(i >= 0 ? pairs[i] : null);
  }

  // Ketuk / klik rangkaian.
  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(picks.map((p) => p.mesh), false)[0];
    if (hit) select(picks.find((p) => p.mesh === hit.object).pairIndex);
    else select(-1);
  });

  function resize() {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!touched) fitCamera();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let running = true;
  const io = new IntersectionObserver(([e]) => { running = e.isIntersecting; if (running) loop(); });
  io.observe(container);
  function loop() {
    if (!running) return;
    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
    requestAnimationFrame(loop);
  }
  loop();

  return {
    update: build,
    select,
    resetView() { touched = false; fitCamera(); select(-1); },
  };
}

export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch { return false; }
}
