// 고급 3D 장면 3종(표지 심볼, 보안 금고, 마무리 5→1). 각 mount는 { play(step), reset(), destroy() }.
import * as THREE from './three.module.js';
import { RoomEnvironment } from './jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from './jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from './jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './jsm/postprocessing/OutputPass.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (p) => 1 - Math.pow(1 - clamp(p), 3);
const easeIn = (p) => Math.pow(clamp(p), 3);
const easeInOut = (p) => (p = clamp(p), p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const springIn = (p) => (p <= 0 ? 0 : p >= 2 ? 1 : 1 - Math.exp(-5 * p) * Math.cos(7 * p)); // 살짝 넘쳤다 돌아오는 스케일
const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const BLUE = 0x3182f6;

const glossyBlue = (color = BLUE) => new THREE.MeshPhysicalMaterial({
  color, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.6, sheenColor: 0x9cc6ff, sheenRoughness: 0.4,
});

// 공통 무대: 렌더러·환경광·패럴랙스·rAF·저사양 자동 강등
function stage(el, { fov = 35, z = 8, bg = null, bloom = null, onDegrade }) {
  el.classList.add('w3d');
  let dpr = Math.min(2, devicePixelRatio);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: bg === null });
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  if (bg === null) renderer.setClearColor(0, 0);
  el.append(renderer.domElement);

  const scene = new THREE.Scene();
  if (bg !== null) scene.background = new THREE.Color(bg);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
  camera.position.set(0, 0, z);

  let composer, bloomPass;
  if (bloom) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(512, 512), bloom.strength, bloom.radius, bloom.threshold);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }
  function resize() {
    const W = el.clientWidth || 640, H = el.clientHeight || 640;
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    if (composer) { composer.setPixelRatio(dpr); composer.setSize(W, H); }
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(el);

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  const onMove = (e) => { mouse.x = (e.clientX / innerWidth) * 2 - 1; mouse.y = (e.clientY / innerHeight) * 2 - 1; };
  addEventListener('pointermove', onMove);

  const S = { scene, camera, renderer, mouse, e: 0, frame: null, frameMs: 0, degraded: false };
  let id = 0, t0 = 0, last = 0, acc = 0, n = -30; // 처음 30프레임(셰이더 컴파일)은 측정에서 뺀다
  const slide = el.closest('.slide');
  const tick = (now) => {
    if (slide && !slide.classList.contains('active')) { id = 0; return; }
    if (last && ++n > 0) {
      acc += now - last;
      if (n === 90) {
        S.frameMs = acc / n;
        if (!S.degraded && S.frameMs > 25) { // 저사양: DPR 1, 블룸 끔, 장면별 강등
          S.degraded = true; dpr = 1; resize();
          if (bloomPass) bloomPass.enabled = false;
          onDegrade?.();
        }
        acc = 0; n = 0;
      }
    }
    last = now;
    mouse.sx = lerp(mouse.sx, mouse.x, 0.06);
    mouse.sy = lerp(mouse.sy, mouse.y, 0.06);
    S.frame(S.e = Math.max(0, (now - t0) / 1000));
    composer ? composer.render() : renderer.render(scene, camera);
    id = requestAnimationFrame(tick);
  };
  S.running = () => id !== 0;
  S.start = () => { cancelAnimationFrame(id); t0 = performance.now(); last = 0; S.e = 0; id = requestAnimationFrame(tick); };
  S.stop = () => { cancelAnimationFrame(id); id = 0; };
  S.renderOnce = (e) => { S.frame(S.e = e); composer ? composer.render() : renderer.render(scene, camera); };
  S.dispose = () => {
    S.stop(); ro.disconnect(); removeEventListener('pointermove', onMove);
    scene.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => { m.map?.dispose(); m.dispose(); }); });
    env.dispose(); pmrem.dispose(); composer?.dispose(); renderer.dispose(); el.replaceChildren();
  };
  return S;
}

