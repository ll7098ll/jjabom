(() => {
  'use strict';

  const entryContext = document.getElementById('entry-context');
  const entryTitle = document.getElementById('entry-title');
  const entryDescription = document.getElementById('entry-description');
  const primary = document.getElementById('entry-primary');
  const secondary = document.getElementById('entry-secondary');
  const yearLinks = Array.from(document.querySelectorAll('a[data-year]'), link => ({
    link, path: link.getAttribute('href')
  }));

  function yearPath(path, year) {
    if (!year) return path;
    const [page, tab] = path.split('#');
    return page + '?year=' + year + (tab ? '#' + tab : '');
  }

  function refreshSchool() {
    const state = window.JjabomHomeWorkspace?.read();
    const school = state?.schoolName;
    const requestedYear = Number(new URLSearchParams(location.search).get('year'));
    const year = (school || requestedYear === state?.year) ? state.year : null;
    for (const { link, path } of yearLinks) {
      const targetYear = path === 'generator.html' && !school ? null : year;
      link.setAttribute('href', yearPath(path, targetYear));
    }
    entryContext.textContent = school ? year + '학년도' : '새 학년도 준비';
    entryTitle.textContent = school || '우리 학교부터 등록해요';
    primary.firstElementChild.textContent = '학교 기본정보 입력';
    secondary.textContent = '백업 불러오기';
    if (!school) {
      entryDescription.textContent = '학교명, 학급 수, 요일별 교시를 입력해요.';
      return;
    }
    secondary.href = yearPath('school.html', year);
    secondary.textContent = '학교 기본정보';
    if (state.recent) {
      entryDescription.textContent = '최근에 연 메뉴 · ' + state.recent.label;
      primary.href = state.recent.href;
      primary.firstElementChild.textContent = state.recent.label + ' 이어서 열기';
    } else {
      entryDescription.textContent = '저장한 학교 정보로 올해의 학사일정을 편성해요.';
      primary.href = yearPath('academic.html#calendar', year);
      primary.firstElementChild.textContent = '학사일정 열기';
    }
  }

  const guides = [
    { id: 'register', title: '과목과 학급 등록',
      body: '학교 기본정보에서 1~6학년의 학급 수와 요일별 교시 수를 입력하세요. 학사일정에서 방학과 행사를 정한 다음 전담시간표에서 담당 수업을 배정하세요.' },
    { id: 'assign', title: '담당 수업 배정',
      body: '전담시간표의 ‘전담 교사’에서 학급별 과목과 주당 시수를 정하고, 필요하면 특별실을 지정하세요. 정해진 기간만 들어가는 강사 수업은 ‘기간 수업’에서 등록하세요.' },
    { id: 'rules', title: '배정 조건 설정',
      body: '‘배정 조건’에서 3학년 영어를 고르고 화·목요일 1~2교시를 선택하세요. ‘선택 시간에만 배정’을 적용하면 그 네 칸 안에서 영어 수업을 편성해요.' },
    { id: 'export', title: '조회와 다운로드',
      body: '‘날짜별 시간표’에서 주를 고르면 그 주의 기간 수업도 보여요. 전체·교사·학급·특별실별 주간표를 한글 표나 엑셀 시트로 내려받으세요.' }
  ];

  const carousel = document.getElementById('slides');
  const stage = carousel.querySelector('.slide-stage');
  const previous = document.getElementById('guide-previous');
  const next = document.getElementById('guide-next');
  const chapterLinks = document.querySelectorAll('.chapters a');

  function showGuide() {
    const hash = location.hash.slice(1);
    const index = guides.findIndex(guide => guide.id === hash);
    carousel.hidden = index < 0;
    for (const link of chapterLinks) {
      if (link.hash === location.hash) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    }
    if (index < 0) return;
    const guide = guides[index];
    document.getElementById('slide-topic').textContent = '전담시간표 사용법';
    document.getElementById('slide-title').textContent = guide.title;
    document.getElementById('slide-body').textContent = guide.body;
    document.getElementById('guide-count').textContent = (index + 1) + ' / ' + guides.length;
    document.getElementById('visual').innerHTML = GuideExamples.render(guide.id);
    previous.href = '#' + (guides[index - 1]?.id || 'intro');
    next.href = '#' + (guides[index + 1]?.id || 'intro');
    carousel.focus({ preventScroll: true });
    carousel.scrollIntoView({ block: 'nearest' });
  }

  carousel.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    switch (event.key) {
      case 'ArrowLeft': location.hash = previous.hash; break;
      case 'ArrowRight': location.hash = next.hash; break;
      case 'Home': location.hash = 'intro'; break;
      case 'End': location.hash = 'export'; break;
      default: return;
    }
    event.preventDefault();
  });

  let touchStart;
  stage.addEventListener('touchstart', event => {
    touchStart = event.touches.length === 1 && !event.target.closest('a') ? event.touches[0] : null;
  }, { passive: true });
  stage.addEventListener('touchcancel', () => { touchStart = null; }, { passive: true });
  stage.addEventListener('touchend', event => {
    if (!touchStart) return;
    const dx = event.changedTouches[0].clientX - touchStart.clientX;
    const dy = event.changedTouches[0].clientY - touchStart.clientY;
    touchStart = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) location.hash = dx < 0 ? next.hash : previous.hash;
  }, { passive: true });

  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (link && link.hash === location.hash && !carousel.hidden &&
        !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) showGuide();
  });

  window.addEventListener('hashchange', showGuide);
  window.addEventListener('pageshow', refreshSchool);
  window.addEventListener('storage', refreshSchool);
  refreshSchool();
  showGuide();
})();
