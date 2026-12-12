(() => {
  'use strict';

  // Compare the records savePlan can replace, including the legacy plan when it
  // is the only stored version. A storage event may still be queued at save time.
  function open(year, workspace, getItem = key => localStorage.getItem(key)) {
    const planKey = 'sigan.academic.v2.' + year;
    const profileKey = 'sigan.school.v1.' + year;
    const legacyKey = 'sigan.academic.v1.' + year;
    function snapshot() {
      try { return [getItem(planKey) ?? getItem(legacyKey), getItem(profileKey)]; }
      catch { return null; }
    }
    let original = snapshot();
    let plan = workspace.readPlan(year);
    const timetables = new Map();
    let projectors = new WeakMap();

    function isCurrent() {
      const latest = snapshot();
      return original && latest ? original.every((value,index) => latest[index] === value) : original === latest;
    }
    // Check again on click and after ZIP generation, even before a storage event
    // arrives. A save in this editor advances the plan snapshot in save().
    function watchExports(extraKeys = []) {
      const keys = new Set([...extraKeys, ...[1,2].map(term => 'sigan.school.timetable.v1.'+year+'.'+term)]);
      const read = key => {
        try { return getItem(key); } catch { return undefined; }
      };
      const values = Array.from(keys, key => [key,read(key)]);
      return () => isCurrent() && values.every(([key,value]) => read(key) === value);
    }
    function save(next) {
      if (!isCurrent()) return false;
      workspace.savePlan(year,next);
      plan = next;
      original = snapshot();
      // A grade edit replaces versions in place. Discard projections holding the
      // previous class templates and cached dates, including open export dialogs.
      projectors = new WeakMap();
      return true;
    }
    function timetableForTerm(term) {
      if (!timetables.has(term)) timetables.set(term,workspace.loadTimetable(year,term)?.confirmed || null);
      return timetables.get(term);
    }
    function getProjector(source = plan) {
      if (!projectors.has(source)) {
        projectors.set(source,IntegratedSchedule.createProjector({plan:source,classes:source.schoolClasses || [],timetableForTerm}));
      }
      return projectors.get(source);
    }
    function affected(key) {
      return key === null || [planKey,legacyKey,profileKey].includes(key) ||
        key?.startsWith('sigan.school.timetable.v1.'+year+'.');
    }
    return {get plan(){return plan;}, isCurrent, watchExports, save, affected, timetableForTerm, getProjector};
  }

  globalThis.AcademicSession = {open};
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.AcademicSession;
})();
