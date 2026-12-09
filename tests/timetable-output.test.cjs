const test = require('node:test');
const assert = require('node:assert/strict');
const {grid,hasContent,report} = require('../dist/timetable-output.js');
const Layout = require('../dist/academic-office-layout.js');

test('전담 출력은 주말·사용 불가·장소를 보존하고 학사 변경 내역을 한 번 싣는다', () => {
  const blank = {title:'빈 시간표',days:['월','화','수','목','금','토'],impacts:[],
    rows:[{period:'1교시',cells:[[],[],[],[],[],[]]}]};
  const message = '4.3. 휴업으로 변경';
  const teacher = {...blank,title:'전담교사별 시간표',subtitle:'학교 · 1학기',impacts:[message],
    rows:[{period:'1교시',cells:[[],[],[],[],[],[
      {subject:'과학',className:'3학년 1반',teacher:'김 교사',location:'과학실'},
      {subject:'고정 사용'}
    ]]}]};
  const room = {...blank,title:'특별실별 시간표',impacts:[message],rows:[{period:'1교시',cells:[
    [],[],[{subject:'사용 불가'}],[],[],[]
  ]}]};
  assert.equal(hasContent(blank),false);
  assert.equal(hasContent(room),true);
  assert.equal(hasContent({...blank,impacts:[message]}),true);
  assert.equal(grid(teacher).rows[0].at(-1),'과학\n3학년 1반 · 김 교사\n장소 · 과학실\n\n고정 사용');
  const data = report('전담시간표 모음',[teacher,room]);
  assert.deepEqual(data.tables.map(table=>table.title),[teacher.title,room.title,'학사일정 변경 내역']);
  assert.deepEqual(data.tables.at(-1).rows,[[message]]);
  assert.equal(data.tables[0].headers.at(-1),'토');
  for (const table of data.tables) assert.doesNotThrow(()=>Layout.grid(table));
});