// 접지 그림자: 블러된 방사형 텍스처 한 장
function contactShadow(w, d, opacity) {
  const cv = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,27,55,0.6)'); g.addColorStop(0.5, 'rgba(0,27,55,0.22)'); g.addColorStop(1, 'rgba(0,27,55,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, opacity }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

// step 시각 관리: (경과 시간, t1)만으로 장면을 그려 앞뒤 이동에도 상태가 꼬이지 않게 한다
function steps(S, auto = Infinity) {
  const st = { t1: Infinity };
  st.play = (step) => {
    if (!S.running()) { S.start(); st.t1 = auto; }
    if (step <= 0) st.t1 = S.e + auto;
    else if (st.t1 > S.e) st.t1 = S.e;
    if (reduced()) { S.stop(); st.t1 = step >= 1 || auto < Infinity ? -99 : Infinity; S.renderOnce(99); }
  };
  st.reset = () => { S.stop(); st.t1 = Infinity; S.renderOnce(0); };
  return st;
}

// 1. 표지: 파란 서류철 + 체크 배지 + 궤도를 도는 유리 시트 → play(1)에서 서류철로 빨려 들어감
export function mountHero3D(el) {
  const glassCards = [];
  const S = stage(el, { fov: 32, z: 10, onDegrade: () => glassCards.forEach((m) => { m.transmission = 0; m.transparent = true; m.opacity = 0.9; m.needsUpdate = true; }) });
  const { scene, mouse } = S;
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-3, 5, 6); scene.add(key);
  const rim = new THREE.PointLight(0x6aa8ff, 30, 12); rim.position.set(2.5, 2, -3); scene.add(rim);

  const root = new THREE.Group(); scene.add(root);
  const folder = new THREE.Group(); root.add(folder);
  const back = new THREE.Mesh(new RoundedBoxGeometry(2.6, 1.9, 0.16, 4, 0.12), glossyBlue(0x1b5fd1));
  back.position.z = -0.14;
  const tab = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.4, 0.16, 4, 0.1), glossyBlue(0x1b5fd1));
  tab.position.set(-0.75, 1.0, -0.14);
  const paper = new THREE.Mesh(new RoundedBoxGeometry(2.3, 1.6, 0.04, 2, 0.05), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.35, clearcoat: 0.6 }));
  paper.position.set(0, 0.22, -0.02);
  const frontPivot = new THREE.Group(); frontPivot.position.set(0, -0.95, 0.1); frontPivot.rotation.x = 0.2;
  const front = new THREE.Mesh(new RoundedBoxGeometry(2.6, 1.5, 0.16, 4, 0.12), glossyBlue(0x3182f6));
  front.position.y = 0.75; frontPivot.add(front);
  folder.add(back, tab, paper, frontPivot);

  const badge = new THREE.Group(); badge.position.set(1.05, 1.0, 0.55); root.add(badge);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 64), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.15, clearcoat: 1 }));
  disc.rotation.x = Math.PI / 2;
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.22, 0.0, 0), new THREE.Vector3(-0.06, -0.15, 0), new THREE.Vector3(0.24, 0.17, 0)], false, 'centripetal', 0.1);
  const check = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.065, 12), glossyBlue());
  check.position.z = 0.1;
  badge.add(disc, check);

  // 유리 시트: 엑셀 격자 텍스처
  const cv = Object.assign(document.createElement('canvas'), { width: 128, height: 90 });
  const c = cv.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, 128, 90);
  c.fillStyle = '#cfe2ff'; c.fillRect(0, 0, 128, 16);
  c.strokeStyle = '#d7dee8'; c.lineWidth = 2;
  for (let y = 30; y < 90; y += 14) { c.beginPath(); c.moveTo(0, y); c.lineTo(128, y); c.stroke(); }
  for (let x = 32; x < 128; x += 32) { c.beginPath(); c.moveTo(x, 16); c.lineTo(x, 90); c.stroke(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const cards = [];
  const CARD_N = 7;
  for (let i = 0; i < CARD_N; i++) {
    const m = new THREE.MeshPhysicalMaterial({ color: 0xf4f8ff, map: tex, transmission: 0.25, thickness: 0.3, roughness: 0.2, ior: 1.4, clearcoat: 1, sheen: 0.4, sheenColor: 0xbcd8ff });
    glassCards.push(m);
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.64, 0.03, 2, 0.04), m);
    root.add(mesh); cards.push(mesh);
  }
  const shadow = contactShadow(4.6, 1.8, 0.5); shadow.position.y = -1.75; scene.add(shadow);

  const st = steps(S);
  const slot = new THREE.Vector3(0, 0.5, 0);
  S.frame = ((e) => {
    const t1 = st.t1, u = e - t1;
    // 첫 등장: 스프링 스케일 + 회전
    const sIn = springIn(e / 1.1);
    root.scale.setScalar(sIn);
    root.rotation.y = -0.35 + (1 - easeOut(e / 1.6)) * -1.3 + mouse.sx * 0.35;
    root.rotation.x = 0.1 + mouse.sy * 0.15 + Math.sin(e * 0.7) * 0.03;
    const bob = Math.sin(e * 1.2) * 0.08;
    root.position.y = 0.1 + bob;
    shadow.material.opacity = 0.5 * sIn * (1 - bob * 1.5);
    badge.position.y = 1.0 + Math.sin(e * 1.6 + 1) * 0.06;
    badge.rotation.y = Math.sin(e * 0.9) * 0.25;
    // 서류가 다 들어가면 서류철이 살짝 눌렸다 펴지고 배지가 튄다
    const squash = Math.sin(Math.PI * clamp((u - 1.3) / 0.45)) * 0.06;
    folder.scale.set(1 + squash, 1 - squash, 1);
    badge.scale.setScalar(1 + Math.sin(Math.PI * clamp((u - 1.4) / 0.5)) * 0.25);
    frontPivot.rotation.x = 0.2 + Math.sin(Math.PI * clamp((u - 0.2) / 1.3)) * 0.25;
    cards.forEach((m, i) => {
      const a = (i / CARD_N) * Math.PI * 2 + e * 0.35;
      const ox = Math.cos(a) * 2.0, oy = Math.sin(a) * 0.55 + 0.15 + Math.sin(e * 1.3 + i) * 0.06, oz = Math.sin(a) * 1.4;
      const p = clamp((u - i * 0.08) / 0.85), k = easeIn(p) * 0.6 + easeInOut(p) * 0.4;
      m.visible = p < 1;
      m.position.set(lerp(ox, slot.x, k), lerp(oy, slot.y, k), lerp(oz, slot.z, k));
      m.rotation.set(Math.sin(a) * 0.25 * (1 - k), -a * 0.3 + k * 3, Math.sin(e + i) * 0.15 * (1 - k));
      m.scale.setScalar(lerp(1, 0.25, k));
    });
  });
  return { play: st.play, reset: st.reset, destroy: S.dispose };
}

