import io
import json
import posixpath
import re
import subprocess
import unittest
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


PROJECT = Path(__file__).resolve().parents[1]
S = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
DAYS = ["월요일", "화요일", "수요일", "목요일", "금요일"]


def table(name, lessons=()):
    return {"sheetName": name, "title": f"시간표 · {name}", "days": DAYS,
            "rows": [{"period": "1교시", "cells": [[], [], [], [], list(lessons)]}]}


def export_xlsx(tables):
    script = """
        const fs = require('node:fs');
        require('./dist/xlsx.js');
        (async () => {
            const blob = await TimetableXlsx.create(JSON.parse(fs.readFileSync(0, 'utf8')));
            process.stdout.write(Buffer.from(await blob.arrayBuffer()));
        })().catch(error => { console.error(error); process.exitCode = 1; });
    """
    data = json.dumps({"title": "전담시간표 모음", "tables": tables}).encode("utf-8")
    archive = subprocess.check_output(["node", "-e", script], cwd=PROJECT, input=data)
    return zipfile.ZipFile(io.BytesIO(archive))


def unescape_text(value):
    # Excel decodes each SpreadsheetML escape once, including the escape for a literal '_'.
    return re.sub(r"_x([\da-fA-F]{4})_", lambda m: chr(int(m[1], 16)), value)


def relationships(archive, source):
    directory, filename = posixpath.split(source)
    relfile = posixpath.join(directory, "_rels", filename + ".rels")
    result = {}
    for rel in ET.fromstring(archive.read(relfile)):
        target = posixpath.normpath(posixpath.join(directory, rel.attrib["Target"])).lstrip("/")
        if target not in archive.namelist() or rel.attrib["Id"] in result:
            raise AssertionError(f"Invalid relationship in {relfile}: {rel.attrib}")
        result[rel.attrib["Id"]] = (rel.attrib["Type"].rsplit("/", 1)[1], target)
    return result


def read_workbook(archive):
    root = dict(relationships(archive, "").values())
    path = root["officeDocument"]
    workbook = ET.fromstring(archive.read(path))
    links = relationships(archive, path)
    parts = dict(links.values())
    ET.fromstring(archive.read(parts["styles"]))
    strings = [unescape_text("".join(item.itertext()))
               for item in ET.fromstring(archive.read(parts["sharedStrings"]))]
    sheets = []
    for node in workbook.findall(f"{S}sheets/{S}sheet"):
        kind, target = links[node.attrib[R + "id"]]
        if kind != "worksheet":
            raise AssertionError(f"Sheet references {kind}")
        sheet = ET.fromstring(archive.read(target))
        cells = {}
        for cell in sheet.iter(S + "c"):
            if cell.find(S + "f") is not None:
                raise AssertionError(f"Unexpected formula in {target}, {cell.attrib['r']}")
            value = cell.findtext(S + "v")
            if value is not None and (cell.get("t") != "s" or not 0 <= int(value) < len(strings)):
                raise AssertionError(f"Expected a literal shared string in {target}, {cell.attrib['r']}")
            cells[cell.attrib["r"]] = "" if value is None else strings[int(value)]
        sheets.append((unescape_text(node.attrib["name"]), cells, sheet))
    return sheets


