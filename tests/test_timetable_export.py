import base64
import io
import json
import subprocess
import unittest
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


PROJECT = Path(__file__).resolve().parents[1]
HP = "{http://www.hancom.co.kr/hwpml/2011/paragraph}"
SS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def exports():
    script = """
      for (const name of ['visits','academic-engine','curriculum','engine','room-allocations',
        'integrated-schedule','zip','hwpx','xlsx','academic-office-layout','academic-class-report',
        'document-files','timetable-tables','timetable-output','timetable-reports']) require('./dist/'+name+'.js');
      const classes = [1,2,3,4,5].map(i => ({id:'c'+i,name:'4학년 '+i+'반',grade:4}));
      const teachers = [1,2,3,4,5].map(i => ({id:'t'+i,name:'교사'+i,blocked:i===2 ? [32] : []}));
      const requirements = classes.map((cls,i) => ({id:'r'+i,classId:cls.id,teacherId:teachers[i].id,
        subjectId:'english',hours:i<2 ? 2 : 1,roomId:i===0 ? 'lab' : ''}));
      const lessons = requirements.flatMap(req => (req.hours===2 ? [0,9] : [0]).map(slot =>
        ({requirementId:req.id,classId:req.classId,teacherId:req.teacherId,subjectId:req.subjectId,slot})));
      const model = {classes,teachers,periods:6,requirements,subjects:[{id:'english',name:'영어'}],
        rooms:[{id:'lab',name:'체험 & 놀이실',allocations:[{id:'reserve',slot:16,classId:'c1'}]}],
        visits:[
          {id:'v1',title:'도예',role:'강사',classId:'c1',teacherId:'t1',slot:16,start:'2026-03-11',end:'2026-03-11'},
          {id:'v2',title:'연극',role:'강사',classId:'c2',teacherId:'t2',slot:24,start:'2026-03-12',end:'2026-03-12',rotationId:'rot'}
        ],rotations:[{id:'rot',title:'연극'}]};
      const plan = {...AcademicEngine.createYear(2026),schoolClasses:classes,teachers,secondTerm:'2026-03-16',
        grades:[{id:'grade-4',grade:4,versions:[{from:'2026-03-01',week:AcademicEngine.makeWeek(4)}]}],
        events:[
          ...['숲 체험','도서관 탐방'].map((title,i) => ({id:'trip'+i,title,type:'replace',scope:'class',
            target:classes[i].id,start:'2026-03-10',fromPeriod:2,toPeriod:2,subjectId:'creative'})),
          {id:'swap',title:'월요일표',type:'weekday',weekday:0,scope:'class',target:'c2',start:'2026-03-13'},
          {id:'sat',title:'토요 수업',type:'open',scope:'class',target:'c1',start:'2026-03-14'},
          {id:'sun',title:'일요 수업',type:'open',scope:'class',target:'c2',start:'2026-03-15'}
        ]};
      const ctx = {year:2026,term:1,schoolName:'새봄초',status:'편성 초안',weekStart:'2026-03-09',
        plan,model,result:{ok:true,lessons}};
      const scope = {all:true,grades:true,classes:['c1','c2'],teachers:[],rooms:[]};
      const rawTables = TimetableTables.build(ctx,scope);
      const merged = TimetableOutput.report('묶음',rawTables);
      const separate = TimetableOutput.individual(rawTables.filter(table=>table.group==='classes'));
      const forms = TimetableOutput.report('시수와 일정',[...TimetableReports.assignments(ctx),
        ...TimetableReports.classAssignments(ctx),...TimetableReports.visits(ctx),...TimetableReports.semester(ctx)]);
      const encode = async blob => Buffer.from(await blob.arrayBuffer()).toString('base64');
      (async()=>{
        const out = {forms:forms.tables,merged:merged.tables};
        for (const ext of ['hwpx','xlsx']) {
          out[ext] = {merged:await encode(DocumentFiles.create(merged,ext)),
            bundle:await encode(await DocumentFiles.zipReports(separate,ext)),
            forms:await encode(DocumentFiles.create(forms,ext))};
        }
        process.stdout.write(JSON.stringify(out));
      })().catch(error=>{console.error(error);process.exitCode=1;});
    """
    return json.loads(subprocess.check_output(["node", "-e", script], cwd=PROJECT))


def read_hwpx(archive):
    count = int(ET.fromstring(archive.read("Contents/header.xml")).get("secCnt"))
    documents = []
    for index in range(count):
        section = ET.fromstring(archive.read(f"Contents/section{index}.xml"))
        rows = []
        for p in section.findall(HP + "p"):
            grid = p.find(".//" + HP + "tbl")
            if grid is None:
                rows.append(["".join(p.itertext())])
                continue
            for tr in grid.findall(HP + "tr"):
                row = [""] * int(grid.get("colCnt"))
                for cell in tr.findall(HP + "tc"):
                    col = int(cell.find(HP + "cellAddr").get("colAddr"))
                    text = cell.find(".//" + HP + "t")
                    row[col] = (text.text or "") + "".join("\n" + (br.tail or "") for br in text)
                rows.append(row)
            documents.append(rows)
            rows = []
    return documents


