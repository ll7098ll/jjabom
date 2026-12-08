(() => {
  'use strict';

  const slides = [
    { id: 'intro', topic: '서비스 소개', title: ['우리 학교', '전담시간표 만들기'],
      body: '한 교사가 맡은 여러 학년의 수업을 한 주에 배치하세요. 학급별 시수와 수업 가능 시간을 함께 반영합니다.' },
    { id: 'register', topic: '사용법 1 / 4 · 과목과 학급 등록', title: ['우리 학교 과목과', '학급을 등록하세요'],
      body: '‘학급 관리’에서 1~6학년의 반 수를 입력하세요. 3학년에 4를 넣으면 1~4반을 한 번에 만들 수 있어요. 이름을 직접 쓸 수도 있어요. 과목은 ‘과목 및 시수’에서 추가하세요.' },
    { id: 'assign', topic: '사용법 2 / 4 · 담당 수업 배정', title: ['교사 한 명에게', '여러 수업을 맡기세요'],
      body: '‘전담 교사’에서 학급별 과목과 주당 시수를 정하고, 필요하면 특별실을 지정하세요. 4월에만 3학년 1반에 들어가는 예술강사 수업은 ‘기간 수업’에서 등록하세요.' },
    { id: 'rules', topic: '사용법 3 / 4 · 배정 조건 설정', title: ['수업할 요일과', '교시를 정하세요'],
      body: '‘배정 조건’에서 3학년 영어를 고르고 화·목요일 1~2교시를 선택하세요. ‘선택 시간에만 배정’을 적용하면 그 네 칸 안에서 영어 수업을 편성해요.' },
    { id: 'export', topic: '사용법 4 / 4 · 조회와 다운로드', title: ['시간표를 확인하고', '파일로 저장하세요'],
      body: '‘날짜별 시간표’에서 주를 고르면 그 주의 기간 수업도 보여요. ‘수업 장소 표시’를 선택하고 전체·교사·반·특별실 시간표를 한글 표나 엑셀 시트로 내려받으세요.' }
  ];

  const paths = {
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-6"/>',
    left: '<path d="m14.5 5-7 7 7 7"/>',
    right: '<path d="m9.5 5 7 7-7 7"/>',
    books: '<rect x="3" y="4" width="5" height="16" rx="1"/><path d="M9 4h4v16H9m6-15 4-1 3 15-4 1zM4 15h3"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m0-15a3 3 0 0 1 0 6m3 3a5 5 0 0 1 3 5"/>',
    sliders: '<path d="M3 6h6m5 0h7M3 12h11m5 0h2M3 18h2m5 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="7" cy="18" r="2"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>'
  };
  for (const host of document.querySelectorAll('[data-icon]')) {
    host.innerHTML = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths[host.dataset.icon] + '</svg>';
  }

  const carousel = document.querySelector('#slides');
  const stage = carousel.querySelector('.slide-stage');
  const visual = document.querySelector('#visual');
  const cover = visual.querySelector('img');
  const heading = document.querySelector('#slide-title');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let transition;
  let selected = 0;

  function markCurrent(selector, matches, value) {
    for (const el of document.querySelectorAll(selector)) {
      if (matches(el)) el.setAttribute('aria-current', value);
      else el.removeAttribute('aria-current');
    }
  }

  function show(index, { updateUrl = false, announce = true } = {}) {
    const slide = slides[index];
    if (index !== selected && motion.matches && stage.animate) {
      transition?.cancel();
      transition = stage.animate([{ opacity: .55, transform: 'translateX(6px)' }, { opacity: 1, transform: 'none' }], {
        duration: 190, easing: 'ease-out'
      });
    }
    selected = index;
    carousel.dataset.active = slide.id;
    document.querySelector('#slide-topic').textContent = slide.topic;
    heading.firstElementChild.textContent = slide.title[0];
    heading.lastElementChild.textContent = slide.title[1];
    document.querySelector('#slide-body').textContent = slide.body;
    document.querySelector('#current-number').textContent = String(index + 1).padStart(2, '0');
    document.querySelector('#learn-link').hidden = index !== 0;
    if (index === 0) visual.replaceChildren(cover);
    else visual.innerHTML = GuideExamples.render(slide.id);
    markCurrent('.ticks button, .chapter', el => el.dataset.select === slide.id, 'step');
    markCurrent('[data-nav]', el => el.dataset.nav === (index === 0 ? 'intro' : 'guide'), 'page');
    if (announce) {
      document.querySelector('#announce').textContent = (index + 1) + ' / ' + slides.length + ' · ' + slide.title.join(' ');
    }
    if (updateUrl && location.hash !== '#' + slide.id) {
      try { history.replaceState(null, '', '#' + slide.id); }
      catch { location.hash = slide.id; }
    }
  }

  function fromHash(announce) {
    const index = slides.findIndex(slide => slide.id === location.hash.slice(1));
    show(index < 0 ? 0 : index, { announce });
  }

  function shift(amount) {
    show((selected + amount + slides.length) % slides.length, { updateUrl: true });
  }

  document.addEventListener('click', event => {
    const target = event.target.closest('[data-select], [data-shift]');
    if (!target || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (target.hasAttribute('data-shift')) {
      shift(Number(target.dataset.shift));
      return;
    }
    event.preventDefault();
    show(slides.findIndex(slide => slide.id === target.dataset.select), { updateUrl: true });
    if (target.matches('.chapter, #learn-link')) {
      carousel.focus({ preventScroll: true });
      if (carousel.getBoundingClientRect().top < 0) {
        carousel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    }
  });

  carousel.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    switch (event.key) {
      case 'ArrowLeft': shift(-1); break;
      case 'ArrowRight': shift(1); break;
      case 'Home': show(0, { updateUrl: true }); break;
      case 'End': show(slides.length - 1, { updateUrl: true }); break;
      default: return;
    }
    event.preventDefault();
  });

  let touchStart = null;
  stage.addEventListener('touchstart', event => {
    touchStart = event.touches.length === 1 && !event.target.closest('a, button') ? event.touches[0] : null;
  }, { passive: true });
  stage.addEventListener('touchcancel', () => { touchStart = null; });
  stage.addEventListener('touchend', event => {
    if (!touchStart) return;
    const dx = event.changedTouches[0].clientX - touchStart.clientX;
    const dy = event.changedTouches[0].clientY - touchStart.clientY;
    touchStart = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) shift(dx < 0 ? 1 : -1);
  }, { passive: true });

  window.addEventListener('hashchange', () => fromHash(true));
  fromHash(false);
})();