class XlsxTimetableTest(unittest.TestCase):
    def test_office_form_preserves_grouped_headings_borders_numeric_totals_and_print_rows(self):
        form = {
            "title": "가. 시간 배당", "subtitle": "2026학년도 · 차시",
            "headers": ["교과", "1학기", "2학기", "계"], "widths": [20, 15, 15, 15],
            "rows": [["국어", 31, 30, 61], ["소계", "", 30, 61]],
            "office": {
                "caption": "[자료 8] 수업 시간 배당 계획", "banner": "2026학년도 수업 시간 배당",
                "headerRows": [[{"text": "교과", "rowSpan": 2}, {"text": "편성 시수", "colSpan": 2},
                                {"text": "계", "rowSpan": 2}], ["1학기", "2학기"]],
                "merges": [{"row": 1, "col": 0, "colSpan": 2}], "totalRows": [1],
            },
        }
        with export_xlsx([form]) as archive:
            sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
            book = ET.fromstring(archive.read("xl/workbook.xml"))
            styles = ET.fromstring(archive.read("xl/styles.xml"))
            strings = ["".join(s.itertext()) for s in ET.fromstring(archive.read("xl/sharedStrings.xml"))]
        cells = {cell.get("r"): cell for cell in sheet.iter(S + "c")}
        def value(address):
            cell = cells[address]
            raw = cell.findtext(S + "v")
            return strings[int(raw)] if cell.get("t") == "s" else int(raw)
        def fill_color(address):
            style = styles.find(S + "cellXfs")[int(cells[address].get("s"))]
            fill = styles.find(S + "fills")[int(style.get("fillId"))]
            return fill.find(f"{S}patternFill/{S}fgColor").get("rgb")
        self.assertEqual([value(pos) for pos in ["A1", "A2", "A3", "B5", "C6", "D7"]],
                         [form["office"]["caption"], form["office"]["banner"], form["title"], "편성 시수", "2학기", 61])
        self.assertEqual([fill_color(pos) for pos in ["A2", "A5", "D8"]], ["FF305F81", "FFE5E5E5", "FFD9D9D9"])
        merged = {m.get("ref") for m in sheet.iter(S + "mergeCell")}
        self.assertTrue({"A5:A6", "B5:C5", "D5:D6", "A8:B8"} <= merged)
        self.assertEqual(sheet.find(S + "pageSetup").get("orientation"), "portrait")
        self.assertEqual(sheet.find(S + "pageSetup").get("paperSize"), "9")
        self.assertEqual(next(book.iter(S + "definedName")).text, "'가. 시간 배당'!$5:$6")

    def test_office_month_merge_includes_all_continuations_of_long_event_text(self):
        note = "\n".join(f"{i}교시 교육활동" for i in range(80))
        form = {"title": "주별 교육 활동", "headers": ["월", "행사"],
                "rows": [["3월", note], ["", "종료"]], "office": {"merges": [{"row": 0, "col": 0, "rowSpan": 2}]}}
        with export_xlsx([form]) as archive:
            sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
            strings = ["".join(s.itertext()) for s in ET.fromstring(archive.read("xl/sharedStrings.xml"))]
        rows = sheet.findall(f"{S}sheetData/{S}row")[2:]
        self.assertGreater(len(rows), 2)
        self.assertTrue(all(float(row.get("ht")) <= 409 for row in rows))
        cells = [row.findall(S + "c")[1] for row in rows]
        self.assertEqual("".join(strings[int(cell.findtext(S + "v"))] for cell in cells[:-1]), note)
        self.assertEqual(strings[int(cells[-1].findtext(S + "v"))], "종료")
        self.assertIn("A3:A" + rows[-1].get("r"), [m.get("ref") for m in sheet.iter(S + "mergeCell")])

    def test_room_sheets_and_optional_locations(self):
        booked = {"subject": "과학", "className": "3학년 1반", "teacher": "김가람", "location": "실험 & 탐구실"}
        regular = {"subject": "음악", "className": "4학년 2반", "teacher": "안다온"}
        sheets_in = [
            table("전체 시간표", [booked, regular]),
            table("교사 · 김가람", [booked]),
            table("반 · 3학년 1반", [booked]),
            table("특별실 · 실험 & 탐구실", [booked]),
            table("특별실 · 빈 특별실"),
        ]
        booked_text = "과학\n3학년 1반 · 김가람\n장소 · 실험 & 탐구실"
        with export_xlsx(sheets_in) as archive:
            sheets = read_workbook(archive)
            self.assertEqual([name for name, _, _ in sheets], [t["sheetName"] for t in sheets_in])
            self.assertEqual([cells["F4"] for _, cells, _ in sheets], [
                booked_text + "\n\n음악\n4학년 2반 · 안다온", booked_text, booked_text, booked_text, ""])
            styles = ET.fromstring(archive.read("xl/styles.xml"))
            for _, _, sheet in sheets:
                self.assertEqual(sheet.find(S + "pageSetup").get("orientation"), "landscape")
                header = sheet.find(f".//{S}c[@r='A3']")
                xf = styles.find(S + "cellXfs")[int(header.get("s"))]
                font = styles.find(S + "fonts")[int(xf.get("fontId"))]
                fill = styles.find(S + "fills")[int(xf.get("fillId"))]
                edge = styles.find(S + "borders")[int(xf.get("borderId"))].find(S + "top")
                self.assertEqual(font.find(S + "name").get("val"), "함초롬돋움")
                self.assertEqual(font.find(S + "color").get("rgb"), "FF000000")
                self.assertEqual(fill.find(f"{S}patternFill/{S}fgColor").get("rgb"), "FFE5E5E5")
                self.assertEqual(edge.find(S + "color").get("rgb"), "FF7F7F7F")

    def test_selected_tables_keep_order_and_empty_grids(self):
        lesson = {"subject": "=1+1", "teacher": "김 & <교사>🏫", "className": "문자 _x0041_"}
        tables = [table("교사 · 김", [lesson]), table("교사 · 빈 교사"), table("반 · 빈 반")]
        with export_xlsx(tables) as archive:
            self.assertIsNone(archive.testzip())
            manifest = ET.fromstring(archive.read("[Content_Types].xml"))
            defaults = {item.get("Extension") for item in manifest if "Extension" in item.attrib}
            overrides = {item.get("PartName") for item in manifest if "PartName" in item.attrib}
            for path in archive.namelist():
                if path != "[Content_Types].xml":
                    self.assertTrue("/" + path in overrides or path.rsplit(".", 1)[-1] in defaults, path)
            sheets = read_workbook(archive)
            self.assertEqual([name for name, _, _ in sheets], [t["sheetName"] for t in tables])
            for i, (_, cells, _) in enumerate(sheets):
                self.assertEqual(cells["A1"], tables[i]["title"])
                self.assertEqual([cells[c + "3"] for c in "ABCDEF"], ["교시", *DAYS])
                self.assertEqual(cells["A4"], "1교시")
                self.assertEqual([cells[c + "4"] for c in "BCDE"], [""] * 4)
                self.assertEqual(cells["F4"], "=1+1\n문자 _x0041_ · 김 & <교사>🏫" if i == 0 else "")

    def test_sheet_names_are_unique_and_excel_safe_without_losing_titles(self):
        names = ["Case", "case", "' 'B:/?*[]\\' '", "History", "_x0041_", "A", "😀" * 18, "😀" * 19]
        with export_xlsx([table(name) for name in names]) as archive:
            sheets = read_workbook(archive)
        result = [name for name, _, _ in sheets]
        self.assertEqual(result[4:6], ["_x0041_", "A"])
        self.assertEqual(len(set(name.casefold() for name in result)), len(names))
        for (name, cells, _), original in zip(sheets, names):
            self.assertTrue(name and name.casefold() != "history")
            self.assertLessEqual(len(name.encode("utf-16-le")) // 2, 31)
            self.assertNotRegex(name, r"[:\\/?*\[\]]|^'|'$")
            self.assertEqual(cells["A1"], "시간표 · " + original)

    def test_dense_period_continues_in_the_same_weekday_column(self):
        subjects = [f"과학 실습 {i:03d}" for i in range(60)]
        lessons = [{"subject": name, "teacher": "김교사", "className": "3-1"} for name in subjects]
        with export_xlsx([table("전체 시간표", lessons)]) as archive:
            _, cells, sheet = read_workbook(archive)[0]
        rows = sheet.findall(f"{S}sheetData/{S}row")[3:]
        self.assertGreater(len(rows), 1)
        entries = []
        for row in rows:
            n = row.attrib["r"]
            self.assertLessEqual(float(row.attrib["ht"]), 409)
            self.assertEqual(cells["A" + n], "1교시")
            self.assertTrue(all(not cells[c + n] for c in "BCDE"))
            entries.extend(cells["F" + n].split("\n\n"))
        self.assertEqual(entries, [subject + "\n3-1 · 김교사" for subject in subjects])


if __name__ == "__main__":
    unittest.main()
