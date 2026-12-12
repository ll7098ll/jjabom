# 짜봄 전체 코드 리뷰 보고서

2026년 12월 12일 · 로컬 작업 폴더 기준

## 후속 수정 결과

**재현한 14건을 수정했다.** 아래 1~6절은 수정 전 증상과 재현 기록이다. 당시의 행 번호와 테스트 수는 검토 시점 기준이다. 이 절의 검증 결과는 배포 전 로컬 환경에서 확인했다.

| 항목 | 수정 후 동작 | 주요 회귀 테스트 |
| --- | --- | --- |
| R01·R02 | 복원한 빈 학기에 처음으로 시간표를 저장할 수 있다. 주당 상한을 초과한 초안은 복원해서 수정할 수 있다. 적용본에는 시수와 배정 검사를 그대로 적용한다. | [학기별 첫 저장](../tests/timetable-app.test.cjs) · [상한과 적용본](../tests/school-workspace.test.cjs) |
| R03·R14 | 백업 저장과 복원 모두 교사, 서식, 행사 대상, 교시와 학년군 자료를 검사한다. 원문 읽기에 실패하면 일반 백업을 중단한다. 복원 전 삭제 대상 확인, 기존 저장본 받기, 확인 중 다른 탭의 변경 감지를 추가했다. | [손상 자료와 복원 전후 원문 비교](../tests/school-workspace.test.cjs) |
| R04 | 실제 학기 중 수업할 수 있는 교시를 우선 탐색한다. 다른 조건 때문에 실제 수업이 0차시인 주간표가 남으면 사유를 표시하고 명시적인 확인을 받아야 적용한다. 학교에 연결한 기간 수업이 모두 휴업·단축으로 사라지면 등록을 막는다. | [생성 후보와 적용 확인](../tests/timetable-drafts.test.cjs) · [기간 수업](../tests/visits.test.cjs) |
| R05~R07 | 방학과 반별 행사, 학교 기본정보와 주간 교시 변경에서 새 충돌을 검사한다. 단축기는 휴업일을 건너뛰며 방학을 줄여 수업일이 다시 생길 때도 검사한다. 기존 충돌과 무관한 일정 편집은 허용한다. | [연간 기간](../tests/academic-year-ranges.test.cjs) · [학년말](../tests/academic-year-end.test.cjs) · [교시](../tests/academic-school-hours.test.cjs) |
| R08~R10 | 한 차시의 교과 미지정을 복원 후에도 유지한다. 홈의 전담 링크가 선택한 학년도를 유지한다. 학급을 지울 때 연결된 고정 예약별로 삭제·다른 반 지정·전체 사용을 선택한다. | [교과 귀속](../tests/visits.test.cjs) · [학년도 이동](../tests/timetable-app.test.cjs) · [고정 예약](../tests/timetable-settings.test.cjs) |
| R11~R13 | 날짜별 표는 등록 과목을 구별하고 요일 변경으로 빠진 수업도 배부 대상에 반영한다. 연간 합계가 있는 주간 시수표는 두 방학을 검사한다. 다른 탭에서 자료가 바뀌면 기존 미리보기에서 출력할 수 없다. | [날짜별 표와 배부 대상](../tests/timetable-tables.test.cjs) · [학사 출력](../tests/academic-session.test.cjs) |

**검증 결과** — Node 265건과 Python 23건으로 총 288건이 통과했다. 검토 시점보다 37건 늘었다. 배포용 JavaScript 59개 파일의 구문과 HTML·CSS 내부 참조를 확인했다. 메모리 저장소에서 2026~2100학년도의 기본 학교 자료를 각각 백업·복원해 일정 수가 같은지 확인했다.

별도 로컬 주소에서 가상 학교 한 곳을 저장한 뒤 새 학년도의 홈 링크 세 곳과 학교 등록 화면 도착 연도를 확인했다. 학사 출력창을 열어 둔 상태로 두 번째 탭에서 학교명을 변경하자 파일·ZIP·인쇄 버튼이 비활성화됐고, 창을 다시 열자 최신 학교명과 출력 기능이 복구됐다. 실제 학교 백업과 운영 사이트는 사용하지 않았다.

6절과 같은 방식으로 계산한 수정 후 배포 소스·테스트 130개 파일의 SHA-256 목록 요약값은 `4a65b46b22c15d3b4f403f6b747b8e3671f1ee5b91c5df575c0b9357aa13b28f`이다.

안내 일정만 바뀌면 전교 시수 재계산을 생략한다. 일반 생성 버튼과 편성안 비교는 같은 워커를 이용하고 워커를 지원하지 않는 환경에서는 기존 생성기를 사용한다. 외부 참조 여부가 불분명한 이미지와 테스트가 사용하는 출력 함수는 유지했다. 사용 절차는 [교사용 안내서](USER_GUIDE.md)와 [학년도 백업과 복원](BACKUP_AND_RESTORE.md)에 반영했다.

## 1. 결론과 수정 순서

