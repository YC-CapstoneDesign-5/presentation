// 슬라이드 엔진: 키보드/스와이프 이동, 단계 공개, 숫자 카운트업, 발표자 창(노트+타이머) 동기화
const slides = [...document.querySelectorAll('.slide')];
const bc = new BroadcastChannel('deck');
const isPresenter = new URLSearchParams(location.search).has('presenter');
const TOTAL_MIN = slides.reduce((s, el) => s + Number(el.dataset.min || 0), 0);
let cur = 0, step = 0, startedAt = Number(sessionStorage.getItem('startedAt')) || 0;

const steps = (i) => slides[i].querySelectorAll('.step');

let shownSlide = -1;
function render(i, s, from) {
  cur = Math.max(0, Math.min(slides.length - 1, i));
  step = s;
  const entered = cur !== shownSlide;
  // 발표자 창은 화면을 그리지 않으므로 위젯(영상·타이머·애니메이션)을 돌리지 않는다
  if (entered && shownSlide >= 0 && !isPresenter) slides[shownSlide].dispatchEvent(new CustomEvent('leave'));
  shownSlide = cur;
  // 지나간 장은 왼쪽, 남은 장은 오른쪽에 대기 → 다음/이전 방향대로 밀려 들어옴
  slides.forEach((el, k) => { el.classList.toggle('active', k === cur); el.classList.toggle('past', k < cur); });
  steps(cur).forEach((el, k) => el.classList.toggle('shown', k < step));
  history.replaceState(null, '', location.pathname + location.search + '#' + (cur + 1)); // ?presenter·?nodemo 유지
  document.documentElement.style.setProperty('--p', cur / (slides.length - 1));
  if (!isPresenter) {
    slides[cur].dispatchEvent(new CustomEvent('enter', { detail: { step, entered } }));
    countUp(slides[cur], entered);
  }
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

// 장에 들어올 때, 그 숫자가 담긴 단계가 막 보일 때, 목표값이 바뀌었을 때만 다시 센다
function countUp(root, entered) {
  const fresh = steps(cur)[step - 1];
  root.querySelectorAll('[data-count]').forEach((el) => {
    if (!entered && el.dataset.last === el.dataset.count && !fresh?.contains(el)) return;
    el.dataset.last = el.dataset.count;
    const end = Number(el.dataset.count), dec = Number(el.dataset.dec || 0), t0 = performance.now(), dur = 1200;
    const id = (el._id = (el._id || 0) + 1);
    const tick = (t) => {
      if (el._id !== id) return;
      const p = Math.min(1, (t - t0) / dur), v = end * (1 - Math.pow(1 - p, 3));
      el.textContent = v.toLocaleString('ko-KR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function toggleFullscreen() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
function toggleOverview() { document.body.classList.toggle('overview'); }
function openPresenter() {
  const url = location.pathname + '?presenter#' + (cur + 1);
  if (open(url, 'presenter', 'width=1100,height=700')) return;
  // 팝업이 막히면 같은 탭에서 여는 링크 안내
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = '팝업이 차단됐어요. <a></a>';
  t.querySelector('a').href = url; t.querySelector('a').target = '_blank'; t.querySelector('a').textContent = '발표자 창 열기';
  document.body.append(t);
  setTimeout(() => t.remove(), 6000);
}

addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  const k = e.key;
  if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(k)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); prev(); }
  else if (k === 'Home') render(0, 0);
  else if (k === 'End') render(slides.length - 1, 0);
  else if (e.metaKey || e.ctrlKey || e.altKey) return;
  // 문자 단축키는 e.code로: 한글 입력 상태에서도 동작
  else if (e.code === 'KeyF') toggleFullscreen();
  else if (e.code === 'KeyO') toggleOverview();
  else if (e.code === 'KeyB') document.body.classList.toggle('blackout');
  else if (e.code === 'KeyP') openPresenter();
  else if (e.code === 'KeyD') slides[cur].dispatchEvent(new CustomEvent('demo')); // 직접 조작 장: 시연 커서 바로 실행
  else if (e.code === 'KeyR') { startedAt = 0; sessionStorage.removeItem('startedAt'); bc.postMessage({ cur, step, startedAt: 0 }); }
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
// 대본을 ' / '로 나눠 지금 단계 줄을 강조(대본은 직접 쓴 정적 텍스트)
function notesHtml(t) {
  const seg = t.split(' / ');
  if (seg.length < 2) return t;
  return seg.map((x, i) => `<p class="${i === step ? 'now' : i < step ? 'done' : ''}">${x}</p>`).join('');
}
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
    <div class="p-step">단계 ${step}/${steps(cur).length}${slides[cur].dataset.act ? `<div class="p-act">손으로 할 일 · ${slides[cur].dataset.act}</div>` : ''}</div>
    <div class="p-notes">${notesHtml(slides[cur].dataset.notes || '')}</div>
    <div class="p-next">다음 → ${title(slides[cur + 1])}</div>
    <div class="p-keys">→/Space 다음 · ← 이전 · D 시연 커서 · R 타이머 초기화 · B 화면 끄기</div>`;
  // 1초마다 다시 그리므로 지금 줄이 보이게 스크롤 유지
  box.querySelector('.p-notes .now')?.scrollIntoView({ block: 'center' });
}
if (isPresenter) setInterval(presenter, 1000);

const n = Number(location.hash.slice(1)) - 1;
render(Number.isInteger(n) && n >= 0 ? n : 0, 0, 'remote');
addEventListener('hashchange', () => {
  const h = Number(location.hash.slice(1)) - 1;
  if (h !== cur && h >= 0) render(h, 0);
});
