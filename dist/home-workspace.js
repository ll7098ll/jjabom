(() => {
  'use strict';

  const school = window.SchoolWorkspace;
  const academicViews = new Map([
    ['calendar', '학사일정'],
    ['allocation', '교과 시수 편성'],
    ['report', '교과별 시수표'],
    ['classes', '학급별 통합 시수']
  ]);
  const recentKey = year => 'jjabom.home.last-view.v1.' + year;

  function read() {
    const year = school.yearFromLocation();
    const schoolName = school.read(year)?.schoolName || '';
    let recent = null;
    try {
      const saved = schoolName && localStorage.getItem(recentKey(year));
      const view = saved === 'week' ? 'report' : saved;
      if (academicViews.has(view)) {
        recent = { label: academicViews.get(view), href: 'academic.html?year=' + year + '#' + view };
      } else if (view === 'term1' || view === 'term2') {
        const term = view === 'term2' ? 2 : 1;
        recent = { label: term + '학기 전담시간표', href: 'generator.html?year=' + year + '&term=' + term };
      }
    } catch { /* Navigation remains available when browser storage is restricted. */ }
    return { year, schoolName, recent };
  }

  window.JjabomHomeWorkspace = { read };

  const yearSelect = document.getElementById('plan-year');
  const termSelect = document.getElementById('timetable-term');
  if (!yearSelect && !termSelect) return;

  const loadedYear = school.yearFromLocation();
  const query = new URLSearchParams(location.search);
  if (query.has('legacy')) return;

  function rememberView() {
    const year = yearSelect ? Number(yearSelect.value) : loadedYear;
    const tab = location.hash.slice(1);
    const academicView = academicViews.has(tab) ? tab : 'calendar';
    document.querySelector('.jb-mast .brand').href = 'index.html?year=' + year;
    if (yearSelect) {
      const area = academicView === 'calendar' ? 'calendar' : 'hours';
      for (const link of document.querySelectorAll('.jb-primary [data-area]')) {
        if (link.dataset.area === area) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
    } else {
      document.querySelector('.jb-primary [data-area="hours"]').href = 'academic.html?year=' + year + '#allocation';
    }
    if (!school.read(year)) return;
    const timetableView = query.get('term') === '2' ? 'term2' : 'term1';
    const view = yearSelect ? academicView : timetableView;
    try {
      localStorage.setItem(recentKey(year), view);
    } catch { /* A recent link is optional; the planner can still be used. */ }
  }

  window.addEventListener('pageshow', rememberView);
  window.addEventListener('hashchange', rememberView);
  yearSelect?.addEventListener('change', rememberView);
})();
