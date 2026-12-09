const test = require('node:test');
const assert = require('node:assert/strict');
const { get, evaluate, evaluateGroups } = require('../dist/curriculum.js');

function allocationAtStandard(profile) {
  const targets = {};
  const companion = {};
  for (const group of profile.groups) {
    const ordinary = group.subjects.filter(subject => !subject.optional);
    for (const subject of ordinary) targets[subject.id] = 0;
    targets[ordinary[0].id] = Math.floor(group.hours / 2);
    companion[group.id] = group.hours - targets[ordinary[0].id];
  }
  return { targets, companion };
}

test('학년군별 공식 교과 및 창체 기준 총계와 실과 적용 학년', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(grade => get(grade, 2027).minimumTotal),
    [1744, 1744, 1972, 1972, 2176, 2176]);
  assert.equal(get(4, 2027).subjects.some(s => s.id === 'practical'), false);
  assert.equal(get(5, 2027).subjects.some(s => s.id === 'practical'), true);
  assert.deepEqual(get(1, 2027).groups.map(g => g.hours), [482, 256, 144, 224, 400, 238]);
  assert.deepEqual(get(5, 2027).groups.map(g => g.hours), [408, 272, 272, 340, 204, 272, 204, 204]);
});

test('20% 정수 범위와 감축할 수 없는 체육·예술의 하한', () => {
  const low = Object.fromEntries(get(2, 2027).groups.map(g => [g.id, [g.min, g.max]]));
  assert.deepEqual(low.korean, [386, 578]);
  assert.deepEqual(low.joyful, [320, 480]);
  const limits = Object.fromEntries(get(3, 2027).groups.map(g => [g.id, [g.min, g.max]]));
  assert.deepEqual(limits.korean, [327, 489]);
  assert.deepEqual(limits.creative, [164, 244]);
  assert.deepEqual(limits.pe, [204, 244]);
  assert.deepEqual(limits.arts, [272, 326]);
  assert.deepEqual(limits.english, [109, 163]);
});

test('2026년 6학년은 실제 2025년 5학년 시수를 이어 2022 학년군 기준과 비교', () => {
  const profile = get(6, 2026);
  const { targets, companion } = allocationAtStandard(profile);
  assert.equal(profile.companionApplicable, false);
  assert.equal(evaluate(profile, targets, companion).totalStatus, 'within');
  const previous = get(5, 2025);
  const { targets: firstYear, companion: secondYear } = allocationAtStandard(previous);
  assert.equal(previous.applicable, false);
  assert.equal(evaluate(previous, firstYear, secondYear).totalStatus, 'within');
  assert.equal(evaluate(previous, firstYear, secondYear).rows.find(row => row.id === 'sciences').status, 'within');
  assert.equal(evaluate(get(5, 2024), firstYear, secondYear).totalStatus, 'transition');
});

test('다른 학년 자료를 입력할 때까지 판정 보류, 명시적으로 입력한 0차시는 합산', () => {
  const profile = get(4, 2027);
  assert.equal(profile.companionYear, 2026);
  assert.equal(profile.companionGrade, 3);
  const evaluateArt = (targets, companion) =>
    evaluate(profile, targets, companion).rows.find(row => row.id === 'arts');
  assert.equal(evaluateArt({ music: 100 }, { arts: 180 }).status, 'missing');
  assert.equal(evaluateArt({ music: 100, art: 0 }, {}).status, 'missing');
  assert.equal(evaluateArt({ music: 100, art: 0 }, { arts: 160 }).status, 'under');
  assert.equal(evaluateArt({ music: 100, art: 0 }, { arts: 172 }).status, 'within');
  assert.equal(evaluateArt({ music: 100, art: 0 }, { arts: 227 }).status, 'over');
});

test('교과군 단위 배당 입력은 세부 과목 합산과 같은 기준으로 확인한다', () => {
  const profile = get(3, 2027);
  const reference = evaluate(profile, { social:101, ethics:34, korean:0 }, { society:140, korean:400 });
  const entered = evaluateGroups(profile, { society:135, korean:0 }, { society:140, korean:400 });
  assert.deepEqual(entered, reference);
  assert.equal(entered.rows.find(row => row.id === 'society').total, 275);
  assert.equal(entered.rows.find(row => row.id === 'math').status, 'missing');
});

test('학교자율시간은 관련 교과군과 총계에 한 번만 포함', () => {
  const profile = get(3, 2027);
  const { targets, companion } = allocationAtStandard(profile);
  targets.korean -= 29;
  targets['autonomy-korean'] = 29;
  const result = evaluate(profile, targets, companion);
  assert.equal(result.rows.find(r => r.id === 'korean').total, 408);
  assert.equal(result.total, 1972);
  assert.equal(result.totalStatus, 'within');
  targets.creative--;
  const reduced = evaluate(profile, targets, companion);
  assert.equal(reduced.rows.find(r => r.id === 'creative').status, 'within');
  assert.equal(reduced.totalStatus, 'under');
  assert.ok(get(2, 2027).subjects.every(s => !s.optional));
});

test('2028년 1·2학년 동시 적용과 전환기 코호트 교과군 합계', () => {
  const previous = get(1, 2027);
  const transition = get(2, 2028);
  const revised = get(1, 2028);
  assert.equal(previous.subjects.some(s => s.id === 'healthy'), false);
  assert.equal(transition.groups.find(g => g.id === 'healthy').hours, 144);
  assert.equal(revised.groups.find(g => g.id === 'joyful').hours, 256);
  assert.equal(get(2, 2027).changingIntegrated, false);
  assert.equal(revised.changingIntegrated, false);
  const targets = { korean: 244, math: 128, good: 72, wise: 112, joyful: 200, creative: 119 };
  const companion = { korean: 238, math: 128, good: 72, wise: 112, joyful: 128, healthy: 72, creative: 119 };
  const result = evaluate(previous, targets, companion);
  assert.equal(result.total, 1744);
  assert.equal(result.rows.find(r => r.id === 'healthy').status, 'transition');
  assert.equal(result.rows.find(r => r.id === 'korean').status, 'within');
  assert.equal(result.totalStatus, 'within');
  const reverse = evaluate(transition, companion, targets);
  assert.equal(reverse.total, result.total);
});
