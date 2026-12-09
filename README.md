<div align="center">

![짜봄 로고](docs/assets/banner.svg)

# 짜봄

**초등학교의 수업일을 정하고, 교과 시수를 맞추고, 전담시간표를 짜는 웹 앱**<br>
*Academic Calendar, Curriculum Hours & Specialist Timetables for Korean Elementary Schools*

[![GitHub Pages](https://img.shields.io/badge/Live-GitHub_Pages-A32A53?style=flat-square&logo=githubpages&logoColor=white)](https://ll7098ll.github.io/jjabom/)
[![HWPX · XLSX](https://img.shields.io/badge/Export-HWPX_%C2%B7_XLSX-226859?style=flat-square)](docs/EXPORT_FORMS.md)
[![검증 및 배포 상태](https://github.com/ll7098ll/jjabom/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/ll7098ll/jjabom/actions/workflows/pages.yml)

[🌐 짜봄 열기](https://ll7098ll.github.io/jjabom/) · [✨ 핵심 기능](#features) · [🚀 빠른 시작](#quick-start) · [📄 출력 서식](docs/EXPORT_FORMS.md) · [📖 교사용 안내서](docs/USER_GUIDE.md)

</div>

---

<a id="features"></a>

## ✨ 핵심 기능

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/icons/f2.svg" width="32" alt=""><br>
      <strong>학사일정과 수업일수</strong><br>
      개학·방학, 재량휴업일, 단축수업을 한 달력에 기록합니다. 한 반만 체험학습을 가는 날에는 해당 반과 교시를 지정해 수업일수와 교과 시수의 변화를 확인합니다.
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/icons/f3.svg" width="32" alt=""><br>
      <strong>학년군 시간 배당과 학급별 시수</strong><br>
      같은 학생이 두 학년에 걸쳐 배울 교과 시간을 계획합니다. 학기별 목표와 편성 시수, 과목이 비어 있는 교시를 대조하고 3~6학년 학교자율시간을 배당합니다.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/icons/f1.svg" width="32" alt=""><br>
      <strong>전담교사·학급·특별실 시간표</strong><br>
      교사별 담당 반과 주당 시수, 수업이 어려운 시간을 입력해 주간표를 생성합니다. 방문 강사의 순환 수업을 배치하고 강당 등 특별실의 빈 시간도 학년이나 반에 배정합니다.
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/icons/f4.svg" width="32" alt=""><br>
      <strong>교육계획서와 배부용 시간표</strong><br>
      학교 교육계획서 본문, 교육청 자료 7·8·9, 교사·반·특별실별 시간표를 한글(HWPX)이나 엑셀(XLSX)로 받습니다. 여러 표를 한 파일로 묶거나 표마다 파일을 나눠 ZIP으로 받을 수 있습니다.
    </td>
  </tr>
</table>

<a id="quick-start"></a>

## 🚀 빠른 시작

1. **학교 기본정보**에서 학년도, 학교명, 학년별 반 수와 요일별 마지막 교시를 입력하고 **저장하고 학사일정 열기**를 누릅니다. [학교 기본정보 열기](https://ll7098ll.github.io/jjabom/school.html)
2. **학사일정**에서 학기·방학·행사를 정하고, **교육과정 시간 배당**에서 학년군의 두 학년도 교과 시수를 입력합니다. [학사일정](https://ll7098ll.github.io/jjabom/academic.html#calendar) · [교육과정 시간 배당](https://ll7098ll.github.io/jjabom/academic.html#allocation)
3. **전담시간표**에서 교사별 담당 수업을 입력한 뒤 **시간표 생성 → 학기 시수 미리보기 → 학사일정에 적용**을 누릅니다. 이제 **학급별 통합 시수**에서 해당 반의 전담 수업과 날짜별 변경 내역을 함께 확인할 수 있습니다. [전담시간표](https://ll7098ll.github.io/jjabom/generator.html) · [학급별 통합 시수](https://ll7098ll.github.io/jjabom/academic.html#classes)

학교 자료는 작업한 브라우저에 저장됩니다. 다음 담당자에게 편성을 넘길 때는 **학교 기본정보 → 기존 자료 가져오기와 백업 → 학년도 백업 저장**에서 JSON 파일을 받으세요. [백업·복원 안내](docs/BACKUP_AND_RESTORE.md)

## 🔄 학사일정과 시간표가 만나는 지점

```mermaid
flowchart TD
    A[학교 기본정보] --> B[학사일정과 운영 교시]
    A --> C[학기별 전담시간표]
    B --> D[학급별 통합 시수]
    C -->|학사일정에 적용| D
    C --> E[교사·반·특별실별 시간표]
    B --> F[학교 교육계획서]
    G[학년군 교과 시간 배당] --> F
```

예를 들어 4학년 2반이 수요일 2교시 과학 대신 생태 체험을 간다면, 달력에서 그 반의 2교시를 창의적 체험활동으로 지정합니다. **적용 미리보기**에서 과학 1차시가 줄고 창체 1차시가 늘어나는지 확인한 뒤 저장합니다. 담임에게는 해당 반의 시수표를, 전담교사에게는 해당 주의 날짜별 시간표를 전달할 수 있습니다. [교사용 안내서](docs/USER_GUIDE.md)

| 학사일정 | 전담 주간표 |
| --- | --- |
| ![학년별 수업일수와 행사를 표시한 연간 달력](docs/assets/academic-calendar.png) | ![요일과 교시별로 동시 수업을 표시한 전담시간표](docs/assets/weekly-timetable.png) |

## 📄 필요한 표 내려받기

| 필요한 자료 | 짜봄에서 고를 항목 |
| --- | --- |
| 교육계획서에 붙일 1학기 운영표 | **학사일정 → 내보내기 → 학기별 주별 운영표**에서 대상을 **1학기**로 선택 |
| 교육계획서 본문과 학교별 서식 | **학교 교육과정 편성·운영 본문 묶음 → 작성한 선택 서식 포함**에서 표와 순서를 선택. 시정표·창체·행사·범교과·학교자율시간 중 작성한 자료를 함께 수록 |
| 담임들에게 배부할 반별 시간표 | **전담시간표 → 시간표 전체 받기**에서 반별 표와 파일 형식을 선택. **표별 파일 ZIP**으로 받으면 반마다 파일이 생김 |

[출력·내보내기 열기](https://ll7098ll.github.io/jjabom/academic.html#export) · [전체 출력 서식 목록](docs/EXPORT_FORMS.md)

## 🛠️ 로컬 실행과 저장소 구성

저장소 루트에서 다음 명령을 실행하고 [로컬 앱](http://127.0.0.1:8000/)을 엽니다.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

| 위치 | 내용 |
| --- | --- |
| [dist/](dist/) | 브라우저에서 실행하는 HTML·CSS·JavaScript. GitHub Pages에 게시되는 파일 |
| [tests/](tests/) | Node.js 편성·시수 테스트, Python 문서 출력·공개 화면 테스트 |
| [docs/](docs/) | 교사용 안내서, 출력 서식, 백업·복원과 개발 문서 |
| [pages.yml](.github/workflows/pages.yml) | `main`의 테스트가 통과하면 `dist/`를 GitHub Pages에 배포하는 워크플로 |

[개발 안내서](docs/DEVELOPMENT.md) · [학사일정·시수 계산](docs/ACADEMIC_PLANNER_PLAN.md) · [통합 편성 설계](docs/INTEGRATED_PLANNER_PLAN.md) · [교육계획서 서식 설계](docs/ELEMENTARY_SCHOOL_PLAN_FORMS.md) · [화면과 브랜드](docs/UI_UX_PLAN.md)

[개인정보 처리방침](https://ll7098ll.github.io/jjabom/privacy.html) · [문의 메일](mailto:ll7098ll@bonggokcho.com)
