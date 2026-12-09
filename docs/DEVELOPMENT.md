# 짜봄 개발 안내

[README로 돌아가기](../README.md) · [교사용 안내서](USER_GUIDE.md)

짜봄은 한 학년도의 학교 기본정보, 학사일정·교육과정 시수, 학기별 전담시간표를 브라우저에서 편성하는 정적 웹 앱이다. 배포 파일과 편집할 소스는 모두 `dist/`에 있다. HTML, CSS, JavaScript를 수정한 뒤 페이지를 새로 고치면 변경 사항을 확인할 수 있다.

## 로컬 실행

저장소 루트에서 다음 명령을 실행한다. 서버는 터미널에서 `Ctrl+C`로 종료한다. Python 실행 명령이 `python3`인 환경에서는 아래 명령의 `python`을 바꾼다.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

| 로컬 진입점 | 확인할 동작 |
| --- | --- |
| [짜봄 홈](http://127.0.0.1:8000/) | 첫 학교 입력·백업 불러오기, 최근 학년도 작업 이어가기, 편성 결과와 사용법 연결 |
| [학교 기본정보](http://127.0.0.1:8000/school.html) | 학년도 선택, 학급·교사·특별실 등록, 학년도 JSON 백업과 복원 |
| [학사일정·시수](http://127.0.0.1:8000/academic.html) | 전교 달력, 학년별 배당과 기본시간표, 전교·학급별 집계 |
| [전담시간표](http://127.0.0.1:8000/generator.html) | 주간표 생성, 기간·순환 수업, 날짜별 조회와 학기별 적용 |
| [개인정보 처리방침](http://127.0.0.1:8000/privacy.html) | 공통 푸터에서 새 탭으로 열기, 브라우저 저장·삭제와 운영자 문의 안내 |

저장 동작을 반복 검증할 때는 같은 브라우저에서 같은 주소와 포트로 접속한다. 학교 기본정보를 저장한 뒤 `generator.html?year=2027&term=2`처럼 학년도와 학기를 지정할 수 있다. 기존 독립 생성기로 들어가는 주소는 `generator.html?legacy=1`이다. `file:` 주소의 로컬 저장소 동작은 브라우저에 따라 다르다. [MDN localStorage 문서](https://developer.mozilla.org/docs/Web/API/Window/localStorage)

## 소스에서 찾을 곳

| 변경할 기능 | 관련 파일 |
| --- | --- |
| 홈, 학년도별 최근 작업과 사용법 | [index.html](../dist/index.html), [home.js](../dist/home.js), [home-workspace.js](../dist/home-workspace.js), [home.css](../dist/home.css), [guide-examples.js](../dist/guide-examples.js) |
| 짜봄 로고·아이콘, 업무 탐색, 푸터와 정보 처리 안내 | [가로 로고](../dist/jjabom-logo.svg), [탭 아이콘](../dist/jjabom-icon.svg), [brand.css](../dist/brand.css), [footer.css](../dist/footer.css), [privacy.html](../dist/privacy.html) |
| 학교 화면, 공통 목록과 학년도 자료 저장 | [school.js](../dist/school.js), [school-workspace.js](../dist/school-workspace.js) |
| 학사 화면과 학년별 자료 구성, 날짜별 수업 판정 | [academic.js](../dist/academic.js), [academic-grades.js](../dist/academic-grades.js), [academic-engine.js](../dist/academic-engine.js) |
| 달력 편집, 학기와 방학, 졸업식·종업식 | [academic-calendar.js](../dist/academic-calendar.js), [academic-periods.js](../dist/academic-periods.js), [academic-year-ranges.js](../dist/academic-year-ranges.js), [academic-year-end.js](../dist/academic-year-end.js) |
| 교과 기준, 학년군 2개년 배당, 학교자율시간 | [curriculum.js](../dist/curriculum.js), [academic-band-allocation.js](../dist/academic-band-allocation.js), [academic-autonomy.js](../dist/academic-autonomy.js) |
| 학기별 학급 수업 교환, 날짜별 전담 배정과 예정 시수 | [academic-class-exchange.js](../dist/academic-class-exchange.js), [integrated-schedule.js](../dist/integrated-schedule.js), [academic-class-report.js](../dist/academic-class-report.js) |
| 학년·전교 보고서, 자료·대상·기간 선택, 출력 미리보기 | [academic-report.js](../dist/academic-report.js), [academic-school-report.js](../dist/academic-school-report.js), [academic-export-tables.js](../dist/academic-export-tables.js), [academic-exports.js](../dist/academic-exports.js), [academic-output.css](../dist/academic-output.css) |
| 생성기 화면, 반응형 레이아웃, 인쇄 스타일 | [generator.html](../dist/generator.html), [style.css](../dist/style.css), [generator.css](../dist/generator.css) |
| 학급·교사·과목 편집, 시수와 시간 조건 입력 | [settings.js](../dist/settings.js), [settings.css](../dist/settings.css) |
| 기간 수업의 날짜 계산·충돌 확인, 등록 화면 | [visits.js](../dist/visits.js), [visit-editor.js](../dist/visit-editor.js), [visit-editor.css](../dist/visit-editor.css) |
| 강사 방문 일정과 반별 목표 차시의 순환 배정 | [rotation.js](../dist/rotation.js), [rotation-editor.js](../dist/rotation-editor.js) |
| 입력 검증, 시간 조건 판정, 배정 탐색 | [engine.js](../dist/engine.js) |
| 저장 및 복원, 필터, 시간표 렌더링, 다운로드 | [app.js](../dist/app.js) |
| 한글·엑셀 문서 구조와 ZIP 패키징 | [hwpx.js](../dist/hwpx.js), [xlsx.js](../dist/xlsx.js), [zip.js](../dist/zip.js) |

각 화면은 `defer` 스크립트를 HTML에 적힌 순서대로 실행한다. 예를 들어 `zip.js`가 공통 ZIP 작성기를 등록하고, 두 문서 작성기가 로드된 뒤 생성기의 `app.js`가 다운로드 버튼을 연결한다. 공용 모듈의 경로나 의존성을 바꿀 때는 그 모듈을 사용하는 모든 HTML의 로드 순서를 확인한다.

## 학년도 저장 구조와 백업

| 브라우저 저장 키 | 내용 |
| --- | --- |
| `sigan.school.v1.<학년도>` | 학교명, 학급·교사·특별실 ID, 학년별 월~금 교시 수, 수정 번호 `revision` |
| `sigan.academic.v2.<학년도>` | 2학기 시작일, 학년별 기본시간표 버전, 학급별 변경, 일정과 시수 설정 |
| `sigan.school.timetable.v1.<학년도>.<학기>` | 전담 편성안의 `model`, `result`, 조회 설정과 마지막 적용본 `confirmed` |
| `sigan.academic.band.v1.<첫 학년도>.<낮은 학년>` | 같은 학생이 두 해에 걸쳐 사용하는 학년군 배당. 예를 들어 2027학년도 3학년과 2028학년도 4학년은 `2027.3`을 공유한다. |
| `sigan.timetable.v1` | 독립 생성기에 저장한 주간표와 조회 설정 |
| `sigan.school.activeYear`, `sigan.academic.view` | 선택한 학교 학년도, 학사 화면에서 열었던 학년도와 달 |
| `jjabom.home.last-view.v1.<학년도>` | 저장한 학교에서 마지막으로 연 학사 메뉴 또는 1·2학기 전담 편성안 |

`SchoolWorkspace.syncModel`은 학급·교사·특별실을 학교의 ID에 맞추고 선택 학기 시작일에 유효한 기본시간표와 학년별 교시 수를 전담 모델에 연결한다. 학교 자료가 갱신되어 모델의 수정 번호가 오래되면 저장 시 새로고침을 요청한다. 학교 기본정보를 수정할 때는 양 학기의 배정과 적용본, 학사일정에서 사용 중인 학급·교사·특별실을 점검한다.

학교 기본정보 화면의 JSON 백업에는 학교 목록, 학사 계획, 두 학기의 편성안·적용본, 해당 연도와 연결된 학년군 배당이 들어간다. `SchoolWorkspace.restore`는 백업 형식 `sigan.school.backup.v1`과 학년도·학사 자료·전담표의 구조를 검사한 뒤 해당 연도에 기록한다. 여러 키를 갱신하다 저장 용량 오류가 발생하면 성공한 쓰기를 역순으로 되돌린다. 기존 독립 전담표를 가져오면 1학기 편성안에 복사하고 학급·교사 참조를 연결한다.

## 학사일정과 전담표의 결합

1. `AcademicEngine.resolveDay`가 해당 학년도 3월 1일부터 이듬해 2월 말까지 날짜별로 유효한 기본시간표와 전교·학년·학급 일정을 읽는다. 휴업·등교, 수업 요일 변경, 교시 조정과 행사 대체가 그날의 수업 칸을 결정한다.
2. 전담 생성기에서 **학사일정에 적용**하면 현재 학기의 `{model, result}`를 복사해 `confirmed`에 저장한다. 다음 편성안을 편집하는 동안 학사 화면은 마지막 적용본을 읽는다. 적용을 해제하면 학사 화면의 집계는 기본시간표와 학사일정으로 돌아간다.
3. `IntegratedSchedule.createProjector`는 학급별 날짜의 수업 칸에 학기 전담표와 그날의 기간·순환 수업을 반영한다. 날짜가 지정된 수업을 반복 주간표보다 먼저 배치하고 교사와 특별실이 겹치는지 확인한다. 휴업·단축·행사 등으로 바뀐 배정은 `impacts`에 남긴다. 날짜와 학급이 같은 최종 수업 칸을 기준으로 학생의 시수, 담당 교사와 특별실의 사용 시수를 집계한다.

예를 들어 금요일에 월요일 시간표를 운영하면 정규 전담 수업은 월요일 배치를 따라간다. 금요일 방문 수업과 교사 불가 시간, 특별실 고정 사용은 실제 금요일을 기준으로 판정한다. [통합 편성 테스트](../tests/integrated-schedule.test.cjs)

## 편성 모델과 슬롯 번호

학급 관리의 숫자 입력은 학년별 총 학급 수다. `classesToAdd(classes, counts)`는 기존 학급의 명시 학년 또는 이름에서 읽은 학년을 기준으로 부족한 반만 반환한다. 편집 화면은 새 반에만 ID를 부여하므로 기존 수업과 특별실 고정 사용이 참조하는 학급 ID가 유지된다.

| 필드 | 의미 |
| --- | --- |
| `classes`, `teachers`, `subjects` | 각 항목은 고유한 문자열 `id`와 `name`을 갖는다. 학급의 `grade`는 선택 항목이며 1~6학년을 지원한다. 교사의 `blocked`와 학급별 `classBlocked[classId]`는 수업 불가 슬롯 목록이다. |
| `requirements` | 항목 하나에 `id`, `classId`, `teacherId`, `subjectId`, 주당 시수 `hours`와 선택 항목 `roomId`를 둔다. 시수는 양의 정수다. `consecutive`를 켜면 같은 날 연속 두 교시씩 묶으며 주당 시수는 짝수여야 한다. 같은 교사 ID로 여러 학년과 과목의 배정을 등록할 수 있다. |
| `rooms` | 각 실은 `id`, `name`, 사용 불가 슬롯 `blocked`와 고정 사용 목록 `bookings`를 갖는다. 고정 사용은 사용명 `label`, 슬롯 `slot`과 선택 학급 `classId`를 가지며 같은 시간에 실과 지정 학급을 점유한다. 이전 저장 데이터에는 이 목록이 없을 수 있다. |
| `visits` | 기간 수업 목록이다. 한 건은 `{id, teacherId, role, title, classId, roomId?, start, end, slot}`로 저장한다. `teacherId`와 `classId`는 기존 담당자·학급을 참조하고 `roomId`는 선택한 특별실을 참조한다. 이전 모델에는 `visits`가 없을 수 있다. |
| `periods` | 하루 교시 수를 1~8 중에서 선택한다. 현재 교시 범위를 벗어난 슬롯은 이번 편성 후보에서 제외된다. |
| `spreadDays` | 켜면 같은 학급·과목의 수업을 하루 한 묶음까지 배정한다. 연속 2차시는 한 묶음으로 취급하며 담당 교사가 여러 명이어도 같은 학급·과목으로 계산한다. |
| `timeRules` | 학년·과목별 시간 조건 목록이다. 각 항목에는 `id`, `grade`, `subjectId`, `mode`, `slots`가 필요하다. `minimum` 모드는 최소 시수 `hours`도 받는다. |

슬롯 번호는 항상 **요일 인덱스 × 8 + 교시 인덱스**다. 월요일과 1교시의 인덱스는 각각 0이다. 하루 6교시를 선택해도 화요일 1교시는 8, 목요일 2교시는 25다. 저장된 모델에서 `grade`가 비어 있으면 `gradeOf`가 `3학년 1반`, `3-1` 같은 이름에서 학년을 읽는다. 이름으로 판별하기 어려운 학급에는 학년을 직접 지정한다.

기간 수업의 `start`와 `end`는 양끝 날짜를 포함하는 `YYYY-MM-DD` 값이다. 예를 들어 `start: '2026-04-06', end: '2026-04-20', slot: 1`이면 4월 6일·13일·20일 월요일 2교시에 열린다. 1회 수업은 시작일과 종료일이 같다. 두 기간 수업은 같은 슬롯에서 실제 수업 날짜가 겹치고 담당자·학급·특별실 중 하나 이상을 함께 쓸 때 충돌한다.

독립 생성기는 현재 정규 수업과 충돌하는 기간 수업을 등록 단계에서 안내하고, 주간표를 다시 편성할 때 기간 수업이 사용할 담당자·학급·특별실의 슬롯을 제외한다. 학교 연동 모드에서는 기간 수업이 열리는 실제 날짜에 전담표와의 중복을 판정한다. 정규 수업 배정이 없어도 기간 수업이 있으면 날짜를 선택해 주간표를 조회하고 출력할 수 있다.

다음은 3학년 각 반의 영어 수업 중 주 1차시 이상을 화·목 1~2교시에 배정하는 예다.

```js
const model = TimetableEngine.defaultModel();
model.timeRules = [{
  id: 'grade3-english-window',
  grade: 3,
  subjectId: 'english',
  mode: 'minimum',
  slots: [8, 9, 24, 25],
  hours: 1
}];
const result = TimetableEngine.generate(model);
console.log(result.ok ? result.lessons : result.message);
```

`only` 조건이 여러 개면 모두에 포함된 슬롯만 사용할 수 있다. `minimum`은 해당 과목을 배우는 각 반에 적용하며, 한 반의 여러 담당 교사가 맡은 시수를 합산한다. 두 최소 시수 조건의 시간대가 겹치면 그 시간에 편성된 한 수업을 양쪽에 산입한다.

### 탐색과 실패 진단

`TimetableEngine.validate(model)`은 입력 형태와 ID 참조를 확인해 정상 입력에 `null`을 반환한다. `generate(model)`은 학급·교사·특별실 가용 시간과 시수를 먼저 비교하고, 남은 칸이 적은 수업과 최소 시수 조건을 고려해 되돌아가기 탐색을 수행한다. 성공하면 `{ok: true, lessons}`를 반환한다. 각 수업에는 배정 원본의 `requirementId`, 담당 교사·학급·과목 ID와 `slot`이 들어 있다. 같은 교사와 같은 학급은 한 슬롯에 각각 한 번만 등장한다.

후보 순서에는 무작위 요소가 있어 동일 입력으로 여러 시간표가 나올 수 있다. 현재 구현은 약 1.4초의 탐색 예산을 최대 세 번의 시도에 나눠 사용한다. 실패하면 `{ok: false, message}`의 안내를 확인한다. 가능 시간이 부족하다고 표시되면 해당 학급과 교사의 불가 시간, 과목의 허용 시간, 요일 분산을 함께 점검한다. 제한 시간 안내가 표시되면 다시 생성해 볼 수 있다. 테스트에서는 배치 순서보다 총시수·중복·시간대 충족 여부를 단언한다.

## 저장, 조회, 파일 출력

순환 계획은 `model.rotations`에 담당자, 기간, 가능 시간, 제외일과 반별 목표 차시를 저장한다. `dist/rotation.js`는 정규 수업 및 기존 기간 수업과 충돌하는 시간을 제외하고 학급별로 순서를 돌며 자리를 찾는다. 먼저 배정된 반을 다른 가용 시간으로 옮기면 목표를 채울 수 있는 경우에도 대응한다. 확정 차시는 `rotationId`가 있는 하루짜리 `model.visits`로 저장해 주차별 조회와 출력에 반영한다.

생성기의 `weekStart`는 주차 조회의 월요일을 뜻하고 비어 있으면 기본 주간표를 연다. 복원 시 `validSavedLessons`가 수업 시수와 참조, 교사·학급·특별실 중복, 불가 시간, 연속 편성·요일 분산, 학년·과목 시간 조건을 확인한다. 설정을 저장해도 기존 시간표가 유효하면 배치를 유지한다.

`app.js`의 `buildTables`가 화면과 내보내기에 사용할 주간표를 만든다. 각 표의 `rows`는 교시 순서이고, 각 행의 `cells`는 표시할 요일마다 배열 하나를 갖는다. 요일 배열에는 동시에 열리는 수업의 `subject`, `teacher`, `className`이 들어간다. 학교 연동 모드에서 날짜를 선택하면 해당 주의 주말 등교와 학사일정상 9~10교시도 표 크기에 반영한다.

| 기능 | 동작과 점검 위치 |
| --- | --- |
| 화면과 인쇄 | 기본 주간표 또는 선택한 주에 대해 전체·교사·반·특별실 보기와 과목 필터를 반영한다. 해당 주의 기간 수업과 표 제목을 인쇄 미리보기와 대조한다. |
| 한글 전체 다운로드 | `TimetableHwpx.create({title, tables})`가 편집 가능한 HWPX 표를 만든다. 각 시간표는 새 쪽에서 시작하고 긴 표는 여러 쪽에 이어진다. 표 구조는 ZIP 안의 `Contents/section0.xml`에서 확인할 수 있다. |
| 엑셀 전체 다운로드 | `TimetableXlsx.create({title, tables})`가 표마다 시트 하나를 만든다. 시트 이름은 금지 문자, 길이, 중복을 처리하고 원래 제목은 시트 안에 적는다. 동시 수업이 많으면 같은 교시의 연속 행으로 표시한다. 시트 순서는 `xl/workbook.xml`, 셀과 문자열은 `xl/worksheets/`와 `xl/sharedStrings.xml`에서 확인한다. |

두 **전체 다운로드**는 선택한 주에 대해 등록된 교사, 반, 특별실을 모두 `buildTables`에 넘긴다. 조회 필터를 바꾼 뒤에도 전체 시간표, 교사별 시간표, 반별 시간표, 특별실별 시간표가 등록 순서대로 들어가야 한다. 날짜가 지정된 기간 수업은 해당 주에만 포함되며 수업이 없는 교사·반·특별실에도 빈 주간표가 생긴다. 기본표 편성에 실패해도 등록한 기간 수업이 있으면 날짜별 시간표를 출력할 수 있다. 이때 각 표의 부제에 기본 주간표 미편성 상태를 표시한다. 각 출력기는 브라우저에서 만든 `Blob`을 반환한다.

전담 화면의 **현재 표 출력**은 선택한 주와 조회 필터를 반영해 한글·엑셀·인쇄를 제공한다. 학사 화면에서는 `academic-exports.js`가 자료·대상·기간으로 정한 표 묶음을 미리보기, 인쇄, HWPX·XLSX에 전달한다. 표가 여러 개이면 **표 선택**으로 미리볼 한 장을 바꾼다. 전교 통합본은 학년도 전체를 담고, 자료별 한글 파일 모음은 문서를 각각 만들어 ZIP으로 묶는다. 전담표와 학사 보고서는 같은 문서 작성기를 사용한다.

## 검증 명령

저장소 루트에서 Node.js와 Python으로 실행한다. GitHub Actions는 Node.js 24를 사용한다. Python 테스트는 `node` 명령을 호출해 실제 파일을 메모리에 생성하고 표준 라이브러리로 ZIP과 XML을 검사한다.

```sh
node --test
python -B -m unittest discover -s tests -p "test_*.py" -v
```

| 변경한 부분 | 관련 테스트와 확인할 동작 |
| --- | --- |
| 학교 자료 저장·이전 | [school-workspace.test.cjs](../tests/school-workspace.test.cjs)에서 기존 자료 가져오기, 두 학기 백업 복원, 저장 실패 시 롤백을 확인한다. |
| 학사일정·시수 | [academic-engine.test.cjs](../tests/academic-engine.test.cjs), [academic-school-hours.test.cjs](../tests/academic-school-hours.test.cjs), [academic-band-allocation.test.cjs](../tests/academic-band-allocation.test.cjs)에서 일정 충돌, 학년별 운영 교시와 2개년 배당을 확인한다. |
| 날짜별 전담 수업 | [integrated-schedule.test.cjs](../tests/integrated-schedule.test.cjs)에서 2학기 시작일, 주말 등교, 행사 대체와 실제 요일의 교사·특별실 점유를 확인한다. |
| 전담 배정 | [time-rules.test.cjs](../tests/time-rules.test.cjs), [visits.test.cjs](../tests/visits.test.cjs), [rotation.test.cjs](../tests/rotation.test.cjs)에서 시간 조건·연속 편성, 기간 겹침과 반별 순환 배정을 확인한다. |
| 출력 | [test_hwpx.py](../tests/test_hwpx.py), [test_xlsx.py](../tests/test_xlsx.py), [test_academic_export.py](../tests/test_academic_export.py)에서 한글 표, 엑셀 시트, 학사 자료와 한글 이름을 가진 ZIP 내부 파일을 검사한다. |

브라우저에서는 학교 기본정보를 저장하고 한 학기의 전담표를 학사일정에 적용한 뒤, 학급별 시수와 날짜별 전담표에서 같은 수업을 찾아본다. 시간 조건을 바꿔 다시 저장하고 새로 고쳐 복원 결과를 비교한다. 출력기를 변경했다면 내려받은 파일을 한글이나 Excel에서 열어 요일 열, 긴 이름, 같은 슬롯의 여러 수업과 마지막 시간표까지 확인한다.

## GitHub Pages 배포

배포 대상은 **ll7098ll/jjabom**의 프로젝트 Pages다. 앱을 직접 여는 링크는 `/jjabom/`을 포함한다. [저장소](https://github.com/ll7098ll/jjabom) · [짜봄 서비스](https://ll7098ll.github.io/jjabom/)

`main`에 푸시하면 편성 테스트와 파일 출력 테스트가 실행된다. 둘 다 통과하면 배포 작업이 시작된다. **Actions → Verify and deploy Pages → Run workflow**에서 같은 절차를 수동 실행할 수도 있다. [워크플로 정의](../.github/workflows/pages.yml)

이 프로젝트의 Pages 배포 단위는 `main`의 `dist/` 디렉터리다. 저장소 설정의 **Settings → Pages → Build and deployment → Source**에서 **GitHub Actions**를 선택한다. 워크플로는 `dist/`의 내용을 Pages 아티팩트로 업로드하고 `github-pages` 환경에 배포한다. [GitHub Pages 워크플로 문서](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

배포 후 **Actions**에서 대상 커밋의 배포 결과와 사이트 링크를 확인한다. 프로젝트 Pages 주소는 저장소 이름 아래에 놓이므로 자산과 화면 이동에는 상대 경로를 사용한다. 홈에서 학교 기본정보를 열고 학사·전담 화면을 확인한다. 네 화면의 푸터에서 개인정보 처리방침과 **짜봄 GitHub 저장소**를 눌러 각각 새 탭으로 열리는지 확인한다. 이미지나 스크립트가 404를 반환하면 배포 아티팩트의 파일명 대소문자와 HTML의 경로를 대조한다.

이전·새 프로젝트를 모두 같은 브라우저 프로필의 `https://ll7098ll.github.io` 주소로 열면 경로가 달라도 브라우저 저장소를 공유한다. 배포 이름이 바뀌어도 기존 `sigan.*` 키와 백업 형식을 유지한다. 다른 호스트나 브라우저로 옮길 때는 학년도 JSON을 사용한다. [학년도 백업과 복원](BACKUP_AND_RESTORE.md)
