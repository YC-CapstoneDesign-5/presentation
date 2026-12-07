// 슬라이드 엔진: 키보드/스와이프 이동, 단계 공개, 숫자 카운트업, 발표자 창(노트+타이머) 동기화
const slides = [...document.querySelectorAll('.slide')];
const bc = new BroadcastChannel('deck');
const isPresenter = new URLSearchParams(location.search).has('presenter');
const TOTAL_MIN = slides.reduce((s, el) => s + Number(el.dataset.min || 0), 0);
let cur = 0, step = 0, startedAt = Number(sessionStorage.getItem('startedAt')) || 0;

const steps = (i) => slides[i].querySelectorAll('.step');

function render(i, s, from) {
  cur = Math.max(0, Math.min(slides.length - 1, i));
  step = s;
  slides.forEach((el, k) => el.classList.toggle('active', k === cur));
  steps(cur).forEach((el, k) => el.classList.toggle('shown', k < step));
  history.replaceState(null, '', (isPresenter ? '?presenter' : location.pathname) + '#' + (cur + 1));
  document.documentElement.style.setProperty('--progress', (cur / (slides.length - 1)) * 100 + '%');
  countUp(slides[cur]);
  slides[cur].dispatchEvent(new CustomEvent('enter', { detail: { step } }));
  if (!startedAt && (cur > 0 || step > 0)) { startedAt = Date.now(); sessionStorage.setItem('startedAt', startedAt); }
  if (from !== 'remote') bc.postMessage({ cur, step, startedAt });
  if (isPresenter) presenter();
}

function next() {
  if (step < steps(cur).length) render(cur, step + 1);
  else if (cur < slides.length - 1) render(cur + 1, 0);
}
function prev() {
  if (step > 0) render(cur, step - 1);
  else if (cur > 0) render(cur - 1, steps(cur - 1).length);
}

function countUp(root) {
  root.querySelectorAll('[data-count]').forEach((el) => {
    const end = Number(el.dataset.count), dec = Number(el.dataset.dec || 0), t0 = performance.now(), dur = 1200;
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur), v = end * (1 - Math.pow(1 - p, 3));
      el.textContent = v.toLocaleString('ko-KR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  const k = e.key;
  if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(k)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); prev(); }
  else if (k === 'Home') render(0, 0);
  else if (k === 'End') render(slides.length - 1, 0);
  else if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  else if (k === 'o') document.body.classList.toggle('overview');
  else if (k === 'b') document.body.classList.toggle('blackout');
  else if (k === 'p') open(location.pathname + '?presenter#' + (cur + 1), 'presenter', 'width=1100,height=700');
  else if (k === 'r') { startedAt = 0; sessionStorage.removeItem('startedAt'); bc.postMessage({ cur, step, startedAt: 0 }); }
});

// 개요 모드에서 슬라이드 클릭 → 해당 슬라이드로
slides.forEach((el, i) => el.addEventListener('click', () => {
  if (document.body.classList.contains('overview')) { document.body.classList.remove('overview'); render(i, 0); }
}));

let tx = null;
addEventListener('touchstart', (e) => (tx = e.touches[0].clientX), { passive: true });
addEventListener('touchend', (e) => {
  if (tx === null) return;
  const dx = e.changedTouches[0].clientX - tx;
  if (Math.abs(dx) > 50) dx < 0 ? next() : prev();
  tx = null;
});

bc.onmessage = ({ data }) => {
  if (data.startedAt !== undefined) { startedAt = data.startedAt; sessionStorage.setItem('startedAt', startedAt); }
  if (data.cur !== cur || data.step !== step) render(data.cur, data.step, 'remote');
  else if (isPresenter) presenter();
};

// 16:9 무대를 창 크기에 맞춰 축소/확대
const fit = () => document.documentElement.style.setProperty('--scale', Math.min(innerWidth / 1600, innerHeight / 900));
addEventListener('resize', fit);
fit();

// 발표자 창: 현재/다음 슬라이드 제목, 노트, 경과 시간과 페이스(목표 대비 빠름/느림)
function presenter() {
  let box = document.getElementById('presenter');
  if (!box) {
    document.body.classList.add('is-presenter');
    box = document.createElement('div');
    box.id = 'presenter';
    document.body.append(box);
  }
  const title = (el) => el?.dataset.title || el?.querySelector('h1,h2')?.textContent.trim() || '끝';
  const target = slides.slice(0, cur).reduce((s, el) => s + Number(el.dataset.min || 0), 0);
  const elapsed = startedAt ? (Date.now() - startedAt) / 60000 : 0;
  const diff = elapsed - target;
  const mmss = (m) => `${Math.floor(m)}:${String(Math.floor((m % 1) * 60)).padStart(2, '0')}`;
  box.innerHTML = `
    <div class="p-time"><b>${mmss(elapsed)}</b> / ${TOTAL_MIN}:00
      <span class="${diff > 0.5 ? 'late' : 'ok'}">${startedAt ? (diff > 0.5 ? `${mmss(diff)} 늦음` : '순조로움') : '→ 누르면 시작'}</span></div>
    <div class="p-now">${cur + 1}/${slides.length} · ${title(slides[cur])} <small>(${slides[cur].dataset.min || 0}분)</small></div>
    <div class="p-step">단계 ${step}/${steps(cur).length}</div>
    <div class="p-notes">${slides[cur].dataset.notes || ''}</div>
    <div class="p-next">다음 → ${title(slides[cur + 1])}</div>
    <div class="p-keys">→/Space 다음 · ← 이전 · R 타이머 초기화 · B 화면 끄기</div>`;
}
if (isPresenter) setInterval(presenter, 1000);

const n = Number(location.hash.slice(1)) - 1;
render(Number.isInteger(n) && n >= 0 ? n : 0, 0, 'remote');
