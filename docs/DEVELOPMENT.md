# 짜봄 개발 안내

짜봄은 학교 한 곳의 학년도 편성 자료를 브라우저에 저장하는 정적 웹 앱이다. 학교·학급·교사·특별실을 한 번 등록하면 학사일정과 학기별 전담시간표가 같은 식별자를 사용한다. 화면에 보이는 시수를 수정하려면 먼저 어떤 집계가 그 값을 만들었는지 찾는다. 학년 공통 교과 시수, 학급의 날짜별 예정 시수, 교사의 주당 배정 시수는 각각 다른 질문에 답한다.

## 1. 로컬에서 한 학년도 열기

저장소 루트에서 Python 3으로 `dist/`를 서비스한다. 이 디렉터리가 편집할 소스이자 배포할 사이트다. 별도 빌드나 패키지 설치 없이 HTML·CSS·JavaScript를 수정하고 브라우저를 새로 고칠 수 있다.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Python 명령이 `python3`인 환경에서는 위의 `python`을 바꾼다. 브라우저에서 [로컬 홈](http://127.0.0.1:8000/)을 열고 다음 순서로 작업한다. 서버는 실행한 터미널에서 `Ctrl+C`로 종료한다.

1. **학교 기본정보**에서 테스트 학년도와 학교명을 입력하고 학급·전담교사를 등록해 저장한다. 같은 학년도에 여러 학교의 자료를 시험할 때는 브라우저 프로필을 나눈다.
2. **학사일정**에서 학기·방학 경계를 정하고 **학년별 주간 시수**에서 월~금 운영 교시를 확인한다. **교과 시수 → 교육과정 시간 배당**에서 배당을 입력한 뒤, **교과별 시수표**에서 작업할 학년을 골라 목표와 편성 시수를 대조한다. 3~6학년은 이 화면의 **학교자율시간 추가**에서 운영 학기·과목 또는 활동·관련 교과(군)·차시를 입력할 수 있다.
3. **전담시간표**에서 학기를 선택하고 등록한 학급·교사의 교과별 주당 시수를 정한다. 초안을 생성해 미리본 뒤 **학사일정에 적용 → 검토한 초안 적용**을 누른다. **학급별 통합 시수**에서 그 반과 날짜를 열어 같은 수업이 나타나는지 확인한다.

| 반복 점검에 쓸 주소 | 여는 화면 |
| --- | --- |
| `school.html?year=2027` | 2027학년도 학교 기본정보 |
| `academic.html?year=2027#calendar` | 전교 달력. `#allocation`은 교육과정 시간 배당, `#report`는 교과별 시수표, `#classes`는 학급별 통합 시수 |
| `generator.html?year=2027&term=2` | 저장한 학교의 2학기 초안. 해당 학년도의 학교가 없으면 기본정보 화면으로 이동 |
| `generator.html?legacy=1` | 학교에 연결하기 전 독립 생성기. 기본 모델로 정규 주간표의 배정 조건을 실험할 때 사용 |

학교 자료를 다시 보려면 같은 브라우저 프로필과 출처(프로토콜·호스트·포트)를 사용한다. 예를 들어 같은 컴퓨터의 `localhost:8000`과 `127.0.0.1:8000`에는 별도의 자료가 저장된다.

## 2. 변경할 코드를 찾기

각 HTML은 `defer` 스크립트를 선언 순서대로 불러온다. 모듈을 이동하거나 이름을 바꾸면 해당 파일을 쓰는 HTML과 Node 테스트를 함께 확인한다. 전담 출력은 ZIP·HWPX·XLSX 작성기와 표 생성 모듈을 먼저 불러온 뒤 `timetable-exports.js`에서 출력 창을 구성하고 `app.js`에서 버튼에 연결한다.

| 작업 | 첫 진입점 | 이어서 볼 코드 |
| --- | --- | --- |
| 홈의 학년도·최근 작업·사용법 | [home.js](../dist/home.js) | [home-workspace.js](../dist/home-workspace.js)가 학년도별 최근 메뉴를 기록한다. 사용법 예시는 [guide-examples.js](../dist/guide-examples.js)에 있다. |
| 공통 탐색·로고·푸터 | [brand.css](../dist/brand.css), [footer.css](../dist/footer.css) | 각 HTML의 헤더·푸터, [로고](../dist/jjabom-logo.svg), [아이콘](../dist/jjabom-icon.svg), [개인정보 처리방침](../dist/privacy.html) |
| 학교 정보·저장·복원 | [school.js](../dist/school.js) | [school-workspace.js](../dist/school-workspace.js)가 학년도 저장 키, 공통 목록과 전담 모델 연결을 소유한다. |
| 학사일정과 일별 계산 | [academic.js](../dist/academic.js), [academic-calendar.js](../dist/academic-calendar.js) | 학기·방학 경계는 [academic-year-ranges.js](../dist/academic-year-ranges.js), 교시 조정은 [academic-school-hours.js](../dist/academic-school-hours.js), 최종 일과는 [academic-engine.js](../dist/academic-engine.js)에서 찾는다. |
| 교육과정 목표·학교자율시간 | [curriculum.js](../dist/curriculum.js), [academic-band-allocation.js](../dist/academic-band-allocation.js) | [교과별 시수표](../dist/academic-report.js)의 추가 버튼과 교육과정 시간 배당이 [같은 편집 양식](../dist/academic-autonomy-editor.js), [자율시간 집계](../dist/academic-autonomy.js)를 사용한다. |
| 정규 전담·기간·순환 수업 | [generator.html](../dist/generator.html), [app.js](../dist/app.js) | [조건 편집](../dist/settings.js), [주간 배정](../dist/engine.js), [기간 수업](../dist/visits.js), [순환 배정](../dist/rotation.js) |
| 고정·이동·교환, 비교안과 적용 전 점검 | [timetable-tools.js](../dist/timetable-tools.js) | [배치 변경·검증·이력](../dist/timetable-drafts.js), [일반 생성·비교안 공용 워커](../dist/timetable-worker.js) |
| 학사 변경 미리보기와 전교 시수 점검 | [academic-impact.js](../dist/academic-impact.js), [academic-review.js](../dist/academic-review.js) | 변경된 기간의 학년·학급 수업을 대조하고, 학년 공통 또는 학급별 통합 시수의 목표와 편성을 비교한다. |
| 전담 편집창의 미저장 변경 보호 | [editor-guard.js](../dist/editor-guard.js) | `attach(dialog, hasChanges)`가 닫기·Esc와 새로고침·탭 닫기를 보호한다. 설정·기간·순환 편집기는 변경 여부를 제공하고 닫기 버튼에서 반환된 함수를 호출한다. 저장 성공은 직접 `dialog.close()`로 닫는다. |
| 학급별·교사별·특별실별 예정 시수 | [integrated-schedule.js](../dist/integrated-schedule.js) | [학급별 보고서](../dist/academic-class-report.js)에서 반·날짜별 결과와 변경 내역을 표시하고 [학기별 학급 교시 교환](../dist/academic-class-exchange.js)을 연다. |
| 전담시간표 출력·학기 시수 미리보기 | [timetable-exports.js](../dist/timetable-exports.js) | [시간표 생성](../dist/timetable-tables.js), [담당 수업·시수표 생성](../dist/timetable-reports.js), [출력 표와 관련 내역 구성](../dist/timetable-output.js), [파일·ZIP 생성](../dist/document-files.js) |
| 학교 교육계획서 출력·입력 | [academic-exports.js](../dist/academic-exports.js) | [서식 편집기](../dist/academic-plan-form-editor.js)가 학년 교과 배정은 해당 학년의 `versions`에, 선택 서식의 추가 입력은 `plan.documentDetails`에 저장한다. [서식별 표 생성](../dist/academic-plan-forms.js) |

## 3. 저장된 자료와 이전 버전 읽기

저장은 같은 출처의 `localStorage`를 사용한다. 표시 이름을 바꿔도 연결이 이어지도록 학급·교사·특별실을 ID로 참조한다. `SchoolWorkspace.readPlan(year)`으로 학사 자료를 읽고, `syncModel(year, model, term)`으로 학교의 공통 목록과 학기 시작 시점의 교시·기본시간표를 전담 모델에 연결한다. 학년별로 반을 추가할 때 `classesToAdd`는 지정한 총 학급 수에서 부족한 반만 반환한다.

학급 관리 UI는 현재 반 수보다 작은 입력의 저장을 중단하고 개별 삭제 경로를 안내한다. `classesToAdd`의 추가 전용 동작은 유지한다. 학교 기본정보의 로고·사용법 이동은 저장·폐기·취소를 거치며, 명시적으로 폐기를 선택한 이동은 추가 브라우저 확인 없이 진행한다. 저장소 형식과 백업 형식은 바꾸지 않는다.

| 키 | 저장 범위 |
| --- | --- |
| `sigan.school.v1.<연도>` | 학교명, 학급·교사·특별실, 학년별 월~금 기본 교시, 공통 정보의 `revision` |
| `sigan.academic.v2.<연도>` | 해당 학년도의 일정, 학년별 시간표 버전, 교시 조정과 학급별 예외. 기존 `sigan.academic.v1.<연도>`도 읽는다. |
| `sigan.school.timetable.v1.<연도>.<학기>` | 초안 `model`·`result`, 비교안·이전 초안 `drafts`, 조회할 주의 월요일 `weekStart`, 장소 표시 설정 `showLocations`, 마지막 적용본 `confirmed` |
| `sigan.academic.band.v1.<첫 연도>.<낮은 학년>` | 같은 학생 집단의 2개년 배당. 2027학년도 3학년과 2028학년도 4학년은 `2027.3`을 공유한다. |
| `sigan.timetable.v1` | 독립 생성기의 1학기 모델·시간표·조회 설정과 선택적 2학기 편성안 `secondTerm` |
| `sigan.school.activeYear`, `sigan.academic.view`, `jjabom.home.last-view.v1.<연도>` | 선택 학년도, 학사 화면 연도·월, 홈에서 이어갈 최근 업무 |

**이전 학사 화면과 자료.** 학년별 기본시간표 편집 메뉴는 제거되었다. 예전 즐겨찾기 `#week`와 홈의 최근 업무 값 `week`는 교과별 시수표 `#report`로 연결한다. 학년·학급의 `versions[].week`에는 적용일별 수업 칸이 남아 있다. 기존 교과·교사 배정은 날짜별 시수, 전담 배정 가능 교시, 학급 교시 교환, 백업 복원에서 계속 읽는다. 새 학교에서는 요일별 운영 교시를 입력하고 교과가 비어 있는 칸은 미배정으로 집계한다. [학년 자료 읽기](../dist/academic-grades.js) · [학교·전담 연동](../dist/school-workspace.js)

**교사별 담당 수업.** 교사의 `assignmentMode`가 `shared`이면 공통 배정을 수정할 때 두 학기 초안에 반영한다. `separate`이면 현재 학기의 `requirements`만 수정한다. 시간표 생성기는 선택한 학기의 배정만 읽는다. 모드가 없는 이전 자료는 두 학기에 저장된 배정을 비교해 교사별 차이를 보존한다. 독립 생성기도 같은 배정 함수를 사용한다. [학교 저장소](../dist/school-workspace.js) · [독립 생성기 저장 형식](../dist/standalone-terms.js) · [학기 전환 테스트](../tests/standalone-terms.test.cjs)

독립 생성기의 `StandaloneTerms.isExample(model)`은 객체 키 순서와 기본 공통 학기 표시를 정규화해 예시 내용과 비교한다. 2학기를 새로 열 때 생긴 객체 순서 차이로 예시 표시가 사라지지 않아야 한다. 실제 담당 시수나 개별 학기 모드를 바꾸면 예시 상태를 해제한다.

**독립 생성기 자료 이전.** `importLegacy`는 독립 생성기에 저장된 각 학기의 편성안을 해당 학기의 학교 초안으로 가져온다. 학기 구분이 없던 자료는 1학기로 가져온다. 학급과 교사의 연결을 맞추고 `confirmed`는 비워 둔다. 이전 전담 모델을 읽을 때는 선택 목록인 `rooms`, `visits`가 없는 경우와 학급의 명시적 `grade`가 없는 경우도 처리한다. `gradeOf`는 예전 학급 이름인 `3학년 1반`, `3-1`에서 학년을 복원한다.

**여러 자료를 함께 저장하는 경로.** 학교 정보 수정은 두 학기의 초안·적용본과 학사 자료에서 사용 중인 ID를 확인한다. 전담 모델의 `integration.revision`이 학교 정보의 현재 수정 번호와 다르면 저장을 중단한다. `commit(entries)`는 먼저 값을 직렬화하고 쓰기 도중 용량 오류가 나면 이번에 쓴 키를 역순으로 복구한다. 다른 창에서 자료를 바꿨다는 메시지가 나오면 화면을 새로 고쳐 최신 자료에서 변경을 재현한다.

학교에 연결한 전담시간표에서 주차·장소 표시만 바꾸면 `sessionStorage`에 학년도·학기·학교 수정 번호별로 저장한다. 조회만으로 다른 탭의 편성 자료가 바뀌지 않는다. 전담 출력 창을 연 상태에서 다른 탭이 학교·학사·두 학기 편성 자료를 바꾸면 이전 표의 다운로드와 인쇄를 막는다. 학사 서식을 편집 중일 때는 입력 창을 유지하고 편집을 닫은 뒤 자료를 갱신한다.

**백업의 범위.** `sigan.school.backup.v1` JSON에는 한 학년도의 프로필, 학사 계획, 두 학기의 초안·적용본, 연결된 학년군 기록이 들어간다. 다운로드와 복원 모두 같은 검사를 거친다. `prepareRestore`는 교체 대상의 원문을 보관하고 삭제 예정인 학기·적용본·학년군을 알려 준다. 확인창에서 `apply()`를 호출하면 쓰기 직전에 원문을 대조한다. 손상된 JSON이 있으면 일반 백업을 중지한다. 사용자가 별도로 보관한 복구용 원본에는 백업 형식 식별자를 붙이지 않는다. [학년도 백업과 복원](BACKUP_AND_RESTORE.md)

`SchoolWorkspace.validateBackup`은 `bands`에 해당 학년도의 학년군 키 6개가 모두 있는지 확인한다. 사용하지 않은 기록의 명시적 `null`과 키 누락을 구분한다. 초안은 `TimetableEngine.validateDraft`로 검사해 고정 수업과 교사 한도가 충돌해도 편집할 수 있다. 적용본은 `TimetableEngine.validateSchedule(model, lessons)`로 담당 수업별 주당 시수·참조, 자원 충돌, 교시·연속 편성·요일 분산·시간 조건과 고정을 검사한다. 정규 배정이 없으면 빈 수업 배열도 유효하다.

`drafts.options`는 비교할 수업 배치 최대 세 개, `drafts.previous`는 직전 배치 또는 `null`이다. 복원 전에는 배열·식별자·교시 형식을 확인한다. 생성기를 열 때 `TimetableDrafts.history`가 현재 모델로 배치를 다시 검사한다. 공통 담당 수업 변경으로 상대 학기의 배정 결과를 비울 때는 비교안과 직전 배치도 지운다. 삭제·변경된 수업의 고정과 사라진 교사·과목의 희망 조건을 정리하고 적용본은 유지한다.

## 4. 잘못된 시수 한 칸을 추적하기

먼저 **학년도, 학기, 학급, 실제 날짜, 교시**를 기록한다. 다음 순서로 같은 칸을 좁혀 가면 어느 단계에서 결과가 달라졌는지 확인할 수 있다.

1. **달력의 수업일과 수업 칸.** `AcademicEngine`은 3월 1일부터 다음 해 2월 말까지 계산한다. `plan.secondTerm`부터 2학기다. 등교·휴업 판정에서는 학급 지정이 학년 지정에, 학년 지정이 전교 지정에 우선하고 같은 범위에서는 등교가 우선한다. 수업 요일 변경, 교시 수 조정, 행사 대체는 각각 판정한다. 서로 다른 요일이나 교시 수를 같은 날 요구하면 충돌 목록을 확인한다. 기본 공휴일이 제공되는 학년도는 2026·2027년이다. [학사 엔진](../dist/academic-engine.js) · [공휴일 데이터](../dist/academic-holidays.js)
2. **학년 공통표와 학급 예외.** 학년 공통 교과 시수표의 **편성**은 학년에 저장된 수업 칸과 공통 학사일정을 날짜별로 계산한 값이다. **목표**는 교육과정 배당과 학기 목표에서 읽는다. **학급별 통합 시수**에는 해당 반의 교시 교환·행사와 적용한 전담 수업까지 반영된다. 연간 운영 교시에는 교과 미배정 칸도 포함되므로 교과 합계가 작으면 미배정 수를 본다. [학년 집계](../dist/academic-engine.js) · [학급 집계](../dist/academic-class-report.js)
3. **초안과 적용본.** 초안을 생성하고 저장하면 해당 학기의 `model`·`result`가 바뀐다. **학사일정에 적용**에서 충돌·보류·제외와 학급별 증감을 점검하고 **검토한 초안 적용**을 누르면 두 값을 복제해 `confirmed`에 넣는다. 이후 초안을 다시 편성해도 학사 집계는 이전 적용본을 읽는다. **적용 해제**는 선택 학기의 적용본을 비우며 초안은 다시 편집할 수 있다. [생성기](../dist/app.js) · [학사 화면의 학기별 조회](../dist/academic.js)
4. **실제 날짜의 최종 수업.** `IntegratedSchedule.createProjector`는 해당 학기의 적용본과 학사 일과를 합쳐 날짜별·학급별 수업 칸을 만든다. 행사 대체, 날짜를 지정한 기간·순환 수업, 반복 전담 수업의 관계와 교사·특별실 점유를 확인한다. 제거·변경된 수업에는 `impacts`에 날짜·교시·사유가 남는다. 학생 교과는 최종 수업 한 칸을 한 번만 집계한다. 교사·특별실은 그 칸에 연결된 자원으로 따로 집계한다. [날짜별 결합 로직](../dist/integrated-schedule.js)

예를 들어 **금요일에 월요일 시간표로 수업**하면 정규 전담은 월요일 배치를 따라간다. 그 금요일 방문 수업, 교사의 불가 시간, 특별실 고정 사용은 실제 금요일을 기준으로 판정한다. 이 사례는 화면의 주간표만으로 설명하기 어렵다. 날짜별 조회와 학급 보고서에서 같은 반의 변경 사유를 대조할 수 있다. [통합 회귀 테스트](../tests/integrated-schedule.test.cjs)

학교자율시간은 목표와 편성을 나눠 검증한다. 예를 들어 3학년의 2학기에 국어 관련 활동 7차시를 추가하면, 학년군 기록에 활동을 저장하고 해당 학기를 운영 학기로 설정한다. 교과별 시수표의 학교자율시간(국어) 2학기 목표는 7차시다. 해당 교과로 편성한 날짜별 수업 칸이 하나도 없으면 편성은 0, 차이는 −7이다. 과거 연간 시수만 있는 항목은 학기 미지정으로 읽고 운영 학기를 지정하기 전까지 연간 목표에 포함한다. [학교자율시간 계산](../dist/academic-autonomy.js) · [이전 자료·학기 집계 테스트](../tests/academic-autonomy.test.cjs)

## 5. 전담 편성의 입력과 충돌 진단

한 정규 배정(`requirements`)은 학급·담당자·과목의 ID, 주당 `hours`, 선택한 `roomId`를 갖는다. 한 교사와 한 학급은 같은 슬롯에 한 번만 배정할 수 있다. 특별실의 기본 정원은 1학급이고, 강당(`kind: 'auditorium'`)은 `capacity`로 동시 사용 학급 수를 지정한다. 교사 주당 상한, 교사·학급·특별실의 불가 시간과 특별실 고정 사용도 후보를 줄인다. 고정 사용에 학급을 지정하면 그 반과 장소 한 자리를 점유한다. 학급 미지정 예약은 장소 전체를 점유한다.

특별실의 빈 시간 배정은 각 실의 `allocations`에 요일·교시와 대상 `classId` 또는 `grade`를 저장한다. 주간 전담표가 정해지면 남은 정원과 대상 학급의 시간을 확인한다. 학년 공동 사용 한 건에는 해당 학년에서 이용 가능한 한 반이 필요하다. 날짜별 표는 그날의 학사일정과 기간·순환 수업을 반영해 다시 판정한다. [특별실 빈 시간 배정](../dist/room-allocations.js)

슬롯은 **요일 인덱스 × 8 + 교시 인덱스**다. 월요일과 1교시의 인덱스가 각각 0이다. 하루 6교시 모델에서도 화요일 1교시는 8, 목요일 2교시는 25다. 정규 주간표의 상한은 8교시이고, 학사일정의 날짜별 표는 주말 등교와 9·10교시까지 표현한다.

`model.lockedLessons`는 `{requirementId, slot}` 목록이다. 탐색기는 고정한 교시를 먼저 배치하고 주당 시수와 시간대 최소 시수에 포함한다. 2차시 연속 수업은 한 묶음으로 고정·이동·교환한다. `TimetableDrafts.move`는 배치 전체를 검사하고 기존 특별실 배정이 새로 보류되는 이동을 막는다.

`model.preferences.teachers[교사ID]`의 `maxDaily`와 `maxConsecutive`는 정규 주간표의 필수 한도다. `days`와 `periods`는 0부터 시작하는 선호 요일·교시, `freePeriods`는 하루 희망 공강 수다. `subjects[과목ID]`의 `am`은 1~4교시, `pm`은 5교시부터다. `sameGrade`, `reduceMoves`, `balanceEdges`는 같은 학년 연속 배치, 이동 최소화, 첫·마지막 교시 균형을 선호한다. `TimetableEngine.quality(model, lessons)`는 적용된 희망 조건별 충족 비율을 평균해 점수와 미반영 목록을 반환한다. [고정·필수·희망 조건 테스트](../tests/timetable-preferences.test.cjs)

**시간 조건 재현 예시.** 독립 생성기 페이지의 브라우저 콘솔에서 다음 코드를 실행하면 3학년 영어가 있는 각 반에 화·목 1~2교시 중 최소 한 차시를 요구한다. 콘솔에서 만든 모델은 화면 자료에 저장되지 않는다.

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

- `only`가 겹치면 모두 충족하는 슬롯만 남는다. `minimum`은 한 반의 해당 과목을 여러 교사가 담당해도 합산하고, 시간대가 겹치는 여러 최소 조건에 같은 한 차시를 산입할 수 있다.
- `consecutive`는 하루 연속 두 교시를 한 묶음으로 편성하므로 주당 시수는 짝수다. `spreadDays`를 켜면 같은 반·과목을 하루 한 묶음까지 배정한다.
- 기간 수업은 양끝 날짜 포함이다. 예를 들어 `start='2026-04-06'`, `end='2026-04-20'`, `slot=1`은 세 번의 월요일 2교시다. 정규 주간표를 생성할 때 기간 수업의 교사와 반을 비우고, 특별실은 해당 교시의 날짜별 최대 동시 사용량만큼 자리를 비운다. 학교에 연결하면 실제 날짜의 학사 요일 변경과 행사도 확인한다. 순환 계획은 `model.rotations`에, 확정한 각 차시는 `rotationId`를 가진 하루짜리 `model.visits`에 저장한다. [기간 수업](../dist/visits.js) · [순환 수업](../dist/rotation.js)

`TimetableEngine.validate(model)`은 유효한 입력에 `null`을 반환한다. `generate`가 성공하면 `result.lessons`의 `requirementId`로 원래 배정을 찾는다. 실패하면 `result.message`와 `result.conflict`에서 교사·반·특별실·조건과 가능 교시를 확인한다. 탐색 시간은 약 1.4초다. [탐색·진단](../dist/engine.js) · [조건 회귀 테스트](../tests/time-rules.test.cjs)

학교 연동 시 `TimetableDrafts.generationModel`은 학기 중 수업이 성립하지 않는 교시를 배정별로 계산한다. 이 정보는 탐색 입력에만 붙이며 저장하지 않는다. 해당 교시를 제외한 해를 먼저 찾고, 찾지 못하면 같은 시간 예산 안에서 기존 주간 조건으로 최대 세 번 더 시도한다. 적용 전에는 날짜별 결과를 별도로 집계한다. 실제 수업이 0차시인 배정은 사용자가 확인해야 적용할 수 있다. [생성·점검 테스트](../tests/timetable-drafts.test.cjs)

## 6. 화면과 내려받은 표 대조하기

| 출력 경로 | 선택 범위와 확인점 |
| --- | --- |
| 전담 **현재 표 출력** | 선택 주, 전체·교사·학급·특별실 보기, 대상·과목 필터와 장소 표시를 반영한 표를 한글·엑셀·인쇄로 제공한다. `weekStart`가 비면 기본 주간표, 날짜가 있으면 그 월요일의 주차다. |
| 전담 **출력·내보내기 → 전담시간표 모음** | 전교·학년별·교사·강사별·반별·특별실별 표를 모든 과목 기준으로 생성한다. **편성 기준**은 초안과 적용본을 구분한다. **개별 표 선택 및 순서 변경**에서 선택한 시간표에 관련 내역을 붙인다. |
| 전담 **담당 수업**과 **교무업무 확인** | 교사별 주당 시수·학급별 배정·기간 및 순환 일정·학기 시수는 개별 서식과 **교무업무 확인용 묶음**이 같은 함수를 쓴다. **학기 시수 미리보기**와 **적용본 시수 보기**는 각각 초안과 적용본으로 **학기 시수표 모음**을 연다. |
| 학사 **내보내기·인쇄 미리보기** | **이 표만 받기**는 미리 보는 표 하나를, **선택한 표 받기**는 체크한 표를 지정한 형식(HWPX·XLSX)으로 저장한다. **표별 파일 ZIP**은 체크한 표마다 파일을 만든다. 교육계획서 본문 묶음은 순서도 바꿀 수 있다. [출력 대상과 범위](../dist/academic-exports.js) · [파일·ZIP 생성](../dist/document-files.js) |

`TimetableTables.build`는 기본 주간표와 날짜별 시간표에 수업·특별실·변경 내역을 대상별로 배분한다. 학기 경계에 걸친 주는 다른 학기 날짜에 해당 학기의 적용본을 쓴다. `TimetableOutput.report`는 선택된 표들의 변경·충돌 내역을 중복 없이 각각 한 표로 덧붙인다. **대상별 파일 ZIP**은 `TimetableOutput.individual`로 대상별 문서를 만들고 `DocumentFiles.zipReports`로 묶는다. 각 파일에는 그 시간표에 관련된 내역만 들어간다. 내역을 따로 받을 때도 `TimetableOutput.notes`를 사용한다.

학사 출력 목록에서는 **학년별 주간 시수**로 한 주의 학년별 운영 차시를, **학교자율시간 편성표**로 3~6학년의 활동과 목표 시수를 확인한다. 삭제된 **학년별 기본시간표**는 개별 출력 대상에서도 제외되었다. 전담 생성기의 **기본 주간표**는 학기별 전담 수업 배치를 출력한다.

`AcademicExports.statusNote(plan, term)`은 여름·겨울방학의 시작일과 종료일을 확인한다. 1학기만 다루는 표는 여름방학만 검사한다. 연간 총계가 있는 `gradeWeeklyPlan`은 1학기를 선택해도 두 방학을 모두 검사한다. `withPlanStatus`는 미입력 기간이 있으면 표의 부제에 잠정 안내를 붙인다. 미리보기·인쇄·HWPX·XLSX가 같은 표 데이터를 사용한다. 다른 창의 변경 감지를 위해 파일 생성 직전과 ZIP 묶음 작성 후에 자료를 다시 대조한다. [잠정 자료 테스트](../tests/academic-export-status.test.cjs) · [출력창 테스트](../tests/academic-session.test.cjs)

교육청 서식은 `academic-exports.js`의 `office7`, `office8`, `office9`에서 자료·대상별 표 배열을 만든다. 자료 7은 선택 학년도의 세 학년군 기준표와 선택한 학년군의 두 학년별 배당표를 담는다. 본교 시수 합계와 기준 대비 증감은 교과군 단위로 계산하며, 이전 자료에 교과군 합계만 있으면 그 값을 보존한다. [자료 7 표 생성](../dist/academic-office-allocation.js) · [미입력·0차시·이전 합계 검증](../tests/academic-office-allocation.test.cjs)

자료 8은 전교 행사, 학기·월별 수업 일수, 학년별 요일 시수의 세 표다. 자료 9는 여기에 학기별 주간표 두 개와 연간 합계표를 추가한다. 학기 경계에 걸친 달은 날짜의 소속 학기에 따라 나눈다. 월 경계에 걸친 한 주는 주중 날짜가 많은 달에 한 번만 싣고, 주말 수업이 있는 학기는 해당 요일의 날짜와 시수도 집계한다. 주간표를 수정하면 학년별 주당 시수의 합을 같은 학기의 총 운영 시수와 대조한다. [자료 8·9 표 생성](../dist/academic-office-calendar.js) · [학기·월 경계와 주말 수업 검증](../tests/academic-office-calendar.test.cjs)

`AcademicOfficeLayout.grid(table)`는 `office.headerRows`와 `office.merges`를 머리글·본문 셀의 위치와 병합 범위로 바꾼다. 미리보기·인쇄, HWPX, XLSX가 같은 결과를 사용한다. 본문 병합 범위에는 첫 칸에 값을 두고 나머지 칸은 비운다. `office.continuePage`는 이어지는 표의 인쇄·HWPX 쪽 나눔을 제어하며, XLSX는 표마다 시트를 만든다. [공통 표 레이아웃](../dist/academic-office-layout.js) · [HWPX 병합·쪽 설정 검증](../tests/test_hwpx.py) · [XLSX 병합·인쇄 설정 검증](../tests/test_xlsx.py)

표 내용이 이미 미리보기에서 잘못됐다면 집계·필터부터 확인한다. 미리보기는 맞고 파일만 다르면 작성기에 넘긴 `tables`를 확인한다. HWPX의 실제 표와 쪽 나눔은 `Contents/section0.xml`부터 확인한다. 표의 용지 방향이 달라 구역이 나뉘면 다음 `section*.xml`도 확인한다. XLSX의 시트 순서·셀·문자열은 `xl/workbook.xml`, `xl/worksheets/`, `xl/sharedStrings.xml`에서 추적한다. 두 포맷 모두 브라우저가 ZIP 패키지를 만들어 내려준다. [HWPX 작성기](../dist/hwpx.js) · [XLSX 작성기](../dist/xlsx.js) · [ZIP 작성기](../dist/zip.js)

## 7. 테스트와 배포

저장소 루트에서 다음 두 명령을 실행한다. Node.js는 CI와 같은 24 버전을 기준으로 한다. Python 테스트는 외부 라이브러리 없이 실행된다. 출력 테스트는 `node`를 호출해 실제 파일을 만들고 ZIP·XML 구조를 검사한다. 화면 테스트는 모든 HTML의 짜봄 제목, 로고, 공통 메뉴와 푸터를 점검한다. [공통 화면 테스트](../tests/test_page_brand.py)

```sh
node --test
python -B -m unittest discover -s tests -p "test_*.py" -v
```

- 저장·복원 변경은 이전 모델, 두 학기 적용본의 시수와 참조, 학년군 기록 누락, 저장 용량 오류 시 복구를 검사한다. [학교 저장소](../tests/school-workspace.test.cjs) · [학사 화면 갱신](../tests/academic-session.test.cjs)
- 달력·시수 변경은 휴업·등교와 단축 교시, 학년군 배당, 학급 교환과 2학기 경계에서 같은 날짜를 대조한다. [학사 엔진](../tests/academic-engine.test.cjs) · [학교 교시](../tests/academic-school-hours.test.cjs) · [학년군 배당](../tests/academic-band-allocation.test.cjs) · [통합 결과](../tests/integrated-schedule.test.cjs)
- 전담 변경은 정규·기간·순환이 같은 반·교사·실을 요구하는 경우를 검사한다. 출력 변경은 동시 수업, 한글 파일명, 빈 표와 마지막 시트까지 확인한다. [시간 조건](../tests/time-rules.test.cjs) · [기간](../tests/visits.test.cjs) · [순환](../tests/rotation.test.cjs) · [HWPX](../tests/test_hwpx.py) · [XLSX](../tests/test_xlsx.py) · [학사 출력](../tests/test_academic_export.py)
- 전담 출력 변경은 대상별 배정, 주말·학기 경계, 학사 변경과 충돌의 중복 제거, 학기 예정 시수, 합본과 대상별 ZIP의 내용을 확인한다. [시간표](../tests/timetable-tables.test.cjs) · [업무 서식](../tests/timetable-reports.test.cjs) · [관련 내역](../tests/timetable-output.test.cjs) · [전담 출력 파일](../tests/test_timetable_export.py)
- 예시 표시 변경은 2학기 열기·저장과 실제 수업 수정, 특별실이 없던 이전 예시를 검사한다. 잠정 출력은 두 방학 미입력·한 방학 미입력·두 방학 입력 상태와 원본 표 불변성을 검사한다. [학기·예시 테스트](../tests/standalone-terms.test.cjs) · [출력 상태 테스트](../tests/academic-export-status.test.cjs)

화면이나 CSS를 바꿨으면 1절의 흐름을 브라우저에서도 재현한다. 특히 초안을 적용한 뒤 같은 학기의 조건을 다시 바꿔 학급 집계가 마지막 적용본을 읽는지 확인한다. 출력 레이아웃을 바꿨으면 실제 한글·Excel이나 인쇄 미리보기에서 긴 이름, 페이지 경계와 열 너비를 확인한다.

저장 보호·화면 크기별 배치는 [화면 가이드의 배포 전 확인 장면](UI_UX_PLAN.md#배포-전에-확인할-장면)에 따라 브라우저에서 확인한다. 편집창을 열기만 하거나 입력을 원래 값으로 되돌렸을 때는 불필요한 폐기 확인이 생기지 않아야 한다. 변경 폐기 후 저장한 원본과 키보드 초점이 유지되는지도 확인한다.

`main` 푸시 또는 **Actions → Verify and deploy Pages → Run workflow**가 배포를 시작한다. `verify` 작업은 Node 24로 `tests/*.test.cjs`, Python으로 `test_*.py`를 실행한다. 두 단계가 성공하면 `dist/`를 Pages 아티팩트로 올리고, `deploy`가 `github-pages` 환경에 게시한다. 저장소의 **Settings → Pages → Build and deployment → Source**는 **GitHub Actions**를 사용한다. [워크플로 정의](../.github/workflows/pages.yml)

배포 실패는 대상 커밋의 첫 실패 단계부터 확인한다. 테스트가 통과했는데 사이트에서 파일을 못 찾으면 아티팩트의 파일명 대소문자, HTML 상대 경로, 서비스의 `/jjabom/` 경로를 대조한다. 배포 후 홈에서 학사·전담 화면을 열고 새로 고쳐 스크립트와 로고가 모두 로드되는지 확인한다. 같은 `ll7098ll.github.io` 호스트의 프로젝트 경로끼리는 브라우저 저장소를 공유하므로 다른 프로젝트 경로에서도 기존 `sigan.*` 자료가 보일 수 있다. [운영 사이트](https://ll7098ll.github.io/jjabom/) · [저장소](https://github.com/ll7098ll/jjabom)