**다음 배포 전에는 원본 보존과 백업 복구부터 고치는 것을 권고한다.** 정상 백업을 복원한 뒤 비어 있던 학기의 시간표를 저장할 수 없었다. 주당 시수 상한을 넘긴 초안이 포함되면 앱에서 내려받은 백업 자체가 복원되지 않았다. 그다음으로 급한 문제는 주간표에서 과학을 주 1차시로 배정했는데 한 학기 동안 실제 과학 전담은 0차시가 되는 경우다.

기존 자동 테스트 **251개가 모두 통과**했다. 아래 14건은 별도 시나리오로 확인했다. 여러 화면에서 같은 값을 바꾸거나 편성 자료를 저장하고 다시 여는 과정에서 문제가 집중됐다.

| 순서 | 우선순위와 범위 | 완료 판단 기준 |
| --- | --- | --- |
| 1 | P1 · R01–R03 · 원본과 백업 보호 | 복원 뒤 빈 학기의 신규 편성 및 저장이 가능하고, 실패한 초안도 수정할 수 있으며, 읽을 수 없는 파일은 쓰기 전에 거부한다. |
| 2 | P1 · R04–R07 · 수업 시수와 일정 | 실제 수업 0건을 적용 전에 알리고, 입력 화면이나 입력 순서에 따라 충돌 판정이 달라지지 않는다. |
| 3 | P2 · R08–R14 · 교과 귀속, 학년도, 장소, 배부 자료, 백업 읽기 | 반별 교과와 배부 대상이 일치하며, 다른 학년도나 누락된 자료를 의도치 않게 선택하지 않는다. |

P1은 자료 유실·복원 실패·중요한 오집계·업무 중단 가능성이 높은 항목이다. P2는 특정 조건에서 잘못된 결과나 안내를 만드는 항목이다. **P1 7건, P2 7건**이다. 아래의 동시 편집 위험과 정리 제안은 이 수에 포함하지 않았다.

**수정 전 운영 시 주의할 점**

인계 전에는 원본 기기의 자료를 유지한 채 별도 브라우저 프로필에서 백업을 시험 복원하고 비어 있던 학기의 저장까지 확인한다. 학기 적용 전에는 편성 점검의 제외 내역과 학급별 통합 시수를 함께 확인한다.

## 2. 배포 전 우선 수정할 문제

### R01 · P1 · 정상 백업을 복원하면 비어 있던 학기에 새 시간표를 저장할 수 없다

