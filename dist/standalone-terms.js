/* The original standalone record remains the first term of the timetable. */
(() => {
  'use strict';
  const workspace = globalThis.SchoolWorkspace;

  function isExample(model) {
    const example = TimetableEngine.defaultModel();
    if (!model.rooms) {
      delete example.rooms;
      for (const row of example.requirements) delete row.roomId;
    }
    const normalize = source => {
      const value = structuredClone(source);
      for (const teacher of value.teachers) if (teacher.assignmentMode === 'shared') delete teacher.assignmentMode;
      for (const key of ['timeRules', 'visits', 'rotations', 'lockedLessons']) if (!value[key]?.length) delete value[key];
      return JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
    };
    return normalize(model) === normalize(example);
  }

  function firstTerm(record) {
    if (!record?.model) return null;
    const {secondTerm, ...first} = record;
    return first;
  }

  function newTerm(source) {
    const baseline = {
      classes: source.classes, teachers: source.teachers, subjects: source.subjects,
      periods: source.periods, spreadDays: source.spreadDays, requirements: [],
      classBlocked: source.classBlocked || {}
    };
    if (source.rooms) baseline.rooms = source.rooms.map(({bookings, allocations, ...room}) => room);
    if (source.timeRules) baseline.timeRules = source.timeRules;
    return workspace.prepareTermAssignments(structuredClone(baseline), null, source);
  }

  function load(record, term) {
    const first = firstTerm(record);
    if (!first) return null;
    const saved = term === 1 ? first : record.secondTerm;
    const other = term === 1 ? record.secondTerm : first;
    if (!saved) return {model: newTerm(first.model)};
    return {...saved, model: workspace.prepareTermAssignments(structuredClone(saved.model), saved.model, other?.model)};
  }

  function syncCatalog(model, source, term) {
    const result = {...model};
    const identityFields = {
      teachers: ['id', 'name', 'assignmentMode', 'maxWeeklyHours'],
      rooms: ['id', 'name', 'kind', 'capacity'],
      classes: ['id', 'name', 'grade']
    };
    for (const [type, fields] of Object.entries(identityFields)) {
      if (!source[type] && !model[type]) continue;
      const current = new Map((model[type] || []).map(item => [item.id, item]));
      result[type] = (source[type] || []).map(item => {
        const entry = {...current.get(item.id)};
        current.delete(item.id);
        for (const field of fields) {
          if (item[field] === undefined) delete entry[field];
          else entry[field] = item[field];
        }
        return entry;
      });
      for (const removed of current.values()) {
        if (workspace.usesResource(model, type, removed.id))
          throw new Error(removed.name + '에 연결된 ' + term + '학기 수업이나 배정 조건을 먼저 변경하세요.');
      }
    }
    return workspace.pruneTermSettings(result);
  }

  function update(record, term, payload, before) {
    const otherTerm = 3 - term;
    const savedPeer = term === 1 ? record?.secondTerm : firstTerm(record);
    if (term === 1 && !savedPeer && !payload.model.teachers.some(t => t.assignmentMode === 'separate')) return payload;

    const peer = savedPeer || {model: newTerm(before)};
    const assignments = workspace.reconcileTermAssignments(before, payload.model, peer.model);
    const peerModel = syncCatalog(assignments, payload.model, otherTerm);
    const nextPeer = {...peer, model: peerModel};
    if (JSON.stringify(peerModel.requirements) !== JSON.stringify(peer.model.requirements) ||
        JSON.stringify(peerModel.subjects) !== JSON.stringify(peer.model.subjects)) {
      delete nextPeer.result;
      delete nextPeer.drafts;
    }
    for (const room of peerModel.rooms || []) {
      const old = peer.model.rooms?.find(item => item.id === room.id);
      if (old && TimetableVisits.roomCapacity(room) < TimetableVisits.roomCapacity(old))
        workspace.checkRoomCapacity(room, nextPeer, otherTerm + '학기');
    }
    return term === 1 ? {...payload, secondTerm: nextPeer} : {...nextPeer, secondTerm: payload};
  }

  globalThis.StandaloneTerms = {load, update, isExample};
})();
