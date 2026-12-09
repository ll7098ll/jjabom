import base64
import io
import json
import subprocess
import unittest
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


PROJECT = Path(__file__).resolve().parents[1]
SS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
HP = "{http://www.hancom.co.kr/hwpml/2011/paragraph}"


class AcademicExportTest(unittest.TestCase):
    def test_korean_named_bundle_preserves_nested_hwpx_bytes(self):
        script = """
          const zip = require('./dist/zip.js');
          require('./dist/hwpx.js');
          (async () => {
            const names = ['1학년 기본시간표', '3~4학년군 교육과정 시간 배당표'];
            const files = [];
            for (const title of names) {
              const blob = TimetableHwpx.create({title, tables:[{title, headers:['교과','차시'], rows:[['국어', 4]]}]});
              files.push(['학년별 자료/'+title+'.hwpx', new Uint8Array(await blob.arrayBuffer())]);
            }
            process.stdout.write(Buffer.from(await zip.create(files, 'application/zip').arrayBuffer()).toString('base64'));
          })();
        """
        data = base64.b64decode(subprocess.check_output(["node", "-e", script], cwd=PROJECT))
        with zipfile.ZipFile(io.BytesIO(data)) as bundle:
            self.assertIsNone(bundle.testzip())
            for title in ["1학년 기본시간표", "3~4학년군 교육과정 시간 배당표"]:
                with zipfile.ZipFile(io.BytesIO(bundle.read(f"학년별 자료/{title}.hwpx"))) as document:
                    self.assertIsNone(document.testzip())
                    self.assertEqual(document.read("mimetype"), b"application/hwp+zip")
                    body = ET.fromstring(document.read("Contents/section0.xml"))
                    self.assertIn(title, list(body.itertext()))
                    self.assertIn("국어", list(body.itertext()))

    def test_adjustment_period_exports_grade_weekdays_and_effective_weekly_hours(self):
        script = """
          const E = require('./dist/academic-engine.js');
          const G = require('./dist/academic-grades.js');
          globalThis.AcademicCurriculum = require('./dist/curriculum.js');
          require('./dist/academic-report.js');
          const R = require('./dist/academic-school-report.js');
          require('./dist/hwpx.js');
          require('./dist/xlsx.js');
          const plan = G.prepare(E.createYear(2027));
          plan.gradeHours={base:{1:[5,5,5,5,5],3:[5,5,5,5,5]}};
          const period={id:'p',type:'length',category:'adjustmentPeriod',title:'학기초 조정기',scope:'grades',
            target:[3,1],start:'2027-03-01',end:'2027-03-07',gradePeriods:{1:[4,4,4,4,4],3:[null,6,null,4,null]}};
          plan.events=[period,{id:'x',type:'length',title:'하루 예외',scope:'grade',target:1,
            start:'2027-03-04',end:'2027-03-04',periods:6},
            {id:'c',type:'closed',title:'휴업일',scope:'school',start:'2027-03-05',end:'2027-03-05'},
            {...period,id:'p2',title:'휴업일에 등록한 조정기',start:'2027-03-05',end:'2027-03-05'}];
          const school=R.summary(plan);
          const all=R.build({plan,school}).tables;
          const cls=plan.grades[2];
          const one=AcademicReport.build({plan,year:plan.year,cls,allocation:{},subjects:AcademicCurriculum.get(3,plan.year).subjects,
            summary:school.byGradeId.get(cls.id)}).tables;
          const tables=[all.find(t=>t.title==='일정 목록'),one.find(t=>t.title==='행사별 시수 내역')];
          const report={title:'조정기 확인',tables},host={};
          AcademicReport.printData(report,host,String);
          (async()=>{
            const payload={expected:tables,print:host.innerHTML,week:all.find(t=>t.title==='주별 운영 시수').rows[0],
              calendar:all.find(t=>t.title==='연간 학사일정').rows[0]};
            for (const [name,writer] of [['xlsx',TimetableXlsx],['hwpx',TimetableHwpx]]) {
              payload[name]=Buffer.from(await writer.create(report).arrayBuffer()).toString('base64');
            }
            process.stdout.write(JSON.stringify(payload));
          })();
        """
        result = json.loads(subprocess.check_output(["node", "-e", script], cwd=PROJECT))
        school, grade = result["expected"]
        schedule = "1학년 월~금 4교시\n3학년 화 6교시, 목 4교시"
        self.assertEqual(next(row for row in school["rows"] if row[2] == "학기초 조정기"),
                         ["2027-03-01", "2027-03-07", "학기초 조정기", "1·3학년", schedule])
        self.assertEqual(next(row[4] for row in grade["rows"] if row[2] == "학기초 조정기"), "3학년 화 6교시, 목 4교시")
        for grid in (school, grade):
            self.assertIn("휴업일에 등록한 조정기", [row[2] for row in grid["rows"]])
        self.assertEqual([result["week"][2], result["week"][4]], [18, 20])
        self.assertIn("학기초 조정기 (3학년 4교시)", result["calendar"][3])
        self.assertNotIn("조정기", result["calendar"][4])
        self.assertIn(schedule.replace("\n", "<br>"), result["print"])
        self.assert_exported_tables(result)

    def test_three_year_allocation_exports_separate_totals_for_both_current_grades(self):
        script = """
          const B = require('./dist/academic-band-allocation.js');
          require('./dist/academic-report.js');
          require('./dist/hwpx.js');
          require('./dist/xlsx.js');
          const year=2028;
          const previous={year:2027,allocations:{1:{targets:{joyful:198}},3:{targets:{korean:180}}}};
          const current={year,allocations:{1:{targets:{healthy:69,joyful:126}},2:{targets:{healthy:75,joyful:132}},
            3:{targets:{korean:200,social:0}},4:{targets:{korean:184,social:78,ethics:54},companion:{society:130}}}};
          const next={year:2029,allocations:{2:{targets:{healthy:0,joyful:122}},4:{targets:{korean:170,social:65,ethics:55}}}};
          const curriculum=require('./dist/curriculum.js');
          for (const [plan,grade,hours] of [[previous,5,1],[current,6,2],[current,5,3],[next,6,4]]) {
            const subjects=curriculum.get(grade,plan.year).subjects.filter(s=>!s.optional);
            plan.allocations[grade]={targets:Object.fromEntries(subjects.map(s=>[s.id,hours]))};
          }
          function table(grade, olderRecord, youngerRecord) {
            const older=B.read({grade:grade+1,year,plan:current,pairedPlan:previous,record:olderRecord});
            const younger=B.read({grade,year,plan:current,pairedPlan:next,record:youngerRecord});
            return AcademicReport.threeYearTable(year,[older,younger]);
          }
          const activity=(term,hours)=>({id:'a'+term,kind:'activity',name:'동네 소식지',groupId:'korean',term,hours});
          const tables=[table(1,{goals:{healthy:75}},{goals:{healthy:144}}),
            table(3,{goals:{korean:400},autonomy:[{enabledTerms:[1],items:[activity(1,16)]}]},
              {goals:{korean:410},autonomy:[{enabledTerms:[2],items:[activity(1,7),activity(2,29)]}]}),table(5)];
          (async () => {
            const report={title:'3개 학년도 배당',tables}, host={};
            AcademicReport.printData(report,host,String);
            const payload={expected:tables,print:host.innerHTML};
            for (const [format,writer] of [['xlsx',TimetableXlsx],['hwpx',TimetableHwpx]])
              payload[format]=Buffer.from(await writer.create(report).arrayBuffer()).toString('base64');
            process.stdout.write(JSON.stringify(payload));
          })();
        """
        result = json.loads(subprocess.check_output(["node", "-e", script], cwd=PROJECT))
        lower, middle, upper = result["expected"]
        self.assertEqual(lower["headers"][1:7], [
            "전해 2027년 1학년", "당해 2028년 2학년", "당해 2028년 1학년", "내년 2029년 2학년",
            "당해 2학년 2년 합계", "당해 1학년 2년 합계"])
        low = {row[0]: row[1:] for row in lower["rows"]}
        self.assertEqual(low["건강한 생활"], ["미개설", 75, 69, 0, 75, 69, "전환기 확인 / 75", "144 / 144"])
        self.assertEqual(low["즐거운 생활"][:6], [198, 132, 126, 122, 330, 248])
        mid = {row[0]: row[1:] for row in middle["rows"]}
        self.assertEqual(mid["국어 · 교과군 합계"], [196, 184, 229, 170, 380, 399, "408 / 400", "408 / 410"])
        self.assertEqual(mid["국어"][:6], [180, 184, 200, 170, 364, 370])
        self.assertEqual(mid["학교자율시간(국어)"][:6], [16, "미편성", 29, "미편성", 16, 29])
        self.assertEqual(mid["사회/도덕 · 교과군 합계"][:6], [130, 132, "미입력", 120, 262, "미입력"])
        self.assertEqual(mid["사회"][:6], ["미입력", 78, 0, 65, "미입력", 65])
        self.assertEqual(upper["rows"][-1][:7], ["학년군 총시수", 11, 22, 33, 44, 33, 77])
        printed = ET.fromstring("<main>"+result["print"]+"</main>").findall(".//table")
        for table, html in zip(result["expected"], printed, strict=True):
            cells = [[cell.text for cell in row] for row in html.findall(".//tr")]
            self.assertEqual(cells, [[str(cell) for cell in row] for row in [table["headers"], *table["rows"]]])
        self.assert_exported_tables(result)

    def test_lower_grade_reports_export_healthy_life_from_2028(self):
        script = """
          const E = require('./dist/academic-engine.js');
          const G = require('./dist/academic-grades.js');
          globalThis.AcademicCurriculum = require('./dist/curriculum.js');
          const B = require('./dist/academic-band-allocation.js');
          require('./dist/academic-report.js');
          require('./dist/hwpx.js');
          require('./dist/xlsx.js');
          const plans = new Map([2027,2028].map(year => [year,G.prepare(E.createYear(year))]));
          const tables = [];
          for (const [year,plan] of plans) {
            plan.allocations = year === 2028
              ? {1:{targets:{healthy:69,joyful:126}},2:{targets:{healthy:75,joyful:132}}}
              : {1:{targets:{joyful:198}},2:{targets:{joyful:202}}};
            const dates = year === 2028 ? ['2028-03-09','2028-03-10'] : ['2027-03-09','2027-03-10'];
            plan.events = dates.map((date,i) => ({id:'day-'+i,scope:'grade',target:i+1,title:'통합교과 수업',
              type:'replace',start:date,end:date,fromPeriod:1,toPeriod:i+1,subjectId:year===2028?'healthy':'joyful'}));
          }
          for (const [year,plan] of plans) {
            for (const grade of [1,2,3]) {
              const cls = plan.grades.find(row => row.grade===grade);
              const band = B.read({grade,year,plan,pairedPlan:plans.get(year+(grade%2?1:-1))});
              const [subjects,distribution] = AcademicReport.curriculumTables({year,plan,cls,band,
                allocation:B.annual(band,grade),subjects:AcademicCurriculum.get(grade,year).subjects,summary:E.summarize(plan,cls.id)});
              tables.push({...subjects,sheetName:year+' '+subjects.sheetName});
              if (year===2028 && grade === 1) tables.push(distribution);
            }
          }
          (async () => {
            const report = {title:'2028학년도 통합교과 전환',tables}, payload = {expected:tables};
            for (const [format,writer] of [['xlsx',TimetableXlsx],['hwpx',TimetableHwpx]]) {
              payload[format] = Buffer.from(await writer.create(report).arrayBuffer()).toString('base64');
            }
            process.stdout.write(JSON.stringify(payload));
          })();
        """
        result = json.loads(subprocess.check_output(["node", "-e", script], cwd=PROJECT))
        tables = {table["sheetName"]: table for table in result["expected"]}
        for year in (2027, 2028):
            for grade in (1, 2, 3):
                with self.subTest(year=year, grade=grade):
                    table = tables[f"{year} {grade}학년 교과별 시수표"]
                    rows = {row[0]: row for row in table["rows"]}
                    if grade == 3:
                        self.assertNotIn("건강한 생활", rows)
                        self.assertNotIn("즐거운 생활", rows)
                        continue
                    hours = table["headers"].index("연간 편성")
                    target = table["headers"].index("연간 목표")
                    if year == 2027:
                        self.assertNotIn("건강한 생활", rows)
                        self.assertEqual(rows["즐거운 생활"][hours], grade)
                        self.assertEqual(rows["즐거운 생활"][target], (198, 202)[grade - 1])
                    else:
                        self.assertEqual(rows["건강한 생활"][hours], grade)
                        self.assertEqual(rows["건강한 생활"][target], (69, 75)[grade - 1])
                        self.assertEqual(rows["즐거운 생활"][hours], 0)
                        self.assertEqual(rows["즐거운 생활"][target], (126, 132)[grade - 1])
        distribution = tables["1학년 학년군 시간 배당"]
        standards = {row[0]: row[distribution["headers"].index("국가 기준")] for row in distribution["rows"]}
        self.assertEqual(standards["건강한 생활"], 144)
        self.assertEqual(standards["즐거운 생활"], 256)
        self.assertEqual(standards["학년군 총시수"], 1744)
        self.assert_exported_tables(result)

    def test_band_record_exports_both_annual_targets_and_the_remaining_two_year_goal(self):
        script = """
          const E = require('./dist/academic-engine.js');
          const G = require('./dist/academic-grades.js');
          globalThis.AcademicCurriculum = require('./dist/curriculum.js');
          const B = require('./dist/academic-band-allocation.js');
          require('./dist/academic-report.js');
          require('./dist/hwpx.js');
          require('./dist/xlsx.js');
          const plans = [2027, 2028].map(year => G.prepare(E.createYear(year)));
          plans[0].allocations = {3:{targets:{music:99,art:99},companion:{arts:190}}};
          const record = B.patch({}, [
            {scope:'goal',id:'arts',value:300},
            {scope:'first',id:'music',value:72}, {scope:'first',id:'art',value:67},
            {scope:'second',id:'music',value:68}, {scope:'second',id:'art',value:73}
          ]);
          const tables = plans.flatMap((plan,i) => {
            const grade = 3 + i, year = plan.year, cls = plan.grades.find(row => row.grade === grade);
            const band = B.read({grade,year,plan,pairedPlan:plans[1-i],record});
            return AcademicReport.curriculumTables({year,plan,cls,band,allocation:B.annual(band,grade),
              subjects:AcademicCurriculum.get(grade,year).subjects,summary:E.summarize(plan,cls.id)});
          });
          (async () => {
            const report = {title:'3~4학년군 교육과정',tables}, payload = {};
            for (const [format,writer] of [['xlsx',TimetableXlsx],['hwpx',TimetableHwpx]]) {
              payload[format] = Buffer.from(await writer.create(report).arrayBuffer()).toString('base64');
            }
            process.stdout.write(JSON.stringify(payload));
          })();
        """
        payload = json.loads(subprocess.check_output(["node", "-e", script], cwd=PROJECT))
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(payload["xlsx"]))) as book:
            strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
            xlsx_tables = []
            for index in range(1, 5):
                sheet = ET.fromstring(book.read(f"xl/worksheets/sheet{index}.xml"))
                rows = []
                for row in sheet.findall(f"{SS}sheetData/{SS}row")[2:]:
                    cells = []
                    for cell in row.findall(SS + "c"):
                        value = cell.findtext(SS + "v")
                        cells.append(strings[int(value)] if cell.get("t") == "s" else int(value))
                    rows.append(cells)
                xlsx_tables.append(rows)
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(payload["hwpx"]))) as doc:
            xml = ET.fromstring(doc.read("Contents/section0.xml"))
            hwpx_tables = [
                [[cell.findtext(".//" + HP + "t") for cell in row.findall(HP + "tc")]
                 for row in table.findall(HP + "tr")]
                for table in xml.findall(".//" + HP + "tbl")
            ]
        for format_name, tables, number in [("xlsx", xlsx_tables, int), ("hwpx", hwpx_tables, str)]:
            with self.subTest(format=format_name):
                self.assertEqual(len(tables), 4)
                for index, targets in [(0, (72, 67)), (2, (68, 73))]:
                    subjects, band = tables[index:index + 2]
                    goal_column = subjects[0].index("연간 목표")
                    by_subject = {row[0]: row for row in subjects[1:]}
                    self.assertEqual(by_subject["음악"][goal_column], number(targets[0]))
                    self.assertEqual(by_subject["미술"][goal_column], number(targets[1]))
                    arts = next(row for row in band[1:] if row[0] == "예술(음악/미술)")
                    expected = {"국가 기준":272, "학교 2년 배당":300, "2027년 3학년":139,
                                "2028년 4학년":141, "학년군 합계":280, "남은 배당":20}
                    for header, value in expected.items():
                        self.assertEqual(arts[band[0].index(header)], number(value))

    def test_autonomy_exports_active_items_and_derived_semester_targets(self):
        script = """
          const E = require('./dist/academic-engine.js');
          const G = require('./dist/academic-grades.js');
          globalThis.AcademicCurriculum = require('./dist/curriculum.js');
          const B = require('./dist/academic-band-allocation.js');
          require('./dist/academic-report.js');
          require('./dist/hwpx.js');
          require('./dist/xlsx.js');
          const plans = [2027,2028].map(year => G.prepare(E.createYear(year)));
          const ctx = {grade:3,year:2027,plan:plans[0],pairedPlan:plans[1]};
          const empty = {enabledTerms:[],items:[]};
          const items = [
            {id:'library',name:'동네 책방',kind:'subject',groupId:'korean',term:1,hours:17},
            {id:'poetry',name:'동시 낭독',kind:'activity',groupId:'korean',term:1,hours:12},
            {id:'theater',name:'우리말 연극',kind:'activity',groupId:'korean',term:2,hours:29}
          ];
          const fourthGrade = {enabledTerms:[1,2],items:[
            {id:'paused',name:'보관할 수학 활동',kind:'activity',groupId:'math',term:1,hours:29},
            {id:'media',name:'우리 동네 방송',kind:'subject',groupId:'korean',term:2,hours:29}
          ]};
          let record = B.patch(null,[
            {scope:'goal',id:'korean',value:408},
            {scope:'first',id:'korean',value:170},{scope:'second',id:'korean',value:180},
            {scope:'autonomy',id:'first',previous:empty,value:{enabledTerms:[1,2],items}},
            {scope:'autonomy',id:'second',previous:empty,value:fourthGrade}
          ],ctx);
          record = B.patch(record,[{scope:'autonomy',id:'second',previous:fourthGrade,
            value:{...fourthGrade,enabledTerms:[2]}}],ctx);
          const band = B.read({...ctx,record});
          const tables = plans.flatMap((plan,i) => {
            const grade = 3 + i, cls = plan.grades.find(row => row.grade === grade);
            cls.term1Targets = {'autonomy-korean':99};
            if (grade === 4) cls.term1Targets['autonomy-math'] = 19;
            return AcademicReport.curriculumTables({year:plan.year,plan,cls,band,
              allocation:B.annual(band,grade),subjects:AcademicCurriculum.get(grade,plan.year).subjects,
              summary:E.summarize(plan,cls.id)});
          });
          (async () => {
            const payload = {expected:tables}, report = {title:'학교자율시간',tables};
            for (const [format,writer] of [['xlsx',TimetableXlsx],['hwpx',TimetableHwpx]]) {
              payload[format] = Buffer.from(await writer.create(report).arrayBuffer()).toString('base64');
            }
            process.stdout.write(JSON.stringify(payload));
          })();
        """
        result = json.loads(subprocess.check_output(["node", "-e", script], cwd=PROJECT))
        tables = {table["title"]: table for table in result["expected"]}
        for grade, term_goals in [(3, (29, 29, 58)), (4, (0, 29, 29))]:
            with self.subTest(grade=grade):
                subjects = tables[f"{grade}학년 교과별 시수표"]
                by_name = {row[0]: row for row in subjects["rows"]}
                columns = [subjects["headers"].index(h) for h in ("1학기 목표", "2학기 목표", "연간 목표")]
                self.assertEqual(tuple(by_name["학교자율시간(국어)"][i] for i in columns), term_goals)
                self.assertNotIn("학교자율시간(수학)", by_name)
                band = tables[f"{grade}학년 학년군 시간 배당"]
                row = next(row for row in band["rows"] if row[0] == "국어")
                for header, value in [("학교 2년 배당", 408), ("2027년 3학년", 228),
                                      ("2028년 4학년", 209), ("학년군 합계", 437), ("남은 배당", -29)]:
                    self.assertEqual(row[band["headers"].index(header)], value)
        self.assertCountEqual(tables["3학년 학교자율시간 편성"]["rows"], [
            ["1학기", "과목", "동네 책방", "국어", 17], ["1학기", "활동", "동시 낭독", "국어", 12],
            ["2학기", "활동", "우리말 연극", "국어", 29]
        ])
        self.assertEqual(tables["4학년 학교자율시간 편성"]["rows"], [["2학기", "과목", "우리 동네 방송", "국어", 29]])
        self.assert_exported_tables(result)

    def test_term_allocation_event_and_numeric_cells_agree_across_formats(self):
        script = """
          const E = require('./dist/academic-engine.js');
          globalThis.AcademicCurriculum = require('./dist/curriculum.js');
          require('./dist/academic-report.js');
          require('./dist/hwpx.js');
          require('./dist/xlsx.js');
          const plan = E.createYear(2026);
          const week = [[{subjectId:'math'}, {subjectId:'english',teacherId:'T'}], [], [], [], []];
          const cls = {id:'4-1',name:'4학년 1반',grade:4,versions:[{from:'2026-03-01',week}],term1Targets:{math:28}};
          plan.classes = [cls, {...cls, id:'4-2',name:'4학년 2반'}];
          plan.teachers = [{id:'T',name:'김선생'}];
          const event = {id:'trip',title:'체험학습 <교실>',scope:'class',target:cls.id,type:'replace',fromPeriod:1,toPeriod:2,
            subjectId:'creative',start:'2026-03-09',end:'2026-03-09'};
          plan.events = [event,{...event,id:'other',title:'다른 학급 행사',target:'4-2'}];
          const ctx = {plan,cls,year:plan.year,subjects:[{id:'math',name:'수학'}, {id:'english',name:'영어'},
            {id:'creative',name:'창체'}],summary:E.summarize(plan,cls.id),allocation:{targets:{math:60,english:55,creative:2},
              companion:{english:81}}};
          const report = AcademicReport.build(ctx);
          const trace = AcademicReport.trace(ctx,'english').find(r=>r.date===event.start);
          (async () => {
            const payload = {expected:report.tables,trace};
            for (const [key,format] of [['hwpx',TimetableHwpx],['xlsx',TimetableXlsx]]) {
              payload[key] = Buffer.from(await format.create(report).arrayBuffer()).toString('base64');
            }
            process.stdout.write(JSON.stringify(payload));
          })();
        """
        result = json.loads(subprocess.check_output(["node", "-e", script], cwd=PROJECT))
        self.assertTrue(result["trace"]["changes"])
        self.assertEqual(result["trace"]["after"]["subjectId"], "creative")
        self.assertEqual(result["trace"]["reason"], "체험학습 <교실>")
        grids = result["expected"]
        self.assertEqual(len(grids), 6)
        self.assertEqual(grids[2]["rows"][0][2], 28)
        self.assertEqual(grids[2]["rows"][0][5], 32)
        self.assertEqual(grids[3]["rows"][0][-1], "창체 2차시")
        self.assertEqual(len(grids[3]["rows"]), 1)
        self.assertEqual(grids[4]["title"], "학년군 시간 배당")
        english = next(row for row in grids[4]["rows"] if row[0] == "영어")
        self.assertEqual(english[1], 136)
        self.assertEqual(english[3:], [55, 81, 136, "범위 내"])

        self.assert_exported_tables(result)

    def assert_exported_tables(self, result):
        grids = result["expected"]
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(result["xlsx"]))) as book:
            self.assertIsNone(book.testzip())
            strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
            for i, table in enumerate(grids, 1):
                sheet = ET.fromstring(book.read(f"xl/worksheets/sheet{i}.xml"))
                observed = []
                for row in sheet.findall(f"{SS}sheetData/{SS}row"):
                    cells = []
                    for cell in row.findall(SS + "c"):
                        value = cell.findtext(SS + "v")
                        cells.append("" if value is None else strings[int(value)] if cell.get("t") == "s" else int(value))
                    observed.append(cells)
                self.assertEqual(observed[2:], [table["headers"], *table["rows"]])

        with zipfile.ZipFile(io.BytesIO(base64.b64decode(result["hwpx"]))) as document:
            self.assertIsNone(document.testzip())
            tables = ET.fromstring(document.read("Contents/section0.xml")).findall(".//" + HP + "tbl")
            self.assertEqual(len(tables), len(grids))
            for xml, table in zip(tables, grids):
                self.assertEqual(int(xml.get("colCnt")), len(table["headers"]))
                observed = []
                for row in xml.findall(HP + "tr"):
                    values = []
                    for cell in row.findall(HP + "tc"):
                        text = cell.find(".//" + HP + "t")
                        values.append((text.text or "") + "".join("\n" + (br.tail or "") for br in text))
                    observed.append(values)
                self.assertEqual(observed, [[str(v) for v in row] for row in [table["headers"], *table["rows"]]])