// 텍스트 캔버스에서 진한 픽셀 좌표를 뽑는다 (큐브 배치용)
function textPoints(text, { w, h, font, step, thr = 100, draw }) {
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
  draw ? draw(c) : (c.fillStyle = '#000', c.font = font, c.textAlign = 'center', c.textBaseline = 'middle', c.fillText(text, w / 2, h / 2));
  const d = c.getImageData(0, 0, w, h).data, pts = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (d[(y * w + x) * 4] < thr) pts.push([x, y]);
  return { pts, cv };
}

// 2. 보안: 유리 방패 + 자물쇠, 주민번호 카드가 공전 → play(1) 방패를 통과하며 암호 블록으로 흩어졌다 재조립
export function mountVault3D(el) {
  let shieldMat;
  const S = stage(el, { fov: 35, z: 8, onDegrade: () => { shieldMat.transmission = 0; shieldMat.transparent = true; shieldMat.opacity = 0.55; shieldMat.needsUpdate = true; } });
  const { scene, mouse } = S;
  const key = new THREE.DirectionalLight(0xffffff, 1.3); key.position.set(-3, 4, 6); scene.add(key);
  const rim = new THREE.PointLight(0x6aa8ff, 40, 12); rim.position.set(0, 1, -3); scene.add(rim);
  const root = new THREE.Group(); scene.add(root);

  const sh = new THREE.Shape();
  sh.moveTo(0, 1.55);
  sh.bezierCurveTo(0.6, 1.25, 1.1, 1.25, 1.35, 1.3); sh.lineTo(1.35, 0.2);
  sh.bezierCurveTo(1.35, -0.8, 0.6, -1.3, 0, -1.6);
  sh.bezierCurveTo(-0.6, -1.3, -1.35, -0.8, -1.35, 0.2); sh.lineTo(-1.35, 1.3);
  sh.bezierCurveTo(-1.1, 1.25, -0.6, 1.25, 0, 1.55);
  const shGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 6, curveSegments: 32 });
  shGeo.center();
  shieldMat = new THREE.MeshPhysicalMaterial({ color: 0xe8f3ff, transmission: 1, thickness: 0.9, roughness: 0.08, ior: 1.45, clearcoat: 1, attenuationColor: new THREE.Color(BLUE), attenuationDistance: 3 });
  const shield = new THREE.Mesh(shGeo, shieldMat);
  shield.scale.setScalar(0.85);
  root.add(shield);

  const lock = new THREE.Group(); lock.scale.setScalar(0.72); lock.position.z = 0.02; root.add(lock);
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.85, 0.4, 4, 0.12), glossyBlue());
  body.position.y = -0.25;
  const metal = new THREE.MeshPhysicalMaterial({ color: 0xf2f4f6, metalness: 1, roughness: 0.16, clearcoat: 1 });
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.08, 24, 48, Math.PI), metal); arc.position.y = 0.32;
  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 24), metal); legL.position.set(-0.34, 0.25, 0);
  const legR = legL.clone(); legR.position.x = 0.34;
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 24), new THREE.MeshStandardMaterial({ color: 0x0b2a5c, roughness: 0.6 }));
  hole.rotation.x = Math.PI / 2; hole.position.set(0, -0.18, 0.21);
  const slotM = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.05), hole.material); slotM.position.set(0, -0.32, 0.21);
  lock.add(body, arc, legL, legR, hole, slotM);

  // 주민번호 카드 (텍스처와 큐브 위치를 같은 캔버스에서 만든다)
  const TW = 512, TH = 150, CW = 1.7, CH = 0.5;
  const { pts, cv } = textPoints('', {
    w: TW, h: TH, step: 5, thr: 90,
    draw: (c) => {
      c.fillStyle = '#8b95a1'; c.font = '600 26px "Pretendard Variable", Pretendard, sans-serif'; c.fillText('주민등록번호', 34, 44);
      c.fillStyle = '#191f28'; c.font = '700 62px "Pretendard Variable", Pretendard, sans-serif'; c.fillText('980312-1******', 30, 116);
    },
  });
  const cardTex = new THREE.CanvasTexture(cv); cardTex.colorSpace = THREE.SRGBColorSpace; cardTex.anisotropy = 4;
  const cardMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: cardTex, roughness: 0.3, clearcoat: 1, transparent: true });
  const card = new THREE.Mesh(new RoundedBoxGeometry(CW, CH, 0.03, 2, 0.05), cardMat);
  root.add(card);

  const N = Math.min(pts.length, 700);
  const local = pts.slice(0, N).map(([x, y]) => [(x / TW - 0.5) * CW, (0.5 - y / TH) * CH]);
  const R = rng(7);
  const cloud = local.map(() => { const a = R() * 6.283, r = Math.sqrt(R()) * 1.1; return [Math.cos(a) * r, Math.sin(a) * r * 1.1, (R() - 0.5) * 0.5]; });
  const spin = local.map(() => [R() * 6, R() * 6]);
  const cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.022, 0.022, 0.022), new THREE.MeshPhysicalMaterial({ color: BLUE, roughness: 0.25, clearcoat: 1, emissive: 0x0b3d91, emissiveIntensity: 0.4 }), N);
  root.add(cubes);
  const shadow = contactShadow(3.2, 1.2, 0.4); shadow.position.y = -1.75; scene.add(shadow);

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3();
  const IN = new THREE.Vector3(-2.3, 0, 0.9), MID = new THREE.Vector3(0, 0, 0), OUT = new THREE.Vector3(0, -1.95, 1.2);
  const st = steps(S);
  const tmp = new THREE.Vector3();
  S.frame = ((e) => {
    const u = e - st.t1;
    const sIn = springIn(e / 1.1);
    root.scale.setScalar(sIn);
    root.rotation.y = (1 - easeOut(e / 1.6)) * 1.2 + mouse.sx * 0.35 + Math.sin(e * 0.5) * 0.08;
    root.rotation.x = mouse.sy * 0.15;
    root.position.y = Math.sin(e * 1.2) * 0.07;
    lock.rotation.y = Math.sin(e * 0.8) * 0.15;
    // 카드: 공전 → 왼쪽 입구 → 방패 중심 통과(사라짐) → 큐브 → 아래에서 재조립
    const a = e * 0.6;
    const orbit = tmp.set(Math.cos(a) * 1.6, Math.sin(a * 2) * 0.12 - 0.1, Math.sin(a) * 1.3);
    let cardVis = 1;
    if (u < 0) card.position.copy(orbit);
    else if (u < 0.7) card.position.lerpVectors(orbit, IN, easeInOut(u / 0.7));
    else if (u < 1.4) card.position.lerpVectors(IN, MID, easeIn((u - 0.7) / 0.7));
    else { card.position.copy(OUT); cardVis = easeOut((u - 3.7) / 0.5); }
    cardMat.opacity = cardVis;
    card.visible = cardVis > 0.01;
    card.rotation.set(0, u < 0 ? -Math.cos(a) * 0.5 : u < 1.4 ? lerp(-Math.cos(a) * 0.5, 0, clamp(u / 0.7)) : 0, 0);
    // 큐브: 1.4~2.4 흩어짐, 2.4~3.7 재조립, 3.7~4.3 카드 뒤로 사라짐
    const on = u >= 1.4 && u < 4.3;
    cubes.visible = on;
    if (on) {
      const k1 = easeOut((u - 1.4) / 1), fade = 1 - easeInOut((u - 3.8) / 0.5);
      for (let i = 0; i < N; i++) {
        const [lx, ly] = local[i], [cx, cy, cz] = cloud[i];
        const d = (lx / CW + 0.5) * 0.35; // 왼쪽 글자부터 차례로
        const k2i = easeInOut((u - 2.4 - d) / 1.0);
        P.set(lerp(lerp(lx, cx, k1), OUT.x + lx, k2i), lerp(lerp(ly, cy, k1), OUT.y + ly, k2i), lerp(lerp(0.0, cz, k1), OUT.z + 0.03, k2i));
        const r = (1 - k2i) * k1;
        E.set(spin[i][0] * r + e * r, spin[i][1] * r, 0);
        const s = (1 + r * 1.6) * fade;
        M.compose(P, Q.setFromEuler(E), SC.set(s, s, s));
        cubes.setMatrixAt(i, M);
      }
      cubes.instanceMatrix.needsUpdate = true;
    }
    shieldMat.emissive?.setHex(0x3182f6);
    shieldMat.emissiveIntensity = 0.12 * Math.sin(Math.PI * clamp((u - 1.2) / 1.4));
  });
  return { play: st.play, reset: st.reset, destroy: S.dispose };
}

