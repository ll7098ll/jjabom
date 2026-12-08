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
    <p class="ge-register-subjects">등록 과목 <span class="ge-subject ge-english">영어</span><span class="ge-subject ge-music">음악</span></p>`);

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

  const exportsExample = paper('시간표 파일', `
    <div class="ge-file">
      <span class="ge-file-icon ge-han" aria-hidden="true">한</span>
      <div><strong>전담시간표 모음.hwpx</strong><p>전체·교사별·반별·특별실별 표</p></div>
    </div>
    <div class="ge-file">
      <span class="ge-file-icon ge-excel" aria-hidden="true">X</span>
      <div><strong>전담시간표 모음.xlsx</strong><p>시간표별 워크시트</p></div>
    </div>
    <ul class="ge-sheets" aria-label="엑셀 시트 이름 예시">
      <li>전체 시간표</li><li>교사 · 김서연</li><li>반 · 3학년 1반</li><li>특별실 · 음악실</li>
    </ul>`);

  const examples = { register, assign, rules, export: exportsExample };
  globalThis.GuideExamples = Object.freeze({
    render(key) { return Object.hasOwn(examples, key) ? examples[key] : ''; }
  });
})();
