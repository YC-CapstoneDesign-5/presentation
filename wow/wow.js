// 발표용 "와!" 연출 3종. 각 mount는 { play(step), reset(), destroy() }를 돌려준다.
// 모든 장면은 (경과 시간, step 시각)의 순수 함수로 그려서 앞뒤 이동·재진입에도 상태가 꼬이지 않는다.
import * as THREE from './three.module.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (p) => 1 - Math.pow(1 - clamp(p), 3);
const easeInOut = (p) => (p = clamp(p), p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const spring = (p) => (p >= 1 ? 1 : p <= 0 ? 0 : 1 - Math.exp(-7 * p) * Math.cos(9 * p));
const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// rAF 루프: 슬라이드가 비활성이 되면 스스로 멈춘다.
function loop(el, frame) {
  let id = 0, t0 = 0;
  const slide = el.closest('.slide');
  const tick = (now) => {
    if (slide && !slide.classList.contains('active')) { id = 0; return; }
    frame(Math.max(0, (now - t0) / 1000)); // rAF 시각이 t0보다 이를 수 있다
    id = requestAnimationFrame(tick);
  };
  return {
    get running() { return id !== 0; },
    start() { cancelAnimationFrame(id); t0 = performance.now(); id = requestAnimationFrame(tick); },
    stop() { cancelAnimationFrame(id); id = 0; },
  };
}

// 1. 60개 부서의 종이 1,500장 → 하나의 표(30x50) → 화면 가득 → 흰색
export function mountAssemble(el) {
  const COLS = 50, ROWS = 30, N = COLS * ROWS;
  el.classList.add('wow-assemble');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  el.append(renderer.domElement);
  const fade = Object.assign(document.createElement('div'), { className: 'wow-fade' });
  const cap = Object.assign(document.createElement('div'), { className: 'wow-cap' });
  el.append(fade, cap);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  scene.fog = new THREE.Fog(0xffffff, 28, 80);
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe3edf9, 2.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.3);
  sun.position.set(6, 10, 14);
  scene.add(sun);

  // 종이 텍스처: 흰 바탕 + 옅은 파랑 머리줄 + 셀 선
  const cv = Object.assign(document.createElement('canvas'), { width: 128, height: 88 });
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 88);
  c.fillStyle = '#dbeafe'; c.fillRect(0, 0, 128, 16);
  c.strokeStyle = '#e5e8eb'; c.lineWidth = 2;
  for (let y = 30; y < 88; y += 14) { c.beginPath(); c.moveTo(0, y); c.lineTo(128, y); c.stroke(); }
  for (let x = 32; x < 128; x += 32) { c.beginPath(); c.moveTo(x, 16); c.lineTo(x, 88); c.stroke(); }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.6, 0.41, 0.012),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0 }),
    N,
  );
  const group = new THREE.Group();
  group.add(mesh);
  scene.add(group);

  // 인스턴스별 고정 난수
  const R = rng(20261207);
  const a0 = new Float32Array(N), rad = new Float32Array(N), y0 = new Float32Array(N), w = new Float32Array(N);
  const ph = new Float32Array(N), delay = new Float32Array(N), tint = [];
  const deptTints = [[1, 1, 1], [1, 0.95, 0.88], [0.93, 1, 0.95], [0.95, 0.96, 1], [1, 1, 1]];
  const err = new Set();
  for (let i = 0; i < N; i++) {
    const dept = i % 60;
    a0[i] = (dept / 60) * Math.PI * 2 + R() * 0.9;
    rad[i] = 5 + R() * 15;
    y0[i] = (R() - 0.5) * 18;
    w[i] = (0.12 + R() * 0.12) * (R() < 0.5 ? 1 : 0.8);
    ph[i] = R() * 6.28;
    delay[i] = (i % COLS) * 0.012 + R() * 0.5;
    tint.push(deptTints[dept % 5]);
    if (R() < 0.03) err.add(i);
  }

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const col = new THREE.Color();
  const RED = [1, 0.55, 0.58], BLUE = [0.62, 0.78, 1];
  const look = new THREE.Vector3();
  let clock = 0, t1 = Infinity, t2 = Infinity;

  function resize() {
    const W = el.clientWidth || 1600, H = el.clientHeight || 900;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(el);

  function frame(e) {
    clock = e;
    const m1 = e - t1, m2 = e - t2;
    for (let i = 0; i < N; i++) {
      // 소용돌이
      const a = a0[i] + e * w[i];
      const sx = Math.cos(a) * rad[i], sz = Math.sin(a) * rad[i] * 0.7 - 6, sy = y0[i] + Math.sin(e * 0.8 + ph[i]) * 0.7;
      // 표 위치
      const gx = ((i % COLS) - (COLS - 1) / 2) * 0.64, gy = ((ROWS - 1) / 2 - Math.floor(i / COLS)) * 0.44;
      const p = clamp((m1 - delay[i]) / 1.3);
      const k = spring(p);
      let z = lerp(sz, 0, k) + Math.sin(Math.PI * p) * 3;
      // 오류 셀: 내려앉은 뒤 튀어나왔다가 고쳐지며 제자리
      let rgb = tint[i];
      if (err.has(i)) {
        const u = m1 - delay[i] - 1.6;
        z += 0.9 * (easeOut(u / 0.35) - easeInOut((u - 1.3) / 0.5));
        rgb = u < 1.1 ? RED : u < 1.6 ? mix(RED, BLUE, (u - 1.1) / 0.5) : mix(BLUE, [1, 1, 1], (u - 1.6) / 1);
      } else rgb = mix(rgb, [1, 1, 1], k);
      p3.set(lerp(sx, gx, k), lerp(sy, gy, k), z);
      const kr = 1 - k;
      e3.set(Math.sin(e * 0.7 + ph[i]) * 1.3 * kr, (a + Math.PI / 2) * kr * 0.6, Math.cos(e * 0.5 + ph[i]) * 0.8 * kr);
      q.setFromEuler(e3);
      const sc = lerp(2.1, 1, k);
      s3.set(sc, sc, sc);
      mesh.setMatrixAt(i, m.compose(p3, q, s3));
      mesh.setColorAt(i, col.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;

    // 표는 살짝 눕혔다가(step1) 마지막에 평평하게(step2)
    const g1 = easeInOut(m1 / 2.6), g2 = easeInOut(m2 / 2);
    group.rotation.x = -0.32 * g1 * (1 - g2);
    // 카메라: 돌리 인 → 표 전체 → 표 속으로
    const c0x = Math.sin(e * 0.1) * 4, c0z = 40 - Math.min(e, 10) * 0.6;
    const a1 = easeInOut(m1 / 2.2), a2 = easeInOut(m2 / 2.2);
    camera.position.set(lerp(lerp(c0x, 0, a1), 0, a2), lerp(lerp(2, 0.5, a1), 0, a2), lerp(lerp(c0z, 34, a1), 5, a2));
    look.set(0, 0, lerp(-4, 0, a1));
    camera.lookAt(look);
    fade.style.opacity = clamp((m2 - 1) / 1).toFixed(3);
    cap.textContent = m1 < 0 ? '60개 부서, 제각각의 엑셀' : m2 < 0 ? '하나의 표로' : '';
    cap.classList.toggle('on', m2 < 0);
    renderer.render(scene, camera);
  }
  const mix = (A, B, k) => (k = clamp(k), [lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k)]);
  const L = loop(el, frame);

  return {
    play(step) {
      if (!L.running) { L.start(); clock = 0; t1 = t2 = Infinity; }
      if (step <= 0) t1 = Infinity;
      if (step >= 1 && t1 === Infinity) t1 = step === 1 ? clock : clock - 10;
      if (step < 2) t2 = Infinity; else if (t2 === Infinity) t2 = clock;
      if (reduced()) { t1 = step >= 1 ? -99 : Infinity; t2 = step >= 2 ? -99 : Infinity; }
    },
    reset() { L.stop(); t1 = t2 = Infinity; fade.style.opacity = 0; frame(0); },
    destroy() { L.stop(); ro.disconnect(); renderer.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); tex.dispose(); el.replaceChildren(); },
  };
}

