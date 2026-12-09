<div align="center">

![짜봄 · 초등학교 학사일정·교과 시수·전담시간표](docs/assets/banner.svg)

# 짜봄

**초등학교의 학사일정, 교과별 시수, 전담교사 시간표를 한 학년도 안에서 편성합니다.**

*Academic calendars and specialist timetables for elementary schools*

[![GitHub Pages 배포](https://github.com/ll7098ll/jjabom/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/ll7098ll/jjabom/actions/workflows/pages.yml)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=222222)
![내보내기 형식](https://img.shields.io/badge/Export-HWPX%20%2B%20XLSX-4B806E?style=flat-square)

[🌐 짜봄 열기](https://ll7098ll.github.io/jjabom/) · [학교 기본정보](https://ll7098ll.github.io/jjabom/school.html) · [학사일정](https://ll7098ll.github.io/jjabom/academic.html#calendar) · [교과 시수](https://ll7098ll.github.io/jjabom/academic.html#allocation) · [전담시간표](https://ll7098ll.github.io/jjabom/generator.html) · [교사용 안내서](docs/USER_GUIDE.md)

</div>

---

## ✨ 핵심 기능

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/icons/f1.svg" width="32" align="left" hspace="10" alt="" />
      <strong>학교와 학년별 기본정보</strong><br/><br/>
      학년별 학급 수와 월~금 마지막 교시를 입력하면 주당 시수가 계산됩니다. 학사일정과 전담표에서 같은 반·교사·특별실을 사용하고, 1학기와 2학기의 전담표를 따로 편성할 수 있습니다.
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/icons/f2.svg" width="32" align="left" hspace="10" alt="" />
      <strong>연간 학사일정과 교과 시수</strong><br/><br/>
      3월부터 이듬해 2월까지 방학, 재량휴업일, 단축수업과 행사를 달력에 입력합니다. 학년별 수업일수·운영 시수를 확인하고, 기본시간표에 과목을 채워 학기 목표와 편성 시수를 대조합니다.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <img src="docs/assets/icons/f3.svg" width="32" align="left" hspace="10" alt="" />
      <strong>전담교사·강사·특별실 배정</strong><br/><br/>
      한 교사가 여러 학년과 과목을 맡을 수 있습니다. 학년·과목별 허용 시간, 교사 출장, 특별실 고정 사용을 반영하고, 기간 수업이나 여러 반을 순회하는 강사 수업도 등록합니다.
    </td>
    <td valign="top">
      <img src="docs/assets/icons/f4.svg" width="32" align="left" hspace="10" alt="" />
      <strong>교무실에서 바로 쓰는 출력물</strong><br/><br/>
      연간 학사일정과 시수표는 전교 통합본으로, 전담 주간표는 전체·교사·학급·특별실별 표로 내보냅니다. 한글에서는 표를 편집하고, 엑셀에서는 시트별로 확인할 수 있습니다.
    </td>
  </tr>
</table>

## 🗓️ 한 학년도 편성하기

1. 홈의 **학교 기본정보 입력**에서 학년도, 학교명, 학년별 학급 수와 요일별 교시를 입력하고 **저장하고 학사일정 열기**를 누릅니다. 교사와 특별실은 나중에 추가할 수 있습니다. 다음 방문에는 저장된 학교와 최근에 연 편성 메뉴에서 이어갑니다.
2. 상단 **학사일정**에서 방학·휴업·단축수업을 달력에 반영합니다. **교과 시수**에서 학년군의 2개년 배당을 정하고 **학년별 기본시간표**에 과목을 넣습니다. 해당 학년의 **교과별 시수표 보기**에서 학기별 목표·편성·차이와 직전 수정분을 확인하세요. 휴대폰에서는 **업무 메뉴**로 세부 화면을 엽니다.
3. **전담시간표**에서 학기를 고르고 교사별 담당 반·과목·주당 차시를 지정합니다. 예를 들어 3학년 영어는 화·목 1~2교시에만 배정하고 과학실은 수요일 3교시 담임 수업에 비워 둘 수 있습니다. 한 번 방문하는 강사는 **기간 수업**, 여러 반에 목표 차시를 나눌 때는 **학급 순환 배정**에서 입력합니다.
4. **시간표 생성 → 학기 시수 미리보기**로 초안을 검토하고 **학사일정에 적용**을 누릅니다. 달력에 4학년 2반만 체험학습을 등록했다면 해당 날짜의 **학급별 변경**에서 반 이름을 눌러 반별 통합 시수와 날짜별 변동을 확인하세요.
5. 학사 자료는 **내보내기**에서 자료·대상과 필요한 기간을 고른 뒤 미리보기와 합계를 확인하고 한글·엑셀로 받거나 인쇄합니다. 전담 주간표는 원하는 주와 반을 골라 **현재 표 출력**을 사용하세요. 전교 묶음은 **한글 전체 다운로드** 또는 **엑셀 전체 다운로드**로 받습니다. 다른 기기에서 이어서 편성할 때는 **학교 기본정보 → 기존 자료 가져오기와 백업 → 학년도 백업 저장**으로 JSON 파일을 받습니다. [백업과 복원 안내](docs/BACKUP_AND_RESTORE.md)

## 🖥️ 화면 미리보기

**학사일정**에서는 방학과 학교 행사를 연간 달력에 표시하고 학년별 수업일수를 확인합니다. 아래 화면은 예시 자료입니다.

![연간 학사일정과 학년별 수업일수 예시](docs/assets/academic-calendar.png)

**전담 주간표**에서는 같은 교시에 여러 반에서 열리는 수업을 한 칸에 함께 표시합니다. 교사·학급·특별실별 보기로 전환해 해당 대상의 주간표를 확인할 수 있습니다.

![요일과 교시별 수업 배정을 보여 주는 전담 주간표 예시](docs/assets/weekly-timetable.png)

## 🔄 편성과 저장 흐름

```mermaid
flowchart LR
    S["학교 기본정보"] --> A["학사일정 · 학년별 기본시간표"]
    S --> T["학기별 전담 편성안"]
    A --> H["날짜별 수업 · 학급별 시수"]
    T -->|"학사일정에 적용"| H
    T --> W["전체 · 교사 · 학급 · 특별실 주간표"]
    H --> F["인쇄 · 한글 · 엑셀"]
    W --> F
```

학교 자료는 작업한 기기의 브라우저에 저장됩니다. 다른 기기에서는 학년도 백업 JSON으로 학교 기본정보, 학사일정, 두 학기의 전담 편성안·적용본과 연결된 학년군 배당을 이어받습니다. [기기 간 자료 이동](docs/BACKUP_AND_RESTORE.md)

펼친 책과 손글씨 ‘짜봄’ 로고를 누르면 홈으로 돌아갑니다. 각 편성 화면의 푸터에서 저장 위치를 확인하고 처리방침, 저장소, 문의 메일을 열 수 있습니다. [개인정보 처리방침](https://ll7098ll.github.io/jjabom/privacy.html) · [짜봄 GitHub 저장소](https://github.com/ll7098ll/jjabom) · [운영자에게 문의](mailto:ll7098ll@bonggokcho.com)

## 🚀 로컬 실행과 검증

저장소를 내려받고 루트에서 다음 명령을 실행한 뒤 [로컬 메인 페이지](http://127.0.0.1:8000/)를 엽니다. 배포할 소스가 `dist/`에 들어 있어 별도 빌드 과정이 없습니다.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Node.js와 Python으로 편성·시수 계산 및 문서 출력 테스트를 실행합니다.

```sh
node --test
python -B -m unittest discover -s tests -p "test_*.py" -v
```

GitHub Actions는 `main`에 변경 사항을 푸시하거나 워크플로를 수동 실행하면 편성 로직과 HWPX·XLSX 출력을 검증한 뒤 `dist/`를 GitHub Pages에 게시합니다. [짜봄 저장소](https://github.com/ll7098ll/jjabom) · [Pages 빌드와 배포 기록](https://github.com/ll7098ll/jjabom/actions/workflows/pages.yml)

## 📚 문서

| 문서 | 찾아볼 내용 |
| --- | --- |
| [교사용 안내서](docs/USER_GUIDE.md) | 학교 설정부터 학사일정·교과 배당, 강사 순환 수업, 전담표 적용과 출력까지 |
| [학년도 백업과 복원](docs/BACKUP_AND_RESTORE.md) | 다른 기기로 옮기기, 전년도 기본정보 복사, 기존 전담표 연결 |
| [개발 안내서](docs/DEVELOPMENT.md) | 화면별 소스, 편성 엔진, 브라우저 저장 구조, 테스트와 Pages 배포 |
| [짜봄 UI·UX 개편](docs/UI_UX_PLAN.md) | 공통 디자인, 화면별 편성 흐름과 검수 기준 |
| [학사일정·시수 설계안](docs/ACADEMIC_PLANNER_PLAN.md) | 연간 달력과 학년별 수업일수·시수 계산의 설계 근거 |
| [학교 통합 편성 설계안](docs/INTEGRATED_PLANNER_PLAN.md) | 학사일정과 전담표의 연결 원칙, 개발 단계와 후속 계획 |
| [GitHub Pages 워크플로](.github/workflows/pages.yml) | `main`에서 검증을 통과한 `dist/`를 게시하는 절차 |