- **재현** — 가상 학교에 4학년 1반과 교사 1명을 등록하고 전담표를 한 번도 만들지 않은 상태로 백업한다. 두 학기가 모두 `null`인 정상 JSON을 복원하고 각 학기에서 영어 주 1차시를 편성한다.
- **확인 결과** — 복원 전에는 생성·저장 모두 성공했다. 복원 후에는 두 학기 모두 생성은 성공하지만 무결성 보호 오류가 발생해 저장은 실패했다. 복원기가 빈 학기를 JSON 문자열 `"null"`로 쓰고, 로더는 이를 자바스크립트 `null`로 읽는다. 화면은 키가 존재하는데 모델이 없다는 이유로 정상적인 빈 학기를 손상으로 판정한다. 앱의 실제 `restore()`와 `persist()`를 메모리 저장소에서 실행해 확인했다.
- **수정 및 회귀 기준** — 학교 연동에서 키가 없거나 값이 유효한 JSON의 `null`이면 미편성 상태로 연다. 파싱 실패와 형식 오류에는 기존 쓰기 차단을 유지한다. 양쪽 모두 비어 있거나 한쪽만 비어 있는 백업을 복원한 뒤 빈 학기에서 생성·저장·재조회가 성공하고 다른 학기 적용본이 유지돼야 한다.
- **근거** — [school-workspace.js 35](../dist/school-workspace.js#L35), [51–58](../dist/school-workspace.js#L51), [620–626](../dist/school-workspace.js#L620), [app.js 88–101](../dist/app.js#L88), [123–127](../dist/app.js#L123), [158–164](../dist/app.js#L158)

### R02 · P1 · 앱에서 받은 학년도 백업이 같은 앱에서 복원되지 않는다

- **재현** — 학교에 연결한 4학년 1반에 영어 주 5차시를 편성한다. 학교 기본정보에서 해당 교사 주당 상한을 4로 낮춘다. 전담시간표를 다시 열어 생성 실패 상태까지 저장한 후 학년도 JSON을 받아 복원한다.
- **확인 결과** — 최초 생성 성공, 변경 후 생성 실패, 실패 초안 저장 및 백업 생성은 모두 가능했다. JSON 직렬화와 재파싱 후 복원은 ‘1학기 편성안 … 상한 4차시를 넘습니다’로 중단된다. 한 초안 때문에 다른 학기와 학사일정까지 일괄 복원할 수 없다.
- **수정 및 회귀 기준** — 초안은 필드 형식과 참조 무결성을 검사하고, 수정 가능한 시수 초과는 경고로 돌린다. 적용본의 완성도 검사는 유지한다. 다운로드 전에 실제 복원기와 같은 검사를 수행하고 문제가 있어도 원본을 별도로 보존할 수 있게 한다. 정상·생성 실패·적용본이 섞인 학년도 모두 저장→JSON→복원→재조회 시험에 포함한다.
- **근거** — [app.js 572–584](../dist/app.js#L572), [612–619](../dist/app.js#L612), [engine.js 192–196](../dist/engine.js#L192), [362–363](../dist/engine.js#L362), [school-workspace.js 587–589](../dist/school-workspace.js#L587), [school.js 292–317](../dist/school.js#L292)

### R03 · P1 · 읽을 수 없는 백업이 검사를 통과한 뒤 기존 학교 자료를 교체한다

| 정상 백업에서 한 항목만 변경 | 검증 및 복원 이후 확인한 결과 |
| --- | --- |
| `plan.teachers`를 빈 객체로 변경 | 검증과 쓰기가 성공한다. 학교명이 복원본으로 바뀐 뒤 `readPlan()`이 배열의 `filter`를 호출하다 실패한다. |
| `plan.documentDetails.bell`을 빈 객체로 변경 | 복원 후 시정표 생성에서 반복할 수 없는 값이라는 오류가 발생한다. |
| 없는 반을 가리키는 학급 행사 1개 추가 | 검증을 통과한다. 저장된 행사 24개 중 학사 화면이 읽은 것은 23개다. |
| 4학년 `plan.gradeHours.base`를 모두 11교시로 변경 | 학교 프로필의 정상 값과 달라도 검사를 통과하고 연동 모델에 11이 전달된다. |

- **수정 및 회귀 기준** — 이전 버전의 생략 가능한 필드는 먼저 정상화한다. 교사·서식 배열, 교시 범위, 행사 유형별 필수값과 반 참조를 검사한다. 메모리에서 실제 조회와 주요 서식 생성까지 확인한 후 한 번에 교체한다. 오류 시 원래 학교·두 학기·연결 학년군 키가 모두 그대로인지 검증한다. 쓰기 오류를 되돌리는 기존 `commit()`은 유지한다.
- **근거** — [school-workspace.js 40–47](../dist/school-workspace.js#L40), [553–569](../dist/school-workspace.js#L553), [607–626](../dist/school-workspace.js#L607), [academic-grades.js 68–72](../dist/academic-grades.js#L68), [academic-plan-forms.js 74–76](../dist/academic-plan-forms.js#L74)

### R04 · P1 · 과학 주 1차시를 배정해도 1학기 실제 과학 전담이 0차시다

- **재현** — 2026학년도 4학년 1반에 3월 3일부터 월요일 1교시 수학을 지정한다. 과학 전담 주 1차시는 월요일 1교시에만 배정하도록 제한한다. 1학기 시간표를 생성한 뒤 편성 점검과 반별 시수를 비교한다.
- **확인 결과** — 주간표는 생성에 성공했고 배정 1/목표 1, 충돌 0건이었다. 실제 학기에는 수학 22차시, 과학 전담 0차시였다. 제외 25건 중 22건의 사유가 기본시간표 변경이었다. 제외 목록은 보이지만, 처음 적용할 학급별 증감표는 비었고 적용을 허용하는 조건을 모두 통과했다.
- **원인과 수정** — 생성기는 학기 첫날의 주간표만 읽고, 날짜별 집계는 이후에 시작한 버전까지 적용한다. 각 담당 수업 ID별로 실제 성립한 횟수를 집계해 0건인 배정을 먼저 표시한다. 이런 배정은 수정 또는 명시적 확인을 거쳐야 한다. 생성 후보를 정할 때도 학기 내 유효한 날짜가 하나라도 있는지 확인한다. 일부 휴업일만 빠지는 정상 배정은 유지한다.
- **근거** — [school-workspace.js 363–375](../dist/school-workspace.js#L363), [engine.js 520–532](../dist/engine.js#L520), [integrated-schedule.js 204–208](../dist/integrated-schedule.js#L204), [323–335](../dist/integrated-schedule.js#L323), [timetable-drafts.js 86–99](../dist/timetable-drafts.js#L86), [136–140](../dist/timetable-drafts.js#L136), [timetable-tools.js 304–332](../dist/timetable-tools.js#L304)

같은 점검을 기간 수업에도 적용할 수 있다. 휴업일 하루만 지정한 방문 수업이나 월 3교시까지만 운영하는 반의 월 6교시 단건 수업도 등록 검사를 통과한 뒤 실제로는 0차시가 됐다. 등록 단계에서 실제 수업일 수를 보여 주고 불가능한 교시를 추천에서 제외한다. [visits.js 155–188](../dist/visits.js#L155) · [visit-editor.js 151–167](../dist/visit-editor.js#L151)

### R05 · P1 · 방학과 반별 행사의 충돌이 입력 순서에 따라 달라진다

- **재현 및 결과** — 2027년 7월 23일 4학년 1반 1교시를 창체로 대체하고 여름방학을 7월 22일~8월 17일, 2학기 시작을 8월 24일로 설정한다. 연간 기간 검사는 통과하지만 7월 23일은 0교시가 되고 ‘휴업일의 수업 변경’ 충돌이 남는다. 방학을 먼저 입력하면 같은 반 행사를 거부한다. 4학년 전체 대상으로 설정해도 충돌을 감지한다.
- **수정 및 회귀 기준** — 연간 기간과 기존 학년말 검사가 학년 행만 순회한다. 학급 ID를 가진 실제 반까지 포함하는 `validationRows()`로 변경 전후의 신규 충돌을 비교한다. 방학과 종업 이후 휴업에 대해 전교·학년·학급 범위와 양쪽 입력 순서를 시험한다.
- **근거** — [academic-year-ranges.js 83–89](../dist/academic-year-ranges.js#L83), [177–179](../dist/academic-year-ranges.js#L177), [academic-year-end.js 77–101](../dist/academic-year-end.js#L77), [academic-engine.js 83–85](../dist/academic-engine.js#L83), [106–110](../dist/academic-engine.js#L106)

### R06 · P1 · 학교 기본정보에서 마지막 교시를 줄이면 기존 행사가 시수에서 빠진다

- **재현 및 결과** — 2027년 3월 8일 월요일 4학년 5교시에 창체 대체 행사를 등록한다. 학교 기본정보에서 4학년 월요일을 5→4교시로 바꾸고 저장한다. 행사 원본은 남아 있지만 창체 집계가 1→0차시가 되고 마지막 교시 초과 충돌이 생겼다. 학사일정의 주간 시수 편집기는 같은 유형의 변경을 저장 전에 검사한다.
- **수정 및 회귀 기준** — 학사 편집기의 검사 로직을 공통 함수로 분리해 학교 기본정보 저장과 전년도 복사 후 저장에도 적용한다. 새로 충돌한 날짜·학급·행사를 보여 주고, 취소 시 학교 정보와 학사 계획 모두 변경되지 않아야 한다.
- **근거** — [school.js 154–169](../dist/school.js#L154), [school-workspace.js 198–221](../dist/school-workspace.js#L198), [academic-school-hours.js 190–208](../dist/academic-school-hours.js#L190)

### R07 · P1 · 방학과 겹치는 단축기를 저장하면 다른 날짜의 일정도 저장할 수 없다

- **재현 및 결과** — R05와 같은 여름방학을 먼저 설정한다. 2027년 7월 19~23일 4학년 월~금 4교시 단축기를 저장한다. 일별 계산은 휴업일을 건너뛰므로 7월 20일은 4교시, 7월 22일은 0교시가 된다. 이후 4월 15일 전교 안내 일정을 입력하면 자체 검증은 통과하지만 달력의 추가 검사에서 7월 22일의 단축기와 방학이 겹친다는 이유로 저장을 막는다.
- **수정 및 회귀 기준** — 단축기에는 실제 수업일에만 적용한다는 규칙을 연간 기간 검증에서도 사용한다. 현재 수정이 추가하는 충돌만 저장 차단 대상으로 삼고 기존 오류는 별도로 표시한다. R05의 특정 교시 대체 행사는 계속 검사해야 한다.
- **근거** — [academic-adjustment-editor.js 157–161](../dist/academic-adjustment-editor.js#L157), [academic-engine.js 171–174](../dist/academic-engine.js#L171), [academic-calendar.js 559–568](../dist/academic-calendar.js#L559), [academic-year-end.js 63–67](../dist/academic-year-end.js#L63), [academic-year-ranges.js 83–89](../dist/academic-year-ranges.js#L83)

## 3. 기능별 추가 수정

### R08 · P2 · 순환 수업의 교과를 ‘미지정’으로 바꿔도 음악으로 집계된다

음악으로 연결한 순환 계획에서 4학년 2026년 3월 9일 1교시 한 건만 기간 수업 편집기로 열어 미지정으로 바꾼다. 저장 코드가 빈 교과 키를 생략해 상위 계획의 음악이 다시 적용된다. 메모리 실험에서 키가 없을 때 음악 1차시였고 빈 문자열을 명시했을 때는 미배정이었다.

**수정** — 변경 안 함·상속과 명시적인 해제를 구분한다. 기존 자료에서 키가 없는 경우의 의미는 보존한다. 전체 계획에서 한 차시만 해제한 뒤 재조회·집계·백업 복원까지 확인한다. [visit-editor.js 146–150](../dist/visit-editor.js#L146) · [integrated-schedule.js 52–58](../dist/integrated-schedule.js#L52) · [71–75](../dist/integrated-schedule.js#L71)

### R09 · P2 · 새 학년도 홈에서 전담시간표를 열면 이전 학년도가 열린다

**브라우저에서 직접 재현했다.** 2027학년도 가상 학교를 저장한 뒤 학교 기본정보에서 빈 2028학년도를 선택한다. 상단 로고로 홈에 돌아가면 주소는 `index.html?year=2028`이고 학교 입력 링크도 2028년을 유지한다. ‘전담시간표 열기’만 `generator.html`로 이동해 직전 활성 학교인 2027학년도가 열렸다.

**수정** — 사용자가 명시적으로 선택한 연도가 있으면 시간표 링크에도 유지한다. 해당 연도의 학교가 없을 때는 생성기의 기존 학교 등록 경로를 사용한다. 독립 예시는 별도 링크로 제공한다. 홈 상단·업무 카드·결과 바로가기를 모두 확인한다. [home.js 19–27](../dist/home.js#L19) · [school-workspace.js 19–29](../dist/school-workspace.js#L19) · [app.js 10–20](../dist/app.js#L10)

### R10 · P2 · 학급을 삭제하면 한 반의 강당 예약이 전체 예약으로 커진다

정원 2인 강당의 월요일 1교시에 3학년 1반을 고정 예약하고 2반 음악은 그 시간만 허용한다. 설정 편집기 모형에서 1반 삭제 후 예약은 남고 학급 ID가 사라졌다. 학급 미지정은 강당 전체 사용이므로 점유량이 1→2로 바뀌고 이전에 성공하던 2반 편성이 실패했다.

**수정** — 삭제 확인창에서 영향받는 고정 예약 수를 알리고 해당 예약 삭제·사용 학급 변경·전체 사용 전환 중 하나를 명시적으로 선택하게 한다. 1인 정원인 일반실과 다인 정원인 강당을 따로 시험한다. [settings.js 341–344](../dist/settings.js#L341) · [886–892](../dist/settings.js#L886) · [visits.js 73–75](../dist/visits.js#L73)

### R11 · P2 · 날짜별 시간표에 선택하지 않은 다른 영어 과목까지 나온다

‘영어 회화’와 ‘영어 독해’를 모두 교육과정 영어에 연결한다. 4학년 1반의 월 1교시 회화와 금 1교시 독해에서 회화만 선택한다. 기본표는 1차시, 2026년 3월 9일 주간 날짜표는 2차시였다. 생성한 현재 표 HWPX·XLSX에도 독해가 포함됐다.

**수정** — 정규 수업에 등록 과목 ID가 있으면 그 ID 또는 연결 원본 ID로 필터를 끝낸다. 등록 과목이 없는 기간 수업 등에 한해 교육과정 키를 보조로 쓴다. 회화 필터 결과는 1건, 영어 교과 집계는 2차시여야 한다. [timetable-tables.js 115–128](../dist/timetable-tables.js#L115) · [150–151](../dist/timetable-tables.js#L150)

### R12 · P2 · 요일을 바꾸면 수업이 없어진 교사가 변경 내역과 기본 배부 대상에서 빠진다

4학년 1반 월 1교시를 교사 M, 금 1교시를 교사 F에 배정한다. 2026년 3월 13일 금요일에 월요일 시간표를 적용하면 M은 그 주 월·금에 모두 등장한다. F의 해당 주 유일한 수업은 사라졌지만 변경 목록이 비었고 F의 표도 내용 없음으로 판정돼 빈 표 제외 시 배부 대상에서 빠졌다.

**수정** — 실제 요일의 원래 배치와 대체 요일의 배치를 대조해 빠진 수업과 들어온 수업을 각 담당자의 변경 내역에 남긴다. 같은 수업은 한 번만 집계한다. F의 배부 파일에는 금요일 수업이 없어진 사유가 있어야 한다. [integrated-schedule.js 284–287](../dist/integrated-schedule.js#L284) · [timetable-tables.js 137–147](../dist/timetable-tables.js#L137) · [timetable-output.js 25–33](../dist/timetable-output.js#L25) · [timetable-exports.js 103–106](../dist/timetable-exports.js#L103)

### R13 · P2 · 1학기 주간 시수표의 연간 총계에 겨울방학 누락 경고가 없다

2027학년도 3학년 ‘학년별 주간 시수 확보 계획’에서 1학기만 출력했다. 여름방학은 7월 24일~8월 23일로 두고 겨울방학 입력 여부만 바꿨다. 출력 모듈에서 1학기 값은 같았지만 연간 총계가 245차시 달라졌다.

| 입력 상태 | 1학기 소계 | 연간 총계 | 표의 잠정 안내 |
| --- | --- | --- | --- |
| 겨울방학 미입력 | 105일 · 546차시 | 241일 · 1,254차시 | 없음 |
| 12월 25일~이듬해 2월 29일 입력 | 105일 · 546차시 | 194일 · 1,009차시 | 없음 |

**수정** — 연간 총계가 들어가는 서식은 선택한 학기에 관계없이 두 방학을 확인한다. 화면 안내와 실제 파일의 부제에 같은 판단을 적용한다. 1학기 값만 담는 다른 서식의 경고 범위는 유지한다. [academic-plan-forms.js 57–63](../dist/academic-plan-forms.js#L57) · [academic-exports.js 13–22](../dist/academic-exports.js#L13) · [171](../dist/academic-exports.js#L171) · [270–275](../dist/academic-exports.js#L270)

### R14 · P2 · 읽기 실패가 ‘사용하지 않은 학년군’으로 백업된다

메모리 저장소에서 학년군 값 한 개를 파싱할 수 없는 JSON으로 바꿨다. `get()`이 읽기 실패와 키 부재에 모두 `null`을 반환해 백업에는 키가 존재하면서 값은 `null`인 상태가 기록됐다. 이 파일은 검사를 통과했다. 복원기는 명시적 빈 값을 대상 기록에 쓰므로 인접 학년도와 공유하는 정상 배당까지 비울 수 있다. 손상된 저장값을 가정한 시험이다.

**수정** — 백업 과정에서는 없음·정상·읽기 실패를 구분한다. 실패한 키와 연도를 알리고 불완전한 백업이 정상 자료로 복원되지 않도록 한다. 원래 키가 없을 때의 `null`과 실제 입력값 0은 계속 허용한다. [school-workspace.js 12–16](../dist/school-workspace.js#L12) · [525–528](../dist/school-workspace.js#L525) · [539–545](../dist/school-workspace.js#L539) · [620–626](../dist/school-workspace.js#L620)

## 4. 불필요한 요소와 유지할 코드

### 정리 후보

| 대상 | 확인 근거 | 권장 처리 |
| --- | --- | --- |
| [dist/planner.webp](../dist/planner.webp) | 111,364바이트로 배포 폴더에서 가장 큰 단일 파일이다. 소스·문서·테스트에 파일명 참조가 없다. | 외부 직접 링크와 원본 보관 용도를 확인한 뒤 배포 폴더에서 제외한다. 배포 묶음은 약 109 KiB 작아진다. 현재 화면이 요청하지 않으므로 페이지 로딩 절감량으로 계산하지 않는다. |
| [기존 배너](assets/banner.svg), [아이콘 f1~f4](assets/icons/) | 파일명 직접 참조가 없다. README는 밝은색·어두운색 배너를 사용한다. | 디자인 원본이면 별도 보관하고 재사용 계획이 없으면 정리한다. 이 파일들은 Pages 배포 대상 밖에 있다. |
| [학사 표의 timetable](../dist/academic-export-tables.js#L102), [보고서 build](../dist/academic-report.js#L214), [curriculumTables](../dist/academic-report.js#L398) | 배포 UI에서 직접 호출을 찾지 못했다. [표 테스트](../tests/academic-export-tables.test.cjs#L79)와 [Python 내보내기 테스트](../tests/test_academic_export.py#L168)에서는 직접 사용한다. | 실제 [내보내기 목록 생성](../dist/academic-exports.js#L25) 경로로 동일한 표를 검사한 후 외부 호환용인지 확인한다. 호출이 없다고 먼저 삭제하면 테스트가 깨진다. |
| HTML 특수문자 처리 | [학사](../dist/academic.js#L6), [시간표](../dist/app.js#L52), [설정](../dist/settings.js#L40), [기간](../dist/visit-editor.js#L6), [순환](../dist/rotation-editor.js#L4) 등 8개 파일에서 비슷한 변환을 구현한다. 빈 값 처리도 다르다. | 텍스트만 표시할 때는 `textContent`를 우선 사용한다. 템플릿이 필요한 곳은 HTML용 변환 함수를 공유하고 따옴표·한글·빈 값 테스트를 둔다. 문서 XML 변환 규칙은 별도로 유지한다. |

### 기능을 유지하면서 줄일 비용

- **안내 일정 미리보기** — 2027학년도 기본 공휴일, 30학급, 전담 없음으로 [AcademicImpact.compare](../dist/academic-impact.js#L72)를 실행했다. 1일·31일·366일 전교 안내 일정을 각각 추가했을 때 한 번씩 측정한 시간은 약 8·75·711ms였다. 세 경우 모두 시수 변화와 전담 변동이 0건이었다. 기기와 부하에 따라 달라지는 Node 실측값이다. [변경 날짜 수집](../dist/academic-impact.js#L23)에서 안내만 추가·삭제·수정한 경우는 제외한다. 수업 대체와 안내 사이의 유형 변경 및 학기 경계 이동은 계속 계산한다.
- **시간표 생성 중 화면 응답** — [편성안 비교](../dist/timetable-tools.js#L270)는 워커를 쓰지만 [일반 생성](../dist/app.js#L572)은 35ms 대기 후 메인 스레드에서 탐색한다. [엔진](../dist/engine.js#L1041)은 탐색에 약 1.4초의 시간 예산을 둔다. 실제 정지 시간을 측정한 값은 아니다. 동일한 워커 실행 코드를 공유하고 이전 요청 결과가 최근 편집본을 덮지 않는지 시험한다.
- **변경 범위가 큰 파일** — [settings.js](../dist/settings.js)에서 교사·학급·과목·특별실 삭제 후 참조 정리를 순수 함수로 분리하면 R10을 대화상자 없이 검사할 수 있다. [school-workspace.js](../dist/school-workspace.js)는 저장 키를 유지한 채 백업 검사와 학기 간 배정 동기화부터 분리한다. 학사 화면과 전담 화면이 공통으로 쓰는 계산 함수는 한 곳에서 관리한다.

### 계속 유지할 부분

- [다중 키 저장 실패 시 되돌리기](../dist/school-workspace.js#L51), [학사 저장 전 원본 대조](../dist/academic-session.js#L19), [초안과 적용본 분리](../dist/app.js#L642)는 자료 보호에 필요하다. 저장소 키와 과거 자료 변환 경로는 실제 백업 호환성을 확인하면서 유지한다.
- [부분 배치 검사와 완성 시간표 검사](../dist/engine.js#L349)는 용도가 다르다. R02를 고칠 때 적용본의 시수·제약 검사를 느슨하게 만들지 않는다.
- HWPX와 XLSX의 표 데이터 공유, 실제 ZIP·XML을 읽는 Python 테스트, [검증 성공 후에만 배포하는 작업](../.github/workflows/pages.yml#L14)은 유지한다. 현재 구조에서 대규모 프레임워크 교체보다 재현 사례를 테스트에 추가하는 편이 우선이다.

## 5. 추가 검증과 기능 제안

### 아직 실제 사고로 확인하지 않은 위험

1. **이전 학사 표 출력** — [academic.js](../dist/academic.js#L585)는 다른 탭의 변경을 감지하면 대화상자에 경고하고 새로 읽기를 미룬다. [academic-exports.js](../dist/academic-exports.js#L294)는 선택 당시 표를 보관하며 [파일·인쇄·ZIP 처리](../dist/academic-exports.js#L366)에서 최신 여부를 다시 확인하지 않는다. 이전 표를 그대로 배부할 가능성이 있다. 두 탭으로 검증하고 [전담 출력의 차단 처리](../dist/timetable-exports.js#L67)를 참고해 최신 자료로 갱신한 뒤 출력하도록 한다. 입력 중인 서식은 보존한다.
2. **복원 확인창 대기 중 변경** — [학교 화면](../dist/school.js#L317)이 복원 대상과 내용을 보여 준 뒤 [복원기](../dist/school-workspace.js#L620)가 쓰기 직전에 대상 자료가 바뀌었는지 비교하지 않는다. 다른 탭에서 그 사이 수정한 경우 바뀐 학교·학기·학년군을 다시 보여 주고 확인하도록 한다. 실제 두 탭에서의 충돌은 재현하지 않았다.

### 비용 대비 효과가 큰 기능과 테스트

| 제안 | 적용 위치 | 완료 기준 |
| --- | --- | --- |
| 백업 사전 점검과 교체 전 사본 저장 | 학교 기본정보 → 백업·복원 | 정상·미완성·손상 상태를 구분한다. 교체할 학기와 인접 학년도 배당 중 삭제될 항목 수를 보여 주고 기존 자료를 먼저 내려받을 수 있다. |
| 과목별 실제 수업 0건 경고 | 전담시간표 → 편성 점검 | 주당 배정, 학기 실제 예정 횟수, 제외 사유를 같은 행에서 보고 해당 날짜로 이동할 수 있다. |
| 변경 영향 한 곳에서 확인 | 학교 기본정보·연간 기간·주간 시수 | 새로 생긴 충돌을 반·날짜·교시별로 제시하고 원인 행사로 이동할 수 있다. |
| 화면 간 회귀 테스트 | [테스트](../tests/)와 [Pages 워크플로](../.github/workflows/pages.yml#L3) | 새 학년도 선택→홈→시간표, 백업 복원→빈 학기 첫 저장, 달력→전담 적용→출력 흐름을 검증한다. PR에서도 검증을 실행하도록 분리하고 배포는 기존의 main·수동 실행 범위로 제한한다. |

### 검토 중 변경으로 해소된 사례

초기 코드에서 독립 생성기의 2학기 하루 최대 2교시와 공통 주 11차시가 충돌할 때, 보기를 바꾸면 두 학기 교사명이 예시로 돌아가고 하루 최대 설정이 사라졌다. 검토 중 작업 폴더에서 [로딩 처리](../dist/app.js#L104)와 [저장 전 원본 비교](../dist/app.js#L158)가 변경됐다. 최종 코드에서는 동일 조건에서 사용자 교사명과 제한값 2가 유지됐다. [관련 화면 테스트](../tests/timetable-app.test.cjs#L60)도 확인했다.

한 반을 주 2회 담당할 때 같은 학년 연속 배정 점수가 0점이 되던 현상도 [평가 방식 변경](../dist/engine.js#L892) 후 다시 실행했을 때 감점이 없어졌고 [회귀 테스트](../tests/timetable-preferences.test.cjs#L175)가 추가됐다. 두 사례 모두 현재 문제 건수에서는 제외했다.

## 6. 검토 범위와 검증 기록

- **기준** — 2026-12-12 14:48 KST에 확인한 로컬 파일. Git 메타데이터가 없어 커밋 비교는 하지 않았다. 검토 중 다른 변경이 있어 파일 내용과 행 번호를 재대조했다. 배포 소스와 테스트 130개 파일의 SHA-256 목록 요약값은 `71d6840decf4a98299f452c1b2db1987421f162a1a2ff2e3b30e972ebb64058a`이다. 경로를 슬래시로 통일해 정렬하고, 각 파일의 소문자 SHA-256과 공백 두 칸, 상대 경로, LF를 이어 붙여 다시 SHA-256을 계산했다.
- **범위** — `dist/` 90개 파일 중 JavaScript 59개, CSS 22개, HTML 5개 및 이미지·로고 4개. 홈·학교·학사·전담·개인정보 화면과 저장·복원, 일정·배당·학급 예외, 생성·배정·방문·순환·특별실, 보고서·출력 코드를 검토했다. README, 안내·설계 문서 8개, 테스트, Pages 및 정적 호스팅 설정도 대조했다.
- **검사** — 모든 JavaScript 파일 구문 검사 통과. HTML의 로컬 `src`·`href` 파일 누락과 정적 ID 중복은 발견되지 않았다. 파일명 참조 검색 결과는 동적 경로나 외부 사용까지 증명하지 않는다.
- **실행** — Windows, Node.js 24.14.0, Python 3.12.10에서 아래 명령으로 Node 35파일 228건, Python 5파일 23건이 통과했다. 추가 시나리오는 이 합계에 포함하지 않았다.
- **화면 검증** — 별도 로컬 주소에서 가상 학교 1곳과 4학년 1반을 저장하고 홈·학년도 이동, 전담시간표, 학사 달력, 학급별 통합 시수, 교과 시수, 내보내기 미리보기를 확인했다. R09는 실제 브라우저에서 확인했다. 나머지는 계산 모듈, 메모리 저장소, 편집기 모형 및 생성 문서 내부 데이터로 검증했다.
- **한계** — 실제 학교 자료, 배포 서버, 한컴 한글·Excel의 인쇄 결과, 모든 모바일 해상도와 보조기기 조합은 확인하지 않았다. 공휴일과 교육과정 수치의 최신 공식 기준 적합성은 별도 검증 대상이다. 보고서 작성 과정에서 앱·테스트·배포 설정은 수정하지 않았다.

```sh
node --test --test-reporter=spec "tests/*.test.cjs"
python -B -m unittest discover -s tests -p "test_*.py"
```

<details>
<summary>부록 A · R01을 기존 시간표 화면 모형으로 재현하기</summary>

[테스트 모형](../tests/timetable-app.test.cjs#L18)의 `page()`와 함께 아래 코드를 실행했다. 현재는 생성 성공 후 원본 보호 오류가 표시되고 저장된 결과는 없다. 수정 후에는 마지막 값이 `true`여야 한다.

```js
const app = page('?year=2027&term=1')
const {SchoolWorkspace: W, TimetableEngine: T} = app.context
W.saveProfile({...W.defaultProfile(2027), schoolName:'Demo',
  classes:[{id:'c',name:'4-1',grade:4}], teachers:[{id:'t',name:'Teacher'}]})
W.restore(JSON.parse(JSON.stringify(W.backup(2027))))
const ui = app.start()
const model = ui.state().model
model.requirements = [{id:'r',classId:'c',teacherId:'t',subjectId:'english',hours:1}]
const result = T.generate(model)
console.log('R01',result.ok,ui.change(model,result,'OK'),W.loadTimetable(2027,1)?.result?.ok)
```

</details>

<details>
<summary>부록 B · R02, R03, R05를 Node 메모리 저장소에서 재현하기</summary>

프로젝트 루트에서 아래 내용을 Node 표준 입력으로 실행할 수 있다. 파일과 브라우저 저장소에 쓰지 않는다. 검토 버전은 R03에서 손상된 교사 목록을 허용하고, R05에서 기간 설정 뒤 휴업일 충돌을 반환하며, R02에서 주당 상한 초과로 복원을 거부했다.

```js
const db = new Map()
globalThis.localStorage = {
  getItem: k => db.get(k) ?? null,
  setItem: (k,v) => db.set(k,String(v)),
  removeItem: k => db.delete(k)
}
for (const name of ['academic-engine','academic-grades','academic-holidays',
  'academic-periods','academic-year-ranges','visits','engine']) require('./dist/'+name+'.js')
const W = require('./dist/school-workspace.js')
const T = globalThis.TimetableEngine
const year = 2027
W.saveProfile({...W.defaultProfile(year), schoolName:'Demo',
  classes:[{id:'c',grade:4,name:'4-1'}], teachers:[{id:'t',name:'Teacher'}]})

const broken = W.backup(year)
broken.plan.teachers = {}
function check(name, action) {
  try { console.log(name, action()) }
  catch (error) { console.log(name, error.message) }
}
check('R03', () => { W.validateBackup(broken); return 'accepted' })

const plan = W.readPlan(year)
plan.events.push({id:'trip', type:'replace', scope:'class', target:'c',
  start:'2027-07-23', title:'Trip', fromPeriod:1, toPeriod:1, subjectId:'creative'})
const candidate = AcademicYearRanges.propose(plan, {summerStart:'2027-07-22',
  summerEnd:'2027-08-17', term2Start:'2027-08-24'})
console.log('R05', candidate.error || AcademicEngine.resolveDay(
  candidate.plan, 'c', '2027-07-23').conflicts)

const m = W.syncModel(year,null,1)
m.requirements = [{id:'r',classId:'c',teacherId:'t',subjectId:'english',hours:5}]
W.saveTimetable(year,{model:m,result:T.generate(m)},1)
const profile = W.read(year)
profile.teachers[0].maxWeeklyHours = 4
W.saveProfile(profile,profile.revision)
const model = W.syncModel(year,W.loadTimetable(year,1).model,1)
W.saveTimetable(year,{model,result:T.generate(model)},1)
const backup = JSON.parse(JSON.stringify(W.backup(year)))
check('R02', () => { W.restore(backup); return 'restored' })
```

</details>