// 2. 손 정산 vs 행정 구조대 분할 레이스 (시간 압축 시뮬레이션)
const STAGES = ['제출', '검증', '인건비', '4대보험', '지급'];
const FILES = ['복지정책과_출근부.xlsx', '도시재생과_인건비.xlsx', '환경관리과_참여자.xls', '문화예술과_출석부.xlsx', '교통행정과_정산.xlsx', '산림녹지과_명부.xlsx'];

export function mountRace(el) {
  el.classList.add('wow-race');
  el.innerHTML = `
    <div class="race-head"><b>5일</b><span class="race-arrow"></span><b class="blue">1일</b><small>목표 · 실측 전</small></div>
    <div class="race-side race-l">
      <div class="race-title">지금 · 손으로 정산 <span class="race-clock">1일차</span></div>
      <div class="race-desk">${FILES.map((f, i) => `<div class="race-win" style="--i:${i}"><div class="race-bar">${f}</div><div class="race-sheet"><i class="race-cur"></i></div></div>`).join('')}</div>
      <ul class="race-todo">${STAGES.map((s) => `<li>${s}</li>`).join('')}</ul>
    </div>
    <div class="race-side race-r">
      <div class="race-title">행정 구조대 <span class="race-count">0/5</span></div>
      <ul class="race-steps">${STAGES.map((s) => `<li><span>${s}</span><div class="race-track"><i></i></div><em></em></li>`).join('')}</ul>
      <div class="race-done"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22"/><path d="M14 25l7 7 13-15"/></svg><div><b>월 마감 완료</b><span>목표 1일</span></div></div>
    </div>
    <p class="race-note">시간 압축 시뮬레이션 · 두 흐름의 상대 속도를 보여주는 연출입니다</p>`;
  const wins = [...el.querySelectorAll('.race-win')], curs = [...el.querySelectorAll('.race-cur')];
  const todos = [...el.querySelectorAll('.race-todo li')], rows = [...el.querySelectorAll('.race-steps li')];
  const bars = rows.map((r) => r.querySelector('i'));
  const clockEl = el.querySelector('.race-clock'), countEl = el.querySelector('.race-count'), done = el.querySelector('.race-done');
  let last = '';

  function frame(e) {
    // 왼쪽: 2초마다 하루, 1.4초마다 새 엑셀 창, 셀 커서는 바쁘게
    const day = Math.min(5, Math.floor(e / 2) + 1);
    if (clockEl.textContent !== day + '일차') clockEl.textContent = day + '일차';
    wins.forEach((wEl, i) => wEl.classList.toggle('on', e > i * 1.4));
    const active = Math.min(wins.length - 1, Math.floor(e / 1.4));
    const h = Math.floor(e * 7) * 2654435761 >>> 0;
    curs.forEach((cEl, i) => { cEl.style.opacity = i === active ? 1 : 0; });
    curs[active].style.transform = `translate(${(h % 6) * 48}px, ${((h >>> 8) % 7) * 22}px)`;
    todos.forEach((t, k) => t.classList.toggle('on', e > 2 * (k + 1)));
    // 오른쪽: 단계마다 0.45초 간격으로 0.4초 동안 채움
    let n = 0;
    bars.forEach((b, k) => {
      const p = easeOut((e - 0.5 - k * 0.45) / 0.4);
      b.style.transform = `scaleX(${p})`;
      rows[k].classList.toggle('on', p >= 1);
      if (p >= 1) n++;
    });
    const s = n + '/5';
    if (s !== last) countEl.textContent = last = s;
    done.classList.toggle('on', e > 3);
  }
  const L = loop(el, (e) => frame(reduced() ? 99 : e));
  frame(0);
  return {
    play(step) { if (step >= 1) { L.stop(); frame(99); } else if (!L.running) L.start(); },
    reset() { L.stop(); frame(0); },
    destroy() { L.stop(); el.replaceChildren(); },
  };
}