def read_xlsx(archive):
    strings = ["".join(s.itertext()) for s in ET.fromstring(archive.read("xl/sharedStrings.xml"))]
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    documents = []
    for index, _ in enumerate(workbook.iter(SS + "sheet"), 1):
        sheet = ET.fromstring(archive.read(f"xl/worksheets/sheet{index}.xml"))
        rows = []
        for tr in sheet.iter(SS + "row"):
            row = []
            for cell in tr.findall(SS + "c"):
                value = cell.findtext(SS + "v")
                row.append(strings[int(value)] if cell.get("t") == "s" else value or "")
            rows.append(row)
        documents.append(rows)
    return documents


class TimetableExportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = exports()

    def documents(self, ext, payload):
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            self.assertIsNone(archive.testzip())
            return read_hwpx(archive) if ext == "hwpx" else read_xlsx(archive)

    def assert_preview_matches(self, key):
        expected = [[[t["title"]], [t["subtitle"]], t["headers"], *[list(map(str, row)) for row in t["rows"]]]
                    for t in self.data[key]]
        for ext in ["hwpx", "xlsx"]:
            with self.subTest(format=ext):
                self.assertEqual(self.documents(ext, base64.b64decode(self.data[ext][key])), expected)

    def test_weekend_and_simultaneous_lessons_with_changes_and_conflicts(self):
        self.assert_preview_matches("merged")
        all_classes, grade, first, second, changes, conflicts = self.data["merged"]
        self.assertEqual(all_classes["headers"][-2:], ["토요일 03/14", "일요일 03/15"])
        self.assertEqual(all_classes["rows"], grade["rows"])
        monday = [row[1] for row in all_classes["rows"] if row[0] == "1교시"]
        self.assertGreater(len(monday), 1)
        for number in range(1, 6):
            self.assertEqual("".join(monday).count(f"4학년 {number}반 · 교사{number}"), 1)
        self.assertIn("장소 · 체험 & 놀이실", first["rows"][0][-2])
        self.assertIn("교사2", second["rows"][0][-1])
        self.assertIn("기간 수업 · 도예", first["rows"][0][3])
        self.assertIn("순환 수업 · 연극", second["rows"][0][4])
        self.assertEqual([t["id"] for t in [changes, conflicts]], ["changes", "conflicts"])
        self.assertEqual([len(t["rows"]) for t in [changes, conflicts]], [2, 2])

    def test_each_class_file_has_only_its_own_changes_and_conflicts(self):
        for ext in ["hwpx", "xlsx"]:
            with self.subTest(format=ext), zipfile.ZipFile(io.BytesIO(base64.b64decode(self.data[ext]["bundle"]))) as bundle:
                self.assertIsNone(bundle.testzip())
                self.assertEqual(len(bundle.namelist()), 2)
                for number, name in enumerate(bundle.namelist(), 1):
                    self.assertTrue(name.endswith(f"4학년 {number}반.{ext}"))
                    timetable, changes, conflicts = self.documents(ext, bundle.read(name))
                    self.assertIn(f"4학년 {number}반", timetable[0][0])
                    self.assertEqual(len(changes[3:]), 1)
                    self.assertEqual(len(conflicts[3:]), 1)
                    self.assertIn("숲 체험" if number == 1 else "도서관 탐방", changes[3][0])
                    self.assertIn("배정 보류" if number == 1 else "담당 교사 수업 불가", conflicts[3][0])
                    for rows in [timetable, changes, conflicts]:
                        self.assertNotIn(f"4학년 {3-number}반", str(rows))

    def test_weekly_assignments_visits_and_semester_forms(self):
        self.assert_preview_matches("forms")
        self.assertEqual(len(self.data["forms"]), 7)
        overview, details, visits, classes, subjects, teachers, rooms = self.data["forms"]
        self.assertEqual(overview["rows"][-1][4], 7)
        self.assertEqual(len(details["rows"]), 5)
        self.assertEqual([row[2] for row in visits["rows"]], ["기간", "순환"])
        total = sum(row[2] for row in classes["rows"])
        self.assertEqual(total, sum(row[2] for row in subjects["rows"]))
        self.assertEqual(total, sum(row[1] for row in teachers["rows"]))
        self.assertEqual(rooms["rows"][0][0], "체험 & 놀이실")


if __name__ == "__main__":
    unittest.main()
