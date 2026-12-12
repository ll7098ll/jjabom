(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const output = TimetableOutput;
  const reports = TimetableReports;
  const files = DocumentFiles;
  const weekly = type => ['schedules','changes','conflicts'].includes(type);
  let session = null;

  function documents(ctx,type) {
    if (weekly(type)) {
      if (type==='conflicts' && !ctx.result.ok && ctx.result.message && !TimetableTables.available(ctx)) {
        return output.notes([{context:[ctx.schoolName,ctx.year && ctx.year+'학년도',ctx.term+'학기',ctx.status]
          .filter(Boolean).join(' · '), conflicts:[ctx.result.message]}]);
      }
      if (!TimetableTables.available(ctx)) return [];
      const tables = TimetableTables.build(ctx);
      return type==='schedules' ? tables : output.notes(tables).filter(table=>table.id===type);
    }
    const items = type==='office' ? ['assignments','classAssignments','visits','semester'] : [type];
    return items.flatMap(key => {
      if (key==='semester' && (!ctx.plan || (!ctx.result.ok && !ctx.model.visits?.length))) return [];
      return reports[key](ctx);
    }).filter(output.hasContent);
  }

  function open({draft,confirmed,type,applied,bounds,initialDate,escape,note,stale}) {
    const dialog = $('timetable-export');
    const picker = $('export-document'), source = $('export-source'), target = $('export-target');
    const range = $('export-range'), date = $('export-date');
    const scopes = [...dialog.querySelectorAll('[data-scope]')];
    const empty = $('include-empty-timetables');
    const sheet = $('timetable-export-sheet'), format = $('timetable-export-format');
    const preview = $('timetable-export-preview'), error = $('timetable-export-error');
    const single = $('save-timetable-single'), selected = $('save-timetable-selection');
    const zip = $('save-timetable-zip'), print = $('print-timetable-selection');
    const list = $('export-list'), choices = $('export-choices');
    const up = $('export-up'), down = $('export-down');
    const abort = new AbortController();
    const on = (el,event,fn) => el.addEventListener(event,fn,{signal:abort.signal});
    let tables = [], items = [], chosen = [], report = null, title = '', writing = false;
    let week = '';
    const current = () => report?.tables[Number(sheet.value)];
    const labels = {
      schedules:'편성된 시간표가 없습니다. 시간표를 생성하거나 날짜별 시간표에서 기간 수업을 확인하세요.',
      changes:'해당 주에 학사일정으로 변경된 수업이 없습니다.',
      conflicts:'해당 기간에 수업 충돌이나 보류된 배정이 없습니다.',
      visits:'해당 학기에 등록된 기간·순환 수업이 없습니다.',
      semester:'학교 기본정보를 연결하고 담당 수업을 편성하면 학기 시수를 확인할 수 있습니다.'
    };

    picker.value = type;
    source.value = applied && confirmed ? 'confirmed' : 'draft';
    source.closest('label').hidden = !confirmed;
    target.value = 'any';
    for (const input of scopes) input.checked = true;
    empty.checked = choices.open = false;
    date.min = bounds?.start || '0001-01-01';
    date.max = bounds?.end || '9999-12-31';
    date.value = initialDate;
    range.value = draft.weekStart ? 'dated' : 'weekly';
    $('timetable-export-period').textContent = [draft.schoolName || '학교 미연결',
      draft.year && draft.year+'학년도',draft.term+'학기'].filter(Boolean).join(' · ');

    function buttons() {
      const disabled = writing || !report || stale();
      for (const button of [single,selected,zip,print]) button.disabled = disabled;
      single.hidden = (report?.tables.length || 0)<2;
      zip.hidden = chosen.length<2;
      sheet.disabled = !report;
      sheet.closest('label').hidden = (report?.tables.length || 0)<2;
      const index = Number(sheet.value);
      up.disabled = !report || index<=0 || index>=chosen.length;
      down.disabled = !report || index>=chosen.length-1;
      if (stale()) error.textContent = '다른 창에서 자료가 바뀌었습니다. 새로고침 후 다시 출력하세요.';
    }
    function showSheet() {
      const table = current();
      if (table) AcademicReport.printData({tables:[table]},preview,escape);
      else preview.replaceChildren();
      preview.scrollTop = preview.scrollLeft = 0;
      buttons();
    }
    function checked() {
      return [...list.querySelectorAll('input:checked')];
    }
    function updateSelection() {
      const previous = current()?.id;
      chosen = checked().map(el=>items[Number(el.value)]);
      report = chosen.length ? output.report(title,chosen) : null;
      const grids = report?.tables || [];
      sheet.replaceChildren(...grids.map((t,i)=>new Option(t.sheetName || t.title,i)));
      const index = grids.findIndex(t=>t.id===previous);
      if (index>=0) sheet.value = String(index);
      const additional = grids.length-chosen.length;
      $('timetable-export-count').textContent = grids.length ? title+' · 선택 '+chosen.length+'개'+
        (additional ? ' · 관련 내역 '+additional+'개 포함 (총 '+grids.length+'개)' : '') :
        (error.textContent ? '' : items.length ? '내보낼 표를 하나 이상 선택하세요.' :
          tables.length ? '선택한 대상에 내보낼 시간표가 없습니다.' : labels[picker.value] || '등록한 담당 수업이 없습니다.');
      showSheet();
    }
    function refresh() {
      const groups = new Set(scopes.filter(el=>el.checked && !el.disabled).map(el=>el.value));
      items = picker.value==='schedules' ? tables.filter(t=>groups.has(t.group) &&
        (t.group==='all' || empty.checked || output.hasContent(t))) : tables;
      list.replaceChildren(...items.map((table,i)=>{
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.value = String(i);
        input.checked = true;
        label.append(input,table.sheetName || table.title);
        return label;
      }));
      choices.hidden = items.length<2;
      updateSelection();
    }
    function rebuild() {
      const type = picker.value;
      const schedule = type==='schedules';
      const ctx = source.value==='confirmed' ? confirmed : draft;
      const dated = type==='changes' || (weekly(type) && range.value==='dated');
      target.closest('label').hidden = $('export-scopes').hidden = !schedule;
      range.closest('label').hidden = !weekly(type) || type==='changes';
      date.closest('label').hidden = !dated;
      const hint = $('export-hint');
      hint.textContent = schedule ? '모든 과목을 포함합니다. ZIP은 각 시간표에 해당하는 변경·충돌 내역만 함께 담습니다.' :
        !ctx.plan && ['semester','office'].includes(type) ? '학기 시수는 학교 기본정보를 연결하면 제공됩니다.' :
        ['semester','office'].includes(type) ? ctx.term+'학기 학사일정을 반영한 예정 시수입니다.' : '';
      hint.hidden = !hint.textContent;
      error.textContent = '';
      tables = [];
      week = dated ? TimetableVisits.mondayOf(date.value) : '';
      const prefix = [ctx.year && ctx.year+'학년도',ctx.term+'학기',ctx.status].filter(Boolean).join(' ');
      title = files.filename(prefix+' '+picker.selectedOptions[0].textContent+(week ? ' ('+week+' 주간)' : ''));
      try {
        if (dated && (!week || !date.validity.valid)) throw new Error('조회할 기간에 속하는 날짜를 선택하세요.');
        tables = documents({...ctx,weekStart:week},type);
      } catch (failure) {
        error.textContent = failure.message || '출력 자료를 만들지 못했습니다.';
      }
      for (const input of scopes) input.disabled = !tables.some(t=>t.group===input.value);
      refresh();
    }
    function move(direction) {
      const inputs = checked();
      const index = Number(sheet.value);
      const row = inputs[index]?.parentNode, near = inputs[index+direction]?.parentNode;
      if (!row || !near) return;
      if (direction<0) near.before(row);
      else near.after(row);
      updateSelection();
    }
    async function save(mode) {
      if (writing || !report || stale()) return;
      const ext = format.value;
      const table = current();
      let data = report;
      if (mode==='single') {
        const item = chosen[Number(sheet.value)] || table;
        data = output.report(files.filename(item.title+(week ? ' ('+week+' 주간)' : '')),[item]);
      }
      writing = true;
      error.textContent = '';
      buttons();
      try {
        const separate = mode==='zip';
        const blob = separate ? await files.zipReports(output.individual(chosen),ext) : files.create(data,ext);
        if (stale() || abort.signal.aborted) return;
        files.download(blob,data.title+(separate ? ' ('+ext+').zip' : '.'+ext));
        note('선택한 자료를 내보냈습니다.');
      } catch {
        error.textContent = '파일을 만들지 못했습니다. 자료와 대상을 확인하세요.';
      } finally {
        writing = false;
        if (!abort.signal.aborted) buttons();
      }
    }
    for (const el of [picker,source,date,range]) on(el,'change',rebuild);
    on(target,'change',()=>{
      if (target.value==='custom') { choices.open = true; return; }
      for (const el of scopes) el.checked = target.value==='any' || target.value===el.value;
      refresh();
    });
    for (const el of scopes) on(el,'change',()=>{
      const enabled = scopes.filter(el=>!el.disabled);
      const groups = enabled.filter(el=>el.checked);
      target.value = groups.length===enabled.length ? 'any' : groups.length===1 ? groups[0].value : 'custom';
      refresh();
    });
    on(empty,'change',refresh);
    on(list,'change',updateSelection);
    on(sheet,'change',showSheet);
    for (const [id,value] of [['export-check',true],['export-clear',false]]) on($(id),'click',()=>{
      for (const input of list.querySelectorAll('input')) input.checked = value;
      updateSelection();
    });
    on(up,'click',()=>move(-1));
    on(down,'click',()=>move(1));
    on(selected,'click',()=>save('selected'));
    on(single,'click',()=>save('single'));
    on(zip,'click',()=>save('zip'));
    on(print,'click',()=>window.print());
    on(dialog,'close',()=>{
      abort.abort();
      session = null;
      list.replaceChildren();
      preview.replaceChildren();
    });
    session = {buttons, report:()=>report};
    rebuild();
    dialog.showModal();
  }

  globalThis.TimetableExports = {open,documents,selectedReport:()=>session?.report(),invalidate:()=>session?.buttons()};
})();
