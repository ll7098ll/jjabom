(() => {
  'use strict';

  function paper(title, content) {
    return `<figure class="guide-example">
      <figcaption class="ge-caption"><strong>${title}</strong><span class="ge-example-label">예시</span></figcaption>
      <div class="ge-content">${content}</div>
    </figure>`;
  }

  const register = paper('학년별 학급 수', `
    <ul class="ge-grades" aria-label="학년별 전체 학급 수 예시">
      ${[2, 2, 4, 3, 2, 2].map((count, i) => `<li><span>${i + 1}학년</span><strong>${count}개 반</strong></li>`).join('')}
    </ul>
    <p class="ge-register-subjects">학교 전체 <strong>15개 학급</strong></p>`);

  const calendar = paper('4학년 2반 생태 체험 · 4월 8일 2교시', `
    <table class="ge-assignment"><thead><tr><th scope="col">교과</th><th scope="col">교과 시수 변동</th></tr></thead>
      <tbody><tr><th scope="row">과학</th><td>−1차시</td></tr><tr><th scope="row">창의적 체험활동</th><td>+1차시</td></tr></tbody>
    </table>`);

  const hours = paper('4학년 1학기 교과별 시수표', `
    <table class="ge-assignment"><thead><tr><th scope="col">교과</th><th scope="col">목표</th><th scope="col">편성</th><th scope="col">차이</th></tr></thead>
      <tbody><tr><th scope="row">국어</th><td>102</td><td>102</td><td>0</td></tr><tr><th scope="row">수학</th><td>68</td><td>67</td><td>−1</td></tr></tbody>
    </table>`);

  const assign = paper('김서연 선생님의 담당 수업', `
    <table class="ge-assignment" aria-label="학급과 담당 과목 및 주당 시수">
      <thead><tr><th scope="col">학급</th><th scope="col">과목</th><th scope="col">주당 시수</th></tr></thead>
      <tbody>
        <tr><th scope="row">3학년 1반</th><td><span class="ge-subject ge-english">영어</span></td><td>2차시</td></tr>
        <tr><th scope="row">4학년 1반</th><td><span class="ge-subject ge-music">음악</span></td><td>2차시</td></tr>
      </tbody>
    </table>`);

  const weekdays = ['월', '화', '수', '목', '금'];
  const slotRows = [1, 2, 3].map(period => {
    const cells = weekdays.map(day => {
      const chosen = (day === '화' || day === '목') && period <= 2;
      return `<td class="${chosen ? 'ge-chosen' : ''}"><span aria-hidden="true">${chosen ? '✓' : '·'}</span><span class="ge-sr">${chosen ? '선택' : '미선택'}</span></td>`;
    }).join('');
    return `<tr><th scope="row">${period}교시</th>${cells}</tr>`;
  }).join('');
  const rules = paper('3학년 영어 배정 조건', `
    <p class="ge-rule-label"><span aria-hidden="true">✓</span> 선택 시간에만 배정</p>
    <table class="ge-slots" aria-label="화요일과 목요일 1교시와 2교시를 선택한 예시">
      <thead><tr><th scope="col">교시</th>${weekdays.map(day => `<th scope="col">${day}</th>`).join('')}</tr></thead>
      <tbody>${slotRows}</tbody>
    </table>`);

  const exportsExample = paper('출력 파일과 학년도 백업', `
    <div class="ge-file">
      <span class="ge-file-icon ge-han" aria-hidden="true">한</span>
      <div><strong>한글 · HWPX</strong><p>한글에서 편집할 수 있는 표</p></div>
    </div>
    <div class="ge-file">
      <span class="ge-file-icon ge-excel" aria-hidden="true">X</span>
      <div><strong>엑셀 · XLSX</strong><p>자료를 시트로 나눈 통합 문서</p></div>
    </div>
    <div class="ge-file"><span class="ge-file-icon ge-backup" aria-hidden="true">{ }</span>
      <div><strong>학년도 백업 · JSON</strong><p>다른 기기의 짜봄에서 불러올 편성 자료</p></div>
    </div>`);

  const examples = { register, 'calendar-guide': calendar, 'hours-guide': hours, assign, rules, export: exportsExample };
  globalThis.GuideExamples = Object.freeze({
    render(key) { return Object.hasOwn(examples, key) ? examples[key] : ''; }
  });
})();
