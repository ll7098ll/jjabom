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
    { id: 'register', page: 'school', title: '올해 운영할 반과 교시를 입력해요',
      body: '학교 기본정보에서 학년도와 학교명을 정하고, 학년별 학급 수와 월~금 마지막 교시를 입력하세요. ‘저장하고 학사일정 열기’를 누르면 같은 학년도의 달력으로 이어져요.' },
    { id: 'calendar-guide', page: 'calendar', title: '한 반의 체험학습을 달력에 반영해요',
      body: '학기와 방학을 정한 뒤 체험학습 날짜에 일정을 추가하세요. 적용 범위를 ‘학급 선택’으로 두고 반과 대체할 교시·과목을 고르면 저장 전에 시수 변동을 확인할 수 있어요.' },
    { id: 'hours-guide', page: 'hours', title: '학기 목표와 시간표에 배정된 시수를 비교해요',
      body: '교과별 시수표에서 학년과 학기를 고르세요. 목표 68차시와 편성 67차시의 차이는 −1차시예요. 과목을 누르면 날짜별 근거가 열려요. 3~6학년은 ‘학교자율시간 추가’에서 운영할 과목이나 활동을 입력할 수 있어요.' },
    { id: 'assign', page: 'generator', title: '전담교사가 맡을 수업을 배정해요',
      body: '전담시간표에서 편성 학기를 고르고 ‘교사·담당 수업’을 여세요. 교사마다 담당 반, 과목, 주당 차시와 사용할 특별실을 정해요. 일정한 기간에만 방문하는 강사의 수업은 ‘기간 수업’에 입력하세요.' },
    { id: 'rules', page: 'generator', title: '가능한 시간 안에서 초안을 만들어요',
      body: '예를 들어 3학년 영어가 화·목 1~2교시에만 가능하면 ‘배정 조건’에서 네 칸을 고르고 ‘선택 시간에만 배정’을 적용하세요. ‘시간표 생성’ 후 ‘학기 시수 미리보기’로 검토하고 학사일정에 적용해요.' },
    { id: 'export', page: 'export', title: '나눠 줄 표와 이어서 편집할 자료를 준비해요',
      body: '학사 화면의 ‘내보내기’에서 자료와 대상을 고른 뒤 미리 보고 한글·엑셀로 받으세요. 전담시간표는 ‘현재 표 출력’으로 선택한 표를 받아요. 다른 기기에서 편성하려면 학교 기본정보의 ‘학년도 백업 저장’으로 JSON을 받으세요.' }
  ];

  const carousel = document.getElementById('slides');
  const stage = carousel.querySelector('.slide-stage');
  const previous = document.getElementById('guide-previous');
  const next = document.getElementById('guide-next');
  const chapterLinks = document.querySelectorAll('.chapters a');
  const homeTitle = document.title;
  const guideNav = document.querySelector('[data-guide-nav]');

  function showGuide() {
    const hash = location.hash.slice(1);
    const index = guides.findIndex(guide => guide.id === hash);
    carousel.hidden = index < 0;
    document.title = index < 0 ? homeTitle : '짜봄 · '+guides[index].title;
    if (index < 0) guideNav.removeAttribute('aria-current');
    else guideNav.setAttribute('aria-current','page');
    for (const link of chapterLinks) {
      if (link.hash === location.hash) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    }
    if (index < 0) return;
    const guide = guides[index];
    for (const link of carousel.querySelectorAll('[data-guide-page]')) link.hidden = link.dataset.guidePage !== guide.page;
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
