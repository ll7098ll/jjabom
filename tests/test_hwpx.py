import io
import json
import subprocess
import unittest
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


PROJECT = Path(__file__).resolve().parents[1]
HP = {"hp": "http://www.hancom.co.kr/hwpml/2011/paragraph"}
STYLES = {"hh": "http://www.hancom.co.kr/hwpml/2011/head", "hc": "http://www.hancom.co.kr/hwpml/2011/core"}


def export_hwpx(view):
    script = """
        const fs = require('node:fs');
        require('./dist/hwpx.js');
        (async () => {
            const view = JSON.parse(fs.readFileSync(0, 'utf8'));
            const file = await TimetableHwpx.create(view);
            process.stdout.write(Buffer.from(await file.arrayBuffer()));
        })().catch(error => { console.error(error); process.exitCode = 1; });
    """
    data = subprocess.check_output(
        ["node", "-e", script], cwd=PROJECT, input=json.dumps(view).encode("utf-8")
    )
    return zipfile.ZipFile(io.BytesIO(data))


class HwpxTimetableTest(unittest.TestCase):
    def test_office_tables_keep_merged_headers_months_and_page_settings(self):
        office = {"caption": "[자료 9] 연간 교육과정 운영 계획", "banner": "2026학년도 수업 일수",
                  "headerRows": [[{"text": "월", "rowSpan": 2}, {"text": "요일", "colSpan": 2}], ["월", "화"]],
                  "merges": [{"row": 0, "col": 0, "rowSpan": 2}], "totalRows": [2]}
        first = {"title": "1학기", "headers": ["월", "월요일", "화요일"], "widths": [10, 16, 16],
                 "rows": [["3월", 2, 3], ["", 9, 10], ["계", 2, 2]], "office": office}
        next_table = {**first, "title": "2학기", "office": {**office, "continuePage": True}}
        wide = {**first, "office": {**office, "orientation": "landscape"}}
        with export_hwpx({"title": "연간 교육과정 운영 계획", "tables": [first, next_table, wide]}) as archive:
            header = ET.fromstring(archive.read("Contents/header.xml"))
            self.assertEqual(header.get("secCnt"), "2")
            section = ET.fromstring(archive.read("Contents/section0.xml"))
            self.assertEqual(section.find(".//hp:pagePr", HP).get("landscape"), "WIDELY")
            self.assertEqual(list(section.itertext()).count(office["banner"]), 1)
            self.assertFalse(any(p.get("pageBreak") == "1" for p in section.findall("hp:p", HP)))
            grid, _ = section.findall(".//hp:tbl", HP)
            rows = grid.findall("hp:tr", HP)
            self.assertEqual([len(row.findall("hp:tc", HP)) for row in rows], [2, 2, 3, 2, 3])
            for row in rows[:2]:
                self.assertTrue(all(cell.get("header") == "1" for cell in row.findall("hp:tc", HP)))
            self.assertEqual(rows[0].find("hp:tc/hp:cellSpan", HP).get("rowSpan"), "2")
            self.assertEqual(rows[0].findall("hp:tc/hp:cellSpan", HP)[1].get("colSpan"), "2")
            self.assertEqual(rows[2].find("hp:tc/hp:cellSpan", HP).get("rowSpan"), "2")
            self.assertEqual(rows[3].find("hp:tc/hp:cellAddr", HP).get("colAddr"), "1")
            fill_id = rows[-1].find("hp:tc", HP).get("borderFillIDRef")
            self.assertTrue(all(cell.get("borderFillIDRef") == fill_id for cell in rows[-1].findall("hp:tc", HP)))
            fill = header.find(f".//hh:borderFill[@id='{fill_id}']//hc:winBrush", STYLES)
            self.assertEqual(fill.get("faceColor"), "#D9D9D9")
            section = ET.fromstring(archive.read("Contents/section1.xml"))
            self.assertEqual(section.find(".//hp:pagePr", HP).get("landscape"), "NARROWLY")
            self.assertIn("section1", archive.read("Contents/content.hpf").decode())

    def test_calendar_day_cells_get_writing_space_without_stretching_headers(self):
        headers = ["월", "화", "수", "목", "금", "토", "일"]
        month = {"title": "8월 학사일정", "headers": headers, "rowHeight": 6500,
                 "rows": [["수업일"] * 7 for _ in range(6)]}
        with export_hwpx(month) as archive:
            section = ET.fromstring(archive.read("Contents/section0.xml"))
            rows = section.findall(".//hp:tbl/hp:tr", HP)
            self.assertEqual({int(s.get("height")) for s in rows[0].findall("hp:tc/hp:cellSz", HP)}, {2400})
            for row in rows[1:]:
                self.assertEqual({int(s.get("height")) for s in row.findall("hp:tc/hp:cellSz", HP)}, {6500})

    def test_long_academic_sheet_repeats_headers_and_fits_all_nine_columns(self):
        headers = ["주차", "기간", *[f"{grade}학년" for grade in range(1, 7)], "주요 일정"]
        note = "지역연계 수업\n교통안전 교육"
        table = {"title": "학년별 주간 운영 시수", "headers": headers,
                 "widths": [8, 17, 10, 10, 10, 10, 10, 10, 38],
                 "rows": [[week, "3.1~3.7", 20, 22, 25, 26, 30, 30, note] for week in range(1, 54)]}
        with export_hwpx({"title": table["title"], "tables": [table]}) as archive:
            section = ET.fromstring(archive.read("Contents/section0.xml"))
            page = section.find(".//hp:pagePr", HP)
            margin = page.find("hp:margin", HP)
            available = int(page.get("height")) - int(margin.get("left")) - int(margin.get("right"))
            self.assertEqual(page.get("landscape"), "NARROWLY")
            grid = section.find(".//hp:tbl", HP)
            self.assertEqual(grid.get("pageBreak"), "CELL")
            self.assertEqual(grid.get("repeatHeader"), "1")
            width = int(grid.find("hp:sz", HP).get("width"))
            self.assertLessEqual(width, available)
            rows = grid.findall("hp:tr", HP)
            self.assertEqual(len(rows), 54)
            for index, row in enumerate(rows):
                cells = row.findall("hp:tc", HP)
                self.assertEqual(len(cells), len(headers))
                self.assertTrue(all(cell.get("header") == str(int(index == 0)) for cell in cells))
                self.assertEqual(sum(int(cell.find("hp:cellSz", HP).get("width")) for cell in cells), width)
            self.assertIsNotNone(rows[1].find(".//hp:lineBreak", HP))

    def test_collection_keeps_order_and_starts_each_timetable_on_a_new_page(self):
        days = ["월요일", "화요일", "수요일", "목요일", "금요일"]
        lesson = {"subject": "영어 & 표현", "teacher": "김서연", "className": "3학년 1반"}
        titles = ["전체 시간표", "전담교사별 시간표 · 김서연", "반별 시간표 · 3학년 1반", "반별 시간표 · 빈 반",
                  "특별실별 시간표 · 영어실", "특별실별 시간표 · 빈 특별실"]
        empty_titles = {"반별 시간표 · 빈 반", "특별실별 시간표 · 빈 특별실"}
        tables = [
            {"title": title, "days": days, "rows": [
                {"period": "1교시", "cells": [[lesson] if title not in empty_titles else [], [], [], [], []]}
            ]}
            for title in titles
        ]
        with export_hwpx({"title": "전담시간표 모음", "tables": tables}) as archive:
            section = ET.fromstring(archive.read("Contents/section0.xml"))
            headings = [
                (p.findtext("hp:run/hp:t", namespaces=HP), p.get("pageBreak"))
                for p in section.findall("hp:p", HP)
                if p.findtext("hp:run/hp:t", namespaces=HP) in titles
            ]
            self.assertEqual(headings, [(title, "0" if i == 0 else "1") for i, title in enumerate(titles)])
            grids = section.findall(".//hp:tbl", HP)
            self.assertEqual(len(grids), len(titles))
            self.assertEqual(len({grid.get("id") for grid in grids}), len(titles))
            for i, grid in enumerate(grids):
                text = "".join(grid.itertext())
                self.assertEqual(text.count(lesson["subject"]), int(titles[i] not in empty_titles))
                self.assertEqual(len(grid.findall("hp:tr/hp:tc", HP)), 12)

    def test_optional_location_stays_with_its_lesson_in_table_and_preview(self):
        lessons = [
            {"subject": "과학", "teacher": "김가람", "className": "3학년 1반", "location": "실험 & 탐구실"},
            {"subject": "음악", "teacher": "안다온", "className": "4학년 2반"},
        ]
        view = {"title": "전체 시간표", "days": ["월", "화", "수", "목", "금"],
                "rows": [{"period": "1교시", "cells": [[], [], lessons, [], []]}]}
        with export_hwpx(view) as archive:
            section = ET.fromstring(archive.read("Contents/section0.xml"))
            cell = section.findall(".//hp:tbl/hp:tr", HP)[1].findall("hp:tc", HP)[3]
            self.assertEqual([t.text for t in cell.findall(".//hp:t", HP)], [
                "과학", "김가람 · 3학년 1반", "장소 · 실험 & 탐구실", "음악", "안다온 · 4학년 2반"])
            self.assertIn("과학 김가람 3학년 1반 장소 · 실험 & 탐구실 / 음악 안다온 4학년 2반",
                          archive.read("Preview/PrvText.txt").decode("utf-8"))

    def test_editable_week_grid_with_simultaneous_lessons(self):
        days = ["월요일", "화요일", "수요일", "목요일", "금요일"]
        lessons = [
            {"subject": "미술 & 공예", "teacher": "김가람", "className": "3학년 <1반>"},
            {"subject": "과학", "teacher": "안다온", "className": "4학년 2반"},
        ]
        view = {
            "title": "전체 시간표",
            "subtitle": "주 2차시",
            "days": days,
            "rows": [
                {"period": "1교시", "cells": [[], [], [], [], []]},
                {"period": "2교시", "cells": [[], [], lessons, [], []]},
            ],
        }
        with export_hwpx(view) as archive:
            self.assertIsNone(archive.testzip())
            mime = archive.infolist()[0]
            self.assertEqual(mime.filename, "mimetype")
            self.assertEqual(mime.compress_type, zipfile.ZIP_STORED)
            self.assertEqual(archive.read(mime), b"application/hwp+zip")
            for name in archive.namelist():
                if name.endswith((".xml", ".hpf")):
                    ET.fromstring(archive.read(name))
            section = ET.fromstring(archive.read("Contents/section0.xml"))
            self.assertIn(view["title"], "".join(section.itertext()))
            styles = ET.fromstring(archive.read("Contents/header.xml"))
            title_run = next(run for run in section.findall("hp:p/hp:run", HP)
                             if run.findtext("hp:t", namespaces=HP) == view["title"])
            title_style_id = title_run.get("charPrIDRef")
            title_style = styles.find(f".//hh:charPr[@id='{title_style_id}']", STYLES)
            self.assertEqual(title_style.get("textColor"), "#000000")
            self.assertEqual({font.get("face") for font in styles.findall(".//hh:font", STYLES)}, {"함초롬돋움"})
            table = section.find(".//hp:tbl", HP)
            self.assertIsNotNone(table)
            page = section.find(".//hp:secPr/hp:pagePr", HP)
            margin = page.find("hp:margin", HP)
            page_width = int(page.get("height" if page.get("landscape") == "NARROWLY" else "width"))
            content_width = page_width - int(margin.get("left")) - int(margin.get("right"))
            header = table.find("hp:tr", HP)
            fill_id = header.find("hp:tc", HP).get("borderFillIDRef")
            fill = styles.find(f".//hh:borderFill[@id='{fill_id}']", STYLES)
            self.assertEqual(fill.find(".//hc:winBrush", STYLES).get("faceColor"), "#E5E5E5")
            self.assertEqual(fill.find("hh:topBorder", STYLES).get("color"), "#7F7F7F")
            column_widths = [int(size.get("width")) for size in header.findall("hp:tc/hp:cellSz", HP)]
            self.assertLessEqual(sum(column_widths), content_width)
            cells = {}
            for row in table.findall("hp:tr", HP):
                for cell in row.findall("hp:tc", HP):
                    addr = cell.find("hp:cellAddr", HP)
                    pos = int(addr.get("rowAddr")), int(addr.get("colAddr"))
                    cells[pos] = "".join(t.text or "" for t in cell.findall(".//hp:t", HP))
            self.assertEqual(len(cells), 3 * 6)
            for col, day in enumerate(days, 1):
                self.assertIn(day, cells[0, col])
            self.assertIn("2교시", cells[2, 0])
            for lesson in lessons:
                for name in lesson.values():
                    self.assertIn(name, cells[2, 3])
                    self.assertFalse(any(name in value for pos, value in cells.items() if pos != (2, 3)))


if __name__ == "__main__":
    unittest.main()