// 3. 마무리: 어두운 배경에서 유리 큐브 수백 개가 '5' → 회전하며 '1' (블룸)
export function mountFinale3D(el) {
  const S = stage(el, { fov: 35, z: 15, bg: 0x1c1f25, bloom: { strength: 0.75, radius: 0.55, threshold: 0.25 } });
  const { scene, mouse } = S;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(-4, 4, 8); scene.add(key);
  const rimL = new THREE.DirectionalLight(0x5aa0ff, 4); rimL.position.set(-5, 3, -6); scene.add(rimL);
  const rimR = new THREE.DirectionalLight(0x3182f6, 3); rimR.position.set(6, -2, -5); scene.add(rimR);

  const font = '800 210px "Pretendard Variable", Pretendard, sans-serif';
  const opt = { w: 170, h: 230, font, step: 7 };
  const five = textPoints('5', opt).pts, one = textPoints('1', opt).pts;
  const LAYERS = 2, N = Math.max(five.length, one.length) * LAYERS;
  const R = rng(99);
  const toXYZ = (list, i) => { const [x, y] = list[Math.floor(i / LAYERS) % list.length]; const l = i % LAYERS; return [(x - 85) * 0.03 + (R() - 0.5) * 0.02, (115 - y) * 0.03, (l - 0.5) * 0.24]; };
  const A = [], B = [], F = [], spin = [], dl = [];
  for (let i = 0; i < N; i++) {
    A.push(toXYZ(five, i)); B.push(toXYZ(one, i));
    const th = R() * 6.283, ph = Math.acos(2 * R() - 1), r = 10 + R() * 6;
    F.push([r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph) - 4]);
    spin.push([R() * 2 - 1, R() * 2 - 1, R() * 0.6 + 0.2]);
    dl.push(R());
  }
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, metalness: 0.15, sheen: 0.5, sheenColor: 0x9cc6ff, emissive: 0x0d3a8a, emissiveIntensity: 0.5 });
  const mesh = new THREE.InstancedMesh(new RoundedBoxGeometry(0.17, 0.17, 0.17, 2, 0.03), mat, N);
  const col = new THREE.Color();
  for (let i = 0; i < N; i++) mesh.setColorAt(i, col.setHSL(0.6 + (dl[i] - 0.5) * 0.03, 0.85, 0.45 + dl[i] * 0.2));
  const group = new THREE.Group(); group.position.x = 3.8; group.add(mesh); scene.add(group);

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3();
  const st = steps(S, 1.8); // 들어오고 1.8초 뒤 자동으로 5 → 1
  S.frame = ((e) => {
    const u = e - st.t1;
    group.rotation.y = easeInOut(u / 2.4) * Math.PI * 2 + mouse.sx * 0.3 + Math.sin(e * 0.4) * 0.12;
    group.rotation.x = mouse.sy * 0.15;
    group.position.y = Math.sin(e * 0.9) * 0.12;
    for (let i = 0; i < N; i++) {
      const p0 = easeOut((e - dl[i] * 0.6) / 1.4);
      const p1 = clamp((u - (1 - B[i][1] / 3.5) * 0.25 - dl[i] * 0.35) / 1.2), k = easeInOut(p1);
      const [ax, ay, az] = A[i], [bx, by, bz] = B[i], [fx, fy, fz] = F[i];
      const sx = lerp(fx, ax, p0), sy = lerp(fy, ay, p0), sz = lerp(fz, az, p0);
      P.set(lerp(sx, bx, k), lerp(sy, by, k), lerp(sz, bz, k) + Math.sin(Math.PI * p1) * 1.6);
      const r = (1 - p0) * 4 + Math.sin(Math.PI * p1) * 3;
      E.set(spin[i][0] * r + Math.sin(e * spin[i][2] + i) * 0.15, spin[i][1] * r + e * spin[i][2] * 0.3, 0);
      const s = Math.max(0.001, p0);
      M.compose(P, Q.setFromEuler(E), SC.set(s, s, s));
      mesh.setMatrixAt(i, M);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return { play: st.play, reset: st.reset, destroy: S.dispose };
}
