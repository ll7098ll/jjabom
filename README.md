<div align="center">

![시간표 공방 배너](docs/assets/banner.svg)

# 시간표 공방 · Timetable Studio

**초등학교의 학사일정, 교과별 시수, 전담교사 시간표를 한 학년도 안에서 편성합니다.**

*Academic calendars and specialist timetables for elementary schools*

[![GitHub Pages 배포](https://github.com/ll7098ll/timetable-studio/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/ll7098ll/timetable-studio/actions/workflows/pages.yml)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=222222)
![내보내기 형식](https://img.shields.io/badge/Export-HWPX%20%2B%20XLSX-4B806E?style=flat-square)

[🌐 라이브 앱](https://ll7098ll.github.io/timetable-studio/) · [🏫 학교 기본정보](https://ll7098ll.github.io/timetable-studio/school.html) · [🗓️ 학사일정·시수](https://ll7098ll.github.io/timetable-studio/academic.html) · [📋 전담시간표](https://ll7098ll.github.io/timetable-studio/generator.html) · [📖 교사용 안내서](docs/USER_GUIDE.md)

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

1. **학교 기본정보**에서 학년도, 학교명, 학년별 학급 수와 요일별 교시를 입력하고 **저장하고 학사일정 열기**를 누릅니다. 담당자가 정해진 전담 수업은 교사와 특별실 이름도 미리 등록할 수 있습니다.
2. **학사일정·시수**에서 방학·휴업·단축수업을 달력에 반영합니다. **교육과정 시간 배당**에서 학년군의 2개년 배당을 정하고 **학년별 기본시간표**에 과목을 넣으면, **교과별 시수표**에 학기별 목표와 편성 시수가 나옵니다.
3. **전담시간표**에서 학기를 고르고 교사별 담당 반·과목·주당 차시를 지정합니다. 예를 들어 3학년 영어는 화·목 1~2교시에만 배정하고 과학실은 수요일 3교시 담임 수업에 비워 둘 수 있습니다. 한 번 방문하는 강사는 **기간 수업**, 여러 반에 목표 차시를 나눌 때는 **학급 순환 배정**에서 입력합니다.
4. **시간표 생성 → 학기 시수 미리보기**로 편성안을 검토하고 **학사일정에 적용**을 누릅니다. 달력에 4학년 2반만 체험학습을 등록했다면 **학급별 통합 시수**에서 그 반의 해당 날짜와 교과별 차이를 확인할 수 있습니다.
5. 교사에게 배부할 주간표는 **전담시간표**에서 주차를 고른 뒤 한글·엑셀로 다운로드합니다. 다른 기기에서 이어서 편성할 때는 **학교 기본정보 → 학년도 백업 저장**으로 JSON 파일을 받습니다. [백업과 복원 안내](docs/BACKUP_AND_RESTORE.md)

## 🖥️ 화면 미리보기

**전교 학사일정**의 예시에서는 모든 학년이 193일간 수업합니다. 요일별 교시 수가 달라 연간 운영 시수는 1학년 887차시, 6학년 1,118차시로 계산됩니다.

![2026학년도 전교 학사일정과 학년별 수업일수](docs/assets/academic-calendar.png)

**전담 주간표**의 예시 데이터에는 주 32차시가 배정되어 있습니다. 같은 교시에 열리는 수업도 학급·담당 교사와 함께 표시됩니다.

![영어·음악·과학·체육을 월~금 1~6교시에 배치한 예시 전담 주간표](docs/assets/weekly-timetable.png)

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

학교 자료는 현재 브라우저에 저장됩니다. 학년도 백업에는 학교 기본정보, 학사일정, 두 학기의 전담표와 연결된 학년군 배당이 담깁니다. [기기 간 자료 이동](docs/BACKUP_AND_RESTORE.md)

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

## 📚 문서

| 문서 | 찾아볼 내용 |
| --- | --- |
| [교사용 안내서](docs/USER_GUIDE.md) | 학교 설정부터 학사일정·교과 배당, 강사 순환 수업, 전담표 적용과 출력까지 |
| [학년도 백업과 복원](docs/BACKUP_AND_RESTORE.md) | 다른 기기로 옮기기, 전년도 기본정보 복사, 기존 전담표 연결 |
| [개발 안내서](docs/DEVELOPMENT.md) | 화면별 소스, 편성 엔진, 브라우저 저장 구조, 테스트와 Pages 배포 |
| [학사일정·시수 설계안](docs/ACADEMIC_PLANNER_PLAN.md) | 연간 달력과 학년별 수업일수·시수 계산의 설계 근거 |
| [학교 통합 편성 설계안](docs/INTEGRATED_PLANNER_PLAN.md) | 학사일정과 전담표의 연결 원칙, 개발 단계와 후속 계획 |
| [GitHub Pages 워크플로](.github/workflows/pages.yml) | `main`에서 검증을 통과한 `dist/`를 게시하는 절차 |
