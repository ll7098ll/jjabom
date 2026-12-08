<div align="center">

![시간표 공방 배너](docs/assets/banner.svg)

# 시간표 공방 · Timetable Studio

**한 교사가 여러 학년과 과목을 맡는 초등학교를 위한 전담시간표 생성기**

*Weekly timetables for elementary school specialist teachers*

[![GitHub Pages 배포 상태](https://github.com/ll7098ll/timetable-studio/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/ll7098ll/timetable-studio/actions/workflows/pages.yml)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=222222)
![문서 형식](https://img.shields.io/badge/Export-HWPX%20%2B%20XLSX-4B806E?style=flat-square)

[🌐 라이브 앱](https://ll7098ll.github.io/timetable-studio/) · [✨ 핵심 기능](#-핵심-기능) · [🔄 편성과 저장 흐름](#-편성과-저장-흐름) · [🚀 로컬 실행](#-로컬-실행과-검증) · [📚 상세 문서](#-상세-문서)

</div>

---

## ✨ 핵심 기능

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f1.svg" width="32" align="left" hspace="10" alt="복수 학년·과목 배정" />
      <strong>한 교사에게 여러 학년·과목 배정</strong><br/><br/>
      한 선생님에게 3학년 1반 영어 주 2차시와 4학년 1반 음악 주 1차시를 각각 등록할 수 있습니다. 편성할 때 교사와 학급의 수업이 같은 교시에 겹치는지 확인합니다.
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f2.svg" width="32" align="left" hspace="10" alt="학년·과목별 요일·교시 조건" />
      <strong>학년·과목별 요일과 교시 지정</strong><br/><br/>
      3학년 영어는 화·목 1~2교시에만 배정하거나, 4학년 과학은 각 반이 금요일에 최소 1차시 듣도록 정할 수 있습니다. 교사 출장이나 학급 행사 시간도 제외할 수 있습니다.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f3.svg" width="32" align="left" hspace="10" alt="전체·전담교사별·반별 조회" />
      <strong>전체·전담교사별·반별·특별실별 조회</strong><br/><br/>
      수업마다 특별실을 선택하면 같은 교시에 두 수업이 한 방을 쓰는 배정을 막습니다. 담임 수업 같은 고정 사용과 실 사용 불가 시간도 함께 반영합니다.
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f4.svg" width="32" align="left" hspace="10" alt="한글·엑셀 전체 다운로드" />
      <strong>한글·엑셀로 전체 다운로드</strong><br/><br/>
      한글 파일에는 편집 가능한 표가, 엑셀 파일에는 전체·교사별·반별·특별실별 시트가 들어갑니다. ‘수업 장소 표시’로 출력할 수업 칸에 특별실 이름을 넣을 수 있습니다.
    </td>
  </tr>
</table>

## 🗓️ 처음 시간표 만들기

여러 반이 강사 한 명의 수업을 나누어 받는 경우 **학급 순환 배정**에서 학년을 선택하고 반별 목표 차시를 입력하세요. 매주 가능한 교시와 개별 방문 날짜를 조합해 반별 수업을 한 번에 배정할 수 있습니다.

1. **생성기 열기**를 누르고 예시 시간표로 시작하거나 **빈 시간표로 시작**을 선택합니다.
2. **학급 관리**에서 1~6학년별 전체 학급 수를 입력해 필요한 반을 한 번에 등록합니다. 햇살반처럼 별도 이름을 사용하는 반은 직접 추가할 수 있습니다. 과목은 **과목 및 시수**에서 등록합니다.
3. **전담 교사 → 수업 배정 추가**에서 교사별 학급·과목·주당 시수를 입력합니다. 수업 장소가 필요하면 **특별실 관리**에서 실을 등록하고 해당 수업 행에서 선택합니다.
4. **기간 수업**에서 예술강사·보건교사 등의 일정을 등록합니다. 한 학급이 한 번 받는 수업은 날짜와 교시를, 일정 기간 매주 받는 수업은 시작일·종료일과 요일·교시를 지정하세요. 정규 수업 없이 기간 수업만 등록해도 됩니다.
5. **배정 조건**에서 하루 교시 수, 요일 분산, 학년·과목별 허용 시간이나 최소 시수를 정합니다.
6. **시간표 생성**을 누른 뒤 기본 주간표를 보거나 날짜를 선택해 그 주의 기간 수업까지 확인합니다. 인쇄와 한글·엑셀 다운로드에 선택한 주가 반영됩니다.

화면을 따라 해 보고 싶다면 네 장의 [사용법 슬라이드](https://ll7098ll.github.io/timetable-studio/#register)를 열어 보세요.

## 🖥️ 화면 미리보기

예시 데이터로 편성한 주 32차시 전체 시간표입니다. 각 칸에서 과목, 학급, 담당 교사를 함께 확인할 수 있습니다.

![월요일부터 금요일까지 1~6교시에 영어·음악·과학·체육 수업을 배치한 예시 전체 시간표](docs/assets/weekly-timetable.png)

## 🔄 편성과 저장 흐름

```mermaid
flowchart LR
    A["학급 · 과목 · 담당 교사"] --> C["주당 시수와 시간 조건 확인"]
    B["요일 · 교시 · 불가 시간"] --> C
    C --> D["주간 시간표 편성"]
    D --> E["전체 · 교사별 · 반별 · 특별실별 조회"]
    E --> F["한글 표 · 엑셀 시트"]
    D --> G["현재 브라우저에 저장"]
```

설정과 편성 결과는 현재 주소의 브라우저 저장소에 보관됩니다. 기존 시간표 공방 사이트와 GitHub Pages는 주소가 달라 각각의 저장 공간을 사용합니다. 한글·엑셀 파일은 교사들과 편성 결과를 공유할 때 사용할 수 있습니다.

## 🚀 로컬 실행과 검증

프로젝트를 내려받고 `dist/index.html`을 브라우저로 열거나, 저장소 루트에서 아래 명령으로 실행하세요. [로컬 메인 페이지](http://127.0.0.1:8000/)

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Node.js와 Python이 설치되어 있으면 같은 위치에서 편성 조건과 두 파일 형식의 테스트를 실행할 수 있습니다.

```sh
node --test
python -B -m unittest discover -s tests -p "test_*.py" -v
```

## 📚 상세 문서

| 문서 | 내용 |
| --- | --- |
| [교사용 안내서](docs/USER_GUIDE.md) | 첫 편성, 복수 학년·과목 배정, 날짜별 기간 수업, 요일·교시 조건, 주차별 조회·인쇄·다운로드 |
| [개발 안내서](docs/DEVELOPMENT.md) | 정적 앱의 파일 구조, 편성 엔진과 탐색 제한, 브라우저 저장, HWPX·XLSX 검증 방법 |
| [Pages 배포 워크플로](.github/workflows/pages.yml) | `main`에서 테스트를 통과한 `dist/`를 GitHub Pages에 게시하는 절차 |
