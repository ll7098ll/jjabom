import io
import json
import subprocess
import unittest
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


PROJECT = Path(__file__).resolve().parents[1]
HP = {"hp": "http://www.hancom.co.kr/hwpml/2011/paragraph"}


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
            table = section.find(".//hp:tbl", HP)
            self.assertIsNotNone(table)
            page = section.find(".//hp:secPr/hp:pagePr", HP)
            margin = page.find("hp:margin", HP)
            page_width = int(page.get("height" if page.get("landscape") == "NARROWLY" else "width"))
            content_width = page_width - int(margin.get("left")) - int(margin.get("right"))
            header = table.find("hp:tr", HP)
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