// 3. 참여자 2,000명 데이터 흐름 (부하 테스트 규모 시뮬레이션)
export function mountPipeline(el) {
  const N = 2000, DEPTS = 60, X0 = 90, END = 1540, GATES = [330, 590, 850, 1110, 1370], REL = 1.6;
  el.classList.add('wow-pipe');
  const cv = document.createElement('canvas');
  const counter = Object.assign(document.createElement('div'), { className: 'pipe-count' });
  const note = Object.assign(document.createElement('p'), { className: 'pipe-note', textContent: '참여자 2,000명 · 부하 테스트 데이터 규모로 만든 시뮬레이션' });
  el.append(cv, counter, note);
  const ctx = cv.getContext('2d');

  const R = rng(42);
  const s = new Float32Array(N), v = new Float32Array(N), dy = new Float32Array(N), ly = new Float32Array(N), ph = new Float32Array(N);
  const flag = new Uint8Array(N), tx = new Float32Array(N), ty = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    s[i] = (i / N) * 5 + R() * 0.3;
    v[i] = 300 + R() * 100;
    dy[i] = 130 + (i % DEPTS) * (640 / (DEPTS - 1));
    ly[i] = 450 + (R() - 0.5) * 300;
    ph[i] = R() * 6.28;
    flag[i] = R() < 0.03 ? 1 : 0;
    tx[i] = GATES[1] + (R() - 0.5) * 150;
    ty[i] = 835 + (R() - 0.5) * 34;
  }
  const xs = new Float32Array(N), ys = new Float32Array(N), cs = new Uint8Array(N); // 0 숨김 1 회색 2 파랑 3 초록 4 빨강
  const COLORS = [null, '#b0b8c1', '#3182f6', '#03b26c', '#f04452'];

  function resize() {
    const W = el.clientWidth || 1600, H = el.clientHeight || 900, d = Math.min(2, devicePixelRatio);
    cv.width = W * d; cv.height = H * d;
    ctx.setTransform((W * d) / 1600, 0, 0, (H * d) / 900, 0, 0);
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(el);

  function place(i, e) {
    const tau = e - s[i];
    if (tau < 0) return (cs[i] = 0);
    const vi = v[i], tA = (GATES[1] - X0) / vi;
    let x, y;
    if (flag[i] && tau >= tA) {
      const R0 = Math.ceil((s[i] + tA + 0.7) / REL) * REL - s[i]; // 담당자가 확인하는 시각
      if (tau < tA + 0.7) { const k = easeInOut((tau - tA) / 0.7); x = lerp(GATES[1], tx[i], k); y = lerp(ly[i], ty[i], k); cs[i] = 4; }
      else if (tau < R0) { x = tx[i]; y = ty[i] + Math.sin(e * 3 + ph[i]) * 1.5; cs[i] = 4; }
      else if (tau < R0 + 0.7) { const k = easeInOut((tau - R0) / 0.7); x = lerp(tx[i], GATES[1], k); y = lerp(ty[i], ly[i], k); cs[i] = 2; }
      else { x = GATES[1] + (tau - R0 - 0.7) * vi; y = ly[i]; cs[i] = x >= GATES[4] ? 3 : 2; }
    } else {
      x = X0 + tau * vi;
      const f = easeInOut((x - X0) / (GATES[0] - X0));
      y = lerp(dy[i], ly[i], f) + Math.sin(x * 0.02 + ph[i]) * 3 * f;
      cs[i] = x >= GATES[4] ? 3 : x >= GATES[1] ? 2 : 1;
    }
    if (x > END) return (cs[i] = 0);
    xs[i] = x; ys[i] = y;
    return cs[i];
  }

  let shown = -1;
  function frame(e) {
    ctx.clearRect(0, 0, 1600, 900);
    // 부서 출발점
    ctx.fillStyle = '#d1d6db';
    for (let d = 0; d < DEPTS; d++) ctx.fillRect(X0 - 14, 128 + d * (640 / (DEPTS - 1)), 6, 4);
    ctx.font = '600 20px Pretendard Variable, Pretendard, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8b95a1';
    ctx.fillText('부서 60곳', X0 - 10, 100);
    // 단계 게이트
    GATES.forEach((gx, k) => {
      ctx.fillStyle = '#f2f4f6';
      ctx.beginPath(); ctx.roundRect(gx - 6, 250, 12, 400, 6); ctx.fill();
      ctx.fillStyle = '#4e5968';
      ctx.fillText(STAGES[k], gx, 230);
    });
    // 확인 필요 트레이
    ctx.strokeStyle = '#ffd4d8'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.roundRect(GATES[1] - 95, 805, 190, 62, 16); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#f04452'; ctx.font = '600 17px Pretendard Variable, Pretendard, sans-serif';
    ctx.fillText('확인 필요 · 사람이 확정', GATES[1], 892);
    // 담당자 확인: 방출 순간마다 퍼지는 링 + 사람 아이콘
    const r = (e % REL) / 0.6;
    const hx = GATES[1] + 130, hy = 836;
    if (r < 1 && e > 2) {
      ctx.strokeStyle = `rgba(49,130,246,${1 - r})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(hx, hy, 14 + r * 26, 0, 6.283); ctx.stroke();
    }
    ctx.fillStyle = '#3182f6';
    ctx.beginPath(); ctx.arc(hx, hy - 8, 7, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.arc(hx, hy + 12, 12, Math.PI, 0); ctx.fill();
    // 입자: 색별로 묶어 그린다
    let passed = 0;
    for (let i = 0; i < N; i++) { place(i, e); if (cs[i] === 3 || (cs[i] === 0 && e - s[i] > 0)) passed++; }
    for (let k = 1; k <= 4; k++) {
      ctx.fillStyle = COLORS[k];
      for (let i = 0; i < N; i++) if (cs[i] === k) ctx.fillRect(xs[i] - 1.75, ys[i] - 1.75, 3.5, 3.5);
    }
    if (passed !== shown) { shown = passed; counter.innerHTML = `<small>지급 단계 통과</small><b>${passed.toLocaleString('ko-KR')}</b><span>/ 2,000명</span>`; }
  }
  const L = loop(el, frame);
  frame(0);
  return {
    play(step) { if (reduced()) { L.stop(); frame(60); return; } if (step >= 1 && L.running) return; if (!L.running) L.start(); },
    reset() { L.stop(); frame(0); },
    destroy() { L.stop(); ro.disconnect(); el.replaceChildren(); },
  };
}
